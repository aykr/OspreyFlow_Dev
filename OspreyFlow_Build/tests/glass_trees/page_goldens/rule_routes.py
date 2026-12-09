"""One rule's page and *Changes*' goldens (slice RM2a2): the case's rules list `GET /v1/investigations/{id}/rules`
(`services/api/app.py`, `list_typology_rules`), a rule's versions (`read_rule_versions`), its schedule and runs (`read_rule_schedule`),
its standard files (`export_rule_standard_file`, ledgered), the case's rule audit (`read_rule_audit`) and the reader's rights
(`my_rights_route`), run in process for the GOV.UK rules page (`apps/pages/server/rules.ts`; `apps/pages/test/govuk/rule.test.ts`).

**What runs for real:** the app and every route above, their right and the place, the case's viewer check (and the audit's Author
check, `InvestigationAccessManagerDep`, the same refusal for no level as for too low a one but in its own words), the proposers' and
deciders' names, `_only_the_testers_count`, `runs_for_reader`, `schedule_view`, `export_rule_file` (the files made from the rule, none
stored), the export ledger's entry, **the whole of `rule_holds.readable_rule_audit`** (every entry checked by the nodes, links and
transactions it names, read as the reader, withheld whole before paging so the total never counts it), its paging, the names, and the
audit rows.

**What stands in, at the narrowest seam:** the alert queue's stand-ins (`alert_queue_route.py`), with RM2a1's world (`rules_routes.py`)
and this page's own case, readers and rules added only while it runs; the typology rule store's `list_for_case`, `get_listed`,
`versions`, `rule_runs` and `rule_files`, **each within the reader's dataset reach** (`reach_clause`: a reader scoped to datasets reads a
rule of another dataset as missing); the audit store's `list_for_case` (the case's rule audit, newest first, unfiltered: the route
withholds); and the export ledger's `record`, kept per golden so a test can count the entries.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from . import alert_queue_route as queue
from . import rules_routes
from .shapes import Ask, Golden

ROUTE_ID = "rule-routes"
CLOCK_MODULES: tuple[str, ...] = (*rules_routes.CLOCK_MODULES, "services.api.rule_schedule")

CASE = "case-rulebook"
SENTENCE = "rulebook-sentence"
SCHEDULED = "rulebook-scheduled"
SCHEDULED_DRAFT = "rulebook-scheduled-draft"
STRUCTURING = "rulebook-structuring"
#: A rule of a dataset the scoped readers do not reach: not in their list, so its page is the unknown path's.
OUT_OF_REACH = "rulebook-moorland"
#: The audit entry only the SECRET Author may read: it names a node that needs SECRET.
SECRET_ENTRY_ROWS = ["row-restricted-1"]
#: The alerts a rule's page may be opened from (ADR-146 decision 6): one this rule raised, one another rule raised, one hidden from the
#: OFFICIAL Author, and one that is not there.
RAISED = "alert-rulebook-raised"
OTHER_RULES = "alert-rulebook-other"
HIDDEN_RAISED = "alert-rulebook-hidden"
NO_ALERT = "alert-rulebook-none"
AUDIT_ENTRIES = 340

#: This page's readers, beside RM2a1's. Each is scoped to the harbour extract, as a dataset-scoped account is (`Principal.datasets`).
_READERS: dict[str, tuple[str, str, list[str], str]] = {
    "rule-viewer": ("analyst-rule-viewer", "OFFICIAL", ["analyst"], "viewer"),
    "rule-author": ("analyst-rule-author", "OFFICIAL", ["analyst"], "author"),
    "rule-author-secret": ("analyst-rule-author-secret", "SECRET", ["analyst"], "author"),
    "rule-writer": ("writer-rule", "SECRET", ["rule_author"], "author"),
    "rule-no-place": ("engineer-rule", "SECRET", ["data_engineer"], "author"),
}
_PEOPLE = {"analyst-rule-author": "Ari Author", "robin-rules": "Robin Rulewright", "checker-rules": "Chris Checker",
           "analyst-rule-author-secret": "Sasha Secret"}  # fmt: skip

LEDGERS: dict[str, list[Any]] = {}


def _rules_path(rest: str = "") -> str:
    return f"/v1/investigations/{CASE}/rules{rest}"


def _audit(offset: int | None = None) -> Ask:
    return Ask(path=_rules_path("/audit"), query={} if offset is None else {"offset": str(offset)})


ME = Ask(path="/v1/me/rights")


def _explain(alert_id: str) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/alert-queue/{alert_id}")


def goldens() -> list[Golden]:
    one = [Ask(path=_rules_path()), ME, Ask(path="/v1/investigations")]
    return [
        Golden("rule", "rule-author", [
            *one,
            Ask(path=_rules_path(f"/{SENTENCE}/versions")),
            Ask(path=_rules_path(f"/{SCHEDULED}/versions")), Ask(path=_rules_path(f"/{SCHEDULED}/runs")),
            Ask(path=_rules_path(f"/{SCHEDULED_DRAFT}/versions")), Ask(path=_rules_path(f"/{SCHEDULED_DRAFT}/runs")),
            Ask(path=_rules_path(f"/{STRUCTURING}/versions")),
            Ask(path=_rules_path(f"/{SENTENCE}/export.bpmn")), Ask(path=_rules_path(f"/{SENTENCE}/export.dmn")),
            *[_explain(a) for a in (RAISED, OTHER_RULES, HIDDEN_RAISED, NO_ALERT)],
        ]),
        Golden("rule", "rule-viewer", [*one, Ask(path=_rules_path(f"/{STRUCTURING}/versions")), _audit()]),
        # A Rule author holds the place and an Author's level, and not `read_rule_audit`.
        Golden("rule", "rule-writer", [*one, Ask(path=_rules_path(f"/{STRUCTURING}/versions")), _audit()]),
        Golden("changes", "rule-author", [_audit(), _audit(100), _audit(300)]),
        Golden("changes", "rule-author-secret", [_audit(), _audit(100)]),
        Golden("refused", "rule-author", [Ask(path=_rules_path(f"/{OUT_OF_REACH}/versions")),
                                          Ask(path=_rules_path(f"/{OUT_OF_REACH}/export.bpmn"))]),
        Golden("refused", "rule-no-place", [Ask(path=_rules_path()), Ask(path=_rules_path(f"/{SENTENCE}/export.bpmn")), _audit()]),
    ]  # fmt: skip


# ------------------------------------------------------------------------------------------------ the world


def _rules() -> list[Any]:
    from schemas.domain import RuleSentence, SentenceRuleParams, StructuringParams, TypologyRule

    made = datetime(2026, 11, 2, 9, 0, tzinfo=UTC)
    sentence = RuleSentence.model_validate({
        "subject": "Person", "conditions": [{"property": "age", "op": "above", "value": 70}],
        "relationship": {"kind": "linked", "link_type": "PAID", "other_type": "Organisation"},
        "severity": "high",
    })  # fmt: skip
    scheduled = RuleSentence.model_validate({"subject": "Account", "runs": "schedule", "schedule": {"every": "daily", "hour": 6}})
    structuring = StructuringParams(threshold=10000, window_days=7, minimum_count=3)
    return [
        TypologyRule(id=SENTENCE, name="Older people paying companies", investigation_id=CASE, owner_id="robin-rules", created_at=made,
                     dataset_id="harbour-extract", version=2, params=SentenceRuleParams(pattern_id="p-sentence", sentence=sentence)),
        TypologyRule(id=SCHEDULED, name="Accounts checked each morning", investigation_id=CASE, owner_id="robin-rules", created_at=made,
                     trigger="schedule", params=SentenceRuleParams(pattern_id="p-scheduled", sentence=scheduled)),
        TypologyRule(id=SCHEDULED_DRAFT, name="A morning check not yet live", investigation_id=CASE, owner_id="robin-rules",
                     created_at=made, status="draft", trigger="schedule",
                     params=SentenceRuleParams(pattern_id="p-scheduled", sentence=scheduled)),
        TypologyRule(id=STRUCTURING, name="Payments just under the limit", investigation_id=CASE, owner_id="robin-rules", created_at=made,
                     dataset_id="harbour-extract", params=structuring),
        TypologyRule(id=OUT_OF_REACH, name="A moorland rule", investigation_id=CASE, owner_id="robin-rules", created_at=made,
                     dataset_id="moorland-extract", params=structuring),
    ]  # fmt: skip


def _in_reach(rule: Any, principal: Any) -> bool:
    """`reach_clause`, in Python: an unscoped account reads every dataset's; a scoped one its own and a record that names none."""
    return principal.datasets is None or rule.dataset_id is None or rule.dataset_id in principal.datasets


