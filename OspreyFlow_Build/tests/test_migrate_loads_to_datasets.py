"""`scripts.migrate_loads_to_datasets`'s plan, read from a snapshot alone (WP-DS item 3; ADR-140
Amendment 25, approved): which case's loading rows move to which dataset, and what is left, in
words, never guessed. The store half (the dry run writes nothing, the real run moves every table, a
second run changes nothing) is `test_migrate_loads_to_datasets_store.py`.

What a mistake would do, and the case that catches it:

- the case's layer taken as its dataset, so loads move into analysis
  (`test_a_case_moves_to_its_first_dataset_never_its_layer`);
- a composite loaded into (`test_a_case_reading_a_composite_is_left_in_words`);
- a value that is already a dataset's moved again, or one that is no case guessed at
  (`test_a_dataset_scope_is_left_alone_and_an_unknown_one_is_said`);
- two cases' keys merged under one dataset, so one case's rows are dropped as loaded
  (`test_a_case_whose_keys_would_meet_anothers_is_left`);
- a scheduled pipeline left with no dataset, so its runs are refused
  (`test_a_pipeline_set_in_a_case_is_given_that_cases_dataset`).
"""

from __future__ import annotations

import asyncio

from scripts.migrate_loads_to_datasets import Move, Snapshot, migrate, plan

COLUMNS = frozenset(
    {
        ("recipe_runs", "investigation_id"),
        ("recipe_runs", "load_records"),
        ("recipe_runs", "dataset_id"),
        ("loaded_row_keys", "investigation_id"),
        ("withdrawn_row_keys", "investigation_id"),
        ("held_rows", "investigation_id"),
        ("studio_recipes", "schedule_case"),
    }
)


def _snap(**kw: object) -> Snapshot:
    base: dict[str, object] = {
        "scopes": {"case-pid": 12},
        # As the snapshot reads it: the first dataset by position that is not the layer.
        "first_dataset": {"case-pid": ("prison-intelligence", "source")},
        "datasets": frozenset({"prison-intelligence", "layer-case-pid"}),
        "columns": COLUMNS,
    }
    return Snapshot(**(base | kw))  # type: ignore[arg-type]


def test_a_case_moves_to_its_first_dataset_never_its_layer() -> None:
    assert plan(_snap()).moves == [Move("case-pid", "prison-intelligence")]


def test_a_case_reading_a_composite_is_left_in_words() -> None:
    got = plan(_snap(first_dataset={"case-pid": ("both", "composite")}))
    assert got.moves == []
    assert ["composite" in line and "case-pid" in line for line in got.left] == [True]


def test_a_dataset_scope_is_left_alone_and_an_unknown_one_is_said() -> None:
    got = plan(_snap(scopes={"prison-intelligence": 4, "gone": 2}))
    assert got.moves == []
    assert len(got.left) == 1 and "'gone'" in got.left[0] and "neither a case" in got.left[0]


def test_a_case_whose_keys_would_meet_anothers_is_left() -> None:
    got = plan(_snap(meets={"case-pid": 3}))
    assert got.moves == [] and "3 kept row key(s)" in got.left[0]


def test_a_pipeline_set_in_a_case_is_given_that_cases_dataset() -> None:
    got = plan(_snap(pipelines={"pid-visits": "case-pid", "orphan": None, "odd": "case-x"}))
    assert got.pipelines == [("pid-visits", "prison-intelligence")]
    assert sorted(line.split("'")[1] for line in got.left) == ["odd", "orphan"]


def test_the_dry_run_records_every_write_and_makes_none() -> None:
    """Handed no connection, the dry run cannot write; what it says it would do names each table."""
    report = asyncio.run(migrate(_snap(), conn=None, write=False))
    assert report.moved == [Move("case-pid", "prison-intelligence")]
    said = " | ".join(report.writes)
    for table in (
        "runs of",
        "load records of",
        "loaded_row_keys",
        "withdrawn_row_keys",
        "held rows",
    ):
        assert table in said, said
    assert "drop studio_recipes.schedule_case" in said
