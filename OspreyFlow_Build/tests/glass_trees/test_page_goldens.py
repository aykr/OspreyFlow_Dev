"""The page goldens (slice GR3b1, build GR3; the owner's (B) of 25 November 2026 and his rulings on GR3b's three questions:
one part per route, the report route first; the drift check in `make test`; regenerating a separate step run on purpose).

A GOV.UK page's fixture Conduit answers from **the real route's own answers**, written by the route run in-process over
synthetic worlds (`tests/glass_trees/page_goldens/`, one module per route) into
`OspreyFlow_Core/apps/pages/test/goldens/<route-id>/<world>.<reader>.json`, and served to the page tests by
`apps/pages/test/support/goldenConduit.ts`. This file is the drift check: it runs every registered route again, now, and
fails when what is on disk is not what the route answers. The goldens are written again only by
`python -m scripts.page_goldens --write [<route-id>]` (run from `OspreyFlow_Core`), never by a test.

Which test fails if the invariant is broken (rule 12), each shown red by a planted fault at its real call site (rule 15):

* a golden that is not what the route answers now (one count edited by hand)           -> `test_each_golden_is_what_the_route_answers_now`
* the route renaming a field in its answer, unseen by a check of statuses alone          -> `test_a_field_the_route_renames_is_named_with_its_route_and_world`
* a golden left behind when its world leaves the registry                                -> `test_a_golden_whose_world_is_gone_is_an_orphan`
* a registered world with no golden, read as empty                                       -> `test_a_world_with_no_golden_names_the_command_that_writes_it`
* a golden that takes `generated_at` or `as_of` from the wall clock                      -> `test_two_runs_a_day_apart_write_the_same_bytes`
* the OFFICIAL reader's figures counting what only the SECRET reader may see (I15)       -> `test_the_official_readers_golden_holds_only_what_they_may_see`
* a refusal golden that says other than the route (403 for no level)                     -> `test_the_refusal_goldens_are_the_routes_own`
* a world that opens a connection to a store                                             -> `test_no_world_opens_a_connection`
* a writer that rewrites another route's files, or reorders keys                         -> `test_the_writer_rewrites_only_the_named_route_and_nothing_unchanged`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): `OspreyFlow_Core/apps/pages/test/goldens/` (every golden, by
route) and `OspreyFlow_Build/tests/glass_trees/page_goldens/` (the registry and its worlds, imported). It writes nothing into
the repository: every plant changes an in-memory copy, and the writer's case writes into `tmp_path`. The route runs in
process with stores answering from memory (no database, no port); `ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9` closes the rest, and
the machinery itself refuses any connection while a route runs.
"""

from __future__ import annotations

import json
import shutil
from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from tests.glass_trees import page_goldens
from tests.glass_trees.page_goldens import report_route

ROUTE = report_route.ROUTE_ID
COMMAND = f"python -m scripts.page_goldens --write {ROUTE}"


@pytest.fixture(scope="module")
def now_answers() -> dict[str, str]:
    """What the report route answers now, for every registered world and reader: computed once for the file."""
    return page_goldens.compute(ROUTE)


@pytest.fixture
def disk() -> dict[str, str]:
    return page_goldens.on_disk(ROUTE)


def body_of(text: str, at: int = 0) -> Any:
    return json.loads(text)["answers"][at]["body"]


# ------------------------------------------------------------------------------------------------ 1. the drift check


def test_each_golden_is_what_the_route_answers_now(now_answers: dict[str, str], disk: dict[str, str]) -> None:
    assert page_goldens.drift(ROUTE, now_answers, disk) == [], f"the goldens have drifted: run `{COMMAND}`"
    # The registry is not empty and every file is one of its worlds: the comparison above compared something.
    assert set(now_answers) == set(disk) and len(disk) >= 10


def test_the_drift_check_fails_for_a_count_edited_by_hand(now_answers: dict[str, str], disk: dict[str, str]) -> None:
    """Rule 15: a golden edited by hand (one count changed, the shape a hand edit leaves) is named, with its field."""
    name = "main.official-editor.json"
    edited = json.loads(disk[name])
    edited["answers"][0]["body"]["alerts_total"] += 1
    planted = {**disk, name: page_goldens.render(edited)}
    problems = page_goldens.drift(ROUTE, now_answers, planted)
    assert any(name in p and "alerts_total" in p for p in problems), problems


