"""SE9m rows 7 and 8 (ADR-010 Amendment 3, proposed in `process/lanes/v062/SE9m_ADR.diff`): the analytics routes,
read by an OFFICIAL reader over a real DuckDB store, never count, bucket or name an event by an end the reader cannot
see.

The routes add only the case gate (`app._case_event_filter`); the fix is in the Vault, so these cases ask the
routes' own answers, over the real adapter, seeded through the conformance suite's one seam for an end's handling
(`tests.conformance.registry.with_ends`, by way of the DuckDB factory). They are red on main because that seam can
carry nothing yet (see its docstring), which is the leak.

- Row 7 (built to the conductor's recommendation, for the owner's word): `source_id` and `target_id` stay allowed as
  histogram keys, and the Vault's answer is safe for every reader, so the route answers a corpus with a hidden end
  exactly as one without it (`test_the_histogram_route_names_no_hidden_end_as_a_bucket`). If the owner rules that
  the keys are refused instead, this case becomes the refusal's, in words.
- Row 8: a `target_id` dimension draws no bar for a `Location` the reader cannot see. The React panel that sent it
  is gone (D3); the case map's heat layer and hotspot cells (`apps/pages/server/caseMapHeat.ts`, S3) are asked here
  exactly as that page sends them, checked against its source, with a hidden end at either side of a visible place.
- S1 (R41): the sightings route draws no point of an event with a hidden end; `first-seen` names none (lane a1).
- Row 6 at the routes: a hidden end named in the filter (`node_ids`, `value_filters`) answers each of the five
  routes with the same status and body as a node that does not exist.
"""

from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_analytics,
    get_audit,
    get_graph,
    get_investigations,
    get_principal,
    get_working_set,
)
from ulid import ULID

from schemas.analytics import EventRecord
from schemas.domain import Handling, Principal
from tests.conformance.registry import ANALYTICS_PORT_ADAPTERS

from .test_analytics_case_routes import _Audit, _WorkingSet
from .test_link_events import _Cases
from .working_set.test_visible_link import node

#: The graph as the reader reads it: the ends of the visible deliveries, each with its name; never the SECRET ones.
NAMES = {"van-1": "Van one", "van-2": "Van two", "depot-official": "Depot"}


class _Graph:
    """The graph store's read as the reader: only what they may read, as `get_nodes` answers (rule 3)."""

    def __init__(self, names: dict[str, str]) -> None:
        self.names = names
        self.asked: list[list[str]] = []

    async def get_nodes(self, ids: list[str], principal: Any) -> list[Any]:
        self.asked.append(list(ids))
        return [node(i).model_copy(update={"properties": {"name": self.names[i]}}) for i in ids if i in self.names]

READER = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
CASE = "inv-1"
SECRET_DEPOT = "depot-secret"
NO_SUCH_DEPOT = "depot-nowhere"
T0 = datetime(2026, 4, 2, 9, tzinfo=UTC)


def _handling(classification: str) -> Handling:
    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


#: The two nodes the reader cannot see: a depot, and a person seen at a visible depot (S3).
ENDS: dict[str, Handling | None] = {SECRET_DEPOT: _handling("SECRET"), "person-secret": _handling("SECRET")}


def _delivery(hours: int, source: str, target: str, edge_id: str, lat: float = 51.5, lon: float = -0.12) -> EventRecord:
    return EventRecord(
        event_id=str(ULID()), edge_id=edge_id, edge_type="DELIVERED_TO", source_id=source, target_id=target,
        occurred_at=T0 + timedelta(hours=hours), lat=lat, lon=lon, properties={"item": "pallet"},
        investigation_scope=CASE, handling=_handling("OFFICIAL"),
    )  # fmt: skip


VISIBLE = [
    _delivery(0, "van-1", "depot-official", "e-1"),
    _delivery(1, "van-2", "depot-official", "e-2"),
]


def _to_secret_depot(*, as_source: bool = False) -> EventRecord:
    """An OFFICIAL delivery whose depot is SECRET in the graph store: earlier than any, at a point of its own."""
    source, target = (SECRET_DEPOT, "van-1") if as_source else ("van-1", SECRET_DEPOT)
    return _delivery(-5, source, target, "e-hidden", lat=51.43, lon=-0.03)


