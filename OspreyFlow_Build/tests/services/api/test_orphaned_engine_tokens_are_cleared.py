"""*Admin › Models*: every engine access token on the gateway whose engine is not in the record is
removed, found by **reading the gateway's own database through a read-only role on two columns**,
and none remains (slice AD1c, items 2 to 4 of rounds 2 and 4; the owner's rulings of 23 and 24
November 2026; ADR-135 Amendment 15).

**Why the gateway's own listing is not used.** The specification's passage on stale virtual keys:
every measured form of the listing returns part of a key (`key_name`) or too little to tell an
engine's key from another service's. So the Conduit asks for none.

**How the orphans are found.** A fixed statement with no parameter,
`SELECT token, metadata FROM "LiteLLM_VerificationToken" WHERE metadata ? 'osprey_engine'`
(`services.api.gateway_tokens.ENGINE_TOKENS_SQL`), run as a PostgreSQL role that holds `SELECT` on
those two columns alone (`harness.render`'s `litellm-db` step; `tests/harness/test_gateway_token_
reader_role.py` shows the database itself refusing everything else). `token` is the stored SHA-256
hash and `metadata` the engine's tag: the engine's name comes from the tag, and each token whose
engine the record does not hold is deleted **by derivation** (`delete_engine_key`: no key read, the
key derived from the master key and the name). The same read is run again afterwards, and a token
still there is said so, by the engine's name: that re-read is how "none remains" is shown, not
claimed. A plain run removes every orphan, whatever named it (no audit row is needed).

**The command, not a start-up step, and why.** `python -m services.api.model_keys clear-orphans`
deletes keys, so it runs when an administrator asks: a Conduit replica that started while another was
between an Add's token and its record would otherwise remove that Add's token, and a Conduit given
a wrong or empty models file would remove every engine's. Each removal is audited once, by the
engine's name and that a token was removed, **never the token, its hash or its metadata**; a second
run finds none.

**`--engine NAME`, kept as a fallback and nothing more.** Where the database cannot be read (the role
is made by the `litellm-db` step, whose grant lands at the first `up` after the gateway has made its
table, and a deployment from before the role has none until its next `apply`), an administrator who
knows the engine can still remove its token by name. The scan is not given up for it: the command
says in words that it could not read, and exits 1.

**What each case proves**

- `test_every_orphan_the_gateway_database_holds_is_removed_and_none_remains`: for each way a token
  was orphaned (a restored models file; an Add whose save failed *before* AD1c's fix; a re-render
  that dropped a declared engine, which no audit row names; a token no audit or note names at all),
  a plain run removes it, and `none_remains` holds: it reads **every token the gateway fake holds
  with an `osprey_engine` tag**, not the engines the code looked for;
- `test_an_engine_the_record_holds_keeps_its_token`;
- `test_a_second_run_removes_nothing_and_audits_nothing_more`, `test_each_removal_is_audited_once_
  without_a_key_a_hash_or_a_metadata`: no part of a key (the key, its abbreviation, its ends, its
  hash) in the output, the log, the audit row or the view;
- `test_a_refused_removal_leaves_that_token_says_so_and_clears_the_rest`;
- `test_the_requests_are_one_fixed_read_and_deletes_by_derivation`: the gateway sees only
  `POST /key/delete`, and the database sees only the fixed statement;
- the **fake database refuses what the real one refuses** (rule 15's second example): a read of any
  column but `token` and `metadata`, `*`, another table and any write are each refused with
  `insufficient_privilege`; `test_the_fake_database_refuses_what_postgresql_refuses` holds it, and
  `tests/harness/test_gateway_token_reader_role.py` holds the same refusals on a real PostgreSQL;
- `test_the_statement_names_no_column_but_token_and_metadata` reads the statement's text, and is
  shown red by planted statements (`SELECT *`, `key_name`, a third column, a `WHERE` on `key_name`);
  `test_the_module_runs_only_the_fixed_statement` reads the module's own source;
- a read that cannot be made is said in fixed words and never repeats the database's error;
- a token tagged with a name that is not an engine's, and a token tagged for an engine that is not
  the one this master key derives, are **not** reported as cleared;
- rule 15: plants at the real call site (the record's guard removed, the delete made a no-op, the
  gateway's listing asked for, the code selecting `key_name` or `*`, the old audit-only candidates),
  each seen by the helper every case uses;
- the "no part of a key in what the code shows" check (`emitted`, read by the real cases) is shown
  red by two plants that change the product's own code at the site that emits: the gateway's
  refusal text quoted and each audit outcome logged (reaches the log record, the audit row and the
  command's output), and the database's error text repeated (reaches the command's output); each
  has a twin run, the same hostile input and the product as it is, green. The clearing logs nothing
  of its own, so the log plant adds the line the Add's undo already writes for a refusal.

The stand-in gateway models the real one's refusals (a delete of a key it does not hold is a 404,
one its database does not take a 500, a call with a deleted key a 401): see
`test_stale_engine_keys_are_named.py::test_the_stand_in_refuses_what_the_real_gateway_refuses`.

**The product's own reader, against the real driver and a real database (round 5).** The fake
answers `metadata` as the JSON text, as asyncpg returns a `jsonb` column (shown on the real driver by
`test_the_real_driver_returns_the_tag_as_text`, and on the fake by `test_the_fake_database_answers_the_
tag_as_text_as_the_real_driver_does`), so `_engine`'s decoding is exercised and a reader without it is
seen (`test_a_reader_that_does_not_decode_the_text_is_seen`). `test_the_products_reader_names_each_
tagged_token_through_the_real_driver_and_role` builds `PostgresGatewayTokens.from_env` from the
environment the render writes and calls `engine_tokens` against a private PostgreSQL
(`tests/private_postgres.py`, started through `running_postgres`; so the coverage gate classes this file
as not live-service, truthfully) holding the role the `litellm-db` step really makes, as the bootstrap
superuser and as a managed server's login. `test_the_readers_names_are_the_renders` ties
`PASSWORD_VARIABLE`, `ROLE` and `DATABASE` to the render's, and `test_a_name_that_drifts_from_the_
renders_is_seen` plants each drift at the constant the reader reads.

**Keys.** Every key is made at run time: none is written in this file.

**Walks.** The real-database cases look for `initdb` as the helper does (`PATH`, Homebrew's
`postgresql@*`, `/usr/lib/postgresql/*`) and render the `small` shape in memory
(`tools.reference_render`). `test_the_module_runs_only_the_fixed_statement` reads one file,
`OspreyFlow_Core/services/api/gateway_tokens.py`, by the module's own path; nothing is globbed; the
models folder is the test's own temporary one.
"""

