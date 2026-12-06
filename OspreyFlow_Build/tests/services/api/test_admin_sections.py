"""The Admin place's sections (`06_DECISIONS.md` ADR-145 decision 5, ADR-110 Amendment 14): each is
offered only to a holder of its right, and **each section's routes refuse a principal without that
right** (rule 3: hiding a section is never the control).

Since 0.7.5 the sections are the page service's (`apps/pages/server/admin/`): one module each, listed
in `sections.ts`'s `SECTIONS`, each declaring its `id` and its `right` (`section.ts`'s `AdminSection`).
Until slice D3 this test read the React workspace's screens (`admin/sections.json`, `AdminPlace.tsx`);
the workspace is deleted, and the module stopped collecting (CI run 46920687213). It reads the page
service's modules now, with the same four rules.

A section's routes are read from the code, not a hand-kept list: every Conduit path its module builds
with `conduit.ts`'s `v1(...)` (a string argument is the segment, any other argument a path
parameter), in its own file and in every module of the page service it imports, whole (`views/`
holds words and builds no path; `conduit.ts` defines `v1`). They are matched to the Conduit's routes
as the place test matches them, and a route's checks are read as that test reads them
(`test_place_routes.py`'s `_checks`: its decorator's right, its signature's Studio role, the
administrator role; never a check inside its body). Then:

1. every route a section calls declares the section's right, but for the reads `SHARED` names for
   that section, each with its reason (`test_each_section_s_routes_need_its_right`);
2. over HTTP, a principal holding every right but the section's is refused on each of them;
3. every `/v1/admin` route is some section's, or recorded here with its reason; every module of the
   folder that declares an `AdminSection` is listed in `SECTIONS`, imported from the module that
   declares it.

Shown red: a route declaring another right, a route with its check removed, a planted module calling
another section's route, and a `SECTIONS` entry imported from another module are each found.

What the walk cannot see: a path built by anything but `v1(...)`, or a `v1(...)` call whose arguments
span a nested call with a comma. `test_every_conduit_call_in_a_section_is_a_v1_call` holds the first:
no `/v1/` path is written out in a section's modules.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pytest
from fastapi import Depends, FastAPI
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from schemas.domain import Principal
from schemas.rights import Right
from tests.services.api.test_place_routes import _checks, _path, _routes

CORE = Path(__file__).resolve().parents[4] / "OspreyFlow_Core"
SERVER = CORE / "apps/pages/server"
ADMIN = SERVER / "admin"
SECTIONS_TS = ADMIN / "sections.ts"
COMING_TS = ADMIN / "coming.ts"

#: Modules the walk does not enter: the words (no path is built there), the helper that defines `v1`,
#: and the forwarder's helper that tells a `/v1` path from another (it builds none).
NOT_WALKED = ("views/", "conduit.ts", "v1.ts")

#: `/v1/admin` routes no section calls, each with its reason.
NOT_A_SECTION_S = {
    # Monitoring › Lists calls these (`test_place_routes.py`'s first rule).
    r"^/v1/admin/screening-lists": "Monitoring › Lists",
    # ADR-090 Amendment 4 (L2.7): Admin's Proposed types is removed, proposals being decided on
    # the Studio's Model tab. These routes stay for the proposals that name no dataset (ADR-143
    # decision 5: the administrator's promotion "remains only" for those), with no screen of their
    # own; the list names no other, in its query
    # (`test_link_type_routes.py`'s `test_the_administrators_list_holds_no_proposal_that_names_a_dataset`).
    r"^/v1/admin/link-types(/\{proposal_id\}/(promote|reject)|/retire)?$": (
        "the proposals naming no dataset, decided by the API alone since L2.7"
    ),
    # 0.7.5 slice D3: the React workspace's People (a person's ownership) and Maps (build the
    # basemap) screens called these; no page of the page service does yet. Each keeps its own check
    # (`test_the_routes_no_section_calls_still_declare_a_right`).
    r"^/v1/admin/people/\{user_id\}/ownership$": "the React People screen's, deleted with D3",
    r"^/v1/admin/geospatial/build-basemap$": "the React Maps screen's, deleted with D3",
}

#: The recorded routes no section calls that are not open by design, with the right each must still declare.
NO_SECTION_S_RIGHT = {
    "/v1/admin/people/{user_id}/ownership": "manage_people",
    "/v1/admin/geospatial/build-basemap": "manage_geospatial",
}

_IMPORT = re.compile(r"""^import\s+(?!type\b)[^;]*?\s+from\s+"(\.{1,2}/[^"]+)";""", re.M)
_SECTION_IMPORT = re.compile(r"""^import \{ (\w+) \} from "\./(\w+)\.js";""", re.M)
_SECTIONS_LIST = re.compile(r"export const SECTIONS: readonly AdminSection\[\] = \[(.*?)\];", re.S)
_DECLARED = re.compile(r"export const (\w+): AdminSection = \{(.*?)\n\};", re.S)
_V1 = re.compile(r"\bv1\(([^()]*)\)")
_STRING = re.compile(r"""^\s*["']([^"']*)["']\s*$""")


