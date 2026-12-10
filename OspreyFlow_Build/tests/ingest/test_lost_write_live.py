"""The PID R5 lost write (`sweep`, 10 December 2026; owner ruling R245), against a real ArcadeDB
26.10.1. Slow and live: outside `make ci`, skipped unless `OSPREYFLOW_RUN_SLOW=1`.

Before 26.11.1, ArcadeDB answers `/commit` for a session it has already expired with 204, the answer
of a real commit, although nothing was committed (ArcadeDB issue #10164). The client took any status
below 400 as committed, so a run whose session died after its last in-session command and before
its commit was reported, and recorded in the run ledger, as loaded, with nothing stored.

Run against a throwaway ArcadeDB 26.10.1 only, never a deployment's (rule 14):

    cd OspreyFlow_Build
    OSPREYFLOW_RUN_SLOW=1 ARCADEDB_HOST=localhost ARCADEDB_HTTP_PORT=<throwaway port> \
    ARCADEDB_ROOT_PASSWORD=<its password> POSTGRES_PORT=9 PYTHONDONTWRITEBYTECODE=1 \
    python -m pytest -p no:cacheprovider -q tests/ingest/test_lost_write_live.py

Each case makes and drops its own `conformance_*` database, so it touches nothing else in the store.

With the fix (R245) each commit proves it applied (`CommitNotApplied`) and a session the keep-alive
lost is refused (`SessionLost`): case 1 shows the server's own 204 still (the dependency), and the
product's commit raising on it; case 2 shows the load raising instead of returning.
"""

from __future__ import annotations

import asyncio
import os
import time
from typing import Any

import pytest
from services.api import studio_publish
from services.api.studio_publish import load_with_rules

from adapters.graph_arcadedb.client import ArcadeDBError, CommitNotApplied, SessionLost
from adapters.graph_arcadedb.testing import arcadedb_adapter
from adapters.media_objectstore.testing import InMemoryMediaStore
from ontology.handling import load_uk_le_scheme
from ontology.packs import load_deployment_ontology
from tests.ingest.pid_golden_support import CALLS, LOADER, load, recipe_for, rows_of
from tests.ingest.recipe_test_support import local_staging  # noqa: F401 (the autouse fixture)
from tests.ingest.test_transaction_keepalive_live import READER, _adapter, _person

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(
        not os.environ.get("OSPREYFLOW_RUN_SLOW"),
        reason="holds transactions open past ArcadeDB's session life: set OSPREYFLOW_RUN_SLOW=1",
    ),
]

#: Past ArcadeDB 26.10.1's measured 5 to 10 s idle expiry, with margin.
STALL_SECONDS = 20
#: The head of the real calls file: the principal's 213 rows come first, so this slice writes
#: PIN-Z2486ZZ and its USES first, exactly as R5 on sweep did.
SLICE = 2_000
#: What R5's golden tests load before the call file (`test_pid_recipe_r5.py`'s `BEFORE`): the
#: establishment, the prisoners, the visits and the number owners, in the seed's order.
BEFORE = (
    "pid_establishment_plan.csv",
    "pid_nomis_prisoners.csv",
    "pid_nomis_visits.csv",
    "pid_number_owners.csv",
)


# --- 1. The dependency's own answer, and the product's commit on it ----------------------------


async def test_the_server_answers_a_commit_of_an_expired_session_and_stores_nothing() -> None:
    """The dependency, without the product's proof: keep-alive off, one write in the session, idle
    past expiry, and the commit sent as it was before the fix (`_commit_once`, the bare request).
    26.10.1 answers 204 and stores nothing (ArcadeDB issue #10164); 26.11.1 answers 404. Either
    way nothing is stored; which answer came is printed, so a run records the server's behaviour."""
    async with _adapter(keepalive_seconds=None) as adapter:
        tx = await adapter.begin_transaction()
        node = _person()
        await adapter.upsert_nodes([node], tx)  # in-session: the session is live here
        await asyncio.sleep(STALL_SECONDS)
        try:
            await adapter._client._commit_once(tx)
            answer = "204: answered as committed"
        except ArcadeDBError as refused:
            assert refused.status_code == 404
            answer = "404: refused"
        print(f"the server's answer to the commit of an expired session: {answer}")
        assert await adapter.get_node(node.id, READER) is None, "nothing was committed"


