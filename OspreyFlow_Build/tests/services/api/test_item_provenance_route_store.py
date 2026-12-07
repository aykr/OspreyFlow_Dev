"""`GET /v1/investigations/{case}/nodes/{node}/provenance` at the route, on the real stores (FC4; the
conductor's ruling C-2135; ADR-112 Amendment 15; rules 2, 3, 4, 5 and 7): where one item came from,
for its Provenance page (`apps/pages/server/itemProvenance.ts`).

The graph is the real ArcadeDB adapter, where the access step lives: the item, its resolution's
other members and its merge's originals are read through it as the reader. The case's history, the
run ledger and the pipelines are the real Postgres stores, each in a schema of its own. The case's
working set is the test's `FakeWorkingSetStore`, which answers `held_among` by id alone, as the Valkey
store does. The cases are a fixture that refuses as `InvestigationStore` does: a case the reader holds
no level in is not listed and not opened.

What it proves:
- an item the reader may see reads whole: its state and first seen; its facts, each from the item's
  own sources (sources are stored per item, not per fact); the pipeline that loaded it, by name, and
  its run's times; the steps of this case's history at which it came onto the canvas or left it; and
  the other cases the reader can open that hold it, by name;
- rule 5: a model-made item says it stays inferred until a person confirms it;
- rule 3: an item above the reader or in data they may not read is the same 404 as one not there;
  a member of its cluster they may not see, or a pipeline of another unit, leaves nothing behind;
- ADR-112 Amendment 15: a case the reader cannot open that holds the item changes the answer by not
  one byte; past the cap, the cases are cut and said to be cut (rule 2), never counted;
- the case's gate and the right: `investigate` first (403), then the case at Viewer (404).

Run where the stores are given: the Conduit's store-backed job.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import (
    app,
    get_audit,
    get_graph,
    get_history,
    get_investigations,
    get_principal,
    get_recipe_runs,
    get_studio_recipes,
    get_working_set,
)
from services.api.config import PostgresConfig
from services.api.history import InvestigationHistoryStore
from services.api.investigations import AccessLevel, Investigation, InvestigationNotFoundError
from services.api.recipe_runs import RecipeRunStore
from services.api.studio_recipes import StudioRecipeStore
from services.api.working_set.service import WorkingSetService

from adapters.graph_arcadedb.testing import arcadedb_adapter
from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from ontology.loader import load_default_ontology
from schemas.domain import (
    SAME_AS,
    AuditStub,
    EdgeWrite,
    Handling,
    Node,
    NodeWrite,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
)

from .test_link_ends_route import Audit
from .working_set.fakes import FakeWorkingSetStore

pytestmark = pytest.mark.store

ONTOLOGY = load_default_ontology()
SCHEME = load_uk_le_scheme()
WHEN = datetime(2026, 3, 3, tzinfo=UTC)
CASE, OTHER, SHUT, IDLE = "c-quay", "c-review", "c-shut", "c-idle"
HERE, ELSEWHERE = "ds-harbour", "ds-elsewhere"
UNIT, FOREIGN_UNIT = "unit-1", "unit-9"

READER = Principal(
    id="analyst-1", clearance="OFFICIAL", org_unit=UNIT, roles=["analyst"], datasets=[HERE]
)
NO_RIGHT = READER.model_copy(update={"id": "viewer-1", "roles": ["reports_viewer"]})
#: Holds no level in `CASE`: the cases fixture refuses them.
STRANGER = READER.model_copy(update={"id": "analyst-9"})
LOADER = Principal(id="loader-1", clearance="SECRET", org_unit=UNIT, datasets=None)
FOREIGN_LOADER = LOADER.model_copy(update={"id": "loader-9", "org_unit": FOREIGN_UNIT})

CRANE, TWIN, GHOST, STRAY, MODEL_MADE = "n-crane", "n-twin", "n-ghost", "n-stray", "n-guess"
LOAD, FOREIGN_LOAD = "load-harbour-1", "load-foreign-1"
PIPELINE, FOREIGN_PIPELINE = "Harbour log loader", "Another unit's loader"


@dataclass
class World:
    graph: Any
    history: InvestigationHistoryStore
    runs: RecipeRunStore
    recipes: StudioRecipeStore
    working: FakeWorkingSetStore
    cases: Cases
    pool: asyncpg.Pool


class Cases:
    """The cases, as `InvestigationStore` answers them: `CASE`, `OTHER` and `IDLE` the reader opens
    at Viewer; `SHUT` they hold no level in, so it is neither listed nor opened; `STRANGER` holds no
    level in any. Any other id is not a case."""

    NAMES = {
        CASE: "Harbour inquiry",
        OTHER: "Quay review",
        SHUT: "Sealed inquiry",
        IDLE: "Idle case",
    }

    def __init__(self, cases: list[str]) -> None:
        self.cases = cases

    def _case(self, investigation_id: str) -> Investigation:
        return Investigation(
            id=investigation_id,
            name=self.NAMES[investigation_id],
            created_at=WHEN,
            created_by="alice",
            owning_unit=UNIT,
        )

    def _opens(self, investigation_id: str, principal: Principal) -> bool:
        return (
            investigation_id in self.cases
            and investigation_id != SHUT
            and principal.id != STRANGER.id
            and principal.org_unit == UNIT
        )

    async def get(self, investigation_id: str) -> Investigation:
        if investigation_id not in self.cases:
            raise InvestigationNotFoundError(investigation_id)
        return self._case(investigation_id)

    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: AccessLevel
    ) -> Investigation:
        if not self._opens(investigation_id, principal):
            raise InvestigationNotFoundError(investigation_id)
        return self._case(investigation_id)

    async def list_for(self, principal: Principal) -> list[tuple[Investigation, AccessLevel]]:
        return [
            (self._case(c), AccessLevel.VIEWER) for c in self.cases if self._opens(c, principal)
        ]


def _handling(classification: str = "OFFICIAL") -> Handling:
    return Handling(
        classification=classification, handling_code="P", originator=UNIT, owning_unit=UNIT
    )


def _person(
    node_id: str,
    name: str,
    *,
    classification: str = "OFFICIAL",
    dataset: str = HERE,
    state: ProvenanceState = ProvenanceState.ASSERTED,
    load_id: str | None = LOAD,
    recipe_id: str | None = None,
    **provenance: Any,
) -> NodeWrite:
    return NodeWrite(
        id=node_id,
        type="Person",
        properties={"family_name": name, "given_names": "Ada"},
        provenance=Provenance(
            state=state,
            sources=[
                SourceRef(
                    document_id="doc-log", locator="row 12", excerpt_hash="a" * 64, load_id=load_id
                )
            ],
            first_seen=WHEN,
            **provenance,
        ),
        handling=_handling(classification),
        created_by="loader-1",
        created_at=WHEN,
        load_id=load_id,
        recipe_id=recipe_id,
        recipe_version=1 if recipe_id else None,
        datasets=[dataset],
    )


def _stub(node_id: str) -> Node:
    """The working set's copy of an item: its id is all `held_among` reads."""
    return Node(
        id=node_id,
        type="Person",
        properties={},
        provenance=Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[SourceRef(document_id="doc-log", locator="row 12", excerpt_hash="a" * 64)],
            first_seen=WHEN,
        ),
        handling=_handling(),
        audit=AuditStub(created_at=WHEN, created_by="loader-1"),
        datasets=[HERE],
    )


