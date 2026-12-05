"""The whole-dataset load, started by a person on the dataset (slice IS6b1; the owner's word of 29 November 2026 and his answers
L1 to L8 of that day, each (a); ADR-141 Amendment 2 points 1 and 2 and Amendment 4, approved by the owner and not yet
applied; `spec/09_INGEST_STUDIO.md` section 1.2, "The whole-dataset load"; Scenario DL's rows DL1 to DL20).

The route: `POST /v1/datasets/{dataset_id}/loads` with `{expected_order_version}` (ADR-140 Amendment 25, approved by
the owner on 5 December 2026: moved from under a case, which it no longer names or asks a level of). It answers 202 `{load_id, status: "running"}` and runs the dataset's pipelines the starter can see, one at a time, in the
stored order, as the starter, in the background (`app.state.dataset_load_tasks`, awaited here).

**What is real and what stands in** (rule 15: each fake refuses what the real one refuses):
- the app, `get_principal`, `scope_to_dataset` (a dataset of the person's unit, or their case's first), the dataset's
  gate, the composite refusal, the route and the whole of `services/api/dataset_loads.py`;
- `run_recipe_as`, `begin_run` (so the quota is judged by the real `run_quotas.judge`, against `InMemoryQuotaStore`) and
  `continue_run` (so a failure is the ledger's `fail`); only `_execute_recipe_run`, the load itself, is a script (`_Script`);
- Run now's file check, `run_source.refuse_files_changed_since_test`, real, with `run_source.identify` (the file's hash)
  standing in for a file on disk;
- the recipe store (`_Recipes`) answers `list_all` as the real one does (the principal's own unit's, at whatever status,
  latest version only, kept to the datasets the principal reaches) and `deployed` as the real one does (the latest
  *published* version by id, `None` for none); it records every call, so a read naming a hidden pipeline is seen;
- the ledger (`_Ledger`) keeps rows as the real one does for `start`, `record_not_run`, `fail`, `finish` and counts
  `runs_since` by dataset and unit as the quota asks.

Each test's docstring names its row, and the planted fault that turns it red. THE FOLDERS THIS TEST WALKS (the
conductor's scan-map row): none. It imports the app and the stores and reads no folder.
"""

from __future__ import annotations

import asyncio
import dataclasses
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
import services.api.app as app_module
import services.api.dataset_loads as loads_module
import services.api.recipe_run as recipe_run_module
import services.api.run_source as run_source_module
from conduit_common.identity import new_id
from services.api.app import app
from services.api.audit_section import kind_of, words_shown
from services.api.dataset_loads import (
    HIDDEN_ORDER_REFUSAL,
    InMemoryDatasetLoadStore,
    order_of_running,
)
from services.api.dataset_run_order import InMemoryRunOrderStore
from services.api.dataset_scope import set_case_datasets
from services.api.datasets import ANALYST_LAYER, COMPOSITE, Dataset, InMemoryDatasetStore
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
)
from services.api.recipe_run import RecipeRunDeps
from services.api.run_quotas import InMemoryQuotaStore
from services.api.run_source import VerifiedSource
from starlette.datastructures import State

from ontology.handling import load_uk_le_scheme
from ontology.packs import load_deployment_ontology
from schemas.domain import Principal
from schemas.ingest import LoadReport, StudioRecipeDraft, StudioRecipeStatus
from schemas.operations import RunQuota
from schemas.rights import Right

DATASET = "ds-supplier-deliveries"
OTHER_DATASET = "ds-depot-stock"
MIXED = "ds-mixed"
CASE = "case-depot-review"
MIXED_CASE = "case-mixed"
OTHER_CASE = "case-stock"
LAYER = "ds-layer-depot-review"
AT = datetime(2026, 11, 29, 9, 0, tzinfo=UTC)
P, D = StudioRecipeStatus.PUBLISHED, StudioRecipeStatus.DRAFT

OFFICIAL = {"classification": "OFFICIAL", "handling_code": "P", "owning_unit": "north", "originator": "north"}
SECRET = {"classification": "SECRET", "handling_code": "P", "owning_unit": "north", "originator": "north"}


def _person(pid: str, unit: str, roles: list[str], clearance: str = "OFFICIAL-SENSITIVE") -> Principal:
    return Principal(id=pid, clearance=clearance, org_unit=unit, roles=roles)


PEOPLE = {
    "ash": _person("ash", "north", ["loader"]),
    "dee": _person("dee", "north", ["loader"]),
    # South's Loader, reaching North's dataset only as the first dataset of a case of theirs.
    "sol": _person("sol", "south", ["loader"]),
    # Of North, but holds no run_pipelines (the Loader role is that right).
    "ana": _person("ana", "north", ["analyst"]),
    # A Loader of North at viewer level of the case: the dataset's gate asks no case level.
    "vic": _person("vic", "north", ["loader"]),
    # A Loader of North holding no case at all.
    "nan": _person("nan", "north", ["loader"]),
    # A Loader of South holding no case: North's dataset is another unit's.
    "sue": _person("sue", "south", ["loader"]),
}
#: (person, case) -> level. The dataset's gate asks none: a case reaches a dataset only as its first (`scope_to_dataset`).
LEVELS = {
    ("ash", CASE): AccessLevel.EDITOR, ("dee", CASE): AccessLevel.EDITOR, ("sol", CASE): AccessLevel.EDITOR,
    ("ana", CASE): AccessLevel.EDITOR, ("vic", CASE): AccessLevel.VIEWER,
    ("ash", MIXED_CASE): AccessLevel.EDITOR, ("ash", OTHER_CASE): AccessLevel.EDITOR,
}  # fmt: skip


