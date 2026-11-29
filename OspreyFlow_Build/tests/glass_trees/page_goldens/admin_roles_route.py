"""The goldens of `GET /v1/admin/roles` (`services/api/app.py`, `list_roles_route`; slice AD3b): the built-in roles with their labels and rights, the Super user preset, and the custom roles with their holders, run in process over
`admin_world.py`'s world for the GOV.UK Admin page's People section. What runs for real and what stands in is `admin_world.py`'s."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import pytest

from . import admin_world
from .shapes import Golden

ROUTE_ID = "admin-roles"
PATH = "/v1/admin/roles"
CLOCK_MODULES: tuple[str, ...] = admin_world.CLOCK_MODULES
#: The readers each world answers; `no-right`'s is the route's 403, asked before anything else.
READERS: tuple[str, ...] = ("administrator", "other-unit-administrator", "no-right", "entra-administrator")


def goldens() -> list[Golden]:
    return admin_world.goldens_for(PATH, READERS)


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return admin_world.run_route(ROUTE_ID, chosen, monkeypatch)