async def test_a_commit_after_the_session_expired_either_raises_or_stores() -> None:
    """The product's commit: keep-alive off; one write inside the session; idle past expiry;
    `commit_transaction`. It must raise (the proof finds no marker on 26.10.1; the server's 404 on a
    later one) or have stored the write. Red before R245: 26.10.1 answered 204, stored nothing,
    and the client returned as if it had committed."""
    async with _adapter(keepalive_seconds=None) as adapter:
        tx = await adapter.begin_transaction()
        node = _person()
        await adapter.upsert_nodes([node], tx)  # in-session: the session is live here
        await asyncio.sleep(STALL_SECONDS)
        try:
            await adapter.commit_transaction(tx)
        except CommitNotApplied:
            assert await adapter.get_node(node.id, READER) is None
            return
        except ArcadeDBError as refused:
            assert refused.status_code == 404
            return
        stored = await adapter.get_node(node.id, READER)
        assert stored is not None, (
            "commit_transaction returned (the server said 204) but the write is not stored: "
            "a lost write reported as committed"
        )


# --- 2. The real call shape: R5's recipe through `load_with_rules`, keep-alive ON --------------


async def _r5_slice(graph: Any, load_id: str) -> Any:
    report, _events, _held = await load_with_rules(
        recipe_for(CALLS),
        list(rows_of(CALLS))[:SLICE],
        LOADER,
        graph=graph,
        ontology=load_deployment_ontology(),
        load_id=load_id,
        investigation_scope="pid-case",
        source=CALLS,
        media=InMemoryMediaStore(),
        rules=None,
        scheme=load_uk_le_scheme(),
    )
    return report


async def _before(graph: Any) -> None:
    for file in BEFORE:
        report, _events = await load(graph, file, None)
        assert report.rejections == [], (file, report.rejections[:3])


async def test_r5_with_a_stall_between_its_last_write_and_its_commit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """R5's own recipe over the head of its own file, after the files it reads, through
    `load_with_rules` as the seed calls it (keep-alive on, the product default). A 20 s synchronous
    stall is planted in `studio_publish._use_it_only_held_rows`, which runs on the event loop after
    the last in-session write and before the commit, so the keep-alive gets no turn and the session
    expires with no further in-session command before the commit. Then: either the run raises, or
    every node its report says it created is stored. Red if the run returns and stores nothing."""
    async with arcadedb_adapter(load_deployment_ontology(), load_uk_le_scheme()) as graph:
        await _before(graph)
        real = studio_publish._use_it_only_held_rows

        def stalled(*args: Any, **kwargs: Any) -> Any:
            time.sleep(STALL_SECONDS)  # holds the loop: the keep-alive cannot run
            return real(*args, **kwargs)

        monkeypatch.setattr(studio_publish, "_use_it_only_held_rows", stalled)
        try:
            report = await _r5_slice(graph, "repro-r5")
        except (CommitNotApplied, SessionLost) as refused:
            print(f"the load raised {type(refused).__name__}: {refused}")
            assert (
                await graph.find_node("Endpoint", "value_normalised", "PIN-Z2486ZZ", LOADER) is None
            ), "it raised, and nothing of it is stored"
            return
        except ArcadeDBError as refused:
            assert refused.status_code == 404  # refused in words
            return
        stored = await graph.get_nodes(report.created_node_ids, LOADER)
        assert report.created_node_ids, "the slice created nodes"
        principal_pin = await graph.find_node("Endpoint", "value_normalised", "PIN-Z2486ZZ", LOADER)
        assert len(stored) == len(report.created_node_ids) and principal_pin is not None, (
            f"the run reported {len(report.created_node_ids)} nodes created and returned; "
            f"{len(stored)} are stored; PIN-Z2486ZZ found: {principal_pin is not None}"
        )


# --- 3. Control: the same shape without the stall stores everything ----------------------------


async def test_r5_slice_without_a_stall_stores_what_it_reports() -> None:
    """The control for case 2: if this is red too, the slice or the setup is wrong, not the
    commit."""
    async with arcadedb_adapter(load_deployment_ontology(), load_uk_le_scheme()) as graph:
        await _before(graph)
        report = await _r5_slice(graph, "repro-r5-control")
        stored = await graph.get_nodes(report.created_node_ids, LOADER)
        assert len(stored) == len(report.created_node_ids) > 0
        assert await graph.find_node("Endpoint", "value_normalised", "PIN-Z2486ZZ", LOADER)