class Rules(rules_routes.Rules):
    """`TypologyRuleStore`'s reads this page reaches, each within the reader's reach, as the real store's `WHERE` is."""

    async def list_for_case(self, investigation_id: str, principal: Any) -> list[Any]:
        mine = [r for r in _rules() if r.investigation_id == investigation_id and _in_reach(r, principal)]
        return mine or await super().list_for_case(investigation_id, principal)

    async def get_listed(self, rule_id: str, investigation_id: str, principal: Any) -> Any:
        from services.api.typology_rules import TypologyRuleNotFoundError

        for r in _rules():
            if r.id == rule_id and r.investigation_id == investigation_id and _in_reach(r, principal):
                return r
        raise TypologyRuleNotFoundError(rule_id)

    async def versions(self, rule_id: str, investigation_id: str, principal: Any) -> list[Any]:
        from schemas.monitoring import RuleVersion

        rule = await self.get_listed(rule_id, investigation_id, principal)
        first = RuleVersion(rule_id=rule.id, version=1, action="deploy", name=rule.name, params=rule.params, trigger=rule.trigger,
                            budget_ms=rule.budget_ms, proposed_by="robin-rules", proposed_at=datetime(2026, 11, 2, 9, 0, tzinfo=UTC),
                            status="applied")  # fmt: skip
        if rule.version < 2:
            return [first]
        second = first.model_copy(update={"version": 2, "action": "change", "proposed_at": datetime(2026, 11, 10, 14, 30, tzinfo=UTC),
                                          "status": "approved", "decided_by": "checker-rules",
                                          "decided_at": datetime(2026, 11, 11, 9, 0, tzinfo=UTC),
                                          "words": "Raised the age from 65 to 70"})  # fmt: skip
        return [first, second]

    async def rule_runs(self, rule_id: str, *, limit: int = 20) -> list[Any]:
        from schemas.monitoring import RuleRun

        if rule_id != SCHEDULED:
            return []
        return [
            RuleRun(id="run-1", rule_id=rule_id, rule_version=1, slot=datetime(2026, 11, 22, 6, 0, tzinfo=UTC),
                    ran_at=datetime(2026, 11, 22, 6, 0, 4, tzinfo=UTC), run_as="robin-rules", outcome="ran", alerts=2,
                    words="Ran and raised 2 alerts."),
            RuleRun(id="run-2", rule_id=rule_id, rule_version=1, slot=datetime(2026, 11, 23, 6, 0, tzinfo=UTC),
                    ran_at=datetime(2026, 11, 23, 6, 0, 3, tzinfo=UTC), run_as="robin-rules", outcome="failed", alerts=0,
                    words="Could not finish: the graph store did not answer in time."),
        ]  # fmt: skip

    async def rule_files(self, rule_id: str, version: int) -> None:
        """No files saved beside this version (one saved before the editor): the files are made from the rule."""
        return None


