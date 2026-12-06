"""ADR-110 decision 1: one run path. The run route and the scheduler both call `run_recipe_as`,
with the same dependencies — so a scheduled load is judged by the case's rules, published to the
change stream, checked against watches and resolved exactly as a manual run is. No second loader.

The scheduler gets its dependencies from the application's state, the route from FastAPI; the
first case fails if the two ever name different things."""

from __future__ import annotations

from services.api.investigations import AccessLevel

import dataclasses
from types import SimpleNamespace
from typing import Any

import pytest
import services.api.app as app_module
from services.api.app import RecipeRunDeps, run_studio_recipe

from schemas.ingest import LoadReport, LoadReportView

#: The state attribute each run dependency is read from, as the route's own getters read it.
STATE_NAMES = {
    "influencers": "strength_influencers",
    "recipe_repo_root": "recipes_repo_root",
    "recogniser_for": "pipeline_recogniser_for",
}


#: Built by `from_state` from the state's own stores, never read from a state attribute of its own.
BUILT = {"watch_reach", "rule_lists", "rule_reach"}


def test_the_scheduler_reads_every_run_dependency_from_where_the_route_does() -> None:
    fields = [f.name for f in dataclasses.fields(RecipeRunDeps) if f.name not in BUILT]
    state = SimpleNamespace(**{STATE_NAMES.get(name, name): object() for name in fields})
    deps = RecipeRunDeps.from_state(state)
    for name in fields:
        assert getattr(deps, name) is getattr(state, STATE_NAMES.get(name, name)), name


async def test_a_scheduled_run_checks_a_watchs_owner_reach_through_the_states_own_stores() -> None:
    """The lane-reviewer's round on the L2.10 fix: the scheduled and folder-watched runs build their
    dependencies with `from_state`, over a state that holds the dataset and case stores and no
    `watch_reach` of its own, as the running Conduit's does. The check is built from those stores,
    so a watch is matched for an owner who reaches its dataset and not for one who does not. Red
    with `from_state`'s building of `watch_reach` removed: it was None, and every watch with a
    dataset went unmatched on those runs."""
    from services.api.datasets import InMemoryDatasetStore
    from services.api.investigations import InvestigationNotFoundError

    from schemas.domain import Principal

    class _Cases:
        async def get_authorized(self, case: str, principal: Principal, *, need: AccessLevel) -> object:
            assert need is AccessLevel.VIEWER, "the reach asks the case's own Viewer check"
            if (case, principal.id) != ("case-1", "owner"):
                raise InvestigationNotFoundError(case)
            return object()

    datasets = InMemoryDatasetStore()
    datasets.cases.update({"case-1": ["ds-1"]})
    fields = [f.name for f in dataclasses.fields(RecipeRunDeps) if f.name not in BUILT]
    state = SimpleNamespace(**{STATE_NAMES.get(name, name): object() for name in fields})
    state.datasets, state.investigations = datasets, _Cases()
    assert not hasattr(state, "watch_reach"), "the running Conduit's state holds no such attribute"
    reach = RecipeRunDeps.from_state(state).watch_reach
    assert reach is not None
    owner = Principal(id="owner", clearance="OFFICIAL", org_unit="unit-1")
    assert await reach(owner, "ds-1") is True
    assert await reach(owner.model_copy(update={"id": "left"}), "ds-1") is False
    assert await reach(owner, "ds-2") is False


async def test_a_scheduled_run_reads_a_rules_list_and_a_composites_members_through_the_states_stores() -> None:
    """ADR-146 decision 3 (L2.11; found by the gate's `make test` at eae4092): the scheduled and
    folder-watched runs build their dependencies with `from_state`, over a state holding no
    `rule_lists` or `rule_reach` of its own. Both are built from its stores, so a rule on a
    composite reads the composite's members and a rule naming a list can read it. Red with
    `from_state`'s building removed: both None, so a composite's rule read only the composite's
    own id and a rule naming a list could not run."""
    from datetime import UTC, datetime

    from services.api.datasets import COMPOSITE, Dataset, InMemoryDatasetStore

    t0 = datetime(2026, 11, 10, tzinfo=UTC)
    datasets = InMemoryDatasetStore()
    for d in (Dataset(id="ds-a", name="a", owning_unit="u", created_at=t0, created_by="e"),
              Dataset(id="ds-b", name="b", owning_unit="u", created_at=t0, created_by="e"),
              Dataset(id="ds-ab", name="ab", owning_unit="u", created_at=t0, created_by="e",
                      kind=COMPOSITE, members=["ds-a", "ds-b"])):  # fmt: skip
        datasets.add(d)
    datasets.cases["case-1"] = ["ds-ab"]
    fields = [f.name for f in dataclasses.fields(RecipeRunDeps) if f.name not in BUILT]
    state = SimpleNamespace(**{STATE_NAMES.get(name, name): object() for name in fields})
    state.datasets, state.target_models, state.list_store, state.list_rows = datasets, None, None, None
    assert not hasattr(state, "rule_lists") and not hasattr(state, "rule_reach")
    deps = RecipeRunDeps.from_state(state)
    assert deps.rule_lists is not None and deps.rule_reach is not None
    rule = SimpleNamespace(dataset_id="ds-ab", investigation_id="case-1")
    assert set(await deps.rule_reach(rule) or []) >= {"ds-a", "ds-b"}  # type: ignore[arg-type]


