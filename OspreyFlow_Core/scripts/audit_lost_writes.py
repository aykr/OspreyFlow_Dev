"""Does the graph store hold what each load says it created? Read-only:

    python -m scripts.audit_lost_writes

An operator's command, confined, never routed (R272): it reads the store unfiltered, as the revert
does, so `test_unfiltered_node_lookup_confined.py` names it and nothing under `services/` may
import it.

(Owner ruling R245, 10 December 2026; the diagnosis is the opus report of that day on PID R5's lost
write.) Before ArcadeDB 26.11.1, a `/commit` naming a session the server had already expired
answered 204, the answer of a real commit, although nothing was committed (ArcadeDB issue #10164).
A load whose session died between its last write and its commit was therefore recorded in the run
ledger as committed, with counts built before the commit, while the store holds none of it.

For every unreverted load record in the run ledger, this compares the ids the record lists as
created (`created_node_ids`, which includes what the case's rules wrote, and `created_edge_ids`)
with what the store holds, and prints one line per load: reported, found, missing, for the nodes
and for the links. A node or link is *found* if the store holds it at all, whatever its flags: a
later revert or correction flags an element, it does not take it out of the store. Counts only:
no id is printed, so the table says nothing of which elements exist.

**Read-only, by construction:**
- The ledger is read over its own Postgres connection whose every transaction the server starts
  read only (`default_transaction_read_only`), with `SELECT` statements alone. Not through
  `RecipeRunStore.connect`, which runs its `CREATE TABLE IF NOT EXISTS` bootstrap on connecting.
- The store is read through the product's own adapter, `GraphArcadeDBAdapter.stored_writes` and
  `stored_link_states` (the revert's own reads), which send `SELECT`s outside any session. The
  client is made with its keep-alive off, since no session is ever opened.

Run it inside the deployment's network, where ArcadeDB and Postgres are reachable, in a one-shot
from the Conduit's image (as `seed_internal` runs `revert_load`). Run on the host with no store
settings it refuses rather than reach whatever answers on ArcadeDB's default port, 2480. The
Conduit can keep running: nothing here opens the analytics file.

An operator's command, never a route: it reads every load whoever may read it, as the revert does,
and prints counts only. It must never be routed through the Conduit.

Exit codes: 0 every load whole, 1 at least one load short (the table names it), 64 no store
settings.
"""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from ports.graph import StoredLink, StoredNode


@dataclass(frozen=True)
class LedgerLoad:
    """One unreverted load record, without its id lists."""

    run_id: str
    case: str
    recipe_id: str
    load_id: str
    started_at: datetime
    #: The run row's own count (`recipe_runs.nodes_created`), for reading beside the record's ids;
    #: `None` for a run recorded without it.
    nodes_created: int | None


@dataclass(frozen=True)
class LoadAudit:
    load: LedgerLoad
    nodes_reported: int
    nodes_found: int
    links_reported: int
    links_found: int

    @property
    def nodes_missing(self) -> int:
        return self.nodes_reported - self.nodes_found

    @property
    def links_missing(self) -> int:
        return self.links_reported - self.links_found

    @property
    def short(self) -> bool:
        return self.nodes_missing > 0 or self.links_missing > 0


class Ledger(Protocol):
    async def unreverted_loads(self) -> list[LedgerLoad]: ...

    async def created_ids(self, load_id: str) -> tuple[list[str], list[str]]:
        """The node ids and the link ids the load's record lists as created."""
        ...


class Store(Protocol):
    """The two reads of `ports.graph.GraphPort` this needs: an id the store does not hold is absent
    from the answer."""

    async def stored_writes(self, node_ids: Sequence[str]) -> dict[str, StoredNode]: ...

    async def stored_link_states(
        self, edge_ids: Sequence[str], *, edge_type: str | None = None
    ) -> dict[str, StoredLink]: ...


async def audit(ledger: Ledger, store: Store) -> list[LoadAudit]:
    """One `LoadAudit` per unreverted load, in the ledger's order. One load's ids at a time, so a
    large ledger is never held whole."""
    audits = []
    for load in await ledger.unreverted_loads():
        node_ids, edge_ids = await ledger.created_ids(load.load_id)
        nodes = list(dict.fromkeys(node_ids))
        links = list(dict.fromkeys(edge_ids))
        held_nodes = await store.stored_writes(nodes) if nodes else {}
        held_links = await store.stored_link_states(links) if links else {}
        audits.append(
            LoadAudit(
                load=load,
                nodes_reported=len(nodes),
                nodes_found=sum(1 for n in nodes if n in held_nodes),
                links_reported=len(links),
                links_found=sum(1 for e in links if e in held_links),
            )
        )
    return audits


_HEADINGS = (
    "started",
    "case",
    "recipe",
    "load",
    "nodes reported",
    "found",
    "missing",
    "links reported",
    "found",
    "missing",
)


