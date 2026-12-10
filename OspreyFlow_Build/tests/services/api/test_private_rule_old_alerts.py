"""Old alerts of a private rule, moved to its owner alone at start (Report 1843; the owner's ruling,
option (a); rules 3 and 4).

Before R's private-rule fix (`87fa3b6d0`), a rule private by its `just_me` column could hold a
case-wide sentence and be made live by its owner alone, and its alerts were written as the case's:
`typology:<rule>`, typology `sentence`, the owner's unit as its team when the sentence said so.
The fix writes a new one as its owner's alone (`monitor:sentence:<rule>`, no typology, no team:
`sentence_rules.sentence_alert_fields`), but the old ones stayed in every case member's queue,
raised by a rule the case cannot otherwise see.

`AlertStore.move_private_rule_alerts_to_owner`, run by the Conduit at every start, rewrites each
such alert as the fixed writer writes a new one, for the rule's owner, in one transaction with one
audit entry per rule naming only the rule's id and the alerts' ids. A second start finds nothing and
writes nothing, no entry either (as `DossierStore.fold_judgements`, the start step it follows).

**The store as main left it**, in the real Postgres (rule 15: the real store refuses what it
refuses): a column-private rule holding a case sentence, and a rule shared with the case, each with
alerts written by the writer as it was before the fix (`alert_row` on the rule with its column not
read, which is what `sentence_alert_fields` did then), read by the owner and two other members.

What a mistake would do, and the case that catches it:
- the step moving nothing, or moving a shared rule's alert —
  `test_the_step_moves_a_private_rule_s_old_alerts_to_its_owner_and_nothing_else`;
- an audit entry carrying words, or none —
  `test_the_step_s_audit_entry_names_the_rule_and_the_alerts_by_id_alone`;
- a second start moving or auditing again — `test_a_second_start_moves_and_audits_nothing`;
- the alert still reachable by another member through a route (rule 4: the queue, the alert's
  explanation and its own address), or refused in a way that tells it from a missing alert —
  `test_after_a_start_another_member_s_reads_answer_as_for_an_alert_that_does_not_exist`.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from services.api.alerts import PRIVATE_RULE_ALERTS_MOVED, AlertStore
from services.api.audit import AuditWriter
from services.api.config import PostgresConfig
from services.api.rule_evaluation import alert_row
from services.api.typology_rules import TypologyRuleStore

from conduit_common.identity import new_id
from schemas.domain import Alert, Principal, TypologyRule
from schemas.sentences import RuleSentence, SentenceRuleParams
from tests.conftest import default_claims, sign_token

pytestmark = pytest.mark.store

_MADE = datetime(2026, 12, 1, tzinfo=UTC)
UNIT = "unit-1"
OWNER = Principal(id="old-alerts-owner", clearance="OFFICIAL", org_unit=UNIT, roles=["analyst"],
                  datasets=["ds-old-alerts"])  # fmt: skip
MEMBERS = [Principal(id=f"old-alerts-member-{n}", clearance="OFFICIAL", org_unit=UNIT,
                     roles=["analyst"], datasets=["ds-old-alerts"]) for n in (1, 2)]  # fmt: skip
PRIVATE_WORDS, SHARED_WORDS = "PRIVATE RULE'S FINDING", "SHARED RULE'S FINDING"


def _case_sentence() -> SentenceRuleParams:
    return SentenceRuleParams(
        pattern_id="p-old-alerts",
        sentence=RuleSentence.model_validate({"subject": "Person", "team": "my_team"}),
    )


def _rule(rule_id: str, case: str, dataset: str, *, just_me: bool) -> TypologyRule:
    return TypologyRule(id=rule_id, name=rule_id, investigation_id=case, owner_id=OWNER.id,
                        created_at=_MADE, dataset_id=dataset, just_me=just_me,
                        params=_case_sentence())  # fmt: skip


def _old_alert(rule: TypologyRule, case: str, words: str) -> Alert:
    """An alert as the writer made it before the fix: `sentence_alert_fields` read the sentence's
    scope alone, so the rule's column was not read; the rule with its column off gives that row."""
    as_then = rule.model_copy(update={"just_me": False})  # the column, unread then
    finding = SimpleNamespace(rule=as_then, deployer=OWNER, typology="sentence", node_ids=[],
                              words=words, edge_ids=[], events=[], window=None,
                              citations=[])  # fmt: skip
    return alert_row(finding, None, case)  # type: ignore[arg-type]  # the writer's own maker


