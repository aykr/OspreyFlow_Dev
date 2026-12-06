"""A whole-dataset load's report, read back (slice IS6b2; the owner's word of 29 November 2026, "with a report of what
ran, what failed and where it stopped", and his answer L5 (a); ADR-141 Amendment 2 point 2 and Amendment 4 item 8,
approved by the owner and not yet applied; `spec/09_INGEST_STUDIO.md` section 1.2, "The report"; Scenario DL's rows DL21
to DL34).

The routes, both behind the dataset's own gate and `edit_pipelines` (the dataset map's right):
- `GET /v1/datasets/{dataset_id}/loads?limit=&before=`: the dataset's loads the reader may see, newest first, 50 at most a
  page, with `next_before` when there are more;
- `GET /v1/datasets/{dataset_id}/loads/{load_id}`: one load's report.

**A load is shown only to a reader whose own listing holds every pipeline in its plan**; to any other it is as a load
that does not exist. Each step's counts are the ledger's view of its run for this reader (`_schedule_run_view`), withheld
where the run wrote at a marking the reader may not view.

**What stands in** (rule 15: each refuses what the real one refuses): the recipe store's `list_all` answers as the real
one does (the reader's own unit's, latest version, kept to the datasets they reach), so another unit's pipeline is absent;
the ledger's `get` answers `None` for an unknown run and raises for one that cannot be read; the load store is the real
in-memory one, the app and `get_principal` are real. The loads are written into the store as IS6b1's run leaves them.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from conduit_common.identity import new_id
from fastapi.testclient import TestClient
from services.api.app import app
from services.api.dataset_loads import (
    FILES_CHANGED_FOR_OTHERS,
    COUNTS_UNREADABLE,
    COUNTS_WITHHELD,
    HEARTBEAT_BOUND,
    DatasetLoad,
    InMemoryDatasetLoadStore,
    LoadStep,
)
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.recipe_runs import RecipeRun

from ontology.handling import load_uk_le_scheme
from ontology.packs import load_deployment_ontology
from schemas.domain import Handling, Principal
from schemas.ingest import StudioRecipeDraft, StudioRecipeStatus

DATASET = "ds-supplier-deliveries"
OTHER = "ds-depot-stock"
AT = datetime(2026, 11, 29, 9, 0, tzinfo=UTC)
P = StudioRecipeStatus.PUBLISHED

PEOPLE = {
    # North, Edit pipelines; cleared below the marking Depot visits wrote at.
    "bea": Principal(id="bea", clearance="OFFICIAL", org_unit="north", roles=["data_engineer"]),
    # South, Edit pipelines, in the same dataset: sees none of North's pipelines.
    "cy": Principal(id="cy", clearance="SECRET", org_unit="south", roles=["data_engineer"]),
    # North, reaches the dataset, but holds no edit_pipelines.
    "ana": Principal(id="ana", clearance="SECRET", org_unit="north", roles=["analyst"]),
    # West, Edit pipelines, and no case of theirs reads the dataset: another unit's dataset, so not
    # reached (a data engineer of North reaches every North dataset, case or none: R90, R102).
    "sid": Principal(id="sid", clearance="SECRET", org_unit="west", roles=["data_engineer"]),
}
CASES = {"bea": {"case-b": [DATASET]}, "cy": {"case-c": [DATASET]}, "ana": {"case-n": [DATASET]},
         "sid": {"case-s": [OTHER]}}  # fmt: skip

OFFICIAL = Handling(classification="OFFICIAL", handling_code="P", owning_unit="north", originator="north")
SENSITIVE = Handling(classification="OFFICIAL-SENSITIVE", handling_code="P", owning_unit="north", originator="north")


def _recipe(rid: str, label: str, unit: str = "north", dataset: str = DATASET) -> StudioRecipeDraft:
    return StudioRecipeDraft(  # type: ignore[call-arg]
        recipe_id=rid, version=1, status=P, label=label, owning_unit=unit, created_by="maker", created_at=AT,
        ready_for_profile=True, dataset_id=dataset,
    )  # fmt: skip


RECIPES = [
    _recipe("p-suppliers", "Suppliers"), _recipe("p-orders", "Orders"), _recipe("p-deliveries", "Deliveries"),
    _recipe("p-depot", "Depot visits"), _recipe("p-returns", "Returns", unit="south"),
    _recipe("p-stock", "Stock", dataset=OTHER),
]  # fmt: skip


class _Recipes:
    def __init__(self) -> None:
        self.rows = list(RECIPES)
        self.calls = 0

    async def list_all(self, principal: Principal) -> list[StudioRecipeDraft]:
        self.calls += 1
        return [
            r for r in self.rows
            if r.owning_unit == principal.org_unit
            and (principal.datasets is None or r.dataset_id in principal.datasets)
        ]  # fmt: skip


class _Ledger:
    """`RecipeRunStore.get`: `None` for an unknown run; a row that cannot be read raises."""

    def __init__(self) -> None:
        self.rows: dict[str, RecipeRun] = {}
        self.broken: set[str] = set()

    async def get(self, run_id: str) -> RecipeRun | None:
        if run_id in self.broken:
            raise OSError("the ledger could not be read")
        return self.rows.get(run_id)

    def add(self, recipe_id: str, outcome: str, *, markings: list[Handling] | None = None,
            failure: str | None = None) -> str:  # fmt: skip
        run_id = new_id()
        self.rows[run_id] = RecipeRun(
            run_id=run_id, recipe_id=recipe_id, recipe_version=1, investigation_id="case-a", trigger="dataset_load",
            slot=None, run_as="ash", source=OFFICIAL, started_at=AT, finished_at=AT + timedelta(minutes=1),
            outcome=outcome, rows_read=12, nodes_created=7, nodes_referenced=2, edges_created=5, rows_rejected=1,
            rows_held=0, load_id=new_id(), failure=failure, markings=markings or [OFFICIAL],
        )  # fmt: skip
        return run_id


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]


class _Cases:
    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return [(SimpleNamespace(id=c, name=c), "editor") for c in CASES[principal.id]]


def _dataset(dataset_id: str) -> Dataset:
    return Dataset(id=dataset_id, name=dataset_id, owning_unit="north", created_at=AT, created_by="seed")


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    datasets.add(_dataset(DATASET))
    datasets.add(_dataset(OTHER))
    for reads in CASES.values():
        for case, ids in reads.items():
            datasets.cases[case] = list(ids)
    recipes, ledger, loads = _Recipes(), _Ledger(), InMemoryDatasetLoadStore()
    state = {
        "principal_resolver": _Resolver(), "investigations": _Cases(), "datasets": datasets,
        "studio_recipes": recipes, "recipe_runs": ledger, "dataset_loads": loads,
        "handling_scheme": load_uk_le_scheme(), "ontology": load_deployment_ontology(),
    }  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    yield SimpleNamespace(client=TestClient(app), recipes=recipes, ledger=ledger, loads=loads)


def _step(pid: str, label: str, outcome: str = "ran", **more: Any) -> LoadStep:
    return LoadStep(pipeline_id=pid, label=label, version=1, runs_after=more.pop("runs_after", []),
                    outcome=outcome, **more)  # type: ignore[arg-type]  # fmt: skip


async def _put(world: SimpleNamespace, steps: list[LoadStep], **more: Any) -> DatasetLoad:
    now = datetime.now(UTC)
    load = DatasetLoad(**{
        "load_id": new_id(), "dataset_id": DATASET, "investigation_id": "case-a", "owning_unit": "north",
        "started_by": "ash", "started_at": AT, "heartbeat_at": now, "order_version": 3, "order_stored": True,
        "status": "finished", "finished_at": AT + timedelta(minutes=5), "steps": steps, **more,
    })  # fmt: skip
    await world.loads.start(load, fresh_after=datetime.max.replace(tzinfo=UTC))
    return load


async def _ashs_load(world: SimpleNamespace, **more: Any) -> DatasetLoad:
    """Ash's finished load: Depot visits (which wrote at OFFICIAL-SENSITIVE) and Suppliers ran, Orders failed,
    Deliveries was not run because of it."""
    led = world.ledger
    return await _put(world, [
        _step("p-depot", "Depot visits", run_id=led.add("p-depot", "succeeded", markings=[OFFICIAL, SENSITIVE])),
        _step("p-suppliers", "Suppliers", run_id=led.add("p-suppliers", "succeeded")),
        _step("p-orders", "Orders", "failed", reason="failed", runs_after=["p-suppliers"],
              run_id=led.add("p-orders", "failed", failure="the supplier file has no header row")),
        _step("p-deliveries", "Deliveries", "not_run", reason="waits_for", waited_for="p-orders",
              runs_after=["p-orders"], words="not run: runs after Orders, which failed"),
    ], **more)  # fmt: skip


def _get(world: SimpleNamespace, path: str, person: str = "bea", **params: Any) -> Any:
    return world.client.get(f"/v1/datasets/{DATASET}/loads{path}", headers={"Authorization": f"Bearer {person}"},
                            params=params)  # fmt: skip


async def test_dl21_a_finished_load_reads_what_ran_what_failed_and_where_it_stopped(world: SimpleNamespace) -> None:
    """DL21. Red with the steps sorted by name rather than in the order they ran."""
    load = await _ashs_load(world)
    answer = _get(world, f"/{load.load_id}")
    assert answer.status_code == 200, answer.text
    report = answer.json()
    assert [(s["label"], s["outcome_words"]) for s in report["steps"]] == [
        ("Depot visits", "ran"),
        ("Suppliers", "ran"),
        ("Orders", "failed: the supplier file has no header row"),
        ("Deliveries", "not run: runs after Orders, which failed"),
    ]
    assert report["where_it_stopped"] == ["Orders failed, so these were not run: Deliveries."]
    assert (report["status"], report["status_words"]) == ("finished", "Finished")
    assert (report["started_by"], report["order_version"]) == ("ash", 3)


async def test_dl22_a_runs_counts_are_withheld_where_the_reader_may_not_view_what_it_wrote(
    world: SimpleNamespace,
) -> None:
    """DL22, X3's test_a_dataset_loads_report_withholds_counts_the_reader_may_not_see. Red with a withheld count drawn as
    0, or with the counts shown."""
    load = await _ashs_load(world)
    steps = {s["label"]: s for s in _get(world, f"/{load.load_id}").json()["steps"]}
    depot = steps["Depot visits"]
    assert depot["counts"]["withheld"] is True and depot["counts"]["rows_read"] is None
    assert depot["counts_words"] == COUNTS_WITHHELD
    # The hidden count as a number of its own, not any "12" inside a random run id (CI #506: `…ET125Q…`).
    assert not re.search(r"\b12\b", repr(depot)), repr(depot)
    assert steps["Suppliers"]["counts"]["rows_read"] == 12 and steps["Suppliers"]["counts_words"] is None
    assert steps["Deliveries"]["counts"] is None


async def test_dl22_a_failures_words_are_withheld_with_its_counts(world: SimpleNamespace) -> None:
    """DL22: the run's own failure words are the ledger's, withheld where its counts are."""
    led = world.ledger
    load = await _put(world, [
        _step("p-orders", "Orders", "failed", reason="failed",
              run_id=led.add("p-orders", "failed", markings=[SENSITIVE], failure="row 3 of the secret file")),
    ])  # fmt: skip
    (step,) = _get(world, f"/{load.load_id}").json()["steps"]
    assert step["outcome_words"] == "failed" and "secret" not in repr(step)


async def test_dl23_the_summary_counts_only_the_loads_own_steps(world: SimpleNamespace) -> None:
    """DL23. Red with a total that counts anything but the load's own steps."""
    load = await _ashs_load(world)
    report = _get(world, f"/{load.load_id}").json()
    assert (report["ran"], report["failed"], report["not_run"]) == (2, 1, 1)
    assert report["summary_words"] == "2 ran, 1 failed, 1 not run"
    (listed,) = _get(world, "").json()["loads"]
    assert (listed["ran"], listed["failed"], listed["not_run"]) == (2, 1, 1)


