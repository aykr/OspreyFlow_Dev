"""*All alert rules* says each rule's severity (0.7.5 group 4, the final prototype's rules screen, step 6: Rule, About, State, Severity,
Raised): `alert_sources.inventory` carries the severity its alerts are raised at. A rule written as a sentence, the sentence's own; a
hotlist, high; a watched pattern, medium (ADR-133 stage (a)'s defaults, `alerts.DEFAULT_SEVERITY`, as the queue reads them).

The rows are the reader's own, as before (`list_authorized`): the severity is the row's own fact, added to a row the reader is already
sent, so it reaches no one new (rule 3); the route's access tests stand.
"""
from __future__ import annotations

from schemas.domain import RuleSentence, SentenceRuleParams, TypologyRule
from services.api import alert_sources

from .test_alert_sources_stopped_why import NOW, _hotlist, _monitor


def _sentence_rule(rid: str, severity: str) -> TypologyRule:
    return TypologyRule(
        id=rid, name=rid, investigation_id="case", owner_id="me", created_at=NOW, status="active",
        trigger="post_commit", dataset_id="ds-1",
        params=SentenceRuleParams(pattern_id="p", sentence=RuleSentence.model_validate({"subject": "Person", "severity": severity})),
    )  # fmt: skip


def test_each_row_carries_the_severity_its_alerts_are_raised_at() -> None:
    rows = {
        r.id: r
        for r in alert_sources.inventory(
            [_sentence_rule("r-high", "high"), _sentence_rule("r-low", "low")],
            [_hotlist("h-live", "active", None)],
            [_monitor("m-live", "active", None)],
            {}, [], {},
        )  # fmt: skip
    }
    assert rows["r-high"].severity == "high"
    assert rows["r-low"].severity == "low"
    assert rows["h-live"].severity == "high"
    assert rows["m-live"].severity == "medium"


def test_the_row_s_severity_is_in_its_wire_shape() -> None:
    row = alert_sources.inventory([_sentence_rule("r", "high")], [], [], {}, [], {})[0]
    assert row.model_dump(mode="json")["severity"] == "high"
