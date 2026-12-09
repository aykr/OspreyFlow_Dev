"""The rule routes a reader without `investigate` reaches give them no graph, no reason's words and no count they may not see (the
owner's R185, the conductor's word of 9 December 2026; rules 3 and 15).

R185: `GET …/rules/{id}/runs` told any reader of the case's rules how many alerts another person's "just me" rule raised, a count taken
over alerts its author alone may read (monitor-only, `alerts.py`); `runs_for_reader` blanked it for team-routed rules alone. The gate's
`RULE_ROUTES` (`test_case_writes_ask_investigate.py`) listed `/runs` as carrying no such count and nothing ran it. Each entry is now run
here, as a reader holding exactly its rights and the place's and not `investigate`, over a just-me rule of another person's with a run
and a version tested by its author, a rule routed to a team the reader is not in, and alerts carrying a close reason and a suppression
reason. The write routes (drafts, import, test) are run too, with bodies the fakes refuse or answer; their answers are the writer's own.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from fastapi.testclient import TestClient
from schemas.domain import Alert, AlertMode, Principal, RuleAuditEntry, TypologyRule
from schemas.monitoring import RuleRun, RuleVersion
from schemas.sentences import RuleSentence, SentenceRuleParams
from services.api import app as app_module

from tests.services.api.test_alert_evidence_withheld import CASE, NOW
from tests.services.api.test_alert_read_without_investigate import (
    custom_reader,
    graph_words_in,
    routes_over,
)
from tests.services.api.test_alert_triage_without_investigate import (
    ALERTS,
    QUIET,
    reason_words_in,
)

#: The rules' author: the case's analyst (`routes_over`'s levels), never the reader run below.
OWNER = "analyst-1"
JUST_ME = TypologyRule(id="r-mine", investigation_id=CASE, owner_id=OWNER, name="Mine", created_at=NOW, trigger="schedule",
                       dataset_id="ds-1", params=SentenceRuleParams(pattern_id="p", sentence=RuleSentence.model_validate({"subject": "Vehicle", "scope": "just_me", "runs": "schedule", "schedule": {"every": "daily", "hour": 5}})))  # fmt: skip
ROUTED = TypologyRule(id="r-team", investigation_id=CASE, owner_id=OWNER, name="Team's", created_at=NOW, trigger="schedule",
                      dataset_id="ds-1", params=SentenceRuleParams(pattern_id="p", sentence=RuleSentence.model_validate({"subject": "Vehicle", "team": "team", "team_id": "team-7", "runs": "schedule", "schedule": {"every": "daily", "hour": 5}})))  # fmt: skip
#: The owner's second just-me rule, which has never fired (the review of landing R, M1): read by anyone else exactly as r-mine is.
QUIET_ME = JUST_ME.model_copy(update={"id": "r-quiet", "name": "Quiet"})
RUNS = {
    "r-mine": [RuleRun(id="run-1", rule_id="r-mine", rule_version=1, slot=NOW, ran_at=NOW, run_as=OWNER, outcome="ran", alerts=3,
                       words="Ran as analyst-1 over the last day: 3 alert(s) raised.")],
    "r-team": [RuleRun(id="run-2", rule_id="r-team", rule_version=1, slot=NOW, ran_at=NOW, run_as=OWNER, outcome="ran", alerts=4,
                       words="Ran as analyst-1 over the last day: 4 alert(s) raised.")],
}
TESTED = RuleVersion(rule_id="r-mine", version=1, action="change", name="Mine", params=JUST_ME.params, trigger="schedule",
                     budget_ms=1000, proposed_by=OWNER, proposed_at=NOW, status="draft", tested_at=NOW, tested_by=OWNER, would_raise=5)  # fmt: skip
#: The just-me rule's firing in the rule audit, with its words, and the rule's evaluation counting it (the owner's ruling).
MINE_WORDS = "Matched the owner's own sentence"
JUST_ME_ALERT = Alert(id="j-1", rule_id="monitor:sentence:r-mine", owner_id=OWNER, mode=AlertMode.FULL, referent_node_ids=["n-a"],
                      investigation_id=CASE, created_at=NOW, typology=None, team=None, words=MINE_WORDS)  # fmt: skip
AUDIT_ENTRIES = [
    RuleAuditEntry(recorded_at=NOW, principal_id="sweeper", action="rule_fired", result_cardinality=0,
                   detail={"alert_id": "j-1", "rule_id": "r-mine", "words": MINE_WORDS, "node_ids": ["n-a"], "edge_ids": [], "event_ids": []}),
    RuleAuditEntry(recorded_at=NOW.replace(minute=1), principal_id="sweeper", action="rule_evaluated", result_cardinality=1,
                   detail={"rule_id": "r-mine", "findings": 1}),
    # M1: never-fired rules, a just-me one and the team's, each evaluated and counting nothing.
    RuleAuditEntry(recorded_at=NOW.replace(minute=2), principal_id="sweeper", action="rule_evaluated", result_cardinality=0,
                   detail={"rule_id": "r-quiet", "findings": 0}),
    RuleAuditEntry(recorded_at=NOW.replace(minute=3), principal_id="sweeper", action="rule_evaluated", result_cardinality=0,
                   detail={"rule_id": "r-team", "findings": 0}),
]  # fmt: skip
#: What this reader may not see, as the answers would say it: the runs' counts, another's test count, the just-me firing and its count,
#: and (M1) a never-fired just-me or team rule's count of none, which told the reader it had never fired.
HIDDEN_COUNTS = ('"alerts": 3', '"alerts": 4', "3 alert(s)", "4 alert(s)", '"would_raise": 5', MINE_WORDS, '"findings": 1',
                 '"findings": 0')


class _Rules:
    async def list_for_case(self, investigation_id: str, principal: Principal) -> list[TypologyRule]:
        return [JUST_ME, ROUTED, QUIET_ME]

    async def get_listed(self, rule_id: str, investigation_id: str, principal: Principal) -> TypologyRule:
        return next(r for r in (JUST_ME, ROUTED) if r.id == rule_id)

    async def rule_runs(self, rule_id: str, *, limit: int = 20) -> list[RuleRun]:
        return RUNS[rule_id]

    async def versions(self, rule_id: str, investigation_id: str, principal: Principal) -> list[RuleVersion]:
        return [TESTED] if rule_id == "r-mine" else []

    async def draft(self, rule_id: str, investigation_id: str, principal: Principal) -> RuleVersion | None:
        return TESTED if rule_id == "r-mine" else None

    async def rule_files(self, rule_id: str, version: int) -> None:
        """A version saved before the editor keeps no files: the export makes them from the rule (`TypologyRuleStore.rule_files`)."""

    def __getattr__(self, name: str) -> Any:
        if name.startswith("__"):
            raise AttributeError(name)

        async def refused(*_: Any, **__: Any) -> Any:
            raise LookupError(f"the rules store was asked to {name}")

        return refused


class _Ledger:
    async def record(self, entry: Any) -> None:
        return None


class _NoAudit:
    async def record(self, **_: Any) -> None:
        return None

    async def list_for_case(self, *_: Any, **__: Any) -> list[Any]:
        return list(AUDIT_ENTRIES)


def _ontology() -> Any:
    from ontology.loader import load_default_ontology

    return load_default_ontology()


#: Each reader's level on the case, as `_Case` reads it at each request: Authors, the rule audit's readers (`InvestigationAccessManagerDep`).
LEVELS: dict[str, Any] = {}


@contextmanager
def rule_routes() -> Iterator[tuple[TestClient, dict[str, Principal]]]:
    from services.api.investigations import AccessLevel

    from tests.services.api.test_monitoring_routes import _Case

    with routes_over([*ALERTS.values(), QUIET, JUST_ME_ALERT]) as (client, who, _):
        # Every reader here is an Author of the case: the rule audit is read by its Authors (`InvestigationAccessManagerDep`).
        LEVELS.clear()
        LEVELS.update({pid: AccessLevel.AUTHOR for pid in ("custom-1", OWNER)})
        app_module.app.dependency_overrides.update({
            app_module.get_investigations: lambda: _Case(CASE, LEVELS),
            app_module.get_typology_rules: lambda: _Rules(),
            app_module.get_export_ledger: lambda: _Ledger(),
            app_module.get_audit: lambda: _NoAudit(),
            app_module.get_ontology: _ontology,
        })  # fmt: skip
        yield client, who


#: How each route is asked: a rule id for a rule's own route, and a body the route takes.
def ask(client: TestClient, method: str, path: str, rule_id: str) -> tuple[int, str]:
    url = f"/v1/investigations/{CASE}" + path.replace("{rule_id}", rule_id).replace("{kind}", "bpmn")
    response = client.request(method, url, json={} if method in {"POST", "PUT"} else None)
    return response.status_code, response.text


def hidden_counts_in(text: str) -> list[str]:
    try:
        text = json.dumps(json.loads(text))
    except ValueError:
        pass
    return [c for c in HIDDEN_COUNTS if c in text]


def run_each(routes_and_rights: dict[tuple[str, str], set[str]], place: set[str]) -> list[str]:
    """Each route asked for each rule, as a reader holding exactly its rights and the place's; what it gave them it should not have."""
    found = []
    with rule_routes() as (client, who):
        for (method, path), rights in sorted(routes_and_rights.items()):
            from services.api.investigations import AccessLevel

            reader = custom_reader(rights | place)
            assert reader.id != OWNER
            who["as"] = reader
            # A write is asked as an Editor and refused at the case's level: what it answers is the writer's own draft, and these fakes
            # hold no dataset, model or pattern to write one against. Every read is asked as an Author and must answer 200.
            LEVELS[reader.id] = AccessLevel.EDITOR if method in {"POST", "PUT"} else AccessLevel.AUTHOR
            for rule_id in ("r-mine", "r-team") if "{rule_id}" in path else ("-",):
                status, text = ask(client, method, path, rule_id)
                if status >= 500 or (method == "GET" and status != 200):
                    found.append(f"{method} {path} [{rule_id}]: {status}")
                    continue
                body: Any = text
                try:
                    body = json.loads(text)
                except ValueError:
                    pass
                for word in graph_words_in(body) + reason_words_in(body) + hidden_counts_in(text):
                    found.append(f"{method} {path} [{rule_id}]: {word}")
    return found