async def _insert_rule(conn: Any, rule: TypologyRule) -> None:
    await conn.execute(
        "INSERT INTO typology_rules (id, investigation_id, owner_id, name, params, trigger, "
        "budget_ms, status, created_at, just_me, dataset_id) "
        "VALUES ($1, $2, $3, $4, $5::jsonb, 'post_commit', 5000, 'active', now(), $6, $7)",
        rule.id, rule.investigation_id, rule.owner_id, rule.name,
        rule.params.model_dump_json(), rule.just_me, rule.dataset_id,
    )  # fmt: skip


class _Stores(SimpleNamespace):
    alerts: AlertStore
    audit: AuditWriter


@pytest.fixture
async def stores() -> AsyncIterator[_Stores]:
    dsn = PostgresConfig.from_env().dsn
    rules = await TypologyRuleStore.connect(dsn)  # the rules' table, as the Conduit makes it
    alerts = await AlertStore.connect(dsn)
    audit = await AuditWriter.connect(dsn)
    yield _Stores(alerts=alerts, audit=audit)
    await audit.close()
    await alerts.close()
    await rules.close()


class _Old(SimpleNamespace):
    case: str
    private: TypologyRule
    shared: TypologyRule
    private_alerts: list[Alert]
    shared_alerts: list[Alert]


@pytest.fixture
async def old(stores: _Stores) -> AsyncIterator[_Old]:
    """A store as main left it: two rules, two old alerts each."""
    case = f"case-{new_id()}"
    private = _rule(f"r-private-{new_id()}", case, "ds-old-alerts", just_me=True)
    shared = _rule(f"r-shared-{new_id()}", case, "ds-old-alerts", just_me=False)
    made = _Old(case=case, private=private, shared=shared,
                private_alerts=[_old_alert(private, case, PRIVATE_WORDS) for _ in range(2)],
                shared_alerts=[_old_alert(shared, case, SHARED_WORDS)
                               for _ in range(2)])  # fmt: skip
    async with stores.alerts._pool.acquire() as conn:  # noqa: SLF001 - the rows, as main left them
        await _insert_rule(conn, private)
        await _insert_rule(conn, shared)
    for alert in [*made.private_alerts, *made.shared_alerts]:
        await stores.alerts.save(alert)
    try:
        yield made
    finally:  # a live test removes what it writes to a shared stack
        async with stores.alerts._pool.acquire() as conn:  # noqa: SLF001
            await conn.execute("DELETE FROM alerts WHERE investigation_id = $1", case)
            await conn.execute("DELETE FROM typology_rules WHERE investigation_id = $1", case)
            await conn.execute(
                "DELETE FROM audit_log WHERE action = $1 AND resolved_query->>'rule_id' = ANY($2)",
                PRIVATE_RULE_ALERTS_MOVED, [private.id, shared.id],
            )  # fmt: skip


async def _queue(store: AlertStore, case: str, who: Principal) -> dict[str, str]:
    return {row.alert.id: row.audience for row in await store.list_queue(case, who)}


async def _rows(store: AlertStore, ids: list[str]) -> dict[str, dict[str, Any]]:
    async with store._pool.acquire() as conn:  # noqa: SLF001 - the rows themselves
        rows = await conn.fetch("SELECT * FROM alerts WHERE id = ANY($1::text[])", ids)
    return {r["id"]: dict(r) for r in rows}


async def _entries(store: AlertStore, rule_id: str) -> list[dict[str, Any]]:
    async with store._pool.acquire() as conn:  # noqa: SLF001
        rows = await conn.fetch(
            "SELECT principal_id, org_unit, investigation_id, resolved_query, result_cardinality "
            "FROM audit_log WHERE action = $1 AND resolved_query->>'rule_id' = $2",
            PRIVATE_RULE_ALERTS_MOVED, rule_id,
        )  # fmt: skip
    return [dict(r) | {"resolved_query": json.loads(r["resolved_query"])
                       if isinstance(r["resolved_query"], str) else r["resolved_query"]}
            for r in rows]  # fmt: skip


