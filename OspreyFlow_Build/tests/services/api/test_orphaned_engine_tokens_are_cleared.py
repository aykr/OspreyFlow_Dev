"""*Admin › Models*: an engine's access token left on the gateway by an engine that is not in the
record is removed, with nothing read and nothing listed, and none remains (slice AD1c, item 3b; the
owner's widening of 23 November 2026: "remove any orphaned engine tokens that already exist, and
show none are left").

**Why the gateway's own listing is not used.** The specification's passage on stale virtual keys:
every measured form of the listing returns part of a key (`key_name`) or too little to tell an
engine's key from another service's. So the Conduit asks for none, and reads no key.

**How the orphans are found without a listing or a key read.** An engine's key is *derived* from the
master key and the engine's name (`engine_key`), so a name is enough to delete its token
(`delete_engine_key`: a 200 when the gateway held it, a 404, measured, when it held none). The names
are the engines **the record has ever held or tried to Add**, which the audit keeps
(`engine_checked` for every check, `engine_added`, `engine_removed` and the key actions), **plus
any named on the command line**, minus the engines the record holds **now**. The removal is a
one-off command,
`python -m services.api.model_keys clear-orphans`, not a start-up step: it deletes keys, so it runs
when an administrator asks, not on every start of every replica (a Conduit started against a
wrong or empty models file would otherwise remove every engine's token); it is audited once per
token (`engine_token_removed`, never a key), and a second run finds none.

**What it does not reach (said in the report).** An engine the deployment declared in `osprey.yaml`
and a re-render dropped has no audit row, so no name reaches the command except by `--engine`;
and an engine the record still holds keeps its token (the local-only route), because the record
holds it.

**What each case proves**

- `test_the_tokens_the_audit_names_are_removed_and_none_remains`: for each way a token was orphaned
  (a restored models file; an Add whose save failed *before* AD1c's fix, planted at the call site:
  the check on record and the token put on the gateway), the token is gone after the command, and
  `none_remains` holds for every engine the audit names that the record does not;
- `test_an_engine_the_record_holds_keeps_its_token` (the local-only route's engine);
- `test_an_engine_named_on_the_command_line_is_cleared` (the re-render's);
- `test_a_second_run_removes_nothing_and_audits_nothing_more`, and `..._audited_once_without_a_key`;
- `test_a_refused_removal_leaves_that_token_says_so_and_clears_the_rest`: the gateway's 500;
- `test_no_listing_and_no_key_is_read`: every request the command sends is a `POST /key/delete`,
  with a derived key in its body and none in an address;
- `test_the_command_*`: the command as it is run: its words, its exit status, and a name that looks
  like a key refused without being repeated;
- rule 15: three plants at the real call site (the record's guard removed, the delete made a no-op,
  the listing asked for), each seen by the helper every case uses.

The stand-in gateway models the real one's refusals (a delete of a key it does not hold is a 404,
one its database does not take a 500, a call with a deleted key a 401): see
`test_stale_engine_keys_are_named.py::test_the_stand_in_refuses_what_the_real_gateway_refuses`.

**Keys.** Every key is made at run time: none is written in this file.

**Walks.** None: no file is read or globbed; the models folder is the test's own temporary one.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from pathlib import Path

import httpx
import pytest
from pydantic import SecretStr
from services.api import model_keys
from services.api.model_admin import (
    GatewayAdmin,
    InMemoryModelAdminAudit,
    ModelAdmin,
    OrphanedTokens,
    gateway_model_name,
)

from adapters.model_litellm.stand_in import StandInProvider
from adapters.model_litellm.usage import engine_key
from schemas.deployment import ModelProviderConfig
from schemas.model_admin import EngineLimits
from tests.services.api.test_stale_engine_keys_are_named import (
    ADMIN,
    KEYED,
    MODEL,
    Site,
    a_key,
    finished,
    local_only,
    re_rendered,
    restored,
    token_left,
    unsaved_add,
)

NAME = "gemini"


@pytest.fixture
def site(tmp_path: Path) -> Site:
    return Site(tmp_path)


class Recorder:
    """Every request an admin sends to the gateway, as method, path and query."""

    def __init__(self) -> None:
        self.requests: list[tuple[str, str, str]] = []

    def watch(self, site: Site, admin: ModelAdmin) -> None:
        inner = site.gateway.transport()

        async def handler(request: httpx.Request) -> httpx.Response:
            self.requests.append((request.method, request.url.path, request.url.query.decode()))
            return await inner.handle_async_request(request)  # type: ignore[return-value]

        admin._gateway._http = httpx.AsyncClient(  # noqa: SLF001 - the real call site's client
            base_url="http://litellm:4000",
            transport=httpx.MockTransport(handler),
            headers={"Authorization": f"Bearer {site.master}"},
        )


async def planted_orphan_before_the_fix(site: Site) -> str:
    """The state the owner's deployment can hold: a check on record (its audit row), the token put
    on the gateway by the Add's reconcile, and the save then failed, so no engine in the record.
    The token is put by the code's own `put_engine_key` through the master key's client, as
    `_reconcile` puts it (the fix no longer lets `add_checked` leave one)."""
    admin = site.process()
    await admin.start()
    checked = await admin.check(
        ADMIN, ModelProviderConfig.model_validate(KEYED), SecretStr(site.typed)
    )
    assert checked.ok, checked.words
    await GatewayAdmin(admin._gateway.http).put_engine_key(  # noqa: SLF001
        ModelProviderConfig.model_validate(KEYED), EngineLimits()
    )
    assert token_left(site, NAME), "the plant: the orphaned token is on the gateway"
    await finished(admin)
    return NAME


def audited_engines(site: Site) -> set[str]:
    return {e.engine for e in site.audit.entries if e.engine}


def none_remains(site: Site, admin: ModelAdmin, also: Sequence[str] = ()) -> list[str]:
    """Every engine the audit names (or `also` names) that the record does not hold and that still
    has a token on the gateway: the thing the slice must leave empty. Read from the stand-in's own
    state, not derived here."""
    held = {p.name for p in admin.settings.providers}
    return sorted(name for name in (audited_engines(site) | set(also)) - held if site.tokens(name))


async def cleared(site: Site, engines: Sequence[str] = ()) -> tuple[ModelAdmin, OrphanedTokens]:
    admin = site.process()
    result = await admin.clear_orphaned_tokens("cli:test", engines)
    return admin, result


# --- the tokens the audit names are removed, and none remains -----------------------------------


@pytest.mark.parametrize("orphaned", ["restored", "failed save before the fix"])
async def test_the_tokens_the_audit_names_are_removed_and_none_remains(
    site: Site, orphaned: str
) -> None:
    name = await (restored(site) if orphaned == "restored" else planted_orphan_before_the_fix(site))
    assert token_left(site, name), "the plant: a token is orphaned"
    admin, result = await cleared(site)
    assert site.tokens(name) == [], "the orphaned token is still on the gateway"
    assert none_remains(site, admin) == []
    assert result.removed == (name,), result
    await finished(admin)


async def test_an_engine_the_record_holds_keeps_its_token(site: Site) -> None:
    """The local-only route leaves the token of an engine the record still holds: it is not an
    orphan (it returns when local-only is switched off), so it stays."""
    name = await local_only(site)
    assert name in audited_engines(site), "the plant: the audit names the engine"
    admin, result = await cleared(site)
    assert token_left(site, name), "a token of an engine the record holds was removed"
    assert result.removed == (), result
    await finished(admin)


async def test_an_engine_named_on_the_command_line_is_cleared(site: Site) -> None:
    """A re-render drops a declared engine that never had an audit row: only its name, given by the
    administrator, reaches it."""
    name = await re_rendered(site)
    assert name not in audited_engines(site), "the plant: the audit never named the engine"
    assert token_left(site, name)
    admin, result = await cleared(site)
    assert token_left(site, name), "nothing named the engine, yet its token was removed"
    admin, result = await cleared(site, [name])
    assert site.tokens(name) == []
    assert none_remains(site, admin, [name]) == []
    assert result.removed == (name,), result
    await finished(admin)


async def test_only_orphans_are_removed(site: Site) -> None:
    """One engine in the record, one orphaned: the first keeps its token and keeps serving."""
    other_key = a_key()
    site.gateway.providers["openai"] = StandInProvider(  # type: ignore[index]
        other_key, frozenset({"gpt-4o-mini"})
    )
    admin = site.process()
    await admin.start()
    await site.added(admin)  # gemini, in the record
    second = await admin.check(
        ADMIN,
        ModelProviderConfig.model_validate(
            {"name": "openai", "label": "OpenAI", "roles": {"extraction": "gpt-4o-mini"}}
        ),
        SecretStr(other_key),
    )
    assert second.ok, second.words
    await GatewayAdmin(admin._gateway.http).put_engine_key(  # noqa: SLF001
        ModelProviderConfig.model_validate(
            {"name": "openai", "label": "OpenAI", "roles": {"extraction": "gpt-4o-mini"}}
        ),
        EngineLimits(),
    )
    result = await admin.clear_orphaned_tokens("cli:test")
    assert site.tokens("openai") == []
    assert token_left(site, NAME)
    assert result.removed == ("openai",), result
    assert await site.call(engine_key(site.master, NAME), gateway_model_name(NAME, MODEL)) == 200
    await finished(admin)


# --- safe to run twice, audited once -------------------------------------------------------------


async def test_a_second_run_removes_nothing_and_audits_nothing_more(site: Site) -> None:
    name = await planted_orphan_before_the_fix(site)
    first = site.process()
    one = await first.clear_orphaned_tokens("cli:test")
    rows = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert one.removed == (name,) and len(rows) == 1, (one, rows)
    second = site.process()
    two = await second.clear_orphaned_tokens("cli:test")
    assert two.removed == () and name in two.none_held, two
    rows_again = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert len(rows_again) == 1, "the second run audited a removal that it did not make"
    assert site.tokens(name) == []
    await finished(first, second)


async def test_each_removal_is_audited_once_without_a_key(
    site: Site, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    name = await planted_orphan_before_the_fix(site)
    token = engine_key(site.master, name)
    admin = site.process()
    await admin.clear_orphaned_tokens("cli:admin")
    [row] = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert row.engine == name and row.by == "cli:admin" and row.outcome.startswith("done"), row
    shown = " ".join([caplog.text, row.model_dump_json(), admin.view().model_dump_json()])
    for secret in (site.master, site.typed, token):
        assert secret not in shown
    await finished(admin)


async def test_a_refused_removal_leaves_that_token_says_so_and_clears_the_rest(
    site: Site, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    name = await planted_orphan_before_the_fix(site)
    site.gateway.refuse_key_delete = 500
    admin = site.process()
    result = await admin.clear_orphaned_tokens("cli:test", ["acme"])
    assert token_left(site, name), "the refused delete removed the token"
    assert result.refused == ("acme", name) or result.refused == (name, "acme"), result
    assert result.removed == () and result.words, result
    rows = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert rows and all(r.outcome.startswith("refused") for r in rows), rows
    shown = " ".join([caplog.text, result.words, *(r.model_dump_json() for r in rows)])
    for secret in (site.master, site.typed, engine_key(site.master, name)):
        assert secret not in shown
    # The gateway answers again: the next run clears it, and the refusals were not remembered.
    site.gateway.refuse_key_delete = None
    after = await site.process().clear_orphaned_tokens("cli:test")
    assert after.removed == (name,) and site.tokens(name) == []
    await finished(admin)


# --- no listing, no key read ---------------------------------------------------------------------


async def test_no_listing_and_no_key_is_read(site: Site) -> None:
    name = await planted_orphan_before_the_fix(site)
    admin = site.process()
    seen = Recorder()
    seen.watch(site, admin)
    await admin.clear_orphaned_tokens("cli:test", ["acme"])
    assert seen.requests, "the plant: the command sent requests"
    assert {(m, p) for m, p, _ in seen.requests} == {("POST", "/key/delete")}, seen.requests
    assert all(q == "" for _, _, q in seen.requests), "an address carried a query"
    assert name not in " ".join(p for _, p, _ in seen.requests)
    token = engine_key(site.master, name)
    assert not any(token in f"{m} {p} {q}" for m, p, q in seen.requests), "a key in an address"
    await finished(admin)


# --- the command as it is run ---------------------------------------------------------------------


class Closing(InMemoryModelAdminAudit):
    async def close(self) -> None:
        return None


def as_run(monkeypatch: pytest.MonkeyPatch, site: Site) -> ModelAdmin:
    """The command's own `_run`, with `_admin` giving it the site's gateway and an in-memory audit
    (a deployment's is Postgres): everything else is the command's."""
    site.audit = Closing(entries=site.audit.entries)  # closable, as Postgres's is
    admin = site.process()

    async def given(*, reconcile: bool = True) -> tuple[ModelAdmin, httpx.AsyncClient, Closing]:
        assert not reconcile, "clear-orphans must not reconcile the gateway"
        assert isinstance(site.audit, Closing)
        return admin, httpx.AsyncClient(), site.audit

    monkeypatch.setattr(model_keys, "_admin", given)
    return admin


async def test_the_command_says_what_it_removed_and_exits_zero(
    site: Site, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    name = await planted_orphan_before_the_fix(site)
    admin = as_run(monkeypatch, site)
    status = await model_keys._run(["clear-orphans", "--by", "ops"])  # noqa: SLF001
    said = capsys.readouterr()
    assert status == 0, said
    assert name in said.out and "removed" in said.out, said.out
    assert site.tokens(name) == []
    for secret in (site.master, site.typed, engine_key(site.master, name)):
        assert secret not in said.out + said.err
    again = await model_keys._run(["clear-orphans", "--by", "ops"])  # noqa: SLF001
    assert again == 0, "a second run is safe"
    assert "none" in capsys.readouterr().out
    await finished(admin)


async def test_the_command_exits_one_and_says_so_when_a_removal_is_refused(
    site: Site, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    name = await planted_orphan_before_the_fix(site)
    admin = as_run(monkeypatch, site)
    site.gateway.refuse_key_delete = 500
    status = await model_keys._run(["clear-orphans"])  # noqa: SLF001
    said = capsys.readouterr()
    assert status == 1, said
    assert name in said.out + said.err and "still held" in said.out + said.err
    assert token_left(site, name)
    for secret in (site.master, site.typed, engine_key(site.master, name)):
        assert secret not in said.out + said.err
    await finished(admin)


async def test_the_command_refuses_a_name_that_looks_like_a_key_without_repeating_it(
    site: Site, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    name = await planted_orphan_before_the_fix(site)
    admin = as_run(monkeypatch, site)
    typed_by_mistake = a_key()
    status = await model_keys._run(  # noqa: SLF001
        ["clear-orphans", "--engine", typed_by_mistake]
    )
    said = capsys.readouterr()
    assert status == 1
    assert typed_by_mistake not in said.out + said.err, "the name that looks like a key was echoed"
    assert token_left(site, name), "a refused command still removed a token"
    await finished(admin)


# --- rule 15: the helper every case reads sees each fault, at the real call site ------------------


async def test_a_clearing_with_no_record_guard_would_turn_the_held_engine_case_red(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Plant 1: the candidates are every engine the audit names, the record's engines too."""

    def every_name(self: ModelAdmin, named: set[str]) -> list[str]:  # noqa: ARG001
        return sorted(named)

    monkeypatch.setattr(ModelAdmin, "_orphan_candidates", every_name)
    name = await local_only(site)
    admin, _ = await cleared(site)
    assert not token_left(site, name), "the plant did not remove the held engine's token"
    await finished(admin)


async def test_a_delete_that_does_nothing_leaves_a_token_the_helper_sees(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Plant 2: the engine key's delete made a no-op, as a clearing that never deleted would be."""

    async def does_nothing(self: GatewayAdmin, provider: str) -> bool:  # noqa: ARG001
        return True

    monkeypatch.setattr(GatewayAdmin, "delete_engine_key", does_nothing)
    name = await planted_orphan_before_the_fix(site)
    admin, _ = await cleared(site)
    assert none_remains(site, admin) == [name], "the helper cannot see a token that is left"
    await finished(admin)


async def test_a_listing_would_be_seen_by_the_request_check(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Plant 3: a clearing that asked for the gateway's listing first."""
    real = GatewayAdmin.delete_engine_key

    async def listing_first(self: GatewayAdmin, provider: str) -> bool:
        await self._call("GET", "/key/list?return_full_object=true")  # noqa: SLF001
        return await real(self, provider)

    monkeypatch.setattr(GatewayAdmin, "delete_engine_key", listing_first)
    await planted_orphan_before_the_fix(site)
    admin = site.process()
    seen = Recorder()
    seen.watch(site, admin)
    await admin.clear_orphaned_tokens("cli:test")
    assert {(m, p) for m, p, _ in seen.requests} != {("POST", "/key/delete")}, seen.requests
    await finished(admin)


async def test_an_unsaved_add_after_the_fix_needs_no_clearing(site: Site) -> None:
    """The fix and the clearing agree: a failed Add now leaves nothing, so nothing is found."""
    await unsaved_add(site)
    admin, result = await cleared(site)
    assert result.removed == (), result
    assert none_remains(site, admin) == []
    await finished(admin)


async def test_the_master_key_missing_refuses_every_removal_in_words(site: Site) -> None:
    """With no master key no engine's key can be derived: nothing is removed, and it is said."""
    name = await planted_orphan_before_the_fix(site)
    admin = site.process()
    admin._gateway._master = ""  # noqa: SLF001 - what a Conduit given no master key holds
    result = await admin.clear_orphaned_tokens("cli:test")
    assert result.removed == () and result.words and "master key" in result.words, result
    assert token_left(site, name)
    await finished(admin)
