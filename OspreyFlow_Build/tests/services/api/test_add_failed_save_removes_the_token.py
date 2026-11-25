"""*Admin › Models*, **Add**: an Add whose record cannot be saved leaves no access token for the
engine on the gateway (slice AD1c; the owner's ruling of 23 November 2026, which named this fourth
route in AD1b's test and the specification and fixed it here, before any release).

**The fault.** `add_checked` runs `_reconcile(proposed)`, which puts the engine's derived access
token (`put_engine_key`) and its entries on the gateway, *before* it saves the record. A save that
fails (an unwritable models file: a full disk) is undone by putting the gateway back as the file
says, which withdraws the entries and not the token. The engine was never in the record, so no
removal route clears the token, and the 15-minute sweep removes only a check's own key.

**What each case proves**

- `test_a_failed_save_leaves_no_token_and_the_check_held`: the route AD1b names and plants
  (`test_stale_engine_keys_are_named.unsaved_add`, driven the way the screen drives it), then
  `token_left` is false, no entry stands, the check is still in the file and its key is still held
  so the administrator can Cancel it;
- `test_the_held_check_can_be_cancelled_and_added_again`: the check is not lost, and an Add after
  the file can be written again serves the engine with a token made afresh;
- `test_a_refused_removal_leaves_the_token_and_says_so_in_words`: the gateway refuses the delete
  (the stand-in's 500, which the pinned gateway gives when its database does not take a write): the
  token stays, the words say so, name the engine, and hold no key;
- `test_every_other_way_through_add_after_the_gateway_was_written_to` (the failure-point table the
  report gives): a refusal of the key's own write (nothing to remove), an answer lost after the key
  landed (removed), a cancellation after it landed (removed, shielded from the cancellation), a
  record saved and a later step failing (**the engine is in the record, so its token stays**: the
  removal must never reach an engine the record holds);
- `test_another_engines_token_is_not_removed`: only the failing Add's engine loses its token;
- `test_no_secret_reaches_a_log_an_answer_or_the_audit`: after every case, the log, the audit, the
  models file, the view, the routes, the check's answer and the refused Add's words hold neither
  the master key, the typed key, the client gateway's token nor the engine's token;
- rule 15, `test_a_delete_that_does_nothing_turns_this_red`: the delete made a no-op at the real
  call site (`GatewayAdmin.delete_engine_key`) is seen by the helper every case above uses, so a
  fix that stopped removing the token cannot pass.

**Round 2, fault (b): a process killed between the token and the save** (the owner's ruling of
24 November 2026). The in-process undo above never runs in a killed process, so the token it made
stays, with nothing to remove it. **A write-ahead note** (`token_notes` in the models file: the
engine's name, who and when, never a key) is saved *before* the token is made and cleared by the
same save that records the engine; start-up (and the next change) removes the token of an engine
that has a note and that the record does not hold, by derivation, and clears the note.

- `test_a_killed_process_leaves_a_token_that_the_next_start_removes` (the failure table's row 5):
  the process ends after the token landed, at two points (the save raises a process-ending
  error; the process is dropped while the token's answer is awaited), nothing after the kill runs
  (no undo, no audit), a fresh instance starts, the token is gone, the note is gone, the check is
  still held;
- `test_the_note_is_in_the_file_before_the_token_is_made`: read at the request that makes the
  token; and `test_a_file_that_cannot_take_the_note_refuses_the_add_before_any_token_is_made`;
- `test_a_note_holds_no_key`; `test_a_note_for_an_engine_the_record_holds_removes_nothing`;
- `test_a_refused_removal_at_start_up_leaves_the_note_and_says_so_in_words`, and the next start
  retries; `test_an_ordinary_add_and_a_failed_save_leave_no_note`;
- rule 15: `test_a_start_up_that_ignores_the_record_would_turn_the_held_case_red` and
  `test_a_start_up_that_removes_nothing_turns_the_killed_case_red`.

The stand-in gateway models the real one's refusals, not only its grants
(`test_stale_engine_keys_are_named.py::test_the_stand_in_refuses_what_the_real_gateway_refuses`).

**Keys.** Every key is made at run time (the owner's rules): none is written in this file.

**Walks.** None: no file is read or globbed; the models folder is the test's own temporary one.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import datetime
from pathlib import Path

import httpx
import pytest
import yaml
from pydantic import SecretStr
from services.api.model_admin import (
    GatewayAdmin,
    ModelAdmin,
    ModelAdminRefused,
    ModelSettingsFile,
    credential_name,
    gateway_model_name,
)

from adapters.model_litellm.stand_in import StandInProvider
from adapters.model_litellm.usage import engine_key
from schemas.deployment import ModelProviderConfig
from tests.services.api.test_stale_engine_keys_are_named import (
    ADMIN,
    CLIENT_MODEL,
    KEYED,
    MODEL,
    Site,
    a_key,
    engine_is_gone,
    finished,
    leaked,
    token_left,
    unsaved_add,
)

NAME = "gemini"


@pytest.fixture
def site(tmp_path: Path) -> Site:
    return Site(tmp_path)


def held_checks(site: Site) -> list[str]:
    """The engines whose checks the models file holds, read from the file itself."""
    saved = ModelSettingsFile(site.folder).load()
    assert saved is not None, "the models file holds a record"
    return [c.provider.name for c in saved.checks.values()]


def held_providers(site: Site) -> list[str]:
    saved = ModelSettingsFile(site.folder).load()
    return [] if saved is None else [p.name for p in saved.providers]


async def checked(site: Site, admin: ModelAdmin) -> str:
    result = await admin.check(
        ADMIN, ModelProviderConfig.model_validate(KEYED), SecretStr(site.typed)
    )
    site.answers.append(result.model_dump_json())
    assert result.ok and result.check, result.words
    return result.check


def around(
    site: Site,
    admin: ModelAdmin,
    *,
    before: Callable[[httpx.Request], httpx.Response | None] | None = None,
    after: Callable[[httpx.Request, httpx.Response], Awaitable[httpx.Response]] | None = None,
) -> None:
    """Every request the admin sends reaches the stand-in unless `before` answers it first (a write
    that never lands), and `after` sees the answer **after the stand-in has acted** (a write that
    landed and whose answer is lost, or that stalls)."""
    inner = site.gateway.transport()

    async def handler(request: httpx.Request) -> httpx.Response:
        if before is not None and (answered := before(request)) is not None:
            return answered
        answer = await inner.handle_async_request(request)
        return answer if after is None else await after(request, answer)  # type: ignore[arg-type]

    admin._gateway._http = httpx.AsyncClient(  # noqa: SLF001 - the real call site's own client
        base_url="http://litellm:4000",
        transport=httpx.MockTransport(handler),
        headers={"Authorization": f"Bearer {site.master}"},
    )


def only_the_key_made(request: httpx.Request) -> bool:
    return request.method == "POST" and request.url.path == "/key/generate"


async def unwritable(site: Site) -> tuple[ModelAdmin, str]:
    """A Conduit with a passed check held, whose file then refuses the record that holds the
    engine (as a full disk does): what `unsaved_add` does, with the admin and the check kept."""
    admin = site.process()
    await admin.start()
    check = await checked(site, admin)
    real = admin._file.save  # noqa: SLF001

    def cannot_save(settings):  # type: ignore[no-untyped-def]
        if any(p.name == NAME for p in settings.providers):
            raise OSError(28, "No space left on device")
        real(settings)

    admin._file.save = cannot_save  # type: ignore[method-assign]  # noqa: SLF001
    return admin, check


# --- items 1 and 2: the route AD1b names ---------------------------------------------------------


async def test_a_failed_save_leaves_no_token_and_the_check_held(site: Site) -> None:
    """AD1b's fourth route, driven by its own driver: afterwards no token for the engine is on the
    gateway, no entry stands, the check is still in the file, and its key is still held."""
    name = await unsaved_add(site)
    assert name == NAME
    assert not token_left(site, name), "the engine's access token is still on the gateway"
    assert site.tokens(name) == [], "a token tagged with the engine's name is on the gateway"
    assert engine_is_gone(site, name)
    assert held_providers(site) == [], "the record holds an engine it could not save"
    assert held_checks(site) == [name], "the check is no longer held, so it cannot be cancelled"
    assert site.gateway.credential(credential_name(name)) == site.typed, (
        "the check's own key was removed with the refused Add: Cancel and the sweep remove it"
    )


async def test_the_held_check_can_be_cancelled_and_added_again(site: Site) -> None:
    admin, check = await unwritable(site)
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    assert site.tokens(NAME) == []
    admin._file.save = ModelSettingsFile(site.folder).save  # type: ignore[method-assign]  # noqa: SLF001
    # The file can be written again: the same check adds the engine, which is served by a token
    # made afresh (the one the master key derives for it).
    await admin.add_checked(ADMIN, check)
    assert token_left(site, NAME), "the engine added after a failed save has no token"
    assert await site.call(engine_key(site.master, NAME), gateway_model_name(NAME, MODEL)) == 200
    assert held_providers(site) == [NAME]
    await finished(admin)


async def test_a_held_check_cancelled_after_a_failed_save_leaves_nothing(site: Site) -> None:
    admin, check = await unwritable(site)
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    await admin.cancel_check(ADMIN, check)
    assert held_checks(site) == []
    assert site.gateway.credential(credential_name(NAME)) is None, "Cancel left the check's key"
    assert site.tokens(NAME) == []
    assert engine_is_gone(site, NAME)
    await finished(admin)


async def test_a_refused_removal_leaves_the_token_and_says_so_in_words(
    site: Site, caplog: pytest.LogCaptureFixture
) -> None:
    """The removal is refused by the gateway (the stand-in's 500, a write its database does not
    take): the token stays, the refusal says so in words and names the engine, never reveals a key,
    and the check stays held so the administrator can still Cancel it."""
    caplog.set_level(logging.DEBUG)
    admin, check = await unwritable(site)
    site.gateway.refuse_key_delete = 500
    with pytest.raises(ModelAdminRefused) as refused:
        await admin.add_checked(ADMIN, check)
    site.answers.append(refused.value.words)
    words = refused.value.words
    assert token_left(site, NAME), "the plant: the removal was refused, so the token is held"
    assert "access token" in words and NAME in words, words
    assert "could not be removed" in words and "may still be held" in words, words
    assert engine_is_gone(site, NAME), "the entries are withdrawn whatever became of the token"
    assert held_checks(site) == [NAME]
    assert held_providers(site) == []
    token = engine_key(site.master, NAME)
    assert leaked(site, admin, caplog, token) == [], "a key reached the words, a log or the audit"
    # The words never say it was put back or removed when it was not.
    assert "was removed" not in words.replace("could not be removed", ""), words
    await finished(admin)


async def test_a_refused_removal_in_the_undo_is_retried_at_the_next_start(site: Site) -> None:
    """The in-process undo's refusal leaves the token and its note; the next start removes it."""
    admin, check = await unwritable(site)
    site.gateway.refuse_key_delete = 500
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    assert token_left(site, NAME) and noted_tokens(site) == [NAME]
    site.gateway.refuse_key_delete = None
    fresh = site.process()
    await fresh.start()
    assert site.tokens(NAME) == [] and noted_tokens(site) == []
    assert held_checks(site) == [NAME]
    await finished(admin, fresh)