@asynccontextmanager
async def stores(cases: list[str]) -> AsyncIterator[World]:
    """A fresh ArcadeDB database, and the Postgres stores in a schema of their own."""
    base = PostgresConfig.from_env().dsn
    schema = f"item_provenance_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    history = await InvestigationHistoryStore.connect(dsn)
    runs = await RecipeRunStore.connect(dsn)
    recipes = await StudioRecipeStore.connect(dsn)
    pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=2)
    try:
        async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
            yield World(graph, history, runs, recipes, FakeWorkingSetStore(), Cases(cases), pool)
    finally:
        for store in (history, runs, recipes):
            await store.close()
        await pool.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def _pipeline(world: World, owner: Principal, label: str, load_id: str) -> str:
    """A pipeline of `owner`'s unit, and one finished run of it in `CASE` that wrote `load_id`. The
    run's load is set as the ledger's `finish` sets it."""
    draft = await world.recipes.create_draft(
        owner,
        label=label,
        connector_profile="file",
        source_location=None,
        handling={"classification": "OFFICIAL", "handling_code": "P"},
        legal_basis=None,
    )
    run_id = await world.runs.start(
        recipe_id=draft.recipe_id,
        recipe_version=draft.version,
        investigation_id=CASE,
        trigger="manual",
        slot=None,
        run_as=owner.id,
        source=_handling(),
        now=datetime(2026, 3, 2, 6, 0, tzinfo=UTC),
    )
    async with world.pool.acquire() as conn:
        await conn.execute(
            "UPDATE recipe_runs SET outcome = 'succeeded', finished_at = $2, load_id = $3 "
            "WHERE run_id = $1",
            run_id if isinstance(run_id, str) else run_id.run_id,
            datetime(2026, 3, 2, 6, 5, tzinfo=UTC),
            load_id,
        )
    return draft.recipe_id