async def test_dl24_another_units_reader_is_not_shown_the_load_in_the_list(world: SimpleNamespace) -> None:
    """DL24. Cy (South) lists the loads: Ash's are absent and move nothing. 51 of Ash's loads and one of South's: Cy's
    page is the one, with no cursor. Red with the list filtered after it is cut (Cy's first page would be empty, with a
    cursor)."""
    for _ in range(51):
        await _ashs_load(world)
    south = await _put(world, [_step("p-returns", "Returns")], owning_unit="south", started_by="cy",
                       started_at=AT - timedelta(days=1))  # fmt: skip
    # WP-DS (ADR-140 Amendment 25 decision 1): Cy reaches North's dataset through no case, so the list is refused as for
    # a dataset that does not exist, naming none of Ash's loads nor South's own.
    listed = _get(world, "", "cy")
    assert listed.status_code == 404 and listed.json() == {"detail": "not_found"}
    assert "ash" not in listed.text and south.load_id not in listed.text


async def test_dl25_another_units_reader_reading_the_load_by_id_is_answered_as_for_none(world: SimpleNamespace) -> None:
    """DL25. Red with a 403, or with a body that differs from the one for an identifier that does not exist."""
    load = await _ashs_load(world)
    hidden = _get(world, f"/{load.load_id}", "cy")
    none = _get(world, "/no-such-load", "cy")
    assert hidden.status_code == none.status_code == 404
    assert hidden.content == none.content