def _field(body: str, name: str) -> str:
    found = re.search(rf'^\s*{name}: "([^"]+)",', body, re.M)
    assert found, f"no {name} in a section's declaration"
    return found.group(1)


def sections(admin: Path = ADMIN) -> list[dict[str, str]]:
    """`SECTIONS`, in its order: each section's id, right and the module (relative to `admin`) it
    is imported from, read from that module's own declaration."""
    text = (admin / "sections.ts").read_text(encoding="utf-8")
    imported = {name: f"{module}.ts" for name, module in _SECTION_IMPORT.findall(text)}
    listed = _SECTIONS_LIST.search(text)
    assert listed, "sections.ts's SECTIONS was not found"
    out = []
    for name in re.findall(r"\b(\w+)\b", listed.group(1)):
        module = imported.get(name)
        assert module, f"{name} is listed in SECTIONS and imported from no module of the folder"
        declared = dict(_DECLARED.findall((admin / module).read_text(encoding="utf-8")))
        body = declared.get(name, "")
        out.append({"name": name, "module": module, "id": _field(body, "id") if body else "",
                    "right": _field(body, "right") if body else ""})  # fmt: skip
    return out


def _walk(server: Path, module: Path) -> list[Path]:
    """The module and every page-service module it imports, whole, but `NOT_WALKED`."""
    seen: list[Path] = []
    queue = [module.resolve()]
    while queue:
        path = queue.pop()
        if path in seen or not path.is_file():
            continue
        rel = path.relative_to(server.resolve()).as_posix()
        if rel.startswith(NOT_WALKED):
            continue
        seen.append(path)
        for spec in _IMPORT.findall(path.read_text(encoding="utf-8")):
            target = (path.parent / spec).resolve()
            if target.suffix == ".js":
                target = target.with_suffix(".ts")
            if target.is_relative_to(server.resolve()):
                queue.append(target)
    return seen


def _fragment(arguments: str) -> str:
    parts = []
    for argument in arguments.split(","):
        literal = _STRING.match(argument)
        parts.append(literal.group(1) if literal else "{x}")
    return "/v1/" + "/".join(parts)


def module_paths(module: Path, server: Path = SERVER) -> list[str]:
    """Every Conduit path the module's walk builds, as `/v1/a/{x}/b` (a parameter as `{x}`)."""
    return [_fragment(args) for path in _walk(server, module)
            for args in _V1.findall(path.read_text(encoding="utf-8"))]  # fmt: skip


def _reached(fragments: list[str], routes: list[APIRoute]) -> list[APIRoute]:
    """The routes a fragment names: segment by segment, a parameter on either side matching any one
    segment (`v1("admin", "schedules", id, action)` names `/v1/admin/schedules/{recipe_id}/run`)."""
    out = []
    for route in routes:
        theirs = re.sub(r"\{[a-z_]+(?::path)?\}", "{x}", route.path).split("/")
        for fragment in fragments:
            ours = fragment.split("/")
            if len(ours) == len(theirs) and all(a == b or "{x}" in (a, b) for a, b in zip(ours, theirs, strict=True)):
                out.append(route)
                break
    return out