def _same_as(a: str, b: str, *, classification: str | None = None) -> EdgeWrite:
    """A resolution link, above the reader where it touches the ghost."""
    return EdgeWrite(
        id=f"e-{a}-{b}",
        type=SAME_AS,
        source=a,
        target=b,
        properties={"score": 0.97},
        provenance=Provenance(
            state=ProvenanceState.INFERRED,
            sources=[SourceRef(document_id="splink-run-1", locator="pair", excerpt_hash="c" * 64)],
            first_seen=WHEN,
        ),
        handling=_handling(classification or ("SECRET" if GHOST in (a, b) else "OFFICIAL")),
        created_by="splink",
        created_at=WHEN,
        datasets=[HERE],
    )


async def seed(
    world: World, *, holders: dict[str, list[str]], same_as: list[tuple[str, str]]
) -> None:
    """The world: the items, the pipelines that loaded them, this case's history (the crane seeded,
    the brief edited, the crane removed, then expanded back), and which cases hold which items."""
    recipe = await _pipeline(world, LOADER, PIPELINE, LOAD)
    foreign = await _pipeline(world, FOREIGN_LOADER, FOREIGN_PIPELINE, FOREIGN_LOAD)
    items = [
        _person(CRANE, "Crane", recipe_id=recipe),
        _person(TWIN, "Crane-Twin", recipe_id=recipe),
        _person(GHOST, "Ghost", classification="SECRET", recipe_id=recipe),
        _person(STRAY, "Stray", dataset=ELSEWHERE, recipe_id=recipe),
        _person(
            MODEL_MADE,
            "Guess",
            state=ProvenanceState.INFERRED,
            load_id=FOREIGN_LOAD,
            recipe_id=foreign,
            extracted_by="model-x",
            extraction_confidence=0.62,
        ),
    ]
    links = [_same_as(a, b) for a, b in same_as]
    tx = await world.graph.begin_transaction()
    await world.graph.upsert_nodes(items, tx)
    if links:
        await world.graph.upsert_edges(links, tx)
    await world.graph.commit_transaction(tx)
    for case, held in holders.items():
        await world.working.add_nodes(case, [_stub(n) for n in held])
    crane = (await world.graph.get_nodes([CRANE], LOADER))[0]
    for seq, (label, nodes) in enumerate(
        [("Seeded", [crane]), ("Removed", []), ("Expanded", [crane])], start=1
    ):
        await world.history.record_step(
            CASE, seq=seq, label=label, created_by=LOADER.id, nodes=nodes, edges=[]
        )


async def ask(
    world: World, principal: Principal = READER, *, node: str = CRANE, case: str = CASE
) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_investigations] = lambda: world.cases
    app.dependency_overrides[get_audit] = Audit
    app.dependency_overrides[get_graph] = lambda: world.graph
    app.dependency_overrides[get_history] = lambda: world.history
    app.dependency_overrides[get_recipe_runs] = lambda: world.runs
    app.dependency_overrides[get_studio_recipes] = lambda: world.recipes
    app.dependency_overrides[get_working_set] = lambda: WorkingSetService(
        world.graph, world.working, SCHEME
    )
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.get(f"/v1/investigations/{case}/nodes/{node}/provenance")
    finally:
        app.dependency_overrides.clear()


async def _ids(world: World) -> dict[str, str]:
    """The pipeline's id and its run's id, as the stores hold them: neither may reach the answer."""
    async with world.pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT recipe_id, run_id FROM recipe_runs WHERE load_id = $1", LOAD
        )
    return {"recipe": str(row["recipe_id"]), "run": str(row["run_id"])}


HOLDERS = {CASE: [CRANE, TWIN, MODEL_MADE], OTHER: [CRANE], IDLE: [TWIN]}


async def answer_in_a_world(
    principal: Principal = READER,
    *,
    cases: list[str] | None = None,
    holders: dict[str, list[str]] | None = None,
    same_as: list[tuple[str, str]] | None = None,
    node: str = CRANE,
) -> httpx.Response:
    async with stores(cases or [CASE, OTHER, IDLE]) as world:
        await seed(world, holders=holders or HOLDERS, same_as=same_as or [])
        return await ask(world, principal, node=node)