def _recipe(
    rid: str, label: str, status: StudioRecipeStatus = P, *, unit: str = "north", version: int = 1,
    handling: dict[str, str] | None = None, dataset: str = DATASET,
) -> StudioRecipeDraft:  # fmt: skip
    return StudioRecipeDraft(  # type: ignore[call-arg]
        recipe_id=rid, version=version, status=status, label=label, owning_unit=unit, created_by="maker",
        created_at=AT, ready_for_profile=True, dataset_id=dataset, source_location=f"{rid}.csv",
        handling=dict(handling or {**OFFICIAL, "owning_unit": unit, "originator": unit}),
    )  # fmt: skip


def _north() -> list[StudioRecipeDraft]:
    return [
        _recipe("p-suppliers", "Suppliers"),
        _recipe("p-orders", "Orders"),
        _recipe("p-deliveries", "Deliveries"),
        _recipe("p-depot", "Depot visits"),
        _recipe("p-returns", "Returns", unit="south"),
    ]


#: The stored order: Orders after Suppliers, Deliveries after Orders. Depot visits after nothing.
LINKS = {"p-orders": ["p-suppliers"], "p-deliveries": ["p-orders"]}


class _Recipes:
    """`StudioRecipeStore` as the real one answers it, every call recorded."""

    def __init__(self, rows: list[StudioRecipeDraft]) -> None:
        self.rows = rows
        self.calls: list[tuple[str, tuple[Any, ...]]] = []
        self.verified: dict[str, list[VerifiedSource]] = {}

    async def list_all(self, principal: Principal) -> list[StudioRecipeDraft]:
        self.calls.append(("list_all", (principal.id,)))
        mine = [
            r for r in self.rows
            if r.owning_unit == principal.org_unit
            and (principal.datasets is None or r.dataset_id in principal.datasets)
        ]  # fmt: skip
        latest: dict[str, StudioRecipeDraft] = {}
        for r in sorted(mine, key=lambda x: x.version):
            latest[r.recipe_id] = r
        return list(latest.values())

    async def deployed(self, recipe_id: str) -> StudioRecipeDraft | None:
        self.calls.append(("deployed", (recipe_id,)))
        published = [r for r in self.rows if r.recipe_id == recipe_id and r.status is P]
        return max(published, key=lambda r: r.version) if published else None

    async def verified_sources(self, recipe_id: str, version: int) -> list[VerifiedSource] | None:
        self.calls.append(("verified_sources", (recipe_id, version)))
        return self.verified.get(recipe_id)

    def named(self, recipe_id: str) -> list[tuple[str, tuple[Any, ...]]]:
        return [c for c in self.calls if recipe_id in c[1]]


class _Ledger:
    """The run ledger's writes and the quota's count, as `RecipeRunStore` keeps them."""

    def __init__(self) -> None:
        self.rows: dict[str, dict[str, Any]] = {}
        #: Pipelines whose ledger row cannot be written: an exception no run path expects (DL20).
        self.start_raises: set[str] = set()

    async def start(self, **kw: Any) -> str:
        if kw["recipe_id"] in self.start_raises:
            raise RuntimeError("the ledger's connection was lost")
        run_id = new_id()
        self.rows[run_id] = {**kw, "outcome": "running"}
        return run_id

    async def record_not_run(self, **kw: Any) -> str:
        run_id = new_id()
        self.rows[run_id] = dict(kw)
        return run_id

    async def fail(self, run_id: str, *, failure: str, now: datetime, markings: Any = None) -> None:
        self.rows[run_id].update(outcome="failed", failure=failure)

    async def finish(self, run_id: str, *, report: Any, now: datetime) -> None:
        self.rows[run_id].update(outcome="succeeded")

    async def runs_since(
        self, *, since: datetime, dataset_id: str | None = None, owning_unit: str | None = None
    ) -> int:
        def counts(row: dict[str, Any]) -> bool:
            counted = row.get("counted")
            if row.get("outcome") == "refused" or counted is None:
                return False
            return (dataset_id is None or counted.dataset_id == dataset_id) and (
                owning_unit is None or counted.owning_unit == owning_unit
            )

        return sum(1 for r in self.rows.values() if counts(r))


class _Script:
    """`_execute_recipe_run`, the load itself: each pipeline succeeds unless told otherwise. Every call is recorded with
    the principal it was given, so a run as anyone but the starter is seen."""

    def __init__(self) -> None:
        self.fails: dict[str, BaseException] = {}
        self.calls: list[dict[str, Any]] = []
        self.hold: dict[str, asyncio.Event] = {}

    async def __call__(self, deps: Any, *, principal: Principal, recipe: StudioRecipeDraft, **kw: Any) -> LoadReport:
        self.calls.append({"principal": principal, "recipe": recipe, **kw})
        if recipe.recipe_id in self.hold:
            await self.hold[recipe.recipe_id].wait()
        if recipe.recipe_id in self.fails:
            raise self.fails[recipe.recipe_id]
        return LoadReport(load_id=new_id(), recipe_id=recipe.recipe_id, recipe_version=recipe.version, rows_read=3)

    @property
    def ran(self) -> list[str]:
        return [c["recipe"].recipe_id for c in self.calls]


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **kw: Any) -> None:
        self.entries.append(kw)

    def of(self, action: str) -> list[dict[str, Any]]:
        return [e for e in self.entries if e["action"] == action]


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]


