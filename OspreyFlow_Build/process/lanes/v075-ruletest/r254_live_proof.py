# ruff: noqa: E501
"""R254's live proof (the owner, 11 December 2026), on a throwaway stack only: never `sweep`, never an
owner's deployment. Synthetic data only (rule 9). Run from OspreyFlow_Core, on the stack's own host or over its tunnel with the stack's ports pinned
and `R254_DOCKER_PREFIX="ssh <host>"` (so ArcadeDB's CPU is read where it runs):

    stack_lease.sh remote <lane> -- .venv/bin/python ../OspreyFlow_Build/process/lanes/v075-ruletest/r254_live_proof.py reach
    stack_lease.sh remote <lane> -- .venv/bin/python ../OspreyFlow_Build/process/lanes/v075-ruletest/r254_live_proof.py load

`reach`: (a) 1,500 synthetic numbers, half called by a SIM paired with a handset: the rule editor's
Test over HTTP (a real Uvicorn serving the Conduit's app, ArcadeDB 26.10.1, the rule store on
Postgres), timed; beside it, the loop R254 replaced, timed over the same numbers. (c) With a hub
joining every number (so each chunk is heavy), a Test the client abandons after 1 s, with ArcadeDB's
CPU sampled until it is idle; and a Test past a time limit set to 3 s, which gets `could_not_test`.

`load`: (b) the PID's chapter 9 run as `test_pid_monitoring_storyline.py` runs it, over ArcadeDB in
place of the stand-in: the base loads, batch 2, the bookings, then the PIN first contacts with P1
deployed. Each load commits under the lost-write check (the `TxCommit` marker read back). Timed from
the load's last write to its commit confirmed, then to the rule's judgement; then
`scripts.audit_lost_writes.audit` over every load's created ids.

Not a test: evidence, printed. Its database is a `conformance_*` one, dropped at the end.
"""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
import time
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

ARCADEDB_CONTAINER = os.environ.get("R254_ARCADEDB_CONTAINER", "osprey-test-b-arcadedb")


def say(*parts: object) -> None:
    print(f"[{datetime.now(UTC).strftime('%H:%M:%S.%f')[:-3]}]", *parts, flush=True)


def cpu() -> float | None:
    """ArcadeDB's CPU now, per `docker stats` (one sample, about a second's average)."""
    try:
        out = subprocess.run(
            [*os.environ.get("R254_DOCKER_PREFIX", "").split(), "docker", "stats", "--no-stream", "--format",
             "{{.CPUPerc}}", ARCADEDB_CONTAINER],
            capture_output=True, text=True, timeout=20, check=True,
        ).stdout.strip()  # fmt: skip
        return float(out.rstrip("%"))
    except Exception as failed:  # noqa: BLE001 - evidence only
        say("cpu sample failed:", failed)
        return None


# --- reach: (a) and (c) ---------------------------------------------------------------------------


async def _seed(graph: Any, count: int, dataset: str) -> tuple[list[str], int]:
    from conduit_common.identity import new_edge_id, new_node_id, now_utc
    from schemas.domain import EdgeWrite, NodeWrite, Provenance, ProvenanceState, SourceRef

    def provenance() -> Provenance:
        return Provenance(state=ProvenanceState.ASSERTED, first_seen=datetime.now(UTC),
                          sources=[SourceRef(document_id="synthetic", locator="r254", excerpt_hash="a" * 64)])  # fmt: skip

    handling = {"classification": "OFFICIAL", "handling_code": "P", "originator": "unit-1", "owning_unit": "unit-1"}

    def node(kind: str, **props: object) -> NodeWrite:
        return NodeWrite(id=new_node_id(), type=kind, properties=props, provenance=provenance(),
                         handling=handling, created_by="r254", created_at=now_utc(), datasets=[dataset])  # type: ignore[arg-type]  # fmt: skip

    def edge(kind: str, a: str, b: str) -> EdgeWrite:
        return EdgeWrite(id=new_edge_id(), type=kind, source=a, target=b, provenance=provenance(),
                         handling=handling, created_by="r254", created_at=now_utc(), datasets=[dataset])  # type: ignore[arg-type]  # fmt: skip

    numbers = [node("Endpoint", endpoint_kind="msisdn", value_normalised=f"+4477009{i:05d}") for i in range(count)]
    nodes, edges = list(numbers), []
    for i in range(0, count, 2):
        sim = node("Endpoint", endpoint_kind="imsi", value_normalised=f"23415{i:010d}")
        handset = node("Device", imei=f"35{i:013d}")
        nodes += [sim, handset]
        edges += [edge("PAIRED_WITH", sim.id, handset.id), edge("COMMUNICATED_WITH", sim.id, numbers[i].id)]
    for start in range(0, len(nodes), 500):
        tx = await graph.begin_transaction()
        await graph.upsert_nodes(nodes[start : start + 500], tx)
        await graph.commit_transaction(tx)
    for start in range(0, len(edges), 500):
        tx = await graph.begin_transaction()
        await graph.upsert_edges(edges[start : start + 500], tx)
        await graph.commit_transaction(tx)
    return [n.id for n in numbers], count // 2


