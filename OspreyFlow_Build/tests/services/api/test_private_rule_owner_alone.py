"""A private (just-me) rule is its owner's alone: to read, change, draft, test, make live or retire (the owner's rulings R202 item 5 and
R208 (2) and (3), 9 December 2026; rules 3, 4, 7 and 15). And a rule's versions never collide or go backwards (R208's versioning).

Before R202, any Author of the case holding the routes' rights changed or retired another person's just-me rule (200), a change made the
changer its owner (`TypologyRuleStore._apply`), and a non-owner's draft could widen a just-me sentence to the whole case. Before R208, a
private rule was read by every member of the case, its content in the rule audit's deploy and change entries, and it went live only by a
second person.

**The world**, in the running app's own stores (rule 15: they refuse what they refuse), made through the real routes: a case of `unit-1`
over its dataset; its owner's just-me sentence rule; another Author of the case, holding every right the routes ask, with a saved
pattern of their own (a pattern draft's source); and a rule shared with the case (a rule editor's draft).

**Reads (R208 (3)).** Another member of the case is not given the private rule: it is not in their list, and each read of it (its
versions, runs, draft) answers as for a rule that does not exist (404 `rule_not_found`), the store's own read (`list_for_case`,
`get_listed`, `get_for_case`), so every route on it does. The rule audit keeps the private rule's entries for them, without its body.

**Writes (R202 (5)).** Each write another member asks of it (a change, a draft as just-me and as the case's, a pattern draft, a test,
make-live, approve, reject, retire) is answered as for a rule that does not exist, and changes nothing: owner, version, status. A
non-owner's test runs nothing. The refusal is also the store's write paths' own (`get_to_write`, 403 `not_the_rules_owner`), which
reaches only someone who can read the rule.

**Make-live (R208 (2)).** The owner makes their own private draft live alone; a draft that would widen it to the case still needs a
second person. Making a draft live never changes a rule's owner, a shared rule's included.

**Versions (R208).** A live rule with an open draft is retired (its version numbered from the highest kept, not the rule's own + 1,
which collided with the draft's: a 500); an older draft never goes live over a newer change (it would move the version back and revert
the live rule's words), refused in words, and goes live once saved again.

What would fail: any of those dropped, a refusal that carries the rule, or a check that also refused the owner or a shared rule's others.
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
#: Every right the rule routes ask (deploy, author, keep watches, the rule audit) and the Rules place, as roles: never `investigate`.
ROLES = ["analyst", "rule_author", "right:deploy_rules", "right:author_rules", "right:keep_watches", "right:read_rule_audit"]


#: Approving or rejecting is the administrator's too (ADR-133 decision 7): the route asks it before it reads the rule, so a
#: non-owner's approve and reject are asked holding it, to reach the store's read.
DECIDES = {"approve", "reject"}


def _token(key: rsa.RSAPrivateKey, sub: str, extra: tuple[str, ...] = ()) -> dict[str, str]:
    roles = [*ROLES, *extra]
    return {"Authorization": f"Bearer {sign_token(key, default_claims(sub=sub, roles=roles, org_unit='unit-1'))}"}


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


def _sentence(world: dict[str, str], name: str, scope: str, subject: str = "Person") -> dict[str, Any]:
    return {"name": name, "sentence": {"subject": subject, "scope": scope}, "dataset_id": world["dataset"]}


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


def _owners_rule(client: TestClient, key: rsa.RSAPrivateKey, world: dict[str, str], rule_id: str) -> dict[str, Any]:
    listed = client.get(f"/v1/investigations/{world['case']}/rules", headers=_token(key, OWNER.id))
    assert listed.status_code == 200, listed.text
    return next(r for r in listed.json() if r["id"] == rule_id)


def _call(client: TestClient, key: rsa.RSAPrivateKey, who: str, method: str, path: str, body: Any = None) -> Any:
    extra = ("right:administer_system",) if path.rsplit("/", 1)[-1] in DECIDES else ()
    return client.request(method, path, headers=_token(key, who, extra), json=body)


def non_owner_writes(world: dict[str, str]) -> list[tuple[str, str, Any]]:
    """Every write on one rule, with a body its model takes."""
    rule = f"/rules/{world['rule']}"
    return [
        ("POST", f"{rule}/change", _sentence(world, "Taken over", "just_me")),
        ("PUT", f"{rule}/draft", _sentence(world, "Taken over", "just_me")),
        ("PUT", f"{rule}/draft", _sentence(world, "Widened", "this_case")),
        ("PUT", f"{rule}/draft/pattern", {"name": "Taken over", "dataset_id": world["dataset"], "pattern_id": world["others_pattern"]}),
        ("POST", f"{rule}/test", None),
        ("POST", f"{rule}/make-live", None),
        ("POST", f"{rule}/approve", None),
        ("POST", f"{rule}/reject", {"reason": "Not this one"}),
        ("POST", f"{rule}/retire", None),
    ]


def _refused_as_absent(answer: Any) -> bool:
    return answer.status_code == 404 and answer.json().get("error") == "rule_not_found"


def test_only_its_owner_writes_a_private_rule(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    case = f"/v1/investigations/{made['case']}"
    before = _owners_rule(client, key, made, made["rule"])
    problems = []
    for method, path, body in non_owner_writes(made):
        answer = _call(client, key, OTHER, method, case + path, body)
        if not _refused_as_absent(answer):
            problems.append(f"{method} {path}: {answer.status_code} {answer.text[:200]}")
        elif RULE_NAME in answer.text or "Person" in answer.text:
            problems.append(f"{method} {path}: the refusal carries the rule: {answer.text[:200]}")
    assert problems == [], "\n".join(problems)
    after = _owners_rule(client, key, made, made["rule"])
    assert {k: after[k] for k in ("owner_id", "version", "status", "name")} == {
        k: before[k] for k in ("owner_id", "version", "status", "name")
    }
    assert after["owner_id"] == OWNER.id


def test_a_private_rule_is_read_by_its_owner_alone(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    case = f"/v1/investigations/{made['case']}"
    others = _call(client, key, OTHER, "GET", f"{case}/rules")
    assert others.status_code == 200, others.text
    listed = {r["id"] for r in others.json()}
    assert made["rule"] not in listed and made["shared"] in listed, listed
    assert RULE_NAME not in others.text
    for read in ("versions", "runs", "draft"):
        answer = _call(client, key, OTHER, "GET", f"{case}/rules/{made['rule']}/{read}")
        assert _refused_as_absent(answer), (read, answer.status_code, answer.text[:200])
    assert made["rule"] in {r["id"] for r in _call(client, key, OWNER.id, "GET", f"{case}/rules").json()}


def test_the_rule_audit_keeps_a_private_rules_body_from_others(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    path = f"/v1/investigations/{made['case']}/rules/audit"

    def deployed(who: str) -> dict[str, Any]:
        answer = _call(client, key, who, "GET", path)
        assert answer.status_code == 200, answer.text
        return next(e for e in answer.json()["entries"]
                    if e["action"] == "rule_deployed" and e["detail"].get("rule_id") == made["rule"])  # fmt: skip

    assert deployed(OWNER.id)["detail"]["rule"]["name"] == RULE_NAME
    others = deployed(OTHER)
    assert "rule" not in others["detail"] and RULE_NAME not in str(others), others


def test_a_non_owners_test_runs_nothing(
    world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]], monkeypatch: pytest.MonkeyPatch
) -> None:
    """The review's S3: the store's `record_test` refuses a non-owner only after the test has run, so the route's own read is what
    keeps the evaluation off another's private rule. The evaluations the route can reach (a sentence's `preview_sentence`, a drawn
    pattern's `judge_pattern`) are watched: a non-owner's test reaches none, the rule holding a draft to test; the owner's reaches the
    sentence's (so the watch is live)."""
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
    saved = _call(client, key, OWNER.id, "PUT", f"{rule}/draft", _sentence(made, RULE_NAME, "just_me"))
    assert saved.status_code == 200, saved.text
    refused = _call(client, key, OTHER, "POST", f"{rule}/test")
    assert _refused_as_absent(refused), refused.text
    assert ran == [], "a non-owner's test ran the rule before it was refused"
    tested = _call(client, key, OWNER.id, "POST", f"{rule}/test")
    assert tested.status_code == 200, tested.text
    assert ran == ["preview_sentence"], ran


