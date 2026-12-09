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
`get_listed`, `get_for_case`), so every route on it does. The rule audit gives them no entry of it at all (S2, the owner, 9 December
2026): no id, actor or time, withheld in the audit store's own query, before paging and counting (rule 3), on the case's rule audit
and the Administrator's alike. Before S2, the entries were kept with the rule's body withheld: its id, who acted, when, and the total.

**Writes (R202 (5)).** Each write another member asks of it (a change, a draft as just-me and as the case's, a pattern draft, a test,
make-live, approve, reject, retire) is answered as for a rule that does not exist, and changes nothing: owner, version, status. A
non-owner's test runs nothing. The refusal is also the store's write paths' own (`get_to_write`, 403 `not_the_rules_owner`), which
reaches only someone who can read the rule.

**Make-live (R208 (2)).** The owner makes their own private draft live alone. Making a draft live never changes a rule's owner, a
shared rule's included.

**Never widened (S1, the owner, 9 December 2026).** A private rule's draft that would share it (with the case, or a team) is refused
when it is saved, on every route that saves one (the rule editor's sentence and pattern drafts, and the older form's change of a
sentence), with "A private rule can't be shared. Make a new rule for the case." and nothing else; nothing is written: no draft, no
version, no drawn pattern, no audit entry. Before, the draft was saved, and then neither its owner (who wrote it) nor anyone else
(to whom the rule does not exist) could make it live. That holds for a rule private by its just_me column too (the opus review of
1474f2a0d, S1-1): a sentence is alerted by its scope, the column read only for a rule that is no sentence
(`sentence_rules.sentence_alert_fields`), so its sentence draft not scoped just_me shared it, and its owner made it live alone. Only
a draft that is no sentence (a drawn pattern's) keeps a column-private rule private. The check is made again under the rule's lock,
and at make-live (S1-2).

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
        owners = await patterns.save(OWNER, pattern_id=None, name="Owner's pattern", definition=ORGANISATION_WITH_A_PHONE)
        return {"case": case.id, "dataset": dataset_for(OWNER), "others_pattern": pattern.pattern_id, "owners_pattern": owners.pattern_id}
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


#: An administrator of the case's unit, not granted the case: the rule audit's two routes (the case's, through ADR-052 §4's safety net,
#: and Admin › Audit's) with every right they ask.
ADMIN = "private-rule-admin"
ADMIN_ROLES = ("osprey-admin", "right:read_audit", "right:administer_system")


def _audit(client: TestClient, key: rsa.RSAPrivateKey, who: str, world: dict[str, str], *, admin: bool = False, **paging: int) -> dict[str, Any]:
    """The rule audit as `who` reads it: the case's route, or (`admin`) Admin › Audit's for the case."""
    query = "&".join(f"{k}={v}" for k, v in paging.items())
    path = (f"/v1/admin/audit/rules?case={world['case']}&{query}" if admin
            else f"/v1/investigations/{world['case']}/rules/audit?{query}")  # fmt: skip
    answer = client.get(path, headers=_token(key, who, ADMIN_ROLES if who == ADMIN else ()))
    assert answer.status_code == 200, (who, path, answer.text[:300])
    return answer.json()


def _key(entry: dict[str, Any]) -> tuple[str, str, Any]:
    return entry["action"], entry["recorded_at"], entry["detail"].get("rule_id")


def _the_owners_whole(client: TestClient, key: rsa.RSAPrivateKey, world: dict[str, str]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """The owner's whole audit, split: the private rule's entries, and every other."""
    whole = _audit(client, key, OWNER.id, world, limit=500)
    assert whole["total"] == len(whole["entries"]), whole["total"]
    private = [e for e in whole["entries"] if e["detail"].get("rule_id") == world["rule"]]
    return private, [e for e in whole["entries"] if e["detail"].get("rule_id") != world["rule"]]


def _says_nothing_of(page: dict[str, Any], private: list[dict[str, Any]], world: dict[str, str]) -> None:
    text = str(page)
    assert world["rule"] not in text and RULE_NAME not in text, text[:400]
    assert not {e["recorded_at"] for e in private} & {e["recorded_at"] for e in page["entries"]}


def test_the_rule_audit_gives_another_reader_no_entry_of_a_private_rule(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    client, key, made = world
    private, shared = _the_owners_whole(client, key, made)
    # The owner reads their private rule's entries, its body with them.
    deployed = next(e for e in private if e["action"] == "rule_deployed")
    assert deployed["detail"]["rule"]["name"] == RULE_NAME
    others = _audit(client, key, OTHER, made, limit=500)
    assert [_key(e) for e in others["entries"]] == [_key(e) for e in shared]
    assert others["total"] == len(shared), (others["total"], len(shared), len(private))
    _says_nothing_of(others, private, made)


@pytest.mark.parametrize("route", ["the case's", "Admin › Audit's"])
def test_an_administrator_reads_no_entry_of_anothers_private_rule(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]], route: str) -> None:
    client, key, made = world
    private, shared = _the_owners_whole(client, key, made)
    page = _audit(client, key, ADMIN, made, admin=route == "Admin › Audit's", limit=200)
    assert [(e["action"], e["recorded_at"]) for e in page["entries"]] == [(e["action"], e["recorded_at"]) for e in shared]
    assert page["total"] == len(shared), (page["total"], len(shared), len(private))
    _says_nothing_of(page, private, made)


@pytest.mark.parametrize("route", ["the case's", "Admin › Audit's"])
def test_a_private_rules_entries_are_withheld_before_paging(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]], route: str) -> None:
    """The private rule's three newest entries would fill page 1 (newest first): withheld before paging, a non-owner's first page is
    the two newest entries they may read, and the total counts those alone (rule 3)."""
    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    for n in range(3):
        saved = _call(client, key, OWNER.id, "PUT", f"{rule}/draft", _sentence(made, f"Private draft {n}", "just_me"))
        assert saved.status_code == 200, saved.text
    private, shared = _the_owners_whole(client, key, made)
    assert [e["detail"].get("rule_id") for e in _audit(client, key, OWNER.id, made, limit=3)["entries"]] == [made["rule"]] * 3
    reader = ADMIN if route == "Admin › Audit's" else OTHER
    admin = route == "Admin › Audit's"
    first = _audit(client, key, reader, made, admin=admin, offset=0, limit=2)
    second = _audit(client, key, reader, made, admin=admin, offset=2, limit=2)
    assert [(e["action"], e["recorded_at"]) for e in first["entries"] + second["entries"]] == [
        (e["action"], e["recorded_at"]) for e in shared[:4]
    ]
    assert first["total"] == second["total"] == len(shared), (first["total"], len(shared))
    _says_nothing_of(first, private, made)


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


