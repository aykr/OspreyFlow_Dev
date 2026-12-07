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
from tests.glass_trees.page_goldens import pack_routes, report_route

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


# ------------------------------------------------------------------------------------------------ GR3b2: no hand-written figure is left

PAGE_TESTS = page_goldens.CORE / "apps" / "pages" / "test"
HAND_WRITTEN = "fakeReportConduit"


def hand_written_problems(files: dict[str, str]) -> list[str]:
    """Every page test file that still reads the hand-written figure fixture, and the fixture itself if it is there."""
    found = [f"{name} is the hand-written figure fixture" for name in files if name.endswith(f"/{HAND_WRITTEN}.ts")]
    found += [f"{name} imports the hand-written figure fixture" for name, text in files.items()
              if not name.endswith(f"/{HAND_WRITTEN}.ts") and f"{HAND_WRITTEN}.js" in text]  # fmt: skip
    return found


def page_test_files() -> dict[str, str]:
    return {
        str(p.relative_to(PAGE_TESTS)): p.read_text(encoding="utf-8")
        for p in sorted(PAGE_TESTS.rglob("*.ts"))
        if "node_modules" not in p.parts
    }


def test_the_report_page_reads_no_hand_written_figures() -> None:
    """GR3b2 (the drafted GR3b, item 4: "none is left half-hand-written"): every page test of the report route reads goldens."""
    assert hand_written_problems(page_test_files()) == []


def test_the_hand_written_check_fails_for_one_import_kept() -> None:
    """Rule 15: the real files with one import of the old fixture put back, in the form the page test had it."""
    files = page_test_files()
    name = "govuk/alert-monitoring.test.ts"
    assert name in files
    kept = {**files, name: 'import { fakeReportConduit } from "../support/fakeReportConduit.js";\n' + files[name]}
    assert any(name in p for p in hand_written_problems(kept))
    back = {**files, f"support/{HAND_WRITTEN}.ts": "export {};\n"}
    assert any("is the hand-written figure fixture" in p for p in hand_written_problems(back))


def _every_golden() -> list[str]:
    return page_goldens.names(ROUTE)


@pytest.mark.parametrize("name", _every_golden())
def test_each_golden_edited_by_hand_is_drift(name: str, now_answers: dict[str, str], disk: dict[str, str]) -> None:
    """GR3b2's case 7, for every golden, the new worlds' among them: one status changed by hand is named with its file."""
    edited = json.loads(disk[name])
    edited["answers"][0]["status"] += 1
    problems = page_goldens.drift(ROUTE, now_answers, {**disk, name: page_goldens.render(edited)})
    assert any(name in p and "answers[0].status" in p for p in problems), problems


def test_a_bound_patched_smaller_is_drift(disk: dict[str, str], monkeypatch: pytest.MonkeyPatch) -> None:
    """GR3b2's case 5: the world stands in for the count beneath the route and never shrinks the route's constant. Patched,
    the route's own refusal is another refusal, and the drift check names its cap."""
    from services.api import reports

    monkeypatch.setattr(reports, "ALERT_BOUND", 10)
    only = {"past-the-bound.secret-editor.json"}
    problems = page_goldens.drift(ROUTE, page_goldens.compute(ROUTE, only=only), {k: disk[k] for k in only})
    assert any("cap" in p for p in problems), problems


# ------------------------------------------------------------------------------------------------ the alert queue's routes (slice RM1b)
#
# The queue page's goldens: `alert-queue-route` (`GET /v1/investigations/{id}/alert-queue`) and `case-list-route`
# (`GET /v1/investigations`), the same machinery and the same checks, over the worlds of `page_goldens/alert_queue_route.py`.
#
# * a queue golden that is not what the route answers now (edited by hand)                 -> `test_the_queue_goldens_are_what_the_routes_answer_now`
# * the OFFICIAL reader's queue naming or counting the alert only the SECRET reader may see -> `test_the_official_readers_queue_holds_only_what_they_may_see`
#   (red with the graph's stand-in reading one identity for every reader, at its real call site: `alert_queue_route.readable`)
# * a refusal golden hand-written, or not the route's own                                  -> `test_the_queue_refusals_are_the_routes_own`
# * a query the route refuses with no golden of its 422                                     -> `test_the_queue_refusals_are_the_routes_own`

from tests.glass_trees.page_goldens import alert_queue_route, case_list_route  # noqa: E402

QUEUE_ROUTES = (alert_queue_route.ROUTE_ID, case_list_route.ROUTE_ID)


@pytest.fixture(scope="module")
def queue_now() -> dict[str, dict[str, str]]:
    return {route: page_goldens.compute(route) for route in QUEUE_ROUTES}