class _NothingVerified:
    """The registry of a recipe no Verify recorded files for (published before step 30)."""

    async def verified_sources(self, recipe_id: str, version: int) -> None:
        return None


async def test_the_run_route_runs_through_run_recipe_as_as_a_manual_run(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[dict[str, Any]] = []

    async def fake_run(deps: RecipeRunDeps, **kwargs: Any) -> LoadReport:
        calls.append({"deps": deps, **kwargs})
        return LoadReport(load_id="load-1", recipe_id="r", recipe_version=1, nodes_created=2)

    monkeypatch.setattr(app_module, "run_recipe_as", fake_run)
    names = [f.name for f in dataclasses.fields(RecipeRunDeps)]
    given = {name: object() for name in names}
    route_args = {
        "graph": given["graph"], "ontology": given["ontology"], "analytics": given["analytics"],
        "media": given["media"], "repo_root": given["recipe_repo_root"], "audit": given["audit"],
        "jobs": given["jobs"], "valkey": given["valkey"],
        "handling_scheme": given["handling_scheme"], "config": given["config"],
        "hotlists_store": given["hotlists_store"], "monitors_store": given["monitors_store"],
        "patterns_store": given["patterns_store"], "alerts_store": given["alerts_store"],
        "principal_resolver": given["principal_resolver"],
        "extraction_candidates": given["extraction_candidates"],
        "recogniser_for": given["recogniser_for"], "online_geocode": given["online_geocode"],
        "typology_rules": given["typology_rules"], "held_rows": given["held_rows"],
        "screening_lists": given["screening_lists"], "compute": given["compute"],
        "kyc_expiries": given["kyc_expiries"],
        "recipe_runs": given["recipe_runs"],
        "influencers": given["influencers"],
        # L2.10 review item 4: whether a watch's owner still reaches its dataset.
        "watch_reach": given["watch_reach"],
        # ADR-146 decision 3 (L2.11): a rule's named list, and its dataset's reach.
        "rule_lists": given["rule_lists"], "rule_reach": given["rule_reach"],
        # ADR-140 Amendment 12: a staged pipeline's lists and the store their rows are kept in.
        "models": given["target_models"], "staging_storage": given["staging_storage"],
        # B1: the graph's dataset types, told the run's dataset's live types at its start.
        "dataset_types": given["dataset_types"],
        # ADR-140 Amendment 13: the deployment-wide lists a staged run's Lookups may subscribe to.
        "list_store": given["list_store"],
        # ADR-140 Amendment 19: the sources whose declared default markings a staged run reads.
        "sources": given["sources"],
        # L3.6: the drawn watches a load is run against, and the case read sets of their owners.
        "board_items": given["board_items"], "datasets": given["datasets"],
        "investigations": given["investigations"],
        # ADR-141 decision 6: the run quotas, judged at the run's start.
        "run_quotas": given["run_quotas"],
        # Build order step 30: the run is held to the files Verify recorded; none here.
        "studio_recipes": _NothingVerified(),
    }
    principal = object()
    recipe = SimpleNamespace(recipe_id="r", version=1)
    result = await run_studio_recipe(
        dataset_id="ds-1",  # the Studio's routes are the dataset's (ADR-140 Amendment 25)
        recipe=recipe,  # type: ignore[arg-type]
        principal=principal,  # type: ignore[arg-type]
        body=SimpleNamespace(source_location="file.csv"),  # type: ignore[arg-type]
        **route_args,
    )
    # The route answers the report as a view: its counts, not the load's id lists (rules 3 and 7).
    assert isinstance(result, LoadReportView)
    assert (result.load_id, result.nodes_created) == ("load-1", 2)
    (call,) = calls
    assert call["principal"] is principal and call["recipe"] is recipe
    # The run's scope is the dataset, never a case (WP-DS item 4).
    assert call["investigation_id"] == "ds-1" and call["source_location"] == "file.csv"
    assert call["trigger"] == "manual"
    for name in names:
        assert getattr(call["deps"], name) is given[name], name


async def test_a_recipe_run_hands_the_pipeline_runner_its_source_store(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """ADR-140 Amendment 19: the manual, scheduled and watched runs all come through
    `_execute_recipe_run`, which must hand the runner `deps.sources`, or no run reads a source's
    declared default marking and every Join of an unmarked table is refused although one is set.
    Red with `recipe_run`'s `source_store=` set to None."""
    from services.api import recipe_run

    store = object()
    given: dict[str, Any] = {}

    class _Stop(Exception):
        pass

    async def runner(*_args: Any, **kwargs: Any) -> Any:
        given.update(kwargs)
        raise _Stop

    async def no_gate(*_args: Any, **_kwargs: Any) -> None:
        return None

    class Deps:
        sources = store

        def __getattr__(self, name: str) -> Any:
            return None

    monkeypatch.setattr(recipe_run, "run_published_pipeline", runner)
    monkeypatch.setattr(recipe_run, "_rule_gate", no_gate)
    with pytest.raises(_Stop):
        await recipe_run._execute_recipe_run(
            Deps(),  # type: ignore[arg-type]
            principal=object(),  # type: ignore[arg-type]
            recipe=SimpleNamespace(pipeline=object(), recipe_id="r", dataset_id=None),  # type: ignore[arg-type]
            investigation_id="case-1",
            source_location=None,
            trigger="manual",
            sink=None,  # type: ignore[arg-type]
        )
    assert given["source_store"] is store