class _Cases:
    """`InvestigationStore.get_authorized`: no level is 404 (as for no such case), a level too low is 403."""

    async def get_authorized(self, case: str, principal: Principal, *, need: AccessLevel) -> Investigation:
        held = LEVELS.get((principal.id, case))
        if held is None:
            raise InvestigationNotFoundError(case)
        if held.rank < need.rank:
            raise InsufficientAccessError(case)
        return Investigation(id=case, name=case, created_at=AT, created_by="x", owning_unit=principal.org_unit)

    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return [(SimpleNamespace(id=c), lvl.value) for (p, c), lvl in LEVELS.items() if p == principal.id]


class _Nothing:
    """A run dependency the scripted load never reaches."""

    def __getattr__(self, name: str) -> Any:
        async def nothing(*_: Any, **__: Any) -> None:
            return None

        return nothing


class _Held(State):
    """The app's state for Run now's route: what is given, and `_Nothing` for a store the route only passes along."""

    def __getattr__(self, name: str) -> Any:
        try:
            return super().__getattr__(name)
        except AttributeError:
            return _Nothing()


def _dataset(dataset_id: str, unit: str = "north", **more: Any) -> Dataset:
    return Dataset(
        id=dataset_id, name=dataset_id, owning_unit=unit, created_at=AT, created_by="seed", **more,
    )  # fmt: skip