async def test_dl26_a_load_holding_a_pipeline_the_reader_no_longer_sees_is_not_shown(world: SimpleNamespace) -> None:
    """DL26. Orders moves out of North's listing (another dataset). Red with the load shown with Orders' step unnamed."""
    load = await _ashs_load(world)
    world.recipes.rows = [r for r in world.recipes.rows if r.recipe_id != "p-orders"]
    world.recipes.rows.append(_recipe("p-orders", "Orders", dataset=OTHER))
    assert _get(world, "").json()["loads"] == []
    assert _get(world, f"/{load.load_id}").status_code == 404


async def test_dl26_a_load_with_no_step_is_shown_only_to_its_starters_unit(world: SimpleNamespace) -> None:
    """DL26, the empty plan: a load with no step holds no pipeline a reader cannot see, and is still North's. Red with
    "every pipeline in it" read alone (South's Cy would read who started it and when)."""
    load = await _put(world, [])
    assert _get(world, f"/{load.load_id}", "cy").status_code == 404
    assert _get(world, "", "cy").status_code == 404, "WP-DS: South reaches North's dataset through no case"
    assert _get(world, f"/{load.load_id}", "bea").status_code == 200


async def test_dl27_a_load_of_another_dataset_is_answered_as_for_none(world: SimpleNamespace) -> None:
    """DL27. Red with the load's dataset not checked against the path's."""
    elsewhere = await _put(world, [_step("p-suppliers", "Suppliers")], dataset_id=OTHER)
    answer = _get(world, f"/{elsewhere.load_id}")
    assert answer.status_code == 404 and answer.content == _get(world, "/no-such-load").content


