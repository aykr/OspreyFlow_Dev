"""Load data's pipeline routes on a dataset, never a case (FC14, WP-DS; R90, R102; ADR-140 Amendment 25, approved by
the owner on 5 December 2026, decisions 1 to 4: "move, don't twin").

The Studio's routes moved from `/v1/investigations/{investigation_id}/ingest/…` to `/v1/datasets/{dataset_id}/ingest/…`
(and the dataset map's load to `POST /v1/datasets/{dataset_id}/loads`), behind the dataset's own gate; the case routes are
gone. What a mistake would do, and the case that catches it:

- a pipeline, source, run or load route under a case, so loading goes through a case again (guard (a):
  `test_no_route_under_a_case_handles_loading`);
- a moved route missing, or reached without the dataset's gate, or asking a case's level
  (`test_every_load_data_route_is_on_the_dataset_behind_its_gate`);
- a route answering another unit's person in any way but as for a dataset that does not exist (rules 3 and 4, at each
  route: `test_each_route_answers_another_unit_as_for_a_missing_dataset`);
- the pipelines of another dataset, or another unit, listed through a dataset
  (`test_the_list_through_a_dataset_is_that_datasets_and_needs_no_case`);
- a run, a schedule or the checks said to be some case's: a run records no case, a schedule keeps none, and the checks
  offered are the deployment's alone, never a case's rule (`test_a_run_through_a_dataset_records_no_case`, its scope the dataset's,
  `test_a_schedule_set_through_a_dataset_keeps_no_case`, `test_the_checks_through_a_dataset_are_the_deployments_alone`).

Each route's right is the rights table's (`test_route_rights.py`), held by its handler's name.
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
#: Under a case's `ingest/` but a case's own document work, not loading: a document's extraction and its candidates
#: (FC10, which closes the findings route, removes them). Named, so a new one fails.
CASE_DOCUMENT_WORK = {
    "/v1/investigations/{investigation_id}/ingest/extract",
    "/v1/investigations/{investigation_id}/ingest/candidates",
    "/v1/investigations/{investigation_id}/ingest/candidates/{candidate_id}/accept",
    "/v1/investigations/{investigation_id}/ingest/candidates/{candidate_id}/reject",
}
#: What loading is, in a path under a case: the Studio's `ingest/` (pipelines, their sources' files, runs, schedules),
#: a dataset's loads, and the rows a load held for review (WP-DS item 3 and Q1: they are the dataset's).
LOADING = ("ingest/", "/loads", "held-rows")
#: Every Load data route that was a case's, as it is now (method, path): 35, none left behind.
MOVED = {
    ("GET", "ingest/source-files"), ("POST", "ingest/source-files"), ("POST", "ingest/recipes"),
    ("GET", "ingest/recipes"), ("GET", "ingest/recipe-registry"), ("GET", "ingest/recipes/{recipe_id}"),
    ("PATCH", "ingest/recipes/{recipe_id}"), ("PUT", "ingest/recipes/{recipe_id}/pipeline"),
    ("GET", "ingest/recipes/{recipe_id}/pipeline/yaml"), ("PUT", "ingest/recipes/{recipe_id}/pipeline/yaml"),
    ("POST", "ingest/recipes/{recipe_id}/sql-check"), ("GET", "ingest/recipes/{recipe_id}/profile"),
    ("PUT", "ingest/recipes/{recipe_id}/row-template"),
    ("GET", "ingest/recipes/{recipe_id}/map/sample-rows/{row_index}"),
    ("POST", "ingest/recipes/{recipe_id}/staging-preview"), ("POST", "ingest/recipes/{recipe_id}/map/handling-preview"),
    ("POST", "ingest/recipes/{recipe_id}/verify"), ("POST", "ingest/recipes/{recipe_id}/preview-graph"),
    ("GET", "ingest/recipes/{recipe_id}/checks"), ("PUT", "ingest/recipes/{recipe_id}/checks"),
    ("POST", "ingest/recipes/{recipe_id}/publish"), ("PATCH", "ingest/recipes/{recipe_id}/schedule"),
    ("POST", "ingest/recipes/{recipe_id}/schedule/pause"), ("POST", "ingest/recipes/{recipe_id}/schedule/resume"),
    ("GET", "ingest/recipes/{recipe_id}/runs"), ("POST", "ingest/recipes/{recipe_id}/versions"),
    ("POST", "ingest/recipes/{recipe_id}/run"), ("GET", "ingest/recipes/{recipe_id}/owned-externally"),
    ("PUT", "ingest/recipes/{recipe_id}/owned-externally"), ("DELETE", "ingest/recipes/{recipe_id}/owned-externally"),
    ("GET", "ingest/recipes/{recipe_id}/quota"), ("POST", "loads"),
    # WP-DS item 3 and Q1: the rows a run held, released in Load data > the dataset > Runs > the run.
    ("GET", "held-rows"), ("POST", "held-rows/reject"), ("POST", "ingest/recipes/{recipe_id}/held-rows/release"),
}  # fmt: skip

PEOPLE = {
    name: Principal(id=pid, clearance="SECRET", org_unit=unit, roles=["data_engineer"])
    for name, pid, unit in (
        ("caseless", "nc-1", "unit-1"),
        ("stranger", "str-1", "unit-2"),
    )
}


def _routes() -> list[APIRoute]:
    return [r for r in app.routes if isinstance(r, APIRoute)]


def _moved() -> list[tuple[str, APIRoute]]:
    by = {(m, r.path): r for r in _routes() for m in r.methods}
    return [(m, by[(m, DATASET + rest)]) for m, rest in sorted(MOVED) if (m, DATASET + rest) in by]


def _dependency_calls(dependant: Any) -> list[Any]:
    calls = []
    for d in dependant.dependencies:
        calls.append(d.call)
        calls.extend(_dependency_calls(d))
    return calls


def _case_loading_routes(routes: list[APIRoute]) -> list[str]:
    return sorted(
        f"{','.join(sorted(r.methods))} {r.path}" for r in routes
        if r.path.startswith(CASE) and r.path not in CASE_DOCUMENT_WORK
        and any(x in r.path.removeprefix(CASE) for x in LOADING)
    )  # fmt: skip


def test_no_route_under_a_case_handles_loading() -> None:
    """Guard (a), WP-DS item 5: no route under `/v1/investigations/` handles loading. It fails if anyone puts a pipeline,
    source, run or load route back under a case."""
    assert _case_loading_routes(_routes()) == []


def test_the_guard_finds_a_case_route_that_loads(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: the guard, shown red on the shape the mistake takes: a pipeline route registered under a case."""
    planted = APIRoute("/v1/investigations/{investigation_id}/ingest/recipes/{recipe_id}/run", lambda: None,
                       methods=["POST"])  # fmt: skip
    assert _case_loading_routes([*_routes(), planted]) == [
        "POST /v1/investigations/{investigation_id}/ingest/recipes/{recipe_id}/run"
    ]