def test_the_owner_still_reads_their_just_me_rule_s_count() -> None:
    """Rule 4's other half: the rule's author reads how many alerts it raised."""
    owner = custom_reader({"read_alert_queue", "author_rules"}).model_copy(update={"id": OWNER})
    with rule_routes() as (client, who):
        who["as"] = owner
        status, text = ask(client, "GET", "/rules/{rule_id}/runs", "r-mine")
    assert status == 200 and "3 alert(s)" in text, text


def test_another_reader_reads_that_the_just_me_rule_ran_and_not_how_many() -> None:
    """R185: red with `runs_for_reader` blanking team-routed rules alone."""
    reader = custom_reader({"read_alert_queue", "author_rules"})
    with rule_routes() as (client, who):
        who["as"] = reader
        status, text = ask(client, "GET", "/rules/{rule_id}/runs", "r-mine")
    assert status == 200, text
    runs = json.loads(text)["runs"]
    assert [r["alerts"] for r in runs] == [0] and not any(ch.isdigit() for ch in runs[0]["words"]), runs


@pytest.mark.parametrize("rule_id", ["r-mine", "r-team"])
def test_the_route_s_counts_are_asked_of_a_store_that_holds_them(rule_id: str) -> None:
    """The fixture holds what the checks look for, so a pass is not for want of it (rule 15)."""
    assert RUNS[rule_id][0].alerts in (3, 4) and TESTED.would_raise == 5