async def test_the_step_moves_a_private_rule_s_old_alerts_to_its_owner_and_nothing_else(
    stores: _Stores, old: _Old
) -> None:
    private = {a.id for a in old.private_alerts}
    shared = {a.id for a in old.shared_alerts}
    for member in MEMBERS:  # the leak as main left it: both members read the private rule's alerts
        assert private | shared <= set(await _queue(stores.alerts, old.case, member)), member.id
    shared_before = await _rows(stores.alerts, sorted(shared))

    await stores.alerts.move_private_rule_alerts_to_owner(stores.audit)

    for member in MEMBERS:
        seen = set(await _queue(stores.alerts, old.case, member))
        assert not seen & private, member.id
        assert shared <= seen, member.id
    owners = await _queue(stores.alerts, old.case, OWNER)
    assert {i: owners.get(i) for i in private} == dict.fromkeys(private, "owner")
    moved = await _rows(stores.alerts, sorted(private))
    for row in moved.values():  # as the fixed writer writes a new one
        assert row["rule_id"] == f"monitor:sentence:{old.private.id}"
        assert (row["typology"], row["team"], row["routed_team"]) == (None, None, None)
        assert row["owner_id"] == OWNER.id
        assert row["words"] == PRIVATE_WORDS  # the alert itself kept, for its owner
    assert await _rows(stores.alerts, sorted(shared)) == shared_before  # untouched


async def test_the_step_s_audit_entry_names_the_rule_and_the_alerts_by_id_alone(
    stores: _Stores, old: _Old
) -> None:
    await stores.alerts.move_private_rule_alerts_to_owner(stores.audit)
    entries = await _entries(stores.alerts, old.private.id)
    assert len(entries) == 1, entries
    entry = entries[0]
    assert entry["resolved_query"] == {
        "rule_id": old.private.id, "alert_ids": sorted(a.id for a in old.private_alerts),
    }  # fmt: skip
    assert entry["result_cardinality"] == len(old.private_alerts)
    # Written by the platform, naming no case: Admin › Audit shows it to no unit (system:<unit>).
    assert entry["investigation_id"] is None and entry["org_unit"] == "system:system"
    assert PRIVATE_WORDS not in json.dumps(entry, default=str)
    assert await _entries(stores.alerts, old.shared.id) == []


async def test_a_second_start_moves_and_audits_nothing(stores: _Stores, old: _Old) -> None:
    first = await stores.alerts.move_private_rule_alerts_to_owner(stores.audit)
    assert sorted(first.get(old.private.id, [])) == sorted(a.id for a in old.private_alerts)
    every = [a.id for a in [*old.private_alerts, *old.shared_alerts]]
    after_first = await _rows(stores.alerts, every)

    second = await stores.alerts.move_private_rule_alerts_to_owner(stores.audit)

    assert old.private.id not in second and old.shared.id not in second
    assert await _rows(stores.alerts, list(after_first)) == after_first
    assert len(await _entries(stores.alerts, old.private.id)) == 1


# --- the leak itself, through the routes (rule 4) ------------------------------------------------


def _token(key: rsa.RSAPrivateKey, sub: str) -> dict[str, str]:
    roles = ["analyst", "right:read_alert_queue"]
    claims = default_claims(sub=sub, roles=roles, org_unit=UNIT)
    return {"Authorization": f"Bearer {sign_token(key, claims)}"}


@pytest.fixture
def api_env(jwks_url: str) -> Iterator[None]:
    from tests.services.api.test_reports import api_env as reports_env

    yield from reports_env.__wrapped__(jwks_url)  # type: ignore[attr-defined]


