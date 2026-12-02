"""The Conduit's read of the gateway's engine tokens (`06_DECISIONS.md` ADR-135 Amendment 15).

A killed **Add** can leave an access token on the gateway for an engine the Conduit never recorded
(Amendment 14). The gateway's own listing cannot find it (every measured form returns part of a
key), so the Conduit reads the gateway's own database, **through a PostgreSQL role that can read
nothing but two columns**: `litellm_token_reader`, made by the `litellm-db` step
(`harness/render.py`), holds `SELECT` on `token` and `metadata` of `"LiteLLM_VerificationToken"`
and nothing else, so the database itself refuses `key_name` (which holds part of a key), every
other column, every other table and any write.

**What is read.** One fixed statement, `ENGINE_TOKENS_SQL`, no parameter and nothing spliced into
it, naming the two columns:

- `token`, the hash the gateway stores. At the pinned version (LiteLLM 1.101.3) it is the SHA-256 of
  the key, hashed before it is stored (`litellm/proxy/utils.py`, `PrismaClient.insert_data`), and
  the proxy refuses any bearer that does not start `sk-` (`litellm/proxy/auth/user_api_key_auth.py`,
  "prevent token hashes from being used"), so nothing read here can call the gateway;
- `metadata`, the tag `{"osprey_engine": <engine>}` the Conduit put on the key it made.

Neither is ever logged, returned, shown or audited: the hash stays in this process, and the audit
names the engine and that a token was removed. A refusal, a wrong password, an unset password and an
unreachable database are each said in fixed words and **never with the database's own error**, which
could name more than the Conduit should repeat.

**The password** is the Conduit's alone (`OSPREY_LITELLM_TOKENS_READ_PASSWORD`, blanked for every
other service in every render) and is never printed, logged or put in an error: it is used once, to
open one short connection, and dropped. The tests that hold this are
`tests/services/api/test_orphaned_engine_tokens_are_cleared.py` and
`tests/harness/test_gateway_token_reader_role.py`.
"""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from typing import Any

import asyncpg

from .config import PostgresConfig

#: The variable the Conduit's password for the read-only role is given in, and the role's and the
#: database's names (`harness.render.GATEWAY_TOKENS_READ_PASSWORD`, `GATEWAY_TOKENS_ROLE`).
PASSWORD_VARIABLE = "OSPREY_LITELLM_TOKENS_READ_PASSWORD"
ROLE = "litellm_token_reader"
DATABASE = "litellm"

#: The one statement this module sends: fixed, no parameter, the two columns the role may read and
#: no other, and only the tokens the Conduit tagged.
#: `tests/services/api/test_orphaned_engine_tokens_
#: are_cleared.py` reads this text and fails if it names `key_name` or any column but `token` and
#: `metadata`, and reads this file and fails if anything else is sent.
ENGINE_TOKENS_SQL = (
    "SELECT token, metadata FROM \"LiteLLM_VerificationToken\" WHERE metadata ? 'osprey_engine'"
)

_TAG = "osprey_engine"

_PREFIX = "The gateway's tokens could not be read: "
NOT_SET_UP_WORDS = (
    _PREFIX + "this Conduit holds no password for the read-only login the database set-up makes "
    "for the purpose. Run ospreyflow apply, which makes one, and try again. Nothing was removed by "
    "the scan."
)
NO_ACCESS_WORDS = (
    _PREFIX + "the read-only login has no access to the gateway's token table yet. The database "
    "set-up grants it when it next runs, which is at the next start once the gateway has made "
    "its table (ospreyflow apply, or a restart). Nothing was removed by the scan."
)
PASSWORD_WORDS = (
    _PREFIX + "the database refused the read-only login's password. Run ospreyflow apply, which "
    "sets it again, and try again. Nothing was removed by the scan."
)
UNREACHABLE_WORDS = (
    _PREFIX + "the gateway's database did not answer the read-only login. Check that it is running "
    "(ospreyflow doctor) and try again. Nothing was removed by the scan."
)
#: Said when the scan's removals landed and the read after them (the one that shows none remain)
#: could not be made. Fixed: it repeats no error of the database or the gateway and names no token
#: (the command names the engines it removed, as the audit does). It never says nothing was removed.
UNCONFIRMED_WORDS = (
    "The access tokens named above were removed (each is audited), but the gateway's database "
    "could not be read again afterwards, so it could not confirm none remains. Check that it is "
    "running (ospreyflow doctor) and run clear-orphans again: a second run is safe."
)


