"""The data feeds' goldens: `GET /v1/investigations/{id}/data-feeds` (`services/api/app.py`, `data_feeds_route`), run in process
for the GOV.UK Data feeds page (slice GR6b), over the report route's readers (`report_route.py`).

**What runs for real:** the route, its right (`read_data_feeds`, asked first), its viewer dependency, the schedule in words
(`_schedule_in_words`, `describe`), the next slot (`next_slot`, from the fixed clock), the run view (`_schedule_run_view`) and its
counts check (`load_records.may_see_counts`) **over the real handling scheme** (`load_uk_le_scheme`), the audit row, and FastAPI's
serialisation of `DataFeed`. **What stands in** are the two stores beneath, from the route's own test's shapes
(`tests/services/api/test_data_feeds_route.py`): the recipe store's `feeding` (the recipes feeding the datasets it is handed,
which the route hands from the reader) and the run ledger's `for_recipe`.

The feeds, in the order the store sends them: one run daily with its counts; one run by hand and never run; one paused, whose last
run failed; one flagged (its ontology changed since it was published); and one whose last run's source is SECRET, so an OFFICIAL
reader is sent its outcome and its time only (rule 3) and a SECRET reader its counts. The official viewer may read no dataset, so
is sent no feed. All synthetic (rule 9).
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import pytest

from . import report_route
from .shapes import Ask, Golden

ROUTE_ID = "data-feeds"
CLOCK_MODULES = report_route.CLOCK_MODULES
_AT = datetime(2026, 11, 23, 6, 0, tzinfo=UTC)


def _handling(classification: str) -> dict[str, str]:
    return {"classification": classification, "handling_code": "P", "owning_unit": "unit-1", "originator": "unit-1"}


def recipes() -> list[Any]:
    from schemas.ingest import StudioRecipeDraft, StudioRecipeStatus

    def made(recipe_id: str, label: str, *, cron: str | None, paused: bool = False, flagged: bool = False) -> Any:
        return StudioRecipeDraft(  # type: ignore[call-arg]
            recipe_id=recipe_id, version=1, status=StudioRecipeStatus.FLAGGED if flagged else StudioRecipeStatus.PUBLISHED,
            label=label, handling=_handling("OFFICIAL"), owning_unit="unit-1", created_by="author-1", created_at=_AT,
            ready_for_profile=True, schedule_cron=cron, schedule_owner="approver-1" if cron else None,
            schedule_paused=paused, dataset_id=report_route.FEED_DATASET,
        )  # fmt: skip

    return [
        made("feed-daily", "Daily account transactions", cron="0 6 * * *"),
        made("feed-by-hand", "Quarterly company filings", cron=None),
        made("feed-paused", "Hourly card payments", cron="0 * * * *", paused=True),
        made("feed-flagged", "Weekly screening refresh", cron="0 7 * * 1", flagged=True),
        made("feed-secret", "Daily intelligence summaries", cron="30 5 * * *"),
    ]


def runs_of(recipe_id: str) -> list[Any]:
    from services.api.recipe_runs import RecipeRun

    from schemas.domain import Handling

    if recipe_id == "feed-by-hand":
        return []
    source = Handling(**_handling("SECRET" if recipe_id == "feed-secret" else "OFFICIAL"))
    failed = recipe_id == "feed-paused"
    return [RecipeRun(
        run_id=f"run-{recipe_id}", recipe_id=recipe_id, recipe_version=1, investigation_id="case-wing", trigger="schedule",
        slot=_AT, run_as="approver-1", source=source, started_at=_AT, finished_at=_AT.replace(minute=4),
        outcome="failed" if failed else "succeeded", rows_read=None if failed else 40, nodes_created=None if failed else 12,
        nodes_referenced=None if failed else 3, edges_created=None if failed else 20, rows_rejected=None if failed else 1,
        rows_held=None if failed else 2, load_id=None if failed else f"load-{recipe_id}",
        failure="The source file could not be opened." if failed else None,
        links_merged=None if failed else 5, rows_withdrawn=None if failed else 4,
    )]  # fmt: skip


class Recipes:
    async def feeding(self, dataset_ids: Sequence[str]) -> list[Any]:
        return [r for r in recipes() if r.dataset_id in dataset_ids]


class Runs:
    async def for_recipe(self, recipe_id: str, *, limit: int = 50) -> list[Any]:
        return runs_of(recipe_id)[:limit]


def _ask(world: str) -> Ask:
    return Ask(path=f"/v1/investigations/{report_route.CASES[world]}/data-feeds")


def goldens() -> list[Golden]:
    return [
        Golden("main", "official-editor", [_ask("main")]),
        Golden("main", "secret-editor", [_ask("main")]),
        Golden("main", "official-viewer", [_ask("main")]),
        Golden("main", "no-right", [_ask("main")]),
        Golden("main", "outsider", [_ask("main")]),
        Golden("missing", "official-editor", [_ask("missing")]),
    ]


def run(chosen: list[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from services.api.app import app, get_handling_scheme, get_recipe_runs, get_studio_recipes

    from ontology.handling import load_uk_le_scheme

    def hook(mp: pytest.MonkeyPatch) -> None:
        report_route._journey_client_hook(mp)
        app.dependency_overrides[get_studio_recipes] = Recipes
        app.dependency_overrides[get_recipe_runs] = Runs
        app.dependency_overrides[get_handling_scheme] = load_uk_le_scheme

    return report_route.run(chosen, monkeypatch, route_id=ROUTE_ID, after_harness=hook)
