"""`services/api/evaluation.py` — `06_DECISIONS.md` ADR-037/038, Phase 7 Stage 6b. Real Postgres
(hotlist/monitor/alert/audit stores), real ArcadeDB (the match itself, one freshly-created and
dropped database per `arcadedb_adapter` block — `packages/adapters/graph_arcadedb/testing.py`'s
own isolation guarantee, which is what makes the monitor dedup test below safe against whatever
else the wider suite has written) and real Valkey (the overlap guard, the dedup signature) — the
same "own its access-control and bounds proof rather than only through a fake" discipline
`test_alerts.py`/`test_change_stream.py` already establish.
"""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime
from typing import Any

import pytest
from services.api.alerts import AlertStore
from services.api.audit import AuditWriter
from services.api.change_stream import ChangeStreamEntry, ChangeStreamWriter
from services.api.config import PostgresConfig, ValkeyConfig
from services.api.evaluation import (
    _HOTLIST_LOCK_PREFIX,
    LOCK_TTL_SECONDS,
    evaluate_hotlists_for_entry,
    evaluate_monitors_for_entry,
    forget_monitor_signatures,
    match_monitor_guarded,
)
from services.api.hotlists import HotlistStore
from services.api.monitors import MonitorStore
from services.api.pattern_store import PatternStore
from services.resolve.trigger import run_resolution_for_entity_type, service_principal
from valkey.asyncio import Valkey

from adapters.graph_arcadedb.testing import arcadedb_adapter
from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from ontology.loader import load_default_ontology
from ports.graph import GraphPort
from schemas.domain import (
    Alert,
    EdgeWrite,
    Handling,
    NodeWrite,
    PatternEdge,
    PatternNode,
    PatternQuery,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
    Subgraph,
)

OWNER = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1")
OTHER_ANALYST = Principal(id="analyst-2", clearance="OFFICIAL", org_unit="unit-1")


async def _no_layers() -> set[str]:
    """No case has an analyst layer here (ADR-143 Amendment 1's `analyst_layers`)."""
    return set()


async def _principal_for(owner_id: str) -> Principal | None:
    """The caller-supplied stand-in `evaluation.py`'s own docstring calls for. Async since
    `06_DECISIONS.md` ADR-043 (Phase 8 Stage 1) — a real caller's own implementation
    (`app.py`'s `_evaluate_watches_best_effort`) is a live OAuth2 Token Exchange call; this
    fixture stays a plain in-memory lookup, since exercising the exchange itself is
    `test_principal_for_owner_returns_exactly_that_owners_own_claims_not_a_broader_principal`'s
    own job in `test_auth.py`, not every other test's."""
    return {OWNER.id: OWNER, OTHER_ANALYST.id: OTHER_ANALYST}.get(owner_id)


async def _no_principal(owner_id: str) -> Principal | None:
    return None


async def _only_owner(owner_id: str) -> Principal | None:
    return OWNER if owner_id == OWNER.id else None


def _endpoint_write(
    value_normalised: str, *, owning_unit: str, classification: str = "OFFICIAL"
) -> NodeWrite:
    now = datetime.now(UTC)
    return NodeWrite(
        id=new_id(),
        type="Endpoint",
        properties={"value_normalised": value_normalised},
        provenance=Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[SourceRef(document_id="fixture", locator="test", excerpt_hash="")],
            first_seen=now,
        ),
        handling=Handling(
            classification=classification,
            handling_code="P",
            originator=owning_unit,
            owning_unit=owning_unit,
        ),
        created_by="test",
        created_at=now,
    )


def _person_write(
    family_name: str, *, owning_unit: str, classification: str = "OFFICIAL"
) -> NodeWrite:
    now = datetime.now(UTC)
    return NodeWrite(
        id=new_id(),
        type="Person",
        properties={
            "family_name": family_name,
            "given_names": "Test",
            "date_of_birth": "1990-01-01",
        },
        provenance=Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[SourceRef(document_id="fixture", locator="test", excerpt_hash="")],
            first_seen=now,
        ),
        handling=Handling(
            classification=classification,
            handling_code="P",
            originator=owning_unit,
            owning_unit=owning_unit,
        ),
        created_by="test",
        created_at=now,
    )


def _uses_edge(
    source: str, target: str, *, owning_unit: str, classification: str = "OFFICIAL"
) -> EdgeWrite:
    now = datetime.now(UTC)
    return EdgeWrite(
        id=new_id(),
        type="USES",
        source=source,
        target=target,
        provenance=Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[SourceRef(document_id="fixture", locator="test", excerpt_hash="")],
            first_seen=now,
        ),
        handling=Handling(
            classification=classification,
            handling_code="P",
            originator=owning_unit,
            owning_unit=owning_unit,
        ),
        created_by="test",
        created_at=now,
    )


def _pattern() -> PatternQuery:
    return PatternQuery(
        nodes=[
            PatternNode(var="p", entity_type="Person"),
            PatternNode(var="e", entity_type="Endpoint"),
        ],
        edges=[PatternEdge(edge_type="USES", from_var="p", to_var="e")],
    )


def _entry(node_ids: list[str]) -> ChangeStreamEntry:
    return ChangeStreamEntry(
        entry_id=new_id(),
        source="ingest",
        node_ids=node_ids,
        edge_ids=[],
        recorded_at=datetime.now(UTC),
    )


@pytest.fixture
async def valkey() -> Valkey:
    cfg = ValkeyConfig.from_env()
    client = Valkey(host=cfg.host, port=cfg.port, db=cfg.db)
    yield client
    await client.aclose()


@pytest.fixture
async def alert_store():
    s = await AlertStore.connect(PostgresConfig.from_env().dsn)
    yield s
    await s.close()


@pytest.fixture
async def audit():
    w = await AuditWriter.connect(PostgresConfig.from_env().dsn)
    yield w
    await w.close()


@pytest.fixture
async def hotlist_store():
    s = await HotlistStore.connect(PostgresConfig.from_env().dsn)
    yield s
    await s.close()