def _duckdb() -> Any:
    (factory,) = [f for f in ANALYTICS_PORT_ADAPTERS if f.label == "analytics_duckdb"]
    return factory


class _Client:
    """The Conduit over a real DuckDB analytics store holding `events`, the ends' handling given through the seam."""

    def __init__(self, events: list[EventRecord], names: dict[str, str] | None = None) -> None:
        self._loop = asyncio.new_event_loop()
        self.graph = _Graph(NAMES if names is None else names)
        self._context = _duckdb().context(events, ends=ENDS)
        adapter = self._loop.run_until_complete(self._context.__aenter__())
        app.dependency_overrides[get_principal] = lambda: READER
        app.dependency_overrides[get_analytics] = lambda: adapter
        app.dependency_overrides[get_audit] = lambda: _Audit()
        app.dependency_overrides[get_investigations] = lambda: _Cases({CASE})
        app.dependency_overrides[get_working_set] = lambda: _WorkingSet()
        app.dependency_overrides[get_graph] = lambda: self.graph
        self.http = TestClient(app, raise_server_exceptions=False)

    def close(self) -> None:
        app.dependency_overrides.clear()
        self._loop.run_until_complete(self._context.__aexit__(None, None, None))
        self._loop.close()

    def post(self, route: str, body: dict[str, Any]) -> tuple[int, Any]:
        response = self.http.post(route, json=body)
        return response.status_code, response.json()


def _answer(events: list[EventRecord], route: str, body: dict[str, Any]) -> tuple[int, Any]:
    client = _Client(events)
    try:
        return client.post(route, body)
    finally:
        client.close()


@pytest.mark.parametrize("field", ["source_id", "target_id"])
def test_the_histogram_route_names_no_hidden_end_as_a_bucket(field: str) -> None:
    """`POST /v1/analytics/histogram` takes a caller-chosen `field`. On `target_id` the SECRET depot is the target;
    on `source_id` it is the source. Red on main: a bucket labelled with the SECRET depot's id, and a total of 3."""
    body = {"filter": {"investigation_scope": CASE}, "bucketing": "categorical", "field": field}
    hidden = _to_secret_depot(as_source=field == "source_id")
    without = _answer(VISIBLE, "/v1/analytics/histogram", body)
    with_it = _answer([*VISIBLE, hidden], "/v1/analytics/histogram", body)
    assert without[0] == 200, without
    assert SECRET_DEPOT not in {b["label"] for b in with_it[1]["buckets"]}
    assert with_it == without


#: A categorical `target_id` dimension, as the deleted React panel sent it (D3) and a client may still send.
HOTSPOT_DIMENSION = {"name": "target_id", "bucketing": "categorical", "field": "target_id"}


def test_a_target_id_cross_filter_draws_no_bar_for_a_hidden_location() -> None:
    """Row 8, at the route: the reader cannot see the `Location` node `depot-secret`. A `target_id` dimension is
    answered with no bucket for it, and as for a case without that delivery."""
    body = {"filter": {"investigation_scope": CASE, "edge_types": ["DELIVERED_TO"]},
            "dimensions": [HOTSPOT_DIMENSION]}  # fmt: skip
    without = _answer(VISIBLE, "/v1/analytics/cross-filter", body)
    with_it = _answer([*VISIBLE, _to_secret_depot()], "/v1/analytics/cross-filter", body)
    assert without[0] == 200, without
    assert SECRET_DEPOT not in {b["label"] for b in with_it[1]["target_id"]["buckets"]}
    assert with_it == without


# --- S3: the case map's heat layer and hotspot cells, as the page asks for them (lane a1) -------------------------

_PAGES_SERVER = Path(__file__).resolve().parents[4] / "OspreyFlow_Core" / "apps" / "pages" / "server"
_CASE_MAP_HEAT = _PAGES_SERVER / "caseMapHeat.ts"
#: The page's precision (`MAP_HEAT.precision`, `batch6MapWords.ts`), checked against its source below.
_MAP_HEAT_WORDS = _CASE_MAP_HEAT.parent / "views" / "batch6MapWords.ts"
SECRET_PERSON = "person-secret"