async def _hub(graph: Any, numbers: Sequence[str], dataset: str, hubs: int) -> None:
    """`hubs` people each using every number: a walk from any number reaches every other in two."""
    from conduit_common.identity import new_edge_id, new_node_id, now_utc
    from schemas.domain import EdgeWrite, NodeWrite, Provenance, ProvenanceState, SourceRef

    prov = Provenance(state=ProvenanceState.ASSERTED, first_seen=datetime.now(UTC),
                      sources=[SourceRef(document_id="synthetic", locator="r254", excerpt_hash="a" * 64)])  # fmt: skip
    handling = {"classification": "OFFICIAL", "handling_code": "P", "originator": "unit-1", "owning_unit": "unit-1"}
    people = [NodeWrite(id=new_node_id(), type="Person", properties={"family_name": f"Hub{h}"}, provenance=prov,
                        handling=handling, created_by="r254", created_at=now_utc(), datasets=[dataset])  # type: ignore[arg-type]
              for h in range(hubs)]  # fmt: skip
    tx = await graph.begin_transaction()
    await graph.upsert_nodes(people, tx)
    await graph.commit_transaction(tx)
    edges = [EdgeWrite(id=new_edge_id(), type="USES", source=p.id, target=n, provenance=prov, handling=handling,
                       created_by="r254", created_at=now_utc(), datasets=[dataset])  # type: ignore[arg-type]
             for p in people for n in numbers]  # fmt: skip
    for start in range(0, len(edges), 500):
        tx = await graph.begin_transaction()
        await graph.upsert_edges(edges[start : start + 500], tx)
        await graph.commit_transaction(tx)