def _entries() -> list[Any]:
    """The case's rule audit, newest first: 340 entries of the rules every Author may read, and one rows-held entry naming a row whose node
    needs SECRET, written in the middle (so a page that counted it would be off by one from there on)."""
    from schemas.domain import RuleAuditEntry

    start = datetime(2026, 11, 22, 12, 0, tzinfo=UTC)
    kinds = [
        ("rule_evaluated", {"rule_id": STRUCTURING, "findings": 0, "trigger": "post_commit"}),
        ("rule_deployed", {"rule_id": SENTENCE, "words": "Older people paying companies"}),
        ("rows_held", {"rule_id": STRUCTURING, "rows": ["row-1", "row-2"], "reason": "the rule overran its budget", "node_ids": ["n-avery"]}),
    ]
    out = []
    for n in range(AUDIT_ENTRIES):
        action, detail = kinds[n % len(kinds)]
        out.append(RuleAuditEntry(recorded_at=start - timedelta(minutes=n), principal_id="robin-rules", action=action, detail=dict(detail)))
    secret = RuleAuditEntry(recorded_at=start - timedelta(minutes=150, seconds=30), principal_id="analyst-rule-author-secret",
                            action="rows_held", detail={"rule_id": STRUCTURING, "rows": SECRET_ENTRY_ROWS, "node_ids": ["n-restricted"],
                                                        "reason": "a row the rule could not judge"})  # fmt: skip
    out.append(secret)
    return sorted(out, key=lambda e: e.recorded_at, reverse=True)


class Audit(queue.Audit):
    """The audit store: its rows are written nowhere (the route's own), and its rule audit read is the case's, unfiltered."""

    async def list_for_case(self, investigation_id: str, actions: Sequence[str], *, reader: Any) -> list[Any]:
        # S2: the real read withholds another person's private rule's entries for `reader`; these hold no private rule but the
        # reader's own, or hold `readable_rule_audit`'s own withholding, the layer under it, so every entry is given.
        return [e for e in _entries() if e.action in actions] if investigation_id == CASE else []


