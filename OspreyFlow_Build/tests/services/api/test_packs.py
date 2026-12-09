"""The report pack store's two pure rules, kept with the store until 0.7.6 (the owner's ruling R124 of 6 December 2026,
ADR-113 Amendment 6): no route serves a pack, and the store (`services/api/packs.py`) goes in 0.7.6 with these tests.
`item_visible` is also what other areas' tests hold their own visibility to (the dossier store's, the alerts', the ledger's).

What a mistake would do, and the case that catches it:
- an item read by someone below one of its markings, or outside a restricted code's units —
  `test_an_item_is_read_only_by_someone_who_may_view_everything_it_rests_on`;
- a reorder that moves a withheld item — `test_reorder_moves_only_the_readers_own_slots`.

The routes' cases (assembling, publishing, reading and withdrawing a pack) went with the routes (R124): dossiers publish now, and
`test_dossier_routes.py` and `test_report_packs_removed.py` hold that.
"""

from __future__ import annotations

import pytest
from ontology.handling import load_uk_le_scheme
from schemas.domain import Handling, Principal
from services.api.packs import item_visible, reorder_visible

SCHEME = load_uk_le_scheme()

EDITOR = Principal(id="ed", clearance="SECRET", org_unit="unit-1", roles=["analyst"],
                   receivable_handling_codes=["R"])  # fmt: skip
READER = Principal(id="rv", clearance="OFFICIAL", org_unit="unit-1", roles=["reports_viewer"])
CLEARED_READER = Principal(id="rv-hi", clearance="SECRET", org_unit="unit-1", roles=["reports_viewer"])
OUTSIDER = Principal(id="rv-out", clearance="SECRET", org_unit="unit-2", roles=["reports_viewer"],
                     receivable_handling_codes=["R"])  # fmt: skip


def _handling(classification: str = "OFFICIAL", code: str = "P", unit: str = "unit-1",
              originator: str = "unit-1") -> Handling:  # fmt: skip
    return Handling(classification=classification, handling_code=code, owning_unit=unit, originator=originator)


# --- the pure rules --------------------------------------------------------------------------------


def test_an_item_is_read_only_by_someone_who_may_view_everything_it_rests_on() -> None:
    official, secret = _handling(), _handling("SECRET")
    restricted = _handling(code="R", unit="unit-1", originator="unit-9")
    assert item_visible([official], READER, SCHEME)
    assert not item_visible([official, secret], READER, SCHEME), "below one of its markings"
    assert item_visible([official, secret], CLEARED_READER, SCHEME)
    assert not item_visible([restricted], CLEARED_READER, SCHEME), "cleared, but does not receive R"
    assert not item_visible([restricted], OUTSIDER, SCHEME), "receives R, but in neither unit"
    assert item_visible([restricted], EDITOR, SCHEME)


def test_reorder_moves_only_the_readers_own_slots() -> None:
    current = ["a", "hidden", "b", "c"]
    assert reorder_visible(current, {"a", "b", "c"}, ["c", "a", "b"]) == ["c", "hidden", "a", "b"]
    for wrong in (["a", "b"], ["a", "b", "c", "hidden"], ["a", "a", "b", "c"], ["a", "b", "x"]):
        with pytest.raises(ValueError):
            reorder_visible(current, {"a", "b", "c"}, wrong)
