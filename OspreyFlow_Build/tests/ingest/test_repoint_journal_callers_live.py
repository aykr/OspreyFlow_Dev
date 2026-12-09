"""L2.8c (ADR-109 Amendment 11) against the real stores: the repoint journal's lock and rename
(the L2.8b review's D9 and D10), and every caller that clones or replaces a link an alert can cite
going through the journal, so an alert citing the link each one replaces stays listed for its
readers. The journal's own cases, from L2.8b, are `test_alert_evidence_withheld_live.py`'s.

Each case was shown red by a plant at the real call site; the outputs are kept with the lane's
record (`process/lanes/rules/l2.8c/`)."""

from __future__ import annotations

import asyncio
import json
from datetime import timedelta
from typing import Any

import asyncpg
import pytest
from services.api.alerts import RepointLockBusy
from services.api.config import PostgresConfig

from conduit_common.identity import new_id
from schemas.domain import Alert, AlertMode
from tests.ingest import test_typology_rules as _rules_suite
from tests.ingest.test_typology_rules import ANALYST, ONTOLOGY, SCHEME, T0, arcadedb_adapter
from tests.services.api.repoint_journal_cleanup import remove_repoint_records  # noqa: F401 - autouse teardown

#: The rules suite's own live stores and DuckDB analytics, as fixtures of this file.
stores = _rules_suite.stores
analytics = _rules_suite.analytics

#: Seconds a case may take before it fails rather than stalls the run.
BOUND = 30


def _alert(case: str, *, node: str | None = None, edges: list[str] | None = None) -> Alert:
    return Alert(id=new_id(), rule_id=f"typology:{new_id()}", owner_id=ANALYST.id, mode=AlertMode.FULL,
                 referent_node_ids=[], edge_ids=edges or [], investigation_id=case, created_at=T0,
                 typology="structuring", words="A finding", severity="medium",
                 alert_node_id=node)  # fmt: skip


async def _record(stores: dict[str, Any]) -> str:
    """An empty record, as `AlertStore.repointing` opens one."""
    record = new_id()
    async with stores["alerts"]._pool.acquire() as conn:
        await conn.execute("INSERT INTO alert_repoint_records (id) VALUES ($1)", record)
    return record


# ---- D10: the lock pool's timeout and its own advisory-key space --------------------------------


async def test_a_settle_that_waits_too_long_for_a_lock_connection_refuses_in_words(
    stores: dict[str, Any],
) -> None:
    """D10. Every lock connection is held elsewhere; a settle waits `lock_wait` for one, then
    refuses in words naming the record and the wait, and the record is left for a later read.
    Red with no timeout on the wait: the settle waited for ever (the case's bound fired)."""
    alerts = stores["alerts"]
    alerts.lock_wait = 0.5
    record = await _record(stores)
    held = [await alerts._lock_pool.acquire() for _ in range(alerts._lock_pool.get_max_size())]
    try:
        with pytest.raises(RepointLockBusy, match=rf"repoint record {record} not settled: no lock "
                                                  r"connection came free within 0\.5 seconds"):  # fmt: skip
            await asyncio.wait_for(alerts._settle_record(None, record, writer=True), BOUND)
    finally:
        for conn in held:
            await alerts._lock_pool.release(conn)
    async with alerts._pool.acquire() as conn:
        assert await conn.fetchval("SELECT count(*) FROM alert_repoint_records WHERE id = $1", record) == 1


async def test_a_records_lock_is_its_own_whatever_another_store_locks_on_the_same_text(
    stores: dict[str, Any],
) -> None:
    """D10. Another store holds a one-key advisory lock on `hashtext` of the record's own id (as
    `strength_influencers` and `studio_recipes` lock their own text). The record's settle is not
    skipped for it: its writer closes it. Red with the record's lock in the one-key space: the
    settle found the key taken and skipped the record (`None`)."""
    record = await _record(stores)
    other = await asyncpg.connect(PostgresConfig.from_env().dsn)
    try:
        await other.execute("SELECT pg_advisory_lock(hashtext($1))", record)
        settled = await asyncio.wait_for(stores["alerts"]._settle_record(None, record, writer=True), BOUND)
        assert settled == [], "the writer settled its own empty record, not skipped it"
    finally:
        await other.close()


# ---- D9: the rename under the id-ordered lock ---------------------------------------------------


async def test_a_rename_and_a_repoint_of_the_same_alerts_never_deadlock(stores: dict[str, Any]) -> None:
    """D9. Two alerts, `a` before `b` in id order, each naming a node a record renames. Another
    writer (as `apply_repoints` does) has locked `a` and goes on to lock `b`, id order. The rename,
    asked to rename `b`'s node first, takes the rows in id order too, so it waits for `a` holding
    nothing, and the other writer takes `b` at once. Red with the rename outside the id-ordered
    lock: the rename held `b` while waiting for `a`, and Postgres broke the deadlock by killing
    one of the two (`DeadlockDetectedError`)."""
    case = f"case-{new_id()}"
    node_a, node_b = f"node-a-{new_id()}", f"node-b-{new_id()}"
    first, second = _alert(case, node=node_a), _alert(case, node=node_b)
    assert first.id < second.id
    for alert in (first, second):
        await stores["alerts"].save(alert)
    renamed = {node_b: f"{node_b}-r2", node_a: f"{node_a}-r2"}

    other = await asyncpg.connect(PostgresConfig.from_env().dsn)
    try:
        tx = other.transaction()
        await tx.start()
        await other.execute("SET LOCAL lock_timeout = '10s'")
        await other.execute("SELECT id FROM alerts WHERE id = $1 FOR UPDATE", first.id)
        rename = asyncio.create_task(stores["alerts"].rename_alert_nodes(renamed))
        await asyncio.sleep(1.5)  # the rename reaches its wait for `a`
        try:
            await other.execute("SELECT id FROM alerts WHERE id = $1 FOR UPDATE", second.id)
        finally:
            await tx.commit()
        await asyncio.wait_for(rename, BOUND)
    finally:
        await other.close()
    async with stores["alerts"]._pool.acquire() as conn:
        named = dict(await conn.fetch("SELECT id, alert_node_id FROM alerts WHERE id = ANY($1::text[])",
                                      [first.id, second.id]))  # fmt: skip
    assert named == {first.id: renamed[node_a], second.id: renamed[node_b]}


# ---- every caller that clones or replaces a link an alert can cite ------------------------------
#
# Each case writes a person `p` and a contact `q` joined by a link `L`, and an alert citing `L` and
# naming `q` (never `p`, whose own correction this step does not cover). Then the caller replaces
# `L`: a node's correction clones it onto the new revision of `p`; a split's annotation supersedes
# it. The alert stays listed for the reader who may read `L`, citing `L`'s newest revision. Red with
# that caller's journal entry removed: the alert went on citing `L`, which no read returns, and was
# withheld from every reader for good (ADR-146 decision 10). `L` is SECRET between OFFICIAL ends:
# an OFFICIAL reader of the case, who may read `p` and `q` but not `L`, is still refused the alert
# after the move, and the cleared reader is not given it in another case (rules 3 and 4).

from datetime import UTC, datetime  # noqa: E402

from schemas.domain import (  # noqa: E402
    EdgeWrite,
    Handling,
    NodeWrite,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
)

from conduit_common.identity import new_edge_id, new_node_id  # noqa: E402

#: The reader: SECRET in the unit that owns everything here, so it may read `p`, `q` and `L`.
READER = Principal(id="reader-l28c", clearance="SECRET", org_unit="verify")
#: A reader of the same case who may read `p` and `q` but not the SECRET `L`.
LOW = Principal(id="reader-l28c-official", clearance="OFFICIAL", org_unit="verify")
#: A reader who may read none of it, for a socket's projection.
PUBLIC_READER = Principal(id="reader-l28c-public", clearance="PUBLIC", org_unit="verify")
OFFICIAL = Handling(classification="OFFICIAL", handling_code="P", originator="verify", owning_unit="verify")
SECRET = OFFICIAL.model_copy(update={"classification": "SECRET"})