async def _chunk_times(graph: Any, numbers: Sequence[str], author: Any, label: str) -> None:
    """Figure (b): every chunk the rule sends at 2 steps, timed alone; the slowest named."""
    import httpx

    size = rule_sentences_chunk()
    http = graph._client._http
    kept, http.timeout = http.timeout, httpx.Timeout(900.0)  # the true time, not the client's 30 s
    times: list[tuple[float, int, int]] = []
    ordered = sorted(set(numbers))
    for at in range(0, len(ordered), size):
        chunk = ordered[at : at + size]
        started = time.monotonic()
        hits = await graph.reaching(chunk, 2, "Device", author)
        times.append((time.monotonic() - started, at // size, len(hits)))
        say(f"(b) {label} chunk {at // size} (numbers {at}-{at + len(chunk) - 1} in id order): {len(hits)} hits in {times[-1][0]:.2f} s")
    http.timeout = kept
    slowest = max(times)
    say(f"(b) {label} slowest chunk: chunk {slowest[1]}, {slowest[0]:.2f} s ({slowest[2]} hits)")


def rule_sentences_chunk() -> int:
    from services.api import rule_sentences

    return rule_sentences.REACH_CHUNK


#: How long ArcadeDB's CPU is watched after a Test is abandoned or refused: past one heavy chunk.
IDLE_WINDOW = float(os.environ.get("R254_IDLE_WINDOW", "90"))


async def _idle_after(started: float, until: float, samples: list[tuple[float, float | None]]) -> None:
    while time.monotonic() - started < until:
        samples.append((round(time.monotonic() - started, 1), await asyncio.to_thread(cpu)))


async def reach() -> None:
    import duckdb
    import httpx
    import uvicorn
    from adapters.analytics_duckdb.adapter import AnalyticsDuckDBAdapter
    from adapters.analytics_duckdb.schema import create_events_table, create_geometries_table
    from adapters.graph_arcadedb.testing import arcadedb_adapter
    from schemas.domain import ExpandRequest
    from services.api import rule_run_limits
    from services.api.app import (
        app,
        get_analytics,
        get_audit,
        get_datasets,
        get_graph,
        get_handling_scheme,
        get_hotlists_store,
        get_investigations,
        get_ontology,
        get_patterns_store,
        get_principal,
        get_principal_names,
        get_screening_lists,
        get_typology_rules,
    )  # fmt: skip
    from tests.services.api import test_rule_editor_routes as routes
    from tests.services.api.test_rule_sentences import ONTOLOGY, SCHEME

    w = routes._World("author_promotes")
    con = duckdb.connect(":memory:")
    create_events_table(con)
    create_geometries_table(con)
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        started = time.monotonic()
        numbers, near = await _seed(graph, 1_500, "ds-1")
        say(f"seeded {len(numbers)} numbers, {near} of them two steps from a handset, in {time.monotonic() - started:.1f} s")
        app.router.lifespan_context = routes._no_lifespan
        app.state.rule_files = routes._files
        app.dependency_overrides.update({
            get_principal: lambda: w.as_, get_investigations: lambda: w.investigations,
            get_ontology: lambda: ONTOLOGY, get_patterns_store: lambda: w.patterns,
            get_typology_rules: w.rules_store, get_audit: lambda: w.audit,
            get_datasets: lambda: w.datasets, get_graph: lambda: graph,
            get_analytics: lambda: AnalyticsDuckDBAdapter(con, SCHEME), get_hotlists_store: routes._Hotlists,
            get_screening_lists: routes._NoScreeningLists, get_principal_names: routes._NoNames,
            get_handling_scheme: lambda: SCHEME,
        })  # fmt: skip
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=18764, log_level="warning"))
        serving = asyncio.create_task(server.serve())
        while not server.started:
            await asyncio.sleep(0.05)
        base = f"http://127.0.0.1:18764/v1/investigations/{w.case}/rules"
        try:
            async with httpx.AsyncClient(timeout=300) as http:
                made = await http.post(f"{base}/drafts", json={
                    "name": "Calls to a number on a seized handset", "dataset_id": "ds-1",
                    "sentence": {"subject": "Endpoint",
                                 "conditions": [{"op": "equals", "property": "endpoint_kind", "value": "msisdn"}],
                                 "relationship": {"kind": "within_steps", "steps": 2, "other_type": "Device"}}})  # fmt: skip
                assert made.status_code == 201, made.text
                rule_id = made.json()["id"]

                # (a) Test over 1,500 numbers.
                for attempt in (1, 2):
                    started = time.monotonic()
                    tested = await http.post(f"{base}/{rule_id}/test")
                    took = time.monotonic() - started
                    say(f"(a) Test #{attempt}: {tested.status_code} would_raise={tested.json().get('would_raise')} in {took:.2f} s")
                    assert tested.status_code == 200 and tested.json()["would_raise"] == near, tested.text
                    assert took < 10, took

                # The loop R254 replaced, over the same numbers, as the author: one expand each.
                author = w.author.model_copy(update={"datasets": ["ds-1"]})
                started = time.monotonic()
                old_hits = 0
                for number in numbers:
                    reached = await graph.expand(ExpandRequest(node_ids=[number], depth=2), author)
                    old_hits += any(n.type == "Device" for n in reached.nodes)
                say(f"(a) the replaced loop, 1,500 expands: {old_hits} hits in {time.monotonic() - started:.1f} s")
                started = time.monotonic()
                new = await graph.reaching(numbers, 2, "Device", author)
                say(f"(a) reaching alone, 1,500 numbers: {len(new)} hits in {time.monotonic() - started:.2f} s")
                await _chunk_times(graph, numbers, author, "plain")

                # (c) A heavy Test: hubs join every number to every other.
                await _hub(graph, numbers, "ds-1", hubs=3)
                say("(c) three hubs each using all 1,500 numbers")
                await _chunk_times(graph, numbers, author, "with three hubs")
                say(f"(c) ArcadeDB idle before: {cpu()}%")
                started = time.monotonic()
                heavy = await http.post(f"{base}/{rule_id}/test")
                heavy_took = time.monotonic() - started
                say(f"(c) heavy Test, run to the end: {heavy.status_code} in {heavy_took:.2f} s")
                # Leave, and refuse, a third of the way through: whatever the store's speed, mid-run.
                cut = max(0.05, round(heavy_took / 3, 2))

                samples: list[tuple[float, float | None]] = []
                started = time.monotonic()
                watching = asyncio.create_task(_idle_after(started, IDLE_WINDOW, samples))
                try:
                    async with httpx.AsyncClient(timeout=cut) as leaving:
                        await leaving.post(f"{base}/{rule_id}/test")
                    say(f"(c) abandoned Test answered within {cut} s, unexpectedly")
                except httpx.TimeoutException:
                    say(f"(c) client abandoned Test at {time.monotonic() - started:.2f} s")
                await watching
                say("(c) ArcadeDB CPU after the abandoned Test (s, %):", json.dumps(samples))

                rule_run_limits.TIME_LIMIT_SECONDS = cut
                started = time.monotonic()
                limited = await http.post(f"{base}/{rule_id}/test")
                say(f"(c) Test past a {cut} s limit: {limited.status_code} {limited.text} in {time.monotonic() - started:.2f} s")
                samples = []
                await _idle_after(time.monotonic(), IDLE_WINDOW, samples)
                say("(c) ArcadeDB CPU after the refused Test (s, %):", json.dumps(samples))
                draft = await http.get(f"{base}/{rule_id}/draft")
                say("(c) the draft's kept count after the refusal:", draft.json().get("would_raise"))
        finally:
            server.should_exit = True
            await serving
            if w.rules is not None:
                await w.rules.close()
            app.dependency_overrides.clear()
            con.close()


