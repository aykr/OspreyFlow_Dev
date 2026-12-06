"""The start-up sync of each submission's handlings (review3's M1 and its second S1; `services/api/submission_handlings.py`).

A submission whose handlings are not known is viewable by no one until the sync reads its element; a link, "same as" or
picture rests on its two ends as well as itself, so its row carries all three; a row gone stale (an end raised outside the
board's edit, as a load may raise a loaded node) is refreshed. The graph stand-in here refuses what the adapter refuses: an
element whose handling the reader may not view (`principal_may_view`: above their clearance, or a restricted code outside
their unit) is not returned, and an element it does not hold is not returned either.

What a mistake would do, and the case that catches it:
- a "same as" restricted to its unit never filled, because only the first reader was tried; an element no one reads written
  as viewable; a withdrawn item read; a link's ends left out; a link filled when one end cannot be read —
  `test_the_sync_reads_each_element_and_its_ends_as_stored_and_leaves_the_rest_unknown`;
- a stale row left stale, or a row changed since the sync read it written over —
  `test_the_sync_refreshes_a_stale_row_and_never_writes_over_a_newer_one`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from services.api.board_store import BoardItem, InMemoryBoardItemStore
from services.api.submission_handlings import FILL_PRINCIPAL_ID, refresh_resting_on, sync_submission_handlings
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
UNITS = ["unit-1", "unit-2"]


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


async def _world(made: dict[str, tuple[str, str, str | None, str | None]]) -> tuple[InMemorySubmissionStore, InMemoryBoardItemStore]:
    subs, items = InMemorySubmissionStore(), InMemoryBoardItemStore()
    for item_id, (kind, element, source, target) in made.items():
        await items.add(BoardItem(item_id=item_id, board_id="b", case_id=CASE, kind=kind, element_id=element,  # type: ignore[arg-type]
                                  author="alice", dataset_id="ds", created_at=AT, source=source, target=target), None)  # fmt: skip
        await subs.add(item_id, case_id=CASE, dataset_id="ds", by="alice", handlings=[OPEN])
    return subs, items


async def test_the_sync_reads_each_element_and_its_ends_as_stored_and_leaves_the_rest_unknown() -> None:
    subs, items = await _world({
        "i-open": ("node", "e-open", None, None), "i-secret": ("node", "e-secret", None, None),
        "i-link": ("link", "e-link", "e-open", "e-secret"), "i-same": ("match", "e-same", "e-open", "e-loaded"),
        "i-half": ("link", "e-half", "e-open", "e-nobody"), "i-gone": ("node", "e-gone", None, None),
        "i-reverted": ("node", "e-reverted", None, None),
    })  # fmt: skip
    for item_id in list(subs.handlings):
        del subs.handlings[item_id]  # made before the store kept handlings
    await items.withdraw(CASE, ["i-gone"], by="alice", at=AT)
    graph = _Graph({"e-open": OPEN, "e-secret": SECRET, "e-link": OPEN, "e-same": UNIT_2_ONLY, "e-loaded": UNIT_2_ONLY,
                    "e-half": OPEN, "e-nobody": NO_UNIT, "e-gone": OPEN})  # fmt: skip
    report = await sync_submission_handlings(subs, items, graph, SCHEME, UNITS)  # type: ignore[arg-type]
    assert (report.filled, report.refreshed, report.unknown) == (4, 0, 2)  # a withdrawn item's row is not waiting
    assert subs.handlings["i-open"] == [OPEN] and subs.handlings["i-secret"] == [SECRET]
    # A link rests on its ends: its own handling and each end's.
    assert subs.handlings["i-link"] == [OPEN, OPEN, SECRET]
    # Restricted to unit-2: the first reader may not read it, unit-2's may.
    assert subs.handlings["i-same"] == [UNIT_2_ONLY, OPEN, UNIT_2_ONLY]
    assert list(dict.fromkeys(graph.readers)) == [FILL_PRINCIPAL_ID, "unit-1", "unit-2"]
    # An end no declared unit reads, no element at all, or withdrawn: unknown, viewable by no one.
    assert {i for i, _ in await subs.unfilled()} == {"i-half", "i-reverted", "i-gone"}
    reader = Principal(id="r", clearance="TOP SECRET", org_unit="unit-gone", receivable_handling_codes=["R"])
    assert await subs.get("i-half", reader, SCHEME) is None
    # A second start finds nothing more to do.
    again = await sync_submission_handlings(subs, items, graph, SCHEME, UNITS)  # type: ignore[arg-type]
    assert (again.filled, again.refreshed) == (0, 0)


async def test_the_sync_refreshes_a_stale_row_and_never_writes_over_a_newer_one() -> None:
    subs, items = await _world({
        "i-link": ("link", "e-link", "e-open", "e-raised"), "i-kept": ("node", "e-kept", None, None),
        "i-moved": ("node", "e-moved", None, None), "i-unread": ("node", "e-unread", None, None),
    })  # fmt: skip
    # e-raised was OFFICIAL when the link was drawn; a load has since raised it to SECRET.
    graph = _Graph({"e-link": OPEN, "e-open": OPEN, "e-raised": SECRET, "e-kept": OPEN, "e-moved": SECRET})
    real = subs.replace_handlings

    async def edited_meanwhile(item_id: str, expected: Any, handlings: Any) -> bool:
        if item_id == "i-moved":  # an edit lands between the sync's read of the row and its write
            await subs.set_handlings(item_id, [Handling(classification="TOP SECRET", handling_code="P",
                                                        owning_unit="unit-1", originator="unit-1")])  # fmt: skip
        return await real(item_id, expected, handlings)

    subs.replace_handlings = edited_meanwhile  # type: ignore[method-assign]
    report = await sync_submission_handlings(subs, items, graph, SCHEME, UNITS)  # type: ignore[arg-type]
    assert subs.handlings["i-link"] == [OPEN, OPEN, SECRET]
    assert subs.handlings["i-kept"] == [OPEN]
    assert [h.classification for h in subs.handlings["i-moved"]] == ["TOP SECRET"]
    # An element the sync cannot read keeps the row it had: the graph read still holds the second line.
    assert subs.handlings["i-unread"] == [OPEN]
    assert (report.filled, report.refreshed) == (0, 1)



async def test_the_rows_resting_on_a_raised_node_are_refreshed_without_a_restart() -> None:
    # Review3's re-check, the window: a write outside the board's edit raises a node's handling (a gazetteer copy joined
    # never lower, ADR-010 Amendment 3 decision 7). The rows resting on it are read again at once: the item drawn on it,
    # and each link resting on it, by position. One not resting on it, or withdrawn, is not touched.
    subs, items = await _world({
        "i-node": ("node", "e-raised", None, None), "i-link": ("link", "e-link", "e-open", "e-raised"),
        "i-other": ("node", "e-open", None, None), "i-gone": ("link", "e-gone", "e-raised", "e-open"),
    })  # fmt: skip
    for item_id in ("i-link", "i-gone"):
        subs.handlings[item_id] = [OPEN, OPEN, OPEN]
    await items.withdraw(CASE, ["i-gone"], by="alice", at=AT)
    graph = _Graph({"e-raised": SECRET, "e-link": OPEN, "e-open": OPEN, "e-gone": OPEN})
    refreshed = await refresh_resting_on(["e-raised"], subs, items, graph, SCHEME, UNITS)  # type: ignore[arg-type]
    assert refreshed == 2
    assert subs.handlings["i-node"] == [SECRET]
    assert subs.handlings["i-link"] == [OPEN, OPEN, SECRET]
    assert subs.handlings["i-other"] == [OPEN] and subs.handlings["i-gone"] == [OPEN, OPEN, OPEN]


async def test_a_gazetteer_copy_says_which_nodes_it_raised() -> None:
    # The hook the refresh hangs on: `copy_places` names the copies whose handling it raised, and none when it raised none.
    from services.api.case_gazetteers import copy_id, copy_places

    from tests.services.api.test_case_gazetteers_routes import GAZ, PLACE, _Graph as _Places, _node

    held_copy = _node(copy_id(PLACE.id, "case-a"), "case-a", gazetteer=GAZ, name="Cranford")
    told: list[list[str]] = []

    async def on_raised(ids: Sequence[str]) -> None:
        told.append(list(ids))

    await copy_places(_Places([PLACE, held_copy]), SCHEME, gazetteer=GAZ, case_dataset="case-a", by="eng",
                      unit="unit-1", on_raised=on_raised)  # fmt: skip
    assert told == []
    secret = PLACE.model_copy(update={"handling": PLACE.handling.model_copy(update={"classification": "SECRET"})})
    await copy_places(_Places([secret, held_copy]), SCHEME, gazetteer=GAZ, case_dataset="case-a", by="eng",
                      unit="unit-1", on_raised=on_raised)  # fmt: skip
    assert told == [[held_copy.id]]


async def test_a_failed_refresh_never_skips_the_events_request() -> None:
    # Review3's final re-check, M1: the submissions refresh and the events' request for a raised copy depend on neither
    # other. A refresh that fails still has the events requested to follow the raised marking, and the failure is raised.
    import pytest
    from services.api.case_gazetteers import copy_id, copy_places

    from tests.services.api.test_case_gazetteers_routes import GAZ, PLACE, _Graph as _Places, _node

    held_copy = _node(copy_id(PLACE.id, "case-a"), "case-a", gazetteer=GAZ, name="Cranford")
    secret = PLACE.model_copy(update={"handling": PLACE.handling.model_copy(update={"classification": "SECRET"})})
    requested: list[Any] = []

    class _Analytics:
        async def request_end_handling(self, requests: Any) -> None:
            requested.extend(requests)

    async def fails(ids: Sequence[str]) -> None:
        raise ConnectionError("the submissions store did not answer")

    with pytest.raises(ConnectionError):
        await copy_places(_Places([secret, held_copy]), SCHEME, gazetteer=GAZ, case_dataset="case-a", by="eng",
                          unit="unit-1", analytics=_Analytics(), on_raised=fails)  # fmt: skip
    assert [node_id for node_id, _ in requested] == [held_copy.id]
