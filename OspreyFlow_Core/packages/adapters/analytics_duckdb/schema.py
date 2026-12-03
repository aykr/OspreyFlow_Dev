"""Table DDL for the analytics store — `01_DOMAIN_MODEL.md` §3's per-event
row, flattened for DuckDB: the `(event_id, edge_id, source_id, target_id,
ts, duration, cell_site, lat, lon, direction, properties)` tuple, plus
`investigation_scope` and the flattened `Handling` fields the access
filter runs against; and `geometries`, the reference partition
`03_CONDUIT_MIDDLEWARE.md` §5.1 and `schemas/analytics.py`'s
`GeometryRecord` describe — a `Location` node's `geometry_ref` points at
a row here, never carries the coordinates itself.

Both `IF NOT EXISTS` — a conformance test's `:memory:` connection never has
either table already, but the Conduit's own persistent DuckDB file
(`services/api/app.py`'s lifespan, Phase 5 Checkpoint 2) does from its
second startup onward, and re-running this DDL against it must be a
no-op, not an error.

**`geometries.geometry` (Phase 5's known-gaps closure) is a real DuckDB `GEOMETRY` column, via
the `spatial` extension.** The extension is a binary fetched over the network unless a copy is
already installed — in tension with this platform's air-gapped posture — so a deployment image
installs it at build time (`services/api/Dockerfile`, which calls `load_spatial_extension` below),
and at run time that function finds the copy and only loads it.

**The fetch is over HTTPS only, and is this module's own, not DuckDB's installer's** (DUCK1, 1
December 2026: an image must build where outbound port 80 is closed). DuckDB's default repository
is plain HTTP. In the pinned 1.5.6, giving its installer an `https://` repository
(`repository_url=`, `INSTALL ... FROM`, `custom_extension_repository`) does not avoid that: it
needs the `httpfs` extension to speak HTTPS, which it fetches from the default repository, or fails.
So the file is fetched here and DuckDB installs it from the local copy. DuckDB checks the
extension's signature when it loads it."""

from __future__ import annotations

import gzip
import tempfile
import urllib.error
import urllib.request
from http.client import HTTPMessage
from pathlib import Path
from typing import IO

import duckdb

from .access_filter import END_HANDLING_COLUMNS

#: DuckDB's own repository, over HTTPS. `version` is the library's (`v1.5.6`).
SPATIAL_EXTENSION_URL = (
    "https://extensions.duckdb.org/{version}/{platform}/spatial.duckdb_extension.gz"
)


class _HttpsRedirectsOnly(urllib.request.HTTPRedirectHandler):
    """urllib follows a redirect to `http://` unasked; this one is refused before it is sent."""

    def redirect_request(
        self,
        req: urllib.request.Request,
        fp: IO[bytes],
        code: int,
        msg: str,
        headers: HTTPMessage,
        newurl: str,
    ) -> urllib.request.Request | None:
        if not newurl.startswith("https://"):
            raise urllib.error.URLError(f"refused a redirect away from HTTPS, to {newurl}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _one_value(con: duckdb.DuckDBPyConnection, query: str) -> object:
    row = con.execute(query).fetchone()
    return None if row is None else row[0]


def load_spatial_extension(con: duckdb.DuckDBPyConnection) -> None:
    """Shared with `services/api/prefetch.py`, which needs the same
    `ST_*` functions over a `GeometryRecord.geometry_wkb` it already
    fetched through `AnalyticsPort`, not a second table of its own.

    A copy already installed (the image's) is only loaded. Without one (the image's own build, or
    a checkout's first use) it is fetched over HTTPS, honouring the usual `https_proxy`."""
    if not _one_value(
        con, "SELECT installed FROM duckdb_extensions() WHERE extension_name = 'spatial'"
    ):
        url = SPATIAL_EXTENSION_URL.format(
            version=_one_value(con, "SELECT library_version FROM pragma_version()"),
            platform=_one_value(con, "PRAGMA platform"),
        )
        # A client name of our own: the extension host refuses Python's default one with 403.
        request = urllib.request.Request(url, headers={"User-Agent": "OspreyFlow"})
        opener = urllib.request.build_opener(_HttpsRedirectsOnly)
        with opener.open(request, timeout=120) as answer:
            packed = answer.read()
        with tempfile.TemporaryDirectory() as folder:
            # DuckDB takes the extension's name from the file's.
            local = Path(folder) / "spatial.duckdb_extension"
            local.write_bytes(gzip.decompress(packed))
            con.install_extension(str(local))
    con.load_extension("spatial")


CREATE_EVENTS_TABLE = """
CREATE TABLE IF NOT EXISTS events (
    event_id VARCHAR,
    edge_id VARCHAR,
    edge_type VARCHAR,
    source_id VARCHAR,
    target_id VARCHAR,
    occurred_at TIMESTAMP,
    duration_s DOUBLE,
    cell_site VARCHAR,
    lat DOUBLE,
    lon DOUBLE,
    direction VARCHAR,
    properties JSON,
    investigation_scope VARCHAR,
    handling_classification VARCHAR,
    handling_code VARCHAR,
    owning_unit VARCHAR,
    originator VARCHAR,
    load_id VARCHAR,
    source_handling_classification VARCHAR,
    source_handling_code VARCHAR,
    source_owning_unit VARCHAR,
    source_originator VARCHAR,
    target_handling_classification VARCHAR,
    target_handling_code VARCHAR,
    target_owning_unit VARCHAR,
    target_originator VARCHAR
)
"""

#: A store made before `load_id` existed has the table without it, and `CREATE TABLE IF NOT EXISTS`
#: leaves it so. Run at every start, after the create, this adds the column to such a store and
#: does nothing to a store that has it (ADR-127 decision 6).
ADD_EVENTS_LOAD_ID = "ALTER TABLE events ADD COLUMN IF NOT EXISTS load_id VARCHAR"

#: ADR-010 Amendment 3 decision 1: each end's handling. 0.7.5 is installed fresh (R19), so every
#: store it makes has them from the create; these only bring forward a store made before them, whose
#: events then read as ends not known, so read by no one (decision 3): such a store goes dark, it
#: never leaks. Nothing fills them in (the owner's reading of decision 6 under R19).
ADD_EVENTS_END_HANDLINGS = tuple(
    f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} VARCHAR"
    for table in ("events", "withdrawn_events")
    for column in END_HANDLING_COLUMNS
)