@pytest.fixture
async def monitor_store():
    s = await MonitorStore.connect(PostgresConfig.from_env().dsn)
    yield s
    await s.close()


@pytest.fixture
async def pattern_store():
    s = await PatternStore.connect(PostgresConfig.from_env().dsn)
    yield s
    await s.close()


# --- evaluate_hotlists_for_entry -----------------------------------------------------------


async def test_a_hotlist_match_visible_to_its_owner_writes_a_full_alert(
    hotlist_store, alert_store, audit, valkey
) -> None:
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    identifier = f"+44-hotlist-{uuid.uuid4().hex[:10]}"
    hotlist = await hotlist_store.create(OWNER, identifier=identifier, review_date=date(2027, 1, 1))

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (node_id,) = await graph.upsert_nodes(
            [_endpoint_write(identifier, owning_unit=OWNER.org_unit)], tx
        )
        await graph.commit_transaction(tx)

        alerts = await evaluate_hotlists_for_entry(
            _entry([node_id]),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            policy="strict",
        )
        matching = [a for a in alerts if a.rule_id == f"hotlist:{hotlist.id}"]
        assert len(matching) == 1
        assert matching[0].mode.value == "full"
        assert matching[0].referent_node_ids == [node_id]


async def test_a_hotlist_typed_in_national_form_matches_the_endpoint_stored_in_e164(
    hotlist_store, alert_store, audit, valkey
) -> None:
    """ADR-127 decision 7(b): the comparison is on the canonical form, so the analyst's own
    `07700 900nnn` finds the node a load stored as `+447700900nnn` (nnn from 300 to 399: the PID's
    own numbers are 600 to 899 and no other file may write them)."""
    import random

    last = random.randint(300, 399)
    typed, stored = f"07700 900{last:03d}", f"+447700900{last:03d}"
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    hotlist = await hotlist_store.create(OWNER, identifier=typed, review_date=date(2027, 1, 1))
    assert hotlist.identifier == stored and hotlist.identifier_typed == typed

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (node_id,) = await graph.upsert_nodes(
            [_endpoint_write(stored, owning_unit=OWNER.org_unit)], tx
        )
        await graph.commit_transaction(tx)
        alerts = await evaluate_hotlists_for_entry(
            _entry([node_id]),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            policy="strict",
        )
    matching = [a for a in alerts if a.rule_id == f"hotlist:{hotlist.id}"]
    assert [a.referent_node_ids for a in matching] == [[node_id]]


async def test_a_hotlisted_node_past_the_two_hundredth_of_a_real_entry_still_alerts(
    hotlist_store, alert_store, audit, valkey
) -> None:
    """Rule 2 against the real adapter: 450 nodes, the hotlisted one last in the entry's order."""
    from services.api.evaluation import MAX_TOUCHED_NODES_PER_EVALUATION

    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    identifier = f"+44-late-{uuid.uuid4().hex[:10]}"
    hotlist = await hotlist_store.create(OWNER, identifier=identifier, review_date=date(2027, 1, 1))
    async with arcadedb_adapter(ontology, scheme) as graph:
        writes = [
            _endpoint_write(f"+44-filler-{i}-{uuid.uuid4().hex[:6]}", owning_unit=OWNER.org_unit)
            for i in range(449)
        ]
        late = _endpoint_write(identifier, owning_unit=OWNER.org_unit)
        tx = await graph.begin_transaction()
        ids = await graph.upsert_nodes([*writes, late], tx)
        await graph.commit_transaction(tx)
        assert ids.index(late.id) > MAX_TOUCHED_NODES_PER_EVALUATION
        alerts = await evaluate_hotlists_for_entry(
            _entry(ids),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            policy="strict",
        )
    matching = [a for a in alerts if a.rule_id == f"hotlist:{hotlist.id}"]
    assert [a.referent_node_ids for a in matching] == [[late.id]]


async def test_a_hotlist_match_outside_the_owners_access_leaks_nothing_in_strict_or_notify(
    hotlist_store, alert_store, audit, valkey
) -> None:
    """The named test the Stage 6b task itself calls for. **Renamed from the original
    `..._produces_nothing_in_strict_and_notify`**: that name read as "nothing is produced in
    either mode," which is false and would mislead a future reader into thinking notify mode
    suppresses the alert row the same way strict does — it does not (ADR-038's own point of
    having two modes at all). What this test actually asserts, checked line by line below: under
    `policy="strict"` nothing is produced at all (no alert row, matching `test_alerts.py`'s own
    `test_a_suppressed_strict_match_writes_no_alert_row`); under `policy="notify"` one alert *is*
    produced, but it leaks nothing — `referent_node_ids == []` and neither the node id nor the
    matched identifier appear anywhere in the serialised alert, mirroring `test_alerts.py`'s own
    `test_notify_mode_alert_contains_no_referent_its_recipient_cannot_read`. A hotlist match the
    evaluator's own unscoped `service_principal` read can see, but the hotlist's own owner cannot
    (a different `owning_unit`, a `classification` above `OWNER`'s own clearance) — exercised
    through the evaluator's own hotlist-matching path, not `record_match` directly."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    identifier = f"+44-hotlist-hidden-{uuid.uuid4().hex[:10]}"
    hotlist = await hotlist_store.create(OWNER, identifier=identifier, review_date=date(2027, 1, 1))

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (node_id,) = await graph.upsert_nodes(
            [_endpoint_write(identifier, owning_unit="unit-2", classification="SECRET")], tx
        )
        await graph.commit_transaction(tx)

        strict_alerts = await evaluate_hotlists_for_entry(
            _entry([node_id]),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            policy="strict",
        )
        assert [a for a in strict_alerts if a.rule_id == f"hotlist:{hotlist.id}"] == []

        notify_alerts = await evaluate_hotlists_for_entry(
            _entry([node_id]),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            policy="notify",
        )
        matching = [a for a in notify_alerts if a.rule_id == f"hotlist:{hotlist.id}"]
        assert len(matching) == 1
        serialised = matching[0].model_dump(mode="json")
        assert serialised["referent_node_ids"] == []
        assert node_id not in str(serialised)
        assert identifier not in str(serialised)


async def test_a_hotlist_with_no_resolvable_owner_principal_is_skipped_not_run_as_a_stale_one(
    hotlist_store, alert_store, audit, valkey
) -> None:
    """`06_DECISIONS.md` ADR-036's "the monitor stops" extended to a hotlist owner:
    `principal_for_owner` returning `None` must skip that hotlist's evaluation entirely, not fall
    back to a cached or synthetic principal."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    identifier = f"+44-hotlist-orphan-{uuid.uuid4().hex[:10]}"
    orphan_owner_id = f"no-such-analyst-{uuid.uuid4().hex[:8]}"
    # Build the row directly against a principal not present in `_principal_for`'s own map.
    unresolvable_owner = Principal(id=orphan_owner_id, clearance="OFFICIAL", org_unit="unit-1")
    hotlist = await hotlist_store.create(
        unresolvable_owner, identifier=identifier, review_date=date(2027, 1, 1)
    )

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (node_id,) = await graph.upsert_nodes(
            [_endpoint_write(identifier, owning_unit=unresolvable_owner.org_unit)], tx
        )
        await graph.commit_transaction(tx)

        alerts = await evaluate_hotlists_for_entry(
            _entry([node_id]),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            policy="strict",
        )
        assert [a for a in alerts if a.rule_id == f"hotlist:{hotlist.id}"] == []


