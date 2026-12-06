"""The world the Admin › People list's three reads are answered over (slice AD3b; the owner's GR3b ruling (a) of 25 November 2026:
"AD3b … as each page's next part"): `GET /v1/admin/people`, `GET /v1/admin/roles` and `GET /v1/admin/sign-in`
(`services/api/app.py`, `list_people_route`, `list_roles_route`, `sign_in_kind_route`), each run in process by its own route module
(`admin_people_route.py`, `admin_roles_route.py`, `admin_sign_in_route.py`), for the GOV.UK Admin page's People section
(`apps/pages/test/govuk/admin-people.test.ts`).

**What runs for real:** the app, each route, its right (`require_right(manage_people)`, the route's dependency, asked "before anything
else the route does"), `rights_for` over the reader's roles, `_built_in_roles()` (every built-in role's label and rights, and the Super
user preset: the labels the page draws are the route's, never a copy), the holders counted from the people, the sign-in kind's own
`isinstance` test on the identity admin, and FastAPI's serialisation of `PersonAccount`, `RolesCatalogue` and `SignInKind`.

**What stands in, at the narrowest seam** (`app.dependency_overrides`):

* the reader (`get_principal`): each reader's `Principal`, as the token resolver would make it;
* the identity provider (`get_identity_admin`): `Directory`, the world's people as `IdentityAdmin.list_people` answers them, every call
  counted, so a refusal golden can show the store was never asked; on the Entra ID world an `EntraPeopleAdmin` over a store that holds
  only the values its administrators set, so the route's own `isinstance` decides the kind;
* the custom roles (`get_custom_roles`): `CustomRoles`, the world's custom roles at a fixed version and moment;
* the audit (`get_audit`): a recorder that keeps nothing.

**The world.** `main` is the page test's own world (`admin-people.test.ts`'s `PEOPLE` and `CUSTOM`), so every case moved onto these
goldens asserts what it asserted before: four people (Alex Example, an analyst; Blake Sample, an administrator and a member of the custom
role *Night desk*; Casey Test, with no role; Drew Placeholder, a data engineer, disabled), on Keycloak. `entra` is the same people on Entra
ID, its administrators setting clearance and unit. **Readers:** `administrator` (`osprey-admin` in `unit-1`), `other-unit-administrator`
(`osprey-admin` in `unit-2`), `no-right` (an analyst in `unit-1`), and `entra-administrator` (the Entra ID world's own reader: the golden
page server keys an answer by reader and path, so one reader answers one world). No bearer is the golden server's own 401. All synthetic
(rule 9).

**The other unit's administrator.** `list_people_route` lists "Every person in the realm", whoever asks: the identity provider's people
are not a unit's. So the other unit's administrator is answered the same four people. That is the route's answer, written by the route
(the brief's case 2 expected "no person of this unit in it"; the route does not do that, and AD3b's report says so for the owner).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest

from services.api.identity_admin import FindsPeople

from schemas.domain import Principal

from .shapes import Ask, Golden

#: Every module on the three routes' path that reads the clock: `list_roles_route`'s `_today()` (`app`).
CLOCK_MODULES: tuple[str, ...] = ("services.api.app",)
CHANGED_AT = datetime(2026, 11, 2, 9, 30, tzinfo=UTC)
MANAGE_PEOPLE = "manage_people"


@dataclass(frozen=True)
class Reader:
    principal: Principal
    world: str


def _reader(id_: str, unit: str, roles: Sequence[str], world: str = "main") -> Reader:
    return Reader(Principal(id=id_, clearance="SECRET", org_unit=unit, roles=list(roles)), world)


READERS: dict[str, Reader] = {
    "administrator": _reader("admin-unit-1", "unit-1", ("osprey-admin",)),
    "other-unit-administrator": _reader("admin-unit-2", "unit-2", ("osprey-admin",)),
    # Holds a role, and not the right: the right is asked first, so the identity provider is never reached.
    "no-right": _reader("analyst-unit-1", "unit-1", ("analyst",)),
    "entra-administrator": _reader("admin-entra", "unit-1", ("osprey-admin",), world="entra"),
}

#: The page test's `PEOPLE`, as `IdentityAdmin.list_people` answers them (`PersonAccount`'s own defaults for every other field).
PEOPLE: tuple[dict[str, Any], ...] = (
    {"id": "p-alex", "username": "alex.example", "name": "Alex Example", "enabled": True, "roles": ["analyst"]},
    {"id": "p-blake", "username": "blake.sample", "name": "Blake Sample", "enabled": True, "roles": ["osprey-admin", "role:night-desk"]},
    {"id": "p-casey", "username": "casey.test", "name": "Casey Test", "enabled": True, "roles": []},
    {"id": "p-drew", "username": "drew.placeholder", "name": "Drew Placeholder", "enabled": False, "roles": ["data_engineer"]},
)
#: The page test's `CUSTOM`: one custom role, *Night desk*.
CUSTOM: tuple[dict[str, Any], ...] = ({"id": "night-desk", "name": "Night desk", "rights": ["investigate", "read_reports"]},)
#: On Entra ID, the values this deployment's administrators set (ADR-148 Amendment 15).
ENTRA_SETS = frozenset({"clearance", "org_unit"})


class Directory(FindsPeople):
    """`IdentityAdmin.list_people` over the world's people: each call counted (`asked`), so a refusal can show nothing was asked.
    `find_people` (Admin › People's Filter) is the adapters' own, over this read."""

    def __init__(self, asked: list[str]) -> None:
        self.asked = asked

    async def list_people(self) -> list[Any]:
        from schemas.admin import PersonAccount

        self.asked.append("list_people")
        return [PersonAccount(**person) for person in PEOPLE]


def entra_directory(asked: list[str]) -> Any:
    """An `EntraPeopleAdmin` (the route's own `isinstance` decides the kind) over a store holding only what its administrators set."""
    from services.api.entra_people import EntraPeopleAdmin

    class _Entra(EntraPeopleAdmin):
        async def list_people(self) -> list[Any]:
            from schemas.admin import PersonAccount

            asked.append("list_people")
            return [PersonAccount(**person) for person in PEOPLE]

    return _Entra(SimpleNamespace(by_administrator=ENTRA_SETS))  # type: ignore[arg-type]


class CustomRoles:
    """`CustomRoleStore.all` over the world's custom roles, at one version and one moment; each call counted."""

    def __init__(self, asked: list[str]) -> None:
        self.asked = asked

    async def all(self, today: Any) -> list[Any]:
        from schemas.admin import CustomRole

        self.asked.append("custom_roles")
        return [CustomRole(id=r["id"], name=r["name"], version=1, rights=r["rights"], changed_by="admin-unit-1",
                           changed_at=CHANGED_AT) for r in CUSTOM]  # fmt: skip


class Audit:
    async def record(self, **kwargs: Any) -> None:
        return None


def goldens_for(path: str, readers: Sequence[str]) -> list[Golden]:
    return [Golden(READERS[name].world, name, [Ask(path=path)]) for name in readers]


#: What each route module's last run asked of the stores, by golden: a refusal golden is held to asking nothing.
LAST_ASKED: dict[str, dict[str, list[str]]] = {}


def _giving(value: Any) -> Any:
    def given() -> Any:
        return value

    return given


def _body(response: Any) -> Any:
    return response.json() if response.headers.get("content-type", "").startswith("application/json") else response.text


def run_route(route_id: str, chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    """Each golden's requests, as its reader, against the real app with the stores above; `{file name: document}`."""
    from fastapi.testclient import TestClient
    from services.api.app import app, get_audit, get_custom_roles, get_identity_admin, get_principal

    client = TestClient(app)
    out: dict[str, Any] = {}
    LAST_ASKED[route_id] = {}
    for golden in chosen:
        reader = READERS[golden.reader]
        asked: list[str] = []
        directory: Any = entra_directory(asked) if reader.world == "entra" else Directory(asked)
        # Each stand-in is handed over by a closure, never as a parameter's default: FastAPI reads a default as a query parameter
        # and copies it, and a copy's calls would not be counted.
        app.dependency_overrides[get_principal] = _giving(reader.principal)
        app.dependency_overrides[get_identity_admin] = _giving(directory)
        app.dependency_overrides[get_custom_roles] = _giving(CustomRoles(asked))
        app.dependency_overrides[get_audit] = Audit
        answers = []
        for ask in golden.asks:
            response = client.request(ask.method, ask.path, params=ask.query, headers={"Authorization": "Bearer golden"})
            answers.append({"method": ask.method, "path": ask.path, "query": dict(ask.query),
                            "status": response.status_code, "body": _body(response)})  # fmt: skip
        LAST_ASKED[route_id][golden.name] = list(asked)
        out[golden.name] = {
            "route": route_id,
            "world": golden.world,
            "reader": golden.reader,
            "clearance": reader.principal.clearance,
            "levels": {},
            "written_by": f"python -m scripts.page_goldens --write {route_id}",
            "answers": answers,
        }
    return out
