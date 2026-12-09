"""The seed's withdrawal stage (WP-DEMO for FC15 part 2, ADR-110 Amendment 21; the conductor's
09:40 ruling (b)): Number owners refreshed once as a full snapshot with its last row dropped, so
Load data's provenance report shows a real Rows withdrawn on the Preview. A seed stage of its own,
named in `pid_files`, run by `run_stages` like any other, and never a second load path.

Each invariant and the case that fails without it (rule 12):
- the stage is Number owners' own recipe, named in `pid_files` beside the order and not in it (the
  order, its positions and the files the generator writes are ADR-127 Amendment 23's):
  `test_the_refresh_is_number_owners_own_recipe_named_in_pid_files`;
- the seed runs it after its own stages, through the one runner, so the R17 guard and the
  standing-load check apply to it: `test_the_seed_runs_the_refresh_after_its_own_stages`;
- its file is Number owners' file less its last record, whole records (a quoted field holding a new
  line is one record), beneath the listed folder where the Studio's listing does not look, written
  by the seed's one writer of files and counted for the check that a file was read whole:
  `test_the_refreshed_file_waits_under_incoming_less_its_last_record`;
- its run reads it from where a run may read a file, directly in the dataset's folder (the real
  `studio_profile._confined`; the Preview's install of 6 December failed here, reading it from
  `incoming/`), released there from `incoming/` only as it runs:
  `test_the_refresh_is_read_from_the_datasets_folder_released_as_it_runs`;
- its run is a source refresh read as a full snapshot that withdraws dropped rows, every other
  stage's a manual run with no refresh: `test_only_the_refresh_runs_as_a_snapshot_that_withdraws`;
- a reseed where its load stands does not refresh again, and one where only the seed's own loads
  stand runs the refresh alone: `test_a_reseed_does_not_refresh_again`;
- the rehearsal reset leaves it, as every load of the seed's own moment: `test_the_reset_leaves_it`.

The seed's own wiring over fakes (`test_seed_pid.py`'s end to end) shows the refresh reaching
`run_recipe_as` with its trigger and read.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): pytest's own temporary folder.
"""

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from scripts import seed_pid
from services.api import studio_profile
from services.ingest.watermark import RefreshRead

from demo_fixtures import pid_files, pid_plan
from schemas.ingest import LoadRecord, LoadReport

NOW = datetime(2026, 12, 6, 11, 0, tzinfo=UTC)
#: Three records, the second holding a new line inside a quoted field.
OWNERS_TEXT = 'owner_ref,number\nP-1,07700900001\n"P-2\nsecond line",07700900002\nP-3,07700900003\n'


def _root(tmp_path: Path) -> Path:
    return tmp_path / "ingest"


def _refresh() -> Any:
    (refresh,) = pid_files.SEED_REFRESHES
    return refresh


def test_the_refresh_is_number_owners_own_recipe_named_in_pid_files() -> None:
    refresh = _refresh()
    owners = next(s for s in pid_files.SEED_ORDER if s.file == pid_files.OWNERS)
    assert refresh.of == pid_files.OWNERS
    assert refresh.recipe == owners.recipe and refresh.moment == "seed" == owners.moment
    assert refresh.file == pid_files.OWNERS_REFRESH
    assert refresh.file not in {s.file for s in pid_files.SEED_ORDER}
    assert refresh not in pid_files.SEED_ORDER, "the order, and its positions, are unchanged"


def test_the_seed_runs_the_refresh_after_its_own_stages() -> None:
    assert seed_pid.stages_to_run() == (*pid_files.seed_stages("seed"), *pid_files.SEED_REFRESHES)


def _writer(plan: Any, out_dir: Path) -> pid_files.WriteReport:
    """`pid_files.write_files` as the seed sees it: every seed file, Number owners with three
    records."""
    records = []
    for name in dict.fromkeys(s.file for s in pid_files.SEED_ORDER):
        name = f"incoming/{name}" if name == pid_files.BATCH_2 else name
        path = out_dir / name
        path.parent.mkdir(parents=True, exist_ok=True)
        text = OWNERS_TEXT if name == pid_files.OWNERS else "a,b\n1,2\n"
        path.write_text(text, encoding="utf-8", newline="")
        rows = 3 if name == pid_files.OWNERS else 1
        records.append(pid_files.FileRecord(name, rows, path.stat().st_size, "x"))
    (out_dir / pid_files.MANIFEST).write_text("{}", encoding="utf-8")
    return pid_files.WriteReport("demo", 1, tuple(records), (), {}, "{}")