#: The columns of an event, named, so a move between `events` and `withdrawn_events` never rests on
#: the order a store's columns were added in.
EVENT_COLUMNS = (
    "event_id, edge_id, edge_type, source_id, target_id, occurred_at, duration_s, cell_site, lat, "
    "lon, direction, properties, investigation_scope, handling_classification, handling_code, "
    "owning_unit, originator, load_id, " + ", ".join(END_HANDLING_COLUMNS)
)

#: ADR-110 Amendment 8 point 1: the events of links a full snapshot withdrew, set aside with the
#: withdrawing load so its revert can put back exactly those. No read touches this table: every read
#: is of `events`, so a withdrawn event is out of every read for every principal.
CREATE_WITHDRAWN_EVENTS_TABLE = """
CREATE TABLE IF NOT EXISTS withdrawn_events (
    event_id VARCHAR,
    edge_id VARCHAR,
    edge_type VARCHAR,
    source_id VARCHAR,
    target_id VARCHAR,
    occurred_at TIMESTAMP,
    duration_s DOUBLE,
    cell_site VARCHAR,
    lat DOUBLE,
    lon DOUBLE,
    direction VARCHAR,
    properties JSON,
    investigation_scope VARCHAR,
    handling_classification VARCHAR,
    handling_code VARCHAR,
    owning_unit VARCHAR,
    originator VARCHAR,
    load_id VARCHAR,
    withdrawn_by_load VARCHAR,
    source_handling_classification VARCHAR,
    source_handling_code VARCHAR,
    source_owning_unit VARCHAR,
    source_originator VARCHAR,
    target_handling_classification VARCHAR,
    target_handling_code VARCHAR,
    target_owning_unit VARCHAR,
    target_originator VARCHAR
)
"""

#: No `investigation_scope` column — `GeometryRecord`'s own docstring
#: records why: reference data is versioned as a whole rather than scoped
#: per investigation. `handling_*` mirrors `events`' flattening exactly, so
#: `access_filter.py`'s predicate runs unchanged against either table. The
#: primary key is `(geometry_ref, version)`, not `geometry_ref` alone — a
#: gazetteer refresh loads a new version without deleting the old one, so
#: the same ref legitimately has one row per version it has ever appeared
#: in.
#: `kind`/`geometry` added in Phase 5's known-gaps closure: `kind` discriminates `point`/`polygon`
#: (`schemas.analytics.GeometryKind`); `geometry` is `NULL` for a point row
#: (which keeps carrying `lon`/`lat` as before) and a real `GEOMETRY` value
#: — written via `ST_GeomFromWKB`, read back via `ST_AsWKB` — for a polygon
#: row, which carries no `lon`/`lat`.
CREATE_GEOMETRIES_TABLE = """
CREATE TABLE IF NOT EXISTS geometries (
    geometry_ref VARCHAR,
    version INTEGER,
    kind VARCHAR,
    lon DOUBLE,
    lat DOUBLE,
    source_crs VARCHAR,
    source_x DOUBLE,
    source_y DOUBLE,
    geometry GEOMETRY,
    handling_classification VARCHAR,
    handling_code VARCHAR,
    owning_unit VARCHAR,
    originator VARCHAR,
    PRIMARY KEY (geometry_ref, version)
)
"""