from __future__ import annotations

import ast
import asyncio
import hashlib
import inspect
import json
import logging
import re
import secrets
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

import asyncpg
import httpx
import pytest
from harness import render as harness_render
from harness.apply import _env_pairs
from pydantic import SecretStr
from services.api import gateway_tokens, model_keys
from services.api.gateway_tokens import ENGINE_TOKENS_SQL, PostgresGatewayTokens
from services.api.model_admin import (
    GatewayAdmin,
    InMemoryModelAdminAudit,
    ModelAdmin,
    ModelAdminRefused,
    OrphanedTokens,
    gateway_model_name,
)
from tools import reference_render as ref

from adapters.model_litellm.stand_in import StandInGateway, StandInProvider
from adapters.model_litellm.usage import engine_key
from schemas.deployment import ModelProviderConfig
from schemas.model_admin import EngineLimits
from tests.gateway_reader_database import (
    LOGINS,
    Cluster,
    Step,
    gateway_database,
)
from tests.private_postgres import running_postgres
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
TABLE = "LiteLLM_VerificationToken"
GRANTED = frozenset({"token", "metadata"})
ALL_COLUMNS = ("token", "key_name", "key_alias", "spend", "models", "user_id", "metadata")


@pytest.fixture
def site(tmp_path: Path) -> Site:
    return Site(tmp_path)


# --- the gateway's database, as PostgreSQL answers the read-only role ------------------------------


def abbreviated(key: str) -> str:
    """What the gateway stores in `key_name`: part of the key (`abbreviate_api_key`)."""
    return f"{key[:4]}...{key[-4:]}"


_KEYWORDS = {"select", "from", "where", "is", "not", "null", "and", "or"}


class GatewayDatabase:
    """The gateway's `LiteLLM_VerificationToken` table, read as the role the `litellm-db` step makes:
    `SELECT` on the columns in `granted` and nothing else. Its rows are the stand-in gateway's own
    virtual keys, read when asked, so a token the code deletes is gone from the next read. The table's
    shape is the pinned schema's: besides `token` (the SHA-256 hash) and `metadata`, the columns that
    hold part of a key (`key_name`) or other things, **returned only if a statement asks for them and
    the role was granted them** (never, by the step). A read of any column not granted, `*` (which
    names every column), another table and every write are refused as PostgreSQL refuses them:
    `InsufficientPrivilegeError`, SQLSTATE 42501, "permission denied for table"."""

    def __init__(
        self,
        gateway: StandInGateway,
        granted: frozenset[str] = GRANTED,
        *,
        unreachable: bool = False,
    ) -> None:
        self.gateway = gateway
        self.granted = granted
        self.unreachable = unreachable
        #: Every statement received, in order, whatever the answer was.
        self.statements: list[str] = []
        self.refused: list[str] = []
        #: A refusal's own words, which a test may plant a secret-looking string in.
        self.error_text = f'permission denied for table "{TABLE}"'

    # What the product's reader calls to open a connection, and the connection it gets.
    async def connect(self) -> GatewayDatabase:
        if self.unreachable:
            raise OSError("connection refused")
        return self

    async def close(self) -> None:
        return None

    def rows(self) -> list[dict[str, Any]]:
        out = []
        for key, held in self.gateway.virtual_keys().items():
            out.append({
                "token": hashlib.sha256(key.encode()).hexdigest(),
                "key_name": abbreviated(key),
                "key_alias": held.alias,
                "spend": held.spend,
                "models": list(held.models),
                "user_id": None,
                # The real driver returns a `jsonb` column as the JSON text, not as a dict: the
                # product's reader decodes it, and the fake answers in the shape it will get.
                "metadata": json.dumps(dict(held.metadata)),
            })  # fmt: skip
        return out

    def _refuse(self, sql: str) -> asyncpg.InsufficientPrivilegeError:
        self.refused.append(sql)
        return asyncpg.InsufficientPrivilegeError(self.error_text)

    async def execute(self, sql: str, *args: Any) -> str:
        self.statements.append(sql)
        raise self._refuse(sql)  # the role holds no write

    async def fetch(self, sql: str, *args: Any) -> list[dict[str, Any]]:
        self.statements.append(sql)
        flat = " ".join(sql.split())
        shaped = re.fullmatch(
            rf'(?is)SELECT (?P<cols>.+?) FROM "{TABLE}"(?: WHERE (?P<where>.+))?', flat
        )
        if shaped is None:
            raise self._refuse(sql)  # another table, a write, or a shape the role has no grant for
        asked = [c.strip().strip('"') for c in shaped["cols"].split(",")]
        if "*" in asked:
            asked = list(ALL_COLUMNS)
        where = shaped["where"] or ""
        in_where = re.findall(r'"?([A-Za-z_]\w*)"?', re.sub(r"'[^']*'", "", where))
        used = {c for c in in_where if c.lower() not in _KEYWORDS}
        if (set(asked) | used) - self.granted:
            raise self._refuse(sql)
        rows = self.rows()
        if where:
            tag = re.fullmatch(r"metadata \? '(\w+)'", where.strip())
            assert tag, f"the fake models only a tag test in a WHERE, not {where!r}"
            rows = [r for r in rows if tag[1] in json.loads(r["metadata"])]
        return [{c: r[c] for c in asked} for r in rows]


def reading(site: Site, database: GatewayDatabase | None = None) -> GatewayDatabase:
    return database or GatewayDatabase(site.gateway)


def process(site: Site, database: GatewayDatabase | None = None) -> ModelAdmin:
    """A Conduit over the site, given the reader the command builds (over the fake database)."""
    admin = site.process()
    admin._gateway_tokens = PostgresGatewayTokens(  # noqa: SLF001
        (database or reading(site)).connect
    )
    return admin


# --- the plants: a token orphaned by each route ------------------------------------------------------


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


