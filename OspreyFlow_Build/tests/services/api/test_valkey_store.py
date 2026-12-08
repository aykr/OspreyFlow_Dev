"""`ValkeyWorkingSetStore` against a live Valkey — `make dev-up`.

`test_service.py` already proves `WorkingSetService`'s own logic (the cap
check, the reconnect decision) against a fast in-memory
fake, deliberately without needing Valkey. This file is the other half:
does the *real* store's Valkey mechanics — Streams (`XADD` with an explicit
`{seq}-0` id, `XRANGE (since_seq-0 +`, `MAXLEN ~` trimming) and the access index
(one transaction with each write, its version and epoch, the `WATCH`ed rebuild) —
actually behave the way `FakeWorkingSetStore` was written to model them.
"""

from __future__ import annotations

import asyncio
import json
import os
import random
import shutil
from collections.abc import AsyncIterator
from datetime import UTC, datetime

import msgpack
import pytest
from services.api.notify import notify_channel, publish_delta
from services.api.working_set.access_index import (
    ABSENT,
    encode_signature,
    signature_id,
    signature_of,
)
from services.api.working_set.access_scripts import ADD_NODES
from services.api.working_set.models import (
    DeltaAdd,
    DeltaRemove,
    DeltaRemoveSent,
    DeltaReplaceEdge,
    DeltaReplaceEdgeSent,
    DeltaSnapshot,
    decode_delta,
)
from services.api.working_set.service import WorkingSetService
from services.api.working_set.store import ValkeyWorkingSetStore
from valkey.asyncio import Valkey
from valkey.exceptions import ResponseError

from ontology.handling import principal_may_view
from schemas.domain import (
    AuditStub,
    Edge,
    Handling,
    Node,
    Provenance,
    ProvenanceState,
    SourceRef,
    Subgraph,
)

from .working_set.access_index_ops import (
    apply_random_operation,
    assert_index_matches_bodies,
    random_edge,
    random_node,
)
from .working_set.fakes import FakeGraphPort
from .working_set.test_access_index import READERS, _world
from .working_set.test_visible_link import OFFICIAL_READER, SCHEME, SECRET_READER, edge, node
from .working_set.test_visible_link import edge as index_edge
from .working_set.test_visible_link import node as index_node


def _node(node_id: str) -> Node:
    return Node(
        id=node_id,
        type="Person",
        provenance=Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[SourceRef(document_id="doc-1", locator="p.1", excerpt_hash="a" * 64)],
            first_seen=datetime(2026, 1, 1, tzinfo=UTC),
        ),
        handling=Handling(
            classification="OFFICIAL", handling_code="P", originator="unit-1", owning_unit="unit-1"
        ),
        audit=AuditStub(created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="loader-1"),
    )


def _edge(edge_id: str, source: str, target: str) -> Edge:
    return Edge(
        id=edge_id,
        type="ASSOCIATE_OF",
        source=source,
        target=target,
        provenance=Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[SourceRef(document_id="doc-1", locator="p.1", excerpt_hash="a" * 64)],
            first_seen=datetime(2026, 1, 1, tzinfo=UTC),
        ),
        handling=Handling(
            classification="OFFICIAL", handling_code="P", originator="unit-1", owning_unit="unit-1"
        ),
        audit=AuditStub(created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="loader-1"),
    )


async def _connected_valkey() -> Valkey:
    """The Valkey these live cases run against, at `VALKEY_PORT` (6379, as every neighbour reads it,
    when unset). An offline run pins `VALKEY_PORT=9` as the other stores pin theirs, so that it
    cannot reach a running deployment's Valkey, and then fails here, saying why, and not on the
    first command with a bare connection error."""
    port = int(os.environ.get("VALKEY_PORT", "6379"))
    # `VALKEY_HOST`, as the other store cases read it (localhost when unset, as CI's service runs).
    host = os.environ.get("VALKEY_HOST", "localhost")
    client = Valkey(host=host, port=port, db=0)
    try:
        await client.ping()
    except Exception as error:
        await client.aclose()
        pytest.fail(
            f"no Valkey at {host}:{port} (VALKEY_HOST, VALKEY_PORT): these cases need one; "
            f"{type(error).__name__}: {error}",
            pytrace=False,
        )
    return client


@pytest.fixture
async def store() -> ValkeyWorkingSetStore:
    client = await _connected_valkey()
    investigation_id = f"test-{datetime.now(UTC).timestamp()}"
    working_store = ValkeyWorkingSetStore(client)
    yield working_store, investigation_id  # type: ignore[misc]
    await working_store.clear(investigation_id)
    await client.aclose()


