"""Load data's pipeline routes on a dataset, with no case (FC14; R90, R102; ADR-140 Amendment 25 draft,
decisions 2 to 4, for the owner).

Every pipeline route of a case (`/v1/investigations/{investigation_id}/ingest/…`, and the dataset map's load) has a
dataset twin (`/v1/datasets/{dataset_id}/…`) asking the same checks, behind the dataset's own gate in place of the
case's level. What a mistake would do, and the case that catches it:

- a case route left with no twin, so a page of Load data still needs a case
  (`test_every_pipeline_route_of_a_case_has_its_dataset_twin`);
- a twin asking fewer checks than its case route, or none of the dataset's gate, or a case's level
  (`test_each_twin_asks_its_case_routes_checks_behind_the_datasets_gate`);
- a twin answering another unit's person in any way but as for a dataset that does not exist (rules 3 and 4, at
  each route: `test_each_twin_answers_another_unit_as_for_a_missing_dataset`);
- the pipelines of another dataset, or another unit, listed through a dataset
  (`test_the_list_through_a_dataset_is_that_datasets_and_needs_no_case`);
- a run, a schedule or the checks through a dataset said to be some case's: a run records no case, a schedule keeps
  none, and the checks offered are the deployment's alone, never a case's rule
  (`test_a_run_through_a_dataset_records_no_case`, `test_a_schedule_set_through_a_dataset_keeps_no_case`,
  `test_the_checks_through_a_dataset_are_the_deployments_alone`).
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from ontology.handling import load_uk_le_scheme
from schemas.domain import Principal
from schemas.ingest import StudioRecipeDraft, StudioRecipeStatus
from schemas.rights import rights_for
from services.api import app as conduit
from services.api.app import app, require_studio_dataset
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.sources import InMemorySourceStore
from services.api.studio_recipes import StudioRecipeNotFoundError

from .test_place_routes import _checks

CASE = "/v1/investigations/{investigation_id}/"
DATASET = "/v1/datasets/{dataset_id}/"
#: Case routes that are not Load data's and so have no twin: a document's extraction and its candidates are a
#: case's own work, and held rows are released from the case's Rules and alerts (ADR-140 Amendment 25 draft, Q1).
NOT_LOAD_DATA = ("ingest/extract", "ingest/candidates", "/held-rows/")

PEOPLE = {
    name: Principal(id=pid, clearance="SECRET", org_unit=unit, roles=["data_engineer"])
    for name, pid, unit in (
        ("caseless", "nc-1", "unit-1"),
        ("stranger", "str-1", "unit-2"),
    )
}


def _routes() -> list[APIRoute]:
    return [r for r in app.routes if isinstance(r, APIRoute)]


def _twin_path(path: str) -> str | None:
    """The dataset twin's path of a case route of Load data, or `None` when the route is not Load data's."""
    rest = path.removeprefix(CASE)
    if rest == path or any(x in path for x in NOT_LOAD_DATA):
        return None
    if rest.startswith("ingest/"):
        return DATASET + rest
    if rest == "datasets/{dataset_id}/loads":
        return DATASET + "loads"
    return None


def _pairs() -> list[tuple[str, APIRoute, APIRoute | None]]:
    by = {(m, r.path): r for r in _routes() for m in r.methods}
    found = []
    for route in _routes():
        twin_path = _twin_path(route.path)
        if twin_path is None:
            continue
        for method in sorted(route.methods):
            found.append((method, route, by.get((method, twin_path))))
    return found


def _dependency_calls(dependant: Any) -> list[Any]:
    calls = []
    for d in dependant.dependencies:
        calls.append(d.call)
        calls.extend(_dependency_calls(d))
    return calls


def test_every_pipeline_route_of_a_case_has_its_dataset_twin() -> None:
    pairs = _pairs()
    assert len(pairs) >= 30, "the case's pipeline routes were not found"
    missing = [f"{m} {r.path}" for m, r, twin in pairs if twin is None]
    assert missing == []


@pytest.mark.parametrize("method,path", [(m, r.path) for m, r, _ in _pairs()])
def test_each_twin_asks_its_case_routes_checks_behind_the_datasets_gate(
    method: str, path: str
) -> None:
    case_route = next(r for r in _routes() if r.path == path and method in r.methods)
    twin = next(t for m, r, t in _pairs() if r is case_route and m == method)
    assert twin is not None
    assert _checks(twin) == _checks(case_route)
    calls = _dependency_calls(twin.dependant)
    assert require_studio_dataset in calls
    assert not [c for c in calls if getattr(c, "required_level", None) is not None]


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]

    def resolve(self, token: str) -> Principal:
        return PEOPLE[token]


class _NoCases:
    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return []


def _recipe(
    recipe_id: str, dataset: str, unit: str = "unit-1", **extra: Any
) -> StudioRecipeDraft:
    return StudioRecipeDraft(**{
        "recipe_id": recipe_id, "version": 1, "status": StudioRecipeStatus.DRAFT, "label": f"Calls {dataset}",
        "connector_profile": "generic-csv", "owning_unit": unit, "created_by": "mk-1",
        "created_at": datetime(2026, 1, 1, tzinfo=UTC), "dataset_id": dataset, **extra,
    })  # fmt: skip


class _Recipes:
    """The pipeline store's reads as the real one answers them: of the reader's unit, and of the datasets the request
    reads (`reach_clause`) — a pipeline of another dataset or unit is not found, as one that does not exist."""

    def __init__(self) -> None:
        self.held = [
            _recipe("r-a", "ds-a"),
            _recipe("r-c", "ds-c"),
            _recipe("r-s", "ds-s", unit="unit-2"),
        ]
        self.schedules: list[dict[str, Any]] = []

    def _reach(self, principal: Principal) -> list[StudioRecipeDraft]:
        return [r for r in self.held if r.owning_unit == principal.org_unit
                and (principal.datasets is None or r.dataset_id in principal.datasets)]  # fmt: skip

    async def list_all(self, principal: Principal) -> list[StudioRecipeDraft]:
        return self._reach(principal)

    async def list_drafts(self, principal: Principal) -> list[StudioRecipeDraft]:
        return self._reach(principal)

    async def get_authorized(
        self, recipe_id: str, principal: Principal
    ) -> StudioRecipeDraft:
        for r in self._reach(principal):
            if r.recipe_id == recipe_id:
                return r
        raise StudioRecipeNotFoundError(recipe_id)

    async def update_schedule(
        self, recipe_id: str, principal: Principal, **kwargs: Any
    ) -> StudioRecipeDraft:
        self.schedules.append({"recipe_id": recipe_id, **kwargs})
        return (await self.get_authorized(recipe_id, principal)).model_copy(
            update={"status": StudioRecipeStatus.PUBLISHED}
        )

    async def external_owner(self, recipe_id: str) -> None:
        return None

    async def verified_sources(self, recipe_id: str, version: int) -> None:
        """Nothing recorded by Test for this version: the run reads the pipeline's own location."""
        return


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.entries.append(kwargs)


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    for d, unit in (("ds-a", "unit-1"), ("ds-c", "unit-1"), ("ds-s", "unit-2")):
        datasets.add(Dataset(id=d, name=d, owning_unit=unit, created_at=datetime(2026, 1, 1, tzinfo=UTC),
                             created_by="s"))  # fmt: skip
    recipes, audit = _Recipes(), _Audit()
    state = {"principal_resolver": _Resolver(), "investigations": _NoCases(), "datasets": datasets,
             "sources": InMemorySourceStore(), "studio_recipes": recipes, "audit": audit,
             "handling_scheme": load_uk_le_scheme()}  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    yield SimpleNamespace(client=TestClient(app), recipes=recipes, audit=audit)


