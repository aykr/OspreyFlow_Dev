"""One item's provenance (FC4; the conductor's ruling C-2135; ADR-112 Amendment 15): where it came
from, for its Provenance page, read as the caller in one case.

Rule 3: the item is read through the graph adapter's access step (`GraphPort.get_nodes`), so an
item the caller may not see and one that is not there are one `ItemNotFoundError`, one 404. Every
other part is narrowed to what the caller may see before anything of it is said: the other members
of its cluster as the caller's own canvas is given them (`WorkingSetService.cluster_of`); the
pipeline that loaded it, named only where the caller may open it (`StudioRecipeStore.list_all`,
which reads as them), else absent as for no run on record; the case's history, read for this one
item's membership alone (`InvestigationHistoryStore.steps_holding`); and the other cases that hold
it, only among the cases the caller may open (`InvestigationStore.list_for`), by name, never a count
of any other (ADR-112 Amendment 15, decision 2), cut at `OTHER_CASES_MOST` and said to be cut
(rule 2).

Rule 5: a model-made item says it stays inferred until a person confirms it (`stays_inferred`).
Rule 7: no load, recipe, run or source id is sent; the pipeline is named, never numbered.

Sources are stored per item, not per fact (`Provenance.sources`; `Node.properties` is a plain
dict), so each fact is said to come from the item's own sources (`sources_per_item`), as stored.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Protocol

from pydantic import BaseModel
from services.api.dossier import ItemNotFoundError, ItemRef
from services.api.evidence_brief import display_name

from ontology.handling import sources_within_case
from ports.graph import GraphPort
from schemas.domain import NodeId, Principal, ProvenanceState

#: At most this many of the caller's other cases are named (rule 2: past it,
#: `other_cases_limited`).
OTHER_CASES_MOST = 50


class ProvenanceFact(BaseModel):
    name: str
    value: Any


class ProvenanceLoad(BaseModel):
    """The pipeline that loaded the item, by name, and its run's times. Absent (`loaded` is `None`)
    where no run is on record and where the caller may not open the pipeline alike, so another
    unit's pipeline is not said to exist."""

    pipeline: str | None
    run_started_at: datetime | None
    run_finished_at: datetime | None


class ProvenanceCluster(BaseModel):
    """The other members of the item's cluster the caller may see, as their canvas collapses
    them."""

    members: list[ItemRef]


class ProvenanceStep(BaseModel):
    """A step of this case's history at which the item came onto the canvas or left it."""

    label: str
    created_at: datetime
    change: Literal["added", "removed"]


class OtherCase(BaseModel):
    name: str


class ItemProvenance(BaseModel):
    """`GET /v1/investigations/{id}/nodes/{node_id}/provenance` (FC4; ADR-112 Amendment 15)."""

    node: ItemRef
    state: ProvenanceState
    #: Rule 5: a model's item stays inferred until a person confirms it.
    stays_inferred: bool
    extracted_by: str | None
    extraction_confidence: float | None
    first_seen: datetime
    #: When a person confirmed it; who is an account id, not said (rule 7).
    last_confirmed: datetime | None
    drawn: bool
    #: The item's sources are in data the case does not read: none of them is said.
    sources_withheld: bool
    #: Always true: sources are stored per item, so each fact comes from the item's own sources.
    sources_per_item: bool
    facts: list[ProvenanceFact]
    loaded: ProvenanceLoad | None
    cluster: ProvenanceCluster | None
    in_this_case: list[ProvenanceStep]
    other_cases: list[OtherCase]
    other_cases_limited: bool


class _Cases(Protocol):
    async def list_for(self, principal: Principal) -> list[tuple[Any, Any]]: ...


class _History(Protocol):
    async def steps_holding(
        self, investigation_id: str, node_id: str
    ) -> list[tuple[str, datetime, bool]]: ...


class _Runs(Protocol):
    async def run_of_load(self, load_id: str) -> tuple[str, datetime, datetime | None] | None: ...


