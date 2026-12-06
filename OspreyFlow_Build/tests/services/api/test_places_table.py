"""The Conduit's places table is the frame's (0.7.5 lane B2, FC13 review M1; R101: "one source of truth"): `services/api/
places_table.py` holds, place by place, exactly the rights and needs of `packages/glass-shared/src/shell/places.json`, which the
pages' `placesFor` reads. Admin › Menu and the guides' gate read the Conduit's copy, so a difference would let the Menu say a place is
open that the frame does not show, or the reverse.

Which test fails if it is broken (rule 12): a place, right or need in one and not the other -> test_the_two_are_one_table;
its planted differences -> test_a_planted_difference_is_found.
"""

from __future__ import annotations

import json
from pathlib import Path

from services.api.places_table import PLACE_NEEDS, PLACE_RIGHTS

CORE = Path(__file__).resolve().parents[4] / "OspreyFlow_Core"
PLACES_JSON = CORE / "packages" / "glass-shared" / "src" / "shell" / "places.json"


def _frame() -> dict[str, tuple[set[str], set[str]]]:
    places = json.loads(PLACES_JSON.read_text(encoding="utf-8"))["places"]
    return {p["id"]: (set(p["rights"]), set(p.get("needs") or [])) for p in places}


def differences(frame: dict[str, tuple[set[str], set[str]]], rights: dict, needs: dict) -> list[str]:
    found = []
    for place in sorted(set(frame) | set(rights)):
        if place not in frame or place not in rights:
            found.append(f"{place}: in one table only")
            continue
        held_rights = {r.value for r in rights[place]}
        held_needs = {r.value for r in needs.get(place, frozenset())}
        if held_rights != frame[place][0]:
            found.append(f"{place}: rights {sorted(held_rights ^ frame[place][0])}")
        if held_needs != frame[place][1]:
            found.append(f"{place}: needs {sorted(held_needs ^ frame[place][1])}")
    return found


def test_the_two_are_one_table() -> None:
    assert differences(_frame(), PLACE_RIGHTS, PLACE_NEEDS) == []


def test_a_planted_difference_is_found() -> None:
    frame = _frame()
    frame["glass"] = (frame["glass"][0] - {"investigate"}, frame["glass"][1])
    assert differences(frame, PLACE_RIGHTS, PLACE_NEEDS) == ["glass: rights ['investigate']"]
    frame = _frame()
    frame["rules"] = (frame["rules"][0], set())
    assert differences(frame, PLACE_RIGHTS, PLACE_NEEDS) == ["rules: needs ['read_alert_queue']"]
