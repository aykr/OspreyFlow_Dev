"""The Explore panel's figures, kept (`06_DECISIONS.md` ADR-100's cost rule, Amendment 3).

Counted live they took 8.4 s (what the case holds) and 7.8 s (the top ten) on the Enron case,
measured, so each is computed once and kept in Valkey, keyed by the reader's access class, which
includes the case's datasets (`cache.principal_class`): never counted once for everyone and
filtered afterwards. What is kept is cleared on every graph write the Conduit makes, and lasts an
hour at most for a write it does not see (a seed run from its own container). Each figure says
when it was counted.
"""

from __future__ import annotations

import asyncio
import hashlib
from collections import Counter, defaultdict
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, Protocol

from ports.analytics import AnalyticsPort
from ports.compute import ComputePort
from ports.graph import GraphPort, SubgraphTooLarge
from schemas.analytics import EventFilter, HistogramBucketing, HistogramRequest
from schemas.compute import CommunityRequest
from schemas.domain import (
    Edge,
    Node,
    OntologySchema,
    PatternEdge,
    PatternNode,
    PatternQuery,
    Principal,
)
from schemas.explore import (
    Bridge,
    BusiestDays,
    BusyDay,
    Group,
    Groups,
    MarkedNode,
    RankedLinks,
    RankedNodes,
    StarterQuestion,
    StarterQuestions,
    TypeCounts,
    WhatsNew,
)

from .overview import _breach
from .starter_questions import STARTERS_SHOWN, suited
from .suppression import NodeNotVisibleError, SuppressionMark
from .working_set.models import MAX_EDGES, MAX_NODES, LimitExceededError

#: How many groups and bridges are named; the rest are counted.
TOP_GROUPS = 10

#: How many loads, confirmations and marks "what is new" names; the rest are counted.
WHATS_NEW_SHOWN = 10

#: How many marked nodes are looked up at once.
_MARK_LOOKUPS = 16

#: A day, the busiest days' bucket.
DAY_SECONDS = 86_400

#: How long a figure is kept when no write the Conduit sees clears it first.
EXPLORE_TTL_SECONDS = 3600
#: Bumped when what is kept changes shape, so an older entry is never read as a newer one.
_VERSION = "v1"


#: How many nodes a starter question may match and still be run: the query builder's own limit
#: (`PatternQuery.limit`). Counting is stopped there, so a question matching more costs no more
#: than one matching this many (ADR-100 Amendment 7: counted to the working set's cap, a chain over
#: the Enron case ran for minutes).
STARTER_RUN_LIMIT = 1000

#: How many starter chains are checked against the store at once (ADR-100 Amendment 10).
_STARTER_CHECKS = 8


class StarterNotOffered(LookupError):
    """The question is not one offered for this case, as this reader sees it."""


class TooManyMatches(Exception):
    """At least `at_least` nodes match: nothing is added, and the query builder is where to narrow
    it (rule 2: never the first slice of a larger answer)."""

    def __init__(self, at_least: int) -> None:
        super().__init__(f"at least {at_least} nodes match")
        self.at_least = at_least


class MarkSource(Protocol):
    async def recent(self) -> list[SuppressionMark]: ...


class ExploreCache(Protocol):
    async def get(self, query_signature: str, principal: Principal) -> Any | None: ...
    async def put(self, query_signature: str, principal: Principal, result: Any) -> None: ...
    async def invalidate_prefix(self) -> None: ...


def _now() -> datetime:
    return datetime.now(UTC)