#: S1: the refusal, whole: its words and code, and nothing of the rule.
SHARE_REFUSED = {"error": "private_rule_cannot_be_shared", "message": "A private rule can't be shared. Make a new rule for the case."}


def widening_saves(world: dict[str, str]) -> dict[str, tuple[str, str, Any]]:
    """Every route that saves a private rule's draft (or, the older form, a change of its sentence), each with a body that shares it."""
    rule = f"/rules/{world['rule']}"
    to_a_team = _sentence(world, "Widened to a team", "this_case")
    to_a_team["sentence"]["team"] = "my_team"
    return {
        "draft, to the case": ("PUT", f"{rule}/draft", _sentence(world, "Widened to the case", "this_case")),
        "draft, to a team": ("PUT", f"{rule}/draft", to_a_team),
        "pattern draft": ("PUT", f"{rule}/draft/pattern", {"name": "Widened as a pattern", "dataset_id": world["dataset"], "pattern_id": world["owners_pattern"]}),
        "change of its sentence's scope": ("POST", f"{rule}/change", _sentence(world, "Widened by a change", "this_case")),
    }


def _everything_kept(client: TestClient, key: rsa.RSAPrivateKey, world: dict[str, str], rule_id: str | None = None) -> dict[str, Any]:
    """What a save could write: the rule, its versions and draft, its owner's saved patterns, and the case's rule audit."""
    rule_id = rule_id or world["rule"]
    rule = f"/v1/investigations/{world['case']}/rules/{rule_id}"

    async def patterns() -> list[str]:
        store = await PatternStore.connect(PostgresConfig.from_env().dsn)
        try:
            return sorted(p.pattern_id for p in await store.list_authorized(OWNER))
        finally:
            await store.close()

    audit = _call(client, key, OWNER.id, "GET", f"/v1/investigations/{world['case']}/rules/audit")
    assert audit.status_code == 200, audit.text
    return {
        "rule": _owners_rule(client, key, world, rule_id),
        "versions": _call(client, key, OWNER.id, "GET", f"{rule}/versions").json(),
        "draft": _call(client, key, OWNER.id, "GET", f"{rule}/draft").json(),
        "patterns": asyncio.run(patterns()),
        "audit": audit.json()["total"],
    }


