"""The search index rebuild waits for the graph store after a restart, for a bounded time.

The owner's report, 9 December 2026: on `ospreyflow start --name sweep --build` the rebuild
(`scripts/rebuild_search_index.py`, which `start --build`, install, update and restore all run in
the Conduit's container once the stack is up) failed on an ArcadeDB read timeout just after the
restart, and search stayed on the exact-identifier fallback.

**The real path.** `scripts.rebuild_search_index` opens the real `feed_resources`
(`services/search_index/resources.py`), whose first call to the store is the real
`apply_schema` (`adapters/graph_arcadedb/schema.py`), then the real graph adapter's reads. Only
what is outside the process is stood in: ArcadeDB, behind an `httpx.MockTransport` on the real
`ArcadeDBClient`; PostgreSQL's texts store; OpenSearch (`FakeOpenSearch`). The clock is the
test's, and so is every pause the rebuild and `apply_schema`'s own retry take.

**The store models its refusals, not only its answers (rule 15).** A store still starting either
refuses the connection (`httpx.ConnectError`, at once), which `apply_schema` re-sends for 15.5
seconds (pauses of 0.5, 1, 2, 4 and 8 s) and then raises as `SchemaApplyError` (its `__cause__`
the `ConnectError`); or takes a connection and does not answer a read within the client's 30
seconds (`httpx.ReadTimeout`, those 30 seconds on the clock). The rebuild must wait and try again,
closing the ArcadeDB connection each failed try opened, and rebuild once the store answers; a store
that never answers must end the run within a bound, in words, never a traceback.

A read timeout on the schema's own script is not tried again (`apply_schema`'s docstring: the
script may still be running there), nor is a refusal ArcadeDB answered with (a 400 to the script);
only a refused connection there is. Both end the run at once, the script sent once and no pause
taken (`test_a_schema_script_that_is_not_refused_for_want_of_a_connection_ends_the_run_at_once`).
"""

from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from scripts import rebuild_search_index as script
from services.search_index import resources

from adapters.graph_arcadedb import schema as schema_module
from adapters.graph_arcadedb.client import ArcadeDBClient, ArcadeDBConfig
from adapters.graph_arcadedb.schema import SchemaApplyError
from tests.services.search_index.fake_opensearch import FakeOpenSearch
from tests.services.search_index.test_refused import _Texts

#: How long a read waits before httpx gives up (`ArcadeDBClient._client_for`'s timeout).
READ_TIMEOUT_SECONDS = 30.0
#: The bound the guide states: the rebuild waits up to five minutes, plus the one try already
#: under way when they end (a read's 30 s, or `apply_schema`'s own 15.5 s of re-sending).
BOUND_SECONDS = 300.0 + READ_TIMEOUT_SECONDS


class Clock:
    def __init__(self) -> None:
        self.now = 0.0
        self.slept: list[float] = []

    def __call__(self) -> float:
        return self.now

    async def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)
        self.now += seconds


class StartingArcadeDB:
    """ArcadeDB just after a restart. It refuses connections until `refuses_until` on the clock
    (for ever when `None`); then the schema's script is answered (or, as `script` says, its read
    times out, or it is refused with a 400), and the first `unread` reads after it time out; then
    it answers — one vertex type with its unique `id` index, no live node. `scripts` counts the
    scripts sent; `opened` and `closed` the clients the rebuild made over it."""

    def __init__(
        self,
        clock: Clock,
        *,
        refuses_until: float | None = 0.0,
        unread: int = 0,
        script: str = "answered",
    ) -> None:
        self.clock = clock
        self.script = script
        self.refuses_until = refuses_until
        self.unread = unread
        self.refused = 0
        self.timed_out = 0
        self.scripts = 0
        self.answered_reads = 0
        self.opened = 0
        self.closed = 0

    def handle(self, request: httpx.Request) -> httpx.Response:
        if self.refuses_until is None or self.clock.now < self.refuses_until:
            self.refused += 1
            raise httpx.ConnectError("[Errno 111] Connection refused", request=request)
        body = json.loads(request.content)
        if body.get("language") == "sqlscript":
            self.scripts += 1
            if self.script == "read times out":
                self.clock.now += READ_TIMEOUT_SECONDS
                raise httpx.ReadTimeout("timed out", request=request)
            if self.script == "refused":
                # ArcadeDB's own refusal shape: the status, its words and its exception's class.
                return httpx.Response(400, json={
                    "error": "Error on parsing command",
                    "detail": "Encountered \"<EOF>\"",
                    "exception": "com.arcadedb.query.sql.parser.ParseException",
                })  # fmt: skip
            return httpx.Response(200, json={"result": []})
        if self.timed_out < self.unread:
            self.timed_out += 1
            self.clock.now += READ_TIMEOUT_SECONDS
            raise httpx.ReadTimeout("timed out", request=request)
        self.answered_reads += 1
        if "schema:types" in body["command"]:
            types = [{"name": "Person", "type": "vertex",
                      "indexes": [{"unique": True, "properties": ["id"]}]}]  # fmt: skip
            return httpx.Response(200, json={"result": types})
        return httpx.Response(200, json={"result": []})

    def client(self, config: ArcadeDBConfig) -> ArcadeDBClient:
        """`feed_resources`' own `ArcadeDBClient(config)`, over this store."""
        made = ArcadeDBClient(
            config, transport=httpx.MockTransport(self.handle), keepalive_seconds=None
        )
        self.opened += 1
        real_close = made.aclose

        async def aclose() -> None:
            self.closed += 1
            await real_close()

        made.aclose = aclose  # type: ignore[method-assign]
        return made