@pytest.mark.parametrize(
    "path", ["/v1/investigations/{investigation_id}/held-rows", "/v1/investigations/{investigation_id}/held-rows/reject"]
)
def test_the_guard_finds_a_held_rows_route_under_a_case(path: str) -> None:
    """Rule 15, for WP-DS item 3 and Q1: the held rows' read and rejection, as they were under a case (neither path
    holds `ingest/`), are found by the guard."""
    planted = APIRoute(path, lambda: None, methods=["GET" if path.endswith("held-rows") else "POST"])
    assert _case_loading_routes([*_routes(), planted]) == [
        f"{'GET' if path.endswith('held-rows') else 'POST'} {path}"
    ]


def test_every_load_data_route_is_on_the_dataset_behind_its_gate() -> None:
    found = _moved()
    assert {(m, r.path.removeprefix(DATASET)) for m, r in found} == MOVED
    for method, route in found:
        calls = _dependency_calls(route.dependant)
        assert require_studio_dataset in calls, (method, route.path)
        assert not [c for c in calls if getattr(c, "required_level", None) is not None], (method, route.path)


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


@pytest.mark.parametrize("method,path", [(m, r.path) for m, r in _moved()])
def test_each_route_answers_another_unit_as_for_a_missing_dataset(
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
    route = next(r for m, r in _moved() if r.path == path and m == method)
    held = {str(r) for r in rights_for(PEOPLE["stranger"].roles)}
    assert theirs.status_code == (404 if _checks(route) <= held else 403), theirs.text
    assert (theirs.status_code, theirs.json()) == (missing.status_code, missing.json())


class _StrangersCase:
    """The stranger (unit-2) holds a case, `case-s`, reading unit-1's `ds-a`: as a case may read another unit's
    dataset for analysis."""

    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return [(SimpleNamespace(id="case-s"), "editor")] if principal.id == "str-1" else []


@pytest.mark.parametrize("method,path", [(m, r.path) for m, r in _moved()])
def test_a_case_reading_the_dataset_reaches_none_of_its_load_data_routes(
    world: SimpleNamespace, method: str, path: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Amendment 25 decision 1 and WP-DS item 1: Load data asks no case. Someone of another unit whose case reads the
    dataset is answered at each loading route as for a dataset that does not exist: the case gives no reach into its
    loading (rule 3). Reached through the case, the stranger would see and run unit-1's pipelines."""
    monkeypatch.setattr(app.state, "investigations", _StrangersCase(), raising=False)
    app.state.datasets.cases["case-s"] = ["ds-a"]
    theirs = world.client.request(method, _concrete(path, "ds-a"), headers=_as("stranger"), json={})
    missing = world.client.request(method, _concrete(path, "no-such"), headers=_as("stranger"), json={})
    assert (theirs.status_code, theirs.json()) == (missing.status_code, missing.json()), theirs.text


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
    """A run made through a dataset belongs to no case (decision 3): `run_recipe_as` is asked with the dataset as the run's
    scope, never a case and never none, so the rows it keeps (dedupe keys, watermarks, fingerprints) are that dataset's
    alone. With none (`""`), two datasets' loads of one pipeline were judged one load's: the second wrote nothing."""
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
        ("ds-a", "r-a")
    ]


def test_a_schedule_set_through_a_dataset_keeps_no_case(
    unasked: SimpleNamespace,
) -> None:
    """WP-DS item 3: `schedule_case` is gone, so the store is never handed one, not even none."""
    world = unasked
    world.recipes.held[0] = _recipe("r-a", "ds-a", status=StudioRecipeStatus.PUBLISHED)
    answer = world.client.patch("/v1/datasets/ds-a/ingest/recipes/r-a/schedule", headers=_as("caseless"),
                                json={"schedule_cron": None, "schedule_watch": None})  # fmt: skip
    assert answer.status_code < 500, answer.text
    assert world.recipes.schedules and all(
        "schedule_case" not in s for s in world.recipes.schedules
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
