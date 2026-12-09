"""Saved results as each person saves them and each reader reads them (FS3; R96, R97). The store
and its rule are `saved_results.py`.

**Saving.** The analysis is run here, as the person saving, through the same functions its own
route calls (given to the service: `find_connections`, `run_pattern`, a trend's figures), and what
it answered is kept whole, with what was asked, named in words as that person read it. Nothing is
taken from the request but the question. A query the Conduit answers as a job is refused by name
(`ResultTooLargeError`): a result is never kept in part (rule 2).

**Reading: two lines, both as the reader.** The store's query keeps the results resting on
handlings the reader may view; then each node a result holds is read again through the graph as
the reader (`get_nodes`, the adapter's access step), so one reclassified since hides the result.
A result failing either is not there for this reader, and refused as absent when named.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from conduit_common.identity import new_id as make_id
from ontology.handling import HandlingScheme
from ports.graph import GraphPort
from schemas.domain import (
    Connections,
    ConnectionsRequest,
    Edge,
    Handling,
    Node,
    PatternQuery,
    Principal,
)
from schemas.trends import TrendFigures

from .dossiers import DossierError
from .evidence_brief import display_name
from .patterns import PatternRunAccepted
from .saved_results import ResultKind, SavedResult, SavedResultStorage
from .trends import highest


class ResultNotFoundError(DossierError, LookupError):
    """Not in this case, or not one this reader may read: one answer for both (rule 3)."""

    status_code = 404
    error = "result_not_found"

    def __init__(self) -> None:
        super().__init__("That saved result is not in this case.")


class ResultTooLargeError(DossierError):
    status_code = 409
    error = "result_too_large"

    def __init__(self) -> None:
        super().__init__(
            "That query matches too much to keep as a result. Narrow it, then save it."
        )


class ResultQuestionMissingError(DossierError):
    error = "result_question_missing"

    def __init__(self) -> None:
        super().__init__("Say what was asked: the two items, the query, or the trend.")


class SavedResultView(BaseModel):
    id: str
    kind: ResultKind
    title: str
    summary: str
    marking: str
    inputs: dict[str, Any]
    found: dict[str, Any]
    saved_by: str
    saved_by_name: str | None = None
    saved_at: datetime


class SavedResultList(BaseModel):
    results: list[SavedResultView] = Field(default_factory=list)


class SaveResultBody(BaseModel):
    """One of three: a "How are these connected?" question, a query with its title, or a saved
    trend. The answer is computed as the person saving it, never sent: `extra="forbid"`, so a body
    carrying what was found is refused, not ignored."""

    model_config = ConfigDict(extra="forbid")

    kind: ResultKind
    connections: ConnectionsRequest | None = None
    query: PatternQuery | None = None
    title: str | None = Field(default=None, max_length=200)
    trend_id: str | None = None


class CiteResultBody(BaseModel):
    result_id: str
    side: Literal["for", "against"]
    comment: str = ""


ConnectionsRun = Callable[[str, ConnectionsRequest, Principal], Awaitable[Connections]]
QueryRun = Callable[[str, PatternQuery, Principal], Awaitable[PatternRunAccepted]]
TrendRun = Callable[[str, str, Principal], Awaitable[TrendFigures | None]]
Names = Callable[[Iterable[str]], Awaitable[dict[str, str]]]


async def _no_names(_who: Iterable[str]) -> dict[str, str]:
    return {}


@dataclass(frozen=True)
class ResultRunners:
    """The three analyses, as their own routes run them, for one case and one person's request
    (`app.py`'s `get_result_runners`)."""

    connections: ConnectionsRun
    query: QueryRun
    trend: TrendRun


async def _not_here(*_args: object) -> Any:
    raise RuntimeError("no analysis is given to this service: use `using(runners)` to save")


def _listed(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def _rests_on(nodes: Iterable[Node], edges: Iterable[Edge]) -> list[Handling]:
    return [n.handling for n in nodes] + [e.handling for e in edges]


class SavedResultService:
    def __init__(
        self,
        store: SavedResultStorage,
        graph: GraphPort,
        scheme: HandlingScheme,
        *,
        connections: ConnectionsRun = _not_here,
        query: QueryRun = _not_here,
        trend: TrendRun = _not_here,
        names: Names = _no_names,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
        new_id: Callable[[], str] = make_id,
    ) -> None:
        self.store = store
        self._graph = graph
        self._scheme = scheme
        self._connections = connections
        self._query = query
        self._trend = trend
        self._names = names
        self._now = now
        self._new_id = new_id

    def using(self, runners: ResultRunners) -> SavedResultService:
        """The same store and rules, saving with this request's analyses."""
        return SavedResultService(
            self.store, self._graph, self._scheme, connections=runners.connections,
            query=runners.query, trend=runners.trend, names=self._names, now=self._now,
            new_id=self._new_id,
        )  # fmt: skip

    async def save(
        self, case_id: str, principal: Principal, body: SaveResultBody
    ) -> SavedResultView:
        """The route's one door: each kind with its own question, or refused in words."""
        if body.kind == "connections" and body.connections is not None:
            return await self.save_connections(case_id, principal, body.connections)
        if body.kind == "query" and body.query is not None:
            return await self.save_query(case_id, principal, body.query, body.title or "")
        if body.kind == "trend" and body.trend_id:
            return await self.save_trend(case_id, principal, body.trend_id)
        raise ResultQuestionMissingError

    # --- reading --------------------------------------------------------------------------

    async def readable(self, case_id: str, result_id: str, reader: Principal) -> SavedResult | None:
        """The result, if this reader may read all of it: the store's query, then every node it
        holds through the graph as the reader. The dossiers' second line for a cited result."""
        found = await self.store.readable_one(case_id, result_id, reader, self._scheme)
        if found is None:
            return None
        return found if await self._nodes_visible(found, reader) else None

    async def _nodes_visible(self, result: SavedResult, reader: Principal) -> bool:
        if not result.node_ids:
            return True
        wanted = sorted(set(result.node_ids))
        seen = {n.id for n in await self._graph.get_nodes(wanted, reader)}
        return all(n in seen for n in wanted)

    def marking(self, result: SavedResult) -> str:
        return (
            highest([h.classification for h in result.handlings], self._scheme.classification)
            or self._scheme.classification[0]
        )

    async def _view(self, result: SavedResult) -> SavedResultView:
        names = await self._names([result.saved_by])
        return SavedResultView(
            id=result.id,
            kind=result.kind,
            title=result.title,
            summary=result.summary,
            marking=self.marking(result),
            inputs=result.inputs,
            found=result.found,
            saved_by=result.saved_by,
            saved_by_name=names.get(result.saved_by),
            saved_at=result.saved_at,
        )

    async def list_results(self, case_id: str, reader: Principal) -> list[SavedResultView]:
        held = await self.store.readable(case_id, reader, self._scheme)
        return [await self._view(r) for r in held if await self._nodes_visible(r, reader)]

    async def read(self, case_id: str, result_id: str, reader: Principal) -> SavedResultView:
        found = await self.readable(case_id, result_id, reader)
        if found is None:
            raise ResultNotFoundError
        return await self._view(found)

    # --- saving ---------------------------------------------------------------------------

    async def _keep(
        self,
        case_id: str,
        principal: Principal,
        kind: ResultKind,
        title: str,
        summary: str,
        inputs: dict[str, Any],
        found: dict[str, Any],
        node_ids: list[str],
        handlings: list[Handling],
    ) -> SavedResultView:
        result = SavedResult(
            id=self._new_id(),
            investigation_id=case_id,
            kind=kind,
            title=title,
            summary=summary,
            inputs=inputs,
            found=found,
            node_ids=node_ids,
            handlings=handlings,
            saved_by=principal.id,
            saved_at=self._now(),
        )
        await self.store.save(result)
        return await self._view(result)

    async def save_connections(
        self, case_id: str, principal: Principal, req: ConnectionsRequest
    ) -> SavedResultView:
        answer = await self._connections(case_id, req, principal)
        nodes = {n.id: n for p in answer.paths for n in p.nodes}
        ends = {i: display_name(n) for i, n in nodes.items()}
        for end in (req.source, req.target):
            if end not in nodes:
                node = await self._graph.get_node(end, principal)
                ends[end] = display_name(node) if node is not None else "an item"
                if node is not None:
                    nodes[end] = node
        title = f"How are these connected? {ends[req.source]} to {ends[req.target]}"
        if answer.degree is None or not answer.paths:
            summary = f"Not connected within {answer.searched_to} steps"
        else:
            middle = [display_name(n) for n in answer.paths[0].nodes[1:-1]]
            summary = f"{answer.degree} steps" + (f": through {_listed(middle)}" if middle else "")
            if len(answer.paths) > 1:
                summary += f" ({len(answer.paths)} routes)"
        edges = {e.id: e for p in answer.paths for e in p.edges}
        return await self._keep(
            case_id, principal, "connections", title, summary,
            # Not `more`: whether routes lie beyond those kept is the saver's to know, and they may
            # pass through items a later reader may not see (the FS3 review, S4; rule 7).
            req.model_dump(mode="json"), answer.model_dump(mode="json", exclude={"more"}),
            # Both ends always, route or none: the title names them and the inputs hold their ids,
            # so the answer rests on them (the F2/C4 clearing review's M1; rule 3). An end the saver
            # was not given is still rested on by id, so the graph's second line hides it from all.
            sorted({*nodes, req.source, req.target}), _rests_on(nodes.values(), edges.values()),
        )  # fmt: skip

    async def save_query(
        self, case_id: str, principal: Principal, query: PatternQuery, title: str
    ) -> SavedResultView:
        answer = await self._query(case_id, query, principal)
        if answer.mode != "sync" or answer.subgraph is None:
            raise ResultTooLargeError
        sub = answer.subgraph
        summary = f"{len(sub.nodes)} items and {len(sub.edges)} links matched"
        named = title.strip() or "A query"
        return await self._keep(
            case_id, principal, "query", named, summary, query.model_dump(mode="json"),
            sub.model_dump(mode="json"), sorted({n.id for n in sub.nodes}),
            _rests_on(sub.nodes, sub.edges),
        )  # fmt: skip

    async def save_trend(
        self, case_id: str, principal: Principal, trend_id: str
    ) -> SavedResultView:
        figures = await self._trend(case_id, trend_id, principal)
        if figures is None:
            raise ResultNotFoundError
        result = figures.result
        summary = f"{result.events} events over {figures.definition.weeks} weeks"
        handlings = [Handling(**h.model_dump()) for h in result.handlings]
        return await self._keep(
            case_id, principal, "trend", figures.definition.title, summary,
            {"trend_id": trend_id}, figures.model_dump(mode="json"), [], handlings,
        )  # fmt: skip


__all__ = [
    "CiteResultBody",
    "ResultQuestionMissingError",
    "ResultRunners",
    "ResultNotFoundError",
    "ResultTooLargeError",
    "SaveResultBody",
    "SavedResultList",
    "SavedResultService",
    "SavedResultView",
]