# --- load: (b) -----------------------------------------------------------------------------------


class _Timed:
    """The graph, with the time of each load's last write and of its commit's start and confirmed end."""

    def __init__(self, inner: Any) -> None:
        self._inner = inner
        self.last_write = 0.0
        self.commits: list[tuple[float, float, float]] = []

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)

    async def upsert_nodes(self, *args: Any, **kwargs: Any) -> Any:
        try:
            return await self._inner.upsert_nodes(*args, **kwargs)
        finally:
            self.last_write = time.monotonic()

    async def insert_nodes(self, *args: Any, **kwargs: Any) -> Any:
        try:
            return await self._inner.insert_nodes(*args, **kwargs)
        finally:
            self.last_write = time.monotonic()

    async def upsert_edges(self, *args: Any, **kwargs: Any) -> Any:
        try:
            return await self._inner.upsert_edges(*args, **kwargs)
        finally:
            self.last_write = time.monotonic()

    async def commit_transaction(self, tx: Any) -> None:
        begun = time.monotonic()
        await self._inner.commit_transaction(tx)
        self.commits.append((self.last_write, begun, time.monotonic()))


async def load() -> None:
    import asyncpg
    import duckdb
    from adapters.analytics_duckdb.adapter import AnalyticsDuckDBAdapter
    from adapters.analytics_duckdb.schema import create_events_table
    from adapters.graph_arcadedb.testing import arcadedb_adapter
    from conduit_common.identity import new_id
    from demo_fixtures import pid_files, pid_monitoring
    from scripts.audit_lost_writes import LedgerLoad, audit, table
    from services.api.alerts import AlertStore
    from services.api.config import PostgresConfig
    from services.api.hotlists import HotlistStore
    from tests.scenarios import pid_monitoring_support as support
    from tests.scenarios import test_pid_monitoring_storyline as storyline

    base = PostgresConfig.from_env()
    name = f"r254_{new_id().replace('-', '')[:16]}"
    admin = await asyncpg.connect(base.dsn)
    await admin.execute(f'CREATE DATABASE "{name}"')
    await admin.close()
    dsn = base.dsn.rsplit("/", 1)[0] + f"/{name}"
    reports: dict[str, Any] = {}
    try:
        with support.local_staging():
            async with arcadedb_adapter(support.ONTOLOGY, support.SCHEME) as adapter:
                timed = _Timed(adapter)
                world = support.World(timed, support.KeyStore())  # type: ignore[arg-type]
                started = time.monotonic()
                for file in support.BASE_FILES:
                    await support._load_base(world, file)
                await support._load_base(world, support.golden.CALLS, support._calls_slice().rows)
                await support._load_base(world, pid_files.BATCH_1)
                say(f"(b) base loads into ArcadeDB in {time.monotonic() - started:.1f} s")
                hotlists = await HotlistStore.connect(dsn)
                alerts = await AlertStore.connect(dsn)
                con = duckdb.connect(":memory:")
                create_events_table(con)
                alerts.fact_sink = AnalyticsDuckDBAdapter(con, support.SCHEME).load_alert_facts
                unit = f"verify-{new_id()}"
                analyst = storyline._analyst(unit)
                stores = support.Stores(hotlists=hotlists, alerts=alerts, valkey=support.SignatureSet(),
                                        audit=support.Audit(), principals={analyst.id: analyst})  # fmt: skip
                scene = storyline.Scene(world, stores, AnalyticsDuckDBAdapter(con, support.SCHEME),
                                        f"pid-case-{new_id()}", analyst, analyst, analyst)  # fmt: skip
                for file in (pid_files.BATCH_2, pid_monitoring.VISIT_BOOKINGS):
                    loaded = await storyline.load(scene, file)
                    reports[file] = loaded.report
                rule = storyline.p1_rule(scene)
                commits_before = len(timed.commits)
                started = time.monotonic()
                loaded = await storyline.load(scene, pid_monitoring.PIN_NEW_CONTACTS, rule=rule)
                ended = time.monotonic()
                reports[pid_monitoring.PIN_NEW_CONTACTS] = loaded.report
                (last_write, begun, confirmed) = timed.commits[-1]
                say(f"(b) PIN first contacts with P1 deployed: {len(timed.commits) - commits_before} commit(s); "
                    f"last write -> commit confirmed {confirmed - last_write:.3f} s (commit itself {confirmed - begun:.3f} s); "
                    f"commit -> rule judged and alert kept {ended - confirmed:.3f} s; whole load {ended - started:.2f} s")  # fmt: skip
                say("(b) rule notes:", loaded.rule_notes)
                raised = await alerts.list_for_case(scene.case, analyst) if hasattr(alerts, "list_for_case") else None
                queued = await storyline.queue(scene, analyst)
                say(f"(b) alerts in the case's queue: {len(queued)}", [q.alert.words[:90] for q in queued], raised and len(raised))

                class _Ledger:
                    async def unreverted_loads(self) -> list[LedgerLoad]:
                        return [LedgerLoad(run_id=f, case=scene.case, recipe_id=f, load_id=f,
                                           started_at=datetime.now(UTC), nodes_created=len(r.created_node_ids))
                                for f, r in reports.items()]  # fmt: skip

                    async def created_ids(self, load_id: str) -> tuple[list[str], list[str]]:
                        r = reports[load_id]
                        return list(r.created_node_ids), list(r.created_edge_ids)

                audits = await audit(_Ledger(), adapter)
                for line in table(audits):
                    say("(b) audit:", line)
                say("(b) every load whole:", not any(a.short for a in audits))
                await alerts.close()
                await hotlists.close()
                con.close()
    finally:
        admin = await asyncpg.connect(base.dsn)
        await admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        await admin.close()


if __name__ == "__main__":
    sys.path[:0] = [".", "packages", "../OspreyFlow_Build"]
    asyncio.run({"reach": reach, "load": load}[sys.argv[1]]())