def _case_map_filter(places: list[str]) -> dict[str, Any]:
    """`heatPart`'s filter: the case and the view's places, each once, sorted."""
    return {"investigation_scope": CASE, "node_ids": sorted(set(places))}


def test_the_case_maps_requests_are_the_ones_these_cases_send() -> None:
    source = " ".join(_CASE_MAP_HEAT.read_text(encoding="utf-8").split())
    assert "const filter = { investigation_scope: caseId, node_ids: [...new Set(nodeIds)].sort() };" in source
    assert 'path: v1("analytics", "geobins"), json: { filter, precision: MAP_HEAT.precision }' in source
    hotspots = 'path: v1("analytics", "histogram"), json: { filter, bucketing: "categorical", field: "target_id" }'
    assert hotspots in source
    assert _map_heat_precisions(_MAP_HEAT_WORDS.read_text(encoding="utf-8")) == ["9"]


def _map_heat_precisions(words: str) -> list[str]:
    """Every `precision:` value in `MAP_HEAT`'s own frozen object in `batch6MapWords.ts`, in order.

    Read from `MAP_HEAT`'s `Object.freeze({` to its closing `});`, so neither its type (`precision: number`) nor a precision
    elsewhere in the file counts, and whatever follows the number (`,` in batch 7's form with the `reads` getter, `}` in
    A1's one-line form) is allowed.
    One property, its value exactly 9: a second precision, or 8 or 90, fails."""
    start = words.index("Object.freeze({", words.index("export const MAP_HEAT:"))
    body = words[start : words.index("});", start)]
    return re.findall(r"\bprecision:\s*([^\s,}]+)", body)


def _seen_at_the_depot_by_a_hidden_person() -> EventRecord:
    """A SECRET person seen at the OFFICIAL depot: an OFFICIAL link, its source hidden, its target a visible place."""
    return _delivery(3, SECRET_PERSON, "depot-official", "e-person", lat=51.5, lon=-0.12)


def test_the_case_maps_hotspot_cells_count_no_event_with_a_hidden_end() -> None:
    """`depot-official` is a place of the view. Its cell counts the two visible deliveries, not the hidden person's
    sighting there; the hidden depot is no cell. Red before A1: a cell of 3, and a bucket for `depot-secret`."""
    body = {"filter": _case_map_filter(["depot-official", SECRET_DEPOT]), "bucketing": "categorical",
            "field": "target_id"}  # fmt: skip
    without = _answer(VISIBLE, "/v1/analytics/histogram", body)
    with_them = _answer([*VISIBLE, _to_secret_depot(), _seen_at_the_depot_by_a_hidden_person()],
                        "/v1/analytics/histogram", body)  # fmt: skip
    assert without[0] == 200, without
    assert {b["label"]: b["count"] for b in with_them[1]["buckets"]} == {"depot-official": 2}
    assert with_them == without


def test_the_case_maps_heat_layer_counts_no_event_with_a_hidden_end() -> None:
    body = {"filter": _case_map_filter(["depot-official"]), "precision": 9}
    without = _answer(VISIBLE, "/v1/analytics/geobins", body)
    with_them = _answer([*VISIBLE, _to_secret_depot(), _seen_at_the_depot_by_a_hidden_person()],
                        "/v1/analytics/geobins", body)  # fmt: skip
    assert without[0] == 200, without
    assert sum(cell["count"] for cell in with_them[1]) == 2
    assert with_them == without


# --- 0.7.5 group 4 (e, D): the case map's dates, as the page asks which places have events in them ---------------

_CASE_MAP_DATES = _PAGES_SERVER / "caseMapDates.ts"
#: 2 April 2026 alone, as `intervalOf` sends one day: its start to the start of the next.
_ONE_DAY = {"valid_from": "2026-04-02T00:00:00Z", "valid_to": "2026-04-03T00:00:00Z"}


def test_the_case_maps_dates_request_is_the_one_these_cases_send() -> None:
    """The dates' read is the hotspot read with the window, over the same filter (rule 4: the access case below is
    asked exactly as the page asks)."""
    source = " ".join(_CASE_MAP_DATES.read_text(encoding="utf-8").split())
    assert "const filter = { investigation_scope: caseId, node_ids: [...new Set(nodeIds)].sort() };" in source
    dates = (
        'path: v1("analytics", "histogram"), json: { filter: { ...filter, window: intervalOf(window) }, '
        'bucketing: "categorical", field: "target_id" }'
    )
    assert dates in source


