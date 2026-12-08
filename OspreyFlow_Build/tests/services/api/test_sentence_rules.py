"""A sentence rule on the load path (`spec/06_DECISIONS.md` ADR-133 decision 1, stage (b)), through
ADR-109's `RuleGate`: its drawn pattern read afresh as its author, its last blanks (severity, team,
scope, hold) carried out.

The stores the gate writes to are recorders here (the queue, the audit, the signature set); the
graph is `test_rule_sentences._Graph`, which applies the adapters' access predicate on every read,
grown to take the `Alert` node a case rule writes. Postgres's own reading of a deployment-wide
rule is `test_sentence_rule_store.py`'s.

What a mistake would do, and the case that catches it:
- an alert without the sentence's severity or team — `test_a_case_sentence_raises_its_alert_with_its_severity_and_team`;
- a "just me" alert reaching the case team or the case's graph — `test_a_just_me_sentence_alerts_its_author_alone_and_writes_nothing_to_the_graph`;
- a "hold" hit loading anyway — `test_a_hold_sentence_holds_a_hits_rows_and_raises_no_alert`;
- a rule run on a pattern no longer its author's — `test_a_sentence_whose_pattern_is_no_longer_its_authors_does_not_run`;
- a deployment-wide rule judging beyond the loading case's datasets — `test_a_deployment_wide_sentence_judges_within_the_loading_cases_datasets`.
"""

from __future__ import annotations

from typing import Any

import pytest
from services.api.pattern_store import PatternNotFoundError
from services.api.rule_evaluation import RuleGate
from services.api.rule_sentences import compile_pattern

from schemas.domain import (
    Alert,
    Handling,
    NodeWrite,
    PatternQuery,
    Principal,
    SavedPattern,
    TypologyRule,
)
from schemas.sentences import RuleSentence, SentenceRuleParams
from tests.services.api.test_rule_sentences import (
    AUTHOR,
    CASE,
    NOW,
    ONTOLOGY,
    SCHEME,
    _Graph,
    _node,
    _provenance,
)