async def refused_once_then_started(site: Site) -> tuple[ModelAdmin, str]:
    """The Conduit is running (its start-up finished): an Add's save fails, the undo's removal of
    the token is refused by the gateway, and the gateway then answers again. The token and its
    note are left; no restart follows."""
    admin, check = await unwritable(site)
    site.gateway.refuse_key_delete = 500
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    assert token_left(site, NAME) and noted_tokens(site) == [NAME], "the plant: held, and noted"
    site.gateway.refuse_key_delete = None
    return admin, check


async def test_the_next_change_removes_a_token_the_gateway_refused_to_remove(site: Site) -> None:
    """The administrator's words: "The Conduit removes it again at its next change
    and at its next start". The start half is `test_a_refused_removal_in_the_undo_is_retried_at_the_
    next_start`; this is the change half, in the same running instance (**no restart**): the
    gateway refused once, start-up has finished, and the next change (Cancel) clears the token,
    clears the note, and audits the removal once, without a token."""
    admin, check = await refused_once_then_started(site)
    await admin.cancel_check(ADMIN, check)
    assert site.tokens(NAME) == [], (
        "the next change left the token the gateway had refused to remove"
    )
    assert not token_left(site, NAME)
    assert noted_tokens(site) == [], "the note was not cleared"
    removed = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert len(removed) == 1 and removed[0].outcome.startswith("done:"), removed
    assert engine_is_gone(site, NAME)
    await finished(admin)