class _ClosingTexts(_Texts):
    async def close(self) -> None:
        return None


class _ClosingOpenSearch(FakeOpenSearch):
    async def close(self) -> None:
        return None


def _outside(monkeypatch: pytest.MonkeyPatch, store: StartingArcadeDB, clock: Clock) -> Any:
    """What is outside the Conduit's process stood in; everything inside it real."""
    opensearch = _ClosingOpenSearch()

    async def texts(_dsn: str) -> _ClosingTexts:
        return _ClosingTexts()

    monkeypatch.setattr(resources, "ArcadeDBClient", store.client)
    monkeypatch.setattr(resources.ExtractionCandidateStore, "connect", texts)
    monkeypatch.setattr(resources, "search_client", lambda _config: opensearch)
    # `apply_schema`'s own re-sending pauses on the test's clock too.
    monkeypatch.setattr(schema_module, "asyncio", SimpleNamespace(sleep=clock.sleep))
    # The script's own clock and pause.
    monkeypatch.setattr(script, "_clock", clock, raising=False)
    monkeypatch.setattr(script, "_sleep", clock.sleep, raising=False)
    return opensearch


def test_reads_that_time_out_just_after_a_restart_are_waited_for_and_the_index_rebuilt(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The owner's case: the store takes connections, but its first reads do not answer."""
    clock = Clock()
    store = StartingArcadeDB(clock, unread=3)
    opensearch = _outside(monkeypatch, store, clock)

    assert script.main([]) == 0

    out, err = capsys.readouterr()
    assert "search index rebuilt: 0 documents from 0 nodes" in out, out + err
    assert store.timed_out == 3 and store.answered_reads
    assert clock.slept and clock.now <= BOUND_SECONDS
    assert "ArcadeDB" in err and "trying again" in err.lower(), "the wait is said, not silent"
    assert len(opensearch.resolve(opensearch_alias())) == 1, "one index; no try left one behind"
    assert store.closed == store.opened, "every try's connection closed"


def test_a_store_refusing_connections_for_a_minute_and_a_half_is_waited_for(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Refused connections outlast `apply_schema`'s own 15.5 s of re-sending, which then raises
    `SchemaApplyError`: the rebuild waits on, and rebuilds once the store answers."""
    clock = Clock()
    store = StartingArcadeDB(clock, refuses_until=90.0)
    _outside(monkeypatch, store, clock)

    assert script.main([]) == 0

    out, err = capsys.readouterr()
    assert "search index rebuilt" in out, out + err
    assert store.refused > 6, "more refusals than apply_schema's own six tries"
    assert 90.0 <= clock.now <= BOUND_SECONDS
    assert "Traceback" not in err
    assert store.closed == store.opened, "every try's connection closed"


def test_a_store_that_never_answers_ends_the_run_in_words_within_five_minutes(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    clock = Clock()
    store = StartingArcadeDB(clock, refuses_until=None)
    _outside(monkeypatch, store, clock)

    assert script.main([]) == 1

    err = capsys.readouterr().err
    assert 300.0 - 30.0 <= clock.now <= BOUND_SECONDS, f"it waited {clock.now} s"
    said = err.strip().splitlines()[-1]
    assert "ArcadeDB" in said and "did not answer" in said, said
    assert "5 minutes" in said, "says how long it waited"
    assert "Traceback" not in err
    assert store.closed == store.opened, "every try's connection closed"


@pytest.mark.parametrize("answer", ["read times out", "refused"])
def test_a_schema_script_that_is_not_refused_for_want_of_a_connection_ends_the_run_at_once(
    monkeypatch: pytest.MonkeyPatch, answer: str
) -> None:
    """The raise-at-once branch: a script whose read timed out may still be running on the server
    (sending it again would run it beside itself), and a refusal ArcadeDB answered with is not
    mended by waiting. Either is raised at once: the script sent once, no pause taken."""
    clock = Clock()
    store = StartingArcadeDB(clock, script=answer)
    _outside(monkeypatch, store, clock)

    with pytest.raises(SchemaApplyError):
        script.main([])

    assert store.scripts == 1, "sent once, never again beside itself"
    assert clock.slept == [], "no pause: waiting mends neither"
    assert store.closed == store.opened


async def test_feed_resources_closes_the_store_s_connection_when_the_schema_is_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """`feed_resources` opens the ArcadeDB client before `apply_schema`; a refused schema must
    not leave it open (each try of the rebuild opens one)."""
    clock = Clock()
    store = StartingArcadeDB(clock, refuses_until=None)
    _outside(monkeypatch, store, clock)

    with pytest.raises(SchemaApplyError):
        async with resources.feed_resources():
            raise AssertionError("never reached: the schema was refused")

    assert store.opened == 1 and store.closed == 1


def opensearch_alias() -> str:
    return resources.SearchIndexConfig.from_env().alias
