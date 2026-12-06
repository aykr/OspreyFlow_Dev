"""The goldens of `GET /v1/admin/people` (`services/api/app.py`, `list_people_route`; slice AD3b): the people, as the identity provider lists them, run in process over
`admin_world.py`'s world for the GOV.UK Admin page's People section. What runs for real and what stands in is `admin_world.py`'s."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import pytest

from . import admin_world
from .shapes import Ask, Golden

ROUTE_ID = "admin-people"
PATH = "/v1/admin/people"
CLOCK_MODULES: tuple[str, ...] = admin_world.CLOCK_MODULES
#: The readers each world answers; `no-right`'s is the route's 403, asked before anything else.
READERS: tuple[str, ...] = ("administrator", "other-unit-administrator", "no-right", "entra-administrator")


def goldens() -> list[Golden]:
    """Each reader's list as a person's page reads it, then as the People list asks it (the 6 December prototype: in name order, the
    conductor's ruling of 6 December 2026, 11:07)."""
    return [
        Golden(g.world, g.reader, [*g.asks, Ask(path=PATH, query={"order": "name"})])
        for g in admin_world.goldens_for(PATH, READERS)
    ]


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return admin_world.run_route(ROUTE_ID, chosen, monkeypatch)