class _Unasked:
    """A store this test does not ask about: every call answers nothing. Stands in only for what the routes read
    before the point each behaviour test pins (the run itself, the schedule kept, the rules asked for)."""

    def __getattr__(self, name: str) -> Any:
        async def nothing(*args: Any, **kwargs: Any) -> None:
            return None

        return nothing


@pytest.fixture
def unasked(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    """The world, with any other store the route reads answering nothing."""
    from starlette.datastructures import State

    held = dict(app.state._state)

    class _Lenient(State):
        def __getattr__(self, name: str) -> Any:
            try:
                return super().__getattr__(name)
            except AttributeError:
                return _Unasked()

    monkeypatch.setattr(app, "state", _Lenient(held))
    return world


def _as(person: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {person}"}


def _concrete(path: str, dataset: str) -> str:
    return (
        path.replace("{dataset_id}", dataset)
        .replace("{recipe_id}", "r-a")
        .replace("{row_index}", "0")
    )


@pytest.mark.parametrize(
    "method,path", [(m, t.path) for m, _, t in _pairs() if t is not None]
)
def test_each_twin_answers_another_unit_as_for_a_missing_dataset(
    world: SimpleNamespace, method: str, path: str
) -> None:
    """Rules 3 and 4 at each route: the stranger (another unit) is answered as a dataset that does not exist is, whole,
    before any body is read: 404 where they hold the route's checks, and otherwise the route's own refusal of the right,
    made before any dataset is looked at."""
    theirs = world.client.request(
        method, _concrete(path, "ds-a"), headers=_as("stranger"), json={}
    )
    missing = world.client.request(
        method, _concrete(path, "no-such"), headers=_as("stranger"), json={}
    )
    twin = next(
        t for m, _, t in _pairs() if t is not None and t.path == path and m == method
    )
    held = {str(r) for r in rights_for(PEOPLE["stranger"].roles)}
    assert theirs.status_code == (404 if _checks(twin) <= held else 403), theirs.text
    assert (theirs.status_code, theirs.json()) == (missing.status_code, missing.json())


def test_the_list_through_a_dataset_is_that_datasets_and_needs_no_case(
    world: SimpleNamespace,
) -> None:
    listed = world.client.get(
        "/v1/datasets/ds-a/ingest/recipe-registry", headers=_as("caseless")
    )
    assert listed.status_code == 200, listed.text
    assert [r["recipe_id"] for r in listed.json()] == ["r-a"]
    other = world.client.get(
        "/v1/datasets/ds-c/ingest/recipe-registry", headers=_as("caseless")
    )
    assert [r["recipe_id"] for r in other.json()] == ["r-c"]
    one = world.client.get(
        "/v1/datasets/ds-a/ingest/recipes/r-c", headers=_as("caseless")
    )
    nothing = world.client.get(
        "/v1/datasets/ds-a/ingest/recipes/no-such", headers=_as("caseless")
    )
    assert one.status_code == 404 and (one.status_code, one.json()) == (
        nothing.status_code,
        nothing.json(),
    )


def test_a_run_through_a_dataset_records_no_case(
    unasked: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A run made through a dataset belongs to no case (decision 3): `run_recipe_as` is asked with no case, and the
    dataset's pipeline is the one run."""
    world, asked = unasked, []  # type: ignore[var-annotated]

    async def run_recipe_as(deps: Any, **kwargs: Any) -> Any:
        asked.append(kwargs)
        raise RuntimeError("stop here: what was asked is the test")

    monkeypatch.setattr(conduit, "run_recipe_as", run_recipe_as)
    published = _recipe("r-a", "ds-a", status=StudioRecipeStatus.PUBLISHED, verified_at=datetime(2026, 1, 2, tzinfo=UTC),
                        handling={"classification": "OFFICIAL", "handling_code": "P", "originator": "unit-1",
                                  "owning_unit": "unit-1"})  # fmt: skip
    world.recipes.held[0] = published
    with pytest.raises(RuntimeError, match="stop here"):
        world.client.post("/v1/datasets/ds-a/ingest/recipes/r-a/run", headers=_as("caseless"),
                          json={"source_location": None})  # fmt: skip
    assert [(a["investigation_id"], a["recipe"].recipe_id) for a in asked] == [
        ("", "r-a")
    ]


def test_a_schedule_set_through_a_dataset_keeps_no_case(
    unasked: SimpleNamespace,
) -> None:
    world = unasked
    world.recipes.held[0] = _recipe("r-a", "ds-a", status=StudioRecipeStatus.PUBLISHED)
    answer = world.client.patch("/v1/datasets/ds-a/ingest/recipes/r-a/schedule", headers=_as("caseless"),
                                json={"schedule_cron": None, "schedule_watch": None})  # fmt: skip
    assert answer.status_code < 500, answer.text
    assert world.recipes.schedules and all(
        s.get("schedule_case") is None for s in world.recipes.schedules
    )


def test_the_checks_through_a_dataset_are_the_deployments_alone(
    unasked: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Decision 4: a case's rules stay the case's. Through a dataset the store is asked for no case's rules: the case
    asked for is none (`""`), which the real store answers with the deployment-wide rules alone."""
    world, asked = unasked, []  # type: ignore[var-annotated]

    class _Rules:
        async def list_for_case(
            self, investigation_id: str, principal: Principal
        ) -> list[Any]:
            asked.append(investigation_id)
            return []

        async def load_checks(self, recipe_id: str) -> None:
            return None

    monkeypatch.setattr(app.state, "typology_rules", _Rules(), raising=False)
    answer = world.client.get(
        "/v1/datasets/ds-a/ingest/recipes/r-a/checks", headers=_as("caseless")
    )
    assert answer.status_code == 200, answer.text
    assert asked == [""]