class _Recipes(Protocol):
    async def list_all(self, principal: Principal) -> list[Any]: ...


class _WorkingSet(Protocol):
    async def cluster_of(
        self, investigation_id: str, principal: Principal, node_id: NodeId
    ) -> list[NodeId]: ...

    async def canvas_stores_item(self, investigation_id: str, node_id: NodeId) -> bool: ...


async def _loaded(
    load_id: str | None, runs: _Runs, recipes: _Recipes, principal: Principal
) -> ProvenanceLoad | None:
    if load_id is None:
        return None
    run = await runs.run_of_load(load_id)
    if run is None:
        return None
    recipe_id, started, finished = run
    opened = {r.recipe_id: r for r in await recipes.list_all(principal)}
    if recipe_id not in opened:
        # Another unit's pipeline is not said to exist (the review of the reds, M3): answered as no
        # run on record.
        return None
    return ProvenanceLoad(
        pipeline=opened[recipe_id].label, run_started_at=started, run_finished_at=finished
    )


def _changes(steps: list[tuple[str, datetime, bool]]) -> list[ProvenanceStep]:
    """The steps at which the item's membership of the canvas changed, from none before the
    first."""
    out: list[ProvenanceStep] = []
    was = False
    for label, at, held in steps:
        if held != was:
            out.append(
                ProvenanceStep(label=label, created_at=at, change="added" if held else "removed")
            )
            was = held
    return out


async def item_provenance(
    *,
    investigation_id: str,
    node_id: str,
    principal: Principal,
    graph: GraphPort,
    working_set: _WorkingSet,
    history: _History,
    runs: _Runs,
    recipes: _Recipes,
    cases: _Cases,
) -> ItemProvenance:
    found = await graph.get_nodes([node_id], principal)
    item = next((n for n in found if n.id == node_id), None)
    if item is None:
        raise ItemNotFoundError(node_id)
    provenance = item.provenance
    withheld = provenance.sources_withheld or not sources_within_case(item.datasets, principal)
    # The cluster, as the caller's canvas collapses it: names only of members they may see.
    members = await working_set.cluster_of(investigation_id, principal, item.id)
    cluster = None
    if members:
        seen = await graph.get_nodes(members, principal)
        refs = [ItemRef(id=n.id, label=display_name(n), entity_type=n.type) for n in seen]
        refs.sort(key=lambda r: (r.label, r.id))
        if refs:
            # Only the members: a manual link's or split's own record names ids, some perhaps of
            # items the caller may not see, so neither is said.
            cluster = ProvenanceCluster(members=refs)
    # ADR-112 Amendment 15, decision 2: among the cases the caller may open, those that hold the
    # item; the cut is counted against those alone.
    others: list[OtherCase] = []
    limited = False
    for case, _level in await cases.list_for(principal):
        if case.id == investigation_id:
            continue
        if not await working_set.canvas_stores_item(case.id, item.id):
            continue
        if len(others) == OTHER_CASES_MOST:
            limited = True
            break
        others.append(OtherCase(name=case.name))
    return ItemProvenance(
        node=ItemRef(id=item.id, label=display_name(item), entity_type=item.type),
        state=provenance.state,
        stays_inferred=provenance.state == ProvenanceState.INFERRED,
        extracted_by=provenance.extracted_by,
        extraction_confidence=provenance.extraction_confidence,
        first_seen=provenance.first_seen,
        last_confirmed=provenance.last_confirmed,
        drawn=provenance.drawn is not None,
        sources_withheld=withheld,
        sources_per_item=True,
        facts=[ProvenanceFact(name=k, value=v) for k, v in item.properties.items()],
        loaded=await _loaded(item.audit.load_id, runs, recipes, principal),
        cluster=cluster,
        in_this_case=_changes(await history.steps_holding(investigation_id, item.id)),
        other_cases=others,
        other_cases_limited=limited,
    )
