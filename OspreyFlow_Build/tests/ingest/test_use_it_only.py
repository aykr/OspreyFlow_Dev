"""IS4f: "use it only" in the engine (ADR-152 decision 11 row X4; ADR-140 Amendment 22 item 6). A
target item set to `on_match: reference_only` may refer only to an item that already exists: a row
whose reference finds nothing writes nothing, and is held for a person, with its reason, in the
held-rows store the rules already use (ADR-133). These cases run the engine as a load runs it
(`load_with_rules`, over `MergingGraph`, which refuses what the store refuses), with the store's
access filter on `find_node` (rule 15: the real `find_node` answers only what the principal may
read, `HiddenGraph` below does the same).

What a mistake would do, and the case that catches it:

- today's match-or-create left in place, so a miss makes a new item:
  `test_a_miss_under_use_it_only_creates_no_node` (X4's own test; red on the fall-through to
  create);
- a hit treated as anything but `reference`'s hit:
  `test_a_hit_uses_the_existing_node_and_holds_nothing`;
- a node the principal may not see told apart from a node that is not there (rule 3):
  `test_a_node_above_the_principals_clearance_is_held_exactly_as_a_miss`;
- part of a held row written (the person, the link): `test_a_held_row_writes_no_element_of_it`;
- a dry run writing a held row, or not saying it would hold:
  `test_a_dry_run_says_would_hold_and_holds_nothing`;
- a held row's key kept, so a later run of the same file skips it:
  `test_a_held_row_keeps_no_row_key`;
- holding with no store to hold in, the row dropped silently (rule 2):
  `test_a_hold_with_no_store_refuses_the_load_and_writes_nothing`;
- `reference_only` with no `match_on`, refused only at save:
  `test_use_it_only_without_match_on_is_refused_at_save_publish_and_run`;
- the match rule judging only `reference` (`recipe_rules.py`, the old `!= "reference"` left in
  place):
  `test_use_it_only_on_an_unindexed_property_is_refused`;
- the run report's held count shown where the reader may not see the counts, or not by item:
  `test_the_run_report_counts_the_held_rows_by_item_and_withholds_them`;
- the generated TypeScript without the third value:
  `test_the_generated_typescript_carries_the_third_value`.

Synthetic suppliers and their contacts only."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from services.api.load_records import report_view
from services.api.studio_publish import check_before_publish, load_with_rules
from services.ingest.engine import USE_IT_ONLY_RULE_ID, dry_run_recipe
from services.ingest.recipe_rules import RecipeRuleError, recipe_rule_violations

from adapters.media_objectstore.testing import InMemoryMediaStore
from ontology.handling import load_uk_le_scheme, principal_may_view
from ontology.loader import load_default_ontology
from schemas.domain import AuditStub, HeldRow, Node, Principal, ResolutionState
from schemas.ingest import LoadReport, Recipe, StudioRecipeDraft, StudioRecipeStatus
from tests.ingest.recipe_test_support import (  # noqa: F401 (the autouse fixture)
    MergingGraph,
    local_staging,
)

ONTOLOGY = load_default_ontology()
SCHEME = load_uk_le_scheme()
CASE = "case-suppliers"
LOADER = Principal(id="loader-1", clearance="OFFICIAL", org_unit="unit-1")
SEEDER = Principal(id="seeder-1", clearance="SECRET", org_unit="unit-1")
GENERATED = Path(__file__).resolve().parents[3] / "OspreyFlow_Core/packages/schemas/generated"

OFFICIAL = {
    "classification": "OFFICIAL",
    "handling_code": "P",
    "originator": "unit-1",
    "owning_unit": "unit-1",
}


class HiddenGraph(MergingGraph):
    """`MergingGraph` with the store's own access filter on `find_node` (rule 3): a node above the
    principal's clearance is not found, exactly as a node that is not there. A node found is a
    whole `Node`, as the port returns it."""

    async def find_node(self, entity_type: str, field: str, value: str, principal: Any) -> Any:
        for node in [*self.committed_nodes, *self.open_nodes]:
            if (
                node.type == entity_type
                and str(node.properties.get(field)) == value
                and principal_may_view(node.handling, principal, SCHEME)
            ):
                return Node(
                    id=node.id,
                    type=node.type,
                    properties=node.properties,
                    provenance=node.provenance,
                    handling=node.handling,
                    resolution=ResolutionState(),
                    audit=AuditStub(created_at=node.created_at, created_by=node.created_by,
                                    revision=1),  # fmt: skip
                )
        return None


class HeldStore:
    """The held-rows store's write, as `HeldRowStore.hold` takes it."""

    def __init__(self) -> None:
        self.rows: list[HeldRow] = []

    async def hold(self, rows: list[HeldRow]) -> None:
        self.rows.extend(rows)


