"""The start-up fill of each submission's handlings (review3's M1, the conductor's word of
6 December 2026, 22:13): a submission made before the store kept its element's handlings (or by
FS1's migration of the board items already held) has none, and is viewable by no one until this
reads its element.

Graph data for the store alone (rule 3): what is read here is written into the submission row as
the element's own handlings and never passed to a reader. It is the Conduit's own background read
(`Principal.datasets` `None`), as the resolution trigger's service principal reads
(`services/resolve/trigger.py`).

Who reads. A drawn node and a drawn link carry a code the scheme permits to anyone cleared
(`Boards._handling`), and so does a picture's link; one principal cleared to the scheme's top reads
them all. A "same as" takes the stricter of its two ends (`merge_handling`), which may be a code
restricted to its unit, so what the first pass leaves is read again once as each declared unit,
cleared to the top and receiving every restricted code. What no pass reads (an element withdrawn
or reverted since, or one no unit may read) stays unknown: viewable by no one, read again at the
next start.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence

from ontology.handling import HandlingScheme
from ports.graph import GraphPort
from schemas.domain import Edge, Node, Principal

from .board_store import BoardItem, BoardItemStore
from .submissions import SubmissionStore

log = logging.getLogger(__name__)

FILL_PRINCIPAL_ID = "system:submission-handlings"


def _reader(scheme: HandlingScheme, unit: str, codes: Sequence[str]) -> Principal:
    return Principal(
        id=FILL_PRINCIPAL_ID,
        clearance=scheme.classification[-1],
        org_unit=unit,
        receivable_handling_codes=list(codes),
    )


async def _read(
    graph: GraphPort, items: Sequence[BoardItem], reader: Principal
) -> dict[str, Node | Edge]:
    nodes = [i.element_id for i in items if i.kind == "node"]
    edges = [i.element_id for i in items if i.kind != "node"]
    found: dict[str, Node | Edge] = {}
    if nodes:
        found |= {n.id: n for n in await graph.get_nodes(nodes, reader)}
    if edges:
        found |= {e.id: e for e in await graph.get_edges(edges, reader)}
    return found


async def fill_submission_handlings(
    submissions: SubmissionStore,
    items: BoardItemStore,
    graph: GraphPort,
    scheme: HandlingScheme,
    units: Sequence[str],
) -> int:
    """Fill each unknown submission's handlings from its element, as stored. Returns how many were
    filled. Run at every start; a row already known is never written over (`fill_handlings`)."""
    waiting: list[BoardItem] = []
    for item_id, case_id in await submissions.unfilled():
        item = await items.get(case_id, item_id)
        if item is not None and item.withdrawn_at is None:
            waiting.append(item)
    if not waiting:
        return 0
    restricted = [c for c, d in scheme.handling_codes.items() if d.dissemination == "restricted"]
    filled = 0
    for unit in [FILL_PRINCIPAL_ID, *units]:
        found = await _read(graph, waiting, _reader(scheme, unit, restricted))
        for item in [i for i in waiting if i.element_id in found]:
            if await submissions.fill_handlings(item.item_id, [found[item.element_id].handling]):
                filled += 1
        waiting = [i for i in waiting if i.element_id not in found]
        if not waiting:
            break
    if waiting:
        log.warning(
            "submission handlings: %d submission(s) left unknown, viewable by no one until a later "
            "start reads their elements",
            len(waiting),
        )
    return filled


__all__ = ["FILL_PRINCIPAL_ID", "fill_submission_handlings"]