def _provenance(state: ProvenanceState) -> Provenance:
    return Provenance(state=state, first_seen=T0, extracted_by=None if state is ProvenanceState.ASSERTED else "t",
                      sources=[SourceRef(document_id="t", locator="r", excerpt_hash="")])  # fmt: skip


def _person(name: str, state: ProvenanceState = ProvenanceState.ASSERTED, node_type: str = "Person",
            **properties: Any) -> NodeWrite:  # fmt: skip
    key = "name" if node_type == "Location" else "family_name"
    return NodeWrite(id=new_node_id(), type=node_type, properties={key: name, **properties},
                     provenance=_provenance(state), handling=OFFICIAL, created_by="t", created_at=T0)  # fmt: skip


async def _cited_link(stores: dict[str, Any], graph: Any, case: str, *, p_state: ProvenanceState,
                      p_type: str = "Person", link_type: str = "ASSOCIATE_OF", link_handling: Handling = SECRET,
                      alert_node: str | None = None) -> tuple[str, str, Alert]:  # fmt: skip
    """`p` (in `p_state`), `q`, the link `L` from `p` to `q`, and an alert citing `L` and `q`."""
    tag = new_id()
    p_write = _person(f"P {tag}", p_state, p_type)
    q_write = _person(f"Q {tag}", node_type=p_type)
    tx = await graph.begin_transaction()
    p, q = await graph.upsert_nodes([p_write, q_write], tx)
    (link,) = await graph.upsert_edges([EdgeWrite(
        id=new_edge_id(), type=link_type, source=p, target=q, provenance=_provenance(ProvenanceState.ASSERTED),
        handling=link_handling, created_by="t", created_at=T0)], tx)  # fmt: skip
    await graph.commit_transaction(tx)
    alert = Alert(id=new_id(), rule_id=f"typology:{new_id()}", owner_id=ANALYST.id, mode=AlertMode.FULL,
                  referent_node_ids=[q], edge_ids=[link], investigation_id=case, created_at=T0,
                  typology="structuring", words=f"A finding over {tag}", severity="medium",
                  alert_node_id=alert_node)  # fmt: skip
    # No raiser's handlings recorded: what each case proves is the refusal by the link's own
    # marking, which a recorded SECRET read would also give for an alert with no node (ADR-109
    # Amendment 12's interim ruling (b)), so each case's red would no longer show the link's.
    await stores["alerts"].save(alert)
    return p, link, alert


async def _still_listed(stores: dict[str, Any], graph: Any, analytics: Any, case: str, alert: Alert,
                        link: str) -> None:  # fmt: skip
    """The alert is listed for the reader, citing the newest revision of `link` the graph holds; it
    is not given to the case's OFFICIAL reader, who may not read that revision, nor to the cleared
    reader in another case."""
    from services.api import alert_queue

    async def listed_for(reader: Principal, in_case: str) -> dict[str, Alert]:
        return {q.alert.id: q.alert for q in await alert_queue.queue(stores["alerts"], graph, analytics, in_case, reader)}

    listed = await listed_for(READER, case)
    assert alert.id in listed, "the alert citing the replaced link is withheld from its reader"
    (now,) = listed[alert.id].edge_ids
    assert now != link and (await graph.stored_link_states([now]))[now].superseded_by is None
    assert (await graph.stored_link_states([link]))[link].superseded_by is not None
    assert alert.id not in await listed_for(LOW, case), "a reader who may not read the new revision is given it"
    assert alert.id not in await listed_for(READER, f"case-{new_id()}"), "a reader of another case is given it"


class _Judgements:
    """No judgement cites anything here (`flag_judgements_citing_superseded_node` reads this)."""

    async def list_citing(self, node_id: str) -> list[Any]:
        return []


class _WorkingSets:
    """The routes purge the moved alerts' re-marked nodes; nothing is re-marked here. Shaped as
    `WorkingSetService` answers: the cases changed, and the client they are published on."""

    publisher = None

    def __init__(self) -> None:
        self.removed: list[Any] = []

    async def remove_reverted(self, nodes: Any, links: Any) -> list[Any]:
        self.removed.append((list(nodes), list(links)))
        return []


@pytest.mark.parametrize("route", ["confirm", "retract"])
async def test_an_alert_citing_a_link_a_routes_correction_clones_stays_listed(
    stores: dict[str, Any], analytics: Any, route: str
) -> None:
    """`confirm_node` and `retract_node` through their routes (`app.py`): each supersedes `p`, so
    `L` is cloned onto the new revision. Red with the route's `on_link_cloned` removed."""
    from services.api import app as conduit

    case = f"case-{new_id()}"
    state = ProvenanceState.INFERRED if route == "confirm" else ProvenanceState.ASSERTED
    handler = conduit.confirm_node_route if route == "confirm" else conduit.retract_node_route
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, link, alert = await _cited_link(stores, graph, case, p_state=state)
        await handler(investigation=None, node_id=p, principal=READER, graph=graph, audit=stores["audit"],
                      judgements=_Judgements(), alerts_store=stores["alerts"], working_set=_WorkingSets())  # type: ignore[arg-type]  # fmt: skip
        await _still_listed(stores, graph, analytics, case, alert, link)


async def test_an_alert_citing_a_link_the_closes_confirm_clones_stays_listed(
    stores: dict[str, Any], analytics: Any
) -> None:
    """The close's confirm (`alert_queue._close`): a true positive confirms the closed alert's
    inferred node, here `p`, cloning `L`, which a second alert cites. Red with the close's
    `on_link_cloned` removed."""
    from services.api import alert_queue

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, link, citing = await _cited_link(stores, graph, case, p_state=ProvenanceState.INFERRED)
        closed = Alert(id=new_id(), rule_id=f"typology:{new_id()}", owner_id=ANALYST.id, mode=AlertMode.FULL,
                       referent_node_ids=[], edge_ids=[], investigation_id=case, created_at=T0,
                       typology="structuring", words="The closed finding", severity="medium",
                       alert_node_id=p)  # fmt: skip
        await stores["alerts"].save(closed, handlings=[OFFICIAL])
        await alert_queue.dispose(stores["alerts"], graph, analytics, case, closed.id, READER,
                                  disposition="true_positive", reason="checked")  # fmt: skip
        await _still_listed(stores, graph, analytics, case, citing, link)


@pytest.mark.parametrize("path", ["submit", "job"])
async def test_an_alert_citing_a_link_supersede_py_clones_stays_listed(
    stores: dict[str, Any], analytics: Any, path: str
) -> None:
    """`supersede.py`'s synchronous path and its worker job: the caller (the worker) commits the
    transaction, and the next read settles the record. Red with that path's journal removed."""
    from services.api.supersede import run_supersede_node_job, submit_supersede_node

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, link, alert = await _cited_link(stores, graph, case, p_state=ProvenanceState.INFERRED)
        replacement = _person(f"P corrected {new_id()}")
        tx = await graph.begin_transaction()
        if path == "submit":
            done = await submit_supersede_node(p, replacement, tx, graph=graph, principal=READER, jobs=None,  # type: ignore[arg-type]
                                               degree_threshold=1_000, alerts=stores["alerts"])  # fmt: skip
            assert done.mode == "sync"
        else:
            await run_supersede_node_job({"node_id": p, "replacement": replacement.model_dump(mode="json")},
                                         graph=graph, tx=tx, alerts=stores["alerts"])  # fmt: skip
        await graph.commit_transaction(tx)
        await _still_listed(stores, graph, analytics, case, alert, link)