def _supplier(on_match: str, *, match_on: str | None = "org_ref", bound: str = "org_ref",
              handling: dict[str, str] | None = None) -> dict[str, Any]:  # fmt: skip
    entity: dict[str, Any] = {
        "ref": "supplier",
        "pole_class": "organisation",
        "type": "Organisation",
        "on_match": on_match,
        "properties": {bound: {"field": "supplier_ref"}},
    }
    if match_on is not None:
        entity["match_on"] = match_on
    if handling is not None:
        entity["handling"] = handling
    return entity


def _recipe(on_match: str = "reference_only", *, contact: bool = True, **supplier: Any) -> Recipe:
    entities = [_supplier(on_match, **supplier)]
    edges: list[dict[str, Any]] = []
    if contact:
        entities.append(
            {
                "ref": "contact",
                "pole_class": "person",
                "type": "Person",
                "on_match": "create",
                "properties": {"family_name": {"field": "contact"}},
            }
        )
        edges.append({"type": "MEMBER_OF", "from": "contact", "to": "supplier"})
    return Recipe.model_validate(
        {
            "id": "supplier-contacts",
            "version": 3,
            "label": "Supplier contacts",
            "connector": {"profile": "csv"},
            "ontology_version": ONTOLOGY.version,
            "pack_versions": {},
            "defaults": {"provenance": {"state": "asserted"}, "handling": OFFICIAL},
            "row_template": {"entities": entities, "edges": edges},
        }
    )


def _row(supplier: str, contact: str = "Ashdown") -> dict[str, str]:
    return {"supplier_ref": supplier, "contact": contact}


async def _load(
    graph: MergingGraph,
    rows: list[dict[str, str]],
    *,
    recipe: Recipe | None = None,
    held: HeldStore | None = None,
    principal: Principal = LOADER,
    load_id: str = "load-1",
) -> LoadReport:
    report, _events, _skip = await load_with_rules(
        recipe or _recipe(),
        rows,
        principal,
        graph=graph,  # type: ignore[arg-type]
        ontology=ONTOLOGY,
        load_id=load_id,
        investigation_scope=CASE,
        source="supplier_contacts.csv",
        media=InMemoryMediaStore(),
        rules=None,
        scheme=SCHEME,
        held_store=held,  # type: ignore[arg-type]
    )
    return report


async def _seed(graph: MergingGraph, supplier: str, *, marking: str = "OFFICIAL") -> str:
    """A supplier already in the graph, at `marking`, written by a create load."""
    recipe = _recipe("create", contact=False, handling={**OFFICIAL, "classification": marking})
    await _load(graph, [_row(supplier)], recipe=recipe, principal=SEEDER, load_id="load-seed")
    (node,) = [n for n in graph.committed_nodes if n.properties.get("org_ref") == supplier]
    return node.id


async def test_a_miss_under_use_it_only_creates_no_node() -> None:
    graph, held = HiddenGraph(ONTOLOGY), HeldStore()

    report = await _load(graph, [_row("SUP-0042")], held=held)

    assert [n for n in graph.committed_nodes if n.type == "Organisation"] == [], (
        "a miss under use it only made a supplier"
    )
    assert graph.committed_edges == []
    (row,) = held.rows
    assert row.reason == (
        "No Organisation with org_ref AAA-#### was found; this pipeline uses it only."
    )
    assert row.rule_id == USE_IT_ONLY_RULE_ID
    assert (row.recipe_id, row.recipe_version, row.load_id) == ("supplier-contacts", 3, "load-1")
    # The run's scope is its dataset (WP-DS item 4), and the held row is the dataset's (item 3).
    assert (row.dataset_id, row.row_index, row.row) == (CASE, 0, _row("SUP-0042"))
    assert "investigation_id" not in row.model_dump(), "a held row names no case"
    assert row.handling.classification == "OFFICIAL", "held at its own row's marking"
    assert report.rows_held == 1
    assert report.held_by_item == {"supplier": 1}
    assert report.nodes_created == 0