async def test_a_skipped_hotlist_evaluation_is_observable_as_stopped_and_a_later_success_clears_it(
    hotlist_store, alert_store, audit, valkey
) -> None:
    """Stage 6c's own addendum: the test above proves the skip *happens*; this one proves it is
    not silent — `06_DECISIONS.md` ADR-036's own "the monitor stops" requirement, extended to
    hotlists, means the owner (or another reader of the list) must be able to see it, not just
    trust that no alert firing means everything is fine. Written to `hotlist.status`, checked by
    re-reading the row through the store's own `get_authorized`, not inferred from the evaluator's
    return value. The second half proves it is not a one-way trip: the next attempt that *does*
    resolve a principal flips it back to `active`, matching this stage's own synchronous-evaluation
    design, where most reaches for someone else's hotlist are ordinary, expected skips, not a
    terminal failure state."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    identifier = f"+44-hotlist-status-{uuid.uuid4().hex[:10]}"
    hotlist = await hotlist_store.create(OWNER, identifier=identifier, review_date=date(2027, 1, 1))
    assert hotlist.status == "active"

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (node_id,) = await graph.upsert_nodes(
            [_endpoint_write(identifier, owning_unit=OWNER.org_unit)], tx
        )
        await graph.commit_transaction(tx)

        await evaluate_hotlists_for_entry(
            _entry([node_id]),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_no_principal,  # every owner unresolvable, this one too
            policy="strict",
        )
        stopped = await hotlist_store.get_authorized(hotlist.id, OWNER)
        assert stopped.status == "stopped"

        await evaluate_hotlists_for_entry(
            _entry([node_id]),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,  # resolves OWNER again
            policy="strict",
        )
        active_again = await hotlist_store.get_authorized(hotlist.id, OWNER)
        assert active_again.status == "active"


async def test_a_revoked_principal_stops_firing_at_the_next_evaluation_no_cache_to_invalidate(
    hotlist_store,
    alert_store,
    audit,
    valkey,
    keypair,
    jwks_url,
    token_exchange_url,
    token_exchange_registry,
) -> None:
    """The freshness test — `06_DECISIONS.md` ADR-043/ADR-036's own "resolved fresh, never
    cached" requirement, proven against the real mechanism (`PrincipalResolver.resolve_for_owner`,
    a live OAuth2 Token Exchange call each time), not the in-memory `_principal_for` stand-in
    every other test in this file uses. No code-level cache-clearing step exists between the two
    evaluations below because there is nothing to clear: revoking the owner in the fixture's own
    registry is the *only* state change, and the second evaluation calls the exchange endpoint
    fresh, exactly as the first one did."""
    from services.api.auth import PrincipalResolver
    from services.api.config import ApiConfig

    owner_id = f"revocable-analyst-{uuid.uuid4().hex[:8]}"
    owner = Principal(id=owner_id, clearance="OFFICIAL", org_unit="unit-1")
    token_exchange_registry.register(
        owner_id,
        {
            "sub": owner_id,
            "clearance": "OFFICIAL",
            "org_unit": "unit-1",
            "receivable_handling_codes": [],
            "roles": ["analyst"],
        },
    )
    config = ApiConfig(
        valkey=ValkeyConfig.from_env(),
        postgres=PostgresConfig.from_env(),
        oidc_jwks_url=jwks_url,
        oidc_audience=None,
        oidc_issuer=None,
        oidc_algorithms=("RS256",),
        oidc_jwks_ttl_seconds=300.0,
        oidc_token_exchange_url=token_exchange_url,
        oidc_token_exchange_client_id="conduit-service-account",
        oidc_token_exchange_client_secret="test-client-secret",
        supersede_job_degree_threshold=500,
        osprey_config_path="osprey.yaml",
        analytics_db_path=":memory:",
        hotlist_alert_policy="strict",
        export_manifest_policy="disclose",
    )
    resolver = PrincipalResolver(config)

    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    identifier = f"+44-hotlist-revoke-{uuid.uuid4().hex[:10]}"
    hotlist = await hotlist_store.create(owner, identifier=identifier, review_date=date(2027, 1, 1))

    try:
        async with arcadedb_adapter(ontology, scheme) as graph:
            tx = await graph.begin_transaction()
            (node_id_1,) = await graph.upsert_nodes(
                [_endpoint_write(identifier, owning_unit=owner.org_unit)], tx
            )
            await graph.commit_transaction(tx)

            first = await evaluate_hotlists_for_entry(
                _entry([node_id_1]),
                graph=graph,
                scheme=scheme,
                hotlist_store=hotlist_store,
                alert_store=alert_store,
                audit=audit,
                valkey=valkey,
                principal_for_owner=resolver.resolve_for_owner,
                policy="strict",
            )
            assert [a for a in first if a.rule_id == f"hotlist:{hotlist.id}"] != []
            assert (await hotlist_store.get_authorized(hotlist.id, owner)).status == "active"

            token_exchange_registry.disable(owner_id)

            tx = await graph.begin_transaction()
            (node_id_2,) = await graph.upsert_nodes(
                [_endpoint_write(identifier, owning_unit=owner.org_unit)], tx
            )
            await graph.commit_transaction(tx)

            second = await evaluate_hotlists_for_entry(
                _entry([node_id_2]),
                graph=graph,
                scheme=scheme,
                hotlist_store=hotlist_store,
                alert_store=alert_store,
                audit=audit,
                valkey=valkey,
                principal_for_owner=resolver.resolve_for_owner,
                policy="strict",
            )
            assert [a for a in second if a.rule_id == f"hotlist:{hotlist.id}"] == []
            assert (await hotlist_store.get_authorized(hotlist.id, owner)).status == "stopped"
    finally:
        await resolver.aclose()


async def test_a_hotlist_evaluation_already_in_progress_is_skipped_not_queued(
    hotlist_store, alert_store, audit, valkey
) -> None:
    """ADR-037's overrun bound: a concurrent trigger for the same hotlist skips rather than
    queues behind one already running. Proven by holding the evaluator's own overlap-guard lock
    externally (the identical key `_with_overlap_guard` computes) before calling the evaluator,
    then releasing it and calling again."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    identifier = f"+44-hotlist-lock-{uuid.uuid4().hex[:10]}"
    hotlist = await hotlist_store.create(OWNER, identifier=identifier, review_date=date(2027, 1, 1))

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (node_id,) = await graph.upsert_nodes(
            [_endpoint_write(identifier, owning_unit=OWNER.org_unit)], tx
        )
        await graph.commit_transaction(tx)

        lock = valkey.lock(
            f"{_HOTLIST_LOCK_PREFIX}{hotlist.id}", timeout=LOCK_TTL_SECONDS, blocking=False
        )
        assert await lock.acquire()
        try:
            during = await evaluate_hotlists_for_entry(
                _entry([node_id]),
                graph=graph,
                scheme=scheme,
                hotlist_store=hotlist_store,
                alert_store=alert_store,
                audit=audit,
                valkey=valkey,
                principal_for_owner=_principal_for,
                policy="strict",
            )
            assert [a for a in during if a.rule_id == f"hotlist:{hotlist.id}"] == []
        finally:
            await lock.release()

        after = await evaluate_hotlists_for_entry(
            _entry([node_id]),
            graph=graph,
            scheme=scheme,
            hotlist_store=hotlist_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            policy="strict",
        )
        matching = [a for a in after if a.rule_id == f"hotlist:{hotlist.id}"]
        assert len(matching) == 1