def test_a_hidden_event_in_the_dates_lights_no_place_and_changes_no_count() -> None:
    """Two OFFICIAL deliveries at `depot-official` on 2 April light it with 2. In the same day, a hidden person's
    sighting there, and a delivery to the hidden depot, change nothing: no bucket for `depot-secret`, and the visible
    depot's count is 2, as for a case without them. A delivery two days later is outside the dates."""
    body = {"filter": {**_case_map_filter(["depot-official", SECRET_DEPOT]), "window": _ONE_DAY},
            "bucketing": "categorical", "field": "target_id"}  # fmt: skip
    later = _delivery(48, "van-1", "depot-official", "e-later")
    without = _answer([*VISIBLE, later], "/v1/analytics/histogram", body)
    with_them = _answer([*VISIBLE, later, _to_secret_depot(), _seen_at_the_depot_by_a_hidden_person()],
                        "/v1/analytics/histogram", body)  # fmt: skip
    assert without[0] == 200, without
    assert {b["label"]: b["count"] for b in with_them[1]["buckets"]} == {"depot-official": 2}
    assert with_them == without


def test_a_place_with_only_hidden_events_in_the_dates_is_not_lit() -> None:
    """A visible depot whose only event in the dates is a hidden person's sighting has no bucket: it stays dim, as it
    would with no event at all (rule 3: the dimming tells nothing of a hidden event)."""
    body = {"filter": {**_case_map_filter(["depot-official", "depot-other"]), "window": _ONE_DAY},
            "bucketing": "categorical", "field": "target_id"}  # fmt: skip
    hidden_only = _delivery(2, SECRET_PERSON, "depot-other", "e-hidden-only")
    without = _answer(VISIBLE, "/v1/analytics/histogram", body)
    with_it = _answer([*VISIBLE, hidden_only], "/v1/analytics/histogram", body)
    assert "depot-other" not in {b["label"] for b in with_it[1]["buckets"]}
    assert with_it == without


# --- S1 (R41): the sightings route, read by the reader -------------------------------------------------------------


def test_the_sightings_route_draws_no_point_of_an_event_with_a_hidden_end() -> None:
    """`van-1`'s trail: its deliveries to the OFFICIAL depot are drawn; its delivery to the SECRET depot, earlier and
    at a point of its own, is not, for the OFFICIAL reader, at either end. The trail stays off until this is green."""
    body = {"filter": {"investigation_scope": CASE, "node_ids": ["van-1"]}}
    without = _answer(VISIBLE, "/v1/analytics/sightings", body)
    for as_source in (False, True):
        with_it = _answer([*VISIBLE, _to_secret_depot(as_source=as_source)], "/v1/analytics/sightings", body)
        assert without[0] == 200, without
        assert (51.43, -0.03) not in {(p["lat"], p["lon"]) for p in with_it[1]}
        assert with_it == without


def test_first_seen_names_no_hidden_end_and_moves_no_first() -> None:
    """The SECRET depot is not a node of the answer, and `van-1`'s first appearance is not pulled earlier by its
    hidden delivery. Red before A1: `depot-secret` named, and `van-1` first seen five hours earlier."""
    body = {"filter": {"investigation_scope": CASE}}
    without = _answer(VISIBLE, "/v1/analytics/first-seen", body)
    with_it = _answer([*VISIBLE, _to_secret_depot()], "/v1/analytics/first-seen", body)
    assert without[0] == 200, without
    assert SECRET_DEPOT not in with_it[1]["nodes"]
    assert with_it == without


_ROUTE_BODIES: dict[str, dict[str, Any]] = {
    "/v1/analytics/histogram": {"bucketing": "categorical", "field": "target_id"},
    "/v1/analytics/cross-filter": {"dimensions": [HOTSPOT_DIMENSION]},
    "/v1/analytics/first-seen": {},
    "/v1/analytics/geobins": {"precision": 10},
    "/v1/analytics/sightings": {},
}


