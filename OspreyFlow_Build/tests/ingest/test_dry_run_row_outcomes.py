"""A target item's preview row by row (batch 1 of 0.7.5, slice 12; the design of 16 November, §5.5 "Target item: The items it
would make, the value each is matched on, and whether one was found or created"; gaps row 44; S12): Test's dry run says, for
each of the first rows of the sample, for each item, whether the store already holds it (found), the load would make it
(created), or the row would be held because a "use it only" item is not there (held), with the value it is matched on.

What a mistake would do, and the case that catches it:

- a row told by counts only, or an item told as created that was found:
  `test_each_row_says_for_each_item_found_created_or_held`;
- an item an earlier row of the same sample made told as found, when the store does not hold it (the batch 1b review, M1), or
  a found item met again told as made by the sample:
  `test_an_item_an_earlier_row_made_is_told_made_by_that_row_never_found`;
- a node the principal may not see told apart from one that is not there (rule 3):
  `test_a_node_above_the_principals_clearance_is_told_held_exactly_as_a_miss`;
- the rows told cut short silently (rule 2), or every row of a large sample told:
  `test_only_the_first_rows_are_told_and_the_report_says_how_many`;
- a row's outcome or matched value given to a reader who may not clear the source:
  `test_a_reader_who_may_not_clear_the_source_is_told_no_row`;
- the generated TypeScript without the new shape: `test_the_generated_typescript_carries_the_row_outcomes`.

Synthetic suppliers and their contacts only."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from services.api import studio_verify
from services.api.studio_verify import run_verify
from services.ingest.engine import ROW_OUTCOME_ROWS, dry_run_recipe

from schemas.domain import Principal
from schemas.ingest import RowTemplate, StudioRecipeDraft, StudioRecipeStatus
from services.ingest.recipe_rules import RecipeRuleError
from tests.ingest.recipe_test_support import (  # noqa: F401 (the autouse fixture)
    ValidatingGraph,
    local_staging,
)
from tests.ingest.test_use_it_only import (
    GENERATED,
    LOADER,
    ONTOLOGY,
    SCHEME,
    HiddenGraph,
    _recipe,
    _row,
    _seed,
)


async def _dry(graph: HiddenGraph, rows: list[dict[str, str]], **recipe: Any) -> Any:
    return await dry_run_recipe(
        _recipe(**recipe),
        rows,
        graph=graph,  # type: ignore[arg-type]
        ontology=ONTOLOGY,
        principal=LOADER,
        source="supplier_contacts.csv",
        scheme=SCHEME,
    )


async def test_each_row_says_for_each_item_found_created_or_held() -> None:
    graph = HiddenGraph(ONTOLOGY)
    await _seed(graph, "SUP-0001")
    result = await _dry(graph, [_row("SUP-0001", "Ashdown"), _row("SUP-0042", "Birch")])
    told = [(o.row_index, o.item, o.type, o.outcome, o.value) for o in result.row_outcomes]
    assert told == [
        (0, "supplier", "Organisation", "found", "SUP-0001"),
        (0, "contact", "Person", "created", None),
        (1, "supplier", "Organisation", "held", "SUP-0042"),
    ]
    assert result.row_outcome_rows == 2
    # With "use it, or create", the row whose supplier is not there makes it.
    made = await _dry(HiddenGraph(ONTOLOGY), [_row("SUP-0042")], on_match="reference")
    assert [(o.item, o.outcome) for o in made.row_outcomes] == [("supplier", "created"), ("contact", "created")]


async def test_an_item_an_earlier_row_made_is_told_made_by_that_row_never_found() -> None:
    graph = HiddenGraph(ONTOLOGY)
    await _seed(graph, "SUP-0001")
    rows = [_row("SUP-0042", "Ashdown"), _row("SUP-0042", "Birch"), _row("SUP-0001", "Cole"), _row("SUP-0001", "Dunn")]
    result = await _dry(graph, rows, on_match="reference")
    told = [(o.row_index, o.outcome, o.made_by_row, o.value) for o in result.row_outcomes if o.item == "supplier"]
    assert told == [
        (0, "created", None, "SUP-0042"),
        # The store does not hold it: row 0 makes it, and row 1 uses what row 0 made.
        (1, "created", 0, "SUP-0042"),
        (2, "found", None, "SUP-0001"),
        # A found item met again is still the store's own.
        (3, "found", None, "SUP-0001"),
    ]


async def test_a_node_above_the_principals_clearance_is_told_held_exactly_as_a_miss() -> None:
    hidden = HiddenGraph(ONTOLOGY)
    await _seed(hidden, "SUP-0001", marking="SECRET")
    missing = HiddenGraph(ONTOLOGY)
    seen = await _dry(hidden, [_row("SUP-0001")])
    absent = await _dry(missing, [_row("SUP-0001")])
    assert seen.row_outcomes == absent.row_outcomes
    assert [o.outcome for o in seen.row_outcomes] == ["held"]


async def test_only_the_first_rows_are_told_and_the_report_says_how_many() -> None:
    rows = [_row(f"SUP-{n:04d}", f"Contact {n}") for n in range(ROW_OUTCOME_ROWS + 3)]
    result = await _dry(HiddenGraph(ONTOLOGY), rows, on_match="reference")
    assert result.rows_read == ROW_OUTCOME_ROWS + 3
    assert result.row_outcome_rows == ROW_OUTCOME_ROWS
    assert {o.row_index for o in result.row_outcomes} == set(range(ROW_OUTCOME_ROWS))


@pytest.fixture
def _reports(monkeypatch: pytest.MonkeyPatch) -> None:
    rows = [{"title": "Open report"}, {"title": "Second report"}]
    monkeypatch.setattr(studio_verify, "_read_recipe_rows", lambda draft, limit=None: [dict(r) for r in rows[:limit]])


def _secret_draft() -> StudioRecipeDraft:
    entity = {"ref": "doc", "pole_class": "object", "type": "Document", "match_on": "title", "on_match": "reference", "properties": {"title": {"field": "title"}}}
    return StudioRecipeDraft(
        recipe_id="r-1",
        version=1,
        status=StudioRecipeStatus.DRAFT,
        label="Reports",
        connector_profile="generic-csv",
        source_location="reports.csv",
        handling={"classification": "SECRET", "handling_code": "P", "originator": "unit-1", "owning_unit": "unit-1"},
        legal_basis="Test",
        owning_unit="unit-1",
        created_by="author-o",
        created_at=datetime(2026, 1, 1, tzinfo=UTC),
        row_template=RowTemplate.model_validate({"entities": [entity], "edges": []}),
        ready_for_profile=True,
    )


@pytest.mark.usefixtures("_reports")
async def test_a_reader_who_may_not_clear_the_source_is_told_no_row() -> None:
    """Rule 3: a reader who may not clear the source's own marking is given nothing of the run (Test withheld, as it already
    is), so no row's outcome and no matched value reach them; a reader who may is told each row with its value."""
    official = Principal(id="author-o", clearance="OFFICIAL", org_unit="unit-1")
    cleared = Principal(id="author-s", clearance="SECRET", org_unit="unit-1")
    with pytest.raises(RecipeRuleError):
        await run_verify(_secret_draft(), official, SCHEME, ValidatingGraph(ONTOLOGY), ONTOLOGY)  # type: ignore[arg-type]
    plain = await run_verify(_secret_draft(), cleared, SCHEME, ValidatingGraph(ONTOLOGY), ONTOLOGY)  # type: ignore[arg-type]
    assert [(o.outcome, o.value) for o in plain.row_outcomes] == [("created", "Open report"), ("created", "Second report")]
    assert plain.row_outcome_rows == 2


def test_the_generated_typescript_carries_the_row_outcomes() -> None:
    text = (Path(GENERATED) / "VerifyReport.ts").read_text(encoding="utf-8")
    assert "row_outcomes" in text and "row_outcome_rows" in text
    assert '"found" | "created" | "held"' in text