async def test_an_alert_citing_a_link_the_pipelines_online_point_clones_stays_listed(
    stores: dict[str, Any], analytics: Any
) -> None:
    """`pipeline_run`'s enrich stage: an online geocode supersedes the mention `p` (a Location the
    run's branch created) with its point, cloning `L`. Red with the stage's `on_link_cloned`
    removed from `_persist_online_point`."""
    from services.api.pipeline_run import _run_enrich_stage

    from schemas.ingest import BranchRunReport, LoadReport, PipelineGraph
    from tests.ingest.test_studio_run_geometries import RecordingAnalytics

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, link, alert = await _cited_link(stores, graph, case, p_state=ProvenanceState.ASSERTED,
                                           p_type="Location", link_type="ADJOINS")  # fmt: skip
        pipeline = PipelineGraph.model_validate({
            "nodes": [{"id": "src", "kind": "source", "label": "Places"},
                      {"id": "enrich", "kind": "enrich", "label": "Geocode",
                       "config": {"geocoder": "online_allowlist"}}],
            "edges": [{"source": "src", "target": "enrich"}]})  # fmt: skip
        branch = BranchRunReport(source_id="src", source_label="Places",
                                 report=LoadReport(load_id="l", recipe_id="r", recipe_version=1,
                                                   created_node_ids=[p]))  # fmt: skip

        async def provider(name: str) -> tuple[float, float] | None:
            return (-1.8984, 52.4778)

        stage, _ = await _run_enrich_stage(pipeline.nodes[1], pipeline=pipeline, branches=[branch], graph=graph,
                                           principal=READER, scheme=SCHEME, analytics=RecordingAnalytics(),  # type: ignore[arg-type]
                                           online_geocode=provider, alerts=stores["alerts"])  # fmt: skip
        assert stage.matched_online == 1, stage
        await _still_listed(stores, graph, analytics, case, alert, link)


async def test_an_alert_citing_a_split_a_resolution_run_annotates_stays_listed(
    stores: dict[str, Any], analytics: Any
) -> None:
    """`same_as_writer.record_conflicts` through the resolution run (`trigger.py`): two records of
    one person an analyst split (`NOT_SAME_AS`) are matched again, so the split is superseded with
    the conflict noted on it; an alert cites the split. The worker commits; the next read settles.
    Red with the run's `on_link_replaced` removed."""
    from services.resolve.trigger import run_resolution_for_entity_type

    async def no_layers() -> set[str]:
        return set()

    case = f"case-{new_id()}"
    tag = new_id()
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        twins = [NodeWrite(id=new_node_id(), type="Person", provenance=_provenance(ProvenanceState.ASSERTED),
                           properties={"family_name": f"Split{tag}", "given_names": "Dana", "date_of_birth": "1980-01-01"},
                           handling=OFFICIAL, created_by="t", created_at=T0) for _ in range(2)]  # fmt: skip
        tx = await graph.begin_transaction()
        c, d = await graph.upsert_nodes(twins, tx)
        (split,) = await graph.upsert_edges([EdgeWrite(
            id=new_edge_id(), type="NOT_SAME_AS", source=c, target=d, provenance=_provenance(ProvenanceState.ASSERTED),
            handling=SECRET, created_by="t", created_at=datetime.now(UTC))], tx)  # fmt: skip
        await graph.commit_transaction(tx)
        alert = Alert(id=new_id(), rule_id=f"typology:{new_id()}", owner_id=ANALYST.id, mode=AlertMode.FULL,
                      referent_node_ids=[c, d], edge_ids=[split], investigation_id=case, created_at=T0,
                      typology="structuring", words="Over a split", severity="medium")  # fmt: skip
        await stores["alerts"].save(alert, handlings=[OFFICIAL, SECRET])
        tx = await graph.begin_transaction()
        result = await run_resolution_for_entity_type("Person", graph=graph, tx=tx, ontology=ONTOLOGY, scheme=SCHEME,
                                                      analyst_layers=no_layers, alerts=stores["alerts"])  # fmt: skip
        await graph.commit_transaction(tx)
        assert result.conflicts_recorded >= 1
        await _still_listed(stores, graph, analytics, case, alert, split)


# ---- the purge published to connected canvases (Amendment 10 point 6's second gap) ---------------


async def test_a_purge_of_a_re_marked_alert_node_is_published_to_the_cases_canvases(
    stores: dict[str, Any], analytics: Any
) -> None:
    """An analyst raises a cited link to SECRET through the link change route's service; the alert
    follows it and its node is re-marked, so the OFFICIAL copy leaves the case's working set. The
    removal is published on the case's channel at once (`notify.publish_delta`), naming that node,
    so a connected canvas drops it now rather than at its next resynchronisation. Red with the
    purge's publish removed: nothing reached the channel."""
    import json

    from services.api.link_changes import LinkChangeRequest, LinkChangeService
    from services.api.notify import notify_channel
    from services.api.working_set.service import WorkingSetService

    from tests.ingest.test_typology_rules import SECRET_LOADER, _case_alerts, _raised
    from tests.services.api.test_link_changes import InMemoryChanges, MovedNotes
    from tests.services.api.working_set.fakes import FakeWorkingSetStore

    case = f"case-{new_id()}"
    valkey = stores["valkey"]
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        await _raised(stores, graph, analytics, case, "PB")
        (alert,) = await _case_alerts(stores, ANALYST, case)
        (link,) = await graph.get_edges(alert.edge_ids, ANALYST)
        working = FakeWorkingSetStore()
        await working.add_nodes(case, await graph.get_nodes(alert.referent_node_ids, ANALYST))
        await working.add_edges(case, [link])
        await working.add_nodes(case, [await graph.get_node(alert.alert_node_id, ANALYST)])  # type: ignore[arg-type, list-item]
        service = LinkChangeService(InMemoryChanges(), WorkingSetService(graph, working, SCHEME, valkey=valkey),
                                    graph, ONTOLOGY, MovedNotes(), scheme=SCHEME, alerts=stores["alerts"])  # fmt: skip
        pubsub = valkey.pubsub()
        await pubsub.subscribe(notify_channel(case))
        try:
            await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            secret = link.handling.model_copy(update={"classification": "SECRET"})
            await service.change(case, link.id, SECRET_LOADER, LinkChangeRequest(reason="SECRET", handling=secret))
            assert alert.alert_node_id not in await working.node_ids(case), "the copy was purged"
            message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=5.0)
        finally:
            await pubsub.unsubscribe(notify_channel(case))
            await pubsub.aclose()
        assert message is not None, "the purge reached no connected canvas"
        delta = json.loads(message["data"])
        assert delta["op"] == "remove" and alert.alert_node_id in delta["node_ids"], delta
        # What each socket sends its reader is projected from the published record
        # (`_forward_notifications` calls `project_delta`): the OFFICIAL reader who held the copy is
        # told to drop it; a reader who may not read the node is sent nothing that names it.
        from services.api.working_set.models import DeltaRemove

        published = DeltaRemove.model_validate_json(message["data"])
        sockets = WorkingSetService(graph, working, SCHEME)
        assert alert.alert_node_id in sockets.project_delta(published, LOW).node_ids
        assert sockets.project_delta(published, PUBLIC_READER).node_ids == []


# ---- the review's round 1: a raised correction, a writer held open, a busy lock pool ---------------