# ------------------------------------------------------------------------------------------------ 2. the route changes what it answers


def _renaming(monkeypatch: pytest.MonkeyPatch) -> None:
    """The plant at the route's real call site: FastAPI's own serialisation of the route's answer, with one field renamed."""
    import fastapi.routing

    real = fastapi.routing.serialize_response

    async def renamed(*args: Any, **kwargs: Any) -> Any:
        out = await real(*args, **kwargs)
        # FastAPI's fast path answers JSON bytes (Pydantic's `dump_json`); the other path a dict. Either is renamed.
        loaded = json.loads(out) if isinstance(out, bytes) else out
        if isinstance(loaded, dict) and "alerts_total" in loaded:
            loaded["alerts_raised"] = loaded.pop("alerts_total")
            return json.dumps(loaded).encode() if isinstance(out, bytes) else loaded
        return out

    monkeypatch.setattr(fastapi.routing, "serialize_response", renamed)


def statuses_only(now: dict[str, str], disk: dict[str, str]) -> list[str]:
    """The weaker check the plant must beat: one that compares statuses alone."""
    found = []
    for name in sorted(set(now) & set(disk)):
        if [a["status"] for a in json.loads(now[name])["answers"]] != [a["status"] for a in json.loads(disk[name])["answers"]]:
            found.append(name)
    return found