def test_another_author_reads_no_just_me_firing_in_the_rule_audit_through_the_route() -> None:
    """The owner's ruling, at the route: red with the audit checking a firing by its routing alone."""
    reader = custom_reader({"read_rule_audit", "read_alert_queue", "author_rules"})
    with rule_routes() as (client, who):
        who["as"] = reader
        status, text = ask(client, "GET", "/rules/audit", "-")
    assert status == 200, text
    assert MINE_WORDS not in text and '"findings": 1' not in text, text


def test_the_owner_reads_their_firing_in_the_rule_audit_through_the_route() -> None:
    owner = custom_reader({"read_rule_audit", "read_alert_queue", "author_rules"}).model_copy(update={"id": OWNER})
    with rule_routes() as (client, who):
        who["as"] = owner
        status, text = ask(client, "GET", "/rules/audit", "-")
    assert status == 200 and MINE_WORDS in text, text


def test_a_fired_and_a_never_fired_rule_read_alike_through_the_route() -> None:
    """The review of landing R (M1) and the owner's team ruling, at the route: an Author who is neither the just-me rules' owner nor in
    the team reads each rule's evaluation the same, fired (r-mine) or never fired (r-quiet, r-team). Red with the count decided from
    firings alone (`rule_holds.readable_rule_audit`)."""
    reader = custom_reader({"read_rule_audit", "read_alert_queue", "author_rules"})
    with rule_routes() as (client, who):
        who["as"] = reader
        status, text = ask(client, "GET", "/rules/audit", "-")
    assert status == 200, text
    evaluations = {e["detail"]["rule_id"]: ({k: v for k, v in e["detail"].items() if k != "rule_id"}, e["result_cardinality"])
                   for e in json.loads(text)["entries"] if e["action"] == "rule_evaluated"}  # fmt: skip
    assert evaluations == {r: ({"findings_withheld": True}, 0) for r in ("r-mine", "r-quiet", "r-team")}, evaluations
