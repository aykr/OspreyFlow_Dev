"""A demo fixture never names a node by its own source key (`CLAUDE.md` rule 7; the owner's visual sweep of 9 December 2026,
finding F08; the conductor's ruling, "never the key").

The pages name a node by `namedLabel` (`packages/glass-shared/src/canvas/defaultLabel.ts`): its family and given names, else its
`name`, `title`, `value_normalised`, else an identifier, and failing those its type, never its id. The Conduit's twin is
`services.api.questions.canvas_label`, used here. So the key a fixture gives its own source (`SourceRef.locator`) reaches the Glass
whenever a node's naming property holds that key's text: F08's Busiest links read `pin:hmp-0001 → +447700900100`, the HMP network's
PIN phone account named by its `value_normalised`, `pin:hmp-0001`, its own locator `pin:HMP-0001` in lower case
(`hmp_network.py`'s `pin()`, `_provenance(node.key)`).

Each fixture is written here through its own writer, as its seed writes it, into the ingest tests' graph stand-in (no store), and
every node's name is compared with every source locator it carries, case-folded. Only equality is a fault: a phone's key embeds its
number (`phone:+447700900100`), and the number is the phone's own name, so a name that is the key less its `<kind>:` prefix is not
one. The fixtures that load through the Studio (HMP's recipe-built graph with its network, the Ledger, the Prison Intelligence
files) run their real recipes here too, their staged rows in a local folder (`local_staging`, the ingest tests' stand-in for the
object store, which refuses a bucket never made as the store does). A Studio load's locator is its row (`row 12`), so for those the
check holds the name to that. The Prison Intelligence stages are all the seed's, in its order, the 100,000-row calls file cut to its
first rows: it is the file that makes the PIN accounts (`PIN-Z…`, a handle), which the new-contacts file then finds.

What would fail: a fixture node whose naming property is its own key, in any case (red on HMP's PIN accounts before F08's fix).
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any

from services.api.questions import canvas_label

from demo_fixtures import (
    fixture_corp,
    hmp_graph,
    hmp_network,
    ledger,
    pid_files,
    pid_plan,
    pid_writes,
)
from demo_fixtures.datasets import PID
from demo_fixtures.hmp_graph import INVESTIGATION_SCOPE as HMP_SCOPE
from demo_fixtures.hmp_population import TOTAL_PERSONS, prison_number_for_index
from schemas.domain import Handling, NodeWrite, Provenance, ProvenanceState, SourceRef
from tests.ingest import pid_golden_support
from tests.ingest.pid_golden_support import LOADER, ONTOLOGY
from tests.ingest.recipe_test_support import MergingGraph, local_staging  # noqa: F401 (autouse: staged rows in a local folder)
from tests.ingest.test_row_keys import KeyStore, Sink

WHEN = datetime(2026, 5, 1, 9, 0, tzinfo=UTC)


def named_by_their_key(nodes: Iterable[Any]) -> list[tuple[str, str, str]]:
    """Each node whose name, as the pages give it, is one of its own source locators: (type, name, locator)."""
    found = []
    for node in nodes:
        name = canvas_label(node)
        for source in node.provenance.sources:
            if name.casefold() == source.locator.casefold():
                found.append((node.type, name, source.locator))
    return found


def _prisoner(index: int) -> NodeWrite:
    """One of `build_hmp_graph`'s people, as the network's links need them to exist (the stand-in, as the store, refuses a link to a
    node that is not there)."""
    return NodeWrite(
        id=f"person-{index}",
        type="Person",
        properties={"family_name": f"PRISONER{index}", "given_names": "Test"},
        provenance=Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[SourceRef(document_id="hmp-fixture", locator=f"person:{index}", excerpt_hash="")],
            first_seen=WHEN,
        ),
        handling=Handling(classification="OFFICIAL", handling_code="P", originator="hmp-hollywood", owning_unit="hmp-hollywood"),
        created_by=LOADER.id,
        created_at=WHEN,
    )


async def _write_network(graph: MergingGraph) -> None:
    tx = await graph.begin_transaction()
    await graph.upsert_nodes([_prisoner(i) for i in range(TOTAL_PERSONS)], tx)
    await graph.commit_transaction(tx)
    await hmp_network.write_hmp_network(
        graph=graph,  # type: ignore[arg-type]
        person_ids={prison_number_for_index(i): f"person-{i}" for i in range(TOTAL_PERSONS)},  # type: ignore[misc]
        principal=LOADER,
        investigation_scope=HMP_SCOPE,
    )


def _hmp_network_nodes() -> list[Any]:
    """The HMP network as `write_hmp_network` writes it, after the people it links."""
    graph = MergingGraph(ONTOLOGY)
    asyncio.run(_write_network(graph))
    return [n for n in graph.nodes.values() if n.type != "Person" or not n.id.startswith("person-")]


def test_the_hmp_network_names_no_node_by_its_own_key() -> None:
    nodes = _hmp_network_nodes()
    assert any(n.type == "Endpoint" for n in nodes), "the network wrote no endpoint, so nothing was checked"
    assert named_by_their_key(nodes) == []


def test_fixture_corp_names_no_node_by_its_own_key() -> None:
    pairs = fixture_corp.generate_resolution_persons()
    rings = fixture_corp.generate_community_rings()
    nodes = [n for p in pairs for n in (p.node_a, p.node_b)] + list(rings.nodes)
    assert nodes
    assert named_by_their_key(nodes) == []


def test_the_prison_intelligence_generator_names_no_node_by_its_own_key() -> None:
    nodes, _edges = pid_writes.writes(pid_plan.build_plan("demo"), "chapter9", dataset=PID.id, created_at=WHEN)
    assert any(n.type == "Endpoint" for n in nodes)
    assert named_by_their_key(nodes) == []


def test_the_check_finds_a_node_named_by_its_key() -> None:
    """Rule 15, in the shape the writer makes: the HMP network's own PIN account, its `value_normalised` set back to its key's text."""
    nodes = _hmp_network_nodes()
    account = next(n for n in nodes if n.type == "Endpoint" and n.properties.get("endpoint_kind") == "account")
    key = account.provenance.sources[0].locator
    planted = account.model_copy(update={"properties": {**account.properties, "value_normalised": key.lower()}})
    assert named_by_their_key([planted]) == [("Endpoint", key.lower(), key)]



def test_hmps_recipe_built_graph_and_network_name_no_node_by_its_own_key() -> None:
    """HMP as its seed builds it: `build_hmp_graph`'s recipes, then `write_hmp_network` over the people they made."""

    async def build() -> MergingGraph:
        graph = MergingGraph(ONTOLOGY)
        built = await hmp_graph.build_hmp_graph(graph=graph, ontology=ONTOLOGY, principal=LOADER)  # type: ignore[arg-type]
        await hmp_network.write_hmp_network(
            graph=graph,  # type: ignore[arg-type]
            person_ids=built.person_node_ids,
            principal=LOADER,
            investigation_scope=HMP_SCOPE,
        )
        return graph

    nodes = list(asyncio.run(build()).nodes.values())
    assert {"Person", "Endpoint"} <= {n.type for n in nodes}
    assert named_by_their_key(nodes) == []