async def test_a_held_row_writes_no_element_of_it() -> None:
    """The contact the row would make, and its link to the supplier, are the row's: none written."""
    graph, held = HiddenGraph(ONTOLOGY), HeldStore()
    await _seed(graph, "SUP-0001")

    report = await _load(graph, [_row("SUP-0001", "Ashdown"), _row("SUP-0042", "Brierley")],
                         held=held)  # fmt: skip

    people = [n.properties["family_name"] for n in graph.committed_nodes if n.type == "Person"]
    assert people == ["Ashdown"], "only the row whose supplier was found wrote its contact"
    assert len(graph.committed_edges) == 1
    assert [h.row_index for h in held.rows] == [1]
    assert report.nodes_created == 1 and report.nodes_referenced == 1


async def test_a_hit_uses_the_existing_node_and_holds_nothing() -> None:
    graph, held = HiddenGraph(ONTOLOGY), HeldStore()
    supplier = await _seed(graph, "SUP-0001")

    report = await _load(graph, [_row("SUP-0001")], held=held)

    assert held.rows == []
    assert report.rows_held == 0 and report.held_by_item == {}
    assert report.nodes_referenced == 1
    (edge,) = graph.committed_edges
    assert edge.target == supplier, "the contact is linked to the supplier already there"
    assert len([n for n in graph.committed_nodes if n.type == "Organisation"]) == 1


async def test_a_node_above_the_principals_clearance_is_held_exactly_as_a_miss() -> None:
    """Rule 3: a SECRET supplier the OFFICIAL loader may not see is a miss, and nothing in the
    reason, the row or the counts tells it apart from a supplier that does not exist."""
    hidden_graph, hidden_held = HiddenGraph(ONTOLOGY), HeldStore()
    await _seed(hidden_graph, "SUP-0007", marking="SECRET")
    absent_graph, absent_held = HiddenGraph(ONTOLOGY), HeldStore()

    hidden = await _load(hidden_graph, [_row("SUP-0007")], held=hidden_held)
    absent = await _load(absent_graph, [_row("SUP-0008")], held=absent_held)

    (h,) = hidden_held.rows
    (a,) = absent_held.rows
    assert h.reason == a.reason, "the reason for a hidden node is the reason for a missing one"
    for word in ("visible", "see", "clearance", "SECRET", "SUP-0007"):
        assert word not in h.reason
    assert (h.rule_id, h.handling) == (a.rule_id, a.handling)
    shown = {k: v for k, v in hidden.model_dump().items() if k not in ("load_id", "markings")}
    assert shown == {
        k: v for k, v in absent.model_dump().items() if k not in ("load_id", "markings")
    }
    assert not [n for n in hidden_graph.committed_nodes if n.type == "Person"]
    assert len([n for n in hidden_graph.committed_nodes if n.type == "Organisation"]) == 1


async def test_a_dry_run_says_would_hold_and_holds_nothing() -> None:
    graph = HiddenGraph(ONTOLOGY)
    await _seed(graph, "SUP-0001")
    before = list(graph.committed_nodes)

    result = await dry_run_recipe(
        _recipe(),
        [_row("SUP-0001"), _row("SUP-0042"), _row("SUP-0043")],
        graph=graph,  # type: ignore[arg-type]
        ontology=ONTOLOGY,
        principal=LOADER,
        source="supplier_contacts.csv",
        scheme=SCHEME,
    )

    assert result.would_hold == {"supplier": 2}
    created = result.entities_by_type["Person"].created
    assert created == 1, "a row that would be held makes no contact in the preview either"
    assert "Organisation" not in result.entities_by_type or (
        result.entities_by_type["Organisation"].created == 0
    )
    assert graph.committed_nodes == before and graph.open_nodes == []


async def test_a_held_row_keeps_no_row_key() -> None:
    graph, held = HiddenGraph(ONTOLOGY), HeldStore()
    document = _recipe().model_dump(by_alias=True)
    document["deduplicate"] = {"key": [{"field": "supplier_ref"}, {"field": "contact"}]}
    keyed = Recipe.model_validate(document)
    await _seed(graph, "SUP-0001")

    report = await _load(graph, [_row("SUP-0001"), _row("SUP-0042")], recipe=keyed, held=held)

    assert len(report.kept_row_keys) == 1, "the held row's key is not kept: its release loads it"
    assert len(report.kept_row_elements) == 1


async def test_a_hold_with_no_store_refuses_the_load_and_writes_nothing() -> None:
    graph = HiddenGraph(ONTOLOGY)
    with pytest.raises(RecipeRuleError, match="no store to hold them in"):
        await _load(graph, [_row("SUP-0042")], held=None)
    assert graph.committed_nodes == [] and graph.committed_edges == []