async def test_a_correction_raising_the_node_above_its_link_withholds_the_alert_below_and_re_marks_its_node(
    stores: dict[str, Any], analytics: Any
) -> None:
    """`supersede.py`'s job corrects `p` to SECRET: `L`'s clone keeps `L`'s OFFICIAL marking but now
    ends at a SECRET node, so the case's OFFICIAL reader, who was listed the alert, is refused it
    (a link comes back only with both ends readable), and the alert's own node, OFFICIAL, is
    re-marked to SECRET, so its words are not read through the node either (ADR-109 Amendment 10's
    re-mark, which now counts a cited link's ends). Red with the ends left out of the re-mark: the
    node stayed OFFICIAL, readable by the OFFICIAL reader."""
    from services.api import alert_queue
    from services.api.supersede import run_supersede_node_job

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        tx = await graph.begin_transaction()
        (node,) = await graph.upsert_nodes([_person(f"Alert node {new_id()}")], tx)
        await graph.commit_transaction(tx)
        p, link, alert = await _cited_link(stores, graph, case, p_state=ProvenanceState.INFERRED,
                                           link_handling=OFFICIAL, alert_node=node)  # fmt: skip

        async def listed(reader: Principal) -> dict[str, Alert]:
            return {q.alert.id: q.alert for q in await alert_queue.queue(stores["alerts"], graph, analytics, case, reader)}

        assert alert.id in await listed(LOW), "before the correction the OFFICIAL reader is listed it"
        raised = _person(f"P raised {new_id()}").model_copy(update={"handling": SECRET})
        tx = await graph.begin_transaction()
        await run_supersede_node_job({"node_id": p, "replacement": raised.model_dump(mode="json")},
                                     graph=graph, tx=tx, alerts=stores["alerts"])  # fmt: skip
        await graph.commit_transaction(tx)
        row = (await listed(READER))[alert.id]
        assert row.edge_ids != [link]
        assert alert.id not in await listed(LOW)
        assert row.alert_node_id != node, "the alert's node was re-marked into a revision"
        revision = await graph.get_node(row.alert_node_id, READER)  # type: ignore[arg-type]
        assert revision is not None and revision.handling.classification == "SECRET"
        for node_id in (node, row.alert_node_id):
            assert await graph.get_node(node_id, LOW) is None  # type: ignore[arg-type]


class _HeldOpen:
    """The graph, with each `supersede_node` held open past the store's stale limit after it
    returns: its writer is still writing (the rest of a long enrich stage, a long resolution run)
    while another reader's read settles every record (`settle_pending`)."""

    def __init__(self, graph: Any, alerts: Any, hold: float) -> None:
        self._graph, self._alerts, self._hold = graph, alerts, hold

    def __getattr__(self, name: str) -> Any:
        return getattr(self._graph, name)

    async def supersede_node(self, *args: Any, **kwargs: Any) -> Any:
        new = await self._graph.supersede_node(*args, **kwargs)
        await asyncio.sleep(self._hold)
        await self._alerts.settle_pending(self._graph)  # another reader, while this writer writes
        return new


@pytest.mark.parametrize("path", ["job", "enrich"])
async def test_a_record_whose_writer_is_still_writing_past_the_stale_limit_is_kept(
    stores: dict[str, Any], analytics: Any, path: str
) -> None:
    """The review's item 3. A writer still writing past `STALE_REPOINT_AFTER` (here two seconds)
    keeps its record live (`AlertStore.keep_alive`), so another reader's settle does not drop it as
    a write that never committed; the write then commits and the alert follows its link. For a
    writer whose transaction the worker commits (`supersede.py`'s job) and for one that commits its
    own (the enrich stage). Red with the record not kept live: the settle dropped it, and the
    alert was withheld for good once the write committed."""
    from services.api.pipeline_run import _run_enrich_stage
    from services.api.supersede import run_supersede_node_job

    from schemas.ingest import BranchRunReport, LoadReport, PipelineGraph
    from tests.ingest.test_studio_run_geometries import RecordingAnalytics

    alerts = stores["alerts"]
    alerts.stale_after, alerts.keep_alive_every = timedelta(seconds=2), timedelta(seconds=0.3)
    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        held = _HeldOpen(graph, alerts, hold=3.0)
        if path == "job":
            p, link, alert = await _cited_link(stores, graph, case, p_state=ProvenanceState.INFERRED)
            tx = await graph.begin_transaction()
            await run_supersede_node_job({"node_id": p, "replacement": _person(f"P {new_id()}").model_dump(mode="json")},
                                         graph=held, tx=tx, alerts=alerts)  # fmt: skip
            await graph.commit_transaction(tx)
        else:
            p, link, alert = await _cited_link(stores, graph, case, p_state=ProvenanceState.ASSERTED,
                                               p_type="Location", link_type="ADJOINS")  # fmt: skip
            pipeline = PipelineGraph.model_validate({
                "nodes": [{"id": "src", "kind": "source", "label": "Places"},
                          {"id": "enrich", "kind": "enrich", "label": "Geocode", "config": {"geocoder": "online_allowlist"}}],
                "edges": [{"source": "src", "target": "enrich"}]})  # fmt: skip
            branch = BranchRunReport(source_id="src", source_label="Places", report=LoadReport(
                load_id="l", recipe_id="r", recipe_version=1, created_node_ids=[p]))  # fmt: skip

            async def provider(name: str) -> tuple[float, float] | None:
                return (-1.8984, 52.4778)

            await _run_enrich_stage(pipeline.nodes[1], pipeline=pipeline, branches=[branch], graph=held, principal=READER,
                                    scheme=SCHEME, analytics=RecordingAnalytics(), online_geocode=provider,  # type: ignore[arg-type]
                                    alerts=alerts)  # fmt: skip
        await _still_listed(stores, graph, analytics, case, alert, link)


async def test_a_read_stops_settling_at_the_first_busy_lock_pool(stores: dict[str, Any]) -> None:
    """The review's item 4 (D10). Every lock connection is held elsewhere and four records wait: the
    read waits `lock_wait` once and leaves them all for a later read, rather than once per record.
    Red with the read going on to the next record: it waited four times."""
    import time

    alerts = stores["alerts"]
    alerts.lock_wait = 0.5
    records = [await _record(stores) for _ in range(4)]
    for record in records:
        await alerts._add_to_record(record, links=[(f"edge-{new_id()}", f"edge-{new_id()}", "ASSOCIATE_OF")])
    held = [await alerts._lock_pool.acquire() for _ in range(alerts._lock_pool.get_max_size())]
    try:
        started = time.monotonic()
        await asyncio.wait_for(alerts.settle_pending(None), BOUND)  # type: ignore[arg-type]
        waited = time.monotonic() - started
    finally:
        for conn in held:
            await alerts._lock_pool.release(conn)
    assert waited < 1.25, f"the read waited {waited:.2f} s: once per record, not once"


async def test_a_cancelled_outside_commit_writer_stops_keeping_its_record_and_closes_it(
    stores: dict[str, Any],
) -> None:
    """The review's round 2, item 2. A writer whose transaction the worker commits is cancelled
    after recording a pair (a worker shut down mid-job): its commit is never sent, so its record
    is closed and its keep-alive stopped, rather than marked live for good and paid for by every
    read. Red with the journal leaving only on an `Exception`: the cancellation skipped it, the
    keep-alive went on beating and the record stayed."""
    from services.api.alerts import journal_outside_commit

    alerts = stores["alerts"]
    alerts.keep_alive_every = timedelta(seconds=0.2)
    seen: dict[str, Any] = {}
    recorded = asyncio.Event()

    async def writer() -> None:
        async with journal_outside_commit(alerts) as journal:
            assert journal is not None
            await journal(f"edge-{new_id()}", f"edge-{new_id()}", "ASSOCIATE_OF")
            seen["journal"] = journal
            recorded.set()
            await asyncio.sleep(BOUND)

    task = asyncio.create_task(writer())
    await asyncio.wait_for(recorded.wait(), BOUND)
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)
    journal = seen["journal"]
    await asyncio.sleep(0.5)  # a beat that would still be running has had its turn
    assert journal._alive.done(), "the keep-alive outlived its writer"
    async with alerts._pool.acquire() as conn:
        left = await conn.fetchval("SELECT count(*) FROM alert_repoint_records WHERE id = $1", journal.record_id)
    assert left == 0, "the cancelled writer's record was left"