@pytest.mark.parametrize("route", QUEUE_ROUTES)
def test_the_queue_goldens_are_what_the_routes_answer_now(route: str, queue_now: dict[str, dict[str, str]]) -> None:
    disk = page_goldens.on_disk(route)
    assert page_goldens.drift(route, queue_now[route], disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {route}`"
    assert set(queue_now[route]) == set(disk) and len(disk) >= 6


def test_the_queue_drift_check_fails_for_a_row_edited_by_hand(queue_now: dict[str, dict[str, str]]) -> None:
    route, name = alert_queue_route.ROUTE_ID, "wing.official-analyst.json"
    disk = page_goldens.on_disk(route)
    edited = json.loads(disk[name])
    edited["answers"][0]["body"][0]["summary"] = "A finding written by hand"
    problems = page_goldens.drift(route, queue_now[route], {**disk, name: page_goldens.render(edited)})
    assert any(name in p and "summary" in p for p in problems), problems


def queue_leaks(official: list[Any]) -> list[str]:
    """Every way the OFFICIAL reader's `wing` queue shows the alert only the SECRET reader may see: its row, its id, its words, or
    the entity it rests on named."""
    found: list[str] = []
    text = json.dumps(official)
    if any(row["alert"]["id"] == alert_queue_route.HIDDEN_ALERT for row in official):
        found.append("the official reader's queue holds the alert only the secret reader may see")
    for marker in (alert_queue_route.HIDDEN_ALERT, "Restricted Holdings", "n-restricted", "circular_flow"):
        if marker in text:
            found.append(f"the official reader's queue carries {marker}")
    return found


def _queue_body(answers: dict[str, str], name: str, at: int = 0) -> Any:
    return json.loads(answers[name])["answers"][at]["body"]


def test_the_official_readers_queue_holds_only_what_they_may_see(
    queue_now: dict[str, dict[str, str]], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 4 for the queue's read (AQ7): the alert whose evidence needs SECRET is neither listed nor counted for the OFFICIAL
    reader, and the SECRET reader is sent it. And the OFFICIAL reader's answer is byte for byte the answer of a world where the
    alert never existed: nothing in it (a gap, an order, a count) says it is there."""
    route = alert_queue_route.ROUTE_ID
    for answers in (queue_now[route], page_goldens.on_disk(route)):
        official = _queue_body(answers, "wing.official-analyst.json")
        secret = _queue_body(answers, "wing.secret-analyst.json")
        assert queue_leaks(official) == []
        assert alert_queue_route.HIDDEN_ALERT in [row["alert"]["id"] for row in secret]
        assert "Restricted Holdings" in json.dumps(secret), "the secret reader's row names the entity by its name"
    everything = alert_queue_route.everything
    monkeypatch.setattr(alert_queue_route, "everything", lambda: [a for a in everything() if a.id != alert_queue_route.HIDDEN_ALERT])
    never = page_goldens.compute(route, only={"wing.official-analyst.json"})
    assert never["wing.official-analyst.json"] == queue_now[route]["wing.official-analyst.json"]


def test_the_queue_leak_check_fails_for_one_identity_read_for_every_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the graph and analytics stand-ins read as one identity cleared for everything, whoever asks."""
    monkeypatch.setattr(alert_queue_route, "readable", lambda element_id, reader: True)
    planted = page_goldens.compute(alert_queue_route.ROUTE_ID, only={"wing.official-analyst.json"})
    leaks = queue_leaks(_queue_body(planted, "wing.official-analyst.json"))
    assert any("holds the alert" in m for m in leaks) and any("Restricted Holdings" in m for m in leaks), leaks


def queue_refusal_problems(answers: dict[str, str]) -> list[str]:
    found: list[str] = []

    def one(name: str, path: str, query: dict[str, str] | None = None) -> tuple[int, Any]:
        for a in json.loads(answers[name])["answers"]:
            if a["path"] == path and a["query"] == (query or {}):
                return a["status"], a["body"]
        return 0, None

    wing = "/v1/investigations/case-wing/alert-queue"
    expected = {
        ("refused.no-right.json", wing): (403, {"detail": {"error": "right_required", "right": "read_alert_queue"}}),
        ("refused.counts-only.json", wing): (403, {"detail": {"error": "queue_rows_not_offered", "place": "rules",
                                                              "counts": "alert-queue/counts"}}),  # fmt: skip
        ("refused.harbour-analyst.json", wing): (404, {"error": "investigation_not_found"}),
        ("refused.official-analyst.json", "/v1/investigations/no-such-case/alert-queue"): (404, {"error": "investigation_not_found"}),
        ("refused.official-analyst.json", "/v1/investigations/case-harbour/alert-queue"): (404, {"error": "investigation_not_found"}),
    }
    for (name, path), want in expected.items():
        if one(name, path) != want:
            found.append(f"{name} {path}: {one(name, path)!r} is not the route's own refusal {want!r}")
    for parameter, value in alert_queue_route.REFUSED_QUERIES.items():
        status, body = one("refused.official-analyst.json", wing, {parameter: value})
        if status != 422 or body["detail"][0]["loc"][:2] != ["query", parameter]:
            found.append(f"{parameter}={value} is not FastAPI's own 422 naming the query's {parameter} ({status})")
    return found


def test_the_queue_refusals_are_the_routes_own(queue_now: dict[str, dict[str, str]]) -> None:
    route = alert_queue_route.ROUTE_ID
    assert queue_refusal_problems(queue_now[route]) == []
    assert queue_refusal_problems(page_goldens.on_disk(route)) == []


def test_a_queue_refusal_hand_written_is_found(queue_now: dict[str, dict[str, str]]) -> None:
    """Rule 15: the rows' refusal hand-written as the right's (the shape a fixture that knew one 403 would leave)."""
    route, name = alert_queue_route.ROUTE_ID, "refused.counts-only.json"
    disk = page_goldens.on_disk(route)
    edited = json.loads(disk[name])
    edited["answers"][0]["body"] = {"detail": {"error": "right_required", "right": "read_alert_queue"}}
    planted = {**disk, name: page_goldens.render(edited)}
    assert any(name in p for p in queue_refusal_problems(planted))
    assert any(name in p for p in page_goldens.drift(route, queue_now[route], planted))


def test_the_case_list_lists_only_the_cases_the_reader_holds(queue_now: dict[str, dict[str, str]]) -> None:
    """Rule 4 for the case list the page reads: each reader's own cases, and nobody's an empty list."""
    route = case_list_route.ROUTE_ID
    for answers in (queue_now[route], page_goldens.on_disk(route)):
        listed = {name.split(".")[1]: [c["id"] for c in _queue_body(answers, name)] for name in answers}
        for reader, ids in listed.items():
            assert sorted(ids) == sorted(alert_queue_route.READERS[reader].levels), (reader, ids)
        assert listed["nobody"] == [] and listed["harbour-analyst"] == ["case-harbour"]


# ------------------------------------------------------------------------------------------------ an alert's own routes (slice RM1c)
#
# * an alert golden that is not what its route answers now                                  -> `test_the_alert_goldens_are_what_the_routes_answer_now`
# * a hidden alert answered differently from a missing one (status, body), for its address  -> `test_a_hidden_alert_is_answered_as_a_missing_one`
#   (red with the evidence read as one identity for every reader, at `alert_queue_route.readable`)
# * the hotlist's entry sent to anyone but its owner                                         -> `test_the_hotlist_entry_is_sent_to_its_owner_alone`

from tests.glass_trees.page_goldens import alert_address_route, alert_explain_route  # noqa: E402

ALERT_ROUTES = (alert_address_route.ROUTE_ID, alert_explain_route.ROUTE_ID)


@pytest.mark.parametrize("route", ALERT_ROUTES)
def test_the_alert_goldens_are_what_the_routes_answer_now(route: str) -> None:
    now, disk = page_goldens.compute(route), page_goldens.on_disk(route)
    assert page_goldens.drift(route, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {route}`"
    assert set(now) == set(disk) and disk


def _answer(answers: dict[str, str], name: str, path: str) -> tuple[int, Any]:
    found = [a for a in json.loads(answers[name])["answers"] if a["path"] == path]
    return (found[0]["status"], found[0]["body"]) if found else (0, None)


def address_leaks(answers: dict[str, str]) -> list[str]:
    hidden = _answer(answers, "refused.official-analyst.json", f"/v1/alerts/{alert_queue_route.HIDDEN_ALERT}")
    missing = _answer(answers, "refused.official-analyst.json", f"/v1/alerts/{alert_address_route.MISSING}")
    found = [] if hidden == missing == (404, {"error": "alert_not_found"}) else [f"the hidden alert is {hidden!r}, the missing one {missing!r}"]
    other = _answer(answers, "refused.harbour-analyst.json", f"/v1/alerts/{alert_address_route.CLAIMED}")
    if other != missing:
        found.append(f"another case's alert is {other!r}, not the missing one's answer")
    return found


def test_a_hidden_alert_is_answered_as_a_missing_one() -> None:
    route = alert_address_route.ROUTE_ID
    assert address_leaks(page_goldens.on_disk(route)) == []
    assert address_leaks(page_goldens.compute(route, only={"refused.official-analyst.json", "refused.harbour-analyst.json"})) == []


def test_the_address_leak_check_fails_for_one_identity_read_for_every_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(alert_queue_route, "readable", lambda element_id, reader: True)
    planted = page_goldens.compute(alert_address_route.ROUTE_ID, only={"refused.official-analyst.json", "refused.harbour-analyst.json"})
    assert any("hidden alert" in m for m in address_leaks(planted))


def test_the_hotlist_entry_is_sent_to_its_owner_alone() -> None:
    disk = page_goldens.on_disk(alert_explain_route.ROUTE_ID)
    path = f"/v1/investigations/case-wing/alert-queue/{alert_address_route.HOTLIST}"
    assert _answer(disk, "alerts.official-analyst.json", path)[1]["hotlist"]["identifier"] == "07700 900123"
    assert _answer(disk, "alerts.secret-analyst.json", path)[1]["hotlist"] is None


def test_the_hotlist_check_fails_for_a_store_that_does_not_ask_the_owner(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the hotlist stand-in answering any reader, at its real call site (`Hotlists.get_authorized`)."""
    monkeypatch.setitem(alert_queue_route.HOTLISTS, "h-wing", ("analyst-secret", "07700 900123"))
    planted = page_goldens.compute(alert_explain_route.ROUTE_ID, only={"alerts.secret-analyst.json"})
    path = f"/v1/investigations/case-wing/alert-queue/{alert_address_route.HOTLIST}"
    assert _answer(planted, "alerts.secret-analyst.json", path)[1]["hotlist"] is not None


# ------------------------------------------------------------------------------------------------ GR4b: the pack routes

PACKS = pack_routes.ROUTE_ID


@pytest.fixture(scope="module")
def pack_answers() -> dict[str, str]:
    return page_goldens.compute(PACKS)


def test_each_pack_golden_is_what_the_routes_answer_now(pack_answers: dict[str, str]) -> None:
    disk = page_goldens.on_disk(PACKS)
    assert page_goldens.drift(PACKS, pack_answers, disk) == [], f"run `python -m scripts.page_goldens --write {PACKS}`"
    assert set(pack_answers) == set(disk) and len(disk) >= 9


def test_a_pack_golden_edited_by_hand_is_drift(pack_answers: dict[str, str]) -> None:
    """Rule 15: the order a write answered, edited by hand in the shape a hand edit leaves (two items swapped back), is named."""
    disk = page_goldens.on_disk(PACKS)
    name = "order.official-editor.json"
    edited = json.loads(disk[name])
    items = edited["answers"][1]["body"]["items"]
    items[0], items[2] = items[2], items[0]
    problems = page_goldens.drift(PACKS, pack_answers, {**disk, name: page_goldens.render(edited)})
    assert any(name in p and "answers[1].body.items[0]" in p for p in problems), problems


def pack_leaks(answers: dict[str, str]) -> list[str]:
    """Every way the OFFICIAL editor's withheld world shows the note only the SECRET editor may see, or moves it (rule 4)."""
    found: list[str] = []
    official = answers["withheld.official-editor.json"]
    if pack_routes.SECRET_NOTE in official:
        found.append("the official editor's golden names the note only the secret editor may see")
    first = json.loads(official)["answers"][0]["body"]
    if first.get("withheld") is not True:
        found.append("the official editor's read does not say that some items are withheld")
    if json.loads(official)["answers"][1]["status"] != 200:
        found.append("the official editor's move of the items they were sent was refused")
    if pack_routes.SECRET_NOTE not in answers["withheld.secret-editor.json"]:
        found.append("the secret editor's own read does not hold the secret note")
    return found


def test_the_official_editors_pack_golden_holds_only_what_they_may_see(pack_answers: dict[str, str]) -> None:
    assert pack_leaks(pack_answers) == []
    assert pack_leaks(page_goldens.on_disk(PACKS)) == []


def test_the_withheld_item_keeps_its_place_in_the_store_after_the_move() -> None:
    """Rule 4, in the store's world: the official editor moved harbour below ferry, and the secret note between them, which they were
    never sent, is still in the middle (the real `packs.reorder_visible`)."""
    page_goldens.compute(PACKS, only={"withheld.official-editor.json"})
    store = pack_routes.STORES["withheld.official-editor.json"]
    order = [i.id for i in store.packs[pack_routes.PACKS["withheld"]].items]
    assert order == ["item-withheld-ferry", pack_routes.SECRET_NOTE, "item-withheld-harbour"]
    assert pack_routes.AUDITS["withheld.official-editor.json"].actions.count("reorder_pack") == 1


def test_the_pack_leak_check_fails_for_a_store_that_reads_one_identity_for_everyone(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15, the fault rule 4 names: every item visible to every reader. Planted at the one rule both the store stand-in's read and the
    route's own second line (`packs.readable`) ask, `packs.item_visible`: planted in the stand-in alone, the route's second line still
    withholds the note (measured), which is the route doing its job, not this check finding a leak."""
    from services.api import packs

    monkeypatch.setattr(packs, "item_visible", lambda handlings, reader, scheme: True)
    planted = page_goldens.compute(PACKS, only={"withheld.official-editor.json", "withheld.secret-editor.json"})
    leaks = pack_leaks(planted)
    assert any("names the note" in m for m in leaks) and any("withheld" in m for m in leaks), leaks


def test_the_store_check_fails_for_an_order_that_moves_the_withheld_item(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the store's order made from the reader's list alone, so the withheld item falls to the end."""

    async def careless(self: Any, pack_id: str, reader: Any, scheme: Any, wanted: Any) -> None:
        pack = self.packs[pack_id]
        by_id = {i.id: i for i in pack.items}
        hidden = [i for i in pack.items if i.id not in wanted]
        pack.items = [by_id[i] for i in wanted] + hidden

    monkeypatch.setattr(pack_routes.MemoryPacks, "reorder_visible", careless)
    page_goldens.compute(PACKS, only={"withheld.official-editor.json"})
    order = [i.id for i in pack_routes.STORES["withheld.official-editor.json"].packs[pack_routes.PACKS["withheld"]].items]
    assert order != ["item-withheld-ferry", pack_routes.SECRET_NOTE, "item-withheld-harbour"]


def test_the_order_route_refuses_a_viewer_and_a_stale_order_in_its_own_words(pack_answers: dict[str, str]) -> None:
    viewer = json.loads(pack_answers["viewer.official-viewer.json"])["answers"][1]
    assert viewer["status"] == 403
    for name in ("changed.official-editor.json", "race.official-editor.json"):
        refused = json.loads(pack_answers[name])["answers"][1]
        assert (refused["status"], refused["body"]["error"]) == (422, "pack_refused"), name
    outsider = json.loads(pack_answers["order.outsider.json"])["answers"]
    assert [a["status"] for a in outsider] == [404, 404]


def test_two_pack_runs_a_day_apart_write_the_same_bytes(pack_answers: dict[str, str], monkeypatch: pytest.MonkeyPatch) -> None:
    """The store's own `updated_at` after a move is the fixed clock's; left on the wall clock, the drift check names it (rule 15)."""
    only = {"order.official-editor.json"}
    import importlib
    from datetime import datetime

    class Later(datetime):
        @classmethod
        def now(cls, tz: Any = None) -> Any:
            return datetime.now(tz) + timedelta(days=1)

    for module in pack_routes.CLOCK_MODULES:
        monkeypatch.setattr(importlib.import_module(module), "datetime", Later)
    assert page_goldens.compute(PACKS, only=only) == {k: pack_answers[k] for k in only}
    monkeypatch.setattr(pack_routes, "CLOCK_MODULES", ())
    problems = page_goldens.drift(PACKS, page_goldens.compute(PACKS, only=only), {k: pack_answers[k] for k in only})
    assert any("updated_at" in p for p in problems), problems
# ------------------------------------------------------------------------------------------------ the alert queue's routes (slice RM1b)
#
# The queue page's goldens: `alert-queue-route` (`GET /v1/investigations/{id}/alert-queue`) and `case-list-route`
# (`GET /v1/investigations`), the same machinery and the same checks, over the worlds of `page_goldens/alert_queue_route.py`.
#
# * a queue golden that is not what the route answers now (edited by hand)                 -> `test_the_queue_goldens_are_what_the_routes_answer_now`
# * the OFFICIAL reader's queue naming or counting the alert only the SECRET reader may see -> `test_the_official_readers_queue_holds_only_what_they_may_see`
#   (red with the graph's stand-in reading one identity for every reader, at its real call site: `alert_queue_route.readable`)
# * a refusal golden hand-written, or not the route's own                                  -> `test_the_queue_refusals_are_the_routes_own`
# * a query the route refuses with no golden of its 422                                     -> `test_the_queue_refusals_are_the_routes_own`

from tests.glass_trees.page_goldens import alert_queue_route, case_list_route  # noqa: E402

QUEUE_ROUTES = (alert_queue_route.ROUTE_ID, case_list_route.ROUTE_ID)


@pytest.fixture(scope="module")
def queue_now() -> dict[str, dict[str, str]]:
    return {route: page_goldens.compute(route) for route in QUEUE_ROUTES}


@pytest.mark.parametrize("route", QUEUE_ROUTES)
def test_the_queue_goldens_are_what_the_routes_answer_now(route: str, queue_now: dict[str, dict[str, str]]) -> None:
    disk = page_goldens.on_disk(route)
    assert page_goldens.drift(route, queue_now[route], disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {route}`"
    assert set(queue_now[route]) == set(disk) and len(disk) >= 6


def test_the_queue_drift_check_fails_for_a_row_edited_by_hand(queue_now: dict[str, dict[str, str]]) -> None:
    route, name = alert_queue_route.ROUTE_ID, "wing.official-analyst.json"
    disk = page_goldens.on_disk(route)
    edited = json.loads(disk[name])
    edited["answers"][0]["body"][0]["summary"] = "A finding written by hand"
    problems = page_goldens.drift(route, queue_now[route], {**disk, name: page_goldens.render(edited)})
    assert any(name in p and "summary" in p for p in problems), problems


def queue_leaks(official: list[Any]) -> list[str]:
    """Every way the OFFICIAL reader's `wing` queue shows the alert only the SECRET reader may see: its row, its id, its words, or
    the entity it rests on named."""
    found: list[str] = []
    text = json.dumps(official)
    if any(row["alert"]["id"] == alert_queue_route.HIDDEN_ALERT for row in official):
        found.append("the official reader's queue holds the alert only the secret reader may see")
    for marker in (alert_queue_route.HIDDEN_ALERT, "Restricted Holdings", "n-restricted", "circular_flow"):
        if marker in text:
            found.append(f"the official reader's queue carries {marker}")
    return found


def _queue_body(answers: dict[str, str], name: str, at: int = 0) -> Any:
    return json.loads(answers[name])["answers"][at]["body"]


def test_the_official_readers_queue_holds_only_what_they_may_see(
    queue_now: dict[str, dict[str, str]], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 4 for the queue's read (AQ7): the alert whose evidence needs SECRET is neither listed nor counted for the OFFICIAL
    reader, and the SECRET reader is sent it. And the OFFICIAL reader's answer is byte for byte the answer of a world where the
    alert never existed: nothing in it (a gap, an order, a count) says it is there."""
    route = alert_queue_route.ROUTE_ID
    for answers in (queue_now[route], page_goldens.on_disk(route)):
        official = _queue_body(answers, "wing.official-analyst.json")
        secret = _queue_body(answers, "wing.secret-analyst.json")
        assert queue_leaks(official) == []
        assert alert_queue_route.HIDDEN_ALERT in [row["alert"]["id"] for row in secret]
        assert "Restricted Holdings" in json.dumps(secret), "the secret reader's row names the entity by its name"
    everything = alert_queue_route.everything
    monkeypatch.setattr(alert_queue_route, "everything", lambda: [a for a in everything() if a.id != alert_queue_route.HIDDEN_ALERT])
    never = page_goldens.compute(route, only={"wing.official-analyst.json"})
    assert never["wing.official-analyst.json"] == queue_now[route]["wing.official-analyst.json"]


def test_the_queue_leak_check_fails_for_one_identity_read_for_every_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the graph and analytics stand-ins read as one identity cleared for everything, whoever asks."""
    monkeypatch.setattr(alert_queue_route, "readable", lambda element_id, reader: True)
    planted = page_goldens.compute(alert_queue_route.ROUTE_ID, only={"wing.official-analyst.json"})
    leaks = queue_leaks(_queue_body(planted, "wing.official-analyst.json"))
    assert any("holds the alert" in m for m in leaks) and any("Restricted Holdings" in m for m in leaks), leaks


def queue_refusal_problems(answers: dict[str, str]) -> list[str]:
    found: list[str] = []

    def one(name: str, path: str, query: dict[str, str] | None = None) -> tuple[int, Any]:
        for a in json.loads(answers[name])["answers"]:
            if a["path"] == path and a["query"] == (query or {}):
                return a["status"], a["body"]
        return 0, None

    wing = "/v1/investigations/case-wing/alert-queue"
    expected = {
        ("refused.no-right.json", wing): (403, {"detail": {"error": "right_required", "right": "read_alert_queue"}}),
        ("refused.counts-only.json", wing): (403, {"detail": {"error": "queue_rows_not_offered", "place": "rules",
                                                              "counts": "alert-queue/counts"}}),  # fmt: skip
        ("refused.harbour-analyst.json", wing): (404, {"error": "investigation_not_found"}),
        ("refused.official-analyst.json", "/v1/investigations/no-such-case/alert-queue"): (404, {"error": "investigation_not_found"}),
        ("refused.official-analyst.json", "/v1/investigations/case-harbour/alert-queue"): (404, {"error": "investigation_not_found"}),
    }
    for (name, path), want in expected.items():
        if one(name, path) != want:
            found.append(f"{name} {path}: {one(name, path)!r} is not the route's own refusal {want!r}")
    for parameter, value in alert_queue_route.REFUSED_QUERIES.items():
        status, body = one("refused.official-analyst.json", wing, {parameter: value})
        if status != 422 or body["detail"][0]["loc"][:2] != ["query", parameter]:
            found.append(f"{parameter}={value} is not FastAPI's own 422 naming the query's {parameter} ({status})")
    return found


def test_the_queue_refusals_are_the_routes_own(queue_now: dict[str, dict[str, str]]) -> None:
    route = alert_queue_route.ROUTE_ID
    assert queue_refusal_problems(queue_now[route]) == []
    assert queue_refusal_problems(page_goldens.on_disk(route)) == []


def test_a_queue_refusal_hand_written_is_found(queue_now: dict[str, dict[str, str]]) -> None:
    """Rule 15: the rows' refusal hand-written as the right's (the shape a fixture that knew one 403 would leave)."""
    route, name = alert_queue_route.ROUTE_ID, "refused.counts-only.json"
    disk = page_goldens.on_disk(route)
    edited = json.loads(disk[name])
    edited["answers"][0]["body"] = {"detail": {"error": "right_required", "right": "read_alert_queue"}}
    planted = {**disk, name: page_goldens.render(edited)}
    assert any(name in p for p in queue_refusal_problems(planted))
    assert any(name in p for p in page_goldens.drift(route, queue_now[route], planted))


def test_the_case_list_lists_only_the_cases_the_reader_holds(queue_now: dict[str, dict[str, str]]) -> None:
    """Rule 4 for the case list the page reads: each reader's own cases, and nobody's an empty list."""
    route = case_list_route.ROUTE_ID
    for answers in (queue_now[route], page_goldens.on_disk(route)):
        listed = {name.split(".")[1]: [c["id"] for c in _queue_body(answers, name)] for name in answers}
        for reader, ids in listed.items():
            assert sorted(ids) == sorted(alert_queue_route.READERS[reader].levels), (reader, ids)
        assert listed["nobody"] == [] and listed["harbour-analyst"] == ["case-harbour"]


# RM1f: the queue stand-in models `show` and `older_than_days` as the real `AlertStore.list_queue` applies them (it refused both before,
# the catch-up of 29 November 2026). `filter_problems` holds each filtered golden to what the filter means, over the world's own alerts:
# * *Mine* holding an alert not the reader's, *My teams'* one neither routed to their team nor shared with their unit, *Unassigned* one
#   held by someone, any of them a suppressed alert, or *Older than* a newer alert, or the five together not their meet
#                                      -> `test_the_queue_filters_mean_what_the_real_query_means`
#   (red at its real call site: the stand-in's `list_queue` given the filters and dropping them, `test_the_filter_check_fails_for_…`)


def filter_problems(answers: dict[str, str]) -> list[str]:
    from datetime import timedelta

    world = {a.id: a for a in alert_queue_route.everything()}
    reader = alert_queue_route.READERS["filter-official"].principal
    found: list[str] = []
    for a in json.loads(answers["filters.filter-official.json"])["answers"]:
        query, ids = a["query"], [row["alert"]["id"] for row in a["body"]]
        if not query:
            continue
        for alert_id in ids:
            alert = world[alert_id]
            shown_as = query.get("show")
            if shown_as not in (None, "all") and alert.suppressed_until is not None and alert.suppressed_until >= page_goldens.FIXED_NOW.date():
                found.append(f"{query}: {alert_id} is suppressed today")
            if shown_as == "mine" and alert.assignee != reader.id and not alert.citations:
                found.append(f"{query}: {alert_id} is not the reader's")
            if shown_as == "unassigned" and alert.assignee is not None and not alert.citations:
                found.append(f"{query}: {alert_id} is held by someone")
            if shown_as == "team" and alert.team != reader.org_unit and alert.routed_team is None:
                found.append(f"{query}: {alert_id} is neither routed to the reader's team nor shared with their unit")
            if "older_than_days" in query and alert.created_at >= page_goldens.FIXED_NOW - timedelta(days=int(query["older_than_days"])):
                found.append(f"{query}: {alert_id} is newer than {query['older_than_days']} days")
        if query.get("show") == "mine" and not ids and len(query) == 1:
            found.append(f"{query}: the reader's own claimed alert is missing")
    return found


def test_the_queue_filters_mean_what_the_real_query_means() -> None:
    assert filter_problems(page_goldens.on_disk(alert_queue_route.ROUTE_ID)) == []


def test_the_filter_check_fails_for_a_stand_in_that_drops_the_filters(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the stand-in's `list_queue` given `show` and `older_than_days` and answering as if neither were asked."""
    real = alert_queue_route.QueueStore.list_queue

    async def careless(self: Any, investigation_id: str, principal: Any, **asked: Any) -> list[Any]:
        return await real(self, investigation_id, principal, **{**asked, "show": None, "older_than_days": None})

    monkeypatch.setattr(alert_queue_route.QueueStore, "list_queue", careless)
    planted = page_goldens.compute(alert_queue_route.ROUTE_ID, only={"filters.filter-official.json"})
    problems = filter_problems({**page_goldens.on_disk(alert_queue_route.ROUTE_ID), **planted})
    # The route's own pass (`alert_queue.monitoring_queue`, `_as_filtered`) takes *Mine* and *Unassigned* again, as the reader is shown each alert; *My teams'*
    # and the suppressed ones are the query's alone, so a stand-in that drops them is seen there.
    assert any("neither routed" in p for p in problems) and any("suppressed today" in p for p in problems), problems


# ------------------------------------------------------------------------------------------------ an alert's own routes (slice RM1c)
#
# * an alert golden that is not what its route answers now                                  -> `test_the_alert_goldens_are_what_the_routes_answer_now`
# * a hidden alert answered differently from a missing one (status, body), for its address  -> `test_a_hidden_alert_is_answered_as_a_missing_one`
#   (red with the evidence read as one identity for every reader, at `alert_queue_route.readable`)
# * the hotlist's entry sent to anyone but its owner                                         -> `test_the_hotlist_entry_is_sent_to_its_owner_alone`

from tests.glass_trees.page_goldens import alert_address_route, alert_explain_route  # noqa: E402

ALERT_ROUTES = (alert_address_route.ROUTE_ID, alert_explain_route.ROUTE_ID)


@pytest.mark.parametrize("route", ALERT_ROUTES)
def test_the_alert_goldens_are_what_the_routes_answer_now(route: str) -> None:
    now, disk = page_goldens.compute(route), page_goldens.on_disk(route)
    assert page_goldens.drift(route, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {route}`"
    assert set(now) == set(disk) and disk


def _answer(answers: dict[str, str], name: str, path: str) -> tuple[int, Any]:
    found = [a for a in json.loads(answers[name])["answers"] if a["path"] == path]
    return (found[0]["status"], found[0]["body"]) if found else (0, None)


def address_leaks(answers: dict[str, str]) -> list[str]:
    hidden = _answer(answers, "refused.official-analyst.json", f"/v1/alerts/{alert_queue_route.HIDDEN_ALERT}")
    missing = _answer(answers, "refused.official-analyst.json", f"/v1/alerts/{alert_address_route.MISSING}")
    found = [] if hidden == missing == (404, {"error": "alert_not_found"}) else [f"the hidden alert is {hidden!r}, the missing one {missing!r}"]
    other = _answer(answers, "refused.harbour-analyst.json", f"/v1/alerts/{alert_address_route.CLAIMED}")
    if other != missing:
        found.append(f"another case's alert is {other!r}, not the missing one's answer")
    return found


def test_a_hidden_alert_is_answered_as_a_missing_one() -> None:
    route = alert_address_route.ROUTE_ID
    assert address_leaks(page_goldens.on_disk(route)) == []
    assert address_leaks(page_goldens.compute(route, only={"refused.official-analyst.json", "refused.harbour-analyst.json"})) == []


def test_the_address_leak_check_fails_for_one_identity_read_for_every_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(alert_queue_route, "readable", lambda element_id, reader: True)
    planted = page_goldens.compute(alert_address_route.ROUTE_ID, only={"refused.official-analyst.json", "refused.harbour-analyst.json"})
    assert any("hidden alert" in m for m in address_leaks(planted))


def test_the_hotlist_entry_is_sent_to_its_owner_alone() -> None:
    disk = page_goldens.on_disk(alert_explain_route.ROUTE_ID)
    path = f"/v1/investigations/case-wing/alert-queue/{alert_address_route.HOTLIST}"
    assert _answer(disk, "alerts.official-analyst.json", path)[1]["hotlist"]["identifier"] == "07700 900123"
    assert _answer(disk, "alerts.secret-analyst.json", path)[1]["hotlist"] is None


def test_the_hotlist_check_fails_for_a_store_that_does_not_ask_the_owner(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the hotlist stand-in answering any reader, at its real call site (`Hotlists.get_authorized`)."""
    monkeypatch.setitem(alert_queue_route.HOTLISTS, "h-wing", ("analyst-secret", "07700 900123"))
    planted = page_goldens.compute(alert_explain_route.ROUTE_ID, only={"alerts.secret-analyst.json"})
    path = f"/v1/investigations/case-wing/alert-queue/{alert_address_route.HOTLIST}"
    assert _answer(planted, "alerts.secret-analyst.json", path)[1]["hotlist"] is not None


# ------------------------------------------------------------------------------------------------ the rules page's reads (slice RM2a1)
#
# * a rules golden that is not what its routes answer now                                       -> `test_the_rules_goldens_are_what_the_routes_answer_now`
# * the OFFICIAL reader counted the alert, or sent the list, only the SECRET reader may see;
#   the SECRET reader sent the OFFICIAL reader's own watches (rule 4)                            -> `test_each_rules_reader_is_sent_only_what_they_may_see`
#   (each red at its real call site: the evidence read as one identity, `alert_queue_route.readable`; the list store ignoring the
#   clearance, `rules_routes.Lists.subscriptions`; the watch stores answering every owner's, `rules_routes.Watches.list_authorized`)
# * a refusal golden that is not the route's own                                                 -> `test_the_rules_refusals_are_the_routes_own`

from tests.glass_trees.page_goldens import rules_routes  # noqa: E402

RULES = rules_routes.ROUTE_ID


def test_the_rules_goldens_are_what_the_routes_answer_now() -> None:
    now, disk = page_goldens.compute(RULES), page_goldens.on_disk(RULES)
    assert page_goldens.drift(RULES, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {RULES}`"
    assert set(now) == set(disk) and len(disk) >= 6


def rules_leaks(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    official = json.loads(answers["rules.rules-official.json"])["answers"]
    secret = json.loads(answers["rules.rules-secret.json"])["answers"]
    by_id = {s["id"]: s for s in official[0]["body"]["sources"]}
    if by_id[rules_routes.STRUCTURING]["alerts_30_days"] != 2 or rules_routes.HIDDEN in json.dumps(official):
        found.append("the official reader is counted the alert only the secret reader may see")
    if rules_routes.SECRET_LIST in json.dumps(official[1]["body"]):
        found.append("the official reader is sent the list only the secret reader is cleared for")
    if any(s["source"] == "watch" for s in secret[0]["body"]["sources"]):
        found.append("the secret reader is sent the official reader's own watches")
    if {s["id"]: s for s in secret[0]["body"]["sources"]}[rules_routes.STRUCTURING]["alerts_30_days"] != 3:
        found.append("the secret reader is not counted the alert they may see")
    if rules_routes.SECRET_LIST not in json.dumps(secret[1]["body"]):
        found.append("the secret reader is not sent the list they are cleared for")
    return found


def test_each_rules_reader_is_sent_only_what_they_may_see() -> None:
    assert rules_leaks(page_goldens.on_disk(RULES)) == []
    assert rules_leaks(page_goldens.compute(RULES, only={"rules.rules-official.json", "rules.rules-secret.json"})) == []


@pytest.mark.parametrize("plant", ["evidence read as one identity", "lists read without the clearance", "every owner's watches"])
def test_the_rules_leak_check_fails_for_each_store_that_forgets_the_reader(plant: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: each stand-in's own access step removed, at the call site the route reaches."""
    from tests.glass_trees.page_goldens import alert_queue_route

    if plant == "evidence read as one identity":
        monkeypatch.setattr(alert_queue_route, "readable", lambda element_id, reader: True)
        expected = "counted the alert"
    elif plant == "lists read without the clearance":

        async def every_list(self: Any, *, cleared: Any) -> list[Any]:
            return [status for _, status in rules_routes._lists()]

        monkeypatch.setattr(rules_routes.Lists, "subscriptions", every_list)
        expected = "sent the list"
    else:
        real = rules_routes.Watches.list_authorized

        async def everyones(self: Any, principal: Any) -> list[Any]:
            from schemas.domain import Principal

            return await real(self, Principal(id="analyst-rules-official", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"]))

        monkeypatch.setattr(rules_routes.Watches, "list_authorized", everyones)
        expected = "own watches"
    planted = page_goldens.compute(RULES, only={"rules.rules-official.json", "rules.rules-secret.json"})
    assert any(expected in m for m in rules_leaks(planted)), rules_leaks(planted)


def rules_refusal_problems(answers: dict[str, str]) -> list[str]:
    sources = f"/v1/investigations/{rules_routes.CASE}/alert-sources"
    expected = {
        ("refused.rules-no-place.json", sources): 403,
        ("refused.rules-no-place.json", "/v1/screening-lists"): 403,
        ("refused.rules-no-right.json", sources): 403,
        ("refused.rules-outsider.json", sources): 404,
        ("refused.rules-outsider.json", f"/v1/investigations/{rules_routes.MISSING_CASE}/alert-sources"): 404,
    }
    found: list[str] = []
    for (name, path), status in expected.items():
        got = _answer(answers, name, path)
        if got[0] != status:
            found.append(f"{name} {path}: {got[0]} is not the route's own {status}")
    hidden = _answer(answers, "refused.rules-outsider.json", sources)
    missing = _answer(answers, "refused.rules-outsider.json", f"/v1/investigations/{rules_routes.MISSING_CASE}/alert-sources")
    if hidden != missing:
        found.append(f"a case the reader holds no level on is {hidden!r}, a case not there {missing!r}")
    if _answer(answers, "refused.rules-no-place.json", sources)[1]["detail"]["error"] != "place_required":
        found.append("the place's refusal is not `place_required`")
    return found


def test_the_rules_refusals_are_the_routes_own() -> None:
    assert rules_refusal_problems(page_goldens.on_disk(RULES)) == []


def test_a_rules_refusal_hand_written_is_found() -> None:
    """Rule 15: the place's refusal hand-written as the right's (the shape a fixture that knew one 403 would leave)."""
    disk = page_goldens.on_disk(RULES)
    name = "refused.rules-no-place.json"
    edited = json.loads(disk[name])
    edited["answers"][0]["body"] = {"detail": {"error": "right_required", "right": "read_alert_queue"}}
    planted = {**disk, name: page_goldens.render(edited)}
    assert any("place_required" in p for p in rules_refusal_problems(planted))
    assert any(name in p for p in page_goldens.drift(RULES, page_goldens.compute(RULES, only={name}), {name: planted[name]}))


# ------------------------------------------------------------------------------------------------ one rule's page and Changes (slice RM2a2)
#
# * a rule golden that is not what its routes answer now                                        -> `test_the_rule_goldens_are_what_the_routes_answer_now`
# * the OFFICIAL Author sent or counted the audit entry only the SECRET Author may read; a rule of a
#   dataset out of the reader's reach listed; the alert hidden from the reader answered unlike a
#   missing one (rule 4)                                                                           -> `test_each_rule_reader_is_sent_only_what_they_may_see`
#   (each red at its real call site: the evidence read as one identity, `alert_queue_route.readable`, which
#   `readable_rule_audit` reaches through the cleared graph; the rule store ignoring the reach, `rule_routes._in_reach`)
# * a download not recorded in the export ledger, once per file, by the rule's id               -> `test_each_rule_file_download_is_recorded_in_the_export_ledger`
# * a refusal golden that is not the route's own (the place, the level, the right)              -> `test_the_rule_refusals_are_the_routes_own`

from tests.glass_trees.page_goldens import rule_routes  # noqa: E402

RULE = rule_routes.ROUTE_ID
_RULE_LEAK_GOLDENS = {"changes.rule-author.json", "changes.rule-author-secret.json", "rule.rule-author.json"}


def test_the_rule_goldens_are_what_the_routes_answer_now() -> None:
    now, disk = page_goldens.compute(RULE), page_goldens.on_disk(RULE)
    assert page_goldens.drift(RULE, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {RULE}`"
    assert set(now) == set(disk) and len(disk) >= 7


def rule_leaks(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    audit = f"/v1/investigations/{rule_routes.CASE}/rules/audit"
    official = json.loads(answers["changes.rule-author.json"])["answers"]
    secret = json.loads(answers["changes.rule-author-secret.json"])["answers"]
    if any(a["body"]["total"] != rule_routes.AUDIT_ENTRIES for a in official if a["path"] == audit):
        found.append("the official Author is counted the audit entry only the secret Author may read")
    if any(row in json.dumps(official) for row in rule_routes.SECRET_ENTRY_ROWS):
        found.append("the official Author is sent the audit entry only the secret Author may read")
    if secret[0]["body"]["total"] != rule_routes.AUDIT_ENTRIES + 1 or not any(r in json.dumps(secret) for r in rule_routes.SECRET_ENTRY_ROWS):
        found.append("the secret Author is not sent the entry they may read")
    rule = json.loads(answers["rule.rule-author.json"])["answers"]
    listed = next(a for a in rule if a["path"] == f"/v1/investigations/{rule_routes.CASE}/rules")
    if rule_routes.OUT_OF_REACH in [r["id"] for r in listed["body"]]:
        found.append("a rule of a dataset out of the reader's reach is listed")
    explained = {a["path"].rsplit("/", 1)[1]: (a["status"], a["body"]) for a in rule if "/alert-queue/" in a["path"]}
    if explained[rule_routes.HIDDEN_RAISED] != explained[rule_routes.NO_ALERT]:
        found.append("the alert hidden from the reader is answered unlike one that is not there")
    return found


def test_each_rule_reader_is_sent_only_what_they_may_see() -> None:
    assert rule_leaks(page_goldens.on_disk(RULE)) == []
    assert rule_leaks(page_goldens.compute(RULE, only=_RULE_LEAK_GOLDENS)) == []


@pytest.mark.parametrize("plant", ["evidence read as one identity", "rules read without the reach"])
def test_the_rule_leak_check_fails_for_each_store_that_forgets_the_reader(plant: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: each stand-in's own access step removed, at the call site the route reaches."""
    from tests.glass_trees.page_goldens import alert_queue_route

    if plant == "evidence read as one identity":
        monkeypatch.setattr(alert_queue_route, "readable", lambda element_id, reader: True)
        expected = "counted the audit entry"
    else:
        monkeypatch.setattr(rule_routes, "_in_reach", lambda rule, principal: True)
        expected = "out of the reader's reach"
    planted = page_goldens.compute(RULE, only=_RULE_LEAK_GOLDENS)
    assert any(expected in m for m in rule_leaks(planted)), rule_leaks(planted)


def rule_ledger_problems(kept: list[Any]) -> list[str]:
    files = [(e.artefact_kind, e.subject_kind, e.subject_id, e.item_count) for e in kept]
    expected = [("rule_file", "rule", rule_routes.SENTENCE, 1)] * 2
    return [] if files == expected else [f"the downloads recorded {files}, not one entry per file by the rule's id ({expected})"]


def test_each_rule_file_download_is_recorded_in_the_export_ledger() -> None:
    page_goldens.compute(RULE, only={"rule.rule-author.json"})
    assert rule_ledger_problems(rule_routes.LEDGERS["rule.rule-author.json"]) == []


def test_the_ledger_check_fails_for_a_download_not_recorded(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the ledger's `record` writing nothing, at the call site the route reaches."""

    async def forget(self: Any, entry: Any) -> None:
        return None

    monkeypatch.setattr(rule_routes.Ledger, "record", forget)
    page_goldens.compute(RULE, only={"rule.rule-author.json"})
    assert rule_ledger_problems(rule_routes.LEDGERS["rule.rule-author.json"])


def rule_refusal_problems(answers: dict[str, str]) -> list[str]:
    rules = f"/v1/investigations/{rule_routes.CASE}/rules"
    expected = {
        ("refused.rule-no-place.json", rules): (403, "place_required"),
        ("refused.rule-no-place.json", f"{rules}/{rule_routes.SENTENCE}/export.bpmn"): (403, "place_required"),
        ("refused.rule-no-place.json", f"{rules}/audit"): (403, "place_required"),
        ("refused.rule-author.json", f"{rules}/{rule_routes.OUT_OF_REACH}/versions"): (404, "rule_not_found"),
        ("refused.rule-author.json", f"{rules}/{rule_routes.OUT_OF_REACH}/export.bpmn"): (404, "rule_not_found"),
        ("rule.rule-viewer.json", f"{rules}/audit"): (403, "author access is needed"),
        ("rule.rule-writer.json", f"{rules}/audit"): (403, "right_required"),
    }
    found: list[str] = []
    for (name, path), (status, words) in expected.items():
        got = _answer(answers, name, path)
        if got[0] != status or words not in json.dumps(got[1]):
            found.append(f"{name} {path}: {got!r} is not the route's own {status} ({words})")
    return found


def test_the_rule_refusals_are_the_routes_own() -> None:
    assert rule_refusal_problems(page_goldens.on_disk(RULE)) == []


def test_a_rule_refusal_hand_written_is_found() -> None:
    """Rule 15: the level's refusal hand-written as a bare 404 (the shape a fixture that knew one refusal would leave)."""
    disk = page_goldens.on_disk(RULE)
    name = "rule.rule-viewer.json"
    edited = json.loads(disk[name])
    for answer in edited["answers"]:
        if answer["path"].endswith("/rules/audit"):
            answer["status"], answer["body"] = 404, {"detail": "Not Found"}
    planted = {**disk, name: page_goldens.render(edited)}
    assert any("author access is needed" in p for p in rule_refusal_problems(planted))


# ------------------------------------------------------------------------------------------------ held rows (slice RM6; WP-DS item 3)
#
# * a held rows golden that is not what its routes answer now                                  -> `test_the_held_goldens_are_what_the_routes_answer_now`
# * the OFFICIAL engineer sent the row only the SECRET engineer may read, or another dataset's
#   row, or told the counts of a load that wrote above them (rules 3 and 4)                       -> `test_each_held_reader_is_sent_only_what_they_may_see`
#   (each red at its real call site: the held row store ignoring the marking, `held_routes._may_read`; the
#   release's report read as if every marking were the releaser's, `services.api.app.report_view`'s `may_see_counts`)
# * a refusal golden that is not the route's own (the dataset's gate, the right, the loader role,
#   the clearance, another dataset's row)                                                         -> `test_the_held_refusals_are_the_routes_own`

from tests.glass_trees.page_goldens import held_routes  # noqa: E402

HELD = held_routes.ROUTE_ID
_HELD_LEAK_GOLDENS = {"held.held-engineer.json", "held.held-engineer-secret.json", "withheld.held-engineer-2.json"}
_HELD_PATH = f"/v1/datasets/{held_routes.DATASET}/held-rows"


def test_the_held_goldens_are_what_the_routes_answer_now() -> None:
    now, disk = page_goldens.compute(HELD), page_goldens.on_disk(HELD)
    assert page_goldens.drift(HELD, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {HELD}`"
    assert set(now) == set(disk) and len(disk) >= 8


def held_leaks(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    official = json.loads(answers["held.held-engineer.json"])["answers"]
    secret = json.loads(answers["held.held-engineer-secret.json"])["answers"]
    if held_routes.SECRET_ROW in json.dumps([a["body"] for a in official]):
        found.append("the official engineer is sent the held row only the secret engineer may read")
    if held_routes.SECRET_ROW not in json.dumps([a["body"] for a in secret]):
        found.append("the secret engineer is not sent the row they may read")
    if any(held_routes.ELSEWHERE_ROW in json.dumps([a["body"] for a in json.loads(answers[n])["answers"]]) for n in answers):
        found.append("a reader of the dataset is sent another dataset's held row")
    withheld = json.loads(answers["withheld.held-engineer-2.json"])["answers"]
    report = next(a["body"] for a in withheld if a["method"] == "POST" and a["status"] == 200)
    if report.get("withheld") is not True or report.get("edges_created") != 0:
        found.append("the official engineer is told the counts of a load that wrote above them")
    return found


def test_each_held_reader_is_sent_only_what_they_may_see() -> None:
    assert held_leaks(page_goldens.on_disk(HELD)) == []
    assert held_leaks(page_goldens.compute(HELD, only=_HELD_LEAK_GOLDENS)) == []


@pytest.mark.parametrize(
    "plant", ["held rows read without the marking", "held rows read without the dataset", "counts shown whatever the markings"]
)
def test_the_held_leak_check_fails_for_each_step_that_forgets_the_reader(plant: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: each access step removed, at the call site the route reaches."""
    if plant == "held rows read without the marking":
        monkeypatch.setattr(held_routes, "_may_read", lambda row, principal: True)
        expected = "only the secret engineer may read"
    elif plant == "held rows read without the dataset":
        monkeypatch.setattr(held_routes.HeldRows, "_there", lambda self, row, datasets, principal: row is not None)
        expected = "another dataset's held row"
    else:
        from services.api import load_records

        monkeypatch.setattr(load_records, "may_see_counts", lambda markings, reader, scheme: True)
        expected = "told the counts"
    planted = page_goldens.compute(HELD, only=_HELD_LEAK_GOLDENS)
    assert any(expected in m for m in held_leaks(planted)), held_leaks(planted)


def held_refusal_problems(answers: dict[str, str]) -> list[str]:
    at = f"/v1/datasets/{held_routes.DATASET}"
    release_a = f"{at}/ingest/recipes/{held_routes.RECIPE_A}/held-rows/release"
    release_d = f"{at}/ingest/recipes/{held_routes.RECIPE_D}/held-rows/release"
    reject = f"{at}/held-rows/reject"
    expected = {
        ("refused.held-other-unit.json", _HELD_PATH): (404, "not_found"),
        ("refused.held-other-unit.json", release_a): (404, "not_found"),
        ("refused.held-other-unit.json", reject): (404, "not_found"),
        ("refused.held-no-right.json", _HELD_PATH): (403, "read_held_rows"),
        ("refused.held-no-right.json", release_a): (403, "decide_held_rows"),
        ("refused.held-no-right.json", reject): (403, "decide_held_rows"),
        ("held.held-no-loader.json", release_a): (403, "You may not run pipelines here"),
        ("withheld.held-engineer-2.json", release_d): (403, "source_above_clearance"),
        ("noreason.held-engineer.json", reject): (422, "a rejection needs its reason"),
        ("elsewhere.held-engineer.json", reject): (404, "held_row_not_found"),
    }
    found: list[str] = []
    for (name, path), (status, words) in expected.items():
        got = [(a["status"], a["body"]) for a in json.loads(answers[name])["answers"] if a["path"] == path and a["status"] != 200]
        if not got or got[0][0] != status or words not in json.dumps(got[0][1]):
            found.append(f"{name} {path}: {got[:1]!r} is not the route's own {status} ({words})")
    return found


def test_the_held_refusals_are_the_routes_own() -> None:
    assert held_refusal_problems(page_goldens.on_disk(HELD)) == []


def test_a_held_refusal_hand_written_is_found() -> None:
    """Rule 15: the loader role's refusal hand-written as the right's (the shape a fixture that knew one 403 would leave)."""
    disk = page_goldens.on_disk(HELD)
    name = "held.held-no-loader.json"
    edited = json.loads(disk[name])
    for answer in edited["answers"]:
        if answer["method"] == "POST" and "release" in answer["path"]:
            answer["body"] = {"detail": {"error": "right_required", "right": "decide_held_rows"}}
    planted = {**disk, name: page_goldens.render(edited)}
    assert any("run pipelines" in p for p in held_refusal_problems(planted))


# ------------------------------------------------------------------------------------------------ a rule's frame and draft (slice RM2b1)
#
# * a draft golden that is not what its routes answer now                                       -> `test_the_draft_goldens_are_what_the_routes_answer_now`
# * a drawn or another case's dataset offered, a team's members told to a reader who does not
#   lead it, or another case's draft read through this case (rule 4)                              -> `test_each_draft_reader_is_offered_only_what_they_may_use`
#   (each red at its real call site: the dataset store's case datasets, `InMemoryDatasetStore.chosen_of_case`; the
#   rule store's reach, `rule_store.MemoryRules.get_listed`)
# * the in-memory store not refusing what the real store refuses (rule 15: the dataset changed)  -> `test_the_draft_refusals_are_the_routes_own`

from tests.glass_trees.page_goldens import rule_draft_routes  # noqa: E402

DRAFTS = rule_draft_routes.ROUTE_ID
_DRAFT_PATH = f"/v1/investigations/{rule_draft_routes.CASE}/rules"


def test_the_draft_goldens_are_what_the_routes_answer_now() -> None:
    now, disk = page_goldens.compute(DRAFTS), page_goldens.on_disk(DRAFTS)
    assert page_goldens.drift(DRAFTS, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {DRAFTS}`"
    assert set(now) == set(disk) and len(disk) >= 9


def draft_leaks(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    drafting = json.loads(answers["drafting.draft-author.json"])["answers"]
    offered = next(a["body"] for a in drafting if a["path"] == f"{_DRAFT_PATH}/datasets")
    if {o["id"] for o in offered} != {rule_draft_routes.HARBOUR, rule_draft_routes.HARBOUR_TWO}:
        found.append(f"the datasets offered are {sorted(o['id'] for o in offered)}, not the case's own sources")
    teams = next(a["body"] for a in drafting if a["path"].endswith("/alert-teams"))
    if any(t["members"] for t in teams):
        found.append("a team's members are told to a reader who does not lead it")
    reading = json.loads(answers["reading.draft-reader.json"])["answers"]
    elsewhere = next(a for a in reading if a["path"] == f"{_DRAFT_PATH}/{rule_draft_routes.ELSEWHERE}/draft")
    if elsewhere["status"] != 404:
        found.append("another case's draft is read through this case")
    return found


def test_each_draft_reader_is_offered_only_what_they_may_use() -> None:
    assert draft_leaks(page_goldens.on_disk(DRAFTS)) == []
    assert draft_leaks(page_goldens.compute(DRAFTS, only={"drafting.draft-author.json", "reading.draft-reader.json"})) == []


@pytest.mark.parametrize("plant", ["every dataset is the case's", "rules read across cases"])
def test_the_draft_leak_check_fails_for_each_store_that_forgets_the_case(plant: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: each stand-in's own scoping removed, at the call site the route reaches."""
    from services.api.datasets import InMemoryDatasetStore

    from tests.glass_trees.page_goldens import rule_store

    if plant == "every dataset is the case's":
        async def every(self: Any, investigation_id: str) -> list[Any]:
            return list(self.datasets.values()) if hasattr(self, "datasets") else []

        real = InMemoryDatasetStore.chosen_of_case

        async def all_of_them(self: Any, investigation_id: str) -> list[Any]:
            mine = await real(self, investigation_id)
            others = [d for c in self.cases if c != investigation_id for d in await real(self, c)]
            return [*mine, *others]

        monkeypatch.setattr(InMemoryDatasetStore, "chosen_of_case", all_of_them)
        expected = "not the case's own sources"
    else:
        async def any_case(self: Any, rule_id: str, investigation_id: str, principal: Any) -> Any:
            from services.api.typology_rules import TypologyRuleNotFoundError

            kept = self.kept.get(rule_id)
            if kept is None:
                raise TypologyRuleNotFoundError(rule_id)
            return kept.rule

        monkeypatch.setattr(rule_store.MemoryRules, "get_listed", any_case)
        expected = "another case's draft"
    planted = page_goldens.compute(DRAFTS, only={"drafting.draft-author.json", "reading.draft-reader.json"})
    assert any(expected in m for m in draft_leaks(planted)), draft_leaks(planted)


def draft_refusal_problems(answers: dict[str, str]) -> list[str]:
    expected = {
        ("refused-required.draft-author.json", f"{_DRAFT_PATH}/drafts"): (422, "dataset_required"),
        ("refused-scope.draft-author.json", f"{_DRAFT_PATH}/drafts"): (422, "sentence_refused"),
        ("refused-team.draft-author.json", f"{_DRAFT_PATH}/drafts"): (409, "unknown_team"),
        ("refused-drawn.draft-author.json", f"{_DRAFT_PATH}/drafts"): (404, "dataset_not_found"),
        ("refused-fixed.draft-author.json", f"{_DRAFT_PATH}/{rule_draft_routes.SEEDED}/draft"): (409, "rule_dataset_fixed"),
        ("refused.draft-viewer.json", f"{_DRAFT_PATH}/datasets"): (403, "author access is needed"),
        ("refused.draft-no-right.json", f"{_DRAFT_PATH}/drafts"): (403, "author_rules"),
    }
    found: list[str] = []
    for (name, path), (status, words) in expected.items():
        got = _answer(answers, name, path)
        if got[0] != status or words not in json.dumps(got[1]):
            found.append(f"{name} {path}: {got!r} is not the route's own {status} ({words})")
    return found


def test_the_draft_refusals_are_the_routes_own() -> None:
    assert draft_refusal_problems(page_goldens.on_disk(DRAFTS)) == []


def test_the_draft_refusal_check_fails_for_a_store_that_forgets_a_rules_dataset(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the in-memory store answering a rule with whatever dataset is asked of it (a store that forgets what was saved): the route
    and the store then let a changed dataset through, and the check says the refusal is not the route's."""
    from tests.glass_trees.page_goldens import rule_store

    real = rule_store.MemoryRules.get_listed

    async def forgetful(self: Any, rule_id: str, investigation_id: str, principal: Any) -> Any:
        rule = await real(self, rule_id, investigation_id, principal)
        return rule.model_copy(update={"dataset_id": rule_draft_routes.HARBOUR_TWO})

    monkeypatch.setattr(rule_store.MemoryRules, "get_listed", forgetful)
    planted = {**page_goldens.on_disk(DRAFTS), **page_goldens.compute(DRAFTS, only={"refused-fixed.draft-author.json"})}
    assert any("rule_dataset_fixed" in p for p in draft_refusal_problems(planted))


# ------------------------------------------------------------------------------------------------ watched patterns (slice RM3a)
#
# * a watches golden that is not what its routes answer now                                     -> `test_the_watches_goldens_are_what_the_routes_answer_now`
# * a reader sent another's watch or pattern, a schedule set on another's watch, or another's
#   pattern watched (rule 4)                                                                       -> `test_each_watches_reader_is_sent_only_their_own`
#   (each red at its real call site: the monitor store's and the pattern store's `WHERE owner_id`, `watches_routes.Monitors` and `.Patterns`)

from tests.glass_trees.page_goldens import watches_routes  # noqa: E402

WATCHES = watches_routes.ROUTE_ID
_WATCH_GOLDENS = {"watching.watch-owner.json", "watching.watch-other.json"}


def test_the_watches_goldens_are_what_the_routes_answer_now() -> None:
    now, disk = page_goldens.compute(WATCHES), page_goldens.on_disk(WATCHES)
    assert page_goldens.drift(WATCHES, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {WATCHES}`"
    assert set(now) == set(disk) and len(disk) >= 7


def watches_leaks(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    owner = json.loads(answers["watching.watch-owner.json"])["answers"]
    other = json.loads(answers["watching.watch-other.json"])["answers"]
    if watches_routes.OTHERS in json.dumps([a["body"] for a in owner]) or watches_routes.THEIRS in json.dumps([a["body"] for a in owner]):
        found.append("the owner is sent another reader's watch or pattern")
    posts = {a["path"].rsplit("/", 1)[-1]: a for a in other if a["method"] != "GET"}
    if posts["schedule"]["status"] != 404:
        found.append("a schedule is set on another reader's watch")
    if posts["monitors"]["status"] != 404:
        found.append("another reader's pattern is watched")
    return found


def test_each_watches_reader_is_sent_only_their_own() -> None:
    assert watches_leaks(page_goldens.on_disk(WATCHES)) == []
    assert watches_leaks(page_goldens.compute(WATCHES, only=_WATCH_GOLDENS)) == []


@pytest.mark.parametrize("plant", ["every owner's watches", "every owner's patterns", "another's schedule set"])
def test_the_watches_check_fails_for_each_store_that_forgets_the_owner(plant: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: each stand-in's own `WHERE owner_id` removed, at the call site the route reaches."""
    if plant == "every owner's watches":
        async def all_monitors(self: Any, principal: Any) -> list[Any]:
            return list(self.held)

        monkeypatch.setattr(watches_routes.Monitors, "list_authorized", all_monitors)
        expected = "another reader's watch"
    elif plant == "every owner's patterns":
        async def all_patterns(self: Any, principal: Any) -> list[Any]:
            return list(self.held)

        async def any_pattern(self: Any, pattern_id: str, principal: Any, *, version: int | None = None) -> Any:
            return next(p for p in self.held if p.pattern_id == pattern_id)

        monkeypatch.setattr(watches_routes.Patterns, "list_authorized", all_patterns)
        monkeypatch.setattr(watches_routes.Patterns, "get_authorized", any_pattern)
        expected = "pattern"
    else:
        async def anyones(self: Any, monitor_id: str, principal: Any, schedule: Any) -> Any:
            for i, m in enumerate(self.held):
                if m.id == monitor_id:
                    self.held[i] = m.model_copy(update={"every": schedule.every, "hour": schedule.hour, "weekday": schedule.weekday})
                    return self.held[i]
            raise AssertionError(monitor_id)

        monkeypatch.setattr(watches_routes.Monitors, "set_schedule", anyones)
        expected = "a schedule is set"
    planted = page_goldens.compute(WATCHES, only=_WATCH_GOLDENS)
    assert any(expected in m for m in watches_leaks(planted)), watches_leaks(planted)


# ------------------------------------------------------------------------------------------------ hotlists (slice RM3b)
#
# * a hotlists golden that is not what its routes answer now                                    -> `test_the_hotlists_goldens_are_what_the_routes_answer_now`
# * a reader sent another's hotlist, another's audience changed, or a fixed audience changed (rule 4) -> `test_the_hotlists_routes_refuse_as_they_must`
#   (each red at its real call site: the hotlist store's `WHERE owner_id`, `hotlists_routes.Hotlists`; the deployment's setting,
#   `MonitoringSettings.hotlist_audience_editable`)

from tests.glass_trees.page_goldens import hotlists_routes  # noqa: E402

HOT = hotlists_routes.ROUTE_ID
_HOT_GOLDENS = {"hotlists.watch-owner.json", "hotlists.watch-other.json", "fixed.watch-fixed.json"}


def test_the_hotlists_goldens_are_what_the_routes_answer_now() -> None:
    now, disk = page_goldens.compute(HOT), page_goldens.on_disk(HOT)
    assert page_goldens.drift(HOT, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {HOT}`"
    assert set(now) == set(disk) and len(disk) >= 5


def hotlist_problems(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    owner = json.loads(answers["hotlists.watch-owner.json"])["answers"]
    if hotlists_routes.THEIRS in json.dumps([a["body"] for a in owner]):
        found.append("the owner is sent another reader's hotlist")
    other = [a for a in json.loads(answers["hotlists.watch-other.json"])["answers"] if a["method"] == "PUT"]
    if not other or other[0]["status"] != 404:
        found.append("another reader's hotlist's audience is changed")
    fixed = [a for a in json.loads(answers["fixed.watch-fixed.json"])["answers"] if a["method"] == "PUT"]
    if not fixed or fixed[0]["status"] != 403 or "hotlist_audience_fixed" not in json.dumps(fixed[0]["body"]):
        found.append("a fixed audience is changed")
    return found


def test_the_hotlists_routes_refuse_as_they_must() -> None:
    assert hotlist_problems(page_goldens.on_disk(HOT)) == []
    assert hotlist_problems(page_goldens.compute(HOT, only=_HOT_GOLDENS)) == []


@pytest.mark.parametrize("plant", ["every owner's hotlists", "the audience always editable"])
def test_the_hotlists_check_fails_for_each_refusal_taken_away(plant: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the store's owner filter, or the deployment's fixed setting, removed where the route reaches it."""
    if plant == "every owner's hotlists":
        async def every(self: Any, principal: Any) -> list[Any]:
            return list(self.held)

        async def anyones(self: Any, hotlist_id: str, principal: Any) -> Any:
            return next(h for h in self.held if h.id == hotlist_id)

        monkeypatch.setattr(hotlists_routes.Hotlists, "list_authorized", every)
        monkeypatch.setattr(hotlists_routes.Hotlists, "get_authorized", anyones)
        expected = "another reader's hotlist"
    else:
        from services.api.config import MonitoringSettings

        real = MonitoringSettings.__init__

        def always(self: Any, *args: Any, **kwargs: Any) -> None:
            real(self, *args, **{**kwargs, "hotlist_audience_editable": True})

        monkeypatch.setattr(MonitoringSettings, "__init__", always)
        expected = "a fixed audience is changed"
    planted = page_goldens.compute(HOT, only=_HOT_GOLDENS)
    assert any(expected in m for m in hotlist_problems(planted)), hotlist_problems(planted)


# ------------------------------------------------------------------------------------------------ connection strength (slice RM4a)
#
# * a strength golden that is not what its routes answer now                                     -> `test_the_strength_goldens_are_what_the_routes_answer_now`
# * a non-Author's change saved, can_override told true to a Viewer, or a refused influencer let in (rule 4) -> `test_the_strength_routes_refuse_as_they_must`
#   (red at its real call site: `check_influencers`, which the route calls on the added influencers)

from tests.glass_trees.page_goldens import strength_routes  # noqa: E402

STRENGTH = strength_routes.ROUTE_ID


def test_the_strength_goldens_are_what_the_routes_answer_now() -> None:
    now, disk = page_goldens.compute(STRENGTH), page_goldens.on_disk(STRENGTH)
    assert page_goldens.drift(STRENGTH, now, disk) == [], f"the goldens have drifted: run `python -m scripts.page_goldens --write {STRENGTH}`"
    assert set(now) == set(disk) and len(disk) >= 5


def strength_problems(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    viewer = json.loads(answers["strength.strength-viewer.json"])["answers"]
    put = next(a for a in viewer if a["method"] == "PUT")
    if viewer[0]["body"]["can_override"] is not False or put["status"] != 403:
        found.append("a Viewer may override the case's strength")
    refused = [a for a in json.loads(answers["refused.strength-author-2.json"])["answers"] if a["method"] == "PUT"]
    if not refused or refused[0]["status"] != 422 or refused[0]["body"].get("error") != "influencer_refused":
        found.append("an influencer naming an undeclared link type is let in")
    return found


def test_the_strength_routes_refuse_as_they_must() -> None:
    assert strength_problems(page_goldens.on_disk(STRENGTH)) == []
    assert strength_problems(page_goldens.compute(STRENGTH, only={"strength.strength-viewer.json", "refused.strength-author-2.json"})) == []


def test_the_strength_check_fails_for_an_ontology_check_taken_away(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: `check_influencers` answering yes, where the route calls it."""
    from services.api import app as app_module

    monkeypatch.setattr(app_module, "check_influencers", lambda influencers, ontology: None)
    planted = page_goldens.compute(STRENGTH, only={"strength.strength-viewer.json", "refused.strength-author-2.json"})
    assert any("undeclared link type is let in" in p for p in strength_problems(planted))



# ------------------------------------------------------------------------------------------------ the installation set (slice RM4b1)
#
# * the proposer's own approval taken, or a version no longer waiting decided (ADR-139 decision 3) -> `test_the_set_decisions_refuse_as_they_must`
#   (red at its real call site: the store's own-version check, `strength_routes` `MemoryInfluencers.approve`)


def set_problems(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    own = [a for a in json.loads(answers["set.set-manager.json"])["answers"] if a["method"] == "POST"]
    if not own or own[0]["status"] != 403 or "own_change" not in json.dumps(own[0]["body"]):
        found.append("the proposer approves their own version")
    stale = [a for a in json.loads(answers["set.set-checker-3.json"])["answers"] if a["method"] == "POST"]
    if not stale or stale[0]["status"] != 409:
        found.append("a version no longer waiting is decided")
    return found


def test_the_set_decisions_refuse_as_they_must() -> None:
    assert set_problems(page_goldens.on_disk(STRENGTH)) == []


def test_the_set_check_fails_for_a_store_that_lets_the_proposer_approve(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the store's own-version check removed, where the route reaches it: the proposer named someone else."""
    real = strength_routes._store

    def forgetful(with_installation: bool, world: str = "") -> Any:
        store = real(with_installation, world)
        store.versions = [v.model_copy(update={"proposed_by": "someone-else"}) for v in store.versions]
        return store

    monkeypatch.setattr(strength_routes, "_store", forgetful)
    planted = {**page_goldens.on_disk(STRENGTH), **page_goldens.compute(STRENGTH, only={"set.set-manager.json"})}
    assert any("approves their own version" in p for p in set_problems(planted))


# ------------------------------------------------------------------------------------------------ an influencer written by form (slice RM4b2)
#
# * a new version taken while one is already waiting (ADR-139 decision 3: one waiting at a time), or the listing the form offers datasets
#   from naming a dataset of a case the reader does not hold (rule 3) -> `test_the_form_goldens_refuse_and_offer_as_they_must`
#   (red at their real call sites: the store's `propose` given no version waiting; the listing given a case the reader does not hold)


def form_problems(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    waiting = [a for a in json.loads(answers["set.set-proposer-2.json"])["answers"] if a["method"] == "POST"]
    if not waiting or waiting[0]["status"] != 409 or "influencer_change_refused" not in json.dumps(waiting[0]["body"]):
        found.append("a new version is taken while one is waiting")
    listing = [a for a in json.loads(answers["propose.set-proposer-3.json"])["answers"] if a["path"] == "/v1/investigations"]
    if not listing or "ledger-extract" in json.dumps(listing[0]["body"]) or "harbour-extract" not in json.dumps(listing[0]["body"]):
        found.append("the listing names a dataset of a case the reader does not hold")
    return found


def test_the_form_goldens_refuse_and_offer_as_they_must() -> None:
    assert form_problems(page_goldens.on_disk(STRENGTH)) == []


def test_the_form_check_fails_for_a_store_that_takes_a_second_waiting_version(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the waiting version gone from the store the route reaches, so its `propose` takes a second."""
    real = strength_routes._store

    def unwaiting(with_installation: bool, world: str = "") -> Any:
        store = real(with_installation, world)
        store.versions = [v for v in store.versions if v.status != "pending"]
        return store

    monkeypatch.setattr(strength_routes, "_store", unwaiting)
    planted = {**page_goldens.on_disk(STRENGTH), **page_goldens.compute(STRENGTH, only={"set.set-proposer-2.json"})}
    assert any("taken while one is waiting" in p for p in form_problems(planted))


def test_the_form_check_fails_for_a_listing_of_a_case_the_reader_does_not_hold(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the reader given the older case too, so the real listing route names its ledger extract."""
    monkeypatch.setitem(strength_routes._READERS, "set-proposer-3",
                        ("analyst-set-proposer-3", ["analyst"], {strength_routes.CASE: "viewer", strength_routes.REFUSED_CASE: "viewer"}))  # fmt: skip
    planted = {**page_goldens.on_disk(STRENGTH), **page_goldens.compute(STRENGTH, only={"propose.set-proposer-3.json"})}
    assert any("does not hold" in p for p in form_problems(planted))


# ------------------------------------------------------------------------------------------------ the pack export (slice GR6a2)
#
from tests.glass_trees.page_goldens import export_routes  # noqa: E402

# * an override exported by a reader without `export_override` (SE4b, the owner's R-O4 (a); rule 4), or a refused export that still wrote
#   the export ledger                                         -> `test_an_override_without_the_right_is_refused_and_writes_nothing`
#   (red at its real call site: the reader given the right, `rights_for` as the route asks it)


def export_problems(answers: dict[str, str]) -> list[str]:
    found: list[str] = []
    byhand = [a for a in json.loads(answers["consult.export-no-override-2.json"])["answers"] if a["method"] == "POST"]
    if not byhand or byhand[0]["status"] != 403 or '"right": "export_override"' not in json.dumps(byhand[0]["body"]):
        found.append("an override by a reader without export_override is exported")
    if export_routes.LEDGERS.get("consult.export-no-override-2.json") is not None and export_routes.LEDGERS["consult.export-no-override-2.json"].entries:
        found.append("a refused override wrote the export ledger")
    return found


def test_an_override_without_the_right_is_refused_and_writes_nothing() -> None:
    computed = page_goldens.compute(export_routes.ROUTE_ID, only={"consult.export-no-override-2.json"})
    assert computed == {k: v for k, v in page_goldens.on_disk(export_routes.ROUTE_ID).items() if k in computed}
    assert export_problems({**page_goldens.on_disk(export_routes.ROUTE_ID), **computed}) == []


def test_the_export_check_fails_for_a_reader_given_the_override_right(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the reader holds `export_override` where the route asks for it (`app.rights_for`), so the override goes through."""
    from schemas.rights import Right
    from services.api import app as app_module

    real = app_module.rights_for
    monkeypatch.setattr(app_module, "rights_for", lambda roles: real(roles) | {Right.EXPORT_OVERRIDE})
    planted = page_goldens.compute(export_routes.ROUTE_ID, only={"consult.export-no-override-2.json"})
    problems = export_problems({**page_goldens.on_disk(export_routes.ROUTE_ID), **planted})
    assert any("is exported" in p for p in problems) and any("wrote the export ledger" in p for p in problems), problems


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
