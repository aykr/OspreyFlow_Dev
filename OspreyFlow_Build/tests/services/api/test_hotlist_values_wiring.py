"""R53: a load's watch evaluation hands the domain model to the hotlist evaluator, so "any identifier" reads each type's
declared identifiers in a real load, not only in `test_hotlist_values_evaluation.py`'s direct calls (rule 12: an invariant
named by a test that would fail without it). Pure: the evaluators are stood in for, and record what they are given."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from services.api import recipe_run


async def test_the_watch_evaluation_hands_the_domain_model_to_the_hotlist_evaluator(monkeypatch: pytest.MonkeyPatch) -> None:
    given: dict[str, Any] = {}

    async def hotlists(entry: Any, **kwargs: Any) -> list[Any]:
        given.update(kwargs)
        return []

    async def monitors(entry: Any, **kwargs: Any) -> list[Any]:
        return []

    monkeypatch.setattr(recipe_run, "evaluate_hotlists_for_entry", hotlists)
    monkeypatch.setattr(recipe_run, "evaluate_monitors_for_entry", monitors)
    model = object()
    await recipe_run._evaluate_watches_best_effort(
        SimpleNamespace(node_ids=["n1"]), principal=SimpleNamespace(id="p"), graph=None, handling_scheme=None,  # type: ignore[arg-type]
        config=SimpleNamespace(hotlist_alert_policy="strict"), hotlists_store=None, monitors_store=None,  # type: ignore[arg-type]
        patterns_store=None, alerts_store=None, audit=None, valkey=None, investigation_id="case-1",  # type: ignore[arg-type]
        action_on_failure="watch_evaluation_failed", principal_resolver=None, ontology=model,  # type: ignore[arg-type]
    )  # fmt: skip
    assert given["ontology"] is model