def _draft(recipe: Recipe) -> StudioRecipeDraft:
    from datetime import UTC, datetime

    return StudioRecipeDraft(
        recipe_id="r-1",
        version=1,
        status=StudioRecipeStatus.DRAFT,
        label="Supplier contacts",
        connector_profile="generic-csv",
        source_location="supplier_contacts.csv",
        handling=OFFICIAL,
        legal_basis="Test",
        owning_unit="unit-1",
        created_by="author-o",
        created_at=datetime(2026, 1, 1, tzinfo=UTC),
        row_template=recipe.row_template,
        ready_for_profile=True,
        verified_at=datetime(2026, 1, 2, tzinfo=UTC),
    )


async def test_use_it_only_without_match_on_is_refused_at_save_publish_and_run() -> None:
    recipe = _recipe(match_on=None)
    words = "Organisation is used only if it is found, so it needs a field to be found by"

    saved = recipe_rule_violations(recipe.row_template, ONTOLOGY, complete=False)
    assert any(words in p for p in saved), saved
    with pytest.raises(RecipeRuleError, match=words):
        check_before_publish(_draft(recipe), ONTOLOGY)
    graph = HiddenGraph(ONTOLOGY)
    with pytest.raises(RecipeRuleError, match=words):
        await _load(graph, [_row("SUP-0042")], recipe=recipe, held=HeldStore())
    assert graph.committed_nodes == []


async def test_use_it_only_on_an_unindexed_property_is_refused() -> None:
    """`country` is an Organisation property that is neither an identifier nor indexed: a
    use-it-only item on it would never be found and would hold every row."""
    recipe = _recipe(match_on="country", bound="country")
    problem = (
        "Organisation cannot be found by country: a reference can only match an identifier or an "
        "indexed property of the type, so this would make a new Organisation for every row."
    )
    held_words = (
        "Organisation cannot be found by country: an item used only if it is found can only be "
        "found by an identifier or an indexed property of the type, so every row would be held."
    )
    problems = recipe_rule_violations(recipe.row_template, ONTOLOGY, complete=False)
    assert held_words in problems and problem not in problems, problems
    with pytest.raises(RecipeRuleError, match="every row would be held"):
        check_before_publish(_draft(recipe), ONTOLOGY)


async def test_the_run_report_counts_the_held_rows_by_item_and_withholds_them() -> None:
    graph, held = HiddenGraph(ONTOLOGY), HeldStore()
    report = await _load(graph, [_row("SUP-0042"), _row("SUP-0043")], held=held)

    shown = report_view(report, LOADER, SCHEME)
    assert (shown.rows_held, shown.held_by_item) == (2, {"supplier": 2})
    assert "unmatched" not in shown.model_dump(), "the held rows' own words stay in the store"

    below = Principal(id="reader-low", clearance="OFFICIAL", org_unit="unit-9",
                      receivable_handling_codes=[])  # fmt: skip
    secret = report.model_copy(
        update={"markings": [*report.markings, held.rows[0].handling.model_copy(
            update={"classification": "SECRET"})]}
    )  # fmt: skip
    withheld = report_view(secret, below, SCHEME)
    assert withheld.withheld and (withheld.rows_held, withheld.held_by_item) == (0, {})


def test_the_generated_typescript_carries_the_third_value() -> None:
    text = (GENERATED / "RecipeEntity.ts").read_text()
    assert 'export type OnMatch = "reference" | "reference_only" | "create";' in text


async def test_a_caller_that_cannot_hold_is_refused_and_drops_no_row() -> None:
    """A seed, the CLI or the site grid runs the engine without a held-rows store: a row that
    must be held refuses the run in words rather than being left out silently (rule 2)."""
    from services.ingest.engine import run_recipe

    graph = HiddenGraph(ONTOLOGY)
    tx = await graph.begin_transaction()
    with pytest.raises(RecipeRuleError, match="this run cannot hold rows"):
        await run_recipe(
            _recipe(),
            [_row("SUP-0042")],
            graph=graph,  # type: ignore[arg-type]
            ontology=ONTOLOGY,
            tx=tx,
            principal=LOADER,
            load_id="load-cli",
            investigation_scope=CASE,
            source="supplier_contacts.csv",
            scheme=SCHEME,
        )


async def test_test_reports_what_a_load_would_hold(tmp_path: Path) -> None:
    """Verify (Test) carries the dry run's would-hold counts to its answer."""
    from services.api.studio_verify import run_verify

    source = tmp_path / "supplier_contacts.csv"
    source.write_text("supplier_ref,contact\nSUP-0001,Ashdown\nSUP-0042,Brierley\n")
    graph = HiddenGraph(ONTOLOGY)
    await _seed(graph, "SUP-0001")
    draft = _draft(_recipe()).model_copy(update={"source_location": str(source)})

    report = await run_verify(draft, LOADER, SCHEME, graph, ONTOLOGY)  # type: ignore[arg-type]

    assert report.would_hold == {"supplier": 1}
    assert report.entities_by_type["Person"].created == 1


