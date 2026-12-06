"""The start-up fill of each submission's handlings (review3's M1; `services/api/submission_handlings.py`).

A submission made before the store kept handlings is viewable by no one until the fill reads its element. The graph stand-in
here refuses what the adapter refuses: an element whose handling the reader may not view (`principal_may_view`: above their
clearance, or a restricted code outside their unit) is not returned, and an element it does not hold is not returned either.

What a mistake would do, and the case that catches it:
- a "same as" restricted to its unit never filled, because only the first reader was tried; an element no one reads written
  as viewable; a withdrawn item read; a known row written over —
  `test_the_fill_reads_each_element_as_it_is_stored_and_leaves_the_rest_unknown`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from services.api.board_store import BoardItem, InMemoryBoardItemStore
from services.api.submission_handlings import FILL_PRINCIPAL_ID, fill_submission_handlings
from services.api.submissions import InMemorySubmissionStore

from ontology.handling import load_uk_le_scheme, principal_may_view
from schemas.domain import Handling, Principal

SCHEME = load_uk_le_scheme()
CASE = "c-fill"
AT = datetime(2026, 12, 1, tzinfo=UTC)
OPEN = Handling(classification="OFFICIAL", handling_code="P", owning_unit="unit-1", originator="unit-1")
SECRET = Handling(classification="SECRET", handling_code="P", owning_unit="unit-1", originator="unit-1")
UNIT_2_ONLY = Handling(classification="OFFICIAL", handling_code="R", owning_unit="unit-2", originator="unit-2")
NO_UNIT = Handling(classification="OFFICIAL", handling_code="R", owning_unit="unit-gone", originator="unit-gone")


class _Element:
    def __init__(self, element_id: str, handling: Handling) -> None:
        self.id, self.handling = element_id, handling


class _Graph:
    """Returns an element only to a reader who may view its handling, as the adapter's query does."""

    def __init__(self, held: dict[str, Handling]) -> None:
        self.held = held
        self.readers: list[str] = []

    async def _get(self, ids: Sequence[str], principal: Principal) -> list[Any]:
        self.readers.append(principal.org_unit)
        assert principal.datasets is None and principal.id == FILL_PRINCIPAL_ID
        return [_Element(i, self.held[i]) for i in ids if i in self.held and principal_may_view(self.held[i], principal, SCHEME)]

    get_nodes = _get
    get_edges = _get


async def test_the_fill_reads_each_element_as_it_is_stored_and_leaves_the_rest_unknown() -> None:
    subs, items = InMemorySubmissionStore(), InMemoryBoardItemStore()
    made = {
        "i-open": ("node", "e-open"), "i-secret": ("link", "e-secret"), "i-same": ("match", "e-same"),
        "i-nobody": ("match", "e-nobody"), "i-gone": ("node", "e-gone"), "i-known": ("node", "e-known"),
        "i-reverted": ("node", "e-reverted"),
    }  # fmt: skip
    for item_id, (kind, element) in made.items():
        await items.add(BoardItem(item_id=item_id, board_id="b", case_id=CASE, kind=kind, element_id=element,  # type: ignore[arg-type]
                                  author="alice", dataset_id="ds", created_at=AT), None)  # fmt: skip
        await subs.add(item_id, case_id=CASE, dataset_id="ds", by="alice", handlings=[OPEN])
        if item_id != "i-known":
            del subs.handlings[item_id]  # made before the store kept handlings
    await items.withdraw(CASE, ["i-gone"], by="alice", at=AT)
    graph = _Graph({"e-open": OPEN, "e-secret": SECRET, "e-same": UNIT_2_ONLY, "e-nobody": NO_UNIT,
                    "e-gone": OPEN, "e-known": SECRET})  # fmt: skip
    filled = await fill_submission_handlings(subs, items, graph, SCHEME, ["unit-1", "unit-2"])  # type: ignore[arg-type]
    assert filled == 3
    assert subs.handlings["i-open"] == [OPEN] and subs.handlings["i-secret"] == [SECRET]
    # Restricted to unit-2: the first reader may not read it, unit-2's may.
    assert subs.handlings["i-same"] == [UNIT_2_ONLY]
    assert list(dict.fromkeys(graph.readers)) == [FILL_PRINCIPAL_ID, "unit-1", "unit-2"]
    # No declared unit reads it, the graph holds no element for it, or it is withdrawn: unknown, viewable by no one.
    assert {i for i, _ in await subs.unfilled()} == {"i-nobody", "i-reverted", "i-gone"}
    reader = Principal(id="r", clearance="TOP SECRET", org_unit="unit-gone", receivable_handling_codes=["R"])
    assert await subs.get("i-nobody", reader, SCHEME) is None
    # A row already known is never written over.
    assert subs.handlings["i-known"] == [OPEN]
    # A second start finds nothing more to fill.
    assert await fill_submission_handlings(subs, items, graph, SCHEME, ["unit-1", "unit-2"]) == 0  # type: ignore[arg-type]
