"""Test (the dry run) of a pipeline that writes its dataset's own type (backlog B1; ADR-140 Amendment 24,
draft, decision 5; the owner's ruling R8 of 1 December 2026: a type added on screen works end to end in
the pipeline editor). The dry run reads the deployment's ontology with the pipeline's own dataset's live
types added; until now it read the deployment's alone and refused every dataset's own type as unknown.
Through `test_studio_verify_routes.py`'s route harness (a fake graph, the default ontology).

What a mistake would do, and the case that catches it:

- a dataset's own type refused at Test, so no pipeline can ever load it:
  `test_a_recipe_writing_its_datasets_own_type_passes_the_dry_run`;
- another dataset's type accepted, so a dataset loads a type its model does not have:
  `test_a_recipe_writing_another_datasets_type_is_refused_at_the_dry_run`;
- a draft's type accepted before it is made live: `test_a_drafts_type_is_refused_at_the_dry_run`.
"""

from __future__ import annotations

# ruff: noqa: F811 - `client` and `graph_client` are fixtures, taken by name

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from schemas.dataset_model import ModelExtension, TargetModelDraftInput
from schemas.domain import Principal
from schemas.ingest import FieldBinding, RecipeEntity, RowTemplate

from services.api.app import app, get_principal, get_target_models
from services.api.target_models import CORE_TYPES_FOR_TESTS, InMemoryTargetModelStore
from tests.services.api.test_studio_recipe_routes import SOURCE_AUTHOR, _ready_draft
from tests.services.api.test_studio_verify_routes import client, graph_client  # noqa: F401

ENGINEER = Principal(id="d.engineer", clearance="OFFICIAL", org_unit="unit-1")
BERTH = ModelExtension(
    name="Berth", kind="entity_type", added_in=1, pole_class="location", identifiers=["berth_code"]
)
VERIFY = "/v1/investigations/inv-1/ingest/recipes/recipe-1/verify"


@pytest.fixture
def models() -> Iterator[InMemoryTargetModelStore]:
    """The model store, and the author as a principal whose case reads ds-a (a recipe's files are
    read only by a case that reads its dataset: rule 4)."""
    store = InMemoryTargetModelStore(core_types=CORE_TYPES_FOR_TESTS)
    reader = SOURCE_AUTHOR.model_copy(update={"datasets": ["ds-a"]})
    app.dependency_overrides[get_target_models] = lambda: store
    app.dependency_overrides[get_principal] = lambda: reader
    yield store
    app.dependency_overrides.pop(get_target_models, None)


async def _live(store: InMemoryTargetModelStore, dataset: str, *extensions: ModelExtension) -> None:
    await store.open_draft(dataset, ENGINEER)
    await store.save_draft(dataset, TargetModelDraftInput(extensions=list(extensions)), ENGINEER)
    await store.make_live(dataset, 1, ENGINEER)


def _berth_template() -> RowTemplate:
    return RowTemplate(
        entities=[
            RecipeEntity(
                ref="b",
                pole_class="location",
                type="Berth",
                on_match="create",
                properties={"berth_code": FieldBinding(field="a_party")},
            )
        ]
    )


async def test_a_recipe_writing_its_datasets_own_type_passes_the_dry_run(
    graph_client: TestClient, models: InMemoryTargetModelStore, tmp_path: Path
) -> None:
    await _live(models, "ds-a", BERTH)
    graph_client.studio_recipes.draft = _ready_draft(  # type: ignore[attr-defined]
        tmp_path, row_template=_berth_template(), dataset_id="ds-a"
    )
    response = graph_client.post(VERIFY)
    assert response.status_code == 200, response.text
    assert response.json()["entities_by_type"]["Berth"] == {"created": 1, "referenced": 0}


async def test_a_recipe_writing_another_datasets_type_is_refused_at_the_dry_run(
    graph_client: TestClient, models: InMemoryTargetModelStore, tmp_path: Path
) -> None:
    await _live(models, "ds-other", BERTH)
    await _live(models, "ds-a")
    graph_client.studio_recipes.draft = _ready_draft(  # type: ignore[attr-defined]
        tmp_path, row_template=_berth_template(), dataset_id="ds-a"
    )
    response = graph_client.post(VERIFY)
    assert response.status_code == 422
    assert response.json()["error"] == "ontology_violation"


async def test_a_drafts_type_is_refused_at_the_dry_run(
    graph_client: TestClient, models: InMemoryTargetModelStore, tmp_path: Path
) -> None:
    await _live(models, "ds-a")
    await models.open_draft("ds-a", ENGINEER)
    berth = BERTH.model_copy(update={"added_in": 2})
    await models.save_draft("ds-a", TargetModelDraftInput(extensions=[berth]), ENGINEER)
    graph_client.studio_recipes.draft = _ready_draft(  # type: ignore[attr-defined]
        tmp_path, row_template=_berth_template(), dataset_id="ds-a"
    )
    response = graph_client.post(VERIFY)
    assert response.status_code == 422