@pytest.fixture
async def world(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    datasets.add(_dataset(DATASET))
    datasets.add(_dataset(OTHER_DATASET))
    datasets.add(_dataset(MIXED, kind=COMPOSITE, members=[DATASET, OTHER_DATASET]))
    datasets.add(_dataset(LAYER, kind=ANALYST_LAYER, layer_of=CASE))
    datasets.cases.update({CASE: [DATASET, LAYER], MIXED_CASE: [MIXED], OTHER_CASE: [OTHER_DATASET]})
    recipes, ledger, script, audit = _Recipes(_north()), _Ledger(), _Script(), _Audit()
    orders, loads, quotas = InMemoryRunOrderStore(), InMemoryDatasetLoadStore(), InMemoryQuotaStore()
    scheme = load_uk_le_scheme()
    deps = RecipeRunDeps(**{  # type: ignore[arg-type]
        **{f: _Nothing() for f in RecipeRunDeps.__dataclass_fields__},
        "recipe_runs": ledger, "run_quotas": quotas, "handling_scheme": scheme, "recipe_repo_root": None,
    })  # fmt: skip
    state = {
        "principal_resolver": _Resolver(), "investigations": _Cases(), "datasets": datasets,
        "studio_recipes": recipes, "audit": audit, "run_orders": orders, "dataset_loads": loads,
        "handling_scheme": scheme, "ontology": load_deployment_ontology(), "dataset_load_tasks": set(),
        "recipes_repo_root": None, "target_models": None,
    }  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    monkeypatch.setattr(app_module.RecipeRunDeps, "from_state", classmethod(lambda cls, s: deps))
    monkeypatch.setattr(recipe_run_module, "_execute_recipe_run", script)
    hashes: dict[str, str] = {}
    monkeypatch.setattr(
        run_source_module, "identify", lambda loc, ds: VerifiedSource(location=loc, sha256=hashes.get(loc, "same"))
    )
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://conduit") as client:
        yield SimpleNamespace(
            client=client, recipes=recipes, ledger=ledger, script=script, audit=audit, orders=orders,
            loads=loads, quotas=quotas, hashes=hashes, datasets=datasets,
        )  # fmt: skip
    set_case_datasets(None)


async def _store_order(world: SimpleNamespace, links: dict[str, list[str]], by: str = "ash") -> int:
    """Writes the stored order whole, as a release import or another unit's save leaves it."""
    current = await world.orders.current(DATASET)
    saved = await world.orders.save(
        DATASET, links, PEOPLE[by], expected_version=0 if current is None else current.version
    )
    return saved.version


async def _start(
    world: SimpleNamespace, person: str = "ash", *, version: int | None = None, dataset: str = DATASET,
    wait: bool = True,
) -> httpx.Response:  # fmt: skip
    if version is None:
        current = await world.orders.current(DATASET)
        version = 0 if current is None else current.version
    answer = await world.client.post(
        f"/v1/datasets/{dataset}/loads",
        headers={"Authorization": f"Bearer {person}"},
        json={"expected_order_version": version},
    )
    if wait:
        await _settle()
    return answer


async def _settle() -> None:
    tasks = list(app.state.dataset_load_tasks)
    if tasks:
        await asyncio.gather(*tasks)


async def _load(world: SimpleNamespace, answer: httpx.Response) -> Any:
    assert answer.status_code == 202, answer.text
    body = answer.json()
    assert set(body) == {"load_id", "status"} and body["status"] == "running"
    load = await world.loads.get(body["load_id"])
    assert load is not None
    return load


def _steps(load: Any) -> list[tuple[str, str, str | None]]:
    return [(s.label, s.outcome, s.words) for s in load.steps]


# ------------------------------------------------------------------------------------------------- the order


async def test_dl1_every_pipeline_runs_in_the_stored_order_as_the_starter(world: SimpleNamespace) -> None:
    """DL1. Depot visits and Suppliers are ready first, and Depot visits is first by name; then Suppliers, Orders and
    Deliveries, each once the one it runs after has run. Red with the steps in name order, ignoring the links
    (Deliveries would run first), or with the links followed and the name ignored."""
    version = await _store_order(world, LINKS)
    load = await _load(world, await _start(world, version=version))
    assert world.script.ran == ["p-depot", "p-suppliers", "p-orders", "p-deliveries"]
    assert [s.outcome for s in load.steps] == ["ran"] * 4
    assert load.status == "finished" and load.finished_at is not None
    assert load.order_version == version and load.order_stored and load.started_by == "ash"
    rows = list(world.ledger.rows.values())
    assert {r["trigger"] for r in rows} == {"dataset_load"}
    # A run records no case (ADR-140 Amendment 25).
    assert {r["run_as"] for r in rows} == {"ash"} and {r["investigation_id"] for r in rows} == {"ds-supplier-deliveries"}
    assert [s.run_id for s in load.steps] == list(world.ledger.rows)


def test_dl1_the_first_ready_by_name_case_ignored_then_by_identifier() -> None:
    """DL1's tie rule, alone: among the ready, by name with case ignored, then by identifier. Red with a plain sort
    (capitals first) or with the identifier first."""
    labels = {"b2": "beta", "a1": "Alpha", "z0": "alpha", "c3": "Gamma"}
    assert order_of_running(labels, {}) == ["a1", "z0", "b2", "c3"]
    assert order_of_running(labels, {"a1": ["c3"]}) == ["z0", "b2", "c3", "a1"]


async def test_dl2_a_failure_stops_only_what_runs_after_it(world: SimpleNamespace) -> None:
    """DL2. Red with the load stopping at the first failure (Depot visits not run)."""
    await _store_order(world, LINKS)
    world.script.fails["p-orders"] = RuntimeError("the supplier file has no header row")
    load = await _load(world, await _start(world))
    assert _steps(load) == [
        ("Depot visits", "ran", None),
        ("Suppliers", "ran", None),
        ("Orders", "failed", None),
        ("Deliveries", "not_run", "not run: runs after Orders, which failed"),
    ]
    assert load.steps[3].waited_for == "p-orders" and load.steps[3].run_id is None
    assert load.steps[2].run_id is not None and world.ledger.rows[load.steps[2].run_id]["outcome"] == "failed"
    assert world.script.ran == ["p-depot", "p-suppliers", "p-orders"]


async def test_dl3_each_pipeline_not_run_names_its_own_wait(world: SimpleNamespace) -> None:
    """DL3. Red with Deliveries said to wait on Suppliers (the failure at the root, not its own link)."""
    await _store_order(world, LINKS)
    world.script.fails["p-suppliers"] = RuntimeError("no file")
    load = await _load(world, await _start(world))
    assert _steps(load) == [
        ("Depot visits", "ran", None),
        ("Suppliers", "failed", None),
        ("Orders", "not_run", "not run: runs after Suppliers, which failed"),
        ("Deliveries", "not_run", "not run: runs after Orders, which was not run"),
    ]
    assert [s.waited_for for s in load.steps[2:]] == ["p-suppliers", "p-orders"]


async def test_dl4_a_reopened_pipeline_runs_its_deployed_version(world: SimpleNamespace) -> None:
    """DL4. Red with the status taken from the listing (Deliveries' latest is a draft, so it would be "not deployed")."""
    world.recipes.rows.append(_recipe("p-deliveries", "Deliveries", D, version=2))
    await _store_order(world, LINKS)
    load = await _load(world, await _start(world))
    step = next(s for s in load.steps if s.pipeline_id == "p-deliveries")
    assert (step.outcome, step.version) == ("ran", 1)
    ran = next(c for c in world.script.calls if c["recipe"].recipe_id == "p-deliveries")
    assert ran["recipe"].version == 1 and ran["recipe"].status is P


async def test_dl5_a_pipeline_not_deployed_and_what_runs_after_it_are_not_run(world: SimpleNamespace) -> None:
    """DL5 (L6 (a)). Red with Deliveries run as if the link were not there."""
    world.recipes.rows = [r for r in world.recipes.rows if r.recipe_id != "p-orders"]
    world.recipes.rows.append(_recipe("p-orders", "Orders", D))
    await _store_order(world, LINKS)
    load = await _load(world, await _start(world))
    assert _steps(load) == [
        ("Depot visits", "ran", None),
        ("Suppliers", "ran", None),
        ("Orders", "not_run", "not run: not deployed"),
        ("Deliveries", "not_run", "not run: runs after Orders, which is not deployed"),
    ]
    assert load.steps[2].version is None and "p-orders" not in world.script.ran


async def test_dl6_a_quota_used_at_one_pipeline_stops_only_what_runs_after_it(world: SimpleNamespace) -> None:
    """DL6. The real `begin_run` judges the quota: two runs a day for the unit, taken by Depot visits and Suppliers, so
    Orders is refused at its start, as Ash, in the quota's words, and Deliveries is not run. Red with the quota refusal
    counted as ran (Deliveries would be attempted), or with the whole load refused."""
    await world.quotas.set(RunQuota(scope="unit", key="north", runs_per_day=2))
    await _store_order(world, LINKS)
    load = await _load(world, await _start(world))
    orders = load.steps[2]
    assert (orders.label, orders.outcome, orders.reason) == ("Orders", "not_run", "refused")
    assert orders.words is not None and "quota of 2 runs a day is used" in orders.words
    (refused,) = [r for r in world.ledger.rows.values() if r.get("outcome") == "refused"]
    assert (refused["recipe_id"], refused["run_as"], refused["trigger"]) == ("p-orders", "ash", "dataset_load")
    assert load.steps[3].words == "not run: runs after Orders, which was not run"
    assert [s.outcome for s in load.steps[:2]] == ["ran", "ran"]
    assert world.script.ran == ["p-depot", "p-suppliers"]


async def test_dl7_files_changed_since_test_are_refused_in_run_nows_words(world: SimpleNamespace) -> None:
    """DL7. Run now's own check, moved out of its route into `run_source.refuse_files_changed_since_test` and called by
    the load. Red with the check left in the route alone (Deliveries would run on a changed file)."""
    world.recipes.verified["p-deliveries"] = [VerifiedSource(location="p-deliveries.csv", sha256="same")]
    world.hashes["p-deliveries.csv"] = "changed"
    await _store_order(world, LINKS)
    load = await _load(world, await _start(world))
    step = load.steps[3]
    assert (step.label, step.outcome, step.reason) == ("Deliveries", "not_run", "files_changed")
    assert step.words == (
        "p-deliveries.csv has changed since Test checked it. Nothing was loaded. Run Test again, then run."
    )
    assert "p-deliveries" not in world.script.ran and step.run_id is None
    assert [s.outcome for s in load.steps[:3]] == ["ran"] * 3


async def test_dl7_run_nows_route_calls_the_same_check(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    """DL7, the other half: Run now still checks, through the one function. Red with the route keeping its own copy."""
    seen: list[str] = []

    async def check(store: Any, recipe: StudioRecipeDraft, **kw: Any) -> None:
        seen.append(recipe.recipe_id)
        raise run_source_module.SourceChangedSinceVerifyError("changed")

    monkeypatch.setattr(app_module, "refuse_files_changed_since_test", check)
    monkeypatch.setattr(app, "state", _Held(dict(app.state._state)))

    async def authorized(recipe_id: str, principal: Principal) -> StudioRecipeDraft:
        return _recipe("p-orders", "Orders")

    world.recipes.get_authorized = authorized  # type: ignore[attr-defined]
    answer = await world.client.post(
        f"/v1/datasets/{DATASET}/ingest/recipes/p-orders/run", headers={"Authorization": "Bearer ash"}, json={},
    )  # fmt: skip
    assert answer.status_code == 409 and answer.json()["error"] == "source_changed_since_verify"
    assert seen == ["p-orders"] and world.script.ran == []


async def test_dl8_a_source_above_the_starters_clearance_is_not_run_and_the_rest_are(world: SimpleNamespace) -> None:
    """DL8. Red with the whole load refused, or with Depot visits run."""
    world.recipes.rows = [r for r in world.recipes.rows if r.recipe_id != "p-depot"]
    world.recipes.rows.append(_recipe("p-depot", "Depot visits", handling=SECRET))
    await _store_order(world, LINKS)
    load = await _load(world, await _start(world))
    depot = load.steps[0]
    assert (depot.label, depot.outcome, depot.reason) == ("Depot visits", "not_run", "above_clearance")
    assert depot.words == (
        "This source is marked above your clearance, so you cannot load it. A loader cleared for its marking must run it."
    )
    assert world.script.ran == ["p-suppliers", "p-orders", "p-deliveries"]


# ------------------------------------------------------------------------------------------------- rule 3


async def test_dl9_a_hidden_pipeline_that_runs_after_the_starters_is_not_run_named_or_counted(
    world: SimpleNamespace,
) -> None:
    """DL9. Returns (South's) runs after Orders (North's). Red with Returns in the plan, or a count of five."""
    await _store_order(world, {**LINKS, "p-returns": ["p-orders"]})
    answer = await _start(world)
    load = await _load(world, answer)
    assert "p-returns" not in answer.text and "Returns" not in answer.text
    assert [s.pipeline_id for s in load.steps] == ["p-depot", "p-suppliers", "p-orders", "p-deliveries"]
    assert "p-returns" not in world.script.ran and world.recipes.named("p-returns") == []
    (started,) = world.audit.of("start_dataset_load")
    (finished,) = world.audit.of("finish_dataset_load")
    assert started["resolved_query"]["pipelines"] == 4
    assert (finished["resolved_query"]["ran"], finished["resolved_query"]["not_run"]) == (4, 0)
    assert "p-returns" not in repr(world.audit.entries)


async def test_dl10_an_order_through_a_hidden_pipeline_is_refused_in_one_sentence(world: SimpleNamespace) -> None:
    """DL10. Deliveries runs after South's Returns. Red with a refusal naming Deliveries or Returns, or with the load
    started."""
    await _store_order(world, {**LINKS, "p-deliveries": ["p-orders", "p-returns"]})
    answer = await _start(world)
    assert answer.status_code == 409
    assert answer.json() == {"error": "dataset_load_refused", "detail": HIDDEN_ORDER_REFUSAL}
    assert HIDDEN_ORDER_REFUSAL == (
        "This dataset cannot be loaded as a whole by you. Its run order depends on work you cannot start. "
        "Ask the people who manage the dataset."
    )
    assert world.script.ran == [] and world.ledger.rows == {}
    assert await world.loads.of_dataset(DATASET) == []
    (refused,) = world.audit.of("refuse_dataset_load")
    assert refused["resolved_query"] == {"dataset_id": DATASET, "reason": "order_through_hidden"}


HIDDEN_SHAPES = {
    "one-hidden-link": {"p-orders": ["p-suppliers"], "p-deliveries": ["p-returns"]},
    "three-hidden-links": {
        "p-orders": ["p-suppliers", "p-returns"], "p-deliveries": ["p-returns"], "p-depot": ["p-returns"],
    },
    "a-cycle-through-returns": {"p-orders": ["p-returns"], "p-returns": ["p-deliveries"], "p-deliveries": ["p-orders"]},
    "a-link-to-no-pipeline": {"p-orders": ["p-suppliers"], "p-deliveries": [f"p-{'gone'}-{'x' * 8}"]},
    "through-a-visible-chain": {"p-orders": ["p-suppliers"], "p-deliveries": ["p-orders"], "p-suppliers": ["p-returns"]},
}  # fmt: skip


@pytest.mark.parametrize("shape", sorted(HIDDEN_SHAPES))
async def test_dl11_the_refusal_is_the_same_byte_for_byte_whatever_is_hidden(
    world: SimpleNamespace, shape: str
) -> None:
    """DL11. Red with a sentence saying "a cycle", or counting the hidden links, or naming anything."""
    await _store_order(world, HIDDEN_SHAPES[shape])
    answer = await _start(world)
    assert answer.status_code == 409, answer.text
    assert answer.content == (
        b'{"error":"dataset_load_refused","detail":"' + HIDDEN_ORDER_REFUSAL.encode() + b'"}'
    )
    assert world.script.ran == [] and world.ledger.rows == {}


async def test_dl12_the_refusal_is_judged_before_any_pipeline_is_read_for_its_version(world: SimpleNamespace) -> None:
    """DL12, timing: the same reads whatever is hidden, and none of them names Returns. Red with a `deployed(Returns)`
    call, or with the versions read before the order is judged (a read per pipeline, before the refusal)."""
    shapes = []
    for links in ({"p-deliveries": ["p-returns"]}, HIDDEN_SHAPES["three-hidden-links"]):
        world.recipes.calls.clear()
        world.orders.__init__()  # type: ignore[misc]
        await _store_order(world, links)
        answer = await _start(world)
        assert answer.status_code == 409
        shapes.append([c[0] for c in world.recipes.calls])
        assert world.recipes.named("p-returns") == []
    assert shapes[0] == shapes[1] == ["list_all"]


async def test_dl13_a_cycle_among_the_starters_own_is_refused_naming_them(world: SimpleNamespace) -> None:
    """DL13. Written into the store directly, as a release import could. Red with the cycle run, or with Depot visits
    (which hangs off nothing) named."""
    await _store_order(world, {"p-orders": ["p-deliveries"], "p-deliveries": ["p-orders"], "p-depot": ["p-orders"]})
    answer = await _start(world)
    assert answer.status_code == 422
    body = answer.json()
    assert body["error"] == "run_order_cycle"
    assert "“Deliveries”, “Orders”" in body["detail"] and "Depot visits" not in body["detail"]
    assert world.script.ran == [] and world.ledger.rows == {}


@pytest.mark.parametrize("delta", [-1, 1])
async def test_dl14_an_order_number_that_has_moved_on_is_refused(world: SimpleNamespace, delta: int) -> None:
    """DL14. Red with the stored order taken without the check."""
    version = await _store_order(world, LINKS)
    answer = await _start(world, version=version + delta)
    assert answer.status_code == 409
    body = answer.json()
    assert body["error"] == "run_order_refused"
    assert f"you meant version {version + delta} of the run order, but it is now version {version}" in body["detail"]
    assert "read it again before loading the dataset" in body["detail"]
    assert world.script.ran == []


async def test_dl14_a_number_given_where_none_is_stored_is_refused(world: SimpleNamespace) -> None:
    """DL14, with no order stored: only 0 starts. Red with any number accepted when none is stored."""
    answer = await _start(world, version=3)
    assert answer.status_code == 409 and "none has been saved" in answer.json()["detail"]


@pytest.mark.parametrize("body", [{}, {"expected_order_version": "1"}, {"expected_order_version": -1}, {"x": 0}])
async def test_dl14_a_start_without_a_usable_number_is_refused(world: SimpleNamespace, body: dict[str, Any]) -> None:
    """DL14: the number is required, a whole number of 0 or more, and nothing else is accepted."""
    answer = await world.client.post(
        f"/v1/datasets/{DATASET}/loads", headers={"Authorization": "Bearer ash"}, json=body,
    )  # fmt: skip
    assert answer.status_code == 422 and world.script.ran == []


async def test_dl15_with_no_order_stored_all_run_by_name(world: SimpleNamespace) -> None:
    """DL15 (L7 (a)). Red with a dataset with no order refused."""
    load = await _load(world, await _start(world, version=0))
    assert world.script.ran == ["p-deliveries", "p-depot", "p-orders", "p-suppliers"]
    assert load.order_version == 0 and not load.order_stored


async def test_dl16_one_load_at_a_time_of_one_units_pipelines(world: SimpleNamespace) -> None:
    """DL16 (L8 (a)). Ash's load is held at Suppliers. Dee (North) is refused naming Ash and when; Sol (South) starts and
    is told nothing of North's. Red with South refused, or with Dee's start let through."""
    world.recipes.rows.append(_recipe("p-south-2", "Returns check", unit="south"))
    await _store_order(world, LINKS)
    world.script.hold["p-suppliers"] = asyncio.Event()
    first = await _start(world, wait=False)
    assert first.status_code == 202
    for _ in range(20):
        await asyncio.sleep(0)
    second = await _start(world, "dee", wait=False)
    assert second.status_code == 409
    words = second.json()
    assert words["error"] == "dataset_load_running"
    load = await world.loads.get(first.json()["load_id"])
    when = load.started_at.astimezone(UTC).strftime("%d %B %Y at %H:%M UTC")
    assert words["detail"] == (
        f"This dataset is already being loaded: ash started a load of your unit's pipelines on {when}. "
        "Wait for it to finish, then load it again."
    )
    # WP-DS (ADR-140 Amendment 25 decision 1): Sol (South) reaches North's dataset through no case, and is answered as
    # for a dataset that does not exist, told nothing of North's load.
    south = await _start(world, "sol", wait=False)
    assert south.status_code == 404, south.text
    assert "ash" not in south.text and south.json() == {"detail": "not_found"}
    world.script.hold["p-suppliers"].set()
    await _settle()
    assert [s.outcome for s in (await world.loads.get(first.json()["load_id"])).steps] == ["ran"] * 4
    # Once it has finished, North may load again.
    assert (await _start(world, "dee")).status_code == 202


async def test_dl16_a_load_whose_heartbeat_is_past_its_bound_does_not_hold_the_next(world: SimpleNamespace) -> None:
    """DL16 and Amendment 4 item 7: a load whose Conduit stopped part way is never counted as running. Red with the
    running status read without its heartbeat (North could never load again)."""
    await _store_order(world, LINKS)
    stale = loads_module.DatasetLoad(
        load_id="old", dataset_id=DATASET, investigation_id=CASE, owning_unit="north", started_by="ash",
        started_at=AT, heartbeat_at=datetime.now(UTC) - loads_module.HEARTBEAT_BOUND - timedelta(seconds=1),
        order_version=1, order_stored=True, status="running", steps=[],
    )  # fmt: skip
    await world.loads.start(stale, fresh_after=datetime.now(UTC) - loads_module.HEARTBEAT_BOUND)
    assert (await _start(world, "dee")).status_code == 202
    fresh = dataclasses.replace(stale, load_id="new", heartbeat_at=datetime.now(UTC))
    await world.loads.start(fresh, fresh_after=datetime.now(UTC) - loads_module.HEARTBEAT_BOUND)
    assert (await _start(world, "dee")).status_code == 409


# ------------------------------------------------------------------------------------------------- rule 4: the start


@pytest.mark.parametrize(
    ("person", "dataset", "status"),
    [
        ("ana", DATASET, 403),  # without run_pipelines (the Loader role is that right)
        ("ash", MIXED, 409),  # a composite dataset
        ("sue", DATASET, 404),  # another unit's dataset, reached by no case of theirs
        ("ash", LAYER, 404),  # a case's analyst layer, never a unit's dataset to load
        ("ash", "ds-no-such", 404),  # a dataset that does not exist
    ],
    ids=["no-run-pipelines", "composite-dataset", "another-units-dataset", "a-cases-layer", "no-such-dataset"],
)
async def test_dl17_each_start_without_its_rights_is_refused_and_runs_nothing(
    world: SimpleNamespace, person: str, dataset: str, status: int
) -> None:
    """DL17. Red with any gate dropped: the right, the dataset's gate, the composite refusal."""
    await _store_order(world, LINKS)
    answer = await _start(world, person, dataset=dataset)
    assert answer.status_code == status, answer.text
    assert world.script.ran == [] and world.ledger.rows == {}
    assert "Suppliers" not in answer.text and "p-" not in answer.text


@pytest.mark.parametrize("person", ["vic", "nan"], ids=["viewer-of-the-case", "no-case"])
async def test_dl17_a_loader_of_the_datasets_unit_starts_it_whatever_case_level_they_hold(
    world: SimpleNamespace, person: str
) -> None:
    """DL17, turned round by ADR-140 Amendment 25: the load is the dataset's, so a Loader of its unit starts it holding
    a case at viewer level, or no case at all. Red with a case level asked again (vic 403, nan 404)."""
    await _store_order(world, LINKS)
    load = await _load(world, await _start(world, person))
    assert load.started_by == person and world.script.ran == ["p-depot", "p-suppliers", "p-orders", "p-deliveries"]


async def test_dl17_another_units_dataset_answers_as_one_that_does_not_exist(world: SimpleNamespace) -> None:
    """DL17, X3's test_a_dataset_load_not_the_callers_to_start_answers_as_one_that_does_not_exist, now at the dataset's
    gate: another unit's dataset and a missing one are the same 404, byte for byte, and no pipeline is read for either.
    Red with a 403, or any difference between the two bodies."""
    theirs = await _start(world, "sue", dataset=DATASET)
    nowhere = await _start(world, "sue", dataset="ds-no-such")
    assert theirs.status_code == nowhere.status_code == 404
    assert theirs.content == nowhere.content == b'{"detail":"not_found"}'
    assert world.recipes.calls == []


async def test_dl17_the_route_names_its_right_the_datasets_gate_and_its_refusals() -> None:
    """DL17, the route's declaration: Run pipelines, the dataset's own gate and no case level, no load into a composite
    or drawn dataset and the Loader role, as Run now declares them."""
    from fastapi.routing import APIRoute

    (route,) = [
        r for r in app.routes if isinstance(r, APIRoute) and r.path == "/v1/datasets/{dataset_id}/loads"
        and "POST" in r.methods
    ]  # fmt: skip
    assert route.methods == {"POST"} and route.status_code == 202
    names = {getattr(d.dependency, "required_right", None) for d in route.dependencies}
    assert Right.RUN_PIPELINES in names
    assert app_module.refuse_loading_a_composite in {d.dependency for d in route.dependencies}

    def calls(dependant: Any) -> list[Any]:
        return [c for d in dependant.dependencies for c in (d.call, *calls(d))]

    assert app_module.require_studio_dataset in calls(route.dependant)
    assert not [c for c in calls(route.dependant) if getattr(c, "required_level", None) is not None]


# ------------------------------------------------------------------------------------------------- as whom


async def test_dl18_every_run_is_given_the_starters_own_principal_scoped_to_the_dataset(world: SimpleNamespace) -> None:
    """DL18, X3's test_a_load_acts_only_with_the_rights_the_deployment_gives_it. Red with a step run as the pipeline's
    creator, or with a principal unscoped (datasets None) or wider (another dataset)."""
    await _store_order(world, LINKS)
    await _load(world, await _start(world))
    assert len(world.script.calls) == 4
    for call in world.script.calls:
        who: Principal = call["principal"]
        assert (who.id, who.org_unit, who.roles, who.clearance) == ("ash", "north", ["loader"], "OFFICIAL-SENSITIVE")
        assert who.datasets == [DATASET]
        assert call["investigation_id"] == "ds-supplier-deliveries" and call["trigger"] == "dataset_load"


# ------------------------------------------------------------------------------------------------- the audit


async def test_dl19_the_start_the_refusal_and_the_finish_are_audited_under_datasets(world: SimpleNamespace) -> None:
    """DL19. Red with the actions put in a kind whose words a unit's administrator reads, or under none."""
    await _store_order(world, LINKS)
    world.script.fails["p-orders"] = RuntimeError("x")
    load = await _load(world, await _start(world))
    (started,) = world.audit.of("start_dataset_load")
    assert started["resolved_query"] == {
        "dataset_id": DATASET, "load_id": load.load_id, "order_version": 1, "pipelines": 4,
    }  # fmt: skip
    assert "investigation_id" not in started  # the load is the dataset's, never a case's
    (finished,) = world.audit.of("finish_dataset_load")
    assert finished["resolved_query"] == {
        "dataset_id": DATASET, "load_id": load.load_id, "outcome": "finished", "ran": 2, "failed": 1, "not_run": 1,
    }  # fmt: skip
    await _store_order(world, {"p-deliveries": ["p-returns"]})
    assert (await _start(world)).status_code == 409
    for action in ("start_dataset_load", "refuse_dataset_load", "finish_dataset_load"):
        assert kind_of(action) == "datasets", action
    assert words_shown("datasets", {Right.ADMINISTER_SYSTEM})
    assert not words_shown("datasets", {Right.MANAGE_PEOPLE, Right.READ_AUDIT})


async def test_dl19_every_refusal_reason_is_audited_by_its_code_alone(world: SimpleNamespace) -> None:
    """DL19: a refusal's audit entry holds its reason as a code, and no pipeline."""
    version = await _store_order(world, LINKS)
    await _start(world, version=version + 1)
    await _store_order(world, {"p-orders": ["p-deliveries"], "p-deliveries": ["p-orders"]})
    await _start(world)
    reasons = [e["resolved_query"]["reason"] for e in world.audit.of("refuse_dataset_load")]
    assert reasons == ["order_moved_on", "cycle"]
    assert "p-" not in repr(world.audit.of("refuse_dataset_load"))


# ------------------------------------------------------------------------------------------------- the unexpected


async def test_dl20_a_step_that_raises_what_the_run_did_not_expect_is_failed_and_the_load_finishes(
    world: SimpleNamespace,
) -> None:
    """DL20. The ledger cannot write Suppliers' row (an exception outside the run's own `try`). Suppliers is failed,
    Orders and Deliveries not run, Depot visits (run first) stays ran, and the load finishes. Red with the task dying
    with the record "running"."""
    await _store_order(world, LINKS)
    world.ledger.start_raises.add("p-suppliers")
    load = await _load(world, await _start(world))
    assert [s.outcome for s in load.steps] == ["ran", "failed", "not_run", "not_run"]
    assert load.steps[2].words == "not run: runs after Suppliers, which failed"
    assert load.status == "finished" and load.finished_at is not None
    (finished,) = world.audit.of("finish_dataset_load")
    assert finished["resolved_query"]["failed"] == 1


async def test_dl20_a_step_is_written_before_its_run_starts(world: SimpleNamespace) -> None:
    """DL20 and the record: while Suppliers runs, its step reads "running", the rest "waiting", and the heartbeat is
    fresh. Red with the step written only when it ends (a load that died part way would not show where)."""
    await _store_order(world, LINKS)
    world.script.hold["p-depot"] = asyncio.Event()
    answer = await _start(world, wait=False)
    for _ in range(20):
        await asyncio.sleep(0)
    load = await world.loads.get(answer.json()["load_id"])
    assert [s.outcome for s in load.steps] == ["running", "waiting", "waiting", "waiting"]
    assert load.steps[0].run_id in world.ledger.rows and world.ledger.rows[load.steps[0].run_id]["outcome"] == "running"
    assert load.status == "running" and datetime.now(UTC) - load.heartbeat_at < timedelta(seconds=30)
    world.script.hold["p-depot"].set()
    await _settle()