class ExploreService:
    def __init__(
        self,
        graph: GraphPort,
        cache: ExploreCache | None,
        *,
        now: Callable[[], datetime] = _now,
    ) -> None:
        self._graph = graph
        self._cache = cache
        self._now = now

    async def counts(self, principal: Principal, *, fresh: bool = False) -> TypeCounts:
        """The principal's per-type counts, kept (ADR-100 Amendment 3). A kept entry that says
        nothing of when it was counted (one from before the stamp existed) is a miss, and `fresh`
        skips what is kept altogether; either way the new count is kept in its place."""
        signature = f"explore:{_VERSION}:counts"
        if (
            not fresh
            and self._cache is not None
            and (held := await self._cache.get(signature, principal))
            and (kept := TypeCounts.model_validate(held)).computed_at is not None
        ):
            return kept
        counts = (await self._graph.type_counts(principal)).model_copy(
            update={"computed_at": self._now()}
        )
        if self._cache is not None:
            await self._cache.put(signature, principal, counts.model_dump(mode="json"))
        return counts

    async def most_connected(
        self,
        principal: Principal,
        *,
        entity_type: str | None = None,
        limit: int = 10,
        offset: int = 0,
    ) -> RankedNodes:
        signature = f"explore:{_VERSION}:most-connected:{entity_type or '*'}:{limit}:{offset}"
        if self._cache is not None and (held := await self._cache.get(signature, principal)):
            return RankedNodes.model_validate(held)
        ranked = (
            await self._graph.most_connected(
                principal, entity_type=entity_type, limit=limit, offset=offset
            )
        ).model_copy(update={"computed_at": self._now()})
        if self._cache is not None:
            await self._cache.put(signature, principal, ranked.model_dump(mode="json"))
        return ranked

    async def busiest_links(
        self,
        principal: Principal,
        *,
        edge_type: str | None = None,
        limit: int = 10,
        offset: int = 0,
        node_id: str | None = None,
    ) -> RankedLinks:
        signature = (
            f"explore:{_VERSION}:busiest-links:{edge_type or '*'}:{node_id or '*'}:{limit}:{offset}"
        )
        if self._cache is not None and (held := await self._cache.get(signature, principal)):
            return RankedLinks.model_validate(held)
        ranked = (
            await self._graph.busiest_links(
                principal, edge_type=edge_type, limit=limit, offset=offset, node_id=node_id
            )
        ).model_copy(update={"computed_at": self._now()})
        if self._cache is not None:
            await self._cache.put(signature, principal, ranked.model_dump(mode="json"))
        return ranked

    async def busiest_days(
        self,
        principal: Principal,
        analytics: AnalyticsPort,
        case_events: EventFilter,
        *,
        limit: int = 10,
        offset: int = 0,
    ) -> BusiestDays:
        """The case's days by events (ADR-100 decision 5), from its daily histogram. Events belong
        to a case, not a dataset (ADR-099 decision 7), so what is kept is keyed by the case's own
        filter too (its scope)."""
        scope = hashlib.sha256(case_events.model_dump_json().encode()).hexdigest()[:16]
        signature = f"explore:{_VERSION}:busiest-days:{scope}:{limit}:{offset}"
        if self._cache is not None and (held := await self._cache.get(signature, principal)):
            return BusiestDays.model_validate(held)
        histogram = await analytics.histogram(
            HistogramRequest(
                filter=case_events,
                bucketing=HistogramBucketing.FIXED_INTERVAL,
                interval_seconds=DAY_SECONDS,
            ),
            principal,
        )
        ranked = sorted(
            (b for b in histogram.buckets if b.start is not None and b.end is not None and b.count),
            key=lambda b: (-b.count, b.start),
        )
        days = BusiestDays(
            days=[
                BusyDay(start=b.start, end=b.end, count=b.count)  # type: ignore[arg-type]
                for b in ranked[offset : offset + limit]
            ],
            total=len(ranked),
            offset=offset,
            computed_at=self._now(),
        )
        if self._cache is not None:
            await self._cache.put(signature, principal, days.model_dump(mode="json"))
        return days

    async def groups(
        self, principal: Principal, compute: ComputePort, *, top: int = TOP_GROUPS
    ) -> Groups:
        """ADR-100 decision 6 (Amendment 5): the case's largest groups and the nodes bridging
        them, from its structure alone (ids, ends), within the working set's caps. A case over
        them is the typed `limit_exceeded`, never a sample (rule 2)."""
        signature = f"explore:{_VERSION}:groups:{top}"
        if self._cache is not None and (held := await self._cache.get(signature, principal)):
            return Groups.model_validate(held)
        try:
            structure = await self._graph.link_structure(
                principal, max_nodes=MAX_NODES, max_edges=MAX_EDGES
            )
        except SubgraphTooLarge as too_large:
            raise LimitExceededError(
                _breach(too_large.nodes, too_large.edges, MAX_NODES, MAX_EDGES)
            ) from too_large
        labels = await compute.communities(CommunityRequest(structure=structure))
        group_of = {n.id: labels.get(n.id) or f"singleton:{n.id}" for n in structure.nodes}
        type_of = {n.id: n.type for n in structure.nodes}
        members: dict[str, list[str]] = defaultdict(list)
        for node_id, group in group_of.items():
            members[group].append(node_id)
        inside: Counter[str] = Counter()
        degree: Counter[str] = Counter()
        reached: dict[str, set[str]] = defaultdict(set)
        for edge in structure.edges:
            a, b = edge.source, edge.target
            if a not in group_of or b not in group_of:
                continue
            degree[a] += 1
            degree[b] += 1
            if group_of[a] == group_of[b]:
                inside[a] += 1
                inside[b] += 1
            else:
                reached[a].add(group_of[b])
                reached[b].add(group_of[a])
        ranked = sorted(members, key=lambda g: (-len(members[g]), g))
        shown: list[Group] = []
        for group in ranked[:top]:
            central = min(members[group], key=lambda n: (-inside[n], n))
            node = await self._graph.get_node(central, principal)
            if node is None:
                continue
            types = Counter(type_of[n] for n in members[group])
            shown.append(
                Group(
                    id=group,
                    size=len(members[group]),
                    dominant_type=min(types, key=lambda t: (-types[t], t)),
                    central=node,
                    central_links=inside[central],
                )
            )
        bridging = sorted(reached, key=lambda n: (-len(reached[n]), -degree[n], n))
        bridges: list[Bridge] = []
        for node_id in bridging[:top]:
            node = await self._graph.get_node(node_id, principal)
            if node is not None:
                bridges.append(
                    Bridge(node=node, groups_reached=len(reached[node_id]), links=degree[node_id])
                )
        found = Groups(
            groups=shown,
            total_groups=len(members),
            not_shown_groups=len(members) - len(shown),
            bridges=bridges,
            total_bridges=len(bridging),
            computed_at=self._now(),
        )
        if self._cache is not None:
            await self._cache.put(signature, principal, found.model_dump(mode="json"))
        return found

    async def whats_new(
        self, principal: Principal, marks: MarkSource, *, shown: int = WHATS_NEW_SHOWN
    ) -> WhatsNew:
        """ADR-100 decision 7 (Amendment 6): the latest loads into the case's datasets and the
        nodes colleagues confirmed there, both counted in the store and kept; and the nodes marked
        for suppression there, read each time, since a mark writes nothing to the graph that would
        clear what is kept. A mark is named and counted only when the store gives the reader its
        node (rule 3): a mark on a node they cannot see is in neither the list nor the total."""
        signature = f"explore:{_VERSION}:whats-new:{shown}"
        held = await self._cache.get(signature, principal) if self._cache is not None else None
        if held:
            kept = WhatsNew.model_validate(held)
        else:
            loads = await self._graph.recent_loads(principal, limit=shown)
            confirmed = await self._graph.recently_confirmed(principal, limit=shown)
            kept = WhatsNew(
                loads=loads.loads,
                loads_total=loads.total,
                confirmed=confirmed.nodes,
                confirmed_total=confirmed.total,
                marked=[],
                marked_total=0,
                computed_at=self._now(),
            )
            if self._cache is not None:
                await self._cache.put(signature, principal, kept.model_dump(mode="json"))
        marked = await self._visible_marks(principal, marks)
        return kept.model_copy(update={"marked": marked[:shown], "marked_total": len(marked)})

    async def _visible_marks(self, principal: Principal, marks: MarkSource) -> list[MarkedNode]:
        every = await marks.recent()
        lookups = asyncio.Semaphore(_MARK_LOOKUPS)

        async def look(mark: SuppressionMark) -> MarkedNode | None:
            async with lookups:
                node = await self._graph.get_node(mark.node_id, principal)
            if node is None:
                return None
            return MarkedNode(
                node=node, marked_at=mark.marked_at, marked_by=mark.marked_by, reason=mark.reason
            )

        found = await asyncio.gather(*(look(m) for m in every))
        return [m for m in found if m is not None]

    async def starter_questions(
        self, principal: Principal, ontology: OntologySchema
    ) -> StarterQuestions:
        """ADR-100 decision 8 (Amendments 7 and 10): from the case's kept counts, so a type the
        reader cannot see, or only another dataset holds, shapes no question; and only a chain the
        case's data forms, as this reader sees it, is offered or counted."""
        formed = await self._formed_starters(principal, ontology)
        return StarterQuestions(questions=formed[:STARTERS_SHOWN], total=len(formed))

    async def _formed_starters(
        self, principal: Principal, ontology: OntologySchema
    ) -> list[StarterQuestion]:
        """ADR-100 Amendment 10: every chain `suited` builds from the counts that at least one
        record in the case forms, each counted in the store as the reader to a ceiling of one
        (`match_count`, the access step on every node and link of the walk, rule 3), so a chain
        formed only through a hidden link is neither offered nor counted. Which chains are formed
        is kept with the case's other figures, by question id; a question is always rebuilt from
        the counts and the ontology, never read back from what is kept."""
        candidates = suited(await self.counts(principal), ontology)
        signature = f"explore:{_VERSION}:starters-formed"
        held = await self._cache.get(signature, principal) if self._cache is not None else None
        known: dict[str, bool] = dict(held) if isinstance(held, dict) else {}
        unknown = [q for q in candidates if q.id not in known]
        if unknown:
            checks = asyncio.Semaphore(_STARTER_CHECKS)

            async def formed(question: StarterQuestion) -> bool:
                async with checks:
                    return await self._graph.match_count(question.pattern, principal, ceiling=1) > 0

            found = await asyncio.gather(*(formed(q) for q in unknown))
            known.update({q.id: f for q, f in zip(unknown, found, strict=True)})
            if self._cache is not None:
                await self._cache.put(signature, principal, known)
        return [q for q in candidates if known.get(q.id)]

    async def run_starter(
        self, principal: Principal, ontology: OntologySchema, question_id: str
    ) -> tuple[list[Node], list[Edge]]:
        """ADR-100 Amendment 7: the nodes an offered question matches and the links among them,
        both read as the reader. Only a question built for this case's own counts runs; it is
        counted first, and past `STARTER_RUN_LIMIT` refused whole."""
        offered = {q.id: q for q in await self._formed_starters(principal, ontology)}
        question = offered.get(question_id)
        if question is None:
            raise StarterNotOffered(question_id)
        pattern = question.pattern.model_copy(update={"limit": STARTER_RUN_LIMIT})
        if await self._graph.match_count(pattern, principal, ceiling=STARTER_RUN_LIMIT) >= (
            STARTER_RUN_LIMIT
        ):
            raise TooManyMatches(STARTER_RUN_LIMIT)
        nodes = (await self._graph.match(pattern, principal)).nodes
        edges = await self._graph.edges_among([n.id for n in nodes], principal)
        return nodes, edges

    async def shared_pair(
        self, principal: Principal, node_id: str, other_id: str, *, edge_type: str
    ) -> tuple[list[Node], list[Edge]]:
        """ADR-100 Amendment 7 decision 4: a node, another who shares contacts with it, the
        contacts they share by `edge_type`, and the links among them, all read as the reader. The
        shared contacts are ADR-030's two-pinned-roots pattern, bounded by the first node's own
        contacts. A node the reader cannot see is refused as one that does not exist."""
        first = await self._graph.get_node(node_id, principal)
        other = await self._graph.get_node(other_id, principal)
        if first is None or other is None:
            raise NodeNotVisibleError(node_id if first is None else other_id)
        pattern = PatternQuery(
            nodes=[
                PatternNode(var="a", entity_type=first.type, node_id=first.id),
                PatternNode(var="x"),
                PatternNode(var="b", entity_type=other.type, node_id=other.id),
            ],
            edges=[
                PatternEdge(edge_type=edge_type, from_var="a", to_var="x"),
                PatternEdge(edge_type=edge_type, from_var="b", to_var="x"),
            ],
            limit=STARTER_RUN_LIMIT,
        )
        matched = {n.id: n for n in (await self._graph.match(pattern, principal)).nodes}
        nodes = [first, other, *(n for i, n in matched.items() if i not in (first.id, other.id))]
        if len(nodes) - 2 >= STARTER_RUN_LIMIT:
            raise TooManyMatches(STARTER_RUN_LIMIT)
        edges = await self._graph.edges_among([n.id for n in nodes], principal)
        return nodes, edges

    async def invalidate(self) -> None:
        if self._cache is not None:
            await self._cache.invalidate_prefix()