async def test_a_change_that_does_not_settle_the_notes_turns_the_next_change_case_red(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15: `_settle_token_notes_quietly` stubbed out at its real call site (the start of
    `_change`) leaves the token and its note in the same driver, so the case above fails for the
    reason it claims."""
    admin, check = await refused_once_then_started(site)

    async def does_nothing(self: ModelAdmin) -> None:
        return None

    monkeypatch.setattr(ModelAdmin, "_settle_token_notes_quietly", does_nothing)
    await admin.cancel_check(ADMIN, check)
    assert token_left(site, NAME), "the stub did not stop the change settling the note"
    assert noted_tokens(site) == [NAME]
    await finished(admin)


async def test_a_refused_removal_is_audited_without_a_key(site: Site) -> None:
    admin, check = await unwritable(site)
    site.gateway.refuse_key_delete = 500
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    refused = [e for e in site.audit.entries if e.action == "engine_added"]
    assert len(refused) == 1 and refused[0].outcome.startswith("refused:"), refused
    assert "access token" in refused[0].outcome
    await finished(admin)


# --- item 4: every other way through Add after the gateway was written to ------------------------


async def test_every_other_way_through_add_after_the_gateway_was_written_to(
    site: Site, caplog: pytest.LogCaptureFixture
) -> None:
    """The failure-point table. Each row drives the point, then reads the gateway."""
    caplog.set_level(logging.DEBUG)
    # 1. The gateway refuses the key's own write (an answered refusal: it did not land).
    admin, check = await unwritable(site)

    def refuses_the_key(request: httpx.Request) -> httpx.Response | None:
        if only_the_key_made(request):  # answered before it reaches the gateway: nothing landed
            return httpx.Response(500, json={"error": {"message": "refused"}})
        return None

    around(site, admin, before=refuses_the_key)
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    assert site.tokens(NAME) == [], "row 1: a token is held after a refused key write"
    assert engine_is_gone(site, NAME)
    await finished(admin)


async def test_an_answer_lost_after_the_key_landed_removes_the_token(site: Site) -> None:
    """Row 2: the key's write landed and its answer was lost (a transport failure: the code cannot
    tell whether it landed). The token is on the gateway and the undo removes it."""
    admin, check = await unwritable(site)
    landed: list[bool] = []

    async def lost(request: httpx.Request, answer: httpx.Response) -> httpx.Response:
        if only_the_key_made(request):
            landed.append(token_left(site, NAME))
            raise httpx.ReadTimeout("no answer", request=request)
        return answer

    around(site, admin, after=lost)
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    assert landed == [True], "the plant: the key had landed when its answer was lost"
    assert site.tokens(NAME) == [], "row 2: the token that landed stays on the gateway"
    assert engine_is_gone(site, NAME)
    assert held_checks(site) == [NAME]
    await finished(admin)


async def test_a_cancellation_after_the_key_landed_removes_the_token(site: Site) -> None:
    """Row 3: the task is cancelled while the key's answer is awaited, after it landed. The undo is
    shielded from the cancellation, so the token is removed before the cancellation passes on."""
    admin, check = await unwritable(site)
    landed = asyncio.Event()

    async def stalls(request: httpx.Request, answer: httpx.Response) -> httpx.Response:
        if only_the_key_made(request):
            landed.set()
            await asyncio.Event().wait()
        return answer

    around(site, admin, after=stalls)
    task = asyncio.ensure_future(admin.add_checked(ADMIN, check))
    await asyncio.wait_for(landed.wait(), 10)
    assert token_left(site, NAME), "the plant: the key had landed when the task was cancelled"
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert site.tokens(NAME) == [], "row 3: a cancelled Add left its token on the gateway"
    assert engine_is_gone(site, NAME)
    await finished(admin)


async def test_a_record_saved_and_a_later_step_failing_keeps_the_token(site: Site) -> None:
    """Row 4: the record was saved (it holds the engine) and a step after the save failed. The
    engine is in the record, so the undo keeps its entries **and its token**: the removal reaches
    only an engine the record does not hold."""
    admin = site.process()
    await admin.start()
    check = await checked(site, admin)

    def fails_after_the_save(_routes: object) -> None:
        raise RuntimeError("the routes could not be offered")

    admin._on_change = fails_after_the_save  # type: ignore[method-assign]  # noqa: SLF001
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    assert held_providers(site) == [NAME], "the plant: the record holds the engine"
    assert token_left(site, NAME), "the engine is in the record and lost its token"
    assert not engine_is_gone(site, NAME), "the engine is in the record and lost its entries"
    assert await site.call(engine_key(site.master, NAME), gateway_model_name(NAME, MODEL)) == 200
    await finished(admin)


async def test_another_engines_token_is_not_removed(site: Site) -> None:
    """The removal is of the failing Add's own engine, by its own derived key: the token of an
    engine the record holds is untouched."""
    other_key = a_key()
    site.gateway.providers["openai"] = StandInProvider(  # type: ignore[index]
        other_key, frozenset({CLIENT_MODEL})
    )
    admin = site.process()
    await admin.start()
    await site.added(admin)  # gemini, in the record
    assert token_left(site, NAME), "the plant: the held engine has its token"
    second = await admin.check(
        ADMIN,
        ModelProviderConfig.model_validate(
            {"name": "openai", "label": "OpenAI", "roles": {"extraction": CLIENT_MODEL}}
        ),
        SecretStr(other_key),
    )
    assert second.ok and second.check, second.words
    real = admin._file.save  # noqa: SLF001

    def cannot_save(settings):  # type: ignore[no-untyped-def]
        if any(p.name == "openai" for p in settings.providers):
            raise OSError(28, "No space left on device")
        real(settings)

    admin._file.save = cannot_save  # type: ignore[method-assign]  # noqa: SLF001
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, second.check)
    assert site.tokens("openai") == [], "the failing Add's own token stays"
    assert token_left(site, NAME), "another engine's token was removed"
    assert await site.call(engine_key(site.master, NAME), gateway_model_name(NAME, MODEL)) == 200
    await finished(admin)


# --- keys, and rule 15 --------------------------------------------------------------------------


@pytest.mark.parametrize("refused", [False, True], ids=["removed", "removal refused"])
async def test_no_secret_reaches_a_log_an_answer_or_the_audit(
    site: Site, caplog: pytest.LogCaptureFixture, refused: bool
) -> None:
    caplog.set_level(logging.DEBUG)
    admin, check = await unwritable(site)
    if refused:
        site.gateway.refuse_key_delete = 500
    with pytest.raises(ModelAdminRefused) as stopped:
        await admin.add_checked(ADMIN, check)
    site.answers.append(stopped.value.words)
    site.gateway.refuse_key_delete = None
    watcher = site.process()
    await watcher.start()
    await finished(watcher)
    assert leaked(site, watcher, caplog, engine_key(site.master, NAME)) == []
    await finished(admin)


async def test_a_delete_that_does_nothing_turns_this_red(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15, at the real call site: the engine key's delete made a no-op (what a fix that forgot
    to remove the token, or removed the wrong key, would be) leaves the token, and the helper every
    case above reads says so."""

    async def does_nothing(self: GatewayAdmin, provider: str) -> bool:  # noqa: ARG001
        return False

    monkeypatch.setattr(GatewayAdmin, "delete_engine_key", does_nothing)
    name = await unsaved_add(site)
    assert token_left(site, name), "the helper cannot see a token that is left"