def test_a_field_the_route_renames_is_named_with_its_route_and_world(
    disk: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    only = {"main.official-editor.json"}
    _renaming(monkeypatch)
    changed = page_goldens.compute(ROUTE, only=only)
    subset = {k: v for k, v in disk.items() if k in only}
    assert statuses_only(changed, subset) == [], "the plant changes no status, so a check of statuses alone misses it"
    problems = page_goldens.drift(ROUTE, changed, subset)
    assert any(ROUTE in p and "main.official-editor" in p and "alerts_total" in p for p in problems), problems
    assert any("alerts_raised" in p for p in problems), problems


# ------------------------------------------------------------------------------------------------ 3. and 4. orphans and missing goldens


def test_a_golden_whose_world_is_gone_is_an_orphan(now_answers: dict[str, str], disk: dict[str, str]) -> None:
    gone = "main.secret-editor.json"
    without = {k: v for k, v in now_answers.items() if k != gone}
    problems = page_goldens.drift(ROUTE, without, disk)
    assert any(gone in p and "orphan" in p for p in problems), problems


def test_an_orphan_is_found_from_the_registry_itself(monkeypatch: pytest.MonkeyPatch, disk: dict[str, str]) -> None:
    """The same, with the world taken out of the registry where the registry is read (not a dictionary edited after)."""
    kept = [g for g in report_route.goldens() if g.name != "empty.secret-editor.json"]
    monkeypatch.setattr(report_route, "goldens", lambda: kept)
    assert "empty.secret-editor.json" not in page_goldens.names(ROUTE)
    problems = page_goldens.drift(ROUTE, {g.name: disk[g.name] for g in kept}, disk)
    assert any("empty.secret-editor.json" in p and "orphan" in p for p in problems), problems


def test_a_world_with_no_golden_names_the_command_that_writes_it(now_answers: dict[str, str], disk: dict[str, str]) -> None:
    gone = "past-the-bound.official-editor.json"
    problems = page_goldens.drift(ROUTE, now_answers, {k: v for k, v in disk.items() if k != gone})
    assert any(gone in p and COMMAND in p for p in problems), problems


def test_a_route_folder_no_module_registers_is_an_orphan(tmp_path: Path) -> None:
    (tmp_path / ROUTE).mkdir()
    (tmp_path / "no-such-route").mkdir()
    assert page_goldens.unregistered(tmp_path) == ["no-such-route"]
    assert page_goldens.unregistered(page_goldens.GOLDENS) == []


# ------------------------------------------------------------------------------------------------ 5. the clock


def _wall_clock_a_day_later(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every clock module's `datetime` made to say it is a day later than it is: the next day's run, today."""
    import importlib
    from datetime import datetime

    class Later(datetime):
        @classmethod
        def now(cls, tz: Any = None) -> Any:
            return datetime.now(tz) + timedelta(days=1)

    for module in report_route.CLOCK_MODULES:
        monkeypatch.setattr(importlib.import_module(module), "datetime", Later)


def test_two_runs_a_day_apart_write_the_same_bytes(now_answers: dict[str, str], monkeypatch: pytest.MonkeyPatch) -> None:
    only = {"main.official-editor.json", "empty.official-viewer.json"}
    _wall_clock_a_day_later(monkeypatch)
    later = page_goldens.compute(ROUTE, only=only)
    assert later == {k: now_answers[k] for k in only}


def test_the_clock_check_fails_for_generated_at_from_the_wall_clock(
    now_answers: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15: the report module left out of the modules whose clock is fixed, so `generated_at` is the wall clock's."""
    only = {"main.official-editor.json"}
    _wall_clock_a_day_later(monkeypatch)
    monkeypatch.setattr(report_route, "CLOCK_MODULES", tuple(m for m in report_route.CLOCK_MODULES if m != "services.api.reports"))
    later = page_goldens.compute(ROUTE, only=only)
    problems = page_goldens.drift(ROUTE, later, {k: now_answers[k] for k in only})
    assert any("generated_at" in p for p in problems), problems


# ------------------------------------------------------------------------------------------------ 6. access control, the read (rule 4; I15)


def _counted(body: dict[str, Any]) -> dict[str, Any]:
    monitoring = body["monitoring"]
    return {
        "total": body["alerts_total"],
        "raised": sum(c["count"] for c in monitoring["raised_by_rule"]),
        "open": sum(c["count"] for c in monitoring["open_by_source"]),
        "held": body["held"],
    }


def official_leaks(body: dict[str, Any]) -> list[str]:
    """Every way the OFFICIAL reader's main golden shows what only the SECRET reader may see (the scenario's
    `hidden_counts_leak`, run on this world's own figures: 7 typology alerts, 8 raised of every kind, 5 open, 2 held)."""
    found: list[str] = []
    counted = _counted(body)
    expected = report_route.OFFICIAL_MAIN
    for key, value in expected.items():
        if counted[key] != value:
            found.append(f"the official reader's {key} is {counted[key]!r}, not the {value!r} they may see")
    if report_route.SECRET_ONLY_TYPOLOGY in json.dumps(body):
        found.append("a typology that only the secret reader may see is in the official reader's figures")
    return found


def test_the_official_readers_golden_holds_only_what_they_may_see(now_answers: dict[str, str], disk: dict[str, str]) -> None:
    for answers in (now_answers, disk):
        assert official_leaks(body_of(answers["main.official-editor.json"])) == []
        secret = body_of(answers["main.secret-editor.json"])
        assert report_route.SECRET_ONLY_TYPOLOGY in json.dumps(secret), "the secret reader's own figures hold the secret typology"
        assert _counted(secret)["total"] > _counted(body_of(answers["main.official-editor.json"]))["total"]
        assert _counted(secret)["held"]["held"] == 3, "a held row only the secret reader may see is counted for them alone"
        # The bound is counted from what the reader sees: past it for the secret reader, under it for the official one.
        assert json.loads(answers["past-the-bound.secret-editor.json"])["answers"][0]["status"] == 409
        assert json.loads(answers["past-the-bound.official-editor.json"])["answers"][0]["status"] == 200


def test_the_leak_check_fails_for_one_identity_read_for_every_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15, the fault I15 names: the stand-in under the route reads one identity that sees everything, for every reader."""
    monkeypatch.setattr(report_route, "seen_by", lambda alerts, reader: list(alerts))
    planted = page_goldens.compute(ROUTE, only={"main.official-editor.json"})
    leaks = official_leaks(body_of(planted["main.official-editor.json"]))
    assert any("total" in m for m in leaks) and any("only the secret reader" in m for m in leaks), leaks


def test_the_held_rows_stand_in_asks_for_the_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the held rows' stand-in counted as one identity that sees every row shows the official reader the secret row."""
    monkeypatch.setattr(report_route, "held_seen_by", lambda rows, reader: list(rows))
    planted = page_goldens.compute(ROUTE, only={"main.official-editor.json"})
    assert any("held" in m for m in official_leaks(body_of(planted["main.official-editor.json"])))


# ------------------------------------------------------------------------------------------------ 7. the refusals


def refusal_problems(answers: dict[str, str]) -> list[str]:
    found: list[str] = []

    def one(name: str, at: int = 0) -> tuple[int, Any]:
        answer = json.loads(answers[name])["answers"][at]
        return answer["status"], answer["body"]

    right = (403, {"detail": {"error": "right_required", "right": "read_reports"}})
    for name in ("main.no-right.json", "missing.no-right.json"):
        if one(name) != right:
            found.append(f"{name}: {one(name)!r} is not the right's own refusal, asked before the case")
    missing = (404, {"error": "investigation_not_found"})
    for name in ("main.outsider.json", "missing.official-editor.json"):
        if one(name) != missing:
            found.append(f"{name}: {one(name)!r} is not the answer a case that is not there gets")
    weeks = [a for a in json.loads(answers["main.official-editor.json"])["answers"] if a["query"] == {"weeks": "0"}]
    if [a["status"] for a in weeks] != [422] or weeks[0]["body"]["detail"][0]["loc"] != ["query", "weeks"]:
        found.append("weeks=0 is not FastAPI's own 422 naming the query's weeks")
    return found


def test_the_refusal_goldens_are_the_routes_own(now_answers: dict[str, str], disk: dict[str, str]) -> None:
    assert refusal_problems(now_answers) == []
    assert refusal_problems(disk) == []


def test_a_refusal_hand_written_as_403_for_no_level_is_found(now_answers: dict[str, str], disk: dict[str, str]) -> None:
    name = "main.outsider.json"
    edited = json.loads(disk[name])
    edited["answers"][0].update(status=403, body={"detail": "Forbidden"})
    planted = {**disk, name: page_goldens.render(edited)}
    assert any(name in p for p in refusal_problems(planted))
    assert any(name in p for p in page_goldens.drift(ROUTE, now_answers, planted))


# ------------------------------------------------------------------------------------------------ 10. no live store


def test_no_world_opens_a_connection(monkeypatch: pytest.MonkeyPatch) -> None:
    """The machinery refuses any connection while a route runs; the plant is a stand-in that opens one, as a live store would."""
    import socket

    real = report_route.seen_by

    def connecting(alerts: Any, reader: Any) -> Any:
        socket.create_connection(("127.0.0.1", 9), timeout=1)
        return real(alerts, reader)

    monkeypatch.setattr(report_route, "seen_by", connecting)
    with pytest.raises(page_goldens.NoConnectionError):
        page_goldens.compute(ROUTE, only={"main.official-editor.json"})


# ------------------------------------------------------------------------------------------------ 11. the writer


@pytest.fixture
def copied(tmp_path: Path) -> Iterator[Path]:
    root = tmp_path / "goldens"
    shutil.copytree(page_goldens.GOLDENS, root)
    other = root / "another-route"
    other.mkdir()
    (other / "w.r.json").write_text('{"b": 1, "a": 2}\n', encoding="utf-8")
    yield root


def parsed(answers: dict[str, str]) -> dict[str, Any]:
    return {name: json.loads(text) for name, text in answers.items()}


def _bytes(root: Path) -> dict[str, bytes]:
    return {str(p.relative_to(root)): p.read_bytes() for p in sorted(root.rglob("*.json"))}


def test_the_writer_rewrites_only_the_named_route_and_nothing_unchanged(
    copied: Path, now_answers: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    before = _bytes(copied)
    monkeypatch.setattr(page_goldens, "documents", lambda route_id, **_: parsed(now_answers))
    assert page_goldens.write(ROUTE, root=copied) == []
    assert _bytes(copied) == before, "a write with no change changed a file's bytes, or touched another route's"
    # A changed answer is written, and only its own file.
    changed = parsed(now_answers)
    changed["empty.official-viewer.json"]["answers"][0]["body"]["period_weeks"] = 13
    monkeypatch.setattr(page_goldens, "documents", lambda route_id, **_: changed)
    assert page_goldens.write(ROUTE, root=copied) == ["empty.official-viewer.json"]
    after = _bytes(copied)
    assert {k for k in after if after[k] != before[k]} == {f"{ROUTE}/empty.official-viewer.json"}


def test_the_writer_check_fails_for_a_writer_that_reorders_keys(
    copied: Path, now_answers: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15: a render that does not sort keys (the shape a careless writer leaves) rewrites files that did not change."""
    monkeypatch.setattr(page_goldens, "documents", lambda route_id, **_: parsed(now_answers))
    monkeypatch.setattr(
        page_goldens, "render", lambda doc: json.dumps(dict(reversed(list(doc.items()))), indent=2) + "\n"
    )
    assert page_goldens.write(ROUTE, root=copied) != []


def test_the_writer_removes_an_orphan_of_its_own_route_only(copied: Path, now_answers: dict[str, str], monkeypatch: pytest.MonkeyPatch) -> None:
    (copied / ROUTE / "gone.official-editor.json").write_text("{}\n", encoding="utf-8")
    monkeypatch.setattr(page_goldens, "documents", lambda route_id, **_: parsed(now_answers))
    assert page_goldens.write(ROUTE, root=copied) == ["gone.official-editor.json"]
    assert not (copied / ROUTE / "gone.official-editor.json").exists()
    assert (copied / "another-route" / "w.r.json").exists()


# ------------------------------------------------------------------------------------------------ 12. Admin › People (slice AD3b)
#
# The three reads of the People list (`GET /v1/admin/people`, `/roles`, `/sign-in`), each a route module over `admin_world.py`'s world.
# Which test fails if the invariant is broken (rule 12):
#  * a golden not what its route answers now (a name edited by hand)                     -> `test_each_admin_golden_is_what_its_route_answers_now`
#  * a refusal golden hand-written, or a stand-in asked before the right is checked     -> `test_the_admin_refusals_are_the_routes_own_and_ask_no_store`
#  * a stand-in answering one unit for every reader                                     -> `test_the_other_units_administrator_is_the_routes_own_answer`
#  * a role label copied rather than the route's                                        -> `test_the_role_labels_are_the_routes_own`
#  * a world opening a connection                                                       -> `test_no_admin_world_opens_a_connection`
#  * the writer rewriting another route's files, or bytes with no change                -> `test_writing_one_admin_route_touches_no_other`

from tests.glass_trees.page_goldens import admin_people_route, admin_roles_route, admin_sign_in_route, admin_world  # noqa: E402

ADMIN_ROUTES = [admin_people_route.ROUTE_ID, admin_roles_route.ROUTE_ID, admin_sign_in_route.ROUTE_ID]
RIGHT_REQUIRED = {"detail": {"error": "right_required", "right": "manage_people"}}


@pytest.fixture(scope="module")
def admin_now() -> dict[str, dict[str, str]]:
    return {route: page_goldens.compute(route) for route in ADMIN_ROUTES}


def test_the_admin_routes_are_registered() -> None:
    assert set(ADMIN_ROUTES) <= set(page_goldens.ROUTES)


@pytest.mark.parametrize("route", ADMIN_ROUTES)
def test_each_admin_golden_is_what_its_route_answers_now(route: str, admin_now: dict[str, dict[str, str]]) -> None:
    disk = page_goldens.on_disk(route)
    assert sorted(disk) == sorted(admin_now[route]), f"write them with `python -m scripts.page_goldens --write {route}`"
    assert page_goldens.drift(route, admin_now[route], disk) == []
    # Red: a name edited by hand is named with its route, world and field.
    name = "main.administrator.json"
    edited = json.loads(disk[name])
    body = edited["answers"][0]["body"]
    if route == admin_people_route.ROUTE_ID:
        body[0]["name"] = "Alex Altered"
    elif route == admin_roles_route.ROUTE_ID:
        body["built_in"][0]["label"] = "A label copied in"
    else:
        body["kind"] = "entra"
    found = page_goldens.drift(route, admin_now[route], {**disk, name: page_goldens.render(edited)})
    assert found and all(f.startswith(f"{route} {name}:") for f in found), found


@pytest.mark.parametrize("route", ADMIN_ROUTES)
def test_the_admin_refusals_are_the_routes_own_and_ask_no_store(route: str, admin_now: dict[str, dict[str, str]]) -> None:
    refused = json.loads(page_goldens.on_disk(route)["main.no-right.json"])["answers"][0]
    assert (refused["status"], refused["body"]) == (403, RIGHT_REQUIRED)
    # Asked before anything else the route does: the stand-ins saw no call for the reader without the right.
    page_goldens.compute(route, only={"main.no-right.json", "main.administrator.json"})
    asked = admin_world.LAST_ASKED[route]
    assert asked["main.no-right.json"] == []
    if route != admin_sign_in_route.ROUTE_ID:
        assert asked["main.administrator.json"], "the administrator's read asked nothing: the stand-in is not the route's store"
    # Red: a refusal hand-written as the Conduit's 404 is found by the drift check.
    disk = page_goldens.on_disk(route)
    hand = json.loads(disk["main.no-right.json"])
    hand["answers"][0].update(status=404, body={"detail": "Not Found"})
    assert page_goldens.drift(route, admin_now[route], {**disk, "main.no-right.json": page_goldens.render(hand)})


def test_the_other_units_administrator_is_the_routes_own_answer(monkeypatch: pytest.MonkeyPatch) -> None:
    """The people route lists every person in the realm, whoever asks (`list_people_route`, "Every person in the realm"): the other
    unit's administrator is sent the same four people, written by the route, never a list of this file's making."""
    disk = page_goldens.on_disk(admin_people_route.ROUTE_ID)
    own = json.loads(disk["main.administrator.json"])["answers"][0]["body"]
    other = json.loads(disk["main.other-unit-administrator.json"])["answers"][0]["body"]
    assert [p["name"] for p in own] == ["Alex Example", "Blake Sample", "Casey Test", "Drew Placeholder"]
    assert other == own
    # Red: a stand-in that answers one unit's people (none for this world's other unit) writes another answer, which the drift
    # check refuses and the equality above would not survive.
    async def one_unit(self: Any) -> list[Any]:
        return []

    monkeypatch.setattr(admin_world.Directory, "list_people", one_unit)
    name = "main.other-unit-administrator.json"
    now = page_goldens.compute(admin_people_route.ROUTE_ID, only={name})
    assert json.loads(now[name])["answers"][0]["body"] != own
    assert page_goldens.drift(admin_people_route.ROUTE_ID, now, {name: disk[name]})


def test_the_role_labels_are_the_routes_own() -> None:
    from services.api.app import BUILT_IN_ROLE_LABELS

    body = json.loads(page_goldens.on_disk(admin_roles_route.ROUTE_ID)["main.administrator.json"])["answers"][0]["body"]
    labels = {role["id"]: role["label"] for role in body["built_in"]}
    assert {k: v for k, v in labels.items() if k != "super_user"} == dict(BUILT_IN_ROLE_LABELS)
    assert labels["super_user"] == "Super user"
    assert [(r["id"], r["name"], r["holders"]) for r in body["custom"]] == [("night-desk", "Night desk", 1)]


def test_the_sign_in_kind_is_the_routes_own_on_each_world() -> None:
    disk = page_goldens.on_disk(admin_sign_in_route.ROUTE_ID)
    kind = lambda name: json.loads(disk[name])["answers"][0]["body"]  # noqa: E731
    assert kind("main.administrator.json") == {"kind": "keycloak", "administrator_sets": []}
    assert kind("entra.entra-administrator.json") == {"kind": "entra", "administrator_sets": ["clearance", "org_unit"]}


def test_no_admin_world_opens_a_connection(monkeypatch: pytest.MonkeyPatch) -> None:
    import socket

    async def connecting(self: Any) -> list[Any]:
        socket.create_connection(("127.0.0.1", 9), timeout=0.1)
        return []

    monkeypatch.setattr(admin_world.Directory, "list_people", connecting)
    with pytest.raises(page_goldens.NoConnectionError):
        page_goldens.compute(admin_people_route.ROUTE_ID, only={"main.administrator.json"})


def test_writing_one_admin_route_touches_no_other(tmp_path: Path, admin_now: dict[str, dict[str, str]], monkeypatch: pytest.MonkeyPatch) -> None:
    root = tmp_path / "goldens"
    shutil.copytree(page_goldens.GOLDENS, root)
    before = _bytes(root)
    monkeypatch.setattr(page_goldens, "documents", lambda route_id, **_: parsed(admin_now[route_id]))
    for route in ADMIN_ROUTES:
        assert page_goldens.write(route, root=root) == [], route
    assert _bytes(root) == before