#: Routes a section reads that are not the section's own, by route name: the sections that read
#: each, and why. Only these are passed over, and only for those sections: any other route a section
#: calls must declare the section's right, so a route whose check is removed is found
#: (`test_a_route_with_its_check_removed_is_found`).
SHARED: dict[str, tuple[frozenset[str], str]] = {
    "get_handling_scheme_route": (
        frozenset({"people", "dashboards"}),
        "the deployment's classifications and handling codes, open to every signed-in person "
        "(People's access editor, Dashboards' clearance)",
    ),
    # The person's own identity and rights, open to every signed-in person: a section reads them to
    # decide what to offer, never as the section's own data (rule 3 holds on each write it then makes).
    "me_route": (frozenset({"people"}), "the person's own identity"),
    # Units reads them to offer Remove to a holder of manage_organisation alone (C3, R101).
    "my_rights_route": (frozenset({"people", "roles", "themes", "units"}), "the person's own rights"),
    # The deployment's look, read by every page to draw itself; its writes need administer_system.
    "get_appearance_route": (frozenset({"themes"}), "the deployment's look, every page's"),
    "get_appearance_logo_route": (frozenset({"themes"}), "the deployment's logo, every page's"),
}
#: Until 0.7.5 this also passed over `schedule_preview_route` for Operations (ADR-145 Amendment 1):
#: the React screen's *Change schedule* preview called it; the page service's Operations does not.


def section_routes(module: Path, routes: list[APIRoute], section: str, server: Path = SERVER) -> list[APIRoute]:
    """The routes a section's module calls that are its own: all but what `SHARED` names for it."""
    return [r for r in _reached(module_paths(module, server), routes)
            if section not in SHARED.get(r.name, (frozenset(), ""))[0]]  # fmt: skip


def unguarded(right: str, routes: list[APIRoute]) -> list[tuple[str, str, list[str]]]:
    return [
        (sorted(r.methods or {"GET"})[0], r.path, sorted(_checks(r)))
        for r in routes
        if right not in _checks(r)
    ]


#: A section that reads a reference catalogue any signed-in person may read
#: (`test_route_rights.py`'s `REFERENCE_CATALOGUES`), named here with exactly the routes it reads
#: so: opening the section needs its right, but the catalogue never did, so it cannot loosen it.
#: L2.7: Policies' Grading scheme, over `GET /v1/grading-scheme` (ADR-143 decision 11), alone.
REFERENCE_READS: dict[str, set[str]] = {"grading-scheme": {"/v1/grading-scheme"}}


#: A route a section holds behind a right of its own, narrower than the section's, with why: the section's page offers it
#: only to that right's holders, and the route refuses everyone else. Each is checked against its own right (both cases
#: below), never left unchecked.
NARROWER: dict[tuple[str, str, str], tuple[str, str]] = {
    # FC13 (R101): Admin › Menu's order is set by Administer system, never by Manage people.
    ("menu", "PUT", "/v1/admin/menu/order"): ("administer_system", "the menu's order: R101"),
    # C3 (R101): a unit is removed only by a holder of Manage the organisation.
    ("units", "DELETE", "/v1/admin/units/{name}"): ("manage_organisation", "unit removal: R101, C3"),
    # ADR-145 Amendment 25 (R126, S1): and a unit is added only by a holder of it.
    ("units", "POST", "/v1/admin/units"): ("manage_organisation", "adding a unit: R126"),
}


def _right_of(section: str, right: str, route: Any) -> str:
    """The right `route` must need: its narrower one where `NARROWER` names it, else the section's."""
    method = sorted(route.methods or {"GET"})[0]
    return NARROWER.get((section, method, route.path), (right, ""))[0]


def _guarded_part(section: str, routes: list[Any]) -> list[Any]:
    return [r for r in routes if r.path not in REFERENCE_READS.get(section, set())]


def _ids() -> list[str]:
    return [s["id"] for s in sections()]


def _one(section: str) -> dict[str, str]:
    return next(s for s in sections() if s["id"] == section)


@pytest.mark.parametrize("section", _ids())
def test_each_section_s_routes_need_its_right(section: str) -> None:
    s = _one(section)
    routes = section_routes(ADMIN / s["module"], _routes(), section)
    assert routes, f"{section}: its module's walk found no route; the scan is not reading it"
    guarded = _guarded_part(section, routes)
    assert [u for r in guarded for u in unguarded(_right_of(section, s["right"], r), [r])] == []
    # A narrower right named for a route this section does not call is a stale entry.
    called = {(sorted(r.methods or {"GET"})[0], r.path) for r in guarded}
    assert {(m, p) for (sec, m, p) in NARROWER if sec == section} <= called