async def unnamed_by_anything(site: Site) -> str:
    """A token no audit row, no check and no note names: put on the gateway by a process whose
    record was lost with its volume. Only the gateway's own database knows it."""
    other = "ghost"
    http = httpx.AsyncClient(
        base_url="http://litellm:4000",
        transport=site.gateway.transport(),
        headers={"Authorization": f"Bearer {site.master}"},
    )
    site.gateway.providers[other] = StandInProvider(a_key(), frozenset({"gpt-4o-mini"}))  # type: ignore[index]
    await GatewayAdmin(http).put_engine_key(
        ModelProviderConfig.model_validate(
            {"name": other, "label": "Ghost", "roles": {"extraction": "gpt-4o-mini"}}
        ),
        EngineLimits(),
    )
    await http.aclose()
    assert token_left(site, other)
    assert not [e for e in site.audit.entries if e.engine == other], "the plant: nothing names it"
    return other


ORPHANED = {
    "restored": restored,
    "failed save before the fix": planted_orphan_before_the_fix,
    "re-rendered, no audit row": re_rendered,
    "named by nothing": unnamed_by_anything,
}


def none_remains(site: Site, admin: ModelAdmin) -> list[str]:
    """Every token the gateway holds that is tagged `osprey_engine` for an engine the record does
    not hold: the thing the slice must leave empty. Read from **every** virtual key the stand-in
    holds, not from the engines the audit names or the code looked for, so an orphan the code never
    thought of is seen."""
    held = {p.name for p in admin.settings.providers}
    return sorted(
        engine
        for key, token in site.gateway.virtual_keys().items()
        if (engine := token.metadata.get("osprey_engine")) and engine not in held
    )


async def cleared(
    site: Site, engines: Sequence[str] = (), database: GatewayDatabase | None = None
) -> tuple[ModelAdmin, OrphanedTokens]:
    admin = process(site, database)
    result = await admin.clear_orphaned_tokens("cli:test", engines)
    return admin, result


def shown_parts(site: Site, name: str) -> list[str]:
    """Every part of an engine's key a person, a log or the record must never be shown: the master
    key, the key typed, the engine's token, its abbreviation (what `key_name` holds), its two ends
    and its hash."""
    token = engine_key(site.master, name)
    return [
        site.master,
        site.typed,
        token,
        abbreviated(token),
        token[:8],
        token[-8:],
        hashlib.sha256(token.encode()).hexdigest(),
    ]


def emitted(
    site: Site, admin: ModelAdmin, caplog: pytest.LogCaptureFixture, *, result: object = None,
    said: str = "",
) -> dict[str, str]:  # fmt: skip
    """Everything the code shows, by channel: the log record, every audit row, the view, the result
    and what the command printed. The one reader every "no part of a key" check uses, and the one
    the plants (`test_a_key_part_in_what_the_code_shows_...`) turn red."""
    return {
        "log": caplog.text,
        "audit": " ".join(e.model_dump_json() for e in site.audit.entries),
        "view": admin.view().model_dump_json(),
        "result": "" if result is None else repr(result),
        "output": said,
    }


def parts_shown(site: Site, name: str, text: str) -> list[str]:
    """The parts of the engine's key (`shown_parts`) found in `text`."""
    return [part for part in shown_parts(site, name) if part in text]


# --- every orphan the database holds is removed, and none remains ------------------------------------


@pytest.mark.parametrize("route", list(ORPHANED))
async def test_every_orphan_the_gateway_database_holds_is_removed_and_none_remains(
    site: Site, route: str
) -> None:
    name = await ORPHANED[route](site)
    assert token_left(site, name), "the plant: a token is orphaned"
    admin, result = await cleared(site)
    assert site.tokens(name) == [], f"the orphaned token of {route!r} is still on the gateway"
    assert none_remains(site, admin) == []
    assert result.removed == (name,), result
    assert result.still_held == () and result.unread is None and result.verified, result
    await finished(admin)


async def test_every_orphan_at_once_and_none_remains(site: Site) -> None:
    """Four routes in one deployment: one run clears the lot, and the helper sees none."""
    names = [await ORPHANED[route](site) for route in ("restored", "named by nothing")]
    admin, result = await cleared(site)
    assert sorted(result.removed) == sorted(names), result
    assert none_remains(site, admin) == []
    await finished(admin)


async def test_an_engine_the_record_holds_keeps_its_token(site: Site) -> None:
    """The local-only route leaves the token of an engine the record still holds: it is not an
    orphan (it returns when local-only is switched off), so it stays."""
    name = await local_only(site)
    admin, result = await cleared(site)
    assert token_left(site, name), "a token of an engine the record holds was removed"
    assert result.removed == (), result
    assert none_remains(site, admin) == []
    await finished(admin)


async def test_only_orphans_are_removed(site: Site) -> None:
    """One engine in the record, one orphaned: the first keeps its token and keeps serving."""
    other_key = a_key()
    site.gateway.providers["openai"] = StandInProvider(  # type: ignore[index]
        other_key, frozenset({"gpt-4o-mini"})
    )
    admin = process(site)
    await admin.start()
    await site.added(admin)  # gemini, in the record
    openai = ModelProviderConfig.model_validate(
        {"name": "openai", "label": "OpenAI", "roles": {"extraction": "gpt-4o-mini"}}
    )
    second = await admin.check(ADMIN, openai, SecretStr(other_key))
    assert second.ok, second.words
    await GatewayAdmin(admin._gateway.http).put_engine_key(openai, EngineLimits())  # noqa: SLF001
    result = await admin.clear_orphaned_tokens("cli:test")
    assert site.tokens("openai") == []
    assert token_left(site, NAME)
    assert result.removed == ("openai",), result
    assert await site.call(engine_key(site.master, NAME), gateway_model_name(NAME, MODEL)) == 200
    await finished(admin)


async def test_a_token_that_belongs_to_no_engine_is_not_touched(site: Site) -> None:
    """A virtual key the gateway holds with no `osprey_engine` tag (another service's) is not read
    as an engine's and not removed: the statement asks only for tagged ones."""
    name = await restored(site)
    http = httpx.AsyncClient(
        base_url="http://litellm:4000",
        transport=site.gateway.transport(),
        headers={"Authorization": f"Bearer {site.master}"},
    )
    own = a_key()
    made = await http.post(
        "/key/generate", json={"key": own, "models": [gateway_model_name(NAME, MODEL)]}
    )
    await http.aclose()
    assert made.status_code == 200, made.text
    admin, result = await cleared(site)
    assert result.removed == (name,)
    assert own in site.gateway.virtual_keys(), "a key with no engine tag was removed"
    await finished(admin)