@pytest.mark.parametrize("route", ["draft, to the case", "draft, to a team", "pattern draft", "change of its sentence's scope"])
def test_a_draft_widening_a_private_rule_is_refused_at_save(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]], route: str) -> None:
    client, key, made = world
    method, path, body = widening_saves(made)[route]
    before = _everything_kept(client, key, made)
    answer = _call(client, key, OWNER.id, method, f"/v1/investigations/{made['case']}{path}", body)
    assert (answer.status_code, answer.json()) == (409, SHARE_REFUSED), answer.text
    assert _everything_kept(client, key, made) == before


def _column_private_rule(client: TestClient, key: rsa.RSAPrivateKey, world: dict[str, str]) -> str:
    """A template rule kept just for its owner by the just_me column (the older form, `POST …/rules`)."""
    made = client.post(f"/v1/investigations/{world['case']}/rules", headers=_token(key, OWNER.id), json={
        "name": "COLUMN PRIVATE RULE", "trigger": "post_commit", "just_me": True,
        "params": {"typology": "structuring", "threshold": 10000, "window_days": 7, "minimum_count": 3}})  # fmt: skip
    assert made.status_code == 201, made.text
    assert made.json()["just_me"] is True, made.json()
    return str(made.json()["id"])


@pytest.mark.parametrize("scope", ["the case", "a team"])
def test_a_column_private_rules_sentence_draft_never_shares_it(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]], scope: str) -> None:
    """The opus review of 1474f2a0d, S1-1: red before, saved (200); and its owner then made it live alone, its findings to the case."""
    client, key, made = world
    rule_id = _column_private_rule(client, key, made)
    body = _sentence(made, "Column rule widened", "this_case")
    if scope == "a team":
        body["sentence"]["team"] = "my_team"
    before = _everything_kept(client, key, made, rule_id)
    answer = _call(client, key, OWNER.id, "PUT", f"/v1/investigations/{made['case']}/rules/{rule_id}/draft", body)
    assert (answer.status_code, answer.json()) == (409, SHARE_REFUSED), answer.text
    assert _everything_kept(client, key, made, rule_id) == before