class Alerts(queue.QueueStore):
    """The queue store, with the reads the rule audit makes of it: no entry here is about an alert."""

    async def cited_by_ids(self, alert_ids: Sequence[str]) -> dict[str, Any]:
        return {a.id: a for a in self.alerts if a.id in set(alert_ids)}

    async def routed_readable(self, alert_ids: Sequence[str], reader: Any) -> set[str]:
        return set(alert_ids)


class Lists(rules_routes.Lists):
    async def markings(self, names: Any) -> dict[str, Any]:
        return {}


def _ledger_of(kept: list[Any]) -> Any:
    """The ledger dependency for one golden: a function of no parameters (FastAPI reads a parameter of an override as a query parameter,
    and would answer a copy of its default list, so a `lambda kept=kept:` records into a list nobody holds)."""

    def ledger() -> Ledger:
        return Ledger(kept)

    return ledger


class Ledger:
    def __init__(self, kept: list[Any]) -> None:
        self.kept = kept

    async def record(self, entry: Any) -> None:
        self.kept.append(entry)


class Names(rules_routes.Names):
    async def display_names(self, ids: Any) -> dict[str, str]:
        ids = list(ids)
        return {**await super().display_names(ids), **{i: _PEOPLE[i] for i in ids if i in _PEOPLE}}


# ------------------------------------------------------------------------------------------------ the run


def _alerts() -> list[Any]:
    """The rulebook case's alerts: one the structuring rule raised, one the sentence rule raised (so not the structuring rule's), and one
    of the structuring rule's whose evidence needs SECRET (so the OFFICIAL Author's explanation of it is refused as a missing one is)."""
    from schemas.domain import Alert, AlertMode

    def alert(id_: str, rule: str, nodes: list[str], words: str, **more: Any) -> Any:
        return Alert(id=id_, rule_id=f"typology:{rule}", owner_id="deployer", mode=AlertMode.FULL, referent_node_ids=nodes,
                     investigation_id=CASE, created_at=datetime(2026, 11, 21, 9, 0, tzinfo=UTC), dataset_id="harbour-extract",
                     typology="structuring", words=words, **more)  # fmt: skip

    return [
        alert(RAISED, STRUCTURING, ["n-jordan"], "Payments just under the limit from n-jordan"),
        alert(OTHER_RULES, SENTENCE, ["n-avery"], "An older person paying a company"),
        alert(HIDDEN_RAISED, STRUCTURING, ["n-jordan", "n-restricted"], "Payments through n-restricted", edge_ids=["e-restricted"]),
    ]


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from ontology.handling import load_uk_le_scheme
    from schemas.domain import Principal
    from services.api.app import (
        app,
        get_audit,
        get_export_ledger,
        get_handling_scheme,
        get_hotlists_store,
        get_monitors_store,
        get_optional_screening_lists,
        get_patterns_store,
        get_principal_names,
        get_screening_lists,
        get_typology_rules,
    )

    rules_routes._with_this_world(monkeypatch)
    monkeypatch.setitem(queue.CASES, "rulebook", (CASE, "Rulebook"))
    for name, (id_, clearance, roles, level) in _READERS.items():
        principal = Principal(id=id_, clearance=clearance, org_unit="unit-1", roles=roles, datasets=["harbour-extract"])
        monkeypatch.setitem(queue.READERS, name, queue.Reader(principal, {CASE: level}))
    everything = queue.everything
    monkeypatch.setattr(queue, "everything", lambda: [*everything(), *_alerts()])
    out: dict[str, Any] = {}
    for golden in chosen:
        # One export ledger per golden, so a test can count what each golden's downloads recorded.
        kept = LEDGERS.setdefault(golden.name, [])
        kept.clear()
        app.dependency_overrides.update({
            get_typology_rules: Rules, get_optional_screening_lists: Lists, get_screening_lists: Lists,
            get_export_ledger: _ledger_of(kept), get_monitors_store: lambda: rules_routes.Watches("monitor"),
            get_patterns_store: rules_routes.Patterns, get_handling_scheme: load_uk_le_scheme,
        })  # fmt: skip
        extra = {get_principal_names: Names, get_audit: Audit, get_hotlists_store: lambda: rules_routes.Watches("hotlist")}
        out.update(queue.answer([golden], monkeypatch, ROUTE_ID, extra=extra, store=Alerts))
    return out
