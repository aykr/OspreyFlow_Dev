"""The rule audit's `_owners_alone` and the queue's own query say the same of every alert a rule's firing makes (the review of landing R,
S1; rules 3 and 15).

`rule_holds._owners_alone` decides in Python whether a firing's alert is its owner's alone, so the rule audit withholds the firing from
everyone else; the queue decides the same in SQL (`alerts._AUDIENCE_SQL`, `'owner'`). The two are copies, so they could drift apart.
This ties them on the real store: each shape of alert a rule's firing can make, made by the writer itself (`rule_evaluation.alert_row`,
the only maker of an alert a `rule_fired` entry is about, through `_raise_row`), is saved to Postgres and read back through the queue
(`AlertStore.list_queue`) as its owner, and `_owners_alone` must say "owner's alone" exactly where the store's audience is `owner`.

The shapes are every branch of `sentence_rules.sentence_alert_fields`: a template rule just for its author, a typology rule, and a
sentence rule just for its author, for the case, for the author's team, routed to a named team, and deployment-wide.

Not covered, and why: a hotlist's, a drawn watch's or a summary-mode alert never has a `rule_fired` entry, so the audit never asks
`_owners_alone` of one. For those shapes the two predicates do differ today (the SQL counts a drawn watch, a hotlist whose audience is not
the team, and a summary-mode team watch as the owner's); the report to the conductor names it.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from services.api.alerts import AlertStore
from services.api.config import PostgresConfig
from services.api.rule_evaluation import alert_row
from services.api.rule_holds import _owners_alone

from conduit_common.identity import new_id
from schemas.domain import Principal, StructuringParams, TypologyRule
from schemas.sentences import RuleSentence, SentenceRuleParams

pytestmark = pytest.mark.store

TEAM = "team-s1"
OWNER = Principal(id="owner-s1", clearance="SECRET", org_unit="unit-s1", roles=["analyst", f"role:{TEAM}"], datasets=["ds-s1"])
_MADE = datetime(2026, 12, 9, tzinfo=UTC)


def _sentence(**sentence: Any) -> SentenceRuleParams:
    return SentenceRuleParams(pattern_id="p-s1", sentence=RuleSentence.model_validate({"subject": "Person", **sentence}))


#: One rule for each branch of `sentence_alert_fields`.
SHAPES: dict[str, dict[str, Any]] = {
    "template just for its author": {"just_me": True, "params": StructuringParams(threshold=10000, window_days=7, minimum_count=3)},
    "typology rule": {"params": StructuringParams(threshold=10000, window_days=7, minimum_count=3)},
    "sentence just for its author": {"params": _sentence(scope="just_me")},
    "sentence for the case": {"params": _sentence()},
    "sentence for the author's team": {"params": _sentence(team="my_team")},
    "sentence routed to a team": {"params": _sentence(team="team", team_id=TEAM)},
    "deployment-wide sentence": {"params": _sentence(scope="deployment")},
}


@pytest.fixture
async def store() -> AsyncIterator[AlertStore]:
    alerts = await AlertStore.connect(PostgresConfig.from_env().dsn)
    yield alerts
    await alerts.close()


async def test_owners_alone_says_what_the_queues_own_query_says_of_every_alert_a_firing_makes(store: AlertStore) -> None:
    case = f"case-{new_id()}"
    made: dict[str, Any] = {}
    try:
        for name, fields in SHAPES.items():
            rule = TypologyRule(id=f"r-{new_id()}", name=name, investigation_id=case, owner_id=OWNER.id, created_at=_MADE,
                                dataset_id="ds-s1", **fields)  # fmt: skip
            finding = SimpleNamespace(rule=rule, deployer=OWNER, typology="structuring", node_ids=["n-s1"], words=name,
                                      edge_ids=[], events=[], window=None, citations=[])  # fmt: skip
            alert = alert_row(finding, None, case)  # type: ignore[arg-type]  # the writer's own maker, at its call site
            await store.save(alert)
            made[alert.id] = (name, alert)
        rows = {row.alert.id: row for row in await store.list_queue(case, OWNER)}
    finally:  # Prompt L: a live test removes what it writes to a shared stack
        async with store._pool.acquire() as conn:  # noqa: SLF001 - the test's own clean-up
            await conn.execute("DELETE FROM alerts WHERE investigation_id = $1", case)
    # The owner reads every one of them, so the store said its audience for each (the test cannot pass for want of a row).
    assert set(rows) == set(made), sorted(name for i, (name, _) in made.items() if i not in rows)
    differ = {name: (rows[i].audience, _owners_alone(alert)) for i, (name, alert) in made.items()
              if (rows[i].audience == "owner") != _owners_alone(alert)}  # fmt: skip
    assert differ == {}, differ
    # Both kinds are among the shapes, so the comparison is of something: an owner's-alone alert and one that is not.
    assert {rows[i].audience == "owner" for i in made} == {True, False}


async def test_every_copy_of_a_private_rule_agrees_on_a_live_row_of_every_shape(store: AlertStore) -> None:
    """The clearing of 87fa3b6d0 (rule 12): what readers depend on is SQL, `private_rule_sql` and `owner_clause` (another person's
    private rule is not in their list, their audit or a held row's name), so it is tied on the real store to the store's own word
    (`kept_just_for_its_owner`, which the alert path agrees with: `test_private_rule_shapes.py`) and to the other copies,
    `sentence_rules.is_just_me` and `rule_schedule._just_me`. Every rule shape and every shape a draft leaves (the column kept) is
    saved as a row; the five answers must be one for each."""
    from services.api.rule_schedule import _just_me
    from services.api.sentence_rules import is_just_me
    from services.api.typology_rules import kept_just_for_its_owner, owner_clause, private_rule_sql

    from tests.services.api.test_private_rule_shapes import DRAFTS, RULES

    shapes: dict[str, tuple[bool, Any]] = {**RULES, **{f"{r}, its draft {d}": (RULES[r][0], DRAFTS[d]) for r in RULES for d in DRAFTS}}
    case = f"case-{new_id()}"
    other = Principal(id="other-s1", clearance="SECRET", org_unit="unit-s1", roles=["analyst"])
    ids = {name: f"r-{new_id()}" for name in shapes}
    async with store._pool.acquire() as conn:  # noqa: SLF001 - the rows the readers' SQL reads, written as the store writes them
        try:
            for name, (just_me, params) in shapes.items():
                await conn.execute(
                    "INSERT INTO typology_rules (id, investigation_id, owner_id, name, params, trigger, budget_ms, status, created_at, "
                    "just_me) VALUES ($1, $2, $3, $4, $5::jsonb, 'post_commit', 5000, 'active', now(), $6)",
                    ids[name], case, OWNER.id, name, params.model_dump_json(), just_me,
                )  # fmt: skip
            private = {r["id"] for r in await conn.fetch(
                f"SELECT id FROM typology_rules WHERE investigation_id = $1 AND {private_rule_sql()}", case)}  # fmt: skip
            clause, mine = owner_clause(other, 2)
            listed = {r["id"] for r in await conn.fetch(
                f"SELECT id FROM typology_rules WHERE investigation_id = $1{clause}", case, *mine)}  # fmt: skip
        finally:  # Prompt L: a live test removes what it writes to a shared stack
            await conn.execute("DELETE FROM typology_rules WHERE investigation_id = $1", case)
    differ = {}
    for name, (just_me, params) in shapes.items():
        rule = TypologyRule(id=ids[name], name=name, investigation_id=case, owner_id=OWNER.id, created_at=_MADE, dataset_id="ds-s1",
                            just_me=just_me, params=params)  # fmt: skip
        answers = {"private_rule_sql": ids[name] in private, "owner_clause hides it": ids[name] not in listed,
                   "kept_just_for_its_owner": kept_just_for_its_owner(rule), "is_just_me": is_just_me(rule),
                   "rule_schedule._just_me": _just_me(rule)}  # fmt: skip
        if len(set(answers.values())) != 1:
            differ[name] = answers
    assert differ == {}, differ
    # Of something: private shapes and shared ones, each read back.
    assert {ids[n] in private for n in shapes} == {True, False} and len(listed) + len(private) == len(shapes)


async def test_a_column_private_rule_holding_a_case_sentence_raises_an_owner_only_alert(store: AlertStore) -> None:
    """The last round on c55b2b053 (rule 3, existing data): a store from before S1 can hold a live rule private by its just_me column
    whose sentence says the case (S1 refuses that draft now, but one may already be live). Its alert is its owner's alone, as the
    store reads the rule (`kept_just_for_its_owner`): made by the writer itself and read back through the queue, its audience is the
    owner. Red before: `sentence_alert_fields` read the column for a rule that is no sentence alone, so it went to the case."""
    case = f"case-{new_id()}"
    rule = TypologyRule(id=f"r-{new_id()}", name="Column private, a case sentence", investigation_id=case, owner_id=OWNER.id,
                        created_at=_MADE, dataset_id="ds-s1", just_me=True, params=_sentence())  # fmt: skip
    finding = SimpleNamespace(rule=rule, deployer=OWNER, typology="structuring", node_ids=["n-s1"], words="w", edge_ids=[],
                              events=[], window=None, citations=[])  # fmt: skip
    alert = alert_row(finding, None, case)  # type: ignore[arg-type]  # the writer's own maker, at its call site
    try:
        await store.save(alert)
        (row,) = [r for r in await store.list_queue(case, OWNER) if r.alert.id == alert.id]
    finally:
        async with store._pool.acquire() as conn:  # noqa: SLF001 - the test's own clean-up
            await conn.execute("DELETE FROM alerts WHERE investigation_id = $1", case)
    assert (row.audience, alert.typology, alert.team, alert.rule_id) == ("owner", None, None, f"monitor:sentence:{rule.id}"), row