async def test_a_held_row_is_held_at_its_rows_own_higher_marking() -> None:
    """Catch-up review, 29 November 2026 (rules 3 and 4): the held row's marking is what the store's
    every read filters on, so it must be the row's own (`row_marking`), not the pipeline's default.
    The case above cannot tell the two apart (both are OFFICIAL); here the supplier is marked
    SECRET in the template, so a row held at the default would be read by an OFFICIAL reader."""
    graph, held = HiddenGraph(ONTOLOGY), HeldStore()
    recipe = _recipe(handling={**OFFICIAL, "classification": "SECRET"})

    await _load(graph, [_row("SUP-0042")], recipe=recipe, held=held)

    (row,) = held.rows
    assert row.handling.classification == "SECRET", "held below its own row's marking"


def test_a_held_row_shows_nothing_its_reader_may_not_read() -> None:
    """X4's first test, live against the store (Postgres): a use-it-only row held at SECRET is
    neither listed nor counted for an OFFICIAL reader, and a decision on it is refused as not
    found; a SECRET reader of the same dataset sees it with its reason. Held rows are the
    dataset's (WP-DS item 3 and Q1): a row of another dataset is neither listed through this one
    nor decided through it, and the store writes no case. Moved here from
    `tests/services/api/test_use_it_only_held_rows_routes.py` in the catch-up review of 29 November
    2026: that file was wired into no CI job (`test-file-coverage-check`), and this folder is run
    whole by the live-service job."""
    import asyncio

    from services.api.config import PostgresConfig
    from services.api.held_rows import HeldRowNotFoundError, HeldRowStore

    from conduit_common.identity import new_id

    async def run() -> None:
        store = await HeldRowStore.connect(PostgresConfig.from_env().dsn, load_uk_le_scheme())
        dataset, other = f"ds-{new_id()}", f"ds-{new_id()}"
        try:
            held = HeldStore()
            await _load(HiddenGraph(ONTOLOGY), [_row("SUP-0042")], held=held, load_id="load-1")
            (row,) = held.rows
            secret = row.model_copy(update={
                "id": new_id(), "dataset_id": dataset,
                "handling": row.handling.model_copy(update={"classification": "SECRET"}),
            })  # fmt: skip
            elsewhere = row.model_copy(update={"id": new_id(), "dataset_id": other})
            await store.hold([secret, elsewhere])
            low = Principal(id="reader-low", clearance="OFFICIAL", org_unit="unit-1")
            high = Principal(id="reader-high", clearance="SECRET", org_unit="unit-1")
            assert await store.list_authorized([dataset], low) == []
            assert await store.left_out_for([dataset], low) is True, "a yes or no, never a count"
            with pytest.raises(HeldRowNotFoundError):
                await store.get_authorized(secret.id, dataset, low)
            with pytest.raises(HeldRowNotFoundError):
                await store.decide_for_reader([secret.id], dataset, low, status="rejected",
                                              reason="no")  # fmt: skip
            (seen,) = await store.list_authorized([dataset], high)
            assert (seen.rule_id, seen.reason, seen.dataset_id) == (
                USE_IT_ONLY_RULE_ID, secret.reason, dataset,
            )  # fmt: skip
            # Another dataset's row: not listed through this one, not decided through it.
            with pytest.raises(HeldRowNotFoundError):
                await store.get_authorized(elsewhere.id, dataset, high)
            with pytest.raises(HeldRowNotFoundError):
                await store.decide_for_reader([elsewhere.id], dataset, high, status="rejected",
                                              reason="no")  # fmt: skip
            (theirs,) = await store.list_authorized([other], high)
            assert theirs.id == elsewhere.id and theirs.status == "held"
            # The row carries its dataset and no case (WP-DS item 3; `held_rows.py`): a table the
            # store makes has no case column at all (CI's fresh Postgres), and one made before keeps
            # its `investigation_id` column, nullable, for the migration, with nothing written in it.
            async with store._pool.acquire() as conn:
                written = dict(await conn.fetchrow("SELECT * FROM held_rows WHERE id = $1", secret.id))
            assert written["dataset_id"] == dataset
            assert written.get("investigation_id") is None, "a held row names no case"
        finally:
            await store.close()

    asyncio.run(run())
