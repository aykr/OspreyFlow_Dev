"""`POST /v1/investigations/{id}/hotlists/check` at the route, with one store: the real ArcadeDB graph adapter (ruling R16 of
2 December 2026: a new Conduit read path gets its access-control test in the same batch, at the route with one store
container, no whole-stack run; R53 of 3 December names this route's). The same access cases as
`test_hotlist_values_route.py`, whose in-memory graph this replaces with `GraphArcadeDBAdapter` over a throwaway
`conformance_*` database (`adapters.graph_arcadedb.testing.arcadedb_adapter`), so what is hidden is decided by the store's own
access filter in the query (rule 3), not by a fake's.

Each case compares a value held only by items the reader may not see (a SECRET item for an OFFICIAL reader; an item of a
dataset the case does not read) with a value nobody holds: the answers must be the same, byte for byte, and count nothing.

Run where an ArcadeDB is given (`ArcadeDBConfig.from_env`): the Conduit's store-backed conformance job, once its list names
this file (`ci.yml`; the owner's file, so the line is in batch 9's patch).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

# ruff: noqa: F811 - `world` is a fixture, taken by name

from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from adapters.graph_arcadedb.testing import arcadedb_adapter
from conduit_common.identity import new_node_id
from ontology.handling import load_uk_le_scheme
from schemas.domain import Handling, NodeWrite, Provenance, ProvenanceState, SourceRef
from services.api.app import app, get_graph
from tests.services.api.test_hotlist_values_route import (
    ONTOLOGY,
    _check,
    _World,
    the_hidden_values_are_seen_under_the_plant,
)
from tests.services.api.test_hotlist_values_route import world as offline_world  # noqa: F401 (the fixture)

pytestmark = pytest.mark.store

WHEN = datetime(2026, 12, 3, tzinfo=UTC)
PROVENANCE = Provenance(
    state=ProvenanceState.ASSERTED, first_seen=WHEN,
    sources=[SourceRef(document_id="files/calls.csv", locator="row 3", excerpt_hash="d" * 64)],
)  # fmt: skip


def _handling(classification: str) -> Handling:
    return Handling(classification=classification, handling_code="P", originator="unit-a", owning_unit="unit-a")  # type: ignore[arg-type]


def _phone(value: str, *, classification: str = "OFFICIAL", dataset: str = "ds-1") -> NodeWrite:
    return NodeWrite(
        id=new_node_id(), type="Endpoint",
        properties={"value_raw": value, "value_normalised": value, "endpoint_kind": "msisdn"},
        provenance=PROVENANCE, handling=_handling(classification), created_by="loader-1", created_at=WHEN,
        datasets=[dataset],
    )  # fmt: skip


def _person(prison_number: str) -> NodeWrite:
    return NodeWrite(
        id=new_node_id(), type="Person", properties={"family_name": "Quillfeather", "prison_number": prison_number},
        provenance=PROVENANCE, handling=_handling("OFFICIAL"), created_by="loader-1", created_at=WHEN, datasets=["ds-1"],
    )  # fmt: skip


SEEDED = [
    _phone("+447700900418"),
    _phone("+447700900419"),
    _phone("+447700900777", classification="SECRET"),
    _phone("+447700900888", dataset="ds-other"),
    _person("+447700900420"),
]


@pytest.fixture
def world(offline_world: tuple[_World, TestClient]) -> Iterator[tuple[_World, TestClient]]:
    w, client = offline_world

    async def open_store() -> AsyncIterator[object]:
        async with arcadedb_adapter(ONTOLOGY, load_uk_le_scheme()) as graph:
            tx = await graph.begin_transaction()
            await graph.upsert_nodes(SEEDED, tx)
            await graph.commit_transaction(tx)
            yield graph

    opened = open_store()
    graph = client.portal.call(opened.__anext__)  # type: ignore[union-attr]
    app.dependency_overrides[get_graph] = lambda: graph
    try:
        yield w, client
    finally:
        client.portal.call(opened.aclose)  # type: ignore[union-attr]


def test_on_arcadedb_a_value_only_in_a_secret_item_answers_as_a_missing_one(world: tuple[_World, TestClient]) -> None:
    w, client = world
    hidden = _check(client, w, "+447700900777")
    missing = _check(client, w, "+447700900666")
    assert hidden.status_code == missing.status_code == 200, hidden.text
    assert hidden.content == missing.content
    assert hidden.json()["values"] == 0


def test_on_arcadedb_a_value_only_in_another_datasets_item_answers_as_a_missing_one(world: tuple[_World, TestClient]) -> None:
    w, client = world
    other = _check(client, w, "+447700900888")
    missing = _check(client, w, "+447700900666")
    assert other.content == missing.content
    assert other.json()["values"] == 0


def test_on_arcadedb_the_count_is_of_what_the_reader_may_see(world: tuple[_World, TestClient]) -> None:
    w, client = world
    answer = _check(client, w, "07700 900", "starts_with").json()
    assert answer["values"] == 3
    assert answer["complete"] is True
    assert answer["shown"] == [
        {"value": "+447700900418", "kind": "Endpoint"},
        {"value": "+447700900419", "kind": "Endpoint"},
        {"value": "+447700900420", "kind": "Person"},
    ]
    assert _check(client, w, r"9007", "pattern", "Endpoint").json()["values"] == 0  # the SECRET one is not there
    assert _check(client, w, "+447700900420", "exact", "Endpoint").json()["values"] == 0


def test_on_arcadedb_the_access_cases_would_see_a_route_reading_as_a_cleared_reader(
    world: tuple[_World, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15 on the real store (the review's M2): with the route handing `check_values` a SECRET-cleared copy of the reader,
    the store's own filter lets the SECRET and the other dataset's values through, so the two cases above would fail."""
    w, client = world
    the_hidden_values_are_seen_under_the_plant(client, w, monkeypatch)


def test_on_arcadedb_the_check_is_refused_to_a_reader_without_the_right(world: tuple[_World, TestClient]) -> None:
    w, client = world
    w.as_ = w.no_right
    refused = _check(client, w, "+447700900418")
    assert refused.status_code == 403
    assert refused.json()["detail"]["error"] == "right_required"
    w.as_ = w.outsider
    assert _check(client, w, "+447700900418").status_code == 404