# ---- L2.8d: a corrected node an alert names (ADR-109 Amendment 12) ------------------------------
#
# Each case writes a node `p`, SECRET, and an alert naming `p` among its referents (no link: a
# corrected node with no links must be followed too, which is why the writer records the node
# itself). Then the caller corrects `p`. The alert stays listed for the reader who may read the
# new revision, naming that revision. Red with that caller's record of the node removed, or with
# the settle's rename of referents removed: the alert went on naming `p`, which no read returns,
# and was withheld from every reader for good. The case's OFFICIAL reader, who may not read the
# SECRET revision, is still refused (red with the revision written at OFFICIAL), and the cleared
# reader of another case is never given it (red with the queue's case scope made true).


async def _named_node(stores: dict[str, Any], graph: Any, case: str, *, p_state: ProvenanceState,
                      p_type: str = "Person", handling: Handling = SECRET,
                      alert_node: str | None = None) -> tuple[str, Alert]:  # fmt: skip
    """`p` (in `p_state`, at `handling`) and an alert naming it."""
    tag = new_id()
    p_write = _person(f"N {tag}", p_state, p_type).model_copy(update={"handling": handling})
    tx = await graph.begin_transaction()
    (p,) = await graph.upsert_nodes([p_write], tx)
    await graph.commit_transaction(tx)
    alert = Alert(id=new_id(), rule_id=f"typology:{new_id()}", owner_id=ANALYST.id, mode=AlertMode.FULL,
                  referent_node_ids=[p], edge_ids=[], investigation_id=case, created_at=T0,
                  typology="structuring", words=f"A finding naming {tag}", severity="medium",
                  alert_node_id=alert_node)  # fmt: skip
    await stores["alerts"].save(alert)
    return p, alert


async def _still_named(stores: dict[str, Any], graph: Any, analytics: Any, case: str, alert: Alert,
                       node: str) -> None:  # fmt: skip
    """The alert is listed for the reader, naming the newest revision of `node` the graph holds; it
    is not given to the case's OFFICIAL reader, who may not read that revision, nor to the cleared
    reader in another case."""
    from services.api import alert_queue

    async def listed_for(reader: Principal, in_case: str) -> dict[str, Alert]:
        return {q.alert.id: q.alert for q in await alert_queue.queue(stores["alerts"], graph, analytics, in_case, reader)}

    listed = await listed_for(READER, case)
    assert alert.id in listed, "the alert naming the corrected node is withheld from its reader"
    (now,) = listed[alert.id].referent_node_ids
    states = await graph.stored_writes([node, now])
    assert now != node and states[node].superseded and not states[now].superseded
    assert alert.id not in await listed_for(LOW, case), "a reader who may not read the new revision is given it"
    assert alert.id not in await listed_for(READER, f"case-{new_id()}"), "a reader of another case is given it"


@pytest.mark.parametrize("route", ["confirm", "retract"])
async def test_an_alert_naming_a_node_a_route_corrects_stays_listed(
    stores: dict[str, Any], analytics: Any, route: str
) -> None:
    """`confirm_node` and `retract_node` through their routes (`app.py`). Red with the route's
    `superseding=` removed."""
    from services.api import app as conduit

    case = f"case-{new_id()}"
    state = ProvenanceState.INFERRED if route == "confirm" else ProvenanceState.ASSERTED
    handler = conduit.confirm_node_route if route == "confirm" else conduit.retract_node_route
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, alert = await _named_node(stores, graph, case, p_state=state)
        await handler(investigation=None, node_id=p, principal=READER, graph=graph, audit=stores["audit"],
                      judgements=_Judgements(), alerts_store=stores["alerts"], working_set=_WorkingSets())  # type: ignore[arg-type]  # fmt: skip
        await _still_named(stores, graph, analytics, case, alert, p)


async def test_an_alert_naming_the_node_a_close_confirms_stays_listed(
    stores: dict[str, Any], analytics: Any
) -> None:
    """The close's confirm (`alert_queue._close`): a true positive confirms the closed alert's
    inferred node `p`, which a second alert names. The close records `p` as its alert's own node
    (`record_node`), and the settle renames it wherever an alert names it. Red with the close's
    `record_node` removed."""
    from services.api import alert_queue

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, naming = await _named_node(stores, graph, case, p_state=ProvenanceState.INFERRED)
        closed = Alert(id=new_id(), rule_id=f"typology:{new_id()}", owner_id=ANALYST.id, mode=AlertMode.FULL,
                       referent_node_ids=[], edge_ids=[], investigation_id=case, created_at=T0,
                       typology="structuring", words="The closed finding", severity="medium",
                       alert_node_id=p)  # fmt: skip
        await stores["alerts"].save(closed)
        await alert_queue.dispose(stores["alerts"], graph, analytics, case, closed.id, READER,
                                  disposition="true_positive", reason="checked")  # fmt: skip
        await _still_named(stores, graph, analytics, case, naming, p)


@pytest.mark.parametrize("path", ["submit", "job"])
async def test_an_alert_naming_a_node_supersede_py_corrects_stays_listed(
    stores: dict[str, Any], analytics: Any, path: str
) -> None:
    """`supersede.py`'s synchronous path and its worker job: the worker commits, and the next read
    settles. Red with that path's `journal.superseded` removed."""
    from services.api.supersede import run_supersede_node_job, submit_supersede_node

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, alert = await _named_node(stores, graph, case, p_state=ProvenanceState.INFERRED)
        replacement = _person(f"N corrected {new_id()}").model_copy(update={"handling": SECRET})
        tx = await graph.begin_transaction()
        if path == "submit":
            done = await submit_supersede_node(p, replacement, tx, graph=graph, principal=READER, jobs=None,  # type: ignore[arg-type]
                                               degree_threshold=1_000, alerts=stores["alerts"])  # fmt: skip
            assert done.mode == "sync"
        else:
            await run_supersede_node_job({"node_id": p, "replacement": replacement.model_dump(mode="json")},
                                         graph=graph, tx=tx, alerts=stores["alerts"])  # fmt: skip
        await graph.commit_transaction(tx)
        await _still_named(stores, graph, analytics, case, alert, p)


def _enrich_pipeline(p: str) -> tuple[Any, Any]:
    from schemas.ingest import BranchRunReport, LoadReport, PipelineGraph

    pipeline = PipelineGraph.model_validate({
        "nodes": [{"id": "src", "kind": "source", "label": "Places"},
                  {"id": "enrich", "kind": "enrich", "label": "Geocode", "config": {"geocoder": "online_allowlist"}}],
        "edges": [{"source": "src", "target": "enrich"}]})  # fmt: skip
    branch = BranchRunReport(source_id="src", source_label="Places", report=LoadReport(
        load_id="l", recipe_id="r", recipe_version=1, created_node_ids=[p]))  # fmt: skip
    return pipeline, branch


async def test_an_alert_naming_the_mention_the_pipelines_online_point_corrects_stays_listed(
    stores: dict[str, Any], analytics: Any
) -> None:
    """`pipeline_run`'s enrich stage: an online geocode supersedes the mention `p` with its point.
    Red with `_persist_online_point`'s `superseded` removed."""
    from services.api.pipeline_run import _run_enrich_stage

    from tests.ingest.test_studio_run_geometries import RecordingAnalytics

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, alert = await _named_node(stores, graph, case, p_state=ProvenanceState.ASSERTED, p_type="Location")
        pipeline, branch = _enrich_pipeline(p)

        async def provider(name: str) -> tuple[float, float] | None:
            return (-1.8984, 52.4778)

        stage, _ = await _run_enrich_stage(pipeline.nodes[1], pipeline=pipeline, branches=[branch], graph=graph,
                                           principal=READER, scheme=SCHEME, analytics=RecordingAnalytics(),  # type: ignore[arg-type]
                                           online_geocode=provider, alerts=stores["alerts"])  # fmt: skip
        assert stage.matched_online == 1, stage
        await _still_named(stores, graph, analytics, case, alert, p)