@pytest.mark.parametrize("naming", ["node_ids", "value_filters"])
@pytest.mark.parametrize("route", sorted(_ROUTE_BODIES))
def test_a_hidden_end_named_in_the_filter_answers_each_route_as_a_missing_one(
    route: str, naming: str
) -> None:
    """Row 2's oracle and row 6's status, at the routes: the same status code and the same body for the SECRET
    depot as for a depot no store holds. Red on main: the SECRET depot's delivery is counted, so its total is above
    zero."""
    events = [*VISIBLE, _to_secret_depot()]

    def body(node: str) -> dict[str, Any]:
        named = {"node_ids": [node]} if naming == "node_ids" else {"value_filters": {"target_id": [node]}}
        return {"filter": {"investigation_scope": CASE, **named}, **_ROUTE_BODIES[route]}

    hidden = _answer(events, route, body(SECRET_DEPOT))
    missing = _answer(events, route, body(NO_SUCH_DEPOT))
    assert missing[0] == 200, missing
    assert hidden == missing


def test_the_events_route_lists_and_counts_no_event_with_a_hidden_end() -> None:
    """FC6 (R100; rule 3): `POST /v1/analytics/events` lists the case's events newest first, a page
    at a time with the total. An event whose end the reader may not see is neither listed nor
    counted: the answer is exactly the one for the corpus without it, total included."""
    body = {"filter": {"investigation_scope": CASE}, "limit": 50}
    status, without = _answer(VISIBLE, "/v1/analytics/events", body)
    assert status == 200, without
    assert without["total"] == 2
    assert [e["source"]["id"] for e in without["events"]] == ["van-2", "van-1"]  # newest first
    for hidden in (_to_secret_depot(), _to_secret_depot(as_source=True)):
        assert _answer([*VISIBLE, hidden], "/v1/analytics/events", body) == (200, without)
    # A page says the whole total, so a list cut to its page is never silent (rule 2).
    status, page = _answer(VISIBLE, "/v1/analytics/events", {**body, "limit": 1})
    assert (status, page["total"], len(page["events"])) == (200, 2, 1)
    status, rest = _answer(VISIBLE, "/v1/analytics/events", {**body, "limit": 1, "offset": 1})
    assert (status, [e["source"]["id"] for e in rest["events"]]) == (200, ["van-1"])


def test_the_events_route_names_each_end_as_the_reader_reads_it_and_sends_nothing_else() -> None:
    """FC6 part 2 (R100; the conductor's 16:22): each event is its id, kind, time and two ends, each
    `{id, label}` as the reader reads it, from one `get_nodes` per page. Nothing else of the store's
    row reaches the Glass: no handling, no load, no properties (`CaseEventPage`)."""
    client = _Client(VISIBLE)
    try:
        status, page = client.post("/v1/analytics/events", {"filter": {"investigation_scope": CASE}, "limit": 50})
        assert status == 200, page
        assert set(page) == {"total", "events"}
        newest = page["events"][0]
        assert set(newest) == {"event_id", "edge_type", "occurred_at", "source", "target"}
        assert (newest["edge_type"], newest["source"], newest["target"]) == (
            "DELIVERED_TO", {"id": "van-2", "label": "Van two"}, {"id": "depot-official", "label": "Depot"},
        )  # fmt: skip
        assert len(client.graph.asked) == 1 and set(client.graph.asked[0]) == {"van-1", "van-2", "depot-official"}
    finally:
        client.close()


def test_an_end_the_graph_does_not_give_fails_the_page_closed() -> None:
    """The conductor's 16:22: an event whose end the reader may not read is left out by the store's
    query (`test_the_events_route_lists_and_counts_no_event_with_a_hidden_end`), so an end the graph
    does not give the reader cannot arise. Should it, the page fails closed: a 500 in the service's
    own words, never a partial row and never a sentence saying an item is hidden (rule 3)."""
    client = _Client(VISIBLE, names={"van-1": "Van one", "depot-official": "Depot"})  # van-2 unread
    try:
        status, page = client.post("/v1/analytics/events", {"filter": {"investigation_scope": CASE}, "limit": 50})
        assert status == 500, page
        said = str(page)
        assert "van-2" not in said and "Van" not in said and "events" not in page
    finally:
        client.close()