def _records(path: Path) -> list[list[str]]:
    return list(csv.reader(io.StringIO(path.read_text(encoding="utf-8"), newline="")))


def test_the_refreshed_file_waits_under_incoming_less_its_last_record(tmp_path: Path) -> None:
    root = _root(tmp_path)
    plan = pid_plan.build_plan("demo")
    written = seed_pid.write_listed_files(plan, root, write=_writer)
    refreshed = seed_pid.incoming_folder(root) / pid_files.OWNERS_REFRESH
    assert refreshed.is_file()
    assert not (seed_pid.listed_folder(root) / pid_files.OWNERS_REFRESH).exists(), "never listed"
    owners = _records(seed_pid.listed_folder(root) / pid_files.OWNERS)
    assert _records(refreshed) == owners[:-1]
    assert _records(refreshed)[2] == ["P-2\nsecond line", "07700900002"], "a record kept whole"
    assert written[pid_files.OWNERS_REFRESH] == 2, "its rows, for the check it was read whole"
    first = refreshed.read_bytes()
    seed_pid.write_listed_files(plan, root, write=_writer)
    assert refreshed.read_bytes() == first, "a second write is byte for byte the first"
    resolved = seed_pid.resolve(_refresh(), root)
    assert resolved.source == str(seed_pid.listed_folder(root) / pid_files.OWNERS_REFRESH)
    assert resolved.recipe_id == seed_pid.recipe_id_of(_refresh().recipe)


def test_the_refresh_is_read_from_the_datasets_folder_released_as_it_runs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = _root(tmp_path)
    monkeypatch.setenv("OSPREY_INGEST_ROOT", str(root))
    seed_pid.write_listed_files(pid_plan.build_plan("demo"), root, write=_writer)
    resolved = seed_pid.resolve(_refresh(), root)
    # The real rule a run reads by, for the dataset every seed recipe is entered in.
    assert studio_profile.offered_to(resolved.source, seed_pid.FOLDER)
    assert not Path(resolved.source).exists(), "not listed before its run"
    seed_pid.ready_to_run(resolved, root)
    waiting = seed_pid.incoming_folder(root) / pid_files.OWNERS_REFRESH
    assert Path(resolved.source).read_bytes() == waiting.read_bytes()
    seed_pid.ready_to_run(resolved, root)  # a second release changes nothing
    assert Path(resolved.source).read_bytes() == waiting.read_bytes()
    # Every other stage is read where it was written: nothing is moved for it.
    for stage in pid_files.seed_stages("seed"):
        item = seed_pid.resolve(stage, root)
        assert studio_profile.offered_to(item.source, seed_pid.FOLDER)
        seed_pid.ready_to_run(item, root)