async def test_a_correction_raising_a_named_node_withholds_the_alert_below_and_re_marks_its_node(
    stores: dict[str, Any], analytics: Any
) -> None:
    """`supersede.py`'s job corrects `p`, OFFICIAL, to SECRET. The alert naming it is now refused to
    the case's OFFICIAL reader, who was listed it, and its own node, OFFICIAL, is re-marked to
    SECRET, so its words are not read through the node either (Amendment 12, as Amendment 11 point
    4 re-marks over a cited link's ends). Red with the referents left out of the re-mark's search:
    the node stayed OFFICIAL, readable by the OFFICIAL reader."""
    from services.api import alert_queue
    from services.api.supersede import run_supersede_node_job

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        tx = await graph.begin_transaction()
        (node,) = await graph.upsert_nodes([_person(f"Alert node {new_id()}")], tx)
        await graph.commit_transaction(tx)
        p, alert = await _named_node(stores, graph, case, p_state=ProvenanceState.INFERRED, handling=OFFICIAL,
                                     alert_node=node)  # fmt: skip

        async def listed(reader: Principal) -> dict[str, Alert]:
            return {q.alert.id: q.alert for q in await alert_queue.queue(stores["alerts"], graph, analytics, case, reader)}

        assert alert.id in await listed(LOW), "before the correction the OFFICIAL reader is listed it"
        raised = _person(f"N raised {new_id()}").model_copy(update={"handling": SECRET})
        tx = await graph.begin_transaction()
        await run_supersede_node_job({"node_id": p, "replacement": raised.model_dump(mode="json")},
                                     graph=graph, tx=tx, alerts=stores["alerts"])  # fmt: skip
        await graph.commit_transaction(tx)
        row = (await listed(READER))[alert.id]
        assert row.referent_node_ids != [p]
        assert alert.id not in await listed(LOW)
        assert row.alert_node_id != node, "the alert's node was re-marked into a revision"
        revision = await graph.get_node(row.alert_node_id, READER)  # type: ignore[arg-type]
        assert revision is not None and revision.handling.classification == "SECRET"
        for node_id in (node, row.alert_node_id):
            assert await graph.get_node(node_id, LOW) is None  # type: ignore[arg-type]


# ---- L2.8c's carries (ADR-109 Amendment 12) ------------------------------------------------------


class _CountsAtCommit:
    """The graph, counting the journal's open records as each transaction commits."""

    def __init__(self, graph: Any, alerts: Any) -> None:
        self._graph, self._alerts = graph, alerts
        self.at_commit: list[int] = []

    def __getattr__(self, name: str) -> Any:
        return getattr(self._graph, name)

    async def commit_transaction(self, tx: Any) -> None:
        async with self._alerts._pool.acquire() as conn:
            self.at_commit.append(await conn.fetchval("SELECT count(*) FROM alert_repoint_records"))
        await self._graph.commit_transaction(tx)


async def test_an_enrich_stage_that_writes_no_point_opens_no_record(stores: dict[str, Any]) -> None:
    """Carry (f). The enrich stage runs inside the journal, but its geocoder finds no point, so it
    supersedes nothing: no record is opened, so no read pays for one and no keep-alive beats for it.
    Red with the record opened before the write: one stood open at the stage's commit."""
    from services.api.pipeline_run import _run_enrich_stage

    from tests.ingest.test_studio_run_geometries import RecordingAnalytics

    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, _ = await _named_node(stores, graph, f"case-{new_id()}", p_state=ProvenanceState.ASSERTED, p_type="Location")
        pipeline, branch = _enrich_pipeline(p)
        counted = _CountsAtCommit(graph, stores["alerts"])
        async with stores["alerts"]._pool.acquire() as conn:
            before = await conn.fetchval("SELECT count(*) FROM alert_repoint_records")

        async def nowhere(name: str) -> tuple[float, float] | None:
            return None

        stage, _ = await _run_enrich_stage(pipeline.nodes[1], pipeline=pipeline, branches=[branch], graph=counted,
                                           principal=READER, scheme=SCHEME, analytics=RecordingAnalytics(),  # type: ignore[arg-type]
                                           online_geocode=nowhere, alerts=stores["alerts"])  # fmt: skip
        assert stage.matched_online == 0 and stage.unmatched == 1, stage
        assert counted.at_commit == [before], "a record stood open for a write that wrote nothing"


async def test_an_alert_node_carries_only_its_alerted_on_links_which_no_alert_cites(
    stores: dict[str, Any], analytics: Any
) -> None:
    """Carry (b). Amendment 11 point 3 exempts `remark_alerts`' supersede of an alert's own node from
    the journal because that node carries only `ALERTED_ON` links, which no alert cites. The
    ontology does not guarantee it (`MENTIONED_IN` runs from any type, `Alert` included): the rule's
    writer (`write_alert_node`) does. An alert raised through the real rule gate: every live link
    at its node is an `ALERTED_ON` from it, and no alert cites one. Red with the writer also linking
    the node to a document by `MENTIONED_IN`."""
    from tests.ingest.test_typology_rules import _case_alerts, _raised

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        await _raised(stores, graph, analytics, case, "AO")
        (alert,) = await _case_alerts(stores, ANALYST, case)
        assert alert.alert_node_id is not None
        touching = await graph.live_edges_touching([alert.alert_node_id])
        links = await graph.get_edges(sorted(touching), SECRET_READER)
        assert touching and len(links) == len(touching)
        assert {(e.type, e.source) for e in links} == {("ALERTED_ON", alert.alert_node_id)}
        async with stores["alerts"]._pool.acquire() as conn:
            citing = await conn.fetchval(
                "SELECT count(*) FROM alerts WHERE COALESCE(NULLIF(edge_ids, ''), '[]')::jsonb ?| $1::text[]",
                sorted(touching),
            )
        assert citing == 0


#: Cleared for everything a rule writes here, to read the alert node's links whatever their marking.
SECRET_READER = Principal(id="reader-l28d-secret", clearance="SECRET", org_unit="verify")