class _WritingGraph(_Graph):
    """`_Graph`, taking the `Alert` node and links a case rule writes, and recording them."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.written: list[Any] = []

    async def begin_transaction(self) -> str:
        return "tx-1"

    async def commit_transaction(self, tx: str) -> None:
        return None

    async def rollback_transaction(self, tx: str) -> None:
        return None

    async def upsert_nodes(self, nodes: list[Any], tx: str) -> list[str]:
        self.written.extend(nodes)
        return [n.id for n in nodes]

    async def upsert_edges(self, edges: list[Any], tx: str) -> list[str]:
        self.written.extend(edges)
        return [e.id for e in edges]

    async def get_node(self, node_id: str, principal: Principal) -> Any:
        found = await self.get_nodes([node_id], principal)
        return found[0] if found else None

    async def get_edges(self, edge_ids: list[str], principal: Principal) -> list[Any]:
        return []


class _Recorder:
    def __init__(self) -> None:
        self.alerts: list[Alert] = []
        self.audit: list[dict[str, Any]] = []
        self.signatures: set[str] = set()
        self.held: list[Any] = []

    async def save(self, alert: Alert, handlings: Any = None) -> None:
        self.alerts.append(alert)

    async def record(self, **entry: Any) -> None:
        self.audit.append(entry)

    async def sismember(self, key: str, value: str) -> int:
        return int(value in self.signatures)

    async def sadd(self, key: str, value: str) -> int:
        self.signatures.add(value)
        return 1

    async def hold(self, rows: Any) -> None:
        self.held.extend(rows)


class _Patterns:
    def __init__(self, pattern: PatternQuery, owner: str = AUTHOR.id) -> None:
        self.pattern, self.owner = pattern, owner

    async def get_authorized(self, pattern_id: str, principal: Principal, *, version: int | None = None) -> SavedPattern:
        # The store holds this one version: any other asked for is not found, as the real store answers (M-R1).
        if principal.id != self.owner or version not in (None, 1):
            raise PatternNotFoundError(pattern_id)
        return SavedPattern(id="s1", pattern_id=pattern_id, version=1, name="Rule", owner_id=self.owner,
                            created_at=NOW, definition=self.pattern)  # fmt: skip


def _rule(sentence: RuleSentence) -> TypologyRule:
    return TypologyRule(id="rule-s", investigation_id=CASE, owner_id=AUTHOR.id, name="Listed people",
                        created_at=NOW, trigger=sentence.runs,
                        params=SentenceRuleParams(pattern_id="pat-1", sentence=sentence))  # fmt: skip


def _gate(rule: TypologyRule, graph: _Graph, recorder: _Recorder, *, owner: str = AUTHOR.id,
          loader: Principal = AUTHOR, author: Principal = AUTHOR) -> RuleGate:  # fmt: skip
    assert isinstance(rule.params, SentenceRuleParams)

    async def principal_for_owner(owner_id: str) -> Principal | None:
        return author if owner_id == author.id else None

    return RuleGate(rules=[rule], investigation_id=CASE, graph=graph, analytics=None, scheme=SCHEME,  # type: ignore[arg-type]
                    alert_store=recorder, audit=recorder, valkey=recorder, principal_for_owner=principal_for_owner,  # type: ignore[arg-type]
                    loader=loader, held_store=recorder, ontology=ONTOLOGY,  # type: ignore[arg-type]
                    patterns=_Patterns(compile_pattern(rule.params.sentence, ONTOLOGY), owner))  # type: ignore[arg-type]  # fmt: skip


LISTED = {"conditions": [{"op": "one_of", "property": "listing", "values": ["sanction", "pep"]}]}


def _write(node_id: str, marking: str = "OFFICIAL", **properties: Any) -> NodeWrite:
    return NodeWrite(id=node_id, type="Person", properties=properties, provenance=_provenance(),
                     handling=Handling(classification=marking, handling_code="P", owning_unit="unit-1",
                                       originator="unit-1"),
                     created_by="loader", created_at=NOW)  # fmt: skip


async def test_a_case_sentence_raises_its_alert_with_its_severity_and_team() -> None:
    sentence = RuleSentence.model_validate({"subject": "Person", **LISTED, "severity": "high", "team": "my_team"})
    graph, recorder = _WritingGraph([_node("p1", "Person", family_name="Okafor", listing="pep")]), _Recorder()
    gate = _gate(_rule(sentence), graph, recorder)
    notes = await gate.post_commit([], load_id="load-1", written=[_write("p1", listing="pep")])
    (alert,) = recorder.alerts
    assert (alert.rule_id, alert.typology, alert.severity, alert.team) == ("typology:rule-s", "sentence", "high", "unit-1")
    assert alert.referent_node_ids == ["p1"]
    assert alert.words is not None and alert.words.startswith("Okafor (Person)")
    assert "raise a high-severity alert for my team" in alert.words
    assert [w.type for w in graph.written if hasattr(w, "properties")][:1] == ["Alert"]
    assert notes == ["Rule “Listed people” raised 1 alert(s)."]
    # Once per finding: the same load again raises nothing new.
    await gate.post_commit([], load_id="load-2", written=[_write("p1", listing="pep")])
    assert len(recorder.alerts) == 1


async def test_a_rule_runs_at_a_load_only_as_an_author_who_may_have_written_it() -> None:
    """ADR-146 Amendment 6 decision 13 (the orchestrator's review of L2.11, item 3): a rule runs as
    its author only while they hold `author_rules` or `deploy_rules`, at a load as on a schedule.
    A Rule author's runs; one who has lost both rights raises nothing, and says why. Red with
    `RuleGate._deployer`'s check removed: the rule raised as someone who may no longer write one."""
    sentence = RuleSentence.model_validate({"subject": "Person", **LISTED})
    for roles, raised in ((["rule_author"], 1), (["reports_viewer"], 0)):
        graph, recorder = _WritingGraph([_node("p1", "Person", family_name="Okafor", listing="pep")]), _Recorder()
        author = AUTHOR.model_copy(update={"roles": roles})
        notes = await _gate(_rule(sentence), graph, recorder, author=author).post_commit(
            [], load_id="load-1", written=[_write("p1", listing="pep")])  # fmt: skip
        assert len(recorder.alerts) == raised, roles
        if not raised:
            assert notes == ["Rule “Listed people” could not run after the load: the rule's deployer could not be resolved."]


async def test_a_just_me_sentence_alerts_its_author_alone_and_writes_nothing_to_the_graph() -> None:
    sentence = RuleSentence.model_validate({"subject": "Person", **LISTED, "scope": "just_me"})
    graph, recorder = _Graph([_node("p1", "Person", family_name="Okafor", listing="pep")]), _Recorder()
    await _gate(_rule(sentence), graph, recorder).post_commit([], load_id="load-1", written=[_write("p1")])
    (alert,) = recorder.alerts  # `_Graph` refuses every write: none was asked for
    assert (alert.rule_id, alert.typology, alert.team, alert.alert_node_id) == ("monitor:sentence:rule-s", None, None, None)
    assert alert.owner_id == AUTHOR.id
    assert not [e for e in recorder.audit if e["action"] == "alert_node_withheld"]


async def test_a_sentence_routed_to_a_team_names_it_and_writes_no_alert_node() -> None:
    """ADR-146 decision 8: *Alert goes to* a named team writes the team on the alert, and puts no
    `Alert` node in the case's graph, which would carry the finding's words to every member who may
    read its markings, the team's or not (rule 3). Red with the node written as a case rule's."""
    sentence = RuleSentence.model_validate(
        {"subject": "Person", **LISTED, "severity": "high", "team": "team", "team_id": "team-7"})
    graph, recorder = _Graph([_node("p1", "Person", family_name="Okafor", listing="pep")]), _Recorder()
    await _gate(_rule(sentence), graph, recorder).post_commit([], load_id="load-1", written=[_write("p1")])
    (alert,) = recorder.alerts  # `_Graph` refuses every write: none was asked for
    assert (alert.rule_id, alert.typology, alert.routed_team) == ("typology:rule-s", "sentence", "team-7")
    assert alert.alert_node_id is None
    assert "for its team alone" in (alert.words or "")
    assert not [e for e in recorder.audit if e["action"] == "alert_node_withheld"]


def test_a_sentence_names_its_team_exactly_when_it_goes_to_a_team() -> None:
    for wrong in ({"team": "team"}, {"team": "case", "team_id": "team-7"}):
        with pytest.raises(ValueError, match="names the team"):
            RuleSentence.model_validate({"subject": "Person", **wrong})


async def test_a_hold_sentence_holds_a_hits_rows_and_raises_no_alert() -> None:
    sentence = RuleSentence.model_validate({"subject": "Person", **LISTED, "runs": "pre_commit", "on_hit": "hold"})
    recorder = _Recorder()
    gate = _gate(_rule(sentence), _Graph([]), recorder)
    written = [_write("p1", listing="pep", family_name="A"), _write("p2", listing="adverse_media", family_name="B")]
    written[1] = written[1].model_copy(update={"provenance": written[1].provenance.model_copy(
        update={"sources": [written[1].provenance.sources[0].model_copy(update={"locator": "row 2"})]})})  # fmt: skip
    verdict = await gate.pre_commit([], "tx-1", load_id="load-1", unseen=None, written=written)
    assert sorted(verdict.hold) == [1]  # p1's row; p2 matches nothing
    rule, reason = verdict.hold[1]
    # L2.8b's Q2: the rule and its typology, never the finding's words, which name what its deployer
    # read and a reviewer of the row may not (red before: "it matched: A (Person) …").
    assert reason.startswith(f"it matched “{rule.name}”") and "A (Person)" not in reason
    assert verdict.findings == [] and recorder.alerts == []
    assert "held for review" in verdict.notes[0]


async def test_a_sentence_whose_pattern_is_no_longer_its_authors_does_not_run() -> None:
    sentence = RuleSentence.model_validate({"subject": "Person", **LISTED})
    recorder = _Recorder()
    gate = _gate(_rule(sentence), _Graph([_node("p1", "Person", listing="pep")]), recorder, owner="someone-else")
    notes = await gate.post_commit([], load_id="load-1", written=[_write("p1", listing="pep")])
    assert recorder.alerts == []
    assert "no longer its author's to read" in notes[0]
    assert [e["action"] for e in recorder.audit] == ["rule_failed"]


async def test_a_deployment_wide_sentence_judges_within_the_loading_cases_datasets() -> None:
    sentence = RuleSentence.model_validate({"subject": "Person", **LISTED, "scope": "deployment"})
    admin = Principal(id=AUTHOR.id, clearance="OFFICIAL", org_unit="unit-1", datasets=None)
    loader = AUTHOR.model_copy(update={"datasets": ["ds-case"]})
    seen: list[Principal] = []

    class _Watching(_WritingGraph):
        async def get_nodes(self, node_ids: Any, principal: Principal) -> Any:
            seen.append(principal)
            return await super().get_nodes(node_ids, principal)

    recorder = _Recorder()
    gate = _gate(_rule(sentence), _Watching([_node("p1", "Person", listing="pep")]), recorder,
                 loader=loader, author=admin)  # fmt: skip
    await gate.post_commit([], load_id="load-1", written=[_write("p1", listing="pep")])
    as_author = [p for p in seen if p.id == AUTHOR.id]  # the marking read is the service's own
    assert as_author and all(p.datasets == ["ds-case"] for p in as_author)
    (alert,) = recorder.alerts
    assert alert.dataset_id == "ds-case"


@pytest.mark.parametrize("scope", ["this_case", "deployment"])
def test_a_rule_says_the_sentence_runs_when_it_says(scope: str) -> None:
    sentence = RuleSentence.model_validate({"subject": "Person", "scope": scope})
    with pytest.raises(ValueError, match="the rule runs then"):
        TypologyRule(id="r", investigation_id=CASE, owner_id="a", name="n", created_at=NOW, trigger="pre_commit",
                     params=SentenceRuleParams(pattern_id="p", sentence=sentence))  # fmt: skip


def test_a_template_rule_just_for_its_author_raises_their_alert_alone_and_no_node() -> None:
    """ADR-146 Amendment 6 decision 12 (the orchestrator's ruling on item 2): a pattern or template
    rule made through `POST …/rules` is just for its author, as a just-me sentence is: its alert a
    monitor-kind row for them (no typology, so the case's queue and teams never hold it) and no
    `Alert` node in the case's graph. Red with `is_just_me` reading sentences alone: the template's
    alert was the case's typology alert, with a node every member could read."""
    from services.api.rule_evaluation import Finding, alert_row
    from services.api.sentence_rules import writes_no_alert_node

    rule = TypologyRule.model_validate({
        "id": "rule-t", "investigation_id": CASE, "owner_id": AUTHOR.id, "name": "Large cash",
        "params": {"typology": "large_cash", "threshold": 10000}, "trigger": "post_commit",
        "created_at": "2026-11-10T00:00:00Z", "dataset_id": "ds-1", "just_me": True,
    })  # fmt: skip
    finding = Finding(rule=rule, deployer=AUTHOR, typology="large_cash", subject="a1", refs=("a1",),
                      words="Large cash on a1", node_ids=["a1"])  # fmt: skip
    alert = alert_row(finding, None, CASE)
    assert (alert.rule_id, alert.typology, alert.team, alert.owner_id) == (
        "monitor:sentence:rule-t", None, None, AUTHOR.id)  # fmt: skip
    assert writes_no_alert_node(rule)