def table(audits: Sequence[LoadAudit]) -> list[str]:
    """The per-load table and a closing line. Counts and the ledger's own names only."""
    rows = [
        (
            a.load.started_at.strftime("%Y-%m-%d %H:%M"),
            a.load.case,
            a.load.recipe_id,
            a.load.load_id,
            str(a.nodes_reported),
            str(a.nodes_found),
            str(a.nodes_missing),
            str(a.links_reported),
            str(a.links_found),
            str(a.links_missing),
        )
        for a in audits
    ]
    widths = [max(len(r[i]) for r in [_HEADINGS, *rows]) for i in range(len(_HEADINGS))]
    lines = ["  ".join(cell.ljust(w) for cell, w in zip(r, widths, strict=True)).rstrip()
             for r in [_HEADINGS, *rows]]  # fmt: skip
    short = [a for a in audits if a.short]
    lines.append(
        f"{len(short)} of {len(audits)} load(s) short: "
        f"{sum(a.nodes_missing for a in short)} node(s) and "
        f"{sum(a.links_missing for a in short)} link(s) the ledger reports and the store does not "
        "hold."
    )
    return lines


def exit_status(audits: Sequence[LoadAudit]) -> int:
    return 1 if any(a.short for a in audits) else 0


#: Every transaction on the ledger's connection starts read only, so the server refuses a write
#: whatever this script sends.
READ_ONLY_SERVER_SETTINGS = {
    "default_transaction_read_only": "on",
    "application_name": "audit_lost_writes",
}


class PostgresLedger:
    """The run ledger's load records, read with `SELECT` alone over a read-only connection. The
    record shapes are `RecipeRunStore`'s (`services/api/recipe_runs.py`): `recipe_runs.load_records`
    is a JSONB array of `LoadRecord`s, and an unreverted one has no `reverted_at`."""

    def __init__(self, conn: object) -> None:
        self._conn = conn

    async def unreverted_loads(self) -> list[LedgerLoad]:
        rows = await self._conn.fetch(  # type: ignore[attr-defined]
            "SELECT run_id, investigation_id, started_at, nodes_created, "
            "rec->>'load_id' AS load_id, rec->>'recipe_id' AS recipe_id "
            "FROM recipe_runs, jsonb_array_elements(load_records) AS rec "
            "WHERE load_records IS NOT NULL AND rec->>'reverted_at' IS NULL "
            "ORDER BY started_at, rec->>'load_id'"
        )
        return [
            LedgerLoad(
                run_id=r["run_id"],
                case=r["investigation_id"],
                recipe_id=r["recipe_id"],
                load_id=r["load_id"],
                started_at=r["started_at"],
                nodes_created=r["nodes_created"],
            )
            for r in rows
        ]

    async def created_ids(self, load_id: str) -> tuple[list[str], list[str]]:
        row = await self._conn.fetchrow(  # type: ignore[attr-defined]
            "SELECT COALESCE(rec->'created_node_ids', '[]'::jsonb) AS nodes, "
            "COALESCE(rec->'created_edge_ids', '[]'::jsonb) AS links "
            "FROM recipe_runs, jsonb_array_elements(load_records) AS rec "
            "WHERE load_records IS NOT NULL AND rec->>'load_id' = $1 LIMIT 1",
            load_id,
        )
        if row is None:
            return [], []

        # asyncpg hands JSONB back as text unless a codec is set, and none is.
        def _ids(raw: object) -> list[str]:
            return [str(i) for i in (json.loads(raw) if isinstance(raw, str) else raw)]  # type: ignore[union-attr]

        return _ids(row["nodes"]), _ids(row["links"])


async def open_ledger() -> tuple[PostgresLedger, object]:
    import asyncpg
    from services.api.config import PostgresConfig

    conn = await asyncpg.connect(
        PostgresConfig.from_env().dsn, server_settings=READ_ONLY_SERVER_SETTINGS
    )
    return PostgresLedger(conn), conn


#: Where the stores are: set inside the deployment's network, never on the host (as
#: `scripts/revert_load.py`).
STORE_SETTINGS = ("ARCADEDB_HOST", "ARCADEDB_HTTP_PORT")

NO_STORE_SETTINGS = (
    "No store settings: nothing says where this deployment's stores are, and the defaults would "
    "reach whatever answers on localhost:2480. Run the audit inside the deployment, in a one-shot "
    "from the Conduit's image on the deployment's network."
)


async def _main() -> int:
    if not any(os.environ.get(name) for name in STORE_SETTINGS):
        print(NO_STORE_SETTINGS)
        return 64  # before any store is opened
    from adapters.graph_arcadedb.adapter import GraphArcadeDBAdapter
    from adapters.graph_arcadedb.client import ArcadeDBClient, ArcadeDBConfig
    from ontology.handling import load_uk_le_scheme

    ledger, conn = await open_ledger()
    client = ArcadeDBClient(
        ArcadeDBConfig.from_env(os.environ.get("ARCADEDB_DATABASE", "ospreyflow")),
        keepalive_seconds=None,
    )
    try:
        store = GraphArcadeDBAdapter(client, load_uk_le_scheme())
        audits = await audit(ledger, store)
    finally:
        await client.aclose()
        await conn.close()  # type: ignore[attr-defined]
    for line in table(audits):
        print(line)
    return exit_status(audits)


def main() -> int:
    return asyncio.run(_main())


if __name__ == "__main__":
    raise SystemExit(main())