async def test_stores_starting_together_create_the_alert_tables_without_failing(stores: dict[str, Any]) -> None:
    """Carry (e). Every Conduit and worker replica runs the alert store's start-up DDL as it
    connects. Eight stores connect at once to an empty schema: each runs it under the DDL's own
    advisory lock, in turn, and none fails. Red with the lock removed: Postgres's `IF NOT EXISTS`
    is not safe against itself, and a store failed on the catalogue's unique index."""
    from services.api.alerts import AlertStore

    dsn = PostgresConfig.from_env().dsn
    schema = f"l28d_{new_id().replace('-', '')[:12].lower()}"
    admin = await asyncpg.connect(dsn)
    try:
        await admin.execute(f'CREATE SCHEMA "{schema}"')
        scoped = f"{dsn}{'&' if '?' in dsn else '?'}search_path={schema}"
        results = await asyncio.wait_for(
            asyncio.gather(*(AlertStore.connect(scoped) for _ in range(8)), return_exceptions=True), BOUND
        )
        failed = [r for r in results if isinstance(r, BaseException)]
        for store in results:
            if not isinstance(store, BaseException):
                await store.close()
        assert failed == [], failed
        tables = {r["table_name"] for r in await admin.fetch(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = $1", schema)}  # fmt: skip
        assert {"alerts", "alert_repoint_records"} <= tables, tables
    finally:
        await admin.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
        await admin.close()


# ---- L2.8d, its review: an alert's own node through a route, lowered markings, start-up, records --


async def test_an_alert_whose_own_node_a_route_confirms_stays_listed_and_its_old_copy_leaves(
    stores: dict[str, Any], analytics: Any
) -> None:
    """The review's item 1. An editor confirms an alert's own inferred node from the canvas
    (`confirm_node_route`): the route records it as the node it corrects, and the settle renames it
    wherever an alert names it, as its own node too, so the alert stays listed for its reader,
    is refused to the OFFICIAL reader of the SECRET revision, and the old node's copies leave the
    working sets. Red with a referent pair renaming referents alone: the alert went on naming the
    superseded node as its own and was withheld from every reader."""
    from services.api import alert_queue
    from services.api import app as conduit

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        tx = await graph.begin_transaction()
        (node,) = await graph.upsert_nodes(
            [_person(f"Alert node {new_id()}", ProvenanceState.INFERRED).model_copy(update={"handling": SECRET})], tx)  # fmt: skip
        await graph.commit_transaction(tx)
        alert = _alert(case, node=node)
        await stores["alerts"].save(alert)
        working = _WorkingSets()
        await conduit.confirm_node_route(investigation=None, node_id=node, principal=READER, graph=graph,
                                         audit=stores["audit"], judgements=_Judgements(),  # type: ignore[arg-type]
                                         alerts_store=stores["alerts"], working_set=working)  # type: ignore[arg-type]  # fmt: skip

        async def listed(reader: Principal, in_case: str = case) -> dict[str, Alert]:
            return {q.alert.id: q.alert for q in await alert_queue.queue(stores["alerts"], graph, analytics, in_case, reader)}

        rows = await listed(READER)
        assert alert.id in rows, "the alert whose own node was confirmed is withheld from its reader"
        now = rows[alert.id].alert_node_id
        assert now is not None and now != node and not (await graph.stored_writes([now]))[now].superseded
        assert alert.id not in await listed(LOW)
        assert alert.id not in await listed(READER, f"case-{new_id()}")
        assert any(node in nodes for nodes, _ in working.removed), "the old node's copies were purged"


async def _listed(stores: dict[str, Any], graph: Any, analytics: Any, case: str, reader: Principal) -> dict[str, Alert]:
    from services.api import alert_queue

    return {q.alert.id: q.alert for q in await alert_queue.queue(stores["alerts"], graph, analytics, case, reader)}


async def test_a_correction_lowering_a_named_node_never_lowers_who_reads_an_alert_with_a_node(
    stores: dict[str, Any], analytics: Any
) -> None:
    """The review's item 4, an alert with its own node. Its node is SECRET and so is the node it
    names; `supersede.py`'s job corrects the named node to OFFICIAL. The alert follows it, still
    listed for its reader, and is still refused to the case's OFFICIAL reader: a re-mark never
    lowers an alert's node (its own marking is among what it rests on). Red with the node's own
    marking left out of the re-mark: the node was lowered to OFFICIAL and the OFFICIAL reader
    was given the alert."""
    from services.api.supersede import run_supersede_node_job

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        tx = await graph.begin_transaction()
        (node,) = await graph.upsert_nodes([_person(f"Alert node {new_id()}").model_copy(update={"handling": SECRET})], tx)
        await graph.commit_transaction(tx)
        p, alert = await _named_node(stores, graph, case, p_state=ProvenanceState.INFERRED, alert_node=node)
        lowered = _person(f"N lowered {new_id()}")  # OFFICIAL
        tx = await graph.begin_transaction()
        await run_supersede_node_job({"node_id": p, "replacement": lowered.model_dump(mode="json")},
                                     graph=graph, tx=tx, alerts=stores["alerts"])  # fmt: skip
        await graph.commit_transaction(tx)
        row = (await _listed(stores, graph, analytics, case, READER))[alert.id]
        assert row.referent_node_ids != [p]
        assert alert.id not in await _listed(stores, graph, analytics, case, LOW), "the lowered correction lowered the alert"


async def _raised_without_node(stores: dict[str, Any], graph: Any, analytics: Any, case: str, *,
                               node_ids: list[str], edge_ids: list[str] | None = None) -> Alert:  # fmt: skip
    """An alert with no `Alert` node, raised through the rule gate's own row (`RuleGate._raise_row`,
    as `after_commit` raises one whose node was withheld): the queue row saved with the handlings
    its deployer read (`save(handlings=)`, `_rests_on`) and the audit's firing entry with its
    words. The deployer is SECRET in the unit, so it reads the SECRET evidence it rests on."""
    from services.api.rule_evaluation import Finding

    from tests.ingest.test_typology_rules import SECRET_LOADER, _gate, _structuring

    rule = await stores["rules"].create(SECRET_LOADER, case, _structuring("post_commit"))
    gate = _gate(stores, graph, analytics, [rule], case, loader=SECRET_LOADER)
    tag = new_id()
    finding = Finding(rule=rule, deployer=SECRET_LOADER, typology="structuring", subject=node_ids[0],
                      refs=(f"ref-{tag}",), words=f"Words written over SECRET {tag}",
                      node_ids=list(node_ids), edge_ids=list(edge_ids or []))  # fmt: skip
    alert = await gate._raise_row(finding, None)
    assert alert.alert_node_id is None
    return alert


async def _lowered_named_node(stores: dict[str, Any], graph: Any, analytics: Any, case: str) -> tuple[str, Alert]:
    """A SECRET node and an alert with no node naming it, raised through the gate; then
    `supersede.py`'s job corrects the node to OFFICIAL, and the alert follows it."""
    from services.api.supersede import run_supersede_node_job

    tx = await graph.begin_transaction()
    (p,) = await graph.upsert_nodes([_person(f"N {new_id()}", ProvenanceState.INFERRED).model_copy(update={"handling": SECRET})], tx)
    await graph.commit_transaction(tx)
    alert = await _raised_without_node(stores, graph, analytics, case, node_ids=[p])
    assert await stores["alerts"].handlings_of(alert.id) == [SECRET], "the raiser's read is SECRET"
    tx = await graph.begin_transaction()
    await run_supersede_node_job({"node_id": p, "replacement": _person(f"N lowered {new_id()}").model_dump(mode="json")},
                                 graph=graph, tx=tx, alerts=stores["alerts"])  # fmt: skip
    await graph.commit_transaction(tx)
    return p, alert


async def test_a_correction_lowering_a_named_node_admits_the_lower_reader_to_an_alert_with_no_node(
    stores: dict[str, Any], analytics: Any
) -> None:
    """The owner's ruling (a) of 8 November (ADR-109 Amendment 12 point 10). An alert with no node
    (raised through the rule gate, its raiser's read SECRET) names a SECRET node; `supersede.py`'s
    job corrects the node to OFFICIAL. The correction is the authorising act: the alert follows it
    and is listed to the case's OFFICIAL reader, whom the lower marking admits, as a lowered link's
    alert is. Red with the interim ruling (b) in `raiser_floor` (the raiser's read as a floor): the
    OFFICIAL reader was refused it."""
    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, alert = await _lowered_named_node(stores, graph, analytics, case)
        row = (await _listed(stores, graph, analytics, case, READER))[alert.id]
        assert row.referent_node_ids != [p]
        assert alert.id in await _listed(stores, graph, analytics, case, LOW), "the lower reader was refused"
        assert alert.id not in await _listed(stores, graph, analytics, f"case-{new_id()}", LOW)


async def test_the_queue_the_audit_and_a_pack_item_agree_on_a_lowered_no_node_alert(
    stores: dict[str, Any], analytics: Any
) -> None:
    """The owner's ruling (a), the orchestrator's one test for it: after a lowering correction, every
    path that tells an alert's words tells them to the same readers. The case's OFFICIAL reader is
    listed the alert, may explain it, is given its firing entry in the rule audit with its words,
    and may read a pack item made of it; so is the SECRET reader. Red with the interim ruling (b)
    in `raiser_floor`: every path refused the OFFICIAL reader together, which is what agreeing
    means."""
    from services.api import alert_queue
    from services.api.alerts import raiser_floor
    from services.api.packs import alert_item, item_visible
    from services.api.rule_holds import readable_rule_audit

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        _, alert = await _lowered_named_node(stores, graph, analytics, case)
        store = stores["alerts"]
        for reader in (READER, LOW):
            listed = alert.id in await _listed(stores, graph, analytics, case, reader)
            explained, events = await alert_queue.explain_with_evidence(store, graph, analytics, case,
                                                                        alert.id, reader)  # fmt: skip
            page = await readable_rule_audit(stores["audit"], graph, case, reader, analytics=analytics, rules=await stores["rules"].list_for_case(case, reader),
                                             alerts=store)  # fmt: skip
            fired = [e for e in page.entries if e.action == "rule_fired" and e.detail.get("alert_id") == alert.id]
            floor = raiser_floor(explained.alert, await store.handlings_of(alert.id))
            item = alert_item(explained, events, reader, SCHEME, raised_over=floor)
            assert listed, reader.id
            assert len(fired) == 1 and "Words written over SECRET" in str(fired[0].detail.get("words")), reader.id
            assert item_visible(item.handlings, reader, SCHEME), reader.id


async def test_a_change_lowering_a_cited_link_admits_the_lower_reader_to_an_alert_with_no_node(
    stores: dict[str, Any], analytics: Any
) -> None:
    """The same for a cited link (Amendment 10's lowered-link case, which the owner's ruling (a)
    keeps): an analyst lowers the SECRET link an alert with no node cites to OFFICIAL through the
    link change service. The alert follows the link and is listed to the case's OFFICIAL reader.
    Red with the interim ruling (b) in `raiser_floor`: the OFFICIAL reader was refused it."""
    from services.api.link_changes import LinkChangeRequest, LinkChangeService
    from services.api.working_set.service import WorkingSetService

    from tests.ingest.test_typology_rules import SECRET_LOADER
    from tests.services.api.test_link_changes import InMemoryChanges, MovedNotes
    from tests.services.api.working_set.fakes import FakeWorkingSetStore

    case = f"case-{new_id()}"
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, link, _ = await _cited_link(stores, graph, case, p_state=ProvenanceState.ASSERTED)
        (body,) = await graph.get_edges([link], READER)
        alert = await _raised_without_node(stores, graph, analytics, case, node_ids=[body.source, body.target],
                                           edge_ids=[link])  # fmt: skip
        assert SECRET in (await stores["alerts"].handlings_of(alert.id) or []), "the raiser read the SECRET link"
        working = FakeWorkingSetStore()  # the link change reads the link from the case's canvas
        await working.add_nodes(case, await graph.get_nodes([body.source, body.target], READER))
        await working.add_edges(case, [body])
        service = LinkChangeService(InMemoryChanges(), WorkingSetService(graph, working, SCHEME),
                                    graph, ONTOLOGY, MovedNotes(), scheme=SCHEME, alerts=stores["alerts"])  # fmt: skip
        await service.change(case, link, SECRET_LOADER, LinkChangeRequest(reason="lowered", handling=OFFICIAL, confirm_lower=True),
                             is_author=True)  # lowering needs Author access
        row = (await _listed(stores, graph, analytics, case, READER))[alert.id]
        assert row.edge_ids != [link]
        assert alert.id in await _listed(stores, graph, analytics, case, LOW), "the lower reader was refused"


async def test_alert_and_hotlist_stores_starting_together_create_their_tables_without_failing(
    stores: dict[str, Any],
) -> None:
    """The review's item 3. A Conduit replica connects its hotlist store just before its alert
    store, and both run the hotlists' start-up DDL; four of each connect at once to an empty
    schema, and none fails. Red with the hotlist store's DDL outside the shared lock: a store
    failed on the catalogue's unique index."""
    from services.api.alerts import AlertStore
    from services.api.hotlists import HotlistStore

    dsn = PostgresConfig.from_env().dsn
    schema = f"l28d_{new_id().replace('-', '')[:12].lower()}"
    admin = await asyncpg.connect(dsn)
    try:
        await admin.execute(f'CREATE SCHEMA "{schema}"')
        scoped = f"{dsn}{'&' if '?' in dsn else '?'}search_path={schema}"
        connects = [HotlistStore.connect(scoped) if i % 2 else AlertStore.connect(scoped) for i in range(8)]
        results = await asyncio.wait_for(asyncio.gather(*connects, return_exceptions=True), BOUND)
        failed = [r for r in results if isinstance(r, BaseException)]
        for store in results:
            if not isinstance(store, BaseException):
                await store.close()
        assert failed == [], failed
    finally:
        await admin.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
        await admin.close()


async def test_a_writer_that_has_recorded_nothing_holds_no_record(stores: dict[str, Any]) -> None:
    """The review's item 12, Amendment 12 point 3: inside `repointing`, before its first pair, a
    writer holds no record, so one that leaves by an exception having recorded nothing leaves
    none to settle or close. Red with the record opened before the write: one stood open."""
    alerts = stores["alerts"]

    async def count() -> int:
        async with alerts._pool.acquire() as conn:
            return int(await conn.fetchval("SELECT count(*) FROM alert_repoint_records"))

    before = await count()
    seen: list[int] = []
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        with pytest.raises(RuntimeError, match="refused"):
            async with alerts.repointing(graph) as repoint:
                seen.append(await count())
                assert repoint.id is None
                raise RuntimeError("the write was refused")
    assert seen == [before] and await count() == before


async def test_a_stale_record_whose_referent_landed_is_kept(stores: dict[str, Any]) -> None:
    """The review's item 12, Amendment 12 point 2: the stale check counts a record's referent
    pairs. A record past the stale limit whose referent's node the graph shows superseded (its
    write committed) is not dropped as a write that never happened, even where another of its
    pairs cannot be settled yet. Red with the referent pairs left out of the stale check: the
    record was dropped, and the alert naming the node with it."""
    from datetime import UTC, datetime

    alerts = stores["alerts"]
    async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
        p, _ = await _named_node(stores, graph, f"case-{new_id()}", p_state=ProvenanceState.INFERRED)
        tx = await graph.begin_transaction()
        new = await graph.supersede_node(p, _person(f"N {new_id()}"), tx)
        await graph.commit_transaction(tx)
        record = await _record(stores)
        await alerts._add_to_record(record, links=[(f"edge-{new_id()}", f"edge-{new_id()}", "ASSOCIATE_OF")],
                                    referents=[(p, new)])  # fmt: skip
        await alerts.settle_pending(graph, now=datetime.now(UTC) + timedelta(hours=2))
    async with alerts._pool.acquire() as conn:
        kept = await conn.fetchval("SELECT count(*) FROM alert_repoint_records WHERE id = $1", record)
    assert kept == 1, "a record whose referent's write committed was dropped as stale"


async def test_a_store_starting_against_a_live_queue_read_does_not_deadlock(stores: dict[str, Any]) -> None:
    """The independent review's item 4. A replica's alert store starts while a queue read is open:
    the read has the alerts table and goes on to the hotlists (`_SHARED_SQL`), as the queue's scope
    does. The start-up's DDL takes each table's ACCESS EXCLUSIVE lock in its own transaction, so
    the hotlists' is released before it waits for the alerts', and the read finishes; then the
    start-up does. Red with both tables' DDL in one transaction: the start-up held the hotlists
    while it waited for the alerts, the read waited for the hotlists, and Postgres broke the
    deadlock by killing one (`DeadlockDetectedError`)."""
    from services.api.alerts import AlertStore

    dsn = PostgresConfig.from_env().dsn
    reader = await asyncpg.connect(dsn)
    try:
        tx = reader.transaction()
        await tx.start()
        await reader.execute("SET LOCAL lock_timeout = '20s'")
        await reader.execute("SELECT 1 FROM alerts LIMIT 1")  # the queue's read has the alerts
        starting = asyncio.create_task(AlertStore.connect(dsn))
        await asyncio.sleep(1.5)  # the start-up reaches its wait for the alerts
        try:
            await reader.execute("SELECT 1 FROM hotlists LIMIT 1")  # and goes on to the hotlists
        finally:
            await tx.commit()
        store = await asyncio.wait_for(starting, BOUND)
        await store.close()
    finally:
        await reader.close()