# What a reader may read.


async def test_an_items_provenance_reads_whole() -> None:
    async with stores([CASE, OTHER, IDLE]) as world:
        await seed(world, holders=HOLDERS, same_as=[])
        got = await ask(world)
        world_ids = await _ids(world)
    assert got.status_code == 200, got.text
    body = got.json()
    assert body["node"] == {"id": CRANE, "label": "Ada Crane", "entity_type": "Person"}
    assert (body["state"], body["stays_inferred"], body["drawn"]) == ("asserted", False, False)
    assert body["first_seen"].startswith("2026-03-03")
    # Sources are kept per item: each fact is from the item's own sources, said once for them all.
    assert body["facts"] == [
        {"name": "family_name", "value": "Crane"},
        {"name": "given_names", "value": "Ada"},
    ]
    assert body["sources_per_item"] is True
    assert body["loaded"] == {
        "pipeline": PIPELINE,
        "run_started_at": "2026-03-02T06:00:00Z",
        "run_finished_at": "2026-03-02T06:05:00Z",
    }
    assert [(s["label"], s["change"]) for s in body["in_this_case"]] == [
        ("Seeded", "added"),
        ("Removed", "removed"),
        ("Expanded", "added"),
    ]
    assert body["other_cases"] == [{"name": "Quay review"}]
    assert body["other_cases_limited"] is False
    assert body["cluster"] is None
    # S2 (the review of the reds): the answer's keys exactly, so no count of any kind can appear.
    assert set(body) == {
        "node",
        "state",
        "stays_inferred",
        "extracted_by",
        "extraction_confidence",
        "first_seen",
        "last_confirmed",
        "drawn",
        "sources_withheld",
        "sources_per_item",
        "facts",
        "loaded",
        "cluster",
        "in_this_case",
        "other_cases",
        "other_cases_limited",
    }
    assert set(body["loaded"]) == {"pipeline", "run_started_at", "run_finished_at"}
    assert all(set(step) == {"label", "created_at", "change"} for step in body["in_this_case"])
    assert all(set(case) == {"name"} for case in body["other_cases"])
    # S1, rule 7 by value: no recipe, run or load id, and none of the source's document id, locator or
    # excerpt hash (documents are shown by title through the documents route alone).
    for raw in (world_ids["recipe"], world_ids["run"], LOAD, "doc-log", "row 12", "a" * 64):
        assert raw not in got.text, raw


async def test_a_model_made_item_stays_inferred_until_a_person_confirms_it() -> None:
    """Rule 5."""
    got = await answer_in_a_world(node=MODEL_MADE)
    assert got.status_code == 200, got.text
    body = got.json()
    assert (body["state"], body["stays_inferred"]) == ("inferred", True)
    assert (body["extracted_by"], body["extraction_confidence"]) == ("model-x", 0.62)


async def test_another_units_pipeline_is_not_said_to_exist() -> None:
    """M3 (the review of the reds): the item another unit's pipeline loaded is answered byte for byte as
    the same item with no run on record: the foreign run's row is taken out between two asks."""
    async with stores([CASE, OTHER, IDLE]) as world:
        await seed(world, holders=HOLDERS, same_as=[])
        foreign = await ask(world, node=MODEL_MADE)
        async with world.pool.acquire() as conn:
            await conn.execute("DELETE FROM recipe_runs WHERE load_id = $1", FOREIGN_LOAD)
        no_run = await ask(world, node=MODEL_MADE)
    assert foreign.status_code == 200, foreign.text
    assert (no_run.status_code, no_run.content) == (foreign.status_code, foreign.content)
    assert foreign.json()["loaded"] is None
    assert FOREIGN_PIPELINE not in foreign.text


async def test_a_cluster_names_only_the_members_the_reader_may_see() -> None:
    """The crane is the same as its twin; then also as a person above the reader. Asked again in the
    same world, the hidden link leaves the answer exactly as it was."""
    async with stores([CASE, OTHER, IDLE]) as world:
        await seed(world, holders=HOLDERS, same_as=[(CRANE, TWIN)])
        seen = await ask(world)
        assert seen.status_code == 200, seen.text
        assert [m["label"] for m in seen.json()["cluster"]["members"]] == ["Ada Crane-Twin"]
        await world.working.add_nodes(CASE, [_stub(GHOST)])
        tx = await world.graph.begin_transaction()
        await world.graph.upsert_edges([_same_as(CRANE, GHOST)], tx)
        await world.graph.commit_transaction(tx)
        hidden = await ask(world)
    assert (hidden.status_code, hidden.content) == (seen.status_code, seen.content)
    assert "Ghost" not in hidden.text


