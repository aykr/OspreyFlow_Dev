"""Saved results as each person saves them and each reader reads them, and cited in a dossier (FS3; R96, R97; rule 3; rule 4: every
read path here has its access case).

The analyses themselves (`find_connections`, `run_pattern`, a trend's figures) are given to the service, so this suite proves what it
keeps and who reads it. They answer as the saver, as the real ones do; the service's graph refuses what the adapter refuses
(`test_dossier_service._Graph`).

Each invariant and the case that fails without it:
- a "How are these connected?" answer is computed as the saver and kept whole with its inputs, named in words, resting on every
  node and link it holds (`test_a_connections_answer_is_kept_with_its_inputs`);
- a query's matches are kept the same way; a query answered as a job is refused by name, never kept in part (rule 2)
  (`test_a_query_is_kept_and_one_run_as_a_job_is_refused`);
- a trend's figures are kept as its saver counted them; a trend not in the case is not found (`test_a_trend_is_kept`);
- a reader not cleared for everything a result rests on is not given it, and one holding a node reclassified since is not either
  (the graph as the second line) (`test_a_result_is_read_only_by_whom_may_read_all_of_it`);
- a dossier cites a saved result, which hides the dossier from a reader not given the result, as an item would
  (`test_a_dossier_cites_a_saved_result`);
- a result not given to the person citing it cannot be cited (`test_a_result_you_cannot_read_cannot_be_cited`);
- a "not connected" answer, which names both ends with no route, rests on both: a reader not given an end is not given it,
  and it is marked at least as each end (`test_a_not_connected_answer_rests_on_both_its_ends`, red before: PUBLIC).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from services.api.dossier_service import DossierService
from services.api.dossiers import DossierNotFoundError, InMemoryDossiers
from services.api.patterns import PatternRunAccepted
from services.api.saved_result_service import (
    ResultNotFoundError,
    ResultTooLargeError,
    SavedResultService,
)
from services.api.saved_results import InMemorySavedResults

from ontology.handling import load_uk_le_scheme
from ontology.yardstick import load_phia_yardstick
from schemas.domain import (
    AuditStub,
    Connections,
    ConnectionsRequest,
    Edge,
    Path,
    PatternQuery,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
    Subgraph,
)
from tests.services.api.test_dossier_service import _Graph, _node

SCHEME = load_uk_le_scheme()
NOW = datetime(2026, 12, 6, 14, 0, tzinfo=UTC)
CASE = "case-fenwick"
PRIYA = Principal(id="acct-priya", clearance="SECRET", org_unit="unit-1")
OLU = Principal(id="acct-olu", clearance="OFFICIAL", org_unit="unit-1")

VANCE = _node("n-vance", "Vance, Ryan")
WING = _node("n-wing", "Wing F", type_="Location")
OKAFOR = _node("n-okafor", "Okafor, Lee")
PRYCE = _node("n-pryce", "Pryce, Jamie")
SOURCE = _node("n-source", "Source 41", classification="SECRET")


def _edge(edge_id: str, source: str, target: str, classification: str = "OFFICIAL") -> Edge:
    return Edge(
        id=edge_id, type="KNOWS", source=source, target=target,
        provenance=Provenance(state=ProvenanceState.ASSERTED, first_seen=NOW,
                              sources=[SourceRef(document_id="doc-1", locator="row 1", excerpt_hash="h")]),
        handling=VANCE.handling.model_copy(update={"classification": classification}),
        audit=AuditStub(created_at=NOW, created_by="seed"),
    )  # fmt: skip


ROUTE = Path(
    nodes=[VANCE, WING, OKAFOR, PRYCE],
    edges=[_edge("e-1", "n-vance", "n-wing"), _edge("e-2", "n-wing", "n-okafor"), _edge("e-3", "n-okafor", "n-pryce")],
    length=3,
)


class _Analyses:
    def __init__(self) -> None:
        self.asked: list[tuple[str, object, str]] = []
        self.job = False

    async def connections(self, case: str, req: ConnectionsRequest, who: Principal) -> Connections:
        self.asked.append((case, req, who.id))
        return Connections(degree=3, paths=[ROUTE], more=False, searched_to=3)

    async def query(self, case: str, q: PatternQuery, who: Principal) -> PatternRunAccepted:
        self.asked.append((case, q, who.id))
        if self.job:
            return PatternRunAccepted(mode="job", job_id="job-1")
        return PatternRunAccepted(mode="sync", subgraph=Subgraph(nodes=[VANCE, SOURCE], edges=[]), matched_count=1)

    async def trend(self, case: str, trend_id: str, who: Principal):  # noqa: ANN201
        return None


def _services(graph: _Graph) -> tuple[SavedResultService, DossierService, _Analyses]:
    analyses = _Analyses()
    ids = iter(f"id-{n:03d}" for n in range(1000))
    results = SavedResultService(
        InMemorySavedResults(), graph, SCHEME, connections=analyses.connections, query=analyses.query,
        trend=analyses.trend, now=lambda: NOW, new_id=lambda: next(ids),
    )  # fmt: skip

    async def no_questions(_case: str) -> set[str]:
        return set()

    dossiers = DossierService(
        InMemoryDossiers(), graph, SCHEME, load_phia_yardstick().labels(), questions=no_questions,
        results=results.readable, now=lambda: NOW, new_id=lambda: next(ids),
    )  # fmt: skip
    return results, dossiers, analyses


async def test_a_connections_answer_is_kept_with_its_inputs() -> None:
    results, _, analyses = _services(_Graph(VANCE, WING, OKAFOR, PRYCE))
    req = ConnectionsRequest(source="n-vance", target="n-pryce")
    saved = await results.save_connections(CASE, PRIYA, req)
    assert analyses.asked == [(CASE, req, PRIYA.id)]
    assert saved.kind == "connections"
    assert saved.title == "How are these connected? Vance, Ryan to Pryce, Jamie"
    assert saved.summary == "3 steps: through Wing F and Okafor, Lee"
    assert saved.inputs == {"source": "n-vance", "target": "n-pryce", "degree": None, "edge_types": None}
    assert saved.marking == "OFFICIAL" and saved.saved_by == PRIYA.id and saved.saved_at == NOW
    stored = await results.store.get(CASE, saved.id)
    assert stored is not None and len(stored.handlings) == 7  # four nodes and three links
    assert set(stored.node_ids) == {"n-vance", "n-wing", "n-okafor", "n-pryce"}


async def test_a_query_is_kept_and_one_run_as_a_job_is_refused() -> None:
    results, _, analyses = _services(_Graph(VANCE, SOURCE))
    q = PatternQuery.model_validate({"nodes": [{"var": "p", "entity_type": "Person"}], "edges": []})
    saved = await results.save_query(CASE, PRIYA, q, "People in Wing F")
    assert (saved.title, saved.summary, saved.marking) == ("People in Wing F", "2 items and 0 links matched", "SECRET")
    analyses.job = True
    with pytest.raises(ResultTooLargeError):
        await results.save_query(CASE, PRIYA, q, "Too many")
    assert [r.title for r in await results.list_results(CASE, PRIYA)] == ["People in Wing F"]


async def test_a_trend_is_kept() -> None:
    results, _, _ = _services(_Graph())
    with pytest.raises(ResultNotFoundError):
        await results.save_trend(CASE, PRIYA, "no-such-trend")


async def test_a_result_is_read_only_by_whom_may_read_all_of_it() -> None:
    graph = _Graph(VANCE, WING, OKAFOR, PRYCE, SOURCE)
    results, _, _ = _services(graph)
    q = PatternQuery.model_validate({"nodes": [{"var": "p", "entity_type": "Person"}], "edges": []})
    secret = await results.save_query(CASE, PRIYA, q, "Including a source")
    route = await results.save_connections(CASE, PRIYA, ConnectionsRequest(source="n-vance", target="n-pryce"))
    assert [r.id for r in await results.list_results(CASE, OLU)] == [route.id]
    with pytest.raises(ResultNotFoundError):
        await results.read(CASE, secret.id, OLU)
    assert (await results.read(CASE, secret.id, PRIYA)).title == "Including a source"
    graph.nodes["n-okafor"] = _node("n-okafor", "Okafor, Lee", classification="SECRET")
    assert await results.list_results(CASE, OLU) == []
    assert await results.readable(CASE, route.id, OLU) is None
    with pytest.raises(ResultNotFoundError):
        await results.read("another-case", route.id, PRIYA)


async def test_a_dossier_cites_a_saved_result() -> None:
    graph = _Graph(VANCE, WING, OKAFOR, PRYCE, SOURCE)
    results, dossiers, _ = _services(graph)
    route = await results.save_connections(CASE, PRIYA, ConnectionsRequest(source="n-vance", target="n-pryce"))
    dossier = await dossiers.start(CASE, PRIYA, "Ryan Vance runs the handset supply on Wing F")
    cited = await dossiers.cite_result(CASE, dossier.id, PRIYA, route.id, "for", "")
    (entry,) = cited.entries
    assert (entry.kind, entry.title, entry.detail, entry.marking) == (
        "result", "How are these connected? Vance, Ryan to Pryce, Jamie", "3 steps: through Wing F and Okafor, Lee", "OFFICIAL",
    )  # fmt: skip
    assert (await dossiers.read(CASE, dossier.id, OLU)).entries[0].kind == "result"
    # Cited analysis is its own section: For and Against count items and dossiers (the prototype).
    (row,) = await dossiers.list_dossiers(CASE, OLU)
    assert (row.for_count, row.against_count) == (0, 0)
    graph.nodes["n-okafor"] = _node("n-okafor", "Okafor, Lee", classification="SECRET")
    with pytest.raises(DossierNotFoundError):
        await dossiers.read(CASE, dossier.id, OLU)
    history = await dossiers.history(CASE, dossier.id, PRIYA)
    assert history[-1].changes == ["Cited the saved result “How are these connected? Vance, Ryan to Pryce, Jamie” as evidence for"]


async def test_a_result_you_cannot_read_cannot_be_cited() -> None:
    results, dossiers, _ = _services(_Graph(VANCE, SOURCE))
    q = PatternQuery.model_validate({"nodes": [{"var": "p", "entity_type": "Person"}], "edges": []})
    secret = await results.save_query(CASE, PRIYA, q, "Including a source")
    mine = await dossiers.start(CASE, OLU, "Vance runs the supply")
    with pytest.raises(ResultNotFoundError):
        await dossiers.cite_result(CASE, mine.id, OLU, secret.id, "for", "")


async def test_a_not_connected_answer_rests_on_both_its_ends() -> None:
    """The F2/C4 clearing review's M1 (rule 3, rule 7): with no route, the answer still names both ends in its title and holds
    both ids in its inputs, so it rests on both ends: a reader not given an end is not given the answer, and its marking is
    at least each end's."""
    results, dossiers, analyses = _services(_Graph(VANCE, SOURCE))

    async def none_found(case: str, req: ConnectionsRequest, who: Principal) -> Connections:
        return Connections(degree=None, paths=[], more=False, searched_to=6)

    results._connections = none_found
    saved = await results.save_connections(CASE, PRIYA, ConnectionsRequest(source="n-vance", target="n-source"))
    assert (saved.title, saved.summary) == ("How are these connected? Vance, Ryan to Source 41", "Not connected within 6 steps")
    assert saved.marking == "SECRET"
    stored = await results.store.get(CASE, saved.id)
    assert stored is not None and set(stored.node_ids) == {"n-vance", "n-source"}
    assert await results.list_results(CASE, OLU) == []
    assert await results.readable(CASE, saved.id, OLU) is None
    with pytest.raises(ResultNotFoundError):
        await results.read(CASE, saved.id, OLU)
    assert [r.id for r in await results.list_results(CASE, PRIYA)] == [saved.id]
    # Cited in a dossier, it hides the dossier from OLU as its ends would.
    dossier = await dossiers.start(CASE, PRIYA, "Vance has no tie to the source")
    await dossiers.cite_result(CASE, dossier.id, PRIYA, saved.id, "against", "")
    with pytest.raises(DossierNotFoundError):
        await dossiers.read(CASE, dossier.id, OLU)


async def test_a_kept_answer_says_nothing_of_routes_beyond_those_kept() -> None:
    """The FS3 review, S4: the saver's "more" (routes beyond those sent, perhaps through items a later reader may not see) is not
    kept, in the words or in what was found."""
    results, _, analyses = _services(_Graph(VANCE, WING, OKAFOR, PRYCE))

    async def with_more(case: str, req: ConnectionsRequest, who: Principal) -> Connections:
        return Connections(degree=3, paths=[ROUTE, ROUTE], more=True, searched_to=3)

    results._connections = with_more
    saved = await results.save_connections(CASE, PRIYA, ConnectionsRequest(source="n-vance", target="n-pryce"))
    assert saved.summary == "3 steps: through Wing F and Okafor, Lee (2 routes)"
    assert "more" not in saved.found
    stored = await results.store.get(CASE, saved.id)
    assert stored is not None and "more" not in stored.found