def test_the_seed_releases_its_refresh_through_the_users_own_chapter_9_release(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The owner's condition 2 (R198): the seed's withdrawal stage releases its file out of `incoming/` through the very function a
    user's chapter 9 and chapter 12 releases go through (`release_files`: the same refusal before copying anything, the same copy),
    never a seed-only move. The user's commands keep their resolution guard around it (Amendment 34), as a rehearsal's."""
    root = _root(tmp_path)
    monkeypatch.setenv("OSPREY_INGEST_ROOT", str(root))
    seed_pid.write_listed_files(pid_plan.build_plan("demo"), root, write=_writer)
    called: list[tuple[str, ...]] = []
    real = seed_pid.release_files

    def watched(at: Path, files: Any) -> str:
        called.append(tuple(files))
        # The refresh is released for real; chapter 9's and 12's files are not written in this world, and only the call is asked.
        return real(at, files) if tuple(files) == (pid_files.OWNERS_REFRESH,) else ""

    monkeypatch.setattr(seed_pid, "release_files", watched)
    seed_pid.ready_to_run(seed_pid.resolve(_refresh(), root), root)
    seed_pid.release_batch_2(root)
    seed_pid.release_chapter_12(root)
    assert called == [(pid_files.OWNERS_REFRESH,), tuple(seed_pid.CHAPTER_9_FILES), tuple(seed_pid.CHAPTER_12_FILES)]


def test_the_refresh_is_refused_by_name_when_its_file_is_not_waiting(tmp_path: Path) -> None:
    root = _root(tmp_path)
    with pytest.raises(seed_pid.SeedRefusal, match=pid_files.OWNERS_REFRESH):
        seed_pid.ready_to_run(seed_pid.resolve(_refresh(), root), root)


def test_only_the_refresh_runs_as_a_snapshot_that_withdraws(tmp_path: Path) -> None:
    root = _root(tmp_path)
    refresh = seed_pid.resolve(_refresh(), root)
    assert seed_pid.run_arguments(refresh) == {
        "trigger": "source_refresh",
        "refresh": RefreshRead(
            source_id=refresh.recipe_id, mode="snapshot", dropped_rows="withdraw"
        ),
    }
    assert seed_pid.run_arguments(refresh)["refresh"].withdraws
    for stage in pid_files.seed_stages("seed"):
        assert seed_pid.run_arguments(seed_pid.resolve(stage, root)) == {
            "trigger": "manual",
            "refresh": None,
        }


def _record(n: int, resolved: Any) -> LoadRecord:
    return LoadRecord(
        load_id=f"load-{n}", recipe_id=resolved.recipe_id, recipe_version=resolved.version,
        source=resolved.source, started_at=NOW, created_by=seed_pid.ENGINEER_USERNAME,
        investigation_id=seed_pid.FOLDER,
    )  # fmt: skip


async def test_a_reseed_does_not_refresh_again(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = _root(tmp_path)
    monkeypatch.setenv("OSPREY_INGEST_ROOT", str(root))
    resolved = [seed_pid.resolve(s, root) for s in seed_pid.stages_to_run()]
    ran: list[str] = []

    async def run(item: Any) -> LoadReport:
        # As the real run refuses (R198 condition 4, rule 15): a stage's file is read only directly in its dataset's folder.
        studio_profile._confined(item.source, seed_pid.FOLDER)
        ran.append(item.stage.file)
        return LoadReport(load_id="x", recipe_id=item.recipe_id, recipe_version=item.version)

    every = [_record(n, r) for n, r in enumerate(resolved)]
    results = await seed_pid.run_stages(resolved, every, run=run)
    assert ran == [] and all(r.skipped for r in results)
    own = [
        _record(n, r) for n, r in enumerate(resolved) if r.stage.file != pid_files.OWNERS_REFRESH
    ]
    await seed_pid.run_stages(resolved, own, run=run)
    assert ran == [pid_files.OWNERS_REFRESH]


def test_every_stage_reads_a_file_its_datasets_folder_offers(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """R198 condition 4 (rule 15), quick and offline: every stage `stages_to_run` gives reads its file where a run may read one, by
    the real rule the run applies (`studio_profile.offered_to`, the listing's, and `_confined`, the run's). Red at dc56bafe1, where the
    withdrawal stage read `incoming/`: the failure every fresh stack met, which no offline test could see."""
    root = _root(tmp_path)
    monkeypatch.setenv("OSPREY_INGEST_ROOT", str(root))
    refused = []
    for stage in seed_pid.stages_to_run():
        source = seed_pid.resolve(stage, root).source
        if not studio_profile.offered_to(source, seed_pid.FOLDER):
            refused.append(stage.file)
            continue
        studio_profile._confined(source, seed_pid.FOLDER)
    assert refused == [], refused
    assert len(seed_pid.stages_to_run()) > 1


def test_the_reset_leaves_it(tmp_path: Path) -> None:
    refresh = _record(1, seed_pid.resolve(_refresh(), _root(tmp_path)))
    assert seed_pid.choose_reset([refresh]) == []
    assert refresh.recipe_id not in {
        seed_pid.incidents_recipe_id(), seed_pid.reports_recipe_id(), seed_pid.comms_recipe_id(),
        *seed_pid.monitoring_recipe_ids(), *seed_pid.chapter_12_recipe_ids(),
    }, "the reset does not even ask for its recipe's loads"  # fmt: skip