@pytest.mark.parametrize(("person", "dataset", "status"), [
    ("ana", DATASET, 403), ("sid", DATASET, 404), ("bea", "ds-no-such", 404),
], ids=["no-edit-pipelines", "another-units-dataset", "no-such-dataset"])  # fmt: skip
async def test_dl28_each_read_without_its_right_or_its_dataset_is_refused(
    world: SimpleNamespace, person: str, dataset: str, status: int
) -> None:
    """DL28. Red with the read made before the gate, or with the gate dropped."""
    load = await _ashs_load(world)
    for path in ("", f"/{load.load_id}"):
        answer = world.client.get(f"/v1/datasets/{dataset}/loads{path}", headers={"Authorization": f"Bearer {person}"})
        assert answer.status_code == status, answer.text
        assert "ash" not in answer.text and "Suppliers" not in answer.text
    assert world.recipes.calls == 0


async def test_dl28_an_unknown_dataset_and_one_not_theirs_are_one_answer(world: SimpleNamespace) -> None:
    """DL28: byte for byte, as the run-order read answers."""
    theirs = world.client.get(f"/v1/datasets/{DATASET}/loads", headers={"Authorization": "Bearer sid"})
    nowhere = world.client.get("/v1/datasets/ds-no-such/loads", headers={"Authorization": "Bearer sid"})
    assert theirs.status_code == nowhere.status_code == 404 and theirs.content == nowhere.content


