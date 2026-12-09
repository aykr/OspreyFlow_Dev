"""The search index rebuild waits for the graph store after a restart, for a bounded time.

The owner's report, 9 December 2026: on `ospreyflow start --name sweep --build` the rebuild
(`scripts/rebuild_search_index.py`, which `start --build`, install, update and restore all run in
the Conduit's container once the stack is up) failed on an ArcadeDB read timeout just after the
restart. `up --wait` had passed ArcadeDB's health check, but the store did not yet answer a read
within the client's 30 seconds, and the rebuild's first read raised `httpx.ReadTimeout` out of the
script: the run failed, and search stayed on the exact-identifier fallback.

The stand-in is the real ArcadeDB client and graph adapter over an `httpx.MockTransport` that does
what a store still starting does (rule 15: it models the refusal, not only the answer): each read it
cannot yet serve raises `httpx.ReadTimeout`, as httpx does when the 30 seconds pass, and costs those
30 seconds on the test's clock. The rebuild must wait and try again, and once the store answers,
rebuild; a store that never answers must end the run within a bound, in words that say what did
not answer and what to do — never a traceback.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
import pytest
from scripts import rebuild_search_index as script
from services.search_index.resources import FeedResources

from adapters.graph_arcadedb.adapter import GraphArcadeDBAdapter
from adapters.graph_arcadedb.client import ArcadeDBClient, ArcadeDBConfig
from ontology.handling import load_uk_le_scheme
from tests.services.search_index.fake_opensearch import FakeOpenSearch
from tests.services.search_index.test_refused import ALIAS, SCHEMA, _Texts

#: How long a read waits before httpx gives up (`ArcadeDBClient._client_for`'s timeout).
READ_TIMEOUT_SECONDS = 30.0
#: The bound the owner asked for: the rebuild waits, but not for ever. Five minutes of waiting,
#: plus the one read already under way when the five minutes end.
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
    """ArcadeDB just after a restart: its first `unanswered` requests time out (all of them when
    `None`), then it answers — one vertex type with its unique `id` index, holding no live node."""

    def __init__(self, clock: Clock, unanswered: int | None) -> None:
        self.clock = clock
        self.unanswered = unanswered
        self.requests = 0
        self.answered = 0

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.requests += 1
        if self.unanswered is None or self.requests <= self.unanswered:
            self.clock.now += READ_TIMEOUT_SECONDS
            raise httpx.ReadTimeout("timed out", request=request)
        self.answered += 1
        command = json.loads(request.content)["command"]
        if "schema:types" in command:
            types = [{"name": "Person", "type": "vertex",
                      "indexes": [{"unique": True, "properties": ["id"]}]}]  # fmt: skip
            return httpx.Response(200, json={"result": types})
        return httpx.Response(200, json={"result": []})


def _with(monkeypatch: pytest.MonkeyPatch, store: StartingArcadeDB, clock: Clock) -> FakeOpenSearch:
    opensearch = FakeOpenSearch()

    @asynccontextmanager
    async def resources(*, database: str = "ospreyflow") -> AsyncIterator[FeedResources]:
        arcadedb = ArcadeDBClient(
            ArcadeDBConfig(host="arcadedb", password="x", database=database),
            transport=httpx.MockTransport(store.handle),
            keepalive_seconds=None,
        )
        source = GraphArcadeDBAdapter(arcadedb, load_uk_le_scheme())
        try:
            yield FeedResources(source, _Texts(), opensearch, ALIAS, SCHEMA)  # type: ignore[arg-type]
        finally:
            await source.aclose()

    monkeypatch.setattr(script, "feed_resources", resources)
    # The script's own clock and sleep, where it has them (it had neither before it waited).
    monkeypatch.setattr(script, "_clock", clock, raising=False)
    monkeypatch.setattr(script, "_sleep", clock.sleep, raising=False)
    return opensearch


def test_a_store_that_times_out_just_after_a_restart_is_waited_for_and_the_index_rebuilt(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    clock = Clock()
    store = StartingArcadeDB(clock, unanswered=3)
    opensearch = _with(monkeypatch, store, clock)

    assert script.main([]) == 0

    out, err = capsys.readouterr()
    assert "search index rebuilt: 0 documents from 0 nodes" in out, out + err
    assert store.answered, "the store was read once it answered"
    assert clock.slept, "it waited between tries rather than hammering the store"
    assert clock.now <= BOUND_SECONDS
    assert "ArcadeDB" in err and "trying again" in err.lower(), "the wait is said, not silent"
    # Every failed try cleaned up after itself: one index behind the alias, no lock left.
    assert len(opensearch.resolve(ALIAS)) == 1


def test_a_store_that_never_answers_ends_the_run_in_words_within_the_bound(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    clock = Clock()
    store = StartingArcadeDB(clock, unanswered=None)
    _with(monkeypatch, store, clock)

    assert script.main([]) == 1

    err = capsys.readouterr().err
    assert store.requests > 1, "it tried more than once"
    assert clock.now <= BOUND_SECONDS, f"it waited {clock.now} s"
    said = err.strip().splitlines()[-1]
    assert "ArcadeDB" in said and "did not answer" in said, said
    assert "5 minutes" in said, "says how long it waited"
    assert "Traceback" not in err
