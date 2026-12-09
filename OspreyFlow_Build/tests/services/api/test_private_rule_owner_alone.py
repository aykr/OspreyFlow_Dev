"""A private (just-me) rule is its owner's alone to change, draft, test or retire (the owner's ruling R202, item 5; rules 3, 4 and 15).

Before it, any Author of the case holding the route's rights changed or retired another person's just-me rule (200), and a change made
the changer the rule's owner (`TypologyRuleStore._apply`); the gate sweep pinned both as findings
(`test_case_routes_without_investigate_live.py`). A non-owner's draft could also widen a just-me sentence to the whole case.

**The world**, in the running app's own stores (rule 15: they refuse what they refuse), made through the real routes: a case of `unit-1`
over its dataset; its owner's just-me sentence rule; another Author of the case, holding every right the routes ask, with a saved
pattern of their own (a pattern draft's source); and a rule shared with the case (a rule editor's draft), whose draft another Author may still save.

**Each write** another Author asks of the private rule (its sentence changed, its draft saved as just-me and as the whole case's, its
pattern draft, its test, its retirement) is refused 403 `not_the_rules_owner`, and the answer holds none of the rule's words (its name,
its subject). The rule is then as it was: its owner, its version, its status. Its owner still changes and retires it. The refusal is the
store's (`TypologyRuleStore`'s write paths), so a route that reaches them another way is refused too.

What would fail: an owner check dropped from a write path (the store's or the route's), a refusal that carries the rule, or a check that
also refused the owner or a shared rule's other Authors.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator
from typing import Any

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from services.api.config import PostgresConfig
from services.api.investigations import AccessLevel, InvestigationStore
from services.api.pattern_store import PatternStore

from schemas.domain import Principal
from tests.conftest import default_claims, sign_token
from tests.ingest.test_pattern_rules import ORGANISATION_WITH_A_PHONE
from tests.services.api.case_dataset import dataset_for, give_case_its_dataset

pytestmark = pytest.mark.store

OWNER = Principal(id="private-rule-owner", clearance="OFFICIAL", org_unit="unit-1")
OTHER = "private-rule-other"
RULE_NAME, SHARED_NAME = "PRIVATE RULE WORDS", "SHARED RULE WORDS"
#: Every right the rule routes ask (deploy, author, keep watches) and the Rules place, as roles: never `investigate`.
ROLES = ["analyst", "rule_author", "right:deploy_rules", "right:author_rules", "right:keep_watches"]


def _token(key: rsa.RSAPrivateKey, sub: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {sign_token(key, default_claims(sub=sub, roles=ROLES, org_unit='unit-1'))}"}


async def _world() -> dict[str, str]:
    store = await InvestigationStore.connect(PostgresConfig.from_env().dsn)
    patterns = await PatternStore.connect(PostgresConfig.from_env().dsn)
    try:
        case = await store.create(OWNER, name="Private rule case")
        await give_case_its_dataset(case.id, OWNER)
        await store.set_grant(case.id, OTHER, AccessLevel.AUTHOR, by=OWNER)
        other = Principal(id=OTHER, clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
        pattern = await patterns.save(other, pattern_id=None, name="Other's pattern", definition=ORGANISATION_WITH_A_PHONE)
        return {"case": case.id, "dataset": dataset_for(OWNER), "others_pattern": pattern.pattern_id}
    finally:
        await store.close()
        await patterns.close()


def _sentence(world: dict[str, str], name: str, scope: str) -> dict[str, Any]:
    return {"name": name, "sentence": {"subject": "Person", "scope": scope}, "dataset_id": world["dataset"]}


@pytest.fixture
def api_env(jwks_url: str) -> Iterator[None]:
    from tests.services.api.test_reports import api_env as reports_env

    yield from reports_env.__wrapped__(jwks_url)  # type: ignore[attr-defined]


@pytest.fixture
def world(api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]) -> Iterator[tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]]:
    from services.api.app import app

    key, _ = keypair
    made = asyncio.run(_world())
    with TestClient(app, raise_server_exceptions=False) as client:
        case = f"/v1/investigations/{made['case']}"
        made_private = client.post(f"{case}/rules/sentence", headers=_token(key, OWNER.id), json=_sentence(made, RULE_NAME, "just_me"))
        assert made_private.status_code == 201, made_private.text
        made["rule"] = made_private.json()["id"]
        # A rule shared with the case is written in the rule editor, as a draft (the sentence form keeps rules just for you).
        shared = client.post(f"{case}/rules/drafts", headers=_token(key, OWNER.id), json=_sentence(made, SHARED_NAME, "this_case"))
        assert shared.status_code in (200, 201), shared.text
        made["shared"] = shared.json()["id"]
        yield client, key, made


def _rule(client: TestClient, key: rsa.RSAPrivateKey, world: dict[str, str], rule_id: str) -> dict[str, Any]:
    listed = client.get(f"/v1/investigations/{world['case']}/rules", headers=_token(key, OWNER.id))
    assert listed.status_code == 200, listed.text
    return next(r for r in listed.json() if r["id"] == rule_id)


def non_owner_writes(world: dict[str, str]) -> list[tuple[str, str, Any]]:
    """Every write on one rule, with a body its model takes."""
    rule = f"/rules/{world['rule']}"
    return [
        ("POST", f"{rule}/change", _sentence(world, "Taken over", "just_me")),
        ("PUT", f"{rule}/draft", _sentence(world, "Taken over", "just_me")),
        ("PUT", f"{rule}/draft", _sentence(world, "Widened", "this_case")),
        ("PUT", f"{rule}/draft/pattern", {"name": "Taken over", "dataset_id": world["dataset"], "pattern_id": world["others_pattern"]}),
        ("POST", f"{rule}/test", None),
        ("POST", f"{rule}/retire", None),
    ]


def test_only_its_owner_writes_a_private_rule(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    case = f"/v1/investigations/{made['case']}"
    before = _rule(client, key, made, made["rule"])
    problems = []
    for method, path, body in non_owner_writes(made):
        answer = client.request(method, case + path, headers=_token(key, OTHER), json=body)
        if answer.status_code != 403 or answer.json().get("error") != "not_the_rules_owner":
            problems.append(f"{method} {path}: {answer.status_code} {answer.text[:200]}")
        elif RULE_NAME in answer.text or "Person" in answer.text:
            problems.append(f"{method} {path}: the refusal carries the rule: {answer.text[:200]}")
    assert problems == [], "\n".join(problems)
    after = _rule(client, key, made, made["rule"])
    assert {k: after[k] for k in ("owner_id", "version", "status", "name")} == {
        k: before[k] for k in ("owner_id", "version", "status", "name")
    }
    assert after["owner_id"] == OWNER.id


def test_its_owner_still_changes_and_retires_it(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    case = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    changed = client.post(f"{case}/change", headers=_token(key, OWNER.id), json=_sentence(made, "Owner's new name", "just_me"))
    assert changed.status_code == 200, changed.text
    retired = client.post(f"{case}/retire", headers=_token(key, OWNER.id))
    assert retired.status_code == 200, retired.text


def test_a_shared_rules_draft_is_still_saved_by_another_author(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    path = f"/v1/investigations/{made['case']}/rules/{made['shared']}/draft"
    answer = client.put(path, headers=_token(key, OTHER), json=_sentence(made, "Shared, changed", "this_case"))
    assert answer.status_code == 200, answer.text


def test_a_non_owners_test_runs_nothing(
    world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]], monkeypatch: pytest.MonkeyPatch
) -> None:
    """The review's S3: the store's `record_test` refuses a non-owner only after the test has run, so the route's own read through
    `get_to_write` is what keeps the evaluation from running on another's private rule. Each evaluation the route can reach (a
    sentence's `preview_sentence`, a drawn pattern's `judge_pattern`) is watched: a non-owner's test reaches none, the rule holding a
    draft to test; the owner's reaches the sentence's (so the watch is live)."""
    from services.api import app as app_module

    client, key, made = world
    ran: list[str] = []
    for name in ("preview_sentence", "judge_pattern"):
        real = getattr(app_module, name)

        async def watched(*args: Any, _real: Any = real, _name: str = name, **kwargs: Any) -> Any:
            ran.append(_name)
            return await _real(*args, **kwargs)

        monkeypatch.setattr(app_module, name, watched)
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    # A draft to test first, so that without the route's own check the evaluation would run (and the store refuse only after).
    saved = client.put(f"{rule}/draft", headers=_token(key, OWNER.id), json=_sentence(made, RULE_NAME, "just_me"))
    assert saved.status_code == 200, saved.text
    refused = client.post(f"{rule}/test", headers=_token(key, OTHER))
    assert (refused.status_code, refused.json().get("error")) == (403, "not_the_rules_owner"), refused.text
    assert ran == [], "a non-owner's test ran the rule before it was refused"
    tested = client.post(f"{rule}/test", headers=_token(key, OWNER.id))
    assert tested.status_code == 200, tested.text
    assert ran == ["preview_sentence"], ran


def test_a_shared_rule_is_still_retired_by_another_author(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """The review's S4: the refusal is for a private rule alone; another Author holding deploy_rules still retires a shared one."""
    client, key, made = world
    answer = client.post(f"/v1/investigations/{made['case']}/rules/{made['shared']}/retire", headers=_token(key, OTHER))
    assert answer.status_code == 200, answer.text
    assert answer.json()["status"] == "retired"
