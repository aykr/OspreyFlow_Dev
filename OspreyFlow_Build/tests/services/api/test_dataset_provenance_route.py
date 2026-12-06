"""`GET /v1/datasets/{dataset_id}/provenance` (FC15, Load data's provenance report per dataset; the prototype of 5 December 2026,
`provrep`): where the dataset's items come from, by source, and the runs in the period. What changed through submitted data is the
promotions route's own (`GET /v1/datasets/{id}/promotions`), which the page reads beside this, so its rules are not written twice.

Each invariant and the case that fails without it (rule 12):
- items are counted by the graph as the reader (`dataset_items_by_load`, whose access step the conformance suite holds), each load's
  items under its pipeline (a pipeline's graph keys are `{load}:{step}`), merged from cases (`promotion-…`), other loads, and what
  no load wrote; a pipeline the reader's listing does not hold is never named, its items counted under other loads:
  `test_pv1_items_by_source`;
- the runs are the period's, newest first, a hidden pipeline's not among them; a run whose source the reader may not view has its
  counts withheld (`_schedule_run_view`): `test_pv2_the_runs_of_the_period`;
- access (rules 3 and 4): Edit pipelines is the right; another unit's dataset and one that does not exist are the same 404, and
  nothing is asked of the graph or the runs for either; the graph is asked as the reader, of this dataset: `test_pv3_access`;
- FC15 part 2: a run's links merged and rows withdrawn are answered beside its other counts, withheld with them where the reader may
  not view its source (rule 3), and a run recorded before them answers `None`, never 0: `test_pv_links_merged_and_rows_withdrawn`.

The fakes answer as the real stores do (rule 15): the recipes' listing is the reader's own unit's, the graph's counts are given per
reader as the conformance suite shows the real store answers, and the dataset gate is the real one (`require_studio_dataset`).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from services.api.app import app
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.recipe_runs import RecipeRun

from ontology.handling import load_uk_le_scheme
from schemas.domain import Handling, Principal
from schemas.ingest import StudioRecipeDraft, StudioRecipeStatus

DATASET = "ds-prison"
SOUTH_DATASET = "ds-south"
NOW = datetime.now(UTC).replace(microsecond=0)
OFFICIAL = Handling(classification="OFFICIAL", handling_code="P", originator="north", owning_unit="north")
SECRET = Handling(classification="SECRET", handling_code="P", originator="north", owning_unit="north")

PEOPLE = {
    "eng": Principal(id="eng", clearance="OFFICIAL", org_unit="north", roles=["data_engineer"]),
    "ana": Principal(id="ana", clearance="OFFICIAL", org_unit="north", roles=["analyst"]),
    "sue": Principal(id="sue", clearance="OFFICIAL", org_unit="south", roles=["data_engineer"]),
}


def _recipe(rid: str, label: str, unit: str = "north") -> StudioRecipeDraft:
    return StudioRecipeDraft(  # type: ignore[call-arg]
        recipe_id=rid, version=1, status=StudioRecipeStatus.PUBLISHED, label=label, owning_unit=unit, created_by="maker",
        created_at=NOW, ready_for_profile=True, dataset_id=DATASET, source_location=f"{rid}.csv",
        handling={"classification": "OFFICIAL", "handling_code": "P", "owning_unit": unit, "originator": unit},
    )  # fmt: skip


def _run(rid: str, load: str | None, started: datetime, source: Handling = OFFICIAL, **counts: int | None) -> RecipeRun:
    return RecipeRun(
        run_id=f"run-{rid}-{load}-{started.isoformat()}", recipe_id=rid, recipe_version=1, investigation_id=DATASET,
        trigger="schedule", slot=None, run_as="eng", source=source, started_at=started, finished_at=started + timedelta(minutes=5),
        outcome="succeeded", rows_read=10, nodes_created=counts.get("created", 3), nodes_referenced=0, edges_created=1,
        rows_rejected=0, rows_held=0, load_id=load, failure=None,
        links_merged=counts.get("merged"), rows_withdrawn=counts.get("withdrawn"),
    )  # fmt: skip


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]


class _Recipes:
    """`StudioRecipeStore.list_all`: the reader's own unit's pipelines, as the real listing answers."""

    def __init__(self) -> None:
        self.rows = [_recipe("p-visits", "Visit bookings"), _recipe("p-calls", "PIN phone calls"), _recipe("p-south", "South's feed", "south")]

    async def list_all(self, principal: Principal) -> list[StudioRecipeDraft]:
        return [r for r in self.rows if r.owning_unit == principal.org_unit]


class _Runs:
    def __init__(self) -> None:
        self.asked: list[tuple[str, datetime | None]] = []
        self.runs = [
            _run("p-visits", "L-visits-2", NOW - timedelta(days=1), merged=2, withdrawn=7),
            _run("p-calls", "L-calls-1", NOW - timedelta(days=2), source=SECRET, merged=1, withdrawn=4),
            _run("p-south", "L-south-1", NOW - timedelta(days=3)),
            _run("p-visits", "L-visits-1", NOW - timedelta(days=40)),
        ]

    async def of_dataset(self, dataset_id: str, *, since: datetime | None) -> list[RecipeRun]:
        self.asked.append((dataset_id, since))
        return [r for r in self.runs if r.investigation_id == dataset_id and (since is None or r.started_at >= since)]


class _Graph:
    """The graph's counts as the real store answers them for each reader (the conformance suite's `dataset_items_by_load`)."""

    def __init__(self) -> None:
        self.asked: list[tuple[str, str]] = []

    async def dataset_items_by_load(self, dataset_id: str, principal: Principal) -> dict[str | None, int]:
        self.asked.append((dataset_id, principal.id))
        return {"L-visits-1:s1": 3, "L-visits-2:s1": 2, "L-calls-1:s1": 4, "L-south-1:s1": 6, "promotion-p1": 5, None: 1}


class _Cases:
    """`InvestigationStore` for `get_principal`: these readers hold no case (Load data asks none, R102)."""

    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return []


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **kw: Any) -> None:
        self.entries.append(kw)


@pytest.fixture
async def world(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    datasets.add(Dataset(id=DATASET, name="Prison Intelligence", owning_unit="north", created_at=NOW, created_by="seed"))
    datasets.add(Dataset(id=SOUTH_DATASET, name="South's", owning_unit="south", created_at=NOW, created_by="seed"))
    graph, runs, audit = _Graph(), _Runs(), _Audit()
    state = {
        "principal_resolver": _Resolver(), "investigations": _Cases(), "datasets": datasets, "studio_recipes": _Recipes(), "recipe_runs": runs, "graph": graph,
        "audit": audit, "handling_scheme": load_uk_le_scheme(),
    }  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://conduit") as client:
        yield SimpleNamespace(client=client, graph=graph, runs=runs, audit=audit)


async def _get(world: SimpleNamespace, who: str, dataset: str = DATASET, period: str = "30d") -> httpx.Response:
    return await world.client.get(f"/v1/datasets/{dataset}/provenance", params={"period": period}, headers={"Authorization": f"Bearer {who}"})


async def test_pv1_items_by_source(world: SimpleNamespace) -> None:
    answer = await _get(world, "eng")
    assert answer.status_code == 200, answer.text
    body = answer.json()
    rows = [(s["kind"], s["name"], s["items"]) for s in body["sources"]]
    assert rows == [
        ("pipeline", "Visit bookings", 5),
        ("pipeline", "PIN phone calls", 4),
        ("merged", None, 5),
        ("other", None, 6),
        ("none", None, 1),
    ]
    assert body["total_items"] == 21
    visits = body["sources"][0]
    assert visits["last_loaded"].startswith((NOW - timedelta(days=1) + timedelta(minutes=5)).isoformat()[:16])
    assert "South's feed" not in answer.text and "p-south" not in answer.text and "L-south" not in answer.text


async def test_pv2_the_runs_of_the_period(world: SimpleNamespace) -> None:
    body = (await _get(world, "eng", period="30d")).json()
    assert [r["pipeline"] for r in body["runs"]] == ["Visit bookings", "PIN phone calls"]
    calls = body["runs"][1]["run"]
    assert calls["withheld"] is True and calls["nodes_created"] is None
    assert body["runs"][0]["run"]["nodes_created"] == 3
    every = (await _get(world, "eng", period="all")).json()
    assert [r["pipeline"] for r in every["runs"]] == ["Visit bookings", "PIN phone calls", "Visit bookings"]
    assert (await _get(world, "eng", period="nonsense")).status_code == 422


async def test_pv3_access(world: SimpleNamespace) -> None:
    refused = await _get(world, "ana")
    assert refused.status_code == 403
    assert refused.json()["detail"] == {"error": "right_required", "right": "edit_pipelines"}
    theirs = await _get(world, "sue")
    nowhere = await _get(world, "eng", dataset="ds-never-made")
    assert theirs.status_code == nowhere.status_code == 404
    assert theirs.content == nowhere.content
    assert world.graph.asked == [] and world.runs.asked == []
    await _get(world, "eng")
    assert world.graph.asked == [(DATASET, "eng")]
    assert [e["action"] for e in world.audit.entries] == ["read_dataset_provenance"]


async def test_pv_links_merged_and_rows_withdrawn(world: SimpleNamespace) -> None:
    body = (await _get(world, "eng", period="all")).json()
    visits, calls, older = (r["run"] for r in body["runs"])
    assert (visits["links_merged"], visits["rows_withdrawn"]) == (2, 7)
    # Rule 3: withheld with the run's other counts where the reader may not view the source.
    assert calls["withheld"] is True and (calls["links_merged"], calls["rows_withdrawn"]) == (None, None)
    # A run recorded before the two: not recorded, never 0.
    assert (older["links_merged"], older["rows_withdrawn"]) == (None, None)
