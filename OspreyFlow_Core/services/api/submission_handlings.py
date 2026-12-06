"""The start-up sync of each submission's handlings (review3's M1 and its second S1; the conductor's
words of 6 December 2026, 22:13 and 22:32).

A submission row keeps the handlings of what it names, and the store's query filters on them
(`submissions.py`): an element's own handling, and for a link, "same as" or picture each of its two
ends' as well, as the graph's own first line holds a link to its ends. A row made before the store
kept handlings (or by FS1's migration of the board items already held) has none, and is viewable by
no one until this reads its element. A row can also go stale: an end raised outside the board's own
edit (a load tightening a loaded node's marking, ADR-102 decision 1) leaves it lower than the graph
until it is read again. So at every start each element's row is read again from the graph: filled
where unknown, replaced where it differs, and only while the row still holds what was read, so an
edit landing meanwhile is never written over. Until then the graph read as the reader holds the
second line.

Graph data for the store alone (rule 3): what is read here is written into the submission row and
never passed to a reader. It is the Conduit's own background read (`Principal.datasets` `None`), as
the resolution trigger's service principal reads (`services/resolve/trigger.py`).

Who reads. A drawn node and a drawn link carry a code the scheme permits to anyone cleared
(`Boards._handling`), and so does a picture's link; one principal cleared to the scheme's top reads
them all. A loaded end, or a "same as" (the stricter of its two ends, `merge_handling`), may carry a
code restricted to its unit, so what the first pass leaves is read again once as each declared unit,
cleared to the top and receiving every restricted code. A row any of whose parts no pass reads (an
element withdrawn or reverted since, or one no declared unit may read) is left as it was: unknown
stays unknown, viewable by no one, and `ospreyflow doctor` says how many (`status` below).
"""

from __future__ import annotations

import asyncio
import logging
import sys
from collections.abc import Sequence
from dataclasses import dataclass

import asyncpg

from ontology.handling import HandlingScheme
from ports.graph import GraphPort
from schemas.domain import Handling, Principal

from .board_store import BoardItem, BoardItemStore
from .submissions import SubmissionStore

log = logging.getLogger(__name__)

FILL_PRINCIPAL_ID = "system:submission-handlings"


@dataclass(frozen=True)
class SyncReport:
    filled: int
    refreshed: int
    #: Rows still unknown after this start: viewable by no one.
    unknown: int


def _reader(scheme: HandlingScheme, unit: str, codes: Sequence[str]) -> Principal:
    return Principal(
        id=FILL_PRINCIPAL_ID,
        clearance=scheme.classification[-1],
        org_unit=unit,
        receivable_handling_codes=list(codes),
    )


def _parts(item: BoardItem) -> tuple[list[str], list[str]]:
    """The node ids and edge ids an item rests on: a node itself; an edge and its two ends."""
    if item.kind == "node":
        return [item.element_id], []
    return [e for e in (item.source, item.target) if e is not None], [item.element_id]


def rests_on(item: BoardItem, found: dict[str, Handling]) -> list[Handling] | None:
    """The item's handlings from what was read: its element's, then each end's. `None` where a part
    was not read, or an edge's end is not known (fail closed: never a list missing a part)."""
    if item.kind != "node" and (item.source is None or item.target is None):
        return None
    nodes, edges = _parts(item)
    ids = [*edges, *nodes]
    if any(i not in found for i in ids):
        return None
    return [found[i] for i in ids]


async def read_handlings(
    graph: GraphPort, items: Sequence[BoardItem], scheme: HandlingScheme, units: Sequence[str]
) -> dict[str, Handling]:
    """Each part's handling, by id, read in the passes the module's docstring says."""
    restricted = [c for c, d in scheme.handling_codes.items() if d.dissemination == "restricted"]
    nodes = {n for i in items for n in _parts(i)[0]}
    edges = {e for i in items for e in _parts(i)[1]}
    found: dict[str, Handling] = {}
    for unit in [FILL_PRINCIPAL_ID, *units]:
        want_nodes, want_edges = sorted(nodes - found.keys()), sorted(edges - found.keys())
        if not want_nodes and not want_edges:
            break
        reader = _reader(scheme, unit, restricted)
        if want_nodes:
            found |= {n.id: n.handling for n in await graph.get_nodes(want_nodes, reader)}
        if want_edges:
            found |= {e.id: e.handling for e in await graph.get_edges(want_edges, reader)}
    return found


async def sync_submission_handlings(
    submissions: SubmissionStore,
    items: BoardItemStore,
    graph: GraphPort,
    scheme: HandlingScheme,
    units: Sequence[str],
) -> SyncReport:
    """Fill each unknown row, and refresh each stale one, from its element and ends as stored."""
    rows: list[tuple[BoardItem, list[Handling] | None]] = []
    for item_id, case_id, held in await submissions.element_handlings():
        item = await items.get(case_id, item_id)
        if item is not None and item.withdrawn_at is None:
            rows.append((item, held))
    found = await read_handlings(graph, [i for i, _ in rows], scheme, units)
    filled = refreshed = 0
    for item, held in rows:
        now = rests_on(item, found)
        if now is None or now == held:
            continue
        if held is None:
            filled += await submissions.fill_handlings(item.item_id, now)
        else:
            refreshed += await submissions.replace_handlings(item.item_id, held, now)
    unknown = len(await submissions.unfilled())
    if unknown:
        log.warning(
            "submission handlings: %d submission(s) left unknown, viewable by no one until a later "
            "start reads their elements (`ospreyflow doctor` says how many)",
            unknown,
        )
    return SyncReport(filled=filled, refreshed=refreshed, unknown=unknown)


async def waiting_count(dsn: str) -> int:
    """How many elements' rows wait for their handlings; 0 where the table is not made yet."""
    conn = await asyncpg.connect(dsn)
    try:
        if await conn.fetchval("SELECT to_regclass('submission_states')") is None:
            return 0
        found = await conn.fetchval(
            "SELECT count(*) FROM submission_states WHERE handlings IS NULL AND kind = 'element'"
        )
        return int(found)
    finally:
        await conn.close()


def main(argv: Sequence[str] | None = None) -> int:
    """`python -m services.api.submission_handlings status`: `waiting <n>`, which `ospreyflow
    doctor` reads in the running Conduit's container."""
    args = list(sys.argv[1:] if argv is None else argv)
    if args != ["status"]:
        print("usage: python -m services.api.submission_handlings status", file=sys.stderr)
        return 2
    from .config import PostgresConfig

    print(f"waiting {asyncio.run(waiting_count(PostgresConfig.from_env().dsn))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())


__all__ = [
    "FILL_PRINCIPAL_ID",
    "SyncReport",
    "read_handlings",
    "rests_on",
    "sync_submission_handlings",
    "waiting_count",
]