#: ADR-134 decision 3: one row per alert for alert trends (`alert_facts.py` reads it), and one row
#: per handling it rests on, flattened as `events`' are so `access_filter.py`'s predicate runs over
#: them unchanged. `known` is 0 for an alert whose handlings were never recorded: counted by none.
CREATE_ALERT_FACTS_TABLE = """
CREATE TABLE IF NOT EXISTS alert_facts (
    alert_id VARCHAR,
    investigation_scope VARCHAR,
    kind VARCHAR,
    rule VARCHAR,
    typology VARCHAR,
    severity VARCHAR,
    outcome VARCHAR,
    raised_at TIMESTAMP,
    owner_id VARCHAR,
    audience VARCHAR,
    team VARCHAR,
    dataset_id VARCHAR,
    known INTEGER
)
"""
CREATE_ALERT_FACT_HANDLINGS_TABLE = """
CREATE TABLE IF NOT EXISTS alert_fact_handlings (
    alert_id VARCHAR,
    handling_classification VARCHAR,
    handling_code VARCHAR,
    owning_unit VARCHAR,
    originator VARCHAR
)
"""


#: ADR-146 Amendment 7 (the orchestrator's review, item 6): an alert with citations kept as one row
#: per set of them (`fact_id`), each citation outside the set a group of handling rows (`grp` > 0).
#: A store made before these columns has one row per alert: its id, group 0.
ADD_ALERT_FACT_SETS = (
    "ALTER TABLE alert_facts ADD COLUMN IF NOT EXISTS fact_id VARCHAR",
    "UPDATE alert_facts SET fact_id = alert_id WHERE fact_id IS NULL",
    "ALTER TABLE alert_fact_handlings ADD COLUMN IF NOT EXISTS fact_id VARCHAR",
    "UPDATE alert_fact_handlings SET fact_id = alert_id WHERE fact_id IS NULL",
    "ALTER TABLE alert_fact_handlings ADD COLUMN IF NOT EXISTS grp INTEGER DEFAULT 0",
    "UPDATE alert_fact_handlings SET grp = 0 WHERE grp IS NULL",
)


#: ADR-010 Amendment 3 decision 7: a node's re-mark waiting to reach its events. `seq` orders
#: requests for one node (the latest wins); an end not known is four `NULL`s.
CREATE_END_HANDLING_REQUESTS_TABLE = """
CREATE TABLE IF NOT EXISTS end_handling_requests (
    seq BIGINT,
    node_id VARCHAR,
    handling_classification VARCHAR,
    handling_code VARCHAR,
    owning_unit VARCHAR,
    originator VARCHAR
)
"""


#: ADR-010 Amendment 3 decision 7, the reconciliation (the review's must-fix 1): each node's marking
#: as its latest applied request recorded it, so a pass can find events written afterwards with an
#: older end. One row a node.
CREATE_NODE_END_HANDLINGS_TABLE = """
CREATE TABLE IF NOT EXISTS node_end_handlings (
    seq BIGINT,
    node_id VARCHAR,
    handling_classification VARCHAR,
    handling_code VARCHAR,
    owning_unit VARCHAR,
    originator VARCHAR
)
"""


def create_events_table(con: duckdb.DuckDBPyConnection) -> None:
    """The events table, and the alert facts beside it: every store that holds events can be asked
    for an alert trend, so the two are made together."""
    con.execute(CREATE_EVENTS_TABLE)
    con.execute(ADD_EVENTS_LOAD_ID)
    con.execute(CREATE_WITHDRAWN_EVENTS_TABLE)
    for statement in ADD_EVENTS_END_HANDLINGS:
        con.execute(statement)
    con.execute(CREATE_END_HANDLING_REQUESTS_TABLE)
    con.execute(CREATE_NODE_END_HANDLINGS_TABLE)
    con.execute(CREATE_ALERT_FACTS_TABLE)
    con.execute(CREATE_ALERT_FACT_HANDLINGS_TABLE)
    for statement in ADD_ALERT_FACT_SETS:
        con.execute(statement)


def create_geometries_table(con: duckdb.DuckDBPyConnection) -> None:
    load_spatial_extension(con)
    con.execute(CREATE_GEOMETRIES_TABLE)