def test_the_ledger_names_no_node_by_its_own_key() -> None:
    async def build() -> MergingGraph:
        graph = MergingGraph(ONTOLOGY)
        await ledger.build_ledger_graph(graph=graph, ontology=ONTOLOGY, principal=LOADER)  # type: ignore[arg-type]
        return graph

    nodes = list(asyncio.run(build()).nodes.values())
    assert nodes
    assert named_by_their_key(nodes) == []


#: The seed's stages, in its order. The calls file (100,000 rows) is cut to its first rows: enough to make PIN accounts.
PID_FILES = [s.file for s in pid_files.SEED_ORDER]
CALLS, CALLS_KEPT = "pid_pin_calls.csv", 2_000


def test_the_prison_intelligence_files_name_no_node_by_its_own_key() -> None:
    """The files through their committed recipes, in the seed's order, as `pid_golden_support` loads them."""

    async def load() -> MergingGraph:
        graph = MergingGraph(ONTOLOGY)
        store = KeyStore()
        for file in PID_FILES:
            rows = list(pid_golden_support.rows_of(file))[:CALLS_KEPT] if file == CALLS else None
            await pid_golden_support.load(graph, file, Sink(store, pid_golden_support.CASE), rows=rows)
        return graph

    nodes = list(asyncio.run(load()).nodes.values())
    kinds = {n.properties.get("endpoint_kind") for n in nodes if n.type == "Endpoint"}
    assert {"msisdn", "handle", "account"} <= kinds, kinds
    assert named_by_their_key(nodes) == []