def test_a_section_reading_a_reference_catalogue_reads_it_and_nothing_unguarded() -> None:
    """Each section named in `REFERENCE_READS` calls exactly those routes, each one a reference
    catalogue of `test_route_rights.py` (so the exemption can neither hide another route nor name
    a route that holds a unit's data)."""
    from tests.services.api.test_route_rights import REFERENCE_CATALOGUES

    by_path = {r.path: r for r in _routes()}
    for section, paths in REFERENCE_READS.items():
        s = _one(section)
        walked = {r.path for r in section_routes(ADMIN / s["module"], _routes(), section)}
        assert walked == paths, (section, walked)
        assert {by_path[p].endpoint.__name__ for p in paths} <= REFERENCE_CATALOGUES


def test_every_section_s_right_is_a_right() -> None:
    rights = {r.value for r in Right}
    assert {s["right"] for s in sections()} <= rights
    coming = re.findall(r'^\s*right: "([^"]+)",', COMING_TS.read_text(encoding="utf-8"), re.M)
    assert set(coming) <= rights


@pytest.mark.parametrize("section", _ids())
def test_each_section_s_routes_refuse_a_principal_without_its_right(section: str) -> None:
    """Over HTTP, without the stores: a principal holding every right but the section's, granted
    singly, is refused on each of the section's routes by the right's own check (403
    `right_required`), never answered."""
    from services.api.app import app, get_principal

    s = _one(section)
    routes = _guarded_part(section, section_routes(ADMIN / s["module"], _routes(), section))
    def without(right: str) -> Principal:
        return Principal(id=f"section-{section}", clearance="SECRET", org_unit="unit-1",
                         roles=[f"right:{r.value}" for r in Right if r.value != right])  # fmt: skip

    who = without(s["right"])
    app.dependency_overrides[get_principal] = lambda: who
    client = TestClient(app, raise_server_exceptions=False)
    answers: list[tuple[str, int, str]] = []
    try:
        for route in routes:
            method = sorted(route.methods or {"GET"})[0]
            # A route behind a narrower right is refused to whoever lacks that one (`NARROWER`).
            who = without(_right_of(section, s["right"], route))
            response = client.request(
                method, _path(route), headers={"Authorization": "Bearer x"}, json={}
            )
            answers.append(
                (route.path, response.status_code, s["right"] if "right_required" in response.text else "")
            )
    finally:
        app.dependency_overrides.pop(get_principal, None)
    # A section reading only a reference catalogue has none to refuse (`REFERENCE_READS`).
    assert answers or section in REFERENCE_READS, section
    assert all(code == 403 and why for _, code, why in answers), answers


def test_every_admin_route_is_some_section_s() -> None:
    routes = _routes()
    covered = {r.path for s in sections() for r in section_routes(ADMIN / s["module"], routes, s["id"])}
    left = sorted({r.path for r in routes if r.path.startswith("/v1/admin/")} - covered)
    unexplained = [p for p in left if not any(re.search(rule, p) for rule in NOT_A_SECTION_S)]
    assert unexplained == []
    # Each recorded reason still names a route that exists and no section calls.
    for rule in NOT_A_SECTION_S:
        assert any(re.search(rule, p) for p in left), rule


def test_the_routes_no_section_calls_still_declare_a_right() -> None:
    by_path: dict[str, set[str]] = {}
    for route in _routes():
        by_path.setdefault(route.path, set()).update(_checks(route))
    for path, right in NO_SECTION_S_RIGHT.items():
        assert right in by_path.get(path, set()), (path, sorted(by_path.get(path, set())))


def test_every_declared_section_is_listed_from_its_own_module() -> None:
    """Every `AdminSection` a module of the folder declares is in `SECTIONS`, imported from the
    module that declares it, with an id and a right (`sections()` reads each declaration)."""
    declared = {
        (name, path.name)
        for path in sorted(ADMIN.glob("*.ts"))
        for name, _ in _DECLARED.findall(path.read_text(encoding="utf-8"))
    }
    listed = {(s["name"], s["module"]) for s in sections()}
    assert listed == declared
    assert all(s["id"] and s["right"] for s in sections())