async def test_dl29_a_running_load_reads_running_with_the_step_under_way(world: SimpleNamespace) -> None:
    """DL29."""
    load = await _put(world, [
        _step("p-suppliers", "Suppliers", run_id=world.ledger.add("p-suppliers", "succeeded")),
        _step("p-orders", "Orders", "running"), _step("p-deliveries", "Deliveries", "waiting"),
    ], status="running", finished_at=None)  # fmt: skip
    report = _get(world, f"/{load.load_id}").json()
    assert (report["status"], report["status_words"]) == ("running", "Running")
    assert [s["outcome_words"] for s in report["steps"]] == ["ran", "running", "waiting to run"]


async def test_dl30_a_load_past_its_heartbeat_bound_did_not_finish(world: SimpleNamespace) -> None:
    """DL30. Red with the status read without the heartbeat (it would read "running")."""
    load = await _put(world, [
        _step("p-suppliers", "Suppliers"), _step("p-orders", "Orders", "running"),
        _step("p-deliveries", "Deliveries", "waiting"),
    ], status="running", finished_at=None,
       heartbeat_at=datetime.now(UTC) - HEARTBEAT_BOUND - timedelta(seconds=1))  # fmt: skip
    report = _get(world, f"/{load.load_id}").json()
    assert (report["status"], report["status_words"]) == ("did_not_finish", "Did not finish")
    assert [s["outcome_words"] for s in report["steps"]] == [
        "ran", "stopped part way", "not run: the load did not finish",
    ]
    (listed,) = _get(world, "").json()["loads"]
    assert listed["status"] == "did_not_finish"


async def test_dl31_sixty_loads_are_two_pages_and_nothing_is_cut(world: SimpleNamespace) -> None:
    """DL31. Red with a bare slice of 50 and no cursor."""
    made = [await _put(world, [_step("p-suppliers", "Suppliers")], started_at=AT + timedelta(minutes=i))
            for i in range(60)]  # fmt: skip
    first = _get(world, "").json()
    assert len(first["loads"]) == 50 and first["next_before"]
    second = _get(world, "", before=first["next_before"]).json()
    assert len(second["loads"]) == 10 and second["next_before"] is None
    ids = [e["load_id"] for e in first["loads"] + second["loads"]]
    assert ids == [m.load_id for m in reversed(made)]
    small = _get(world, "", limit=7).json()
    assert len(small["loads"]) == 7 and small["next_before"]


@pytest.mark.parametrize("params", [{"limit": 51}, {"limit": 0}, {"before": "not-a-cursor"}])
async def test_dl31_a_limit_above_fifty_or_a_cursor_not_the_routes_is_refused(
    world: SimpleNamespace, params: dict[str, Any]
) -> None:
    """DL31: a limit past the bound is refused, never cut to it (rule 2)."""
    assert _get(world, "", **params).status_code == 422


async def test_dl32_a_step_whose_run_cannot_be_read_says_so(world: SimpleNamespace) -> None:
    """DL32. Red with the step dropped, or its counts drawn as 0."""
    run_id = world.ledger.add("p-suppliers", "succeeded")
    world.ledger.broken.add(run_id)
    gone = _step("p-orders", "Orders", run_id="run-the-ledger-never-had")
    load = await _put(world, [_step("p-suppliers", "Suppliers", run_id=run_id), gone])
    steps = _get(world, f"/{load.load_id}").json()["steps"]
    assert [(s["label"], s["counts"], s["counts_words"]) for s in steps] == [
        ("Suppliers", None, COUNTS_UNREADABLE), ("Orders", None, COUNTS_UNREADABLE),
    ]