def test_its_owner_still_changes_and_retires_it(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    changed = _call(client, key, OWNER.id, "POST", f"{rule}/change", _sentence(made, "Owner's new name", "just_me"))
    assert changed.status_code == 200, changed.text
    retired = _call(client, key, OWNER.id, "POST", f"{rule}/retire")
    assert retired.status_code == 200, retired.text


def test_a_shared_rules_draft_is_still_saved_by_another_author(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    path = f"/v1/investigations/{made['case']}/rules/{made['shared']}/draft"
    answer = _call(client, key, OTHER, "PUT", path, _sentence(made, "Shared, changed", "this_case"))
    assert answer.status_code == 200, answer.text


def test_a_shared_rule_is_still_retired_by_another_author(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """The review's S4: the refusal is for a private rule alone; another Author holding deploy_rules still retires a shared one."""
    client, key, made = world
    answer = _call(client, key, OTHER, "POST", f"/v1/investigations/{made['case']}/rules/{made['shared']}/retire")
    assert answer.status_code == 200, answer.text
    assert answer.json()["status"] == "retired"


def _drafted_and_tested(client: TestClient, key: rsa.RSAPrivateKey, who: str, rule: str, body: dict[str, Any]) -> None:
    saved = _call(client, key, who, "PUT", f"{rule}/draft", body)
    assert saved.status_code == 200, saved.text
    tested = _call(client, key, who, "POST", f"{rule}/test")
    assert tested.status_code == 200, tested.text


def test_its_owner_makes_their_private_draft_live_alone(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """R208 (2): a private rule goes live by its owner alone (four-eyes stays for shared rules)."""
    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    _drafted_and_tested(client, key, OWNER.id, rule, _sentence(made, "Owner's next words", "just_me"))
    live = _call(client, key, OWNER.id, "POST", f"{rule}/make-live")
    assert live.status_code == 200, live.text
    assert (live.json()["name"], live.json()["owner_id"]) == ("Owner's next words", OWNER.id)


def test_a_draft_widening_a_private_rule_to_the_case_still_needs_a_second_person(
    world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]],
) -> None:
    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    _drafted_and_tested(client, key, OWNER.id, rule, _sentence(made, "Widened by its owner", "this_case"))
    alone = _call(client, key, OWNER.id, "POST", f"{rule}/make-live")
    assert (alone.status_code, alone.json().get("error")) == (409, "rule_writer_cannot_deploy"), alone.text


def test_making_a_draft_live_never_changes_a_shared_rules_owner(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """R208 (2): another Author writes the shared rule's draft and its owner makes it live: the rule stays its owner's (before, it
    passed to whoever wrote the draft, `_apply`)."""
    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['shared']}"
    _drafted_and_tested(client, key, OTHER, rule, _sentence(made, "Shared, written by another", "this_case"))
    live = _call(client, key, OWNER.id, "POST", f"{rule}/make-live")
    assert live.status_code == 200, live.text
    assert live.json()["owner_id"] == OWNER.id, live.json()["owner_id"]


def test_a_live_rule_with_an_open_draft_is_retired(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """R208's versioning: retiring numbered its version from the rule's own + 1, the open draft's number: a 500."""
    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    saved = _call(client, key, OWNER.id, "PUT", f"{rule}/draft", _sentence(made, "A draft left open", "just_me"))
    assert saved.status_code == 200, saved.text
    retired = _call(client, key, OWNER.id, "POST", f"{rule}/retire")
    assert retired.status_code == 200, retired.text
    versions = _call(client, key, OWNER.id, "GET", f"{rule}/versions").json()
    numbers = [v["version"] for v in versions]
    assert retired.json()["version"] == max(numbers) and len(numbers) == len(set(numbers)), numbers


def test_an_older_draft_never_goes_live_over_a_newer_change(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """R208's versioning: a draft written, then the rule changed, then that older draft made live moved the version back and the live
    rule's words with it. Refused in words, the live rule as it was; saved again, the draft goes live as the newest."""
    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    _drafted_and_tested(client, key, OWNER.id, rule, _sentence(made, "The older draft", "just_me"))
    changed = _call(client, key, OWNER.id, "POST", f"{rule}/change", _sentence(made, "The newer change", "just_me"))
    assert changed.status_code == 200, changed.text
    newest = changed.json()["version"]
    refused = _call(client, key, OWNER.id, "POST", f"{rule}/make-live")
    assert (refused.status_code, refused.json().get("error")) == (409, "rule_change_refused"), refused.text
    assert "newer" in refused.json().get("message", ""), refused.text
    now = _owners_rule(client, key, made, made["rule"])
    assert (now["name"], now["version"]) == ("The newer change", newest), now
    _drafted_and_tested(client, key, OWNER.id, rule, _sentence(made, "The older draft", "just_me"))
    live = _call(client, key, OWNER.id, "POST", f"{rule}/make-live")
    assert live.status_code == 200, live.text
    assert live.json()["name"] == "The older draft" and live.json()["version"] > newest, live.json()


async def test_a_held_row_never_names_a_private_rule() -> None:
    """R208 (3): a row held before L2.8b is shown with its rule's name (`held_rows._without_finding_words`), read by id; a private
    rule's name is its owner's alone, so the row says "the rule". A shared rule's name is still said."""
    import uuid

    import asyncpg
    from services.api import held_rows
    from services.api.typology_rules import TypologyRuleStore

    from schemas.domain import HeldRow

    store = await TypologyRuleStore.connect(PostgresConfig.from_env().dsn)
    await store.close()
    template = '{"typology": "structuring", "threshold": 10000, "window_days": 7, "minimum_count": 3}'
    # The review of R208 (S3): a private rule's two shapes, the just_me column's and a sentence scoped just_me (its column false).
    sentence = '{"typology": "sentence", "pattern_id": "p-held", "sentence": {"subject": "Person", "conditions": [], "relationship": null, "frequency": null, "strength": null, "severity": "medium", "team": "case", "team_id": null, "runs": "post_commit", "on_hit": "load", "scope": "just_me", "schedule": null}, "max_matches": 200, "pattern_version": null}'
    conn = await asyncpg.connect(PostgresConfig.from_env().dsn)
    try:
        ids = {}
        shapes = (("private", True, template), ("sentence", False, sentence), ("shared", False, template))
        for kind, private, params in shapes:
            ids[kind] = f"held-{kind}-{uuid.uuid4().hex[:8]}"
            await conn.execute(
                "INSERT INTO typology_rules (id, investigation_id, owner_id, name, params, trigger, budget_ms, status, "
                "created_at, just_me) VALUES ($1, 'c-held', 'someone', $2, $3::jsonb, 'pre_commit', 5000, 'active', now(), $4)",
                ids[kind], f"{kind.upper()} RULE NAME", params, private,
            )  # fmt: skip
        held = [HeldRow.model_construct(rule_id=ids[k], reason="it matched: old words") for k, _, _ in shapes]
        said = [h.reason for h in await held_rows._without_finding_words(conn, held)]
    finally:
        await conn.close()
    assert said == ["it matched the rule", "it matched the rule", "it matched “SHARED RULE NAME”"], said