# --- safe to run twice, audited once, without a key -----------------------------------------------


async def test_a_second_run_removes_nothing_and_audits_nothing_more(site: Site) -> None:
    name = await planted_orphan_before_the_fix(site)
    first = process(site)
    one = await first.clear_orphaned_tokens("cli:test")
    rows = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert one.removed == (name,) and len(rows) == 1, (one, rows)
    second = process(site)
    two = await second.clear_orphaned_tokens("cli:test")
    assert two.removed == () and two.considered == 0 and two.verified, two
    rows_again = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert len(rows_again) == 1, "the second run audited a removal that it did not make"
    assert site.tokens(name) == []
    await finished(first, second)


async def test_each_removal_is_audited_once_without_a_key_a_hash_or_a_metadata(
    site: Site, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    name = await planted_orphan_before_the_fix(site)
    parts = shown_parts(site, name)
    admin = process(site)
    result = await admin.clear_orphaned_tokens("cli:admin")
    [row] = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert row.engine == name and row.by == "cli:admin" and row.outcome.startswith("done"), row
    assert "osprey_engine" not in row.model_dump_json(), "the audit row holds the metadata"
    for reached, text in emitted(site, admin, caplog, result=result).items():
        assert parts_shown(site, name, text) == [], f"a part of a key reached the {reached}"
    assert parts  # the parts the check looks for are not empty
    await finished(admin)


async def test_a_refused_removal_leaves_that_token_says_so_and_clears_the_rest(
    site: Site, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    name = await planted_orphan_before_the_fix(site)
    site.gateway.refuse_key_delete = 500
    admin = process(site)
    result = await admin.clear_orphaned_tokens("cli:test", ["acme"])
    assert token_left(site, name), "the refused delete removed the token"
    assert result.refused == ("acme", name) or result.refused == (name, "acme"), result
    assert result.removed == () and result.words, result
    assert name in result.still_held and not result.verified, result
    rows = [e for e in site.audit.entries if e.action == "engine_token_removed"]
    assert rows and all(r.outcome.startswith("refused") for r in rows), rows
    for reached, text in emitted(site, admin, caplog, result=result).items():
        assert parts_shown(site, name, text) == [], f"a part of a key reached the {reached}"
    assert result.words in repr(result), "the refusal's words are in what the check reads"
    # The gateway answers again: the next run clears it, and the refusals were not remembered.
    site.gateway.refuse_key_delete = None
    after = await process(site).clear_orphaned_tokens("cli:test")
    assert after.removed == (name,) and site.tokens(name) == [] and after.verified
    await finished(admin)


# --- the requests are one fixed read and deletes by derivation -------------------------------------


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


async def test_the_requests_are_one_fixed_read_and_deletes_by_derivation(site: Site) -> None:
    name = await planted_orphan_before_the_fix(site)
    database = reading(site)
    admin = process(site, database)
    seen = Recorder()
    seen.watch(site, admin)
    await admin.clear_orphaned_tokens("cli:test", ["acme"])
    assert seen.requests, "the plant: the command sent requests"
    assert {(m, p) for m, p, _ in seen.requests} == {("POST", "/key/delete")}, seen.requests
    assert all(q == "" for _, _, q in seen.requests), "an address carried a query"
    token = engine_key(site.master, name)
    assert not any(token in f"{m} {p} {q}" for m, p, q in seen.requests), "a key in an address"
    # The database saw the one fixed statement (the scan, and the read that shows none remains),
    # every time, and never a write.
    assert database.statements and set(database.statements) == {ENGINE_TOKENS_SQL}, (
        database.statements
    )
    assert database.refused == []
    await finished(admin)


# --- the fake refuses what the real database refuses ------------------------------------------------


@pytest.mark.parametrize(
    "sql",
    [
        f'SELECT key_name FROM "{TABLE}"',
        f'SELECT token, metadata, key_name FROM "{TABLE}"',
        f'SELECT * FROM "{TABLE}"',
        f'SELECT token FROM "{TABLE}" WHERE key_name IS NOT NULL',
        f'SELECT spend FROM "{TABLE}"',
        'SELECT user_email FROM "LiteLLM_UserTable"',
        f"INSERT INTO \"{TABLE}\" (token) VALUES ('x')",
        f"UPDATE \"{TABLE}\" SET metadata = '{{}}'",
        f'DELETE FROM "{TABLE}"',
    ],
)
async def test_the_fake_database_refuses_what_postgresql_refuses(site: Site, sql: str) -> None:
    database = GatewayDatabase(site.gateway)
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await database.fetch(sql)
    assert database.refused == [sql]


async def test_the_fake_returns_a_column_only_when_asked_for_and_granted(site: Site) -> None:
    """The columns that hold part of a key are in the table and returned only if asked for **and**
    granted: with the grant planted wider, a read of `key_name` answers (so the output checks below
    can be shown red); with the grant as the step makes it, it is refused."""
    await restored(site)
    asked = f'SELECT token, metadata, key_name FROM "{TABLE}"'
    wide = GatewayDatabase(site.gateway, GRANTED | {"key_name"})
    [row] = await wide.fetch(asked)
    assert row["key_name"].startswith("sk-") and "..." in row["key_name"]
    plain = await GatewayDatabase(site.gateway).fetch(ENGINE_TOKENS_SQL)
    assert set(plain[0]) == {"token", "metadata"}


# --- the statement is read ------------------------------------------------------------------------


def named_columns(sql: str) -> set[str]:
    """The identifiers a statement names other than its keywords and its one table, with string
    literals left out: what the statement may read, from its text."""
    text = re.sub(r"'[^']*'", "", sql).replace(f'"{TABLE}"', " ")
    words = re.findall(r"[A-Za-z_*][\w*]*", text)
    return {w for w in words if w.lower() not in _KEYWORDS}


def test_the_statement_names_no_column_but_token_and_metadata() -> None:
    assert named_columns(ENGINE_TOKENS_SQL) == {"token", "metadata"}
    assert "key_name" not in ENGINE_TOKENS_SQL and "*" not in ENGINE_TOKENS_SQL
    assert "$" not in ENGINE_TOKENS_SQL, "a parameter or a spliced value"


@pytest.mark.parametrize(
    "planted",
    [
        f'SELECT * FROM "{TABLE}"',
        f'SELECT token, metadata, key_name FROM "{TABLE}"',
        f'SELECT token, metadata, spend FROM "{TABLE}"',
        f'SELECT token, metadata FROM "{TABLE}" WHERE key_name IS NOT NULL',
        f'SELECT token FROM "{TABLE}"',
    ],
)
def test_a_statement_that_names_another_column_is_red(planted: str) -> None:
    """The planted statements take the shape of the real one (`SELECT … FROM "<table>" …`)."""
    assert named_columns(planted) != {"token", "metadata"}, planted


def test_the_module_runs_only_the_fixed_statement() -> None:
    """Every call that sends SQL in the module passes `ENGINE_TOKENS_SQL` itself, and that is a
    string constant (not an f-string, a `%` or a `.format`)."""
    tree = ast.parse(inspect.getsource(gateway_tokens))
    sent = sent_statements(tree)
    assert sent and set(sent) == {"ENGINE_TOKENS_SQL"}, sent
    constants = [
        n for n in tree.body
        if isinstance(n, ast.Assign) and any(getattr(t, "id", "") == "ENGINE_TOKENS_SQL" for t in n.targets)
    ]  # fmt: skip
    assert len(constants) == 1 and isinstance(constants[0].value, ast.Constant)


def sent_statements(tree: ast.AST) -> list[str]:
    sent = []
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and node.func.attr in ("fetch", "fetchrow", "fetchval", "execute", "executemany")
        ):
            first = node.args[0] if node.args else None
            sent.append(
                first.id if isinstance(first, ast.Name) else ast.dump(first) if first else ""
            )
    return sent


@pytest.mark.parametrize(
    "plant",
    [
        'rows = await conn.fetch(f"SELECT {cols} FROM x")',
        'rows = await conn.fetch("SELECT token, metadata, key_name FROM x")',
        'rows = await conn.fetch(ENGINE_TOKENS_SQL + " ORDER BY key_name")',
        'rows = await conn.execute("DELETE FROM x")',
    ],
)
def test_a_call_that_sends_another_statement_is_red(plant: str) -> None:
    tree = ast.parse("async def f(conn):\n    " + plant)
    assert sent_statements(tree) != ["ENGINE_TOKENS_SQL"], plant


# --- a read that cannot be made is said in words, never with the database's own error --------------


async def test_a_database_that_refuses_the_read_is_said_in_words_and_nothing_is_removed(
    site: Site, caplog: pytest.LogCaptureFixture
) -> None:
    """The grant lands at the first `up` after the gateway made its table: before it, PostgreSQL
    refuses the read. The command says so, removes nothing, and repeats nothing PostgreSQL said."""
    caplog.set_level(logging.DEBUG)
    name = await planted_orphan_before_the_fix(site)
    database = GatewayDatabase(site.gateway, frozenset())  # no grant yet: every read is refused
    database.error_text = "permission denied for table " + engine_key(site.master, name)
    admin = process(site, database)
    result = await admin.clear_orphaned_tokens("cli:test")
    assert result.unread and "read-only" in result.unread, result
    assert result.removed == () and token_left(site, name)
    assert engine_key(site.master, name) not in result.unread + caplog.text
    await finished(admin)


@pytest.mark.parametrize("reason", ["unreachable", "no password", "wrong password"])
async def test_every_way_the_read_fails_is_said_in_fixed_words(site: Site, reason: str) -> None:
    name = await planted_orphan_before_the_fix(site)
    secret = a_key()

    async def connect() -> Any:
        if reason == "unreachable":
            raise OSError(f"connection to {secret} refused")
        if reason == "wrong password":
            raise asyncpg.InvalidPasswordError(f"password authentication failed {secret}")
        raise RuntimeError(secret)

    admin = site.process()
    admin._gateway_tokens = PostgresGatewayTokens(connect) if reason != "no password" else None  # noqa: SLF001
    result = await admin.clear_orphaned_tokens("cli:test")
    assert result.unread and secret not in result.unread, result
    assert token_left(site, name) and result.removed == ()
    await finished(admin)


async def test_the_command_line_name_is_the_fallback_when_the_read_is_not_available(
    site: Site,
) -> None:
    """With no grant yet, a name given on the command line still removes that engine's token, and
    the run still says the scan could not be made."""
    name = await re_rendered(site)
    admin = site.process()
    admin._gateway_tokens = None  # noqa: SLF001 - a deployment from before the role
    result = await admin.clear_orphaned_tokens("cli:test", [name])
    assert result.removed == (name,) and site.tokens(name) == []
    assert result.unread and not result.verified
    await finished(admin)


async def test_a_tag_that_is_no_engines_name_is_counted_and_never_repeated(site: Site) -> None:
    """A token tagged `osprey_engine` with a value that cannot be an engine's name (it looks like a
    key) cannot be derived, so it is **not** cleared: the run says one was left and exits 1, and
    never repeats the value."""
    typed = a_key()
    http = httpx.AsyncClient(
        base_url="http://litellm:4000",
        transport=site.gateway.transport(),
        headers={"Authorization": f"Bearer {site.master}"},
    )
    made = await http.post(
        "/key/generate", json={"key": a_key(), "metadata": {"osprey_engine": typed}}
    )
    await http.aclose()
    assert made.status_code == 200, made.text
    admin, result = await cleared(site)
    assert result.unnameable == 1 and not result.verified, result
    assert typed not in repr(result)
    await finished(admin)


async def test_a_token_tagged_for_an_engine_but_not_the_one_this_master_key_derives_is_left_and_said(
    site: Site,
) -> None:
    """The other master key's token (the open N6 row): tagged for `gemini`, but the delete by
    derivation finds nothing, so the re-read still sees it: it is reported, never called cleared."""
    http = httpx.AsyncClient(
        base_url="http://litellm:4000",
        transport=site.gateway.transport(),
        headers={"Authorization": f"Bearer {site.master}"},
    )
    made = await http.post(
        "/key/generate", json={"key": a_key(), "metadata": {"osprey_engine": NAME}}
    )
    await http.aclose()
    assert made.status_code == 200, made.text
    admin, result = await cleared(site)
    assert result.removed == () and result.still_held == (NAME,) and not result.verified, result
    assert none_remains(site, admin) == [NAME], "the plant: the token is still there"
    await finished(admin)


# --- the command as it is run ---------------------------------------------------------------------


class Closing(InMemoryModelAdminAudit):
    async def close(self) -> None:
        return None


def as_run(
    monkeypatch: pytest.MonkeyPatch, site: Site, database: GatewayDatabase | None = None
) -> ModelAdmin:
    """The command's own `_run`, with `_admin` giving it the site's gateway, the fake database's
    reader and an in-memory audit (a deployment's is Postgres): everything else is the command's."""
    site.audit = Closing(entries=site.audit.entries)  # closable, as Postgres's is
    admin = process(site, database)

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
    assert name in said.out and "removed" in said.out and "none remains" in said.out, said.out
    assert site.tokens(name) == []
    for part in shown_parts(site, name):
        assert part not in said.out + said.err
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
    for part in shown_parts(site, name):
        assert part not in said.out + said.err
    await finished(admin)


async def test_the_command_exits_one_in_words_when_the_database_cannot_be_read(
    site: Site, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    name = await planted_orphan_before_the_fix(site)
    admin = as_run(monkeypatch, site, GatewayDatabase(site.gateway, frozenset()))
    status = await model_keys._run(["clear-orphans"])  # noqa: SLF001
    said = capsys.readouterr()
    assert status == 1 and "could not be read" in said.out + said.err, said
    assert token_left(site, name)
    await finished(admin)


async def test_the_command_says_what_it_removed_when_the_check_after_it_cannot_be_read(
    site: Site, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The first read finds the orphan and the removal lands; the second read (the one that shows
    none remain) opens a new connection and fails. The command names what it removed (as the audit
    does) and says it could not confirm none remain, in fixed words that repeat nothing the database
    said and name no token; it never says nothing was removed."""
    name = await planted_orphan_before_the_fix(site)
    admin = as_run(monkeypatch, site)
    secret = a_key()
    database = reading(site)
    opened: list[int] = []

    async def connect() -> Any:
        opened.append(1)
        if len(opened) > 1:
            raise OSError(f"connection to {secret} lost")
        return await database.connect()

    admin._gateway_tokens = PostgresGatewayTokens(connect)  # noqa: SLF001
    status = await model_keys._run(["clear-orphans", "--by", "ops"])  # noqa: SLF001
    said = capsys.readouterr()
    text = said.out + said.err
    assert len(opened) == 2, "the plant: the second read was the one that failed"
    assert site.tokens(name) == [], "the plant: the removal landed"
    assert status == 1, said
    assert f"orphaned access tokens removed: {name}" in said.out, said.out
    assert "Nothing was removed" not in text and "nothing was removed" not in text.lower(), text
    assert "could not confirm" in text and "none remains" in text, text
    assert "none remains: the gateway" not in text, "never claimed as confirmed"
    for part in [*shown_parts(site, name), secret]:
        assert part not in text
    assert [e.action for e in site.audit.entries if e.engine == name].count(
        "engine_token_removed"
    ) == 1
    result = await admin.clear_orphaned_tokens("cli:test")
    assert result.unread and "Nothing was removed" in result.unread and result.unconfirmed is None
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


# --- rule 15: the helper every case reads sees each fault, at the real call site --------------------


async def test_a_clearing_with_no_record_guard_would_turn_the_held_engine_case_red(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Plant 1: the candidates are every tagged engine, the record's engines too."""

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
    admin, result = await cleared(site)
    assert none_remains(site, admin) == [name], "the helper cannot see a token that is left"
    assert result.still_held == (name,), "the re-read cannot see a token that is left"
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
    admin = process(site)
    seen = Recorder()
    seen.watch(site, admin)
    await admin.clear_orphaned_tokens("cli:test")
    assert {(m, p) for m, p, _ in seen.requests} != {("POST", "/key/delete")}, seen.requests
    await finished(admin)


@pytest.mark.parametrize(
    "planted",
    [
        "SELECT token, metadata, key_name FROM \"LiteLLM_VerificationToken\" WHERE metadata ? 'osprey_engine'",
        'SELECT * FROM "LiteLLM_VerificationToken"',
    ],
)
async def test_a_statement_that_reads_a_key_column_is_refused_by_the_database_and_said(
    site: Site, monkeypatch: pytest.MonkeyPatch, planted: str
) -> None:
    """Plant 4, at the module's own name for the statement: the code asks for `key_name` (or `*`).
    The database refuses, as PostgreSQL does, and the run says it could not read; it does not go on
    as though it had read nothing."""
    monkeypatch.setattr(gateway_tokens, "ENGINE_TOKENS_SQL", planted)
    name = await planted_orphan_before_the_fix(site)
    database = reading(site)
    admin, result = await cleared(site, database=database)
    assert result.unread and not result.verified, result
    assert database.refused == [planted]
    assert token_left(site, name)
    await finished(admin)


async def refusal_echoing_the_gateway(
    site: Site, admin: ModelAdmin, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The code puts the gateway's own refusal text in its words (`GatewayAdmin._refused` quotes the
    response body), which the audit row (`refused: <words>`) and the command print, and the code's
    own logger records each audit outcome, as the Add's undo logs its refusals (`log.error(...,
    _said(failed))`)."""

    def quoting(self: GatewayAdmin, resp: httpx.Response, what: str) -> ModelAdminRefused:  # noqa: ARG001
        return ModelAdminRefused(
            f"The model gateway refused {what} (HTTP {resp.status_code}): {resp.text}", status=502
        )

    monkeypatch.setattr(GatewayAdmin, "_refused", quoting)
    real = ModelAdmin._audited  # noqa: SLF001

    async def logging_each_outcome(self: ModelAdmin, *args: Any, **kwargs: Any) -> None:
        logging.getLogger("services.api.model_admin").warning(
            "model admin audit: %s", kwargs.get("outcome", "")
        )
        await real(self, *args, **kwargs)

    monkeypatch.setattr(ModelAdmin, "_audited", logging_each_outcome)


async def database_words_repeated(
    site: Site, admin: ModelAdmin, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The code repeats the database's own error in the words it gives (`gateway_tokens._words`
    chooses fixed words by the error's kind alone); the command prints `unread`."""
    monkeypatch.setattr(gateway_tokens, "_words", lambda failed: str(failed))


def gateway_that_refuses_with_a_key_part(site: Site, admin: ModelAdmin, name: str) -> None:
    """A gateway whose refusal of a delete carries part of the key in its body (as a gateway's own
    error text might): the shape the real call site meets, whether or not the code repeats it."""
    inner = site.gateway.transport()
    part = abbreviated(engine_key(site.master, name))

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/key/delete":
            return httpx.Response(500, text=f"could not delete {part}")
        return await inner.handle_async_request(request)  # type: ignore[return-value]

    admin._gateway._http = httpx.AsyncClient(  # noqa: SLF001 - the real call site's client
        base_url="http://litellm:4000",
        transport=httpx.MockTransport(handler),
        headers={"Authorization": f"Bearer {site.master}"},
    )


#: Each way a part of a key can reach what the check reads, with the channels it must show in. The
#: clearing itself logs nothing (its audit and its words are fixed), so the log channel is reached
#: through the code's own logger. Not through the HTTP client's record of an address: once
#: `tile_proxy` is imported (it always is in the Conduit) that record carries nothing past the host,
#: so a token in an address would be red or not by the order the tests ran in.
LEAKS: dict[str, tuple[Any, bool, bool, tuple[str, ...]]] = {
    "the gateway's own refusal text": (
        refusal_echoing_the_gateway,
        True,
        False,
        ("log", "audit", "output"),
    ),
    "the database's own error text": (database_words_repeated, False, True, ("output",)),
}


async def run_the_command(
    site: Site,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
    channel: str,
    planted: bool,
) -> tuple[str, dict[str, str]]:
    """One real run of `clear-orphans` over a token the record lacks, against the gateway or database
    a leak needs, and what the check reads afterwards: the log record, the audit rows, the view and
    what the command printed. The product as it is, or with the one plant."""
    plant, hostile_gateway, unreadable, _ = LEAKS[channel]
    caplog.set_level(logging.DEBUG)
    name = await planted_orphan_before_the_fix(site)
    database = GatewayDatabase(site.gateway, frozenset()) if unreadable else None
    if database is not None:
        database.error_text = abbreviated(engine_key(site.master, name))
    admin = as_run(monkeypatch, site, database)
    if hostile_gateway:
        gateway_that_refuses_with_a_key_part(site, admin, name)
    if planted:
        await plant(site, admin, monkeypatch)
    await model_keys._run(["clear-orphans"])  # noqa: SLF001
    said = capsys.readouterr()
    shown = emitted(site, admin, caplog, said=said.out + said.err)
    await finished(admin)
    return name, shown


@pytest.mark.parametrize("channel", list(LEAKS))
async def test_a_key_part_in_what_the_code_shows_is_seen_by_the_output_check(
    site: Site,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
    channel: str,
) -> None:
    """Plant 5, rule 15: the code under test **really** puts a part of the key where the check
    reads (the log record, the audit row, the command's output), and the check is red for it. Each
    plant is one change to the product's own code at the site that emits (the gateway's refusal text
    quoted and logged, the database's error text repeated); the input is the
    same in `test_the_same_run_without_the_plant_shows_no_part_of_a_key`, which is green."""
    name, shown = await run_the_command(site, monkeypatch, capsys, caplog, channel, planted=True)
    for reached in LEAKS[channel][3]:
        assert parts_shown(site, name, shown[reached]), (
            f"the plant did not put a part of a key in the {reached}: the check cannot be red"
        )


@pytest.mark.parametrize("channel", list(LEAKS))
async def test_the_same_run_without_the_plant_shows_no_part_of_a_key(
    site: Site,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
    channel: str,
) -> None:
    """The plant's twin: the same hostile gateway or database, the product as it is. The command said
    something (so an empty output is not a pass), and no channel holds a part of a key."""
    name, shown = await run_the_command(site, monkeypatch, capsys, caplog, channel, planted=False)
    assert shown["output"].strip(), "the command printed nothing: the check read an empty input"
    for reached, text in shown.items():
        assert parts_shown(site, name, text) == [], f"a part of a key reached the {reached}"


async def test_candidates_taken_only_from_the_audit_would_leave_an_orphan_the_helper_sees(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Plant 6, the earlier partial way: the candidates are the engines the audit names. An orphan
    no audit row names (a re-rendered engine) is then left, and `none_remains`, which reads every
    tagged token the gateway holds, sees it. This is the gap the round-3 verifier found."""

    async def audit_only(self: PostgresGatewayTokens) -> list[Any]:  # noqa: ARG001
        return []

    monkeypatch.setattr(PostgresGatewayTokens, "engine_tokens", audit_only)
    name = await re_rendered(site)
    assert name not in {e.engine for e in site.audit.entries if e.engine}
    admin, result = await cleared(site)
    assert none_remains(site, admin) == [name], (
        "the helper cannot see an orphan the code never read"
    )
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
    admin = process(site)
    admin._gateway._master = ""  # noqa: SLF001 - what a Conduit given no master key holds
    result = await admin.clear_orphaned_tokens("cli:test")
    assert result.removed == () and result.words and "master key" in result.words, result
    assert token_left(site, name)
    await finished(admin)


# --- the product's own reader, against the real driver and a real database (round 5) ----------------
#
# The fake database above answers in the shape the real one has (`metadata` as JSON text, as asyncpg
# returns a `jsonb` column). These cases run the reader the Conduit builds (`PostgresGatewayTokens.
# from_env`, then `engine_tokens`) against a private PostgreSQL (`tests/private_postgres.py`) holding
# the role the `litellm-db` step really makes, with the variable and the names the render really
# writes, so that nothing the fake accepts and the real driver or role refuses can hide (rule 15's
# second example), and a name that drifts from the render's is seen.

#: What the real driver returns for the `metadata` (`jsonb`) column. Held here, by the case that
#: reads a real database, and checked against the fake's own rows below.
REAL_METADATA_TYPE = str


class RealDatabase:
    """A private PostgreSQL set up by the step as one login, holding two tagged tokens and one not
    tagged; `keys` is each engine's key (made at run time), whose SHA-256 is its stored `token`."""

    def __init__(self, cluster: Cluster, step: Step, keys: dict[str, str]) -> None:
        self.cluster = cluster
        self.step = step
        self.keys = keys

    def hashes(self) -> set[str]:
        return {hashlib.sha256(key.encode()).hexdigest() for key in self.keys.values()}


@pytest.fixture(scope="module", params=LOGINS)
def real_database(
    request: pytest.FixtureRequest, tmp_path_factory: pytest.TempPathFactory
) -> Iterator[RealDatabase]:
    with running_postgres(tmp_path_factory.mktemp("ad1c-reader")) as running:
        cluster = Cluster(running, request.param)
        cluster.start()
        step = Step(cluster)
        keys = {"gemini": "sk-" + secrets.token_hex(16), "openai": "sk-" + secrets.token_hex(16)}
        gateway_database(cluster, step, keys)
        yield RealDatabase(cluster, step, keys)


def conduit_environment(real: RealDatabase) -> dict[str, str]:
    """The Conduit's environment as the render writes it (`deployment.env`, its variable names), the
    reader's password the one the step set on the private server."""
    files = ref.render_shape("small", "ospreyflow")
    env = _env_pairs(files["deployment.env"].decode())
    assert harness_render.GATEWAY_TOKENS_READ_PASSWORD in env, "the render writes no such variable"
    env[harness_render.GATEWAY_TOKENS_READ_PASSWORD] = real.step.reader_password
    return env


def read_through_the_product(
    real: RealDatabase, monkeypatch: pytest.MonkeyPatch
) -> list[tuple[str, str | None]] | str | None:
    """What the product's reader makes of the private database, built the way `from_env` builds it:
    the engines (and hashes) it found, its fixed words when it could not read, or `None` when it
    holds no password at all (the variable it reads is not the one the render writes)."""
    monkeypatch.setenv("POSTGRES_HOST", real.cluster.host)
    monkeypatch.setenv("POSTGRES_PORT", str(real.cluster.port))
    monkeypatch.delenv("POSTGRES_SSLMODE", raising=False)
    reader = PostgresGatewayTokens.from_env(conduit_environment(real))
    if reader is None:
        return None
    try:
        found = asyncio.run(reader.engine_tokens())
    except gateway_tokens.TokensUnreadable as unread:
        return unread.words
    return sorted((t.engine or "", t.token_hash) for t in found)


def test_the_products_reader_names_each_tagged_token_through_the_real_driver_and_role(
    real_database: RealDatabase, monkeypatch: pytest.MonkeyPatch
) -> None:
    """`from_env` and `engine_tokens`, as the Conduit builds and calls them, against a real
    PostgreSQL, as the role the step really makes: both tagged tokens are found, each with its engine
    named (the tag arrives as JSON text, which `_engine` decodes), and the untagged one is not."""
    found = read_through_the_product(real_database, monkeypatch)
    assert isinstance(found, list), found
    assert sorted(engine for engine, _ in found) == ["gemini", "openai"]
    assert {token_hash for _, token_hash in found} == real_database.hashes()


def test_the_real_driver_returns_the_tag_as_text(real_database: RealDatabase) -> None:
    """The premise of the fake's shape, shown on the real driver (not assumed): the `metadata` of the
    reader's statement comes back as the JSON text."""

    async def fetch() -> Any:
        conn = await real_database.cluster.connect(
            gateway_tokens.ROLE, real_database.step.reader_password, gateway_tokens.DATABASE
        )
        try:
            return (await conn.fetch(ENGINE_TOKENS_SQL))[0]["metadata"]
        finally:
            await conn.close()

    assert type(asyncio.run(fetch())) is REAL_METADATA_TYPE


async def test_the_fake_database_answers_the_tag_as_text_as_the_real_driver_does(
    site: Site,
) -> None:
    await restored(site)
    rows = GatewayDatabase(site.gateway).rows()
    assert rows and all(type(r["metadata"]) is REAL_METADATA_TYPE for r in rows)


async def test_a_reader_that_does_not_decode_the_text_is_seen(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15: `_engine` without its string branch (what a fake answering a dict would never
    catch) names no engine, so the scan finds nothing to remove: the orphan test above is red."""

    def dict_only(metadata: object) -> str | None:
        tag = metadata.get("osprey_engine") if isinstance(metadata, dict) else None
        return tag if isinstance(tag, str) else None

    name = await restored(site)
    monkeypatch.setattr(gateway_tokens, "_engine", dict_only)
    admin, result = await cleared(site)
    assert site.tokens(name) != [], "the plant did not stop the removal"
    assert result.removed == ()
    await finished(admin)


# --- the reader's three names are the render's -----------------------------------------------------


def test_the_readers_names_are_the_renders() -> None:
    """The variable the Conduit reads, the role it connects as and the database it connects to are
    the ones the render writes and the step makes: the reader's own constants against the render's."""
    assert gateway_tokens.PASSWORD_VARIABLE == harness_render.GATEWAY_TOKENS_READ_PASSWORD
    assert gateway_tokens.ROLE == harness_render.GATEWAY_TOKENS_ROLE
    sql = harness_render._GATEWAY_DATABASE_SQL  # noqa: SLF001
    made = set(re.findall(r"CREATE DATABASE (\w+) OWNER", sql))
    connected = set(re.findall(r"^\\connect (\w+)$", sql, re.MULTILINE))
    assert made == connected == {gateway_tokens.DATABASE}, (made, connected)
    assert re.search(rf"CREATE ROLE {gateway_tokens.ROLE} LOGIN", sql)
    files = ref.render_shape("small", "ospreyflow")
    assert gateway_tokens.PASSWORD_VARIABLE in _env_pairs(files["deployment.env"].decode())
    assert f"/{gateway_tokens.DATABASE}" in files["compose.yaml"].decode(), "the gateway's address"


@pytest.mark.parametrize(
    "drift",
    ["PASSWORD_VARIABLE", "ROLE", "DATABASE"],
)
def test_a_name_that_drifts_from_the_renders_is_seen(
    real_database: RealDatabase, monkeypatch: pytest.MonkeyPatch, drift: str
) -> None:
    """Rule 15, each name planted at the constant the reader really reads: the real-driver case above
    is red for it (nothing is found; the reader says in fixed words why, or holds no password)."""
    monkeypatch.setattr(gateway_tokens, drift, getattr(gateway_tokens, drift) + "_drifted")
    found = read_through_the_product(real_database, monkeypatch)
    assert not isinstance(found, list), f"{drift} drifted and the reader still read the tokens"
    if drift == "PASSWORD_VARIABLE":
        assert found is None
    else:
        assert found in (gateway_tokens.PASSWORD_WORDS, gateway_tokens.NO_ACCESS_WORDS), found