# --- round 2, fault (b): a process killed between the token and the save -------------------------


class Killed(BaseException):
    """The process ends: a `BaseException`, as `SystemExit` is, so nothing that catches `Exception`
    sees it; and `dies` below makes everything the change does *after* the failure not run."""


async def dies(*_args: object, **_kwargs: object) -> None:
    """What a killed process does of its undo, its answer and its audit: nothing."""
    raise Killed


def noted_tokens(site: Site) -> list[str]:
    """The engines the models file holds a write-ahead note for, read from the file itself (not
    through the code under test)."""
    path = site.folder / "models.yaml"
    if not path.is_file():
        return []
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return sorted(raw.get("token_notes") or {})


def write_note(site: Site, name: str) -> None:
    """A note planted in the file, as an earlier process would have left it."""
    path = site.folder / "models.yaml"
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    raw["token_notes"] = {
        **(raw.get("token_notes") or {}),
        name: {"at": datetime(2026, 11, 24, 9), "by": ADMIN},
    }
    path.write_text(yaml.safe_dump(raw, sort_keys=False), encoding="utf-8")


KILL_POINTS = ["the save raises a process-ending error", "dropped while the token's answer waits"]


async def killed_add(site: Site, point: str) -> None:
    """An Add whose process ends after the token landed: the gateway holds the token, the file
    holds what it held when the process stopped, and **no undo, no audit and no answer follows**."""
    admin, check = await unwritable(site)
    admin._undone = dies  # type: ignore[method-assign]  # noqa: SLF001
    if point == KILL_POINTS[0]:
        real = admin._file.save  # noqa: SLF001

        def killed_at_the_save(settings):  # type: ignore[no-untyped-def]
            if any(p.name == NAME for p in settings.providers):
                raise Killed
            real(settings)

        admin._file.save = killed_at_the_save  # type: ignore[method-assign]  # noqa: SLF001
        with pytest.raises(Killed):
            await admin.add_checked(ADMIN, check)
    else:
        landed = asyncio.Event()

        async def stalls(request: httpx.Request, answer: httpx.Response) -> httpx.Response:
            if only_the_key_made(request):
                landed.set()
                await asyncio.Event().wait()
            return answer

        around(site, admin, after=stalls)
        task = asyncio.ensure_future(admin.add_checked(ADMIN, check))
        await asyncio.wait_for(landed.wait(), 10)
        task.cancel()  # the process is gone: what the task would do next is not run
        with pytest.raises(Killed):
            await task
    assert token_left(site, NAME), "the plant: the token landed before the process ended"
    assert [e for e in site.audit.entries if e.action == "engine_added"] == [], (
        "the plant: a killed process wrote no audit row"
    )