async def test_a_same_as_link_above_the_reader_joins_nothing() -> None:
    """M2 (the review of the reds): the twin is visible, the link that says it is the same as the crane
    is SECRET. The crane is in no cluster of the reader's, and the answer is byte for byte the one with
    no such link: collapsed by the links the adapter gives the reader, never by a member list."""
    async with stores([CASE, OTHER, IDLE]) as world:
        await seed(world, holders=HOLDERS, same_as=[])
        without = await ask(world)
        tx = await world.graph.begin_transaction()
        await world.graph.upsert_edges([_same_as(CRANE, TWIN, classification="SECRET")], tx)
        await world.graph.commit_transaction(tx)
        hidden = await ask(world)
    assert without.status_code == 200, without.text
    assert without.json()["cluster"] is None
    assert (hidden.status_code, hidden.content) == (without.status_code, without.content)
    assert "Crane-Twin" not in hidden.text


# ADR-112 Amendment 15: the cross-case read.


async def test_a_case_the_reader_cannot_open_changes_the_answer_by_not_one_byte() -> None:
    """The conductor's extra red: a case the reader cannot open, holding the same item, added to the
    same world between two asks, changes the answer by not one byte."""
    async with stores([CASE, OTHER, IDLE]) as world:
        await seed(world, holders=HOLDERS, same_as=[])
        without = await ask(world)
        world.cases.cases.append(SHUT)
        await world.working.add_nodes(SHUT, [_stub(CRANE)])
        holding = await ask(world)
    assert without.status_code == 200, without.text
    assert (holding.status_code, holding.content) == (without.status_code, without.content)
    assert "Sealed" not in holding.text


async def test_past_the_cap_the_other_cases_are_cut_and_said_to_be_cut_never_counted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import services.api.item_provenance as module

    monkeypatch.setattr(module, "OTHER_CASES_MOST", 1)
    got = await answer_in_a_world(holders={**HOLDERS, IDLE: [CRANE, TWIN]})
    assert got.status_code == 200, got.text
    body = got.json()
    assert len(body["other_cases"]) == 1
    assert body["other_cases_limited"] is True


async def test_a_hidden_holder_is_never_counted_against_the_cap(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """M1 (the review of the reds): at a cap of one, the case the reader may open and one they may not
    both hold the item. The reader's cases are filtered before the cut: the one they may open is named,
    nothing is said to be cut, and the answer is byte for byte the one with no such case."""
    import services.api.item_provenance as module

    monkeypatch.setattr(module, "OTHER_CASES_MOST", 1)
    async with stores([CASE, OTHER, IDLE]) as world:
        await seed(world, holders=HOLDERS, same_as=[])
        without = await ask(world)
        world.cases.cases.insert(1, SHUT)
        await world.working.add_nodes(SHUT, [_stub(CRANE)])
        holding = await ask(world)
    assert without.status_code == 200, without.text
    assert (without.json()["other_cases"], without.json()["other_cases_limited"]) == (
        [{"name": "Quay review"}],
        False,
    )
    assert (holding.status_code, holding.content) == (without.status_code, without.content)


# Rule 3: hidden reads as never there.


async def test_an_item_the_reader_may_not_see_is_the_same_404_as_one_not_there() -> None:
    async with stores([CASE, OTHER, IDLE]) as world:
        await seed(world, holders=HOLDERS, same_as=[])
        missing = await ask(world, node="n-nowhere")
        assert missing.status_code == 404, missing.text
        for node in (GHOST, STRAY):
            got = await ask(world, node=node)
            assert (got.status_code, got.content) == (missing.status_code, missing.content), node


# The case's gate and the right.


async def test_the_case_gate_and_the_right() -> None:
    async with stores([CASE, OTHER, IDLE]) as world:
        await seed(world, holders=HOLDERS, same_as=[])
        refused = await ask(world, STRANGER)
        nowhere = await ask(world, case="no-such-case")
        assert refused.status_code == 404
        assert (refused.status_code, refused.content) == (nowhere.status_code, nowhere.content)
        no_right = await ask(world, NO_RIGHT)
        assert no_right.status_code == 403
        assert no_right.json()["detail"] == {"error": "right_required", "right": "investigate"}
        elsewhere = await ask(world, NO_RIGHT, case="no-such-case")
        assert (elsewhere.status_code, elsewhere.content) == (403, no_right.content)
