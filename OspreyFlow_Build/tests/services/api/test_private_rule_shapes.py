"""The store's word for a private rule and the alert path's never drift apart (the last round on c55b2b053; rule 12).

Two copies decide who a rule's alerts reach: the store (`typology_rules.kept_just_for_its_owner`, and `would_widen`, which refuses a
draft that would share a private rule, S1) and the alert writer (`sentence_rules.sentence_alert_fields`, which makes the alert's
audience). They drifted once: a rule private by its just_me column whose sentence said the case was "private" to the store and the
case's to the alert path (the opus review of 1474f2a0d, S1-1), so it was shared while every check said it was not. Over every rule
shape a store can hold and every draft shape a route saves, this table holds:

- **A:** the store calls the rule private exactly where its alerts are its owner's alone, before a draft and after it (a draft never
  clears the just_me column);
- **B:** `would_widen` refuses a draft exactly where the rule is private now and the draft's own audience is wider than its owner:
  a sentence's alerts as its scope says (the sentence read without the column, as the draft declares it), any other draft's as the
  column keeps them.

The readers' own SQL (`private_rule_sql`, `owner_clause`) and the other copies (`sentence_rules.is_just_me`,
`rule_schedule._just_me`) are tied to the same word on a live Postgres row for every shape in
`test_rule_audit_owners_alone_store.py` (a store test, wired as one). The draft page's copy (`ownerAlone`, FE13) is tied to the
store's by one checked-in table of these shapes, `OspreyFlow_Core/apps/pages/test/fixtures/private-rule-shapes.json`, which both
sides read (`test_the_page_and_the_store_read_one_table_of_private_rules`, and the page's RE14).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none (it reads the one table file named above).
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from services.api.sentence_rules import sentence_alert_fields
from services.api.typology_rules import _scope_of, kept_just_for_its_owner, would_widen

from schemas.domain import PatternRuleParams, Principal, StructuringParams, TypologyRule
from schemas.sentences import RuleSentence, SentenceRuleParams

OWNER = Principal(id="owner-t", clearance="OFFICIAL", org_unit="unit-t", roles=["analyst"], datasets=["ds-t"])
_MADE = datetime(2026, 12, 9, tzinfo=UTC)


def _sentence(**sentence: Any) -> SentenceRuleParams:
    return SentenceRuleParams(pattern_id="p-t", sentence=RuleSentence.model_validate({"subject": "Person", **sentence}))


_TEMPLATE = StructuringParams(threshold=10000, window_days=7, minimum_count=3)
#: Every rule shape a store can hold: (the just_me column, its params). The column with a case sentence is one saved before S1.
RULES: dict[str, tuple[bool, Any]] = {
    "shared template": (False, _TEMPLATE),
    "shared case sentence": (False, _sentence()),
    "column-private template": (True, _TEMPLATE),
    "column-private, a case sentence": (True, _sentence()),
    "sentence-private": (False, _sentence(scope="just_me")),
    "column and sentence private": (True, _sentence(scope="just_me")),
}
#: Every draft shape a route saves: a sentence (its scope and team) or a drawn pattern's (no sentence).
DRAFTS: dict[str, Any] = {
    "sentence just for its owner": _sentence(scope="just_me"),
    "sentence for the case": _sentence(),
    "sentence for the owner's team": _sentence(team="my_team"),
    "sentence routed to a team": _sentence(team="team", team_id="t-1"),
    "a drawn pattern": PatternRuleParams(pattern_id="p-t", pattern_version=1),
}


def _rule(just_me: bool, params: Any) -> TypologyRule:
    return TypologyRule(id="r-t", name="t", investigation_id="c-t", owner_id=OWNER.id, created_at=_MADE, dataset_id="ds-t",
                        just_me=just_me, params=params)  # fmt: skip


def _owners_alone(rule: TypologyRule) -> bool:
    """Whether the alert the writer makes for this rule is its owner's alone: no routed team (the queue's audience reads it first,
    `alerts._AUDIENCE_SQL`), no typology, no team, a watch's id."""
    finding = SimpleNamespace(rule=rule, deployer=OWNER, typology="structuring")
    fields = sentence_alert_fields(finding)  # type: ignore[arg-type]  # the writer's own call, on the fields it reads
    return (fields.get("routed_team") is None and fields["typology"] is None and fields.get("team") is None
            and str(fields["rule_id"]).startswith("monitor:"))  # fmt: skip


@pytest.mark.parametrize("rule_shape", list(RULES))
@pytest.mark.parametrize("draft_shape", list(DRAFTS))
def test_would_widen_and_the_alert_path_agree(rule_shape: str, draft_shape: str) -> None:
    just_me, params = RULES[rule_shape]
    draft = DRAFTS[draft_shape]
    rule = _rule(just_me, params)
    after = _rule(just_me, draft)
    # A: the store's word and the alerts' audience, before the draft and after it.
    assert kept_just_for_its_owner(rule) == _owners_alone(rule), "before"
    assert kept_just_for_its_owner(after) == _owners_alone(after), "after"
    # B: refused exactly where a private rule's draft declares a wider audience than its owner.
    declared = _rule(just_me and not isinstance(draft, SentenceRuleParams), draft)
    assert would_widen(rule, _scope_of(draft)) == (kept_just_for_its_owner(rule) and not _owners_alone(declared))


#: FE13's tie (rule 12): the draft page's copy of "private" (`apps/pages/server/views/ruleEditorWords.ts`, `ownerAlone`) is held to this
#: same checked-in table by `apps/pages/test/govuk/rule-editor.test.ts` (RE14); here, the table is these shapes, and the store agrees.
TABLE_PATH = (Path(__file__).resolve().parents[4] / "OspreyFlow_Core" / "apps" / "pages" / "test" / "fixtures" / "private-rule-shapes.json")  # fmt: skip


def test_the_page_and_the_store_read_one_table_of_private_rules() -> None:
    table = json.loads(TABLE_PATH.read_text(encoding="utf-8"))
    # The table's shapes are this file's, as the store holds them (a shape added here and not there fails).
    assert table["rules"].keys() == RULES.keys() and table["drafts"].keys() == DRAFTS.keys()
    for name, (just_me, params) in RULES.items():
        assert (table["rules"][name]["just_me"], table["rules"][name]["params"]) == (just_me, params.model_dump(mode="json")), name
    for name, params in DRAFTS.items():
        assert table["drafts"][name]["params"] == params.model_dump(mode="json"), name
    # The store's word agrees with every row: the rule now, and the rule after each draft (the column kept).
    differ = []
    for name, (just_me, params) in RULES.items():
        if kept_just_for_its_owner(_rule(just_me, params)) != table["rules"][name]["private"]:
            differ.append((name, "now"))
        for draft_name, draft in DRAFTS.items():
            if kept_just_for_its_owner(_rule(just_me, draft)) != table["private_after"][name][draft_name]:
                differ.append((name, draft_name))
    assert differ == []
    # Of something: both answers, now and after.
    assert {r["private"] for r in table["rules"].values()} == {v for d in table["private_after"].values() for v in d.values()} == {True, False}


def test_the_table_holds_both_answers() -> None:
    """The table is of something: some drafts are refused and some are not; some rules are private and some are not."""
    widens = {would_widen(_rule(*RULES[r]), _scope_of(d)) for r in RULES for d in DRAFTS.values()}
    private = {kept_just_for_its_owner(_rule(*RULES[r])) for r in RULES}
    assert widens == private == {True, False}