class TokensUnreadable(Exception):
    """The read could not be made. `words` is fixed and holds nothing the database said."""

    def __init__(self, words: str) -> None:
        super().__init__(words)
        self.words = words


@dataclass(frozen=True)
class EngineToken:
    """One token the gateway holds that carries the Conduit's tag: its stored hash (kept in this
    process and never shown: `repr` leaves it out) and the engine its tag names, or `None` when the
    tag is not a string."""

    token_hash: str = field(repr=False)
    engine: str | None


class PostgresGatewayTokens:
    """The reader: one short connection per read, as the read-only role."""

    def __init__(self, connect: Callable[[], Awaitable[Any]]) -> None:
        self._connect = connect

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> PostgresGatewayTokens | None:
        """The reader the Conduit's own settings describe, or `None` when it holds no password for
        the role (a deployment from before it: its next `apply` mints one). The host, port and TLS
        requirement are the Conduit's own database's: the gateway's database is on the same
        server."""
        env = os.environ if environ is None else environ
        password = env.get(PASSWORD_VARIABLE, "")
        if not password:
            return None
        where = PostgresConfig.from_env()

        async def connect() -> Any:
            return await asyncpg.connect(
                host=where.host,
                port=where.port,
                user=ROLE,
                password=password,
                database=DATABASE,
                ssl=where.sslmode,
                timeout=10,
                command_timeout=10,
            )

        return cls(connect)

    async def engine_tokens(self) -> list[EngineToken]:
        """Every token the gateway holds that is tagged for an engine, by the stored hash and the
        tag. Raises `TokensUnreadable`, in fixed words, when the database does not answer."""
        try:
            connection = await self._connect()
        except asyncio.CancelledError:
            raise
        except Exception as failed:
            raise TokensUnreadable(_words(failed)) from None
        try:
            rows = await connection.fetch(ENGINE_TOKENS_SQL)
        except asyncio.CancelledError:
            raise
        except Exception as failed:
            raise TokensUnreadable(_words(failed)) from None
        finally:
            await _close(connection)
        found: list[EngineToken] = []
        for row in rows:
            found.append(EngineToken(str(row["token"]), _engine(row["metadata"])))
        return found


async def _close(connection: Any) -> None:
    try:
        await connection.close()
    except Exception:  # noqa: BLE001 - a connection that will not close tells us nothing more
        return


def _engine(metadata: object) -> str | None:
    """The engine the tag names, or `None` when `metadata` is not a document with a string tag."""
    if isinstance(metadata, str):
        try:
            metadata = json.loads(metadata)
        except ValueError:
            return None
    if not isinstance(metadata, dict):
        return None
    tag = metadata.get(_TAG)
    return tag if isinstance(tag, str) else None


def _words(failed: BaseException) -> str:
    """Fixed words for a failure, chosen by its kind alone: nothing the database said is shown."""
    if isinstance(
        failed,
        (
            asyncpg.InsufficientPrivilegeError,
            asyncpg.UndefinedTableError,
            asyncpg.InvalidCatalogNameError,
        ),
    ):
        return NO_ACCESS_WORDS
    if isinstance(
        failed, (asyncpg.InvalidPasswordError, asyncpg.InvalidAuthorizationSpecificationError)
    ):
        return PASSWORD_WORDS
    return UNREACHABLE_WORDS
