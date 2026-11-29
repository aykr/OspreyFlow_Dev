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
