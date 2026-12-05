"""Starter questions are offered only where the case's data forms them (ADR-100 Amendment 10).

The preview's PID case offered six questions; five put "0 items and 0 links" on the graph, because
a chain was offered whenever its three types and two link types were each present, not when any
record in the case joined them. What a mistake would do, and the case that catches it:

- a chain offered that nothing in the case forms, so its run puts nothing on the graph
  (`test_a_chain_the_data_never_forms_is_not_offered`);
- a chain formed only through a link or node the reader cannot see offered to them, telling them
  the hidden link exists, or counted in the total (rule 3)
  (`test_a_chain_formed_only_by_a_hidden_link_is_neither_offered_nor_counted`);
- what is offered not the run's own answer: every offered question puts something on the graph
  (`test_every_offered_question_runs_to_something`).

Real ArcadeDB: whether a chain is formed is the store's walk under the access step, not a fake's.
"""

from __future__ import annotations

import os
from datetime import UTC, datetime

import pytest
from services.api.cache import CachedQuery
from services.api.explore import ExploreService
from valkey.asyncio import Valkey

from adapters.graph_arcadedb.testing import arcadedb_adapter
from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from ontology.loader import load_default_ontology
from schemas.domain import (
    EdgeWrite,
    Handling,
    NodeWrite,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
)

pytestmark = pytest.mark.store

ONTOLOGY = load_default_ontology()
READER = Principal(id="reader", clearance="OFFICIAL", org_unit="unit-1", datasets=["fixture"])
CLEARED = READER.model_copy(update={"clearance": "SECRET"})
USES_THEN_CALLS = "chain:USES:Person:Endpoint:COMMUNICATED_WITH:Endpoint"
CALLS_THEN_CALLS = "chain:COMMUNICATED_WITH:Endpoint:Endpoint:COMMUNICATED_WITH:Endpoint"


def _provenance() -> Provenance:
    return Provenance(
        state=ProvenanceState.ASSERTED,
        sources=[SourceRef(document_id="fixture", locator="row:1", excerpt_hash="")],
        first_seen=datetime.now(UTC),
    )


def _handling(classification: str) -> Handling:
    return Handling(
        classification=classification, handling_code="P", originator="unit-1", owning_unit="unit-1"
    )


def _node(kind: str) -> NodeWrite:
    phone = {"value_normalised": f"+44{new_id()[:9]}"}
    props = {"family_name": "Test"} if kind == "Person" else phone
    return NodeWrite(
        id=new_id(),
        type=kind,
        properties=props,
        provenance=_provenance(),
        handling=_handling("OFFICIAL"),
        created_by="loader",
        created_at=datetime.now(UTC),
        datasets=["fixture"],
    )


def _link(kind: str, a: str, b: str, classification: str = "OFFICIAL") -> EdgeWrite:
    return EdgeWrite(
        id=new_id(),
        type=kind,
        source=a,
        target=b,
        provenance=_provenance(),
        handling=_handling(classification),
        created_by="loader",
        created_at=datetime.now(UTC),
        datasets=["fixture"],
    )


async def _case(graph: object, *, hidden_second_call: bool) -> None:
    """A person uses a phone that called another (`USES` then `COMMUNICATED_WITH`: formed). The
    number called calls a third only by a SECRET link when `hidden_second_call`, and otherwise
    calls nobody, so `COMMUNICATED_WITH` twice is formed for the cleared reader alone, or for no
    one. Every type and link type each chain names is present either way."""
    kinds = {"p": "Person", "x": "Endpoint", "y": "Endpoint", "z": "Endpoint"}
    writes = {n: _node(k) for n, k in kinds.items()}
    ids = {n: w.id for n, w in writes.items()}
    links = [_link("USES", ids["p"], ids["x"]), _link("COMMUNICATED_WITH", ids["x"], ids["y"])]
    if hidden_second_call:
        links.append(_link("COMMUNICATED_WITH", ids["y"], ids["z"], "SECRET"))
    tx = await graph.begin_transaction()  # type: ignore[attr-defined]
    await graph.upsert_nodes(list(writes.values()), tx)  # type: ignore[attr-defined]
    await graph.upsert_edges(links, tx)  # type: ignore[attr-defined]
    await graph.commit_transaction(tx)  # type: ignore[attr-defined]