async def _routes_world() -> dict[str, Any]:
    """A case of the owner's, its dataset, another member granted it, and the private rule's old
    alerts written as main left them, beside a missing alert's id."""
    from services.api.investigations import AccessLevel, InvestigationStore

    from tests.services.api.case_dataset import dataset_for, give_case_its_dataset

    dsn = PostgresConfig.from_env().dsn
    cases = await InvestigationStore.connect(dsn)
    rules = await TypologyRuleStore.connect(dsn)
    alerts = await AlertStore.connect(dsn)
    try:
        case = await cases.create(OWNER, name="Old alerts case")
        await give_case_its_dataset(case.id, OWNER)
        await cases.set_grant(case.id, MEMBERS[0].id, AccessLevel.AUTHOR, by=OWNER)
        rule = _rule(f"r-private-{new_id()}", case.id, dataset_for(OWNER), just_me=True)
        async with alerts._pool.acquire() as conn:  # noqa: SLF001 - the rule as main left it
            await _insert_rule(conn, rule)
        alert = _old_alert(rule, case.id, PRIVATE_WORDS)
        await alerts.save(alert)
        return {"case": case.id, "rule": rule.id, "alert": alert.id, "missing": f"al-{new_id()}"}
    finally:
        await alerts.close()
        await rules.close()
        await cases.close()


def _reads(client: TestClient, key: rsa.RSAPrivateKey, who: str, made: dict[str, Any],
           alert: str) -> tuple[bool, tuple[int, str], tuple[int, str]]:  # fmt: skip
    """What `who` is given of `alert`: whether their queue lists it, and the alert's explanation and
    its own address, each as (status, body)."""
    headers = _token(key, who)
    case = f"/v1/investigations/{made['case']}"
    queue = client.get(f"{case}/alert-queue", params={"status": "all"}, headers=headers)
    assert queue.status_code == 200, queue.text
    listed = alert in json.dumps(queue.json())
    explained = client.get(f"{case}/alert-queue/{alert}", headers=headers)
    addressed = client.get(f"/v1/alerts/{alert}", headers=headers)
    return (listed, (explained.status_code, explained.text.replace(alert, "<id>")),
            (addressed.status_code, addressed.text.replace(alert, "<id>")))  # fmt: skip


def test_after_a_start_another_member_s_reads_answer_as_for_an_alert_that_does_not_exist(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    from services.api.app import app

    from tests.services.api.case_dataset import declare_test_units

    key, _ = keypair
    # A fresh store, as CI's, has no units declared, and a start declares only those already in use
    # (`OrgUnitStore._declare_units_in_use`): without this, the member opens no case at all.
    declare_test_units()
    with TestClient(app, raise_server_exceptions=False) as client:  # a start with nothing to move
        made = asyncio.run(_routes_world())
        listed, explained, _addressed = _reads(client, key, MEMBERS[0].id, made, made["alert"])
        # The leak as main left it: the other member is given the private rule's alert.
        assert listed and explained[0] == 200, explained
    try:
        with TestClient(app, raise_server_exceptions=False) as client:  # the next start moves it
            other = _reads(client, key, MEMBERS[0].id, made, made["alert"])
            missing = _reads(client, key, MEMBERS[0].id, made, made["missing"])
            owners = _reads(client, key, OWNER.id, made, made["alert"])
    finally:
        asyncio.run(_forget(made))
    assert other[0] is False
    assert other[1] == missing[1] and other[1][0] == 404, (other[1], missing[1])
    assert other[2] == missing[2] and other[2][0] == 404, (other[2], missing[2])
    assert PRIVATE_WORDS not in other[1][1] + other[2][1]
    assert owners[0] is True and owners[1][0] == 200, owners  # the owner keeps it


async def _forget(made: dict[str, Any]) -> None:
    dsn = PostgresConfig.from_env().dsn
    alerts = await AlertStore.connect(dsn)
    try:
        async with alerts._pool.acquire() as conn:  # noqa: SLF001 - a live test removes its rows
            await conn.execute("DELETE FROM alerts WHERE investigation_id = $1", made["case"])
            await conn.execute("DELETE FROM typology_rules WHERE id = $1", made["rule"])
            await conn.execute(
                "DELETE FROM audit_log WHERE action = $1 AND resolved_query->>'rule_id' = $2",
                PRIVATE_RULE_ALERTS_MOVED, made["rule"],
            )  # fmt: skip
    finally:
        await alerts.close()