def test_every_conduit_call_in_a_section_is_a_v1_call() -> None:
    """The walk reads `v1(...)`: a path written out as text would escape it."""
    written = [
        f"{path.relative_to(SERVER).as_posix()}:{n}"
        for s in sections()
        for path in _walk(SERVER, ADMIN / s["module"])
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1)
        if re.search(r"""["'`]/v1/""", line) and not line.lstrip().startswith(("*", "//", "/*"))
    ]
    assert written == []


# ---- shown red (rule 15) -------------------------------------------------------------------------


def test_a_route_declaring_another_right_is_found() -> None:
    """A real route declaring another section's right, at a path the Datasets module calls."""
    from services.api.app import require_right

    planted = FastAPI()

    @planted.get("/v1/admin/datasets", dependencies=[Depends(require_right(Right.MANAGE_PEOPLE))])
    async def admin_datasets_route() -> list[str]:
        return []

    routes = [r for r in planted.routes if isinstance(r, APIRoute)]
    found = section_routes(ADMIN / "datasets.ts", routes, "datasets")
    assert unguarded("administer_system", found) == [("GET", "/v1/admin/datasets", ["manage_people"])]


def test_a_route_with_its_check_removed_is_found() -> None:
    """The Datasets route as it is, but with its `require_right` taken away: it answers everyone."""
    planted = FastAPI()

    @planted.put("/v1/admin/datasets/{dataset_id}/egress")
    async def set_dataset_egress_route(dataset_id: str) -> str:
        return dataset_id

    routes = [r for r in planted.routes if isinstance(r, APIRoute)]
    found = section_routes(ADMIN / "datasets.ts", routes, "datasets")
    assert unguarded("administer_system", found) == [("PUT", "/v1/admin/datasets/{dataset_id}/egress", [])]


def test_each_shared_read_is_read_by_exactly_the_sections_named() -> None:
    routes = {r.name: r for r in _routes()}
    assert not _checks(routes["get_handling_scheme_route"]), "the handling scheme is no longer open"
    for name, (named, _) in SHARED.items():
        readers = {
            s["id"] for s in sections()
            if routes[name] in _reached(module_paths(ADMIN / s["module"]), [routes[name]])
        }  # fmt: skip
        assert readers == named, name


def test_a_planted_module_calling_another_section_s_route_is_found(tmp_path: Path) -> None:
    """A Datasets module that also lists the people, through a helper it imports, as the real
    modules are laid out (the People section's helpers are modules of the folder)."""
    server = tmp_path / "server"
    (server / "admin").mkdir(parents=True)
    (server / "conduit.ts").write_text("export function v1(...s: string[]): string { return s.join('/'); }\n")
    (server / "admin/helper.ts").write_text(
        'import { v1 } from "../conduit.js";\nexport const people = () => v1("admin", "people");\n'
    )
    (server / "admin/datasets.ts").write_text(
        'import { v1 } from "../conduit.js";\nimport { people } from "./helper.js";\n'
        'export const list = () => [v1("admin", "datasets"), people()];\n'
    )
    routes = section_routes(server / "admin/datasets.ts", _routes(), "datasets", server)
    assert ("GET", "/v1/admin/people", ["manage_people"]) in unguarded("administer_system", routes)
    # Without the helper's import, nothing of People's is read.
    (server / "admin/datasets.ts").write_text(
        'import { v1 } from "../conduit.js";\nexport const list = () => [v1("admin", "datasets")];\n'
    )
    assert unguarded("administer_system", section_routes(server / "admin/datasets.ts", _routes(), "datasets", server)) == []


def test_a_sections_entry_imported_from_another_module_is_found(tmp_path: Path) -> None:
    """`SECTIONS` naming a section imported from a module that does not declare it is refused."""
    admin = tmp_path / "admin"
    admin.mkdir()
    for name in ("datasets.ts", "system.ts"):
        (admin / name).write_text((ADMIN / name).read_text(encoding="utf-8"))
    (admin / "sections.ts").write_text(
        'import { datasets } from "./system.js";\n'
        "export const SECTIONS: readonly AdminSection[] = [\n  datasets,\n];\n"
    )
    found = sections(admin)
    assert found[0]["id"] == "" and found[0]["right"] == ""
    (admin / "sections.ts").write_text(
        'import { datasets } from "./datasets.js";\n'
        "export const SECTIONS: readonly AdminSection[] = [\n  datasets,\n];\n"
    )
    assert sections(admin)[0]["id"] == "datasets"