@pytest.mark.parametrize("point", KILL_POINTS)
async def test_a_killed_process_leaves_a_token_that_the_next_start_removes(
    site: Site, point: str
) -> None:
    """Row 5 of the failure table: the process ended between the token and the save. The file
    holds the check and a note for the engine; a fresh instance, as a restart makes one, removes
    the token (the engine is not in the record), withdraws nothing it should keep, and clears the
    note. The check is still held, so the administrator can Cancel it."""
    await killed_add(site, point)
    fresh = site.process()
    await fresh.start()
    assert site.tokens(NAME) == [], "row 5: the killed process's token is still on the gateway"
    assert noted_tokens(site) == [], "the note is still in the file after the token was removed"
    assert engine_is_gone(site, NAME)
    assert held_providers(site) == []
    assert held_checks(site) == [NAME], "the check is no longer held, so it cannot be cancelled"
    assert site.gateway.credential(credential_name(NAME)) == site.typed
    removed = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert len(removed) == 1 and removed[0].outcome.startswith("done"), removed
    # Safe to start again: nothing more is removed or audited.
    again = site.process()
    await again.start()
    assert len([e for e in site.audit.entries if e.action == "engine_token_removed"]) == 1
    await finished(fresh, again)


async def test_the_note_is_in_the_file_before_the_token_is_made(site: Site) -> None:
    """Write-ahead: read at the request that makes the token, the file already names the engine."""
    admin, check = await unwritable(site)
    seen: list[list[str]] = []

    def watch(request: httpx.Request) -> httpx.Response | None:
        if only_the_key_made(request):
            seen.append(noted_tokens(site))
        return None

    around(site, admin, before=watch)
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    assert seen == [[NAME]], "the token was made before the note was in the file"
    await finished(admin)