def test_a_column_private_rules_pattern_draft_keeps_it_private(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """S1-1's control: a draft that is no sentence keeps a column-private rule private (its alerts its owner's, by the column)."""
    client, key, made = world
    rule_id = _column_private_rule(client, key, made)
    body = {"name": "Column rule, a pattern", "dataset_id": made["dataset"], "pattern_id": made["owners_pattern"]}
    answer = _call(client, key, OWNER.id, "PUT", f"/v1/investigations/{made['case']}/rules/{rule_id}/draft/pattern", body)
    assert answer.status_code == 200, answer.text


def test_make_live_never_shares_a_private_rule(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """S1-2, make-live's backstop: a draft scoped to the case on a rule made private since it was saved (here by its just_me column,
    set as a concurrent change would leave it) never goes live; before, its owner made it live alone (both sides "private")."""
    import asyncpg

    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['shared']}"
    _drafted_and_tested(client, key, OWNER.id, rule, _sentence(made, "Shared draft, to the case", "this_case"))

    async def made_private() -> None:
        raw = await asyncpg.connect(PostgresConfig.from_env().dsn)
        try:
            await raw.execute("UPDATE typology_rules SET just_me = true WHERE id = $1", made["shared"])
        finally:
            await raw.close()

    asyncio.run(made_private())
    before = _owners_rule(client, key, made, made["shared"])
    answer = _call(client, key, OWNER.id, "POST", f"{rule}/make-live")
    assert (answer.status_code, answer.json()) == (409, SHARE_REFUSED), answer.text
    assert _owners_rule(client, key, made, made["shared"]) == before


@pytest.mark.parametrize("write", ["save_draft", "propose_change"])
@pytest.mark.parametrize("who", ["its owner", "another Author"])
def test_a_draft_saved_as_the_rule_turns_private_is_checked_under_its_lock(
    world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]], who: str, write: str
) -> None:
    """S1-2, the store's backstop under its lock (not the routes' shape: each route refuses a widening before the store is
    called, and `test_a_draft_widening_a_private_rule_is_refused_at_save` holds those). The store's own read before its lock found
    the rule shared; under the lock it is private (a make-live of a just-me draft between the two, here its just_me column set).
    A draft (`save_draft`) or a change (`propose_change`) scoped to the case is refused there: its owner's as sharing it; another
    Author's as a rule that does not exist (the last round on c55b2b053, rule 3: the steady-state answer, never a refusal that
    says the rule is private). Each store method is called directly, its first read made stale by replacing `get_to_write`; the
    spec is the rule's own case sentence, as the change route would compile one."""
    import asyncpg
    from services.api.typology_rules import (
        NotTheRulesOwner,
        PrivateRuleNotShared,
        TypologyRuleInput,
        TypologyRuleNotFoundError,
        TypologyRuleStore,
    )

    _, _, made = world
    writer = OWNER if who == "its owner" else Principal(id=OTHER, clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])

    async def race() -> BaseException | None:
        store = await TypologyRuleStore.connect(PostgresConfig.from_env().dsn)
        raw = await asyncpg.connect(PostgresConfig.from_env().dsn)
        try:
            stale = await store.get_to_write(made["shared"], made["case"], writer)
            await raw.execute("UPDATE typology_rules SET just_me = true WHERE id = $1", made["shared"])

            async def read_before_the_lock(*_: Any) -> Any:
                return stale

            store.get_to_write = read_before_the_lock  # type: ignore[method-assign]
            spec = TypologyRuleInput(name="Saved over a rule now private", params=stale.params, trigger=stale.trigger,
                                     budget_ms=stale.budget_ms)  # fmt: skip
            try:
                if write == "save_draft":
                    await store.save_draft(writer, made["case"], spec, dataset_id=str(stale.dataset_id), files=None,
                                           rule_id=made["shared"])  # fmt: skip
                else:
                    await store.propose_change(made["shared"], made["case"], writer, spec)
            except (PrivateRuleNotShared, NotTheRulesOwner, TypologyRuleNotFoundError) as refused:
                return refused
            return None
        finally:
            await raw.close()
            await store.close()

    refused = asyncio.run(race())
    expected = PrivateRuleNotShared if who == "its owner" else TypologyRuleNotFoundError
    assert type(refused) is expected, refused


