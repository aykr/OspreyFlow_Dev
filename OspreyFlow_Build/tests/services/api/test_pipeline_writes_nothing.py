"""A pipeline that writes nothing is refused at Test and at Deploy (slice IS4e round 2; ADR-140 Amendment 23 point 4; ADR-152
decision 11 row X10; the owner's O3 (a), 29 November 2026; Scenario PE, row PE67).

A pipeline must finish in at least one item or link of the domain model. A row template with no entity and no edge, the shape
`PUT …/row-template` accepts today (a Map save may hold a half-built template), is refused in words, 422
`pipeline_writes_nothing`, by `POST …/verify` before it marks the draft verified, and by `POST …/publish`. No new route, no new
stored field. A missing template keeps today's refusals (`row_template_missing` at Test, `recipe_not_mapped` at Deploy), whose words
stay.

Which test fails if the rule is broken (rule 12), each red first at the real call site (an empty `RowTemplate`):
- Test runs, or marks, an empty template -> `test_a_pipeline_that_writes_nothing_is_refused_at_test`,
  `test_a_pipeline_that_writes_nothing_is_never_marked_verified`;
- Deploy commits one -> `test_a_pipeline_that_writes_nothing_is_refused_at_deploy`;
- the refusal reaching a pipeline that writes one item, or one link -> `test_a_pipeline_that_writes_one_item_is_tested`.
"""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient
from schemas.ingest import RowTemplate
from services.api.app import app, get_principal, get_recipes_repo_root

from tests.services.api.any_case import reaching
from tests.services.api.test_studio_recipe_routes import SOURCE_APPROVER, _ready_draft
from tests.services.api.test_studio_verify_routes import (  # noqa: F401  (fixtures)
    _create_only_row_template,
    client,
    graph_client,
)

# ruff: noqa: F811  (the imported fixtures are every test's own same-named parameters)

RECIPE = "/v1/datasets/ds-1/ingest/recipes/recipe-1"
WORDS = "This pipeline writes nothing: it must finish in at least one item or link of the domain model."


def _nothing(graph_client: TestClient, tmp_path: Path, **overrides: object) -> None:
    graph_client.studio_recipes.draft = _ready_draft(  # type: ignore[attr-defined]
        tmp_path, row_template=RowTemplate(entities=[], edges=[]), **overrides
    )


def test_a_pipeline_that_writes_nothing_is_refused_at_test(graph_client: TestClient, tmp_path: Path) -> None:
    _nothing(graph_client, tmp_path)
    response = graph_client.post(f"{RECIPE}/verify")
    assert response.status_code == 422, response.text
    assert response.json() == {"error": "pipeline_writes_nothing", "detail": WORDS}


def test_a_pipeline_that_writes_nothing_is_never_marked_verified(graph_client: TestClient, tmp_path: Path) -> None:
    _nothing(graph_client, tmp_path)
    assert graph_client.post(f"{RECIPE}/verify").status_code == 422
    assert graph_client.studio_recipes.draft.verified_at is None  # type: ignore[attr-defined]
    assert graph_client.studio_recipes.verified == {}  # type: ignore[attr-defined]


def test_a_pipeline_that_writes_nothing_is_refused_at_deploy(graph_client: TestClient, tmp_path: Path) -> None:
    # Verified before its template was emptied: the deploy's own gate is what must refuse it.
    _nothing(graph_client, tmp_path, verified_at=datetime(2026, 11, 29, tzinfo=UTC))
    app.dependency_overrides[get_principal] = lambda: reaching(SOURCE_APPROVER)
    app.dependency_overrides[get_recipes_repo_root] = lambda: Path("/tmp/never-written")
    response = graph_client.post(f"{RECIPE}/publish", json={})
    assert response.status_code == 422, response.text
    assert response.json() == {"error": "pipeline_writes_nothing", "detail": WORDS}
    assert graph_client.studio_recipes.draft.status.value == "draft"  # type: ignore[attr-defined]


def test_a_pipeline_that_writes_one_item_is_tested(graph_client: TestClient, tmp_path: Path) -> None:
    """The control: the refusal is for a template with nothing in it, never for one with an item."""
    graph_client.studio_recipes.draft = _ready_draft(tmp_path, row_template=_create_only_row_template())  # type: ignore[attr-defined]
    response = graph_client.post(f"{RECIPE}/verify")
    assert response.status_code == 200, response.text
    assert graph_client.studio_recipes.draft.verified_at is not None  # type: ignore[attr-defined]