async def test_nodes_round_trip_through_the_msgpack_encoded_hash(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    working_store, investigation_id = store
    await working_store.add_nodes(investigation_id, [_node("n1"), _node("n2")])

    fetched = await working_store.source_fidelity_nodes(investigation_id)

    assert set(fetched) == {"n1", "n2"}
    assert fetched["n1"].type == "Person"
    assert fetched["n1"].provenance.state == ProvenanceState.ASSERTED


async def test_node_ids_is_cheap_and_matches_source_fidelity_nodes(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    working_store, investigation_id = store
    await working_store.add_nodes(investigation_id, [_node("n1"), _node("n2"), _node("n3")])

    ids = await working_store.node_ids(investigation_id)

    assert ids == {"n1", "n2", "n3"}
    assert await working_store.node_count(investigation_id) == 3


async def test_remove_nodes_deletes_from_the_hash(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    working_store, investigation_id = store
    await working_store.add_nodes(investigation_id, [_node("n1"), _node("n2")])

    await working_store.remove_nodes(investigation_id, ["n1"])

    assert await working_store.node_ids(investigation_id) == {"n2"}


async def test_remove_edges_deletes_from_the_hash(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    working_store, investigation_id = store
    await working_store.add_nodes(investigation_id, [_node("n1"), _node("n2")])
    await working_store.add_edges(
        investigation_id, [_edge("e1", "n1", "n2"), _edge("e2", "n1", "n2")]
    )

    await working_store.remove_edges(investigation_id, ["e1"])

    assert await working_store.edge_ids(investigation_id) == {"e2"}


async def test_one_link_and_one_node_can_be_fetched_by_id_and_a_missing_one_is_none(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    """`get_edge`/`get_node` are the single-hash lookups link notes use for their access check
    (`WorkingSetService.visible_edge`); `None` — not an error — is what a missing id must give."""
    working_store, investigation_id = store
    await working_store.add_nodes(investigation_id, [_node("n1"), _node("n2")])
    await working_store.add_edges(investigation_id, [_edge("e1", "n1", "n2")])

    edge = await working_store.get_edge(investigation_id, "e1")
    node = await working_store.get_node(investigation_id, "n1")

    assert edge is not None and (edge.id, edge.source, edge.target) == ("e1", "n1", "n2")
    assert node is not None and node.id == "n1"
    assert await working_store.get_edge(investigation_id, "missing") is None
    assert await working_store.get_node(investigation_id, "missing") is None
    assert await working_store.get_edge("another-investigation", "e1") is None


async def test_named_nodes_and_links_are_read_together_and_the_missing_ones_left_out(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    """`get_members` is the one read behind what the document reader may name of an email
    (`WorkingSetService.visible_ends_and_link`): each id's own body, whatever order and however
    often it is asked, and nothing for an id this case does not hold."""
    working_store, investigation_id = store
    await working_store.add_nodes(investigation_id, [_node("n1"), _node("n2")])
    await working_store.add_edges(investigation_id, [_edge("e1", "n1", "n2")])

    nodes, edges = await working_store.get_members(
        investigation_id, ["missing", "n2", "n1", "n2"], ["e1", "missing"]
    )

    assert {key: n.id for key, n in nodes.items()} == {"n1": "n1", "n2": "n2"}
    assert {key: (e.id, e.source, e.target) for key, e in edges.items()} == {
        "e1": ("e1", "n1", "n2")
    }
    assert await working_store.get_members(investigation_id, ["missing"], ["missing"]) == ({}, {})
    assert await working_store.get_members("another-investigation", ["n1"], ["e1"]) == ({}, {})


async def test_seq_is_monotonic_and_per_investigation(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    working_store, investigation_id = store
    other_investigation = f"{investigation_id}-other"

    assert await working_store.next_seq(investigation_id) == 1
    assert await working_store.next_seq(investigation_id) == 2
    assert await working_store.next_seq(other_investigation) == 1  # independent counter

    await working_store.clear(other_investigation)


async def test_deltas_after_returns_exactly_the_missed_deltas_in_order(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    working_store, investigation_id = store
    for i in range(1, 4):
        seq = await working_store.next_seq(investigation_id)
        assert seq == i
        await working_store.append_delta(
            investigation_id, DeltaAdd(seq=seq, nodes=[_node(f"n{i}")], edges=[])
        )

    result = await working_store.deltas_after(investigation_id, 1)

    assert result is not None
    assert [d.seq for d in result] == [2, 3]


async def test_deltas_after_a_seq_already_caught_up_to_returns_empty(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    working_store, investigation_id = store
    seq = await working_store.next_seq(investigation_id)
    await working_store.append_delta(
        investigation_id, DeltaAdd(seq=seq, nodes=[_node("n1")], edges=[])
    )

    result = await working_store.deltas_after(investigation_id, seq)

    assert result == []


async def test_deltas_after_a_seq_with_no_stream_at_all_signals_a_gap(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    """Never recorded anything for this investigation, but `current_seq`
    still reports 0, so `since_seq >= current` (e.g. `since_seq=0`) is the
    "already caught up" case, not a gap — this test's `since_seq=1` with a
    `current_seq` that's advanced past it via a different mechanism is
    what actually exercises "nothing retained for what was asked"."""
    working_store, investigation_id = store
    # Advance the seq counter without ever appending a delta for it —
    # models a delta whose `append_delta` failed after `next_seq`
    # succeeded, the one place a real gap with a real counter mismatch
    # can occur.
    await working_store.next_seq(investigation_id)
    await working_store.next_seq(investigation_id)

    result = await working_store.deltas_after(investigation_id, 0)

    assert result is None


# --- the access index (ADR-124 Amendment 4) ----------------------------------------------------
#
# `working_set/test_access_index.py` holds the in-memory fake to the index's rules. These are the
# real store's half, running the real Lua scripts: that every write is one atomic script with its
# counts, entries and adjacency, that the keys are cleared and expire with the case, that a case
# written before the index existed is indexed on first read, that the figures the service computes
# from the counts are the projection's, and that the rebuild is safe against a write landing
# meanwhile.


@pytest.fixture
async def indexed_store() -> AsyncIterator[tuple[ValkeyWorkingSetStore, Valkey, str]]:
    client = await _connected_valkey()
    case = f"test-index-{datetime.now(UTC).timestamp()}"
    working_store = ValkeyWorkingSetStore(client)
    yield working_store, client, case
    await working_store.clear(case)
    await client.aclose()


async def test_every_structure_equals_what_the_bodies_say_after_any_run_of_operations(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a script that changes the bodies and not the counts (a remove that leaves
    its count, a replacement that keeps the old triple, a node's removal that does not move its
    links' triples, a signature change that does not). Ten seeded runs of thirty operations; the
    keys are read directly (not through `access_counts`, which rebuilds and so would heal the very
    fault) and compared with the bodies' oracle after every one."""
    working_store, _, case = indexed_store
    for seed in range(10):
        rng = random.Random(seed)
        await working_store.clear(case)
        for step in range(30):
            kind = await apply_random_operation(working_store, case, rng)
            await assert_index_matches_bodies(
                working_store, case, f"seed {seed} step {step} {kind}"
            )
    assert working_store.access_index_rebuilds == 0


async def test_ids_with_any_characters_go_through_the_scripts_whole(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: an encoding that an id can break (a separator in an id, one node's id the
    start of another's, an id that looks like a length prefix)."""
    working_store, _, case = indexed_store
    awkward = ["a", "ab", "a:b", "1:a", "a\x1fb", 'q"uo', "ünï", "10:aaaaaaaaaa", "aaaaaaaaaa"]
    await working_store.add_nodes(case, [index_node(i) for i in awkward[:6]])
    await working_store.add_edges(
        case,
        [
            index_edge(f"e:{i}", a, b)
            for i, (a, b) in enumerate(zip(awkward, awkward[1:], strict=False))
        ],
    )
    await working_store.remove_nodes(case, ["a:b"])
    await working_store.add_nodes(case, [index_node("1:a", "SECRET")])
    await assert_index_matches_bodies(working_store, case, "awkward ids")


async def test_a_case_written_before_the_index_existed_is_indexed_on_first_read(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """The bodies alone, as an upgrade leaves a live case: the first read builds the index from
    them, writes it, and the second reads it back without building."""
    working_store, client, case = indexed_store
    nodes, edges = await _bodies_without_an_index(client, case)
    assert await client.hlen(f"ws:{case}:access_nodes") == 0

    first = await working_store.access_counts(case)

    assert working_store.access_index_rebuilds == 1
    assert first.epoch and sum(first.node_counts.values()) == len(nodes)
    assert sum(first.edge_counts.values()) == len(edges)
    await assert_index_matches_bodies(working_store, case, "after the first read")
    again = await working_store.access_counts(case)
    assert working_store.access_index_rebuilds == 1 and again.epoch == first.epoch


async def test_the_index_keys_stay_with_the_case_and_clear_removes_them(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("b")])
    await working_store.add_edges(case, [index_edge("ab", "a", "b")])
    parts = (
        "access_nodes",
        "access_edges",
        "access_signatures",
        "sig_numbers",
        "access_meta",
        "node_counts",
        "edge_counts",
        "adjacency",
    )
    # R96: a case's items stay until removed (spec 03 §4, amended 6 December 2026): no key of its set has an expiry (-1), so a set
    # nobody touches for a day is still there. Until then each had 24 hours, and the Preview's demo graph opened empty.
    for part in parts:
        assert await client.ttl(f"ws:{case}:{part}") == -1, part

    await working_store.clear(case)

    for part in parts:
        assert await client.exists(f"ws:{case}:{part}") == 0, part


async def test_the_counts_are_small_and_the_entries_are_looked_up_by_id_only(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    working_store, _, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("s", "SECRET")])
    await working_store.add_edges(case, [index_edge("as", "a", "s"), index_edge("gone", "a", "x")])

    counts = await working_store.access_counts(case)
    entries = await working_store.access_entries(case, ["a", "zzz"], ["as", "nope"])

    assert sum(counts.node_counts.values()) == 2 and len(counts.signatures) == 2
    assert any(ABSENT in triple for triple in counts.edge_counts)
    assert set(entries.nodes) == {"a"} and set(entries.edges) == {"as"}
    assert set(entries.ends) == {"a", "s"}
    assert set(await working_store.stored_node_signatures(case)) == {"a", "s"}


@pytest.mark.parametrize("reader", READERS)
async def test_the_readers_counts_and_membership_are_the_projections(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str], reader: str
) -> None:
    working_store, _, case = indexed_store
    nodes, edges = _world()
    await working_store.add_nodes(case, nodes)
    await working_store.add_edges(case, edges)
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    principal = READERS[reader]

    counts = await service._reader_counts(case, principal)

    projected_nodes, projected_edges, _ = service._project(nodes, edges, principal)
    assert (counts.nodes, counts.edges) == (len(projected_nodes), len(projected_edges))
    entries = await working_store.access_entries(
        case, [n.id for n in nodes] + ["gone"], [e.id for e in edges] + ["unknown"]
    )
    visible_nodes, visible_edges = counts.visibly_stored(entries)
    assert visible_nodes == {n.id for n in projected_nodes}
    assert visible_edges == {e.id for e in projected_edges}
    assert await counts.visible_node_ids() == {n.id for n in projected_nodes}
    # The figures came from the counts as the scripts wrote them: a rebuild would have mended a
    # fault in them silently, which is what this guards against.
    assert working_store.access_index_rebuilds == 0


async def test_after_random_operations_the_counts_are_the_projections_for_each_reader(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """The core property, against the real scripts: after each of thirty random operations the
    reader's counts equal the projection's for six readers."""
    working_store, _, case = indexed_store
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    rng = random.Random(11)
    for step in range(30):
        kind = await apply_random_operation(working_store, case, rng)
        nodes = list((await working_store.source_fidelity_nodes(case)).values())
        edges = list((await working_store.source_fidelity_edges(case)).values())
        for name, reader in READERS.items():
            counts = await service._reader_counts(case, reader)
            projected_nodes, projected_edges, _ = service._project(nodes, edges, reader)
            where = (step, kind, name)
            assert (counts.nodes, counts.edges) == (
                len(projected_nodes),
                len(projected_edges),
            ), where
    assert working_store.access_index_rebuilds == 0  # nothing was mended behind the figures


async def test_restore_through_the_service_leaves_the_index_equal_to_the_bodies(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    working_store, _, case = indexed_store
    await working_store.add_nodes(case, [node("old-1"), node("old-2"), node("keep")])
    await working_store.add_edges(case, [edge("old-edge", "old-1", "keep")])
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)

    await service.restore(
        case,
        [node("new-1"), node("keep", "SECRET")],
        [edge("new-edge", "new-1", "keep")],
        SECRET_READER,
    )

    await assert_index_matches_bodies(working_store, case, "after restore")
    assert set((await working_store.access_counts(case)).node_counts)


async def test_the_versions_count_up_and_the_epoch_is_new_after_a_clear(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a cache key that a write, a new signature or a case starting again does not
    move. The version is counted up by every write, the signatures version when a signature is first
    stored, and the epoch is set by the first write and deleted by `clear`; none takes a sequence
    number."""
    working_store, client, case = indexed_store
    empty = await working_store.access_counts(case)
    assert (empty.epoch, empty.version, empty.sigs_version) == ("", 0, 0)

    await working_store.add_nodes(case, [index_node("a")])
    first = await working_store.access_counts(case)
    assert first.epoch and (first.version, first.sigs_version) == (1, 1)
    await working_store.add_nodes(case, [index_node("b")])  # the same signature
    await working_store.add_edges(case, [index_edge("ab", "a", "b", "SECRET")])  # a new one
    await working_store.remove_edges(case, ["ab"])
    after = await working_store.access_counts(case)
    assert after.epoch == first.epoch and (after.version, after.sigs_version) == (4, 2)
    assert await client.get(f"ws:{case}:seq") is None, "none of that took a sequence number"

    await working_store.clear(case)
    await working_store.add_nodes(case, [index_node("a")])
    again = await working_store.access_counts(case)
    assert again.epoch and again.epoch != first.epoch
    assert (again.version, again.sigs_version) == (1, 1)


async def test_a_cleared_and_re_added_case_is_counted_afresh_by_the_service(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a readable-set memo not keyed by the epoch. `clear` drops the signature
    numbers, which start again at 1, so signature 1 is another signature: here OFFICIAL before the
    clear and SECRET after it, asked of the same OFFICIAL reader, who was told 1 is readable."""
    working_store, _, case = indexed_store
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    await working_store.add_nodes(case, [index_node("a")])
    first = await service._reader_counts(case, OFFICIAL_READER)

    await working_store.clear(case)
    await working_store.add_nodes(case, [index_node("x", "SECRET"), index_node("y", "SECRET")])
    second = await service._reader_counts(case, OFFICIAL_READER)
    third = await service._reader_counts(case, SECRET_READER)

    assert first.nodes == 1 and second.nodes == 0 and third.nodes == 2


async def _bodies_without_an_index(client: Valkey, case: str, seed: int = 3) -> tuple[list, list]:
    """Bodies written straight to the hashes, as an upgrade leaves a live case: no index."""
    rng = random.Random(seed)
    nodes = [random_node(rng, f"n{i}") for i in range(6)]
    edges = [random_edge(rng, f"e{i}") for i in range(5)]
    await client.hset(
        f"ws:{case}:nodes",
        mapping={n.id: msgpack.packb(n.model_dump(mode="json"), use_bin_type=True) for n in nodes},
    )
    await client.hset(
        f"ws:{case}:edges",
        mapping={e.id: msgpack.packb(e.model_dump(mode="json"), use_bin_type=True) for e in edges},
    )
    return nodes, edges


async def test_a_write_between_the_rebuilds_read_and_its_write_ends_with_a_consistent_index(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a rebuild that reads the bodies, builds, and writes without noticing a
    write in between, which leaves an index that does not cover the new body. Both body hashes are
    `WATCH`ed, so the transaction fails and the rebuild starts over, reading the new body."""
    working_store, _, case = indexed_store
    await _bodies_without_an_index(working_store._client, case)
    landed: list[str] = []

    async def write_in_the_gap(investigation_id: str) -> None:
        if not landed:  # once: the first attempt's gap
            landed.append(investigation_id)
            await working_store.add_nodes(investigation_id, [index_node("late", "SECRET")])

    working_store._between_rebuild_read_and_write = write_in_the_gap

    counts = await working_store.access_counts(case)

    assert landed == [case], "the write landed in the first attempt's gap"
    assert sum(counts.node_counts.values()) == 7
    await assert_index_matches_bodies(working_store, case, "after the race")
    assert working_store.access_index_rebuilds == 1


async def test_a_rebuild_that_is_never_left_in_peace_raises_rather_than_serve_a_wrong_index(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    working_store, client, case = indexed_store
    await _bodies_without_an_index(client, case)
    counter = iter(range(1_000))

    async def always_write(investigation_id: str) -> None:
        await working_store.add_nodes(investigation_id, [index_node(f"w{next(counter)}")])

    working_store._between_rebuild_read_and_write = always_write

    with pytest.raises(RuntimeError, match="could not be rebuilt"):
        await working_store.access_counts(case)


async def test_each_rebuild_is_logged_and_counted(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A planted mismatch (bodies and no index) is rebuilt with a warning that names the case and
    its size, and the store counts it; a second read, with the index in place, logs nothing."""
    working_store, client, case = indexed_store
    nodes, _ = await _bodies_without_an_index(client, case)

    with caplog.at_level("WARNING", logger="services.api.working_set.store"):
        await working_store.access_counts(case)

    warnings = [r for r in caplog.records if r.levelname == "WARNING"]
    assert len(warnings) == 1
    assert case in warnings[0].getMessage() and f"{len(nodes)} nodes" in warnings[0].getMessage()
    assert working_store.access_index_rebuilds == 1

    caplog.clear()
    with caplog.at_level("WARNING", logger="services.api.working_set.store"):
        await working_store.access_counts(case)
    assert caplog.records == [] and working_store.access_index_rebuilds == 1


_DAMAGES = [
    "a signature definition lost",
    "a signature number lost",
    "a count lost",
    "a node entry lost",
    "a link entry lost",
    "sig_counter lost",
    "sigs_version lost",
    "the adjacency lost",
    "the scalar hash lost",
    "the epoch lost",
]


@pytest.mark.parametrize("damage", _DAMAGES)
async def test_an_index_that_does_not_add_up_is_rebuilt_and_never_miscounts(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str], damage: str
) -> None:
    """Violation caught (rule 3): a structure that lost a key (an expiry of one, an eviction, an
    operator's `HDEL`) served as it is. Each of the ways the index can lose something is noticed
    by a check that does not read an element, the index is rebuilt, and afterwards a hidden
    signature is never counted for an OFFICIAL reader: the case holds one node above them and a
    link to it, and their figures are one node and no link."""
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("b", "SECRET")])
    await working_store.add_edges(case, [index_edge("ab", "a", "b")])
    counts = await working_store.access_counts(case)
    key = next(iter(counts.node_counts))
    meta = f"ws:{case}:access_meta"
    if damage == "a signature definition lost":
        await client.hdel(f"ws:{case}:access_signatures", key)
    elif damage == "a signature number lost":
        await client.hdel(
            f"ws:{case}:sig_numbers", next(iter(await client.hkeys(f"ws:{case}:sig_numbers")))
        )
    elif damage == "a count lost":
        await client.hdel(f"ws:{case}:node_counts", key)
    elif damage == "a node entry lost":
        await client.hdel(f"ws:{case}:access_nodes", "a")
    elif damage == "a link entry lost":
        await client.hdel(f"ws:{case}:access_edges", "ab")
    elif damage == "sig_counter lost":
        await client.hdel(meta, "sig_counter")
    elif damage == "sigs_version lost":
        await client.hdel(meta, "sigs_version")
    elif damage == "the adjacency lost":
        await client.delete(f"ws:{case}:adjacency")
    elif damage == "the scalar hash lost":
        await client.delete(meta)
    else:
        await client.hdel(meta, "epoch")

    healed = await working_store.access_counts(case)

    assert working_store.access_index_rebuilds == 1, damage
    assert sum(healed.node_counts.values()) == 2 and sum(healed.edge_counts.values()) == 1
    await assert_index_matches_bodies(working_store, case, f"after {damage}")
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    official = await service._reader_counts(case, OFFICIAL_READER)
    cleared = await service._reader_counts(case, SECRET_READER)
    assert (official.nodes, official.edges) == (1, 0), damage
    assert (cleared.nodes, cleared.edges) == (2, 1), damage


async def test_a_signature_number_whose_definition_is_lost_makes_the_next_write_rebuild(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught (rule 3): a write that reuses a signature number whose definition is gone
    and files an element under a signature nothing can judge. The script refuses it, and the
    store rebuilds and writes again, so the index is whole when the write returns."""
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a")])
    key = next(iter((await working_store.access_counts(case)).node_counts))
    await client.hdel(f"ws:{case}:access_signatures", key)

    await working_store.add_nodes(case, [index_node("b")])  # the same signature as `a`

    assert working_store.access_index_rebuilds == 1
    await assert_index_matches_bodies(working_store, case, "after the write that found the loss")


async def test_a_script_that_meets_a_missing_link_entry_refuses_and_the_write_rebuilds(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a script that reads a link's entry blindly. A node's removal moves the
    triples of the links at it; one whose entry is gone is not a thing to count out of, so the
    script stops before it changes anything, and the store rebuilds and removes again."""
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("b"), index_node("c")])
    await working_store.add_edges(case, [index_edge("ab", "a", "b"), index_edge("ac", "a", "c")])
    await client.hdel(f"ws:{case}:access_edges", "ab")  # adjacency still names it

    await working_store.remove_nodes(case, ["a"])

    assert working_store.access_index_rebuilds == 1
    await assert_index_matches_bodies(working_store, case, "after the refused removal")


async def test_every_write_is_chunked_and_each_chunk_leaves_the_index_whole(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a script that does the work of a restore (tens of thousands of
    elements) in one go, which holds Valkey for as long as it takes. Each script takes at most a
    thousand elements, and the bodies and the index agree after every one."""
    working_store, client, case = indexed_store
    seen: list[tuple[str, int]] = []

    async def whole_after_each_chunk(name: str, size: int) -> None:
        seen.append((name, size))
        await assert_index_matches_bodies(working_store, case, f"after chunk {len(seen)}")

    working_store._after_script = whole_after_each_chunk
    await working_store.add_nodes(case, [index_node(f"n{i}") for i in range(2_500)])
    await working_store.add_edges(
        case, [index_edge(f"e{i}", f"n{i}", f"n{i + 1}") for i in range(2_100)]
    )
    await working_store.remove_nodes(case, [f"n{i}" for i in range(1_500)])
    await working_store.remove_edges(case, [f"e{i}" for i in range(1_001)])

    sizes = {name: [n for nm, n in seen if nm == name] for name in {nm for nm, _ in seen}}
    assert sizes == {
        "add_nodes": [1_000, 1_000, 500],
        "add_edges": [1_000, 1_000, 100],
        "remove_nodes": [1_000, 500],
        "remove_edges": [1_000, 1],
    }
    assert all(seconds >= 0 for _, _, seconds in working_store.script_runs)
    assert max(n for _, n in seen) <= 1_000


async def test_a_rebuild_never_changes_an_existing_signatures_number(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a rebuild that numbers the signatures afresh. A reader that holds a
    signature's number (a readable set kept for it, a script running alongside) would be given
    another signature's. The rebuild keeps every existing number and only appends. The signatures
    here are created in the reverse of the order their ids sort in, so a renumbering by id moves
    them."""
    working_store, client, case = indexed_store
    held = [
        index_node(f"n{i}", c).model_copy(update={"datasets": [d]})
        for i, (c, d) in enumerate([("OFFICIAL", "x"), ("SECRET", "y"), ("OFFICIAL", "z")])
    ]
    by_id = sorted(held, key=lambda n: signature_id(signature_of(n.handling, n.datasets)))
    for n in reversed(by_id):
        await working_store.add_nodes(case, [n])
    before = await client.hgetall(f"ws:{case}:sig_numbers")
    assert sorted(before.values()) == [b"1", b"2", b"3"]

    await client.hdel(f"ws:{case}:access_nodes", "n0")  # something a rebuild must mend
    await working_store.add_nodes(case, [index_node("late").model_copy(update={"datasets": ["w"]})])
    await working_store.access_counts(case)

    assert working_store.access_index_rebuilds == 1
    after = await client.hgetall(f"ws:{case}:sig_numbers")
    assert all(after[sid] == number for sid, number in before.items())
    assert len(after) == 4  # the new signature appended
    await assert_index_matches_bodies(working_store, case, "after the rebuild")


async def test_a_write_keeps_every_key_in_its_own_script_and_needs_no_second_trip(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a write followed by a separate pipeline for the keys' lifetimes, a round trip
    for each write and a window in which the keys the script did not touch keep an expiry. The script
    takes the sequence, delta and threshold keys too, and removes any expiry they hold (one an older
    Conduit set: R96, spec 03 §4 amended), so a set untouched past a day is still there."""
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a")])
    await working_store.next_seq(case)
    await working_store.set_threshold(case, 0.9)
    for part in ("seq", "threshold"):
        await client.expire(f"ws:{case}:{part}", 100)
    pipelines: list[int] = []
    real = client.pipeline

    def counting(*args: object, **kwargs: object) -> object:
        pipelines.append(1)
        return real(*args, **kwargs)

    client.pipeline = counting  # type: ignore[method-assign]
    try:
        await working_store.add_nodes(case, [index_node("b")])
    finally:
        client.pipeline = real  # type: ignore[method-assign]

    assert pipelines == [], "the write needed no pipeline of its own for the keys' lifetimes"
    for part in ("seq", "threshold", "nodes", "access_nodes", "node_counts", "access_meta"):
        assert await client.ttl(f"ws:{case}:{part}") == -1, part


async def test_an_upgrade_keeps_every_case_set_an_older_conduit_left_to_expire(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: the expiry gone from new writes only, so a case nobody writes to after the
    upgrade still loses its set when the 24 hours an older Conduit gave it run out (the Preview's demo
    graph, 6 December 2026). The Conduit's start removes every `ws:` key's expiry
    (`ValkeyWorkingSetStore.keep_every_case`), and touches no other key."""
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("b")])
    await working_store.add_edges(case, [index_edge("ab", "a", "b")])
    keys = [k.decode() if isinstance(k, bytes) else str(k) async for k in client.scan_iter(match=f"ws:{case}:*")]
    assert len(keys) > 5
    for key in keys:
        await client.expire(key, 86_400)
    other = f"not-a-working-set-{case}"
    await client.set(other, "1", ex=600)
    try:
        kept = await working_store.keep_every_case()
        assert kept >= len(keys)
        for key in keys:
            assert await client.ttl(key) == -1, key
        assert await client.ttl(other) > 0, "a key outside the working sets was touched"
    finally:
        await client.delete(other)


async def test_the_start_s_sweep_waits_for_no_valkey_and_tries_again(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str], caplog: pytest.LogCaptureFixture
) -> None:
    """Violation caught (round 2 of landing A, cause 2): the Conduit's start awaiting
    `keep_every_case`, so a Conduit with Valkey unreachable never came up
    (`harness/test_postgres_connections_live.py`, red at 6ceb5b37e). The start runs
    `keep_every_case_in_background` as a task: against a closed port it keeps logging and trying,
    never raising; against the real Valkey it sweeps and ends with the count."""
    import asyncio
    import socket

    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        closed = probe.getsockname()[1]
    unreachable = ValkeyWorkingSetStore(Valkey(host="127.0.0.1", port=closed))
    task = asyncio.create_task(unreachable.keep_every_case_in_background(retry_seconds=0.01))
    await asyncio.sleep(0.3)
    assert not task.done(), "the background sweep ended (or raised) while Valkey was unreachable"
    warned = [r for r in caplog.records if "could not clear old working-set expiries" in r.getMessage()]
    assert len(warned) >= 2, "each failed sweep is logged and tried again"
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a")])
    keys = [k async for k in client.scan_iter(match=f"ws:{case}:*")]
    for key in keys:
        await client.expire(key, 86_400)
    assert await working_store.keep_every_case_in_background(retry_seconds=0.01) >= len(keys)
    for key in keys:
        assert await client.ttl(key) == -1, key


def _add_nodes_args(*nodes: Node) -> list[object]:
    """What `add_nodes` sends a script for these nodes, for a test that runs the script itself."""
    args: list[object] = []
    for n in nodes:
        signature = signature_of(n.handling, n.datasets)
        args += [
            n.id,
            msgpack.packb(n.model_dump(mode="json"), use_bin_type=True),
            signature_id(signature),
            encode_signature(signature),
        ]
    return args


async def test_a_new_signature_never_takes_the_number_of_one_that_is_defined(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught (rule 3): the scalar hash lost, so the signature counter starts again at 1
    and a new SECRET signature is given number 1, overwriting the definition of the OFFICIAL
    signature that number names. A request in flight that judged the number by the old table
    would count a SECRET element as OFFICIAL. The script refuses before it writes the definition,
    and the old number's definition is what it was."""
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a")])
    definitions = f"ws:{case}:access_signatures"
    before = await client.hgetall(definitions)
    await client.delete(f"ws:{case}:access_meta")

    with pytest.raises(ResponseError, match="access index damaged"):
        await working_store._run_once(
            "add_nodes", ADD_NODES, case, _add_nodes_args(index_node("s", "SECRET")), 1
        )

    assert await client.hgetall(definitions) == before


async def test_a_new_signature_after_the_scalar_hash_is_lost_is_never_counted_as_official(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """The same loss through `add_nodes`: one rebuild, and an OFFICIAL reader's figures exclude
    the new SECRET node whatever number it was filed under."""
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a")])
    await client.delete(f"ws:{case}:access_meta")

    await working_store.add_nodes(case, [index_node("s", "SECRET")])

    assert working_store.access_index_rebuilds == 1
    await assert_index_matches_bodies(working_store, case, "after the refused write")
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    official = await service._reader_counts(case, OFFICIAL_READER)
    cleared = await service._reader_counts(case, SECRET_READER)
    assert official.nodes == 1 and cleared.nodes == 2


async def test_a_script_that_stops_on_a_damaged_entry_has_not_written_the_body(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: `ADD_NODES` writing a node's body before it moves the counts of the links
    at the node, which can stop the script. The body of `a` is then the new one with the counts
    and the entry still the old one's. Nothing of the node is written until the move has
    succeeded."""
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("b")])
    await working_store.add_edges(case, [index_edge("ab", "a", "b")])
    await client.hdel(f"ws:{case}:access_edges", "ab")  # adjacency still names it

    with pytest.raises(ResponseError, match="access index damaged"):
        await working_store._run_once(
            "add_nodes", ADD_NODES, case, _add_nodes_args(index_node("a", "SECRET")), 1
        )

    stored = await working_store.get_node(case, "a")
    assert stored is not None and stored.handling.classification == "OFFICIAL"


async def test_a_renumbering_between_the_counts_read_and_the_entries_read_gives_the_right_figures(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught (rule 3): a request that read the signature table, then a rebuild that
    renumbered the signatures, then the entries of the ids it asks about: the entry's number now
    names the other signature, so a hidden SECRET node is judged by the OFFICIAL definition the
    old table gave that number. The entries carry the epoch they were read at, and a difference
    from the counts' makes the request read the counts again and start over. Here the two
    signatures swap numbers in a rebuild that lands between the reads, and the OFFICIAL reader
    must be told the SECRET node is not in their view (one node new, one in view)."""
    working_store, client, case = indexed_store
    held = [index_node("x", "SECRET"), index_node("y")]
    by_id = sorted(held, key=lambda n: signature_id(signature_of(n.handling, n.datasets)))
    for n in reversed(by_id):  # created in the reverse of the order a renumbering gives
        await working_store.add_nodes(case, [n])
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    real = working_store.access_counts
    fired: list[int] = []

    async def counts_then_a_renumbering(case_id: str) -> object:
        result = await real(case_id)
        if not fired:
            fired.append(1)
            await client.delete(f"ws:{case}:access_meta")
            await real(case_id)  # the rebuild: numbered afresh, a new epoch
        return result

    working_store.access_counts = counts_then_a_renumbering  # type: ignore[method-assign]
    view = await service._reader_counts(case, OFFICIAL_READER)
    new_nodes, new_edges, _ = await view.would_add(["x"], ())

    assert working_store.access_index_rebuilds == 1
    assert (new_nodes, new_edges) == (1, 0), "x is SECRET: not in the OFFICIAL reader's view"
    assert view.nodes == 1


async def test_the_entries_carry_the_epoch_they_were_read_at(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("b")])
    await working_store.add_edges(case, [index_edge("ab", "a", "b")])
    counts = await working_store.access_counts(case)

    entries = await working_store.access_entries(case, ["a"], ["ab"])

    assert entries.epoch == counts.epoch != ""


async def test_a_restore_that_fails_part_way_has_lost_nothing_it_held(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a restore that removes what the target lacks before it adds the target,
    so that a failure part-way leaves the case smaller than it was. The adds come first and the
    removes last (links before nodes), so a failure at any add chunk leaves a superset of what
    the case held. (Only what the restorer may read is ever removed: decision 6, unit U6.)"""
    working_store, client, case = indexed_store
    held = [index_node(f"n{i}") for i in range(1_500)]
    await working_store.add_nodes(case, held)
    target = [index_node(f"n{i}") for i in range(1_000, 3_500)]
    vault = FakeGraphPort(Subgraph(nodes=[], edges=[]), graph_nodes=target)
    service = WorkingSetService(vault, working_store, SCHEME)
    runs: list[str] = []

    async def fail_at_the_second_add(name: str, size: int) -> None:
        runs.append(name)
        if runs.count("add_nodes") == 2 and name == "add_nodes":
            raise RuntimeError("injected failure at chunk 2")

    working_store._after_script = fail_at_the_second_add
    with pytest.raises(RuntimeError, match="injected failure"):
        await service.restore(case, target, [], SECRET_READER)

    assert {n.id for n in held} <= await working_store.node_ids(case)


async def test_a_restore_adds_before_it_removes_and_removes_links_before_nodes(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    working_store, client, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("b"), index_node("c")])
    await working_store.add_edges(case, [index_edge("ab", "a", "b"), index_edge("bc", "b", "c")])
    vault = FakeGraphPort(
        Subgraph(nodes=[], edges=[]),
        graph_nodes=[index_node("a"), index_node("b")],
        graph_edges=[index_edge("ab", "a", "b")],
    )
    service = WorkingSetService(vault, working_store, SCHEME)
    working_store.script_runs.clear()

    await service.restore(
        case, [index_node("a"), index_node("b")], [index_edge("ab", "a", "b")], SECRET_READER
    )

    assert [name for name, _, _ in working_store.script_runs] == [
        "add_nodes",
        "add_edges",
        "remove_edges",
        "remove_nodes",
    ]
    await assert_index_matches_bodies(working_store, case, "after the restore")


# --- ADR-124 decision 4: every delta is projected for its reader (stream and Pub/Sub) ---


async def test_a_removal_goes_through_the_stream_with_its_record_and_is_projected_per_reader(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught (rule 3): a removal whose record is lost on the stream (the stored JSON
    dropped it, or the decode did), so the projection after a reconnect can only pass ids on or
    drop them. Over the real stream the removal comes back with its record, and each reader is
    sent only the ids they may read."""
    working_store, client, case = indexed_store
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    await working_store.add_nodes(case, [index_node("pub"), index_node("sec", "SECRET")])
    removal = await service.remove(case, ["pub", "sec"], SECRET_READER)

    replayed = await working_store.deltas_after(case, 0)

    assert replayed == [removal]
    assert isinstance(replayed[0], DeltaRemove) and replayed[0].removed is not None
    caught_up = await service.sync(case, OFFICIAL_READER, last_acknowledged_seq=0)
    assert [type(d) for d in caught_up] == [DeltaRemoveSent]
    assert caught_up[0].node_ids == ["pub"]  # type: ignore[union-attr]
    assert "removed" not in caught_up[0].model_dump_json()
    cleared = await service.sync(case, SECRET_READER, last_acknowledged_seq=0)
    assert cleared[0].node_ids == ["pub", "sec"]  # type: ignore[union-attr]


async def test_a_removal_stored_without_its_record_makes_the_real_stream_answer_none(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: a removal written before the record existed passed on to a reconnecting
    reader, or its ids dropped. The real stream answers `None`, and the reader is sent a snapshot
    of their own view."""
    working_store, client, case = indexed_store
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    await working_store.add_nodes(case, [index_node("pub"), index_node("sec", "SECRET")])
    await working_store.next_seq(case)
    # Written as a deployment built before this change wrote them: raw JSON, with no `removed`
    # and no `edge_ids` key, straight into the stream.
    old_removal = {"seq": 1, "op": "remove", "node_ids": ["sec"]}
    old_replacement = {
        "seq": 2,
        "op": "replace_edge",
        "old_edge_id": "e0",
        "edge": index_edge("e1", "pub", "sec").model_dump(mode="json"),
    }
    for entry in (old_removal, old_replacement):
        await client.xadd(f"ws:{case}:deltas", {"json": json.dumps(entry)}, id=f"{entry['seq']}-0")
    await working_store.next_seq(case)
    await working_store.next_seq(case)

    assert await working_store.deltas_after(case, 0) is None
    assert await working_store.deltas_after(case, 1) is None
    sent = await service.sync(case, OFFICIAL_READER, last_acknowledged_seq=0)
    assert [type(d) for d in sent] == [DeltaSnapshot]


async def test_pub_sub_carries_the_record_and_each_socket_projects_it_for_its_own_reader(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught: the record is dropped on Pub/Sub (so the live forward cannot project a
    removal or a replacement), or is sent on, to a reader, as published. What is published is the
    stored form; what each socket is sent, built from the decoded message as the live forward
    builds it, holds no record and only what that reader may read."""
    working_store, client, case = indexed_store
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    await working_store.add_nodes(
        case,
        [index_node("pub"), index_node("b"), index_node("c"), index_node("sec", "SECRET")],
    )
    pubsub = client.pubsub()
    await pubsub.subscribe(notify_channel(case))
    removal = await service.remove(case, ["pub", "sec"], SECRET_READER)
    old = index_edge("old", "c", "b", "SECRET")
    replacement = await service.replace_edge(case, old, index_edge("new", "c", "b"))

    await publish_delta(client, case, removal)
    await publish_delta(client, case, replacement)

    received = []
    for _ in range(20):  # the first read is the subscription's own confirmation, ignored: a None
        message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=0.5)
        if message is None:
            continue
        assert message["type"] == "message"
        data = message["data"]
        received.append(
            decode_delta(json.loads(data.decode() if isinstance(data, bytes) else data))
        )
        if len(received) == 2:
            break
    await pubsub.aclose()
    assert received == [removal, replacement]
    assert isinstance(received[0], DeltaRemove) and received[0].removed is not None
    assert isinstance(received[1], DeltaReplaceEdge) and received[1].removed is not None
    official = [await service.project_live(case, d, OFFICIAL_READER) for d in received]
    cleared = [await service.project_live(case, d, SECRET_READER) for d in received]
    assert type(official[0]) is DeltaRemoveSent and official[0].node_ids == ["pub"]
    assert type(official[1]) is DeltaAdd  # the old link was SECRET: they are sent the new one
    assert official[1].edges[0].id == "new"
    assert type(cleared[0]) is DeltaRemoveSent and cleared[0].node_ids == ["pub", "sec"]
    assert type(cleared[1]) is DeltaReplaceEdgeSent
    for sent in (*official, *cleared):
        assert '"removed"' not in sent.model_dump_json()


async def test_the_removals_record_is_built_from_the_index_in_a_fixed_number_of_reads(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Violation caught (cost): a record built by reading and decoding each removed node's body,
    which is a round trip for every id. Over the real store, a removal of 500 nodes reads no body,
    and the record says what each was."""
    working_store, client, case = indexed_store
    nodes = [index_node(f"n{i}", "SECRET" if i % 2 else "OFFICIAL") for i in range(500)]
    await working_store.add_nodes(case, nodes)
    bodies_read: list[str] = []
    real = working_store.get_node

    async def counting(investigation_id: str, node_id: str) -> object:
        bodies_read.append(node_id)
        return await real(investigation_id, node_id)

    working_store.get_node = counting  # type: ignore[method-assign]
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)

    removal = await service.remove(case, [n.id for n in nodes], SECRET_READER)

    assert bodies_read == []
    assert removal.removed is not None and len(removal.removed.nodes) == 500
    assert removal.removed.nodes["n1"].handling.classification == "SECRET"
    assert removal.removed.nodes["n2"].handling.classification == "OFFICIAL"


async def test_the_withheld_flag_from_the_index_equals_the_judgement_over_the_bodies(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Rule 4, against the real scripts and store (ADR-124 decision 5): after each of thirty random
    operations, the flag `sync` sets from the counted index (no per-element read) equals the
    judgement made over every stored body by handling alone, for six readers, three of them scoped
    to datasets (which play no part) and one to none at all. A flag that moved with datasets, or
    that missed a link or a node a script counted wrongly, differs here."""
    working_store, _, case = indexed_store
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    rng = random.Random(23)
    seen: set[bool] = set()
    for step in range(30):
        kind = await apply_random_operation(working_store, case, rng)
        elements = [
            *(await working_store.source_fidelity_nodes(case)).values(),
            *(await working_store.source_fidelity_edges(case)).values(),
        ]
        for name, reader in READERS.items():
            expected = any(not principal_may_view(e.handling, reader, SCHEME) for e in elements)
            (snapshot,) = await service.sync(case, reader, last_acknowledged_seq=None)
            assert isinstance(snapshot, DeltaSnapshot)
            assert snapshot.withheld is expected, (step, kind, name)
            seen.add(expected)
    assert seen == {True, False}, "the run held both answers"
    assert working_store.access_index_rebuilds == 0  # nothing was mended behind the flag


async def test_a_low_cleared_readers_restore_leaves_the_hidden_items_stored_and_the_index_equal(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """Rule 4, over the real scripts and store (ADR-124 decision 6): an OFFICIAL reader restores a
    step recorded before a cleared colleague's work. The stored set still holds the colleague's
    node, their link and a readable link to the node, the index equals the bodies, nothing was
    mended behind it, the cleared reader's catch-up equals a fresh snapshot, and the flag still
    says the case holds material the restorer may not see. The case's own readable stale items
    are the only ones removed."""
    working_store, client, case = indexed_store
    held = [index_node("pub"), index_node("stale"), index_node("sec", "SECRET")]
    links = [
        index_edge("pub-sec", "pub", "sec"),
        index_edge("secret-link", "pub", "stale", "SECRET"),
        index_edge("stale-link", "pub", "stale"),
    ]
    vault = FakeGraphPort(Subgraph(nodes=[], edges=[]), graph_nodes=held, graph_edges=links)
    service = WorkingSetService(vault, working_store, SCHEME)
    await service.seed(case, held, links, SECRET_READER)  # seq 1

    restored = await service.restore(case, [index_node("pub")], [], OFFICIAL_READER)

    assert set(await working_store.node_ids(case)) == {"pub", "sec"}
    assert set(await working_store.edge_ids(case)) == {"pub-sec", "secret-link"}
    await assert_index_matches_bodies(working_store, case, "after the restore")
    assert working_store.access_index_rebuilds == 0
    assert {n.id for n in restored.response.nodes} == {"pub"}
    (flag,) = await service.sync(case, OFFICIAL_READER, last_acknowledged_seq=None)
    assert isinstance(flag, DeltaSnapshot) and flag.withheld is True
    caught_up = await service.sync(case, SECRET_READER, last_acknowledged_seq=1)
    (fresh,) = await service.sync(case, SECRET_READER, last_acknowledged_seq=None)
    assert isinstance(fresh, DeltaSnapshot)
    final = caught_up[-1]
    assert isinstance(final, DeltaSnapshot)
    assert {n.id for n in final.nodes} == {n.id for n in fresh.nodes} == {"pub", "sec"}
    assert {e.id for e in final.edges} == {e.id for e in fresh.edges}


async def test_a_view_over_the_cap_is_counted_from_the_real_index_and_not_the_stored_whole(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """ADR-124 decision 2, "a view pushed past the cap", over the real scripts and store: with the
    node cap at three, `sync`'s full snapshot and its catch-up answer `DeltaViewOverCap` with the
    reader's own figure (four), the same with and without five stored nodes the reader may not
    read; a view of three is sent as a snapshot."""
    from services.api.working_set import service as service_module
    from services.api.working_set.models import DeltaViewOverCap

    monkeypatch.setattr(service_module, "MAX_NODES", 3)
    working_store, _, case = indexed_store
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    await working_store.add_nodes(case, [index_node(f"n{i}") for i in range(3)])
    await working_store.add_nodes(case, [index_node(f"h{i}", "SECRET") for i in range(5)])
    (fits,) = await service.sync(case, OFFICIAL_READER, last_acknowledged_seq=None)
    assert isinstance(fits, DeltaSnapshot) and len(fits.nodes) == 3

    await working_store.next_seq(case)
    await working_store.append_delta(case, DeltaAdd(seq=1, nodes=[index_node("n3")]))
    await working_store.add_nodes(case, [index_node("n3")])
    (full,) = await service.sync(case, OFFICIAL_READER, last_acknowledged_seq=None)
    (caught_up,) = await service.sync(case, OFFICIAL_READER, last_acknowledged_seq=0)

    for sent in (full, caught_up):
        assert isinstance(sent, DeltaViewOverCap)
        assert (sent.would_be.cap_kind, sent.would_be.cap, sent.would_be.would_be) == (
            "nodes",
            3,
            4,
        )
    assert working_store.access_index_rebuilds == 0


async def test_the_strip_script_cleans_links_and_stream_and_a_catch_up_gets_a_snapshot(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """ADR-124 decision 11, U10, over the real scripts, store and stream (the Vault half is the
    conformance case). A case holds an old successor naming the link it replaced, and its delta
    stream holds the replacement that carried it. Before the run a client one step behind is sent
    the delta; after it, neither the stored link nor the stream names the old link, the counted
    index is what it was, the same client is sent a full snapshot from the clean copies, and a
    second run changes nothing and reports 0."""
    from scripts.strip_change_provenance import strip
    from services.api.working_set.models import RemovedElement

    working_store, client, case = indexed_store
    service = WorkingSetService(FakeGraphPort(Subgraph(nodes=[], edges=[])), working_store, SCHEME)
    successor = index_edge("new", "a", "b")
    successor = successor.model_copy(
        update={
            "provenance": successor.provenance.model_copy(
                update={
                    "sources": [
                        *successor.provenance.sources,
                        SourceRef(
                            document_id="manual:change:old", locator="analyst-1", excerpt_hash=""
                        ),
                    ]
                }
            )
        }
    )
    await working_store.add_nodes(case, [index_node("a"), index_node("b")])
    await working_store.add_edges(case, [successor])
    seq = await working_store.next_seq(case)
    await working_store.append_delta(
        case,
        DeltaReplaceEdge(
            seq=seq,
            old_edge_id="old",
            edge=successor,
            removed=RemovedElement(
                handling=successor.handling, datasets=[], source="a", target="b"
            ),
        ),
    )
    counts_before = await working_store.access_counts(case)
    (before,) = await service.sync(case, OFFICIAL_READER, last_acknowledged_seq=seq - 1)
    assert "manual:change:old" in before.model_dump_json(), "the fault the script cleans"

    report = await strip(FakeGraphPort(Subgraph(nodes=[], edges=[])), client, working_store)

    assert report.working_set_links >= 1 and report.streams_deleted >= 1
    stored = await working_store.get_edge(case, "new")
    assert stored is not None
    assert [s.document_id for s in stored.provenance.sources] == ["doc-1"]
    assert await client.exists(f"ws:{case}:deltas") == 0
    assert await working_store.deltas_after(case, seq - 1) is None, "a gap"
    (after,) = await service.sync(case, OFFICIAL_READER, last_acknowledged_seq=seq - 1)
    assert isinstance(after, DeltaSnapshot)
    assert "old" not in {s.document_id for e in after.edges for s in e.provenance.sources}
    assert "manual:change:old" not in after.model_dump_json()
    counts_after = await working_store.access_counts(case)
    assert (counts_after.signatures, counts_after.node_counts, counts_after.edge_counts) == (
        counts_before.signatures,
        counts_before.node_counts,
        counts_before.edge_counts,
    )
    assert working_store.access_index_rebuilds == 0

    again = await strip(FakeGraphPort(Subgraph(nodes=[], edges=[])), client, working_store)
    assert again.working_set_links == 0 and again.streams_deleted == 0


def _with_old_entry(link: Edge) -> Edge:
    return link.model_copy(
        update={
            "provenance": link.provenance.model_copy(
                update={
                    "sources": [
                        *link.provenance.sources,
                        SourceRef(document_id="manual:change:old", locator="x", excerpt_hash=""),
                    ]
                }
            )
        }
    )


def _without_old_entry(link: Edge) -> Edge | None:
    kept = [s for s in link.provenance.sources if not s.document_id.startswith("manual:change:")]
    if len(kept) == len(link.provenance.sources):
        return None
    return link.model_copy(
        update={"provenance": link.provenance.model_copy(update={"sources": kept})}
    )


async def test_a_conditional_rewrite_does_not_bring_back_a_link_removed_in_between(
    indexed_store: tuple[ValkeyWorkingSetStore, Valkey, str],
) -> None:
    """ADR-124 U10a, over the real script: the links are read, a running Conduit removes one, and
    the rewrite writes the others. The removed link stays removed (an upsert of what was read would
    have put it back with no delta), the report says one was skipped, the counted index still
    equals what the bodies say and was not rebuilt, and a link replaced in between keeps its newer
    body."""
    working_store, _, case = indexed_store
    await working_store.add_nodes(case, [index_node("a"), index_node("b")])
    await working_store.add_edges(
        case,
        [
            _with_old_entry(index_edge("l1", "a", "b")),
            _with_old_entry(index_edge("l2", "a", "b")),
            _with_old_entry(index_edge("l3", "a", "b")),
            index_edge("l4", "a", "b"),
        ],
    )
    newer = index_edge("l3", "a", "b").model_copy(update={"occurrences": 9})

    async def conduit_acts(c: str) -> None:
        await working_store.remove_edges(c, ["l2"])
        await working_store.add_edges(c, [newer])

    working_store._between_read_and_write = conduit_acts

    result = await working_store.rewrite_edges_if_unchanged(case, _without_old_entry)

    assert (result.rewritten, result.skipped) == (1, 2)
    assert sorted(await working_store.edge_ids(case)) == ["l1", "l3", "l4"]
    l1 = await working_store.get_edge(case, "l1")
    assert l1 is not None and [s.document_id for s in l1.provenance.sources] == ["doc-1"]
    assert await working_store.get_edge(case, "l3") == newer
    counts = await working_store.access_counts(case)
    assert sum(counts.edge_counts.values()) == 3
    assert working_store.access_index_rebuilds == 0


# --- ADR-127 decision 6, B2-4c2: a revert's reach into the real working-set store -------------


async def test_a_revert_removes_from_every_case_in_valkey_drops_the_stream_and_publishes(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    """Against the real store and Pub/Sub, from a second connection (the revert's own process):
    every case holding the load's elements loses them, hidden ones included, with the links at
    them; the stored stream keeps only the removal, a client one step behind replays it and any
    client further back is sent a snapshot; a subscriber of the case's channel (another Conduit)
    is sent the stored removal, whose projection leaves a hidden element out for a reader who may
    not read it; a second run does nothing."""
    from services.api.working_set_revert import WorkingSetReverter

    first, case = store
    other_case = case + "-other"
    untouched_case = case + "-untouched"
    await first.add_nodes(case, [node("r1"), node("r-secret", "SECRET"), node("keep")])
    await first.add_edges(
        case, [edge("re1", "r1", "keep"), edge("hang", "r-secret", "keep", "SECRET")]
    )
    await first.add_nodes(other_case, [node("r1")])
    await first.add_nodes(untouched_case, [node("unrelated")])
    seq = await first.next_seq(case)
    await first.append_delta(case, DeltaAdd(seq=seq, nodes=[node("r-secret", "SECRET")], edges=[]))

    process_two = await _connected_valkey()
    listener = await _connected_valkey()
    pubsub = listener.pubsub()
    await pubsub.subscribe(notify_channel(case))
    await pubsub.get_message(timeout=1.0)  # the subscription confirmation
    try:

        class _NoHistory:
            async def remove_elements(self, node_ids: object, edge_ids: object) -> int:
                return 0

        service = WorkingSetService(
            FakeGraphPort(Subgraph(nodes=[], edges=[])),
            ValkeyWorkingSetStore(process_two),
            SCHEME,
            valkey=process_two,
        )
        reverter = WorkingSetReverter(service, process_two, _NoHistory())
        removed_cases = await reverter.remove(["r1", "r-secret"], ["re1"])
        assert removed_cases >= 2  # this case and the other; any stray `ws:*` case may add more

        assert await first.node_ids(case) == {"keep"}
        assert await first.edge_ids(case) == set(), "the link at the hidden node went too"
        assert await first.node_ids(other_case) == set()
        assert await first.node_ids(untouched_case) == {"unrelated"}

        last = await first.current_seq(case)
        replay = await first.deltas_after(case, last - 1)
        assert replay is not None and [type(d).__name__ for d in replay] == ["DeltaRemove"]
        assert await first.deltas_after(case, 0) is None, "a gap: the old bodies are not replayed"

        message = None
        for _ in range(20):
            message = await pubsub.get_message(timeout=0.5, ignore_subscribe_messages=True)
            if message is not None:
                break
        assert message is not None, "the case's channel carried the stored removal"
        delta = decode_delta(json.loads(message["data"]))
        assert isinstance(delta, DeltaRemove) and delta.removed is not None
        projected = service.project_delta(delta, OFFICIAL_READER, {})
        assert "r-secret" not in projected.node_ids  # type: ignore[union-attr]

        assert await reverter.remove(["r1", "r-secret"], ["re1"]) == 0, "a rerun finds none"
        assert await first.node_ids(case) == {"keep"}
    finally:
        await pubsub.unsubscribe(notify_channel(case))
        await pubsub.aclose()  # type: ignore[no-untyped-call]
        await listener.aclose()
        await ValkeyWorkingSetStore(process_two).clear(other_case)
        await ValkeyWorkingSetStore(process_two).clear(untouched_case)
        await process_two.aclose()


async def test_case_ids_and_held_among_read_the_real_hashes(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    working_store, case = store
    await working_store.add_nodes(case, [node("n1"), node("n2")])
    await working_store.add_edges(case, [edge("e1", "n1", "n2")])
    assert case in await working_store.case_ids()
    held = await working_store.held_among(case, ["n1", "nope", "n1"], ["e1", "e-nope"])
    assert held == ({"n1"}, {"e1"})
    assert await working_store.held_among(case, [], []) == (set(), set())
    await working_store.drop_deltas(case)
    await working_store.drop_deltas(case)  # idempotent
    assert await working_store.deltas_after(case, 0) == [], "nothing is stored and no number moved"


async def test_the_ready_mark_is_the_checks_own_and_goes_with_the_case(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    """Q4 (the C2 clearing review's M1; round 2's M3): the mark that a case was checked against the
    record. The pending mark is taken only if no check holds it (`SET NX`), so a second check gets
    no token and never takes the case from the first; it expires unless kept, and a failed check
    gives it back. It becomes the ready mark, with no expiry, only while it is the check's own; a
    loss of the case's keys meanwhile leaves it unmarked; `clear` takes it with the case."""
    working_store, case = store
    client = working_store._client
    assert await working_store.is_ready(case) is False
    first = await working_store.begin_ready(case)
    assert first is not None
    assert await working_store.begin_ready(case) is None  # held: the second waits, takes nothing
    assert await working_store.keep_ready(case, first) is True
    assert await working_store.keep_ready(case, "not-the-checks") is False
    assert await working_store.finish_ready(case, "not-the-checks") is False
    assert await working_store.finish_ready(case, first) is True
    assert await working_store.is_ready(case) is True
    assert await client.pttl(f"ws:{case}:ready") == -1  # the ready mark keeps no expiry
    await working_store.clear(case)
    assert await working_store.is_ready(case) is False
    lost = await working_store.begin_ready(case)
    assert lost is not None
    await _lose_the_case(working_store, case)
    assert await working_store.finish_ready(case, lost) is False
    assert await working_store.is_ready(case) is False
    # A check that failed gives its mark back; one whose Conduit stopped lets it expire.
    failed = await working_store.begin_ready(case)
    assert failed is not None
    await working_store.give_up_ready(case, "not-the-checks")
    assert await working_store.begin_ready(case) is None
    await working_store.give_up_ready(case, failed)
    working_store.pending_ms = 200
    stopped = await working_store.begin_ready(case)
    assert stopped is not None and 0 < await client.pttl(f"ws:{case}:ready_pending") <= 200
    await asyncio.sleep(0.3)
    assert await working_store.begin_ready(case) is not None


async def test_a_checks_write_is_made_only_while_the_mark_is_its_own(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    """The C2 re-check's M2 on the real scripts: a rebuild's write (`write_checked`) asks the
    pending mark in the same step as each write. Its own token writes; once a clear
    or a loss has taken the mark, the items, the links and the threshold are each refused with
    `CheckSuperseded`, and nothing is written."""
    from services.api.working_set.store import CheckSuperseded

    working_store, case = store
    a, b = index_node("a", "OFFICIAL"), index_node("b", "OFFICIAL")
    link = index_edge("e-ab", "a", "b")
    mine = await working_store.begin_ready(case)
    assert mine is not None
    await working_store.write_checked(case, mine, [a, b], [link], 0.7)
    assert await working_store.node_ids(case) == {"a", "b"}
    assert await working_store.edge_ids(case) == {"e-ab"}
    assert await working_store.get_threshold(case) == 0.7
    await working_store.clear(case)
    stale = await working_store.begin_ready(case)
    assert stale is not None
    await working_store.clear(case)  # a clear takes the mark (round 2: no check takes it from another)
    assert await working_store.begin_ready(case) is not None  # and the next check holds the case
    for nodes, edges, tau in (([a], [], None), ([], [link], None), ([], [], 0.5)):
        with pytest.raises(CheckSuperseded):
            await working_store.write_checked(case, stale, nodes, edges, tau)
    assert await working_store.node_ids(case) == set()
    assert await working_store.edge_ids(case) == set()
    assert await working_store.get_threshold(case) is None
    await working_store.clear(case)
    lost = await working_store.begin_ready(case)
    assert lost is not None
    await _lose_the_case(working_store, case)
    with pytest.raises(CheckSuperseded):
        await working_store.write_checked(case, lost, [a], [], None)
    assert await working_store.node_ids(case) == set()
    # A write that is no check's passes no token and is not asked.
    await working_store.add_nodes(case, [a])
    assert await working_store.node_ids(case) == {"a"}


def _docker_for_a_restart() -> str:
    """The docker CLI, to run a Valkey of the test's own that it can stop uncleanly and start from its dump. Missing, the case
    is skipped on a developer's machine and fails in CI, where it must run (as R152's tools)."""
    found = shutil.which("docker")
    if found is None:
        said = "docker is not on the path, so a Valkey restarted from its snapshot could not be run"
        if os.environ.get("CI"):
            pytest.fail(f"{said}: in CI it must be (R161)")
        pytest.skip(said)
    return found


async def _until_up(client: Valkey) -> None:
    for _ in range(100):
        try:
            if await client.ping():
                return
        except Exception:  # noqa: BLE001 - the server is starting, and its old connections are gone
            pass
        await asyncio.sleep(0.1)
    raise AssertionError("the test's own Valkey did not come up")


async def test_a_valkey_restarted_from_an_older_snapshot_is_not_trusted_and_the_case_comes_back_as_recorded(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The owner's R161, on a real Valkey of the test's own: a case written and read (marked ready), `SAVE`d, then changed (a
    link and an item removed, another added); the server killed uncleanly (SIGKILL, nothing saved since) and started from its
    dump, under the same running store and client. The dump's ready mark is of another server run, so it is not trusted: the
    case is checked and comes back equal to the record. The plant (rule 15): a mark checked by presence alone (the old
    `EXISTS`) serves the dump's items. Red before: the dump's mark was trusted."""
    import subprocess
    import uuid as uuid_module

    from services.api.working_set.record import InMemoryWorkingSetRecord
    from services.api.working_set.wiring import recorded_working_store

    from schemas.domain import Subgraph

    docker = _docker_for_a_restart()

    def run(*args: str) -> str:
        return subprocess.run([docker, *args], check=True, capture_output=True, text=True).stdout.strip()

    name = f"ws-rollback-{uuid_module.uuid4().hex[:10]}"
    run("run", "-d", "--name", name, "-p", "127.0.0.1::6379", "valkey/valkey:8.0",
        "valkey-server", "--maxmemory-policy", "noeviction")  # fmt: skip

    def address() -> tuple[str, int]:
        """The published port on localhost, as CI reaches the containers it starts; where that is not reachable (inside
        a rootless namespace), the container's own address on its network."""
        import time

        from valkey import Valkey as Answering

        published = int(run("port", name, "6379/tcp").splitlines()[0].rsplit(":", 1)[1])
        own = run("inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", name)
        for _ in range(50):
            for host, port in (("127.0.0.1", published), (own, 6379)):
                probe = Answering(host=host, port=port, socket_timeout=0.3, socket_connect_timeout=0.3)
                try:
                    if probe.ping():  # an answer, not only an accepted connection
                        return host, port
                except Exception:  # noqa: BLE001, S112 - not this address, or not up yet
                    continue
                finally:
                    probe.close()
            time.sleep(0.1)
        raise AssertionError("the test's own Valkey could not be reached")

    try:
        host, port = address()
        client = Valkey(host=host, port=port, db=0)
        await _until_up(client)
        cache = ValkeyWorkingSetStore(client)
        record = InMemoryWorkingSetRecord()
        a, b, c = index_node("n-a", "OFFICIAL"), index_node("n-b", "OFFICIAL"), index_node("n-c", "OFFICIAL")
        link = index_edge("e-ab", "n-a", "n-b")
        graph = FakeGraphPort(Subgraph(nodes=[a, b, c], edges=[link]), graph_nodes=[a, b, c], graph_edges=[link])

        async def no_units() -> list[str]:
            return []

        store = recorded_working_store(cache, record, graph=graph, scheme=SCHEME, units=no_units, audit=None)
        case = "c-rollback"
        await store.add_nodes(case, [a, b])
        await store.add_edges(case, [link])
        assert await store.node_ids(case) == {"n-a", "n-b"}
        await client.save()
        await store.remove_edges(case, ["e-ab"])
        await store.remove_nodes(case, ["n-b"])
        await store.add_nodes(case, [c])
        run("kill", name)  # SIGKILL: an unclean stop, nothing saved since the dump
        run("start", name)
        # The same client reconnects; if the restart moved the server, the pool is pointed at it, as a failover's would be.
        host, port = address()
        pool = client.connection_pool
        pool.connection_kwargs.update(host=host, port=port)
        for held in (*pool._available_connections, *pool._in_use_connections):  # each keeps its own address
            held.host, held.port = host, port
        await pool.disconnect()
        await _until_up(client)
        recorded = await record.ids(case)
        assert recorded == ({"n-a", "n-c"}, set())

        async def present(investigation_id: str) -> bool:
            return bool(await client.exists(f"ws:{investigation_id}:ready"))

        monkeypatch.setattr(cache, "is_ready", present)
        assert await store.node_ids(case) == {"n-a", "n-b"}  # the plant serves the dump's items
        monkeypatch.undo()
        assert await store.node_ids(case) == {"n-a", "n-c"}
        assert await store.edge_ids(case) == set()
        assert (await cache.node_ids(case), await cache.edge_ids(case)) == recorded
        await client.aclose()
    finally:
        subprocess.run([docker, "rm", "-f", name], capture_output=True, check=False)


async def _lose_the_case(working_store: ValkeyWorkingSetStore, case: str) -> None:
    """Every key of the case gone, its marks with them, as a Valkey restarted without its snapshot
    leaves it (the shared Valkey is never flushed whole by a test)."""
    client = working_store._client
    keys = [raw async for raw in client.scan_iter(match=f"ws:{case}:*", count=500)]
    if keys:
        await client.delete(*keys)


async def test_a_case_lost_from_a_live_valkey_is_rebuilt_by_the_running_store(
    store: tuple[ValkeyWorkingSetStore, str],
) -> None:
    """The review's M1 on the real cache: one recorded store, as one running Conduit holds it, is
    written and read; the case's keys are lost; the next read is rebuilt from the record, and a
    write after a second loss keeps what the record held."""
    from services.api.working_set.record import InMemoryWorkingSetRecord
    from services.api.working_set.wiring import recorded_working_store

    working_store, case = store
    held = [_node("n1"), _node("n2")]
    graph = FakeGraphPort(Subgraph(nodes=held, edges=[]), graph_nodes=held, graph_edges=[])

    async def units() -> list[str]:
        return []

    recorded = recorded_working_store(
        working_store, InMemoryWorkingSetRecord(), graph=graph, scheme=SCHEME, units=units, audit=None
    )
    await recorded.add_nodes(case, held)
    assert await recorded.node_ids(case) == {"n1", "n2"}
    await _lose_the_case(working_store, case)
    assert await recorded.node_ids(case) == {"n1", "n2"}
    await _lose_the_case(working_store, case)
    await recorded.add_nodes(case, [_node("n3")])
    assert await working_store.node_ids(case) == {"n1", "n2", "n3"}