def test_make_live_locks_the_rule_before_its_draft(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """The last round on c55b2b053 (4): save_draft locks the rule's row, then its draft's; make-live locked the draft's first, then
    the rule's, so the two could deadlock (40P01, a 500). Here the draft's row is held by another transaction while the owner's
    make-live runs: it must already hold the rule's row while it waits for the draft's (one order, so no cycle). Red before: the
    rule's row was free while make-live waited."""
    import asyncpg
    from services.api.typology_rules import TypologyRuleStore

    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    _drafted_and_tested(client, key, OWNER.id, rule, _sentence(made, "Locked in order", "just_me"))

    async def order() -> tuple[bool, str]:
        store = await TypologyRuleStore.connect(PostgresConfig.from_env().dsn)
        holder = await asyncpg.connect(PostgresConfig.from_env().dsn)
        probe = await asyncpg.connect(PostgresConfig.from_env().dsn)
        try:
            held = holder.transaction()
            await held.start()
            await holder.execute("SELECT 1 FROM typology_rule_versions WHERE rule_id = $1 AND status = 'draft' FOR UPDATE", made["rule"])
            live = asyncio.create_task(store.make_live(made["rule"], made["case"], OWNER))
            await asyncio.sleep(1.0)
            try:
                await probe.execute("SELECT 1 FROM typology_rules WHERE id = $1 FOR UPDATE NOWAIT", made["rule"])
                rule_free = True
            except asyncpg.LockNotAvailableError:
                rule_free = False
            await held.rollback()
            went = await asyncio.wait_for(live, timeout=10)
            return rule_free, went.name
        finally:
            await probe.close()
            await holder.close()
            await store.close()

    rule_free, name = asyncio.run(order())
    assert rule_free is False, "make-live waited for the draft's row without holding the rule's"
    assert name == "Locked in order"


def test_its_owner_still_saves_a_private_draft_and_another_author_a_shared_one(world: tuple[TestClient, rsa.RSAPrivateKey, dict[str, str]]) -> None:
    """S1's control: the refusal is for widening a private rule alone. Its owner's private draft is saved; a shared rule's draft
    stays the case's (`test_a_shared_rules_draft_is_still_saved_by_another_author`)."""
    client, key, made = world
    rule = f"/v1/investigations/{made['case']}/rules/{made['rule']}"
    saved = _call(client, key, OWNER.id, "PUT", f"{rule}/draft", _sentence(made, "Still just mine", "just_me"))
    assert saved.status_code == 200, saved.text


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


async def test_the_audit_stores_read_withholds_anothers_private_rule() -> None:
    """S2 in the audit store's own query (`AuditWriter.list_for_case`, rule 3: in the WHERE clause, before any paging), on the test
    Postgres: a reader is given no entry naming another person's private rule, in either shape (the just_me column, a sentence scoped
    just_me), live or retired, by its `rule_id` or among a held load's `rule_ids`; their own private rule's entries and a shared
    rule's are theirs."""
    import json
    import uuid

    import asyncpg
    from services.api.audit import AuditWriter

    sentence = '{"typology": "sentence", "pattern_id": "p-a", "sentence": {"subject": "Person", "conditions": [], "relationship": null, ' \
        '"frequency": null, "strength": null, "severity": "medium", "team": "case", "team_id": null, "runs": "post_commit", ' \
        '"on_hit": "load", "scope": "just_me", "schedule": null}, "max_matches": 200, "pattern_version": null}'  # fmt: skip
    template = '{"typology": "structuring", "threshold": 10000, "window_days": 7, "minimum_count": 3}'
    case = f"c-audit-{uuid.uuid4().hex[:8]}"
    ana, ben = (Principal(id=f"{who}-{uuid.uuid4().hex[:6]}", clearance="OFFICIAL", org_unit="unit-1") for who in ("ana", "ben"))
    writer = await AuditWriter.connect(PostgresConfig.from_env().dsn)
    raw = await asyncpg.connect(PostgresConfig.from_env().dsn)
    try:
        rules = {
            "ana's column": (ana.id, template, True, "active"),
            "ana's sentence": (ana.id, sentence, False, "active"),
            "ana's retired": (ana.id, sentence, False, "retired"),
            "ana's shared": (ana.id, template, False, "active"),
            "ben's own": (ben.id, template, True, "active"),
        }
        ids = {name: f"r-{uuid.uuid4().hex[:8]}" for name in rules}
        for name, (owner, params, just_me, status) in rules.items():
            await raw.execute(
                "INSERT INTO typology_rules (id, investigation_id, owner_id, name, params, trigger, budget_ms, status, created_at, "
                "just_me) VALUES ($1, $2, $3, $4, $5::jsonb, 'post_commit', 5000, $6, now(), $7)",
                ids[name], case, owner, name, params, status, just_me,
            )  # fmt: skip
        for name in rules:
            await writer.record(principal=ana, action="rule_deployed", investigation_id=case,
                                resolved_query={"rule_id": ids[name]}, result_cardinality=1)  # fmt: skip
        held = {"of a private rule": [ids["ana's sentence"], ids["ana's shared"]], "of shared rules": [ids["ana's shared"]]}
        for words, rule_ids in held.items():
            await writer.record(principal=ana, action="rows_held", investigation_id=case,
                                resolved_query={"load_id": words, "rule_ids": rule_ids, "rows": [1]}, result_cardinality=1)  # fmt: skip

        def named(entries: list[Any]) -> list[str]:
            by_id = {v: k for k, v in ids.items()}
            return sorted(by_id.get(str(e.detail.get("rule_id")), str(e.detail.get("load_id"))) for e in entries)

        actions = ("rule_deployed", "rows_held")
        assert named(await writer.list_for_case(case, actions, reader=ben)) == sorted(["ana's shared", "ben's own", "of shared rules"])
        # Each owner reads their own private rules' entries, and not the other's: ana is given none of ben's.
        assert named(await writer.list_for_case(case, actions, reader=ana)) == sorted([*(r for r in rules if r != "ben's own"), *held])
        for entry in await writer.list_for_case(case, actions, reader=ben):
            assert not {ids["ana's column"], ids["ana's sentence"], ids["ana's retired"]} & set(json.dumps(entry.detail).split('"'))
    finally:
        await raw.execute("DELETE FROM audit_log WHERE investigation_id = $1", case)
        await raw.execute("DELETE FROM typology_rules WHERE investigation_id = $1", case)
        await raw.close()
        await writer.close()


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