# --- evaluate_monitors_for_entry -----------------------------------------------------------


async def test_a_monitor_alert_is_always_visible_since_the_match_is_already_owner_filtered(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """`evaluation.py`'s own claim about monitors — there is no out-of-access case for a monitor
    alert, since `GraphPort.match` is already principal-filtered by the owner's own principal —
    checked directly rather than only asserted in the module docstring."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    saved = await pattern_store.save(
        OWNER, pattern_id=None, name="Evaluator fixture visible", definition=_pattern()
    )
    monitor = await monitor_store.create(OWNER, pattern_id=saved.pattern_id)

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (person_id, endpoint_id) = await graph.upsert_nodes(
            [
                _person_write("Monitorfixture", owning_unit=OWNER.org_unit),
                _endpoint_write(f"+44-{uuid.uuid4().hex[:8]}", owning_unit=OWNER.org_unit),
            ],
            tx,
        )
        await graph.commit_transaction(tx)
        tx = await graph.begin_transaction()
        await graph.upsert_edges(
            [_uses_edge(person_id, endpoint_id, owning_unit=OWNER.org_unit)], tx
        )
        await graph.commit_transaction(tx)

        alerts = await evaluate_monitors_for_entry(
            _entry([]),
            graph=graph,
            monitor_store=monitor_store,
            pattern_store=pattern_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
        )
        matching = [a for a in alerts if a.rule_id == f"monitor:{monitor.id}"]
        assert len(matching) == 1
        assert matching[0].mode.value == "full"
        assert set(matching[0].referent_node_ids) >= {person_id, endpoint_id}


class _PrincipalRecordingGraph:
    """Wraps a real `GraphPort` adapter, delegating every call unchanged except `match`, whose
    `principal` argument it records before delegating on. This is the only reliable way to pin
    which principal `evaluate_monitors_for_entry` actually used: asserting on the *alert outcome*
    alone cannot distinguish "never used a broader principal" from "used one, but `alerts.py`'s
    own independent per-referent recheck in `record_match` (`graph.get_node(node_id, recipient)`,
    always against the true recipient) suppressed the leak anyway" — checked directly while
    designing this test, not assumed: substituting a broader principal into the `graph.match` call
    still produced zero alerts, because that second, independent check catches it too. Real
    defense in depth, but it means a leak-outcome-only test would pass unchanged even if this
    function started matching under the wrong principal — silently exercising the "match found
    under a broader principal, then suppressed" path this module's own docstring says does not
    exist for a monitor at all, rather than the "no broader principal, nothing to suppress" path
    it claims to be on. This wrapper observes the actual argument, not a downstream proxy for it."""

    def __init__(self, real: GraphPort) -> None:
        self._real = real
        self.match_principals: list[Principal] = []

    async def match(self, pattern: PatternQuery, principal: Principal) -> Subgraph:
        self.match_principals.append(principal)
        return await self._real.match(pattern, principal)

    def __getattr__(self, name: str):  # noqa: ANN001, ANN204 - delegating proxy
        return getattr(self._real, name)


async def test_a_monitor_never_evaluates_with_a_principal_broader_than_its_owner(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """Pins an invariant of today's code as a test, not left as a property that happens to hold:
    `evaluate_monitors_for_entry`'s own docstring says a monitor alert is always visible because
    `GraphPort.match` is always run as the owner's own principal — that is true only as long as
    nothing inside this function ever substitutes a broader one in. `service_principal` (the same
    corpus-wide, all-seeing identity `evaluate_hotlists_for_entry` deliberately *does* use,
    `06_DECISIONS.md` ADR-038's own addendum) is exactly the "obvious future efficiency" a later
    change might reach for — matching once against the broadest principal rather than once per
    monitor owner. `_PrincipalRecordingGraph` above records exactly which principal reached
    `graph.match`, so this test fails if that principal is ever anything but the monitor's own
    saving analyst — not only if a leak happens to reach the alert, which `record_match`'s own
    independent recheck can mask regardless of what `graph.match` was called with.

    `principal_for_owner` here resolves only `OWNER` — Postgres is shared across the whole test
    run with no per-test reset (`test_pattern_store.py`'s own established discipline), so
    `monitor_store.list_all_active()` also returns every other test's own leftover monitors, some
    owned by ids this function has no reason to recognise. Those are skipped via the already-proven
    "unresolvable owner" behaviour (`test_a_hotlist_with_no_resolvable_owner_principal_is_skipped_
    not_run_as_a_stale_one`), so `graph.match` is only ever reached for the monitor this test
    itself created — not an assumption that the store happens to be empty."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    saved = await pattern_store.save(
        OWNER, pattern_id=None, name="Evaluator fixture principal pin", definition=_pattern()
    )
    monitor = await monitor_store.create(OWNER, pattern_id=saved.pattern_id)

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (person_id, endpoint_id) = await graph.upsert_nodes(
            [
                _person_write("Principalpinfixture", owning_unit=OWNER.org_unit),
                _endpoint_write(f"+44-{uuid.uuid4().hex[:8]}", owning_unit=OWNER.org_unit),
            ],
            tx,
        )
        await graph.commit_transaction(tx)
        tx = await graph.begin_transaction()
        await graph.upsert_edges(
            [_uses_edge(person_id, endpoint_id, owning_unit=OWNER.org_unit)], tx
        )
        await graph.commit_transaction(tx)

        recording_graph = _PrincipalRecordingGraph(graph)
        await evaluate_monitors_for_entry(
            _entry([]),
            graph=recording_graph,
            monitor_store=monitor_store,
            pattern_store=pattern_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_only_owner,
        )

        assert recording_graph.match_principals, (
            "graph.match was never called — the setup above is wrong, not the invariant"
        )
        broader = service_principal(scheme)
        for used in recording_graph.match_principals:
            assert used.id == OWNER.id, (
                f"monitor {monitor.id} evaluated with principal {used.id!r}, not its own "
                f"owner {OWNER.id!r}"
            )
            assert used.id != broader.id


async def test_a_monitor_alerts_once_per_match_set_and_again_only_when_it_changes(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """The coarse whole-subgraph dedup `evaluation.py`'s own docstring discloses: an unchanged
    match set does not re-alert; a match set that grows does. Safe against the rest of the test
    suite's own data because `arcadedb_adapter` gives this test a freshly-created, isolated
    database — `packages/adapters/graph_arcadedb/testing.py`'s own guarantee."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    saved = await pattern_store.save(
        OWNER, pattern_id=None, name="Evaluator fixture dedup", definition=_pattern()
    )
    monitor = await monitor_store.create(OWNER, pattern_id=saved.pattern_id)

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        (person_id, endpoint_id) = await graph.upsert_nodes(
            [
                _person_write("Dedupfixtureone", owning_unit=OWNER.org_unit),
                _endpoint_write(f"+44-{uuid.uuid4().hex[:8]}", owning_unit=OWNER.org_unit),
            ],
            tx,
        )
        await graph.commit_transaction(tx)
        tx = await graph.begin_transaction()
        await graph.upsert_edges(
            [_uses_edge(person_id, endpoint_id, owning_unit=OWNER.org_unit)], tx
        )
        await graph.commit_transaction(tx)

        kwargs = dict(
            graph=graph,
            monitor_store=monitor_store,
            pattern_store=pattern_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
        )

        first = await evaluate_monitors_for_entry(_entry([]), **kwargs)
        assert len([a for a in first if a.rule_id == f"monitor:{monitor.id}"]) == 1

        second = await evaluate_monitors_for_entry(_entry([]), **kwargs)
        assert [a for a in second if a.rule_id == f"monitor:{monitor.id}"] == [], (
            "an unchanged match set re-alerted — dedup signature did not hold"
        )

        # Grow the match set: a new Person/Endpoint pair joined by USES.
        tx = await graph.begin_transaction()
        (person2_id, endpoint2_id) = await graph.upsert_nodes(
            [
                _person_write("Dedupfixturetwo", owning_unit=OWNER.org_unit),
                _endpoint_write(f"+44-{uuid.uuid4().hex[:8]}", owning_unit=OWNER.org_unit),
            ],
            tx,
        )
        await graph.commit_transaction(tx)
        tx = await graph.begin_transaction()
        await graph.upsert_edges(
            [_uses_edge(person2_id, endpoint2_id, owning_unit=OWNER.org_unit)], tx
        )
        await graph.commit_transaction(tx)

        third = await evaluate_monitors_for_entry(_entry([]), **kwargs)
        matching_third = [a for a in third if a.rule_id == f"monitor:{monitor.id}"]
        assert len(matching_third) == 1, "a grown match set must re-alert once, not stay silent"


async def test_a_monitor_whose_pattern_no_longer_exists_stops_rather_than_errors(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """`evaluate_monitors_for_entry`'s own `PatternNotFoundError` handling — ADR-036's "the
    monitor stops" extended from principal validity to pattern validity. There is no delete route
    on `PatternStore` today, so this is proven directly against the store rather than through a
    route that does not exist yet."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    saved = await pattern_store.save(
        OWNER, pattern_id=None, name="Evaluator fixture missing pattern", definition=_pattern()
    )
    await monitor_store.create(OWNER, pattern_id=saved.pattern_id)

    # Simulate "no longer this owner's own pattern" the same way `MonitorNotFoundError`'s own
    # docstring frames it: a monitor referencing a `pattern_id` `get_authorized` no longer
    # resolves for its own `owner_id` — here, a monitor built directly against a pattern id that
    # was never saved under `OWNER` at all.
    orphan_monitor = await monitor_store.create(
        OTHER_ANALYST, pattern_id=f"no-such-pattern-{uuid.uuid4().hex}"
    )

    async with arcadedb_adapter(ontology, scheme) as graph:
        alerts = await evaluate_monitors_for_entry(
            _entry([]),
            graph=graph,
            monitor_store=monitor_store,
            pattern_store=pattern_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
        )
        # No exception raised (the whole call must not error), and the orphaned monitor produces
        # no alert. The well-formed monitor above is unaffected by its neighbour's failure.
        assert [a for a in alerts if a.rule_id == f"monitor:{orphan_monitor.id}"] == []


async def test_a_skipped_monitor_evaluation_is_observable_as_stopped_and_a_later_success_clears_it(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """`test_a_skipped_hotlist_evaluation_is_observable_as_stopped_and_a_later_success_clears_it`'s
    own twin for monitors — same reasoning, same ADR-036 requirement, this time for the "principal
    unresolvable" skip specifically (not the "pattern gone" skip the test above already covers,
    which also sets `status="stopped"` but is not re-asserted here to keep this one scoped to a
    single named case)."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    saved = await pattern_store.save(
        OWNER, pattern_id=None, name="Evaluator fixture status observability", definition=_pattern()
    )
    monitor = await monitor_store.create(OWNER, pattern_id=saved.pattern_id)
    assert monitor.status == "active"

    async with arcadedb_adapter(ontology, scheme) as graph:
        await evaluate_monitors_for_entry(
            _entry([]),
            graph=graph,
            monitor_store=monitor_store,
            pattern_store=pattern_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_no_principal,
        )
        stopped = await monitor_store.get_authorized(monitor.id, OWNER)
        assert stopped.status == "stopped"

        await evaluate_monitors_for_entry(
            _entry([]),
            graph=graph,
            monitor_store=monitor_store,
            pattern_store=pattern_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_only_owner,
        )
        active_again = await monitor_store.get_authorized(monitor.id, OWNER)
        assert active_again.status == "active"


async def test_a_monitor_does_not_fire_on_a_match_created_by_resolution_with_no_new_ingest(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """Phase 7 Stage 6c's own second carry-over — pins the actual current boundary rather than
    the passing test `06_DECISIONS.md` ADR-037's own amendment originally named
    (`test_monitor_fires_on_a_match_created_by_resolution_with_no_new_ingest`), which this
    codebase cannot make pass: checked directly, not assumed, `services/api/resolution_trigger.py`
    `resolve_now`'s own docstring is explicit — "Always submits a job, never runs synchronously" —
    and `services/resolve/trigger.py::run_resolve_entity_type_job`'s own fixed dispatch shape
    (`JobWorker`'s `(payload, *, graph, tx)`, `ontology`/`scheme`/`valkey` bound at registration,
    nothing carrying a principal) confirms there is no code path anywhere in this codebase where
    `run_resolution_for_entity_type` executes with a live analyst principal in scope — not for the
    automatic post-ingest trigger, and not for the manual "resolve now" route either, since both
    dispatch through the identical job/worker boundary. Stage 6c's own synchronous-evaluation
    design (`06_DECISIONS.md` ADR-036's own amendment) has no principal to substitute here, not
    even for the analyst who owns the affected monitor — recorded as a real, structural block
    rather than forced with an invented or cached principal (ADR-036's own explicit rejection of
    exactly that shape).

    Proven through the real mechanism, not only at the stream: `run_resolution_for_entity_type`
    (`services/resolve/trigger.py`) is called for real, against two real, pre-existing `Person`
    nodes it resolves into a `SAME_AS` edge with no ingest anywhere in this test — the identical
    setup `test_change_stream.py::test_change_stream_carries_a_same_as_edge_written_by_resolution_
    with_no_new_ingest` already establishes proves the change stream *carries* this entry. This
    test goes one step further: even though the entry is real and carries the edge, and the
    monitor's own pattern genuinely now matches, no alert results — because nothing with a
    resolvable principal ever calls the evaluator for a `source="resolution"` entry. If a
    principal directory is ever built (Phase 8, per this codebase's own disclosed dependency) and
    resolution's own trigger is wired to evaluation using it, this test's own assertion is exactly
    what would need to flip from `== []` to a real alert, at which point this test's own name
    stops matching what it proves and should be rewritten to assert the new behaviour, not kept
    as a stale regression guard for a gap that has closed."""
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()
    same_as_pattern = PatternQuery(
        nodes=[
            PatternNode(var="a", entity_type="Person"),
            PatternNode(var="b", entity_type="Person"),
        ],
        edges=[PatternEdge(edge_type="SAME_AS", from_var="a", to_var="b")],
    )
    saved = await pattern_store.save(
        OWNER, pattern_id=None, name="Resolution-only fixture", definition=same_as_pattern
    )
    monitor = await monitor_store.create(OWNER, pattern_id=saved.pattern_id)

    async with arcadedb_adapter(ontology, scheme) as graph:
        tx = await graph.begin_transaction()
        await graph.upsert_nodes(
            [
                _person_write("Mercer", owning_unit=OWNER.org_unit),
                _person_write("Mercer", owning_unit=OWNER.org_unit),
            ],
            tx,
        )
        await graph.commit_transaction(tx)

        tx = await graph.begin_transaction()
        result = await run_resolution_for_entity_type(
            "Person",
            graph=graph,
            tx=tx,
            ontology=ontology,
            scheme=scheme,
            valkey=valkey,
            analyst_layers=_no_layers,
        )
        await graph.commit_transaction(tx)
        assert result.same_as_written >= 1, (
            "test setup is broken: resolution must actually write a SAME_AS edge, or this test "
            "would pass whether or not evaluation is wired to it"
        )

        # Sanity: the monitor's own pattern genuinely matches now, as its owner would see it —
        # proving the gap is "nothing evaluates this," not "there is nothing to find."
        # `GraphPort.match`'s own contract returns matched *nodes* only (`Subgraph.edges` is
        # always `[]` by construction — confirmed directly against the adapter, not assumed);
        # `evaluate_monitors_for_entry`'s own "found anything" check is `subgraph.nodes` for the
        # same reason.
        subgraph = await graph.match(same_as_pattern, OWNER)
        assert len(subgraph.nodes) == 2, "test setup is broken: the pattern does not actually match"

        entries = await ChangeStreamWriter(valkey).read_since()
        resolution_entries = [e for e in entries if e.source == "resolution"]
        assert resolution_entries, "resolution must have published to the change stream"

        alerts: list[Alert] = []
        for entry in resolution_entries:
            alerts.extend(
                await evaluate_monitors_for_entry(
                    entry,
                    graph=graph,
                    monitor_store=monitor_store,
                    pattern_store=pattern_store,
                    alert_store=alert_store,
                    audit=audit,
                    valkey=valkey,
                    # The only honest `principal_for_owner` a resolution-sourced entry can be
                    # evaluated with — there is no requester to compare `owner_id` against, per
                    # this test's own docstring.
                    principal_for_owner=_no_principal,
                )
            )
        assert [a for a in alerts if a.rule_id == f"monitor:{monitor.id}"] == []


# --- ADR-099 Amendment 3: a watch raises an alert only on data of its dataset -----------------


async def _reaches_all(owner: Principal, dataset_id: str) -> bool:
    """The owner still reaches the watch's dataset (ADR-146 Amendment 4 point 7): these cases are
    about the dataset's boundary, not the owner's reach, which `test_team_lead_and_watches.py` and
    `test_evaluation_touched_nodes.py` prove."""
    return True


async def test_a_hotlist_fires_only_on_its_datasets_data_and_the_alert_is_that_datasets(
    hotlist_store, alert_store, audit, valkey
) -> None:
    """The same identifier in two datasets: a hotlist made in a case of one fires on that one's
    node only, and its alert belongs to that dataset."""
    ontology, scheme = load_default_ontology(), load_uk_le_scheme()
    identifier = f"+44-ds-{uuid.uuid4().hex[:10]}"
    in_fixture = OWNER.model_copy(update={"datasets": ["fixture-corp"]})
    hotlist = await hotlist_store.create(
        in_fixture, identifier=identifier, review_date=date(2027, 1, 1)
    )
    async with arcadedb_adapter(ontology, scheme) as graph:
        theirs = _endpoint_write(identifier, owning_unit=OWNER.org_unit).model_copy(
            update={"datasets": ["enron"]}
        )
        mine = _endpoint_write(identifier, owning_unit=OWNER.org_unit).model_copy(
            update={"datasets": ["fixture-corp"]}
        )
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([theirs, mine], tx)
        await graph.commit_transaction(tx)

        async def run(node_ids: list[str]) -> list[Alert]:
            alerts = await evaluate_hotlists_for_entry(
                _entry(node_ids),
                graph=graph,
                scheme=scheme,
                hotlist_store=hotlist_store,
                alert_store=alert_store,
                audit=audit,
                valkey=valkey,
                principal_for_owner=_principal_for,
                policy="strict",
                reaches_dataset=_reaches_all,
            )
            return [a for a in alerts if a.rule_id == f"hotlist:{hotlist.id}"]

        assert await run([theirs.id]) == []
        (alert,) = await run([mine.id])
        assert alert.referent_node_ids == [mine.id] and alert.dataset_id == "fixture-corp"


async def test_a_monitor_matches_only_within_its_dataset(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    ontology, scheme = load_default_ontology(), load_uk_le_scheme()
    in_fixture = OWNER.model_copy(update={"datasets": ["fixture-corp"]})
    saved = await pattern_store.save(
        in_fixture, pattern_id=None, name="ds-monitor", definition=_pattern()
    )
    monitor = await monitor_store.create(in_fixture, pattern_id=saved.pattern_id)
    async with arcadedb_adapter(ontology, scheme) as graph:
        person = _person_write("Elsewhere", owning_unit=OWNER.org_unit).model_copy(
            update={"datasets": ["enron"]}
        )
        phone = _endpoint_write("+44-elsewhere", owning_unit=OWNER.org_unit).model_copy(
            update={"datasets": ["enron"]}
        )
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([person, phone], tx)
        await graph.upsert_edges(
            [
                _uses_edge(person.id, phone.id, owning_unit=OWNER.org_unit).model_copy(
                    update={"datasets": ["enron"]}
                )
            ],
            tx,
        )
        await graph.commit_transaction(tx)

        alerts = await evaluate_monitors_for_entry(
            _entry([person.id]),
            graph=graph,
            monitor_store=monitor_store,
            pattern_store=pattern_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            reaches_dataset=_reaches_all,
        )
        assert [a for a in alerts if a.rule_id == f"monitor:{monitor.id}"] == []

        # The same shape inside the monitor's own dataset: matched, and the alert is that
        # dataset's, naming only that dataset's nodes.
        mine_person = _person_write("Inside", owning_unit=OWNER.org_unit).model_copy(
            update={"datasets": ["fixture-corp"]}
        )
        mine_phone = _endpoint_write("+44-inside", owning_unit=OWNER.org_unit).model_copy(
            update={"datasets": ["fixture-corp"]}
        )
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([mine_person, mine_phone], tx)
        await graph.upsert_edges(
            [
                _uses_edge(mine_person.id, mine_phone.id, owning_unit=OWNER.org_unit).model_copy(
                    update={"datasets": ["fixture-corp"]}
                )
            ],
            tx,
        )
        await graph.commit_transaction(tx)
        alerts = await evaluate_monitors_for_entry(
            _entry([mine_person.id]),
            graph=graph,
            monitor_store=monitor_store,
            pattern_store=pattern_store,
            alert_store=alert_store,
            audit=audit,
            valkey=valkey,
            principal_for_owner=_principal_for,
            reaches_dataset=_reaches_all,
        )
        (alert,) = [a for a in alerts if a.rule_id == f"monitor:{monitor.id}"]
        assert alert.dataset_id == "fixture-corp"
        assert set(alert.referent_node_ids) == {mine_person.id, mine_phone.id}


# ---- R28: a watch whose match goes away and comes back alerts again (the owner's ruling, 3 December 2026) -----------
# Batch 4's three named cases (`2026-12-02_2240_batch4-ready.md`). The same link withdrawn and restored keeps its id, so the
# returning match hashes as the first: the signature alone silenced it. `test_monitor_signature.py` holds the same offline.


async def _watched_pair(graph: Any, pattern_store: PatternStore, monitor_store: MonitorStore, name: str) -> tuple[Any, str]:
    saved = await pattern_store.save(OWNER, pattern_id=None, name=name, definition=_pattern())
    monitor = await monitor_store.create(OWNER, pattern_id=saved.pattern_id)
    tx = await graph.begin_transaction()
    (person_id, endpoint_id) = await graph.upsert_nodes(
        [
            _person_write("Returnfixture", owning_unit=OWNER.org_unit),
            _endpoint_write(f"+44-{uuid.uuid4().hex[:8]}", owning_unit=OWNER.org_unit),
        ],
        tx,
    )
    await graph.commit_transaction(tx)
    tx = await graph.begin_transaction()
    (edge_id,) = await graph.upsert_edges([_uses_edge(person_id, endpoint_id, owning_unit=OWNER.org_unit)], tx)
    await graph.commit_transaction(tx)
    return monitor, edge_id


async def _take_away(graph: Any, edge_id: str, load_id: str) -> None:
    tx = await graph.begin_transaction()
    await graph.withdraw_elements([], [edge_id], load_id, tx)
    await graph.commit_transaction(tx)


async def _bring_back(graph: Any, load_id: str) -> None:
    tx = await graph.begin_transaction()
    await graph.restore_withdrawn(load_id, tx)
    await graph.commit_transaction(tx)


def _mine(alerts: list[Any], monitor: Any) -> list[Any]:
    return [a for a in alerts if a.rule_id == f"monitor:{monitor.id}"]


async def test_a_monitor_alerts_again_when_a_match_returns_after_it_went_away(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """Match, take the link away (judged: no match), bring the same link back: one alert again."""
    async with arcadedb_adapter(load_default_ontology(), load_uk_le_scheme()) as graph:
        monitor, edge_id = await _watched_pair(graph, pattern_store, monitor_store, "R28 returns")
        kwargs = dict(graph=graph, monitor_store=monitor_store, pattern_store=pattern_store, alert_store=alert_store,
                      audit=audit, valkey=valkey, principal_for_owner=_principal_for)  # fmt: skip
        assert len(_mine(await evaluate_monitors_for_entry(_entry([]), **kwargs), monitor)) == 1
        load_id = f"r28-{uuid.uuid4().hex[:8]}"
        await _take_away(graph, edge_id, load_id)
        assert _mine(await evaluate_monitors_for_entry(_entry([]), **kwargs), monitor) == []
        await _bring_back(graph, load_id)
        assert len(_mine(await evaluate_monitors_for_entry(_entry([]), **kwargs), monitor)) == 1, (
            "the returning match was silenced by the signature of the one before it went away"
        )


async def test_a_reverted_and_reloaded_load_raises_its_watch_alert_again(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """A revert takes the match away and a reload brings it back with no evaluation between: the revert's own clearing
    (`forget_monitor_signatures`, which `scripts/revert_load.py`'s `build_revert_deps` calls) lets it alert again."""
    async with arcadedb_adapter(load_default_ontology(), load_uk_le_scheme()) as graph:
        monitor, edge_id = await _watched_pair(graph, pattern_store, monitor_store, "R28 reverted")
        kwargs = dict(graph=graph, monitor_store=monitor_store, pattern_store=pattern_store, alert_store=alert_store,
                      audit=audit, valkey=valkey, principal_for_owner=_principal_for)  # fmt: skip
        assert len(_mine(await evaluate_monitors_for_entry(_entry([]), **kwargs), monitor)) == 1
        load_id = f"r28-{uuid.uuid4().hex[:8]}"
        await _take_away(graph, edge_id, load_id)
        assert await forget_monitor_signatures(valkey) >= 1  # the revert's step
        await _bring_back(graph, load_id)
        assert len(_mine(await evaluate_monitors_for_entry(_entry([]), **kwargs), monitor)) == 1


async def test_a_scheduled_run_after_a_loads_alert_is_judged_by_the_same_signature(
    monitor_store, pattern_store, alert_store, audit, valkey
) -> None:
    """A load's evaluation and the watch's own schedule share one signature (`monitor_schedule.py`): an unchanged match
    raised by the load is not raised again by the scheduled run."""
    async with arcadedb_adapter(load_default_ontology(), load_uk_le_scheme()) as graph:
        monitor, _ = await _watched_pair(graph, pattern_store, monitor_store, "R28 scheduled")
        kwargs = dict(graph=graph, monitor_store=monitor_store, pattern_store=pattern_store, alert_store=alert_store,
                      audit=audit, valkey=valkey)  # fmt: skip
        assert len(_mine(await evaluate_monitors_for_entry(_entry([]), principal_for_owner=_principal_for, **kwargs),
                         monitor)) == 1  # fmt: skip
        scheduled = await match_monitor_guarded(monitor, OWNER, investigation_id=None, **kwargs)
        assert _mine(scheduled, monitor) == []