async def test_dl33_a_load_with_no_order_stored_says_so(world: SimpleNamespace) -> None:
    """DL33."""
    load = await _put(world, [_step("p-suppliers", "Suppliers")], order_stored=False, order_version=0)
    report = _get(world, f"/{load.load_id}").json()
    assert report["order_words"] == "No run order was stored, so the pipelines ran one at a time by name."
    stored = await _ashs_load(world)
    assert _get(world, f"/{stored.load_id}").json()["order_words"] == "The pipelines ran in version 3 of the run order."


async def test_dl34_the_reports_words_are_the_studios(world: SimpleNamespace) -> None:
    """DL34. Every refusal and outcome the report can say, with no "recipe" or "job"."""
    led = world.ledger
    load = await _put(world, [
        _step("p-depot", "Depot visits", "not_run", reason="not_deployed", words="not run: not deployed"),
        _step("p-suppliers", "Suppliers", "not_run", reason="refused", words="the unit's quota of 2 runs a day is used"),
        _step("p-orders", "Orders", "not_run", reason="files_changed",
              words="p.csv has changed since Test checked it. Nothing was loaded. Run Test again, then run."),
        _step("p-deliveries", "Deliveries", "failed", reason="failed",
              run_id=led.add("p-deliveries", "failed", markings=[SENSITIVE], failure="x")),
    ])  # fmt: skip
    text = _get(world, f"/{load.load_id}").text.casefold()
    assert "recipe" not in text and "job" not in text
    report = _get(world, f"/{load.load_id}").json()
    assert [s["outcome_words"] for s in report["steps"]] == [
        "not run: not deployed",
        "not run: the unit's quota of 2 runs a day is used",
        FILES_CHANGED_FOR_OTHERS,  # the files are named to the starter alone (catch-up, 29 November 2026)
        "failed",
    ]
    assert report["where_it_stopped"] == [
        "Depot visits was not run. It stopped no other pipeline.",
        "Suppliers was not run. It stopped no other pipeline.",
        "Orders was not run. It stopped no other pipeline.",
        "Deliveries failed. It stopped no other pipeline.",
    ]


async def test_dl21_a_refusal_names_every_pipeline_it_stopped_directly_or_through_another(
    world: SimpleNamespace,
) -> None:
    """DL21, the chain: Suppliers not deployed stops Orders, and through it Deliveries. Red with only the direct wait named."""
    load = await _put(world, [
        _step("p-suppliers", "Suppliers", "not_run", reason="not_deployed", words="not run: not deployed"),
        _step("p-orders", "Orders", "not_run", reason="waits_for", waited_for="p-suppliers",
              words="not run: runs after Suppliers, which is not deployed"),
        _step("p-deliveries", "Deliveries", "not_run", reason="waits_for", waited_for="p-orders",
              words="not run: runs after Orders, which was not run"),
    ])  # fmt: skip
    report = _get(world, f"/{load.load_id}").json()
    assert report["where_it_stopped"] == ["Suppliers was not run, so these were not run either: Orders, Deliveries."]


async def test_a_files_changed_steps_file_names_are_said_to_its_starter_alone(world: SimpleNamespace) -> None:
    """Catch-up review, 29 November 2026 (rule 3). A step refused because its files changed since Test keeps Run now's words,
    which name the files. The ledger gives a run's file only to a reader who may view its source; the load's report is read
    by every reader who sees its pipelines. So the names are the starter's alone (whose clearance the plan checked against
    the source before the step could reach the file check), and any other reader is told only that the files changed.
    Red with the stored words passed to every reader."""
    load = await _put(world, [
        _step("p-orders", "Orders", "not_run", reason="files_changed",
              words="supplier_returns_restricted.csv has changed since Test checked it. Nothing was loaded."),
    ])  # fmt: skip
    (step,) = _get(world, f"/{load.load_id}").json()["steps"]
    assert "supplier_returns_restricted" not in repr(step)
    assert step["outcome_words"] == FILES_CHANGED_FOR_OTHERS
