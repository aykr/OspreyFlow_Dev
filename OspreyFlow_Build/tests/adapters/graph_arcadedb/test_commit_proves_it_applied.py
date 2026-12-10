"""A commit proves it applied, and a lost session is said, not sent (owner ruling R245).

Before 26.11.1, ArcadeDB answers `/commit` for a session it has already expired with 204, the
answer of a real commit, although nothing was committed (ArcadeDB issue #10164). The client took
any status below 400 as committed; PID R5 on `sweep` was recorded as loaded with nothing stored.
The fake server here (`test_transaction_keepalive.Server`) answers as 26.10.1 does: a command for an
expired session is a 404, and a **commit** for one is a 204 that commits nothing. A fake that
answered that commit 404 could not show the proof red (rule 15). Proved live against a real 26.10.1
by `tests/ingest/test_lost_write_live.py`.

What a mistake would do, and the case that catches it:

**(a) The commit proves it applied**
- the server's 204 taken as a commit, with nothing stored
  (`test_a_commit_answered_204_for_an_expired_session_raises_commit_not_applied`);
- a proof that finds a marker the commit did not store, because it read inside the session or
  wrote the marker outside it
  (`test_the_marker_is_written_in_the_session_and_read_back_outside_it`);
- a marker left in the store after a proved commit
  (`test_a_proved_commit_deletes_its_marker`);
- a retried commit that does not carry its marker into the replay, so every retried commit fails
  its proof (`test_a_retried_commit_replays_its_marker_and_is_proved`);
- a read-back that fails taken for a failed commit and replayed, writing an applied transaction
  twice (`test_a_read_back_that_always_fails_is_commit_unconfirmed_and_never_replays`);
- a transient read-back failure raised at once, leaving an applied commit unrecorded
  (`test_a_read_back_that_fails_once_is_retried_and_the_commit_succeeds`);
- a definitive absence retried, or reported as unknown
  (`test_a_read_back_that_finds_no_row_is_commit_not_applied_after_one_read`);
- a commit for a session this client holds no transaction for sent anyway
  (`test_a_commit_for_a_session_never_begun_or_abandoned_is_not_sent`).

**(b) A lost keep-alive is said**
- the keep-alive's 404 ignored, so the commit is sent and answered 204
  (`test_a_keepalive_404_marks_the_session_lost_and_the_commit_is_not_sent`);
- a transient keep-alive failure taken as the session lost, failing a load the server still holds
  (`test_one_transient_keepalive_failure_is_retried_and_the_session_kept`);
- a keep-alive that raised (a timeout) ending quietly
  (`test_a_keepalive_that_raises_marks_the_session_lost_and_logs_it`), or one that raised anything
  else (a cluster with no leader, say) ending quietly
  (`test_a_keepalive_that_raises_any_other_error_marks_the_session_lost`).
"""

from __future__ import annotations

import asyncio
import json
import logging

import httpx
import pytest

from adapters.graph_arcadedb import client as arcadedb_client
from tests.adapters.graph_arcadedb.commit_markers import CommitMarkers
from tests.adapters.graph_arcadedb.test_transaction_keepalive import (
    INTERVAL,
    Server,
    client_for,
    held_nothing,
)

_LOGGER = "adapters.graph_arcadedb.client"


def _marker_commands(server: Server) -> list[tuple[str, str | None, str]]:
    return [(p, s, b) for p, s, b in server.seen if CommitMarkers.is_marker_command(b)]


# --- (a) ------------------------------------------------------------------------------------------


