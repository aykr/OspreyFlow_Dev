"""A case Author (or anyone else) never reads another person's "just me" rule firings in the rule audit (the owner's ruling for landing
R, 9 December 2026; rules 3 and 4).

A just-me rule raises a watch alert for its author alone (`monitor:sentence:<rule>`, no typology, no team: `sentence_rules.py`), which
the queue's own query gives its owner alone. The rule audit (`rule_holds.readable_rule_audit`) checked a firing's alert by its routing
alone (`AlertStore.routed_readable`), so a case Author who is not the rule's owner was given the firing's entry and its words, and the
rule's evaluation its count of findings. Now such a firing is read by its owner alone, decided before paging, so neither the page, nor
its total, nor the evaluation's count tells another reader it exists.

The review of `ca0b23022` (M1, rule 3): the count was withheld only once a firing was, so a never-fired just-me rule said
`"findings": 0` to everyone and a fired one `findings_withheld`: a case Author could tell whether someone else's private rule had
ever fired. The count is now withheld from every non-owner on every evaluation, decided from the rule (`is_just_me`), never from
whether a firing exists; and from any reader whose own rules list does not hold the rule (fail closed: a rule they cannot see may be
just-me). `test_a_fired_and_a_never_fired_just_me_rule_answer_a_non_owner_alike` holds it. The real function runs here over fakes that answer as the stores
do (`test_alert_evidence_withheld.py`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from datetime import UTC, datetime

from schemas.domain import (
    Alert,
    AlertMode,
    Principal,
    RuleAuditEntry,
    RuleSentence,
    SentenceRuleParams,
    StructuringParams,
    TypologyRule,
)
from services.api.rule_holds import readable_rule_audit

from tests.services.api.test_alert_evidence_withheld import (
    CASE,
    NOW,
    Analytics,
    Graph,
    Recorder,
    Store,
)

OWNER = Principal(id="author-x", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
OTHER = Principal(id="author-y", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
MINE_WORDS = "Matched the owner's own sentence over n-a"

JUST_ME = Alert(id="j-1", rule_id="monitor:sentence:r-mine", owner_id=OWNER.id, mode=AlertMode.FULL, referent_node_ids=["n-a"],
                investigation_id=CASE, created_at=NOW, typology=None, team=None, words=MINE_WORDS)  # fmt: skip
CASE_ALERT = Alert(id="t-1", rule_id="typology:r-case", owner_id="deployer", mode=AlertMode.FULL, referent_node_ids=["n-b"],
                   investigation_id=CASE, created_at=NOW, typology="structuring", words="Finding over n-b")  # fmt: skip


def _entry(action: str, minute: int, **detail: Any) -> RuleAuditEntry:
    return RuleAuditEntry(recorded_at=NOW.replace(minute=minute), principal_id="sweeper", action=action, detail=detail,
                          result_cardinality=int(detail.get("findings", 0)))  # fmt: skip


ENTRIES = [
    _entry("rule_fired", 1, alert_id="j-1", rule_id="r-mine", words=MINE_WORDS, node_ids=["n-a"], edge_ids=[], event_ids=[]),
    _entry("rule_evaluated", 2, rule_id="r-mine", findings=1),
    _entry("rule_fired", 3, alert_id="t-1", rule_id="r-case", words="Finding over n-b", node_ids=["n-b"], edge_ids=[], event_ids=[]),
    # The owner's second just-me rule, which has never fired.
    _entry("rule_evaluated", 4, rule_id="r-quiet", findings=0),
    _entry("rule_evaluated", 5, rule_id="r-case", findings=1),
]

_MADE = datetime(2026, 12, 1, tzinfo=UTC)
_JUST_ME = SentenceRuleParams(pattern_id="p-1", sentence=RuleSentence.model_validate({"subject": "Person", "scope": "just_me"}))
#: The case's rules as each reader's own rules list reads them (`TypologyRuleStore.list_for_case`): both just-me rules are the owner's.
RULES = [
    TypologyRule(id="r-mine", name="Mine", investigation_id=CASE, owner_id=OWNER.id, created_at=_MADE, params=_JUST_ME),
    TypologyRule(id="r-quiet", name="Quiet", investigation_id=CASE, owner_id=OWNER.id, created_at=_MADE, params=_JUST_ME),
    TypologyRule(id="r-case", name="Case", investigation_id=CASE, owner_id="deployer", created_at=_MADE,
                 params=StructuringParams(threshold=10000, window_days=7, minimum_count=3)),
]  # fmt: skip


class _Audit:
    async def list_for_case(self, investigation_id: str, actions: Any) -> list[RuleAuditEntry]:
        return list(ENTRIES)


class _Alerts(Store):
    """The alerts store as the audit reads it: each alert by its id, unscoped, and those whose routing lets the reader read them (no
    team routes these two, so both pass routing, as the real query answers)."""

    async def cited_by_ids(self, alert_ids: Sequence[str]) -> dict[str, Alert]:
        return {a.id: a for a in self.alerts if a.id in set(alert_ids)}

    async def routed_readable(self, alert_ids: Sequence[str], principal: Principal) -> set[str]:
        return {a.id for a in self.alerts if a.id in set(alert_ids) and a.routed_team is None}


async def _read(reader: Principal, rules: list[TypologyRule] = RULES, **paging: int) -> Any:
    recorder = Recorder()
    return await readable_rule_audit(_Audit(), Graph(recorder), CASE, reader, analytics=Analytics(recorder),  # type: ignore[arg-type]
                                     alerts=_Alerts([JUST_ME, CASE_ALERT]), rules=rules, **paging)  # type: ignore[arg-type]  # fmt: skip


def _evaluation(page: Any, rule_id: str) -> tuple[dict[str, Any], int]:
    (entry,) = [e for e in page.entries if e.action == "rule_evaluated" and e.detail["rule_id"] == rule_id]
    return {k: v for k, v in entry.detail.items() if k != "rule_id"}, entry.result_cardinality


async def test_another_author_reads_no_entry_no_words_and_no_count_of_a_just_me_firing() -> None:
    """Red before: the firing's entry and its words were given to OTHER, and the rule's evaluation its count."""
    page = await _read(OTHER)
    about = [e.detail.get("alert_id") for e in page.entries if e.action == "rule_fired"]
    assert about == ["t-1"]
    assert MINE_WORDS not in str([e.detail for e in page.entries])
    detail, cardinality = _evaluation(page, "r-mine")
    assert "findings" not in detail and detail.get("findings_withheld") is True and cardinality == 0
    # The total is of what is shown: nothing says the firing exists.
    assert page.total == len(page.entries) == 4


async def test_a_fired_and_a_never_fired_just_me_rule_answer_a_non_owner_alike() -> None:
    """The review's M1 (rule 3): red before, when r-quiet, never fired, said `"findings": 0` to OTHER and r-mine `findings_withheld`."""
    page = await _read(OTHER)
    assert _evaluation(page, "r-mine") == _evaluation(page, "r-quiet")
    assert _evaluation(page, "r-quiet") == ({"findings_withheld": True}, 0)
    # A rule that is not just-me keeps its count for a reader who may see its firings.
    assert _evaluation(page, "r-case") == ({"findings": 1}, 1)
    # The owner keeps both counts.
    own = await _read(OWNER)
    assert (_evaluation(own, "r-mine"), _evaluation(own, "r-quiet")) == (({"findings": 1}, 1), ({"findings": 0}, 0))


async def test_a_rule_the_readers_own_list_does_not_hold_has_no_count() -> None:
    """Fail closed: a rule outside the reader's reach may be just-me, so its evaluation says no count, fired or not."""
    page = await _read(OTHER, rules=[r for r in RULES if r.id != "r-case"])
    assert _evaluation(page, "r-case") == ({"findings_withheld": True}, 0)


async def test_the_rules_owner_still_reads_its_firing_and_its_count() -> None:
    """Rule 4's other half."""
    page = await _read(OWNER)
    firing = next(e for e in page.entries if e.detail.get("alert_id") == "j-1")
    assert firing.detail["words"] == MINE_WORDS
    assert _evaluation(page, "r-mine") == ({"findings": 1}, 1) and page.total == 5


async def test_the_paging_is_taken_after_the_firing_is_withheld() -> None:
    """A page of one, from the first entry: OTHER's first entry is the rule's evaluation, never the withheld firing."""
    page = await _read(OTHER, offset=0, limit=1)
    assert [e.action for e in page.entries] == ["rule_evaluated"] and page.total == 4