async def test_a_chain_the_data_never_forms_is_not_offered() -> None:
    async with arcadedb_adapter(ONTOLOGY, load_uk_le_scheme()) as graph:
        await _case(graph, hidden_second_call=False)
        offered = await ExploreService(graph, None).starter_questions(READER, ONTOLOGY)
        assert [q.id for q in offered.questions] == [USES_THEN_CALLS]
        assert offered.total == 1


async def test_a_chain_formed_only_by_a_hidden_link_is_neither_offered_nor_counted() -> None:
    async with arcadedb_adapter(ONTOLOGY, load_uk_le_scheme()) as graph:
        await _case(graph, hidden_second_call=True)
        explore = ExploreService(graph, None)
        seen = await explore.starter_questions(READER, ONTOLOGY)
        assert [q.id for q in seen.questions] == [USES_THEN_CALLS]
        assert seen.total == 1
        # The filter is real: cleared, the second chain is formed and offered.
        cleared = await explore.starter_questions(CLEARED, ONTOLOGY)
        assert {q.id for q in cleared.questions} == {USES_THEN_CALLS, CALLS_THEN_CALLS}
        assert cleared.total == 2


async def test_every_offered_question_runs_to_something() -> None:
    async with arcadedb_adapter(ONTOLOGY, load_uk_le_scheme()) as graph:
        await _case(graph, hidden_second_call=True)
        explore = ExploreService(graph, None)
        for principal in (READER, CLEARED):
            for question in (await explore.starter_questions(principal, ONTOLOGY)).questions:
                nodes, _ = await explore.run_starter(principal, ONTOLOGY, question.id)
                said = f"{question.id} was offered to {principal.clearance} and matched nothing"
                assert nodes, said


async def test_the_formed_check_through_the_shared_cache_is_kept_per_access_class() -> None:
    """The graph review's S4 (G4 GRAPH): the Conduit runs the formed check through the shared Explore cache
    (`run_resources.py`: a `CachedQuery` over Valkey, prefix "explore"), kept by the reader's access class,
    never the case alone. A SECRET reader asks first and the second chain, formed through the hidden link,
    is kept as formed for that class; the OFFICIAL reader asking next through the same cache is offered,
    and counted, only the chain it can see. Kept under the question alone, the SECRET answer would be
    served to the OFFICIAL reader (red, with the class left out of the key)."""
    port = int(os.environ.get("VALKEY_PORT", "6379"))
    client = Valkey(host=os.environ.get("VALKEY_HOST", "localhost"), port=port, db=0)
    try:
        await client.ping()
    except Exception as error:
        await client.aclose()
        pytest.fail(f"no Valkey at VALKEY_PORT {port}: this case needs one; {type(error).__name__}: {error}", pytrace=False)
    cache = CachedQuery(client, prefix=f"explore-test-{new_id().lower()}", ttl_seconds=60)
    try:
        async with arcadedb_adapter(ONTOLOGY, load_uk_le_scheme()) as graph:
            await _case(graph, hidden_second_call=True)
            explore = ExploreService(graph, cache)
            cleared = await explore.starter_questions(CLEARED, ONTOLOGY)
            assert {q.id for q in cleared.questions} == {USES_THEN_CALLS, CALLS_THEN_CALLS}
            seen = await explore.starter_questions(READER, ONTOLOGY)
            assert [q.id for q in seen.questions] == [USES_THEN_CALLS]
            assert seen.total == 1
            # And the other way round, from what is now kept for each class.
            again = await explore.starter_questions(CLEARED, ONTOLOGY)
            assert again.total == 2
    finally:
        await cache.invalidate_prefix()
        await client.aclose()