async def test_a_commit_answered_204_for_an_expired_session_raises_commit_not_applied(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """R5's shape: one write in the session, the session expires before the commit, and the commit
    is the first call after the gap. 26.10.1 answers it 204 and stores nothing."""
    server = Server(expire_after=INTERVAL)
    client = client_for(server, keepalive_seconds=None)
    tx = await client.begin_transaction()
    await client.sql("INSERT INTO Person SET id = 'p1'", session_id=tx)
    await asyncio.sleep(INTERVAL * 2)
    with (
        caplog.at_level(logging.ERROR, logger=_LOGGER),
        pytest.raises(arcadedb_client.CommitNotApplied),
    ):
        await client.commit_transaction(tx)
    assert [p for p, s, _ in server.seen if p == "commit"] == ["commit"], "the server said 204"
    assert server.markers.stored == set(), "nothing was committed"
    assert any("marker is not stored" in r.getMessage() for r in caplog.records)
    assert held_nothing(client)
    await client.aclose()


async def test_on_26_11_1_the_same_commit_is_the_servers_404() -> None:
    """The later server refuses the commit itself: the client raises its 404, not a proof
    failure."""
    server = Server(expire_after=INTERVAL)
    server.expired_commit_status = 404
    client = client_for(server, keepalive_seconds=None)
    tx = await client.begin_transaction()
    await asyncio.sleep(INTERVAL * 2)
    with pytest.raises(arcadedb_client.ArcadeDBError) as raised:
        await client.commit_transaction(tx)
    assert raised.value.status_code == 404
    assert not isinstance(raised.value, arcadedb_client.CommitNotApplied)
    await client.aclose()


async def test_the_marker_is_written_in_the_session_and_read_back_outside_it() -> None:
    server = Server()
    client = client_for(server, keepalive_seconds=None)
    tx = await client.begin_transaction()
    await client.commit_transaction(tx)
    kinds = [(json.loads(b)["command"].split()[0], s) for p, s, b in _marker_commands(server) if b]
    assert kinds == [
        ("CREATE", None),
        ("INSERT", tx),
        ("SELECT", None),
        ("DELETE", None),
    ]
    [(marker, found)] = server.markers.read_back
    assert found
    await client.aclose()


async def test_a_proved_commit_deletes_its_marker() -> None:
    server = Server()
    client = client_for(server, keepalive_seconds=None)
    for _ in range(3):
        tx = await client.begin_transaction()
        await client.commit_transaction(tx)
    assert server.markers.stored == set()
    assert len(server.markers.deleted) == 3
    assert [p for p, _, b in server.seen if "CREATE DOCUMENT TYPE" in b] == ["command"], (
        "the marker type is made once per client"
    )
    await client.aclose()


async def test_a_retried_commit_replays_its_marker_and_is_proved() -> None:
    server = Server()
    client = client_for(server, keepalive_seconds=None)
    tx = await client.begin_transaction()
    await client.sql("SELECT 3", session_id=tx)
    server.commit_failures = 1  # a 503: the transaction is replayed into s2
    await client.commit_transaction(tx)
    inserts = [s for p, s, b in _marker_commands(server) if "INSERT" in b]
    assert inserts == ["s1", "s2"]
    [(_, found)] = server.markers.read_back
    assert found
    assert held_nothing(client)
    await client.aclose()


def _read_back_answers(server: Server, answers: list[httpx.Response | Exception]) -> list[bytes]:
    """The fake's read-back (`SELECT count`) answers each read from `answers`, in order, the last
    one for any further read; every other command is the fake's own. Returns the reads seen."""
    real_answer = server.markers.answer
    reads: list[bytes] = []

    def scripted(request: httpx.Request, session: str | None) -> httpx.Response | None:
        if b"SELECT count" in request.content:
            reads.append(request.content)
            step = answers[min(len(reads), len(answers)) - 1]
            if isinstance(step, Exception):
                raise step
            return step
        return real_answer(request, session)

    server.markers.answer = scripted  # type: ignore[method-assign]
    return reads


def _no_wait(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    """The read-back's backoff, recorded and not waited."""
    waited: list[float] = []

    async def record(seconds: float) -> None:
        waited.append(seconds)

    monkeypatch.setattr(arcadedb_client, "_sleep_before_read_retry", record)
    return waited


def _commits_and_begins(server: Server) -> tuple[list[str], list[str]]:
    return (
        [p for p, _, _ in server.seen if p == "commit"],
        [p for p, _, _ in server.seen if p == "begin"],
    )


async def test_a_read_back_that_fails_once_is_retried_and_the_commit_succeeds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A 503 on the read-back is not a failed commit: the read is repeated (a read is idempotent),
    the marker is found, and the commit is never sent twice."""
    server = Server()
    found = httpx.Response(200, json={"result": [{"n": 1}]})
    reads = _read_back_answers(server, [httpx.Response(503, json={"error": "try again"}), found])
    waited = _no_wait(monkeypatch)
    client = client_for(server, keepalive_seconds=None)
    tx = await client.begin_transaction()
    await client.commit_transaction(tx)
    assert len(reads) == 2
    assert waited == [0.25]
    commits, begins = _commits_and_begins(server)
    assert commits == ["commit"], "the commit is sent exactly once"
    assert begins == ["begin"], "and never replayed"
    await client.aclose()


@pytest.mark.parametrize(
    "failure",
    [
        httpx.Response(503, json={"error": "try again"}),
        httpx.ReadTimeout("no answer"),
        httpx.ConnectError("dropped"),
    ],
    ids=["503", "timeout", "dropped"],
)
async def test_a_read_back_that_always_fails_is_commit_unconfirmed_and_never_replays(
    monkeypatch: pytest.MonkeyPatch, failure: httpx.Response | Exception
) -> None:
    server = Server()
    reads = _read_back_answers(server, [failure])
    waited = _no_wait(monkeypatch)
    client = client_for(server, keepalive_seconds=None)
    tx = await client.begin_transaction()
    with pytest.raises(arcadedb_client.CommitUnconfirmed) as raised:
        await client.commit_transaction(tx)
    assert not isinstance(raised.value, arcadedb_client.CommitNotApplied)
    assert isinstance(raised.value, arcadedb_client.ArcadeDBError)
    assert "audit_lost_writes.py" in str(raised.value)
    assert "unknown" in str(raised.value)
    assert len(reads) == 3, "three attempts, no more"
    assert waited == [0.25, 0.5]
    commits, begins = _commits_and_begins(server)
    assert commits == ["commit"], "the commit is sent exactly once"
    assert begins == ["begin"], "no replay"
    assert held_nothing(client)
    await client.aclose()


async def test_a_read_back_that_finds_no_row_is_commit_not_applied_after_one_read(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A definitive answer is not retried: the read succeeded and the marker is not there."""
    server = Server()
    reads = _read_back_answers(server, [httpx.Response(200, json={"result": [{"n": 0}]})])
    waited = _no_wait(monkeypatch)
    client = client_for(server, keepalive_seconds=None)
    tx = await client.begin_transaction()
    with pytest.raises(arcadedb_client.CommitNotApplied):
        await client.commit_transaction(tx)
    assert len(reads) == 1, "exactly one read"
    assert waited == []
    commits, begins = _commits_and_begins(server)
    assert commits == ["commit"]
    assert begins == ["begin"]
    await client.aclose()


async def test_a_commit_for_a_session_never_begun_or_abandoned_is_not_sent() -> None:
    server = Server()
    client = client_for(server, max_keepalive_idle=INTERVAL * 2)
    with pytest.raises(arcadedb_client.SessionLost):
        await client.commit_transaction("s-unknown")
    tx = await client.begin_transaction()
    await asyncio.sleep(INTERVAL * 5)  # abandoned (Amendment 21)
    with pytest.raises(arcadedb_client.SessionLost):
        await client.commit_transaction(tx)
    assert [p for p, _, _ in server.seen if p == "commit"] == []
    assert held_nothing(client)
    await client.aclose()


# --- (b) ------------------------------------------------------------------------------------------


async def test_a_keepalive_404_marks_the_session_lost_and_the_commit_is_not_sent(
    caplog: pytest.LogCaptureFixture,
) -> None:
    server = Server()
    client = client_for(server)
    tx = await client.begin_transaction()
    await client.sql("INSERT INTO Person SET id = 'p1'", session_id=tx)
    server.live.clear()  # the server expired the session: the next keep-alive is a 404
    with caplog.at_level(logging.ERROR, logger=_LOGGER):
        await asyncio.sleep(INTERVAL * 3)
    assert server.keepalives() == 1, "a 404 is not retried"
    assert any("was lost after its last call" in r.getMessage() for r in caplog.records)
    with pytest.raises(arcadedb_client.SessionLost, match="404"):
        await client.commit_transaction(tx)
    assert [p for p, _, _ in server.seen if p == "commit"] == [], "nothing was sent"
    assert held_nothing(client)
    await client.aclose()


async def test_one_transient_keepalive_failure_is_retried_and_the_session_kept() -> None:
    server = Server()
    client = client_for(server)
    tx = await client.begin_transaction()
    server.fail_keepalives = True
    await asyncio.sleep(INTERVAL + 0.15)  # the first keep-alive is refused (500)
    server.fail_keepalives = False
    await asyncio.sleep(arcadedb_client.KEEPALIVE_RETRY_SECONDS + 0.2)
    assert server.keepalives() >= 2
    await client.sql("SELECT 2", session_id=tx)
    await client.commit_transaction(tx)
    [(_, found)] = server.markers.read_back
    assert found
    await client.aclose()


async def test_a_keepalive_that_raises_marks_the_session_lost_and_logs_it(
    caplog: pytest.LogCaptureFixture,
) -> None:
    server = Server()
    real_call = server.__call__

    async def timing_out(request: httpx.Request) -> httpx.Response:
        if b"SELECT 1" in (request.content or b""):
            raise httpx.ReadTimeout("no answer", request=request)
        return await real_call(request)

    client = arcadedb_client.ArcadeDBClient(
        arcadedb_client.ArcadeDBConfig("localhost", 2480, "root", "x", "d"),
        transport=httpx.MockTransport(timing_out),
        keepalive_seconds=INTERVAL,
    )
    tx = await client.begin_transaction()
    with caplog.at_level(logging.ERROR, logger=_LOGGER):
        await asyncio.sleep(INTERVAL * 2 + arcadedb_client.KEEPALIVE_RETRY_SECONDS)
    assert any("ReadTimeout" in r.getMessage() for r in caplog.records)
    with pytest.raises(arcadedb_client.SessionLost, match="ReadTimeout"):
        await client.sql("SELECT 2", session_id=tx)
    await client.rollback_transaction(tx)
    await client.aclose()


async def test_a_keepalive_that_raises_any_other_error_marks_the_session_lost() -> None:
    """Not an HTTP error: in a cluster, finding the leader can raise `ArcadeDBError` before the
    request is sent. The keep-alive's own catch-all marks the session lost rather than ending
    quietly."""
    server = Server()
    real_call = server.__call__

    async def broken(request: httpx.Request) -> httpx.Response:
        if b"SELECT 1" in (request.content or b""):
            raise RuntimeError("not an HTTP error")
        return await real_call(request)

    client = arcadedb_client.ArcadeDBClient(
        arcadedb_client.ArcadeDBConfig("localhost", 2480, "root", "x", "d"),
        transport=httpx.MockTransport(broken),
        keepalive_seconds=INTERVAL,
    )
    tx = await client.begin_transaction()
    await asyncio.sleep(INTERVAL * 2)
    with pytest.raises(arcadedb_client.SessionLost, match="RuntimeError"):
        await client.commit_transaction(tx)
    assert [p for p, _, _ in server.seen if p == "commit"] == []
    await client.aclose()