async def test_a_file_that_cannot_take_the_note_refuses_the_add_before_any_token_is_made(
    site: Site,
) -> None:
    admin, check = await unwritable(site)

    def no_write(_settings):  # type: ignore[no-untyped-def]
        raise OSError(28, "No space left on device")

    admin._file.save = no_write  # type: ignore[method-assign]  # noqa: SLF001
    sent: list[str] = []

    def watch(request: httpx.Request) -> httpx.Response | None:
        sent.append(f"{request.method} {request.url.path}")
        return None

    around(site, admin, before=watch)
    with pytest.raises(ModelAdminRefused):
        await admin.add_checked(ADMIN, check)
    assert "POST /key/generate" not in sent, "a token was made though no note could be written"
    assert site.tokens(NAME) == []
    assert engine_is_gone(site, NAME)
    await finished(admin)


async def test_a_note_holds_no_key(site: Site, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    await killed_add(site, KILL_POINTS[0])
    text = (site.folder / "models.yaml").read_text(encoding="utf-8")
    assert NAME in text and noted_tokens(site) == [NAME], "the plant: the note is in the file"
    for secret in (site.master, site.typed, engine_key(site.master, NAME)):
        assert secret not in text, "a key is in the models file's note"
    fresh = site.process()
    await fresh.start()
    assert leaked(site, fresh, caplog, engine_key(site.master, NAME)) == []
    await finished(fresh)


def deletes_seen(site: Site, admin: ModelAdmin) -> list[str]:
    """Every `POST /key/delete` the admin sends from now on (the list fills as it does)."""
    seen: list[str] = []

    def watch(request: httpx.Request) -> httpx.Response | None:
        if request.url.path == "/key/delete":
            seen.append(request.url.path)
        return None

    around(site, admin, before=watch)
    return seen


async def test_a_note_for_an_engine_the_record_holds_removes_nothing(site: Site) -> None:
    """A note whose engine the record holds (an Add that completed and whose note was left) is
    cleared without removal: no delete is sent, and the engine keeps its token and its entries."""
    admin = site.process()
    await admin.start()
    await site.added(admin)
    await finished(admin)
    write_note(site, NAME)
    assert noted_tokens(site) == [NAME], "the plant: a note for a held engine"
    fresh = site.process()
    deleted = deletes_seen(site, fresh)
    await fresh.start()
    assert deleted == [], "start-up sent a delete for an engine the record holds"
    assert token_left(site, NAME), "a held engine's token was removed"
    assert not engine_is_gone(site, NAME), "a held engine lost its entries"
    assert await site.call(engine_key(site.master, NAME), gateway_model_name(NAME, MODEL)) == 200
    assert noted_tokens(site) == [], "the note for a held engine was not cleared"
    assert [e for e in site.audit.entries if e.action == "engine_token_removed"] == []
    await finished(fresh)


async def test_a_refused_removal_at_start_up_leaves_the_note_and_says_so_in_words(
    site: Site, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    await killed_add(site, KILL_POINTS[0])
    site.gateway.refuse_key_delete = 500
    fresh = site.process()
    await fresh.start()
    assert token_left(site, NAME), "the plant: the removal was refused, so the token is held"
    assert noted_tokens(site) == [NAME], "the note was cleared though the token is still held"
    said = " ".join(r.getMessage() for r in caplog.records)
    assert "access token" in said and NAME in said and "could not be removed" in said, said
    rows = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert len(rows) == 1 and rows[0].outcome.startswith("refused"), rows
    assert leaked(site, fresh, caplog, engine_key(site.master, NAME)) == []
    # The gateway answers again: the next start retries, removes it and clears the note.
    site.gateway.refuse_key_delete = None
    after = site.process()
    await after.start()
    assert site.tokens(NAME) == [] and noted_tokens(site) == []
    await finished(fresh, after)


async def test_an_ordinary_add_and_a_failed_save_leave_no_note(site: Site) -> None:
    """The note is cleared by the save that records the engine, and by the undo that removed the
    token of a save that failed."""
    admin = site.process()
    await admin.start()
    await site.added(admin)
    assert noted_tokens(site) == [], "an Add that completed left its note"
    await finished(admin)
    other = Site(site.folder.parent / "second")
    failed = await unsaved_add(other)
    assert failed == NAME and other.tokens(NAME) == []
    assert noted_tokens(other) == [], "a failed save whose token was removed left its note"


# --- rule 15: the shapes the new tests read, at the real call site --------------------------------


async def test_a_start_up_that_ignores_the_record_would_turn_the_held_case_red(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Plant: start-up removes the token of every engine that has a note, held or not. (The
    reconcile that follows makes a held engine's token again, so the proof is the delete sent.)"""
    assert getattr(ModelAdmin, "_not_in_the_record", None) is not None, "no seam to plant"
    monkeypatch.setattr(ModelAdmin, "_not_in_the_record", lambda self, names: sorted(names))
    admin = site.process()
    await admin.start()
    await site.added(admin)
    await finished(admin)
    write_note(site, NAME)
    fresh = site.process()
    deleted = deletes_seen(site, fresh)
    await fresh.start()
    assert deleted != [], "the plant sent no delete for the held engine: the held case is blind"
    await finished(fresh)


async def test_a_start_up_that_removes_nothing_turns_the_killed_case_red(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def does_nothing(self: GatewayAdmin, provider: str) -> bool:  # noqa: ARG001
        return True

    await killed_add(site, KILL_POINTS[0])
    monkeypatch.setattr(GatewayAdmin, "delete_engine_key", does_nothing)
    fresh = site.process()
    await fresh.start()
    assert token_left(site, NAME), "the helper cannot see a token that is left"
    await finished(fresh)
