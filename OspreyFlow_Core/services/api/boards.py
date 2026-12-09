"""Drawing boards (ADR-143 decisions 4 to 7; Amendments 2 and 3; spec 03 §3.1c; L3.3).

A board is a case view with drawing switched on (`case_views.py`). What is drawn on it is data: a
node or link written into the graph with an `analyst_drawn` provenance (`Provenance.drawn`), into
the case's **analyst layer** (`dataset_scope.analyst_writes_into`), or, for a case that began as a
drawing, into its **drawn dataset** (Amendment 3 decision 1), and never into a source. The board's
item registry (`board_store.py`) holds ids alone.

**Rule 3.** Every read goes through the reader's own principal, already scoped by `get_principal`
to the case's read set, so the adapter filters each element by marking and dataset: another case's
layer is never in that set, and an element the reader may not see is absent exactly as one that
does not exist. The registry is read by case, so another case's board or item is not found. The
routes stand behind the case's own level check first.

**What each refusal says.** A refusal names the rule it keeps, in words: the case's marking
ceiling (Amendment 2 decision 3), the reader's own clearance, a type not in the case's model (C14),
a link's ends not on the board, an item that is not the reader's own (decision 5). **A ceiling is
told only as the reader may know it** (`Boards.ceiling_told`; GG4j): a reader below it is told, in
the opened board and in a refusal's words, the highest marking within both it and their clearance.

**Matching never merges** (decision 6; rule 6): *Same* writes one `SAME_AS` (score 1.0) into the
layer and *Not the same* one `NOT_SAME_AS`; neither node is changed. A suggestion is `inferred` and
does nothing by itself (rule 5).

**Withdrawing never deletes** (decision 5): the element is taken out of every read as a reverted
element is (`withdraw_elements`, under the board's own id for the withdrawal) and stays in the store
and the audit. A drawn link touching a withdrawn node goes with it; the watch ends.
"""

from __future__ import annotations

import difflib
import json
import re
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256
from types import SimpleNamespace
from typing import Any, Protocol

from services.ingest.ceiling import AboveTheDeploymentCeiling, DeploymentCeiling

from adapters.media_objectstore import content_type_of, reference_for
from conduit_common.identity import new_edge_id, new_id
from ontology.handling import (
    BOARD_SOURCE_LOCATOR,
    HandlingScheme,
    cited_documents_kept,
    merge_handling,
    without_legal_basis,
)
from ontology.validation import validate_properties
from ports.graph import GraphPort, SuggestOptions
from ports.media import MediaStore
from schemas.boards import (
    AnalysisLinkInput,
    Board,
    BoardInput,
    BoardOpened,
    BoardReference,
    DrawnItemEdit,
    DrawnItemInput,
    DrawnItemMade,
    DrawnLinkInput,
    DrawnWatch,
    EvidenceAttached,
    MatchDecision,
    MatchSuggestion,
    MatchSuggestions,
    PictureChoice,
    SameAsInput,
    Withdrawn,
)
from schemas.case_views import NodePosition
from schemas.domain import (
    NOT_SAME_AS,
    SAME_AS,
    DrawnAssertion,
    Edge,
    EdgeTypeDef,
    EdgeWrite,
    Grading,
    Handling,
    Node,
    NodeId,
    NodeWrite,
    OntologySchema,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
)

from .board_store import BoardItem, BoardItemStore, new_item, new_watch
from .case_views import CaseViewStore, StoredCaseView, ViewNotFound
from .dataset_scope import analyst_writes_into
from .datasets import COMPOSITE, DRAWN, Dataset, DatasetStore
from .document_content import DOCUMENT_TYPE, UPLOAD_TYPES
from .end_handling import request_after_write
from .entity_pictures import DEPICTS, PICTURE_TYPES  # ADR-105's own names and formats
from .evidence_brief import display_name
from .submissions import SubmissionRefused, SubmissionStore, registers
from .working_set.models import LimitExceededError

#: Never drawn on a board: what the platform itself raises or holds as evidence.
_NOT_DRAWN_NODE_TYPES = frozenset({"Alert", DOCUMENT_TYPE})
_NOT_DRAWN_LINK_TYPES = frozenset({SAME_AS, NOT_SAME_AS, DEPICTS, "ALERTED_ON", "MENTIONED_IN"})
#: How alike a drawn name and a loaded one must be to be offered (decision 6).
MATCH_AT = 0.75
#: The most suggestions answered at once; past it `more` is set (rule 2).
MATCH_LIMIT = 20
#: The withdrawal's own id on a withdrawn element (`withdraw_elements`'s `load_id`).
WITHDRAWAL_PREFIX = "board-withdrawal:"


class BoardNotFound(Exception):
    """No board by that id in the case that the reader may see (absent, another's private board,
    another case's, or a view that is not a board), alike."""


#: An end of a link the reader may not read, in the link's token: the same for every such end.
UNREAD_END = "unread"


def content_token(element: Node | Edge) -> str:
    """A token of what a drawn element says (the FS1 recheck 2, M-4): its type, properties, drawn
    assertion (label, grading, source note and document), marking and, for a link, its ends. Any
    edit changes it; a read never does. *Verify* holds to the token its verifier read."""
    said = {
        "type": element.type,
        "properties": element.properties,
        "drawn": element.provenance.drawn.model_dump(mode="json")
        if element.provenance.drawn is not None
        else None,
        "marking": element.handling.classification,
        "ends": [element.source, element.target] if isinstance(element, Edge) else None,
    }
    return sha256(json.dumps(said, sort_keys=True, default=str).encode()).hexdigest()[:32]


class DrawingRefused(Exception):
    """A drawing refused in words, before anything is written."""

    def __init__(self, code: str, message: str, *, status: int = 409) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


class NotTheBoardsCreator(Exception):
    """A shared board the reader can see but did not make: only its creator draws on it."""


class ItemNotFound(Exception):
    """No drawn item by that id in the case that the reader may see."""


@dataclass(frozen=True)
class Into:
    """Where a case's drawing is written, and the ceiling on it."""

    dataset_id: str
    ceiling: str
    #: The case's dataset a drawn item's watch is set on (Amendment 2 decision 8).
    watched: str | None
    drawn_dataset: bool


class _Models(Protocol):
    async def live(self, dataset_id: str) -> Any: ...


class _CaseTypes(Protocol):
    """`LinkTypeService.case_types` (ADR-143 decision 9): the link types a case may use, a proposal
    of its own among them (case-b's L3.5 offers a case its own proposals alone, rule 3)."""

    async def case_types(self, investigation_id: str, principal: Principal) -> dict[str, Any]: ...


class _Projection(Protocol):
    async def filtered_view(self, case_id: str, principal: Principal, keeps: Any) -> Any: ...


@dataclass
class Boards:
    """The board service, built per request from the app's stores."""

    graph: GraphPort
    views: CaseViewStore
    items: BoardItemStore
    datasets: DatasetStore
    ontology: OntologySchema
    scheme: HandlingScheme
    models: _Models | None = None
    media: MediaStore | None = None
    cap_breach: Callable[[int, int], Any] | None = None
    #: Decision 9: a case's own proposed link types are usable on its boards at once.
    case_types: _CaseTypes | None = None
    #: ADR-148 decision 10 (SE1): the deployment's highest marking. `None` is no deployment ceiling
    #: (a board built without one, as the unit tests do); the app always gives one.
    deployment_ceiling: DeploymentCeiling | None = None
    #: ADR-010 Amendment 3 decision 7: where a drawn node's raised marking is requested for its
    #: events. `None` only where a board is built without an analytics store (the unit tests).
    analytics: Any = None
    #: R94 (FS1): each item drawn is submitted data, *Added* by its drawer. `None` only where a
    #: board is built without one (the unit tests); the app always gives one.
    submissions: SubmissionStore | None = None

    async def _register(
        self, item: BoardItem, watch: DrawnWatch | None, handling: Handling, principal: Principal
    ) -> None:
        """The board's registry and, for R94, the submission store: each item drawn is *Added* by
        its drawer, with what it rests on (rule 3: the store's query filters on it, review3's M1):
        its element's handling as written, and for a link, "same as" or picture each end's too, as
        its drawer reads them now (review3's second S1). An end not read leaves the row unknown,
        viewable by no one until the start-up sync reads it (`submission_handlings.py`).

        Two writes, not one (the FS1 review, S5): should the second fail, the item is held with no
        submission until the next start, whose migration gives it one, *Added* by its drawer, and
        not marked as held before submitted data began (`submissions.py`'s `connect`)."""
        await self.items.add(item, watch)
        # R127 Q4: a picture goes with its node, verified and merged with it, so it makes no
        # submission of its own (`registers`); every other drawn item is added with its handlings.
        if self.submissions is None or not registers(item.kind):
            return
        handlings: list[Handling] | None = [handling]
        if item.kind != "node":
            ends = [e for e in (item.source, item.target) if e is not None]
            read = {n.id: n.handling for n in await self.graph.get_nodes(ends, principal)}
            known = len(ends) == 2 and all(e in read for e in ends)
            handlings = [handling, *(read[e] for e in ends)] if known else None
        # `None` (an end not read) is not known: the row is shown to no one until the sync reads it.
        await self.submissions.add(
            item.item_id,
            case_id=item.case_id,
            dataset_id=item.dataset_id,
            by=item.author,
            handlings=handlings,
        )

    async def readable_items(self, case_id: str, principal: Principal) -> dict[str, BoardItem]:
        """The case's live items whose element the reader may read, by item id: each element read
        through the graph as the principal (rule 3), so an item the reader may not read is not
        there, exactly as a missing one."""
        held = await self.readable_content(case_id, principal)
        return {k: item for k, (item, _) in held.items()}

    async def readable_content(
        self, case_id: str, principal: Principal
    ) -> dict[str, tuple[BoardItem, str]]:
        """`readable_items` with each element's `content_token`, as this reader read it: what a
        verifier saw, which *Verify* holds to (the FS1 recheck 2, M-4)."""
        live = [i for i in await self.items.in_case(case_id) if i.withdrawn_at is None]
        nodes = [i.element_id for i in live if i.kind == "node"]
        edges = [i.element_id for i in live if i.kind != "node"]
        seen: dict[str, Node | Edge] = {
            n.id: n for n in (await self.graph.get_nodes(nodes, principal) if nodes else [])
        }
        seen |= {e.id: e for e in (await self.graph.get_edges(edges, principal) if edges else [])}
        # A link's, "same as"'s or picture's verifier verifies what it joins (the FS1 recheck 3,
        # M-5): each end's token, as this reader reads it, folds into the edge's. An end they may
        # not read is a fixed marker, so the token tells them nothing of it.
        ends = {
            end
            for e in seen.values()
            if isinstance(e, Edge)
            for end in (e.source, e.target)
            if end not in seen
        }
        if ends:
            seen |= {n.id: n for n in await self.graph.get_nodes(sorted(ends), principal)}

        # R127 Q4: a node's verifier verifies its pictures too (they make no submission of their
        # own), so each live picture of the node this reader may read folds into the node's token:
        # a picture added or replaced after the verifier read the node breaks the hold. One the
        # reader may not read is not folded in, and tells them nothing.
        pictures: dict[str, list[str]] = {}
        for i in live:
            if i.kind == "picture" and i.target is not None and i.element_id in seen:
                pictures.setdefault(i.target, []).append(content_token(seen[i.element_id]))

        def token(element: Node | Edge) -> str:
            own = content_token(element)
            if not isinstance(element, Edge):
                shown = sorted(pictures.get(element.id, []))
                return (
                    own if not shown else sha256("|".join([own, *shown]).encode()).hexdigest()[:32]
                )
            held = [
                content_token(seen[end]) if end in seen else UNREAD_END
                for end in (element.source, element.target)
            ]
            return sha256("|".join([own, *held]).encode()).hexdigest()[:32]

        return {i.item_id: (i, token(seen[i.element_id])) for i in live if i.element_id in seen}

    # --- where drawing goes ---------------------------------------------------------------

    def _top(self) -> str:
        return self.scheme.classification[-1]

    def _strictest(self, markings: Sequence[str]) -> str:
        ranked = [m for m in markings if m in self.scheme.classification]
        if not ranked:
            return self._top()
        return min(ranked, key=self.scheme.classification.index)

    async def ceiling(self, case_id: str) -> str:
        """Amendment 2 decision 3: nothing in a case's layer above its dataset's highest allowed
        marking (the strictest of those it reads; the deployment's highest where none is set)."""
        return await self._ceiling_of(await self.datasets.chosen_of_case(case_id))

    async def _ceiling_of(self, chosen: Sequence[Dataset]) -> str:
        """The strictest highest marking of what the case reads: a composite's own, if it has one,
        and each of its members' (a composite holds no data of its own, so its members' ceilings
        are its own; the orchestrator's review of L3.3, finding 2)."""
        markings = [d.highest_marking for d in chosen if d.highest_marking]
        members = [m for d in chosen if d.kind == COMPOSITE for m in d.members]
        if members:
            held = await self.datasets.egress_of(members)
            markings += [d.highest_marking for d in held.values() if d.highest_marking]
        return self._strictest(markings)

    async def into(self, case_id: str) -> Into:
        """The case's drawn dataset when it began as a drawing (Amendment 3 decision 1); otherwise
        its analyst layer, made by the writer if the case has none yet (ADR-143 Amendment 1). Only
        ever called inside a route, after its level check."""
        chosen = await self.datasets.chosen_of_case(case_id)
        ceiling = await self._ceiling_of(chosen)
        if chosen and chosen[0].kind == DRAWN:
            return Into(chosen[0].id, ceiling, chosen[0].id, drawn_dataset=True)
        layer = (await analyst_writes_into())[0]
        return Into(layer, ceiling, chosen[0].id if chosen else None, drawn_dataset=False)

    def check_marking(self, marking: str, ceiling: str, principal: Principal) -> None:
        """Every write site's first question, asked before anything is kept. The deployment's own
        highest marking comes before the case's (ADR-148 decision 10): refused with the documents'
        refusal, in words that say the deployment's limit and never the item's content.

        `ceiling` is the case's real one, and the check is against it. A refusal's words name a
        ceiling, the case's or the deployment's, only as `ceiling_told` gives it to this reader
        (GG4j): for the case's, the value the opened board sent them."""
        if marking not in self.scheme.classification:
            raise DrawingRefused(
                "not_a_marking", f"{marking} is not a marking of this deployment", status=422
            )
        if self.deployment_ceiling is not None and self.deployment_ceiling.above(marking):
            named = self.ceiling_told(self.deployment_ceiling.marking, principal)
            # With nothing to name (a clearance the scheme does not know), the checks below
            # refuse the write: such a clearance clears no marking.
            if named is not None:
                raise AboveTheDeploymentCeiling(named, "write")
        if not self.scheme.clears(ceiling, marking):
            words = f"{marking} is above this case's ceiling"
            told = self.ceiling_told(ceiling, principal)
            if told is not None:
                words += f", {told}: nothing drawn in this case may be marked above {told}"
            raise DrawingRefused("above_the_ceiling", words)
        if not self.scheme.clears(principal.clearance, marking):
            raise DrawingRefused(
                "above_your_clearance",
                f"{marking} is above your own clearance, {principal.clearance}",
            )

    def _handling(self, marking: str, principal: Principal) -> Handling:
        code = next(
            (c for c, h in self.scheme.handling_codes.items() if h.dissemination == "permitted"),
            next(iter(self.scheme.handling_codes)),
        )
        return Handling(
            classification=marking,
            handling_code=code,
            originator=principal.org_unit,
            owning_unit=principal.org_unit,
        )

    # --- what may be drawn ----------------------------------------------------------------

    async def _live_packs(self, case_id: str) -> set[str] | None:
        """The packs of the case's dataset's live model; `None` while it has no model yet."""
        if self.models is None:
            return None
        chosen = await self.datasets.chosen_of_case(case_id)
        if not chosen:
            return None
        return await self._packs_of(chosen[0].id)

    async def _packs_of(self, dataset_id: str) -> set[str] | None:
        if self.models is None:
            return None
        live = await self.models.live(dataset_id)
        return set(live.packs) if live is not None else None

    def _in_packs(self, name: str, packs: set[str] | None) -> bool:
        pack = self.ontology.type_packs.get(name)
        return packs is None or pack is None or pack in packs

    async def node_types(self, case_id: str) -> list[str]:
        """C14: a board's node types come only from the case's model: the core and the live
        model's packs; the deployment's whole ontology while the case's dataset has no model yet."""
        return self._node_types_in(await self._live_packs(case_id))

    async def dataset_node_types(self, dataset_id: str) -> list[str]:
        """C14 against one dataset's own live model: a drawn dataset merged into another is checked
        against the target's model, not the case's (Amendment 2 decision 6; L3.9)."""
        return self._node_types_in(await self._packs_of(dataset_id))

    async def dataset_link_types(self, dataset_id: str) -> list[str]:
        packs = await self._packs_of(dataset_id)
        return [name for name in self.link_types() if self._in_packs(name, packs)]

    def _node_types_in(self, packs: set[str] | None) -> list[str]:
        names = []
        for t in self.ontology.entity_types:
            if t.name in _NOT_DRAWN_NODE_TYPES:
                continue
            pack = self.ontology.type_packs.get(t.name)
            if packs is not None and pack is not None and pack not in packs:
                continue
            names.append(t.name)
        return sorted(names)

    def link_types(self) -> list[str]:
        """The model's own link types: never a system type, never a proposal's hidden storage label
        (another case's, which would tell this case of it: rule 3)."""
        return sorted(
            e.name
            for e in self.ontology.edge_types
            # A proposal's own storage label (`NAME__<proposal id>`) is `hidden`: listing it would
            # tell this case of another case's proposal (rule 3), send a storage label to the Glass
            # (rule 7), and let a link be drawn under it (ADR-143 decision 9; L3.5).
            if not e.system and not e.hidden and e.name not in _NOT_DRAWN_LINK_TYPES
        )

    async def model_link_types(self, case_id: str) -> list[str]:
        """C14 for links, as `node_types` for nodes: the model's link types in the core and the
        case's dataset's live packs."""
        packs = await self._live_packs(case_id)
        return [name for name in self.link_types() if self._in_packs(name, packs)]

    async def case_link_types(
        self, case_id: str, principal: Principal
    ) -> dict[str, tuple[EdgeTypeDef, str]]:
        """Each link type a board of this case may draw, with its definition and the label its
        links are written under: the model's, then the case's own proposals (decision 9), offered
        through `LinkTypeService.case_types` and nowhere else."""
        out: dict[str, tuple[EdgeTypeDef, str]] = {}
        for name in await self.model_link_types(case_id):
            held = self.ontology.edge_type(name)
            assert held is not None
            # A drawn link carries no properties (`DrawnLinkInput`), so a type requiring one
            # (`ROLE_IN`'s `role`) cannot be drawn: the adapter refuses it (L3.9's finding, L3.6).
            # Neither offered nor drawn; a merge may still map onto it, placing the property.
            if any(p.required for p in held.properties):
                continue
            out[name] = (held, name)
        if self.case_types is not None:
            for name, offered in (await self.case_types.case_types(case_id, principal)).items():
                if (
                    getattr(offered, "proposal_id", None) is not None
                    and name not in out
                    and name not in _NOT_DRAWN_LINK_TYPES
                ):
                    out[name] = (offered.definition, offered.storage_name)
        return out

    def markings_up_to(self, ceiling: str, principal: Principal) -> list[str]:
        return [
            m
            for m in self.scheme.classification
            if self.scheme.clears(ceiling, m) and self.scheme.clears(principal.clearance, m)
        ]

    def ceiling_told(self, ceiling: str, principal: Principal) -> str | None:
        """A marking ceiling as `principal` may be told it (rule 3; GG4j; the owner's ruling of
        26 November 2026): itself to a reader cleared for it; to anyone else the highest marking
        both under it and within their clearance; `None` where there is no such marking (a
        clearance the scheme does not know). A ceiling is sent to a reader, in a field or in a
        refusal's words, as this. A write is never checked against it, only against the real one."""
        held = self.markings_up_to(ceiling, principal)
        return held[-1] if held else None

    # --- boards ---------------------------------------------------------------------------

    async def board(self, case_id: str, board_id: str, reader: str) -> StoredCaseView:
        try:
            held = await self.views.get(case_id, board_id, reader)
        except ViewNotFound as missing:
            raise BoardNotFound(board_id) from missing
        if not held.drawing:
            raise BoardNotFound(board_id)
        return held

    async def own_board(self, case_id: str, board_id: str, reader: str) -> StoredCaseView:
        """A board the reader made: only its creator draws on it, moves its items or adds to it
        (ADR-143 decision 5; the lane's decision, logged)."""
        held = await self.board(case_id, board_id, reader)
        if held.created_by != reader:
            raise NotTheBoardsCreator(board_id)
        return held

    async def wire(self, board: StoredCaseView, principal: Principal) -> Board:
        live = [
            i for i in await self.items.on_board(board.case_id, board.id) if i.withdrawn_at is None
        ]
        drawn_nodes = [i.element_id for i in live if i.kind == "node"]
        seen = await self.graph.get_nodes(drawn_nodes, principal) if drawn_nodes else []
        # Its start as this reader may see it: references they may not see make no `selection`.
        refs = await self.graph.get_nodes(list(board.node_ids), principal) if board.node_ids else []
        return Board(
            id=board.id,
            case_id=board.case_id,
            name=board.name,
            created_by=board.created_by,
            created_at=board.created_at,
            shared=board.shared,
            drawn=len(seen),
            start="selection" if refs else "blank",
        )

    async def make(
        self,
        case_id: str,
        given: BoardInput,
        principal: Principal,
        *,
        projection: _Projection | None = None,
    ) -> StoredCaseView:
        """*New drawing board*: blank, from a view the reader may see (its loaded items now, as
        live references), or from a selection (only the nodes the reader may see are kept)."""
        wanted: list[NodeId] = []
        if given.start == "view":
            assert given.view_id is not None
            view = await self.views.get(case_id, given.view_id, principal.id)
            if view.node_ids is not None:
                wanted = list(view.node_ids)
            elif view.filter is not None and projection is not None:
                nodes, _ = await projection.filtered_view(case_id, principal, view.filter)
                wanted = [n.id for n in nodes]
        elif given.start == "selection":
            wanted = list(given.node_ids or [])
        seen = await self.graph.get_nodes(wanted, principal) if wanted else []
        # Drawn items selected come too, as references: a deleted board's items stay reachable.
        kept = [n.id for n in seen]
        return await self.views.save_board(case_id, given.name, principal.id, node_ids=kept)

    async def open(self, board: StoredCaseView, principal: Principal) -> BoardOpened:
        """The board now, as `principal` may see it: its live drawn items and its references."""
        live = [
            i for i in await self.items.on_board(board.case_id, board.id) if i.withdrawn_at is None
        ]
        drawn_nodes = [i.element_id for i in live if i.kind == "node"]
        wanted = list(dict.fromkeys([*(board.node_ids or []), *drawn_nodes]))
        nodes = await self.graph.get_nodes(wanted, principal) if wanted else []
        shown = [n.id for n in nodes]
        edges = await self.graph.edges_among(shown, principal) if len(shown) > 1 else []
        edges = [e for e in edges if e.type not in (DEPICTS,)]
        # Rule 3 (the orchestrator's ruling on L3.3, the strict default): `missing` counts only
        # what was lost, never what the reader was never allowed to see. That is the board's own
        # references whose drawn item has since been withdrawn, told to the board's creator, who
        # placed each of them seeing it. Anything hidden by its marking is counted nowhere.
        missing = 0
        if board.created_by == principal.id and board.node_ids:
            placed = set(board.node_ids)
            missing = len({
                i.element_id for i in await self.items.in_case(board.case_id)
                if i.element_id in placed and i.withdrawn_at is not None
            })  # fmt: skip
        if self.cap_breach is not None:
            breach = self.cap_breach(len(nodes), len(edges))
            if breach is not None:
                raise LimitExceededError(breach)
        drawn = [n.id for n in nodes if n.provenance.drawn is not None] + [
            e.id for e in edges if e.provenance.drawn is not None
        ]
        by_element = {i.element_id: i.item_id for i in live}
        items = {element: by_element[element] for element in drawn if element in by_element}
        # A drawn element made on another board of the case keeps its own item id.
        elements: list[Node | Edge] = [*nodes, *edges]
        for held in elements:
            if held.id not in items and held.provenance.drawn is not None:
                items[held.id] = held.provenance.drawn.item_id
        ceiling = await self.ceiling(board.case_id)
        return BoardOpened(
            board=await self.wire(board, principal),
            nodes=nodes,
            edges=edges,
            drawn=drawn,
            items=items,
            layout={k: v.model_dump() for k, v in board.layout.items() if k in set(shown)},
            missing=max(missing, 0),
            node_types=await self.node_types(board.case_id),
            link_types=sorted(await self.case_link_types(board.case_id, principal)),
            markings=self.markings_up_to(ceiling, principal),
            ceiling=self.ceiling_told(ceiling, principal),
            may_draw=board.created_by == principal.id,
        )

    # --- drawing --------------------------------------------------------------------------

    def _provenance(
        self, item_id: str, board: StoredCaseView, principal: Principal, given: Any, **extra: Any
    ) -> Provenance:
        drawn = DrawnAssertion(
            item_id=item_id,
            asserted_by=principal.id,
            board_id=board.id,
            case_id=board.case_id,
            label=given.label,
            grading=given.grading,
            source_note=given.source_note,
            source_document=given.source_document,
            **extra,
        )
        return Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[
                SourceRef(
                    document_id=given.source_document or f"drawn:{item_id}",
                    # No board id: a private board's is not told to the case (finding 7); the
                    # board is `drawn.board_id`, kept on every read for its author alone. The
                    # locator marks a source the board wrote, whose document is sent only to a
                    # reader who may read it (`ontology.handling.withhold_sources`).
                    locator=BOARD_SOURCE_LOCATOR,
                    excerpt_hash="",
                )
            ],
            first_seen=datetime.now(UTC),
            drawn=drawn,
        )

    async def _write(
        self, nodes: Sequence[NodeWrite], edges: Sequence[EdgeWrite]
    ) -> tuple[list[str], list[str]]:
        tx = await self.graph.begin_transaction()
        try:
            node_ids = list(await self.graph.upsert_nodes(nodes, tx)) if nodes else []
            edge_ids = list(await self.graph.upsert_edges(edges, tx)) if edges else []
        except Exception:
            await self.graph.rollback_transaction(tx)
            raise
        await self.graph.commit_transaction(tx)
        return node_ids, edge_ids

    async def _source_document_check(self, document_id: str | None, principal: Principal) -> None:
        """A source document must be one the reader may see in the case (decision 4)."""
        if document_id is None:
            return
        found = await self.graph.get_nodes([document_id], principal)
        if not found or found[0].type != DOCUMENT_TYPE:
            raise DrawingRefused(
                "no_such_document", "that document is not one this case holds", status=422
            )

    async def declare(
        self,
        board: StoredCaseView,
        given: DrawnItemInput,
        principal: Principal,
        *,
        floor: Handling | None = None,
        drawn: list[str] | None = None,
    ) -> DrawnItemMade:
        """*Add to board*: a node, marked, graded and sourced, into the case's layer (or drawn
        dataset), with its watch set (Amendment 2 decision 8).

        FC10 (the clearance's M1; rule 3): `floor`, a Document's handling, for an item placed from
        its finding, which holds the Document's words: a marking below the Document's is refused
        before anything is written, and the item carries the Document's handling, action and
        sanitisation codes (never its legal basis, ADR-094 Amendment 2). `drawn`, if given, has
        the item's id appended once its node is written, so a caller knows whether anything was
        (S1)."""
        if given.type not in await self.node_types(board.case_id):
            raise DrawingRefused(
                "not_in_the_model",
                f"{given.type} is not a type of this case's model: ask a data engineer to add it",
                status=422,
            )
        entity = self.ontology.entity_type(given.type)
        assert entity is not None
        try:
            validate_properties(entity, given.properties)
        except Exception as invalid:
            raise DrawingRefused("not_a_property", str(invalid), status=422) from invalid
        # The ceiling first: a refused drawing makes nothing, not even the case's layer.
        self.check_marking(given.marking, await self.ceiling(board.case_id), principal)
        if floor is not None and not self.scheme.clears(given.marking, floor.classification):
            raise DrawingRefused(
                "below_the_document",
                f"{given.marking} is below the document's own marking: an item placed from it is "
                f"marked {floor.classification} or above",
                status=422,
            )
        await self._source_document_check(given.source_document, principal)
        into = await self.into(board.case_id)
        item_id = new_id()
        now = datetime.now(UTC)
        handling = self._handling(given.marking, principal)
        if floor is not None:
            handling = handling.model_copy(
                update={
                    "handling_code": floor.handling_code,
                    "action_code": floor.action_code,
                    "sanitisation_code": floor.sanitisation_code,
                }
            )
        write = NodeWrite(
            id=new_id(),
            type=given.type,
            properties=dict(given.properties),
            provenance=self._provenance(item_id, board, principal, given, icon=given.icon),
            handling=handling,
            created_by=principal.id,
            created_at=now,
            datasets=[into.dataset_id],
        )
        (node_id,), _ = await self._write([write], [])
        if drawn is not None:
            drawn.append(item_id)
        item = new_item(
            board_id=board.id, case_id=board.case_id, kind="node", element_id=node_id,
            author=principal.id, dataset_id=into.dataset_id, item_id=item_id,
        )  # fmt: skip
        watch = new_watch(item, dataset_id=into.watched)
        await self._register(item, watch, write.handling, principal)
        await self.views.update_board(
            board.case_id, board.id, principal.id,
            layout={node_id: NodePosition(x=given.x, y=given.y)},
        )  # fmt: skip
        return DrawnItemMade(element_id=node_id, item_id=item_id, watch_id=watch.id)

    async def check_link_write(
        self, board: StoredCaseView, given: DrawnLinkInput, principal: Principal
    ) -> None:
        """What `link` refuses whatever the link's type: two different items, its marking (the
        drawer's clearance, the case's ceiling, the deployment's) and its source document. Asked by
        `link` itself, and by the board's new type before its proposal is written (review2's M1), so
        a link refused for any of these writes nothing at all."""
        if given.source == given.target:
            raise DrawingRefused("same_item", "a link joins two different items", status=422)
        self.check_marking(given.marking, await self.ceiling(board.case_id), principal)
        await self._source_document_check(given.source_document, principal)

    async def link(
        self, board: StoredCaseView, given: DrawnLinkInput, principal: Principal
    ) -> DrawnItemMade:
        """A drawn link between two items on the board the reader may see, drawn or loaded. The
        link lives in the layer; a loaded end stays in its dataset untouched (decision 2)."""
        offered = await self.case_link_types(board.case_id, principal)
        if given.type not in offered:
            raise DrawingRefused(
                "not_in_the_model", f"{given.type} is not a link type of this case's model",
                status=422,
            )  # fmt: skip
        edge_type, stored_as = offered[given.type]
        if given.source == given.target:
            raise DrawingRefused("same_item", "a link joins two different items", status=422)
        on_board = set(board.node_ids or []) | {
            i.element_id
            for i in await self.items.on_board(board.case_id, board.id)
            if i.kind == "node" and i.withdrawn_at is None
        }
        ends = await self.graph.get_nodes([given.source, given.target], principal)
        if len(ends) != 2 or given.source not in on_board or given.target not in on_board:
            raise DrawingRefused(
                "ends_not_on_the_board", "both ends of a link must be items on this board",
                status=422,
            )  # fmt: skip
        by_id = {n.id: n for n in ends}
        source_type, target_type = by_id[given.source].type, by_id[given.target].type
        if not _accepts(edge_type.from_types, source_type) or not _accepts(
            edge_type.to_types, target_type
        ):
            raise DrawingRefused(
                "wrong_ends",
                f"a {given.type} link runs from {', '.join(edge_type.from_types)} to "
                f"{', '.join(edge_type.to_types)}, not from {source_type} to {target_type}",
                status=422,
            )
        await self.check_link_write(board, given, principal)
        already = await self.graph.edges_among(
            [given.source, given.target], principal, edge_types=[given.type]
        )
        if any(
            e.provenance.drawn is not None and {e.source, e.target} == {given.source, given.target}
            for e in already
        ):
            raise DrawingRefused(
                "already_drawn", f"a {given.type} link is already drawn between these two items"
            )
        into = await self.into(board.case_id)
        item_id = new_id()
        write = EdgeWrite(
            id=new_edge_id(),
            # A proposal's links are written under its own storage label (ADR-090 Amendment 1).
            type=stored_as,
            source=given.source,
            target=given.target,
            provenance=self._provenance(item_id, board, principal, given),
            handling=self._handling(given.marking, principal),
            created_by=principal.id,
            created_at=datetime.now(UTC),
            datasets=[into.dataset_id],
        )
        _, (edge_id,) = await self._write([], [write])
        item = new_item(
            board_id=board.id, case_id=board.case_id, kind="link", element_id=edge_id,
            author=principal.id, dataset_id=into.dataset_id, item_id=item_id,
            source=given.source, target=given.target,
        )  # fmt: skip
        watch = new_watch(item, dataset_id=into.watched)
        await self._register(item, watch, write.handling, principal)
        return DrawnItemMade(element_id=edge_id, item_id=item_id, watch_id=watch.id)

    async def move(
        self, board: StoredCaseView, positions: dict[NodeId, dict[str, float]], principal: Principal
    ) -> None:
        """The board's own layout, for items on it the reader may see."""
        held = set(board.node_ids or []) | {
            i.element_id for i in await self.items.on_board(board.case_id, board.id)
        }
        wanted = [k for k in positions if k in held]
        seen = {n.id for n in await self.graph.get_nodes(wanted, principal)} if wanted else set()
        layout = {
            k: NodePosition(x=float(v.get("x", 0.0)), y=float(v.get("y", 0.0)))
            for k, v in positions.items()
            if k in seen
        }
        await self.views.update_board(board.case_id, board.id, principal.id, layout=layout)

    async def _own_item(
        self, case_id: str, item_id: str, principal: Principal
    ) -> tuple[BoardItem, Node | Edge]:
        item = await self.items.get(case_id, item_id)
        if item is None or item.withdrawn_at is not None:
            raise ItemNotFound(item_id)
        found: Sequence[Node | Edge]
        # The item is changed and written back from this read, so its cited documents are left in
        # (ADR-143 Amendment 8 item 5): an author who may no longer read one would otherwise erase
        # it by changing a label. The element goes to no one; the answer is ids alone.
        with cited_documents_kept():
            if item.kind == "node":
                found = await self.graph.get_nodes([item.element_id], principal)
            else:
                found = await self.graph.get_edges([item.element_id], principal)
        element = found[0] if found else None
        if element is None:
            raise ItemNotFound(item_id)
        if item.author != principal.id:
            raise DrawingRefused(
                "not_your_item", "only the person who drew an item edits or withdraws it",
                status=403,
            )  # fmt: skip
        if set(element.datasets) != {item.dataset_id}:
            raise DrawingRefused(
                "promoted",
                "this item has been promoted into a dataset: it is changed only by reverting "
                "its promotion",
            )
        # A drawing merged into a dataset is kept read-only for its audit (ADR-143 Amendment 2
        # decision 7; L3.9): what it holds that was not merged is changed by no one.
        if await self.datasets.drawn_merged_of(item.dataset_id) is not None:
            raise DrawingRefused(
                "drawing_merged",
                "this drawing has been merged into a dataset: it is kept read-only for its audit",
            )
        return item, element

    async def _resting_on(self, case_id: str, item: BoardItem) -> list[BoardItem]:
        """The live items with `item` as an end: links, "same as" and pictures."""
        return [
            other
            for other in await self.items.in_case(case_id)
            if other.withdrawn_at is None and item.element_id in (other.source, other.target)
        ]

    async def _sent_back_if_verified_meanwhile(
        self, case_id: str, item: BoardItem, principal: Principal
    ) -> None:
        """The FS1 recheck, S-B: a verification that landed between the edit's check and its write
        is of content its verifier never saw. The item, or what rests on it, goes back to *Added*,
        said in its history; its verifier verifies it again."""
        if self.submissions is None:
            return
        for each in [item, *await self._resting_on(case_id, item)]:
            await self.submissions.sent_back(
                each.item_id,
                by=principal.id,
                words="Changed while it was being verified: verify it again.",
            )

    async def _raise_in_rows(self, case_id: str, item: BoardItem, handling: Handling) -> None:
        """Review3's M1 and its re-check: the store's query filters on what each row rests on, so
        an element's raised handling reaches its own row and each row resting on it, **by
        position** (`submission_handlings.rests_on`'s order: 0 the element itself, 1 its source
        end, 2 its target end), never by matching values, so a later raise of another entry is
        still found. Each row is written only while it holds what was read (`replace_handlings`);
        a row not known yet is left to the start-up sync."""
        assert self.submissions is not None
        rows = [(item, 0)] + [
            (other, 1 if other.source == item.element_id else 2)
            for other in await self._resting_on(case_id, item)
        ]
        for each, position in rows:
            held = await self.submissions.handlings_of(each.item_id)
            if held is None or position >= len(held):
                continue
            raised = [*held[:position], handling, *held[position + 1 :]]
            if raised != held:
                await self.submissions.replace_handlings(each.item_id, held, raised)

    async def pictures_of(self, case_id: str, node: str) -> list[BoardItem]:
        """The drawn node's live pictures, every one, read by no reader: for the checks below,
        which tell no reader of any (R127 Q4)."""
        return [
            i
            for i in await self.items.in_case(case_id)
            if i.kind == "picture" and i.target == node and i.withdrawn_at is None
        ]

    async def refuse_own_picture(self, case_id: str, node: BoardItem, by: str, act: str) -> None:
        """R127 Q4's review, M1 (a): a picture is verified and merged with its node, so whoever
        added any of the node's live pictures neither verifies nor merges the node (`own_item`). It
        tells them nothing: they added it. Through the routes a picture is its node's drawer's
        (`_picture_subject`), so this is the guard behind that one."""
        if any(p.author == by for p in await self.pictures_of(case_id, node.element_id)):
            raise SubmissionRefused(
                "own_item", f"You added a picture of this item, so another person must {act} it."
            )

    async def pictures_read(self, case_id: str, node: BoardItem, principal: Principal) -> list[str]:
        """The node's live pictures this reader may read, by item id: what their *Verify* folds in
        and records (R127 Q4's review, M1 (b))."""
        return [
            i.item_id
            for i, _ in (await self.readable_content(case_id, principal)).values()
            if i.kind == "picture" and i.target == node.element_id
        ]

    async def merge_pictures(self, case_id: str, node_item_id: str, *, by: str) -> list[BoardItem]:
        """The pictures that ride into the node's merge, for FC11's merge to call (R127 Q4's
        review, M1): refused to a merger who added one of them; then only those its verifier read
        at *Verify*. One the verifier could not read stays on the board, unmerged, and nothing
        about it reaches a reader below its marking."""
        node = next(
            (i for i in await self.items.in_case(case_id) if i.item_id == node_item_id), None
        )
        held = (
            await self.submissions.state_of(node_item_id) if self.submissions is not None else None
        )
        if node is None or held is None:
            return []
        await self.refuse_own_picture(case_id, node, by, "merge")
        read = set(held.verified_pictures)
        return [p for p in await self.pictures_of(case_id, node.element_id) if p.item_id in read]

    async def _not_while_verified(self, case_id: str, item: BoardItem) -> None:
        """R94 (the FS1 review, M1): what reaches the merger is what its verifier saw. An item
        *Verified* is not changed, nor is an item a *Verified* link, "same as" or picture rests on
        (an end of it), until it is sent back: a rejection returns it to *Added*, and its adder
        may change it again. Refused in words, nothing written."""
        if self.submissions is None:
            return
        # R127 Q4's review, M2: a picture is part of its node, so its node's *Verified* holds it.
        if item.kind == "picture" and item.target is not None:
            node = await self.items.by_element(case_id, item.target)
            held_node = await self.submissions.state_of(node.item_id) if node is not None else None
            if held_node is not None and held_node.state == "verified":
                raise DrawingRefused(
                    "sent_back_first",
                    "the node this picture shows has been verified: ask for it to be sent back "
                    "before changing its picture",
                )
        if (held := await self.submissions.state_of(item.item_id)) and held.state == "verified":
            raise DrawingRefused(
                "sent_back_first",
                "this item has been verified: ask for it to be sent back before changing it",
            )
        for other in await self._resting_on(case_id, item):
            held = await self.submissions.state_of(other.item_id)
            if held is not None and held.state == "verified":
                raise DrawingRefused(
                    "sent_back_first",
                    "a verified link or “same as” rests on this item: ask for it to be sent back "
                    "before changing this item",
                )

    async def edit(
        self, case_id: str, item_id: str, given: DrawnItemEdit, principal: Principal
    ) -> DrawnItemMade:
        """The author changes their own item, in place (same id; the revision rises and the audit
        holds the change). A marking is never lowered: the store would keep the higher one, so
        the request is refused rather than half done."""
        item, element = await self._own_item(case_id, item_id, principal)
        await self._not_while_verified(case_id, item)
        drawn = element.provenance.drawn
        assert drawn is not None
        marking = given.marking or element.handling.classification
        order = self.scheme.classification
        if marking not in order:
            raise DrawingRefused(
                "not_a_marking", f"{marking} is not a marking of this deployment", status=422
            )
        if not isinstance(element, Node) and marking != element.handling.classification:
            # A link's marking is part of who may see it (ADR-102): written again at another
            # marking it would be a second link, the first left live. Refused, not half done.
            raise DrawingRefused(
                "link_marking_kept",
                "a drawn link's marking is not changed: withdraw it and draw it again at the "
                "marking it needs",
            )
        if order.index(marking) < order.index(element.handling.classification):
            raise DrawingRefused(
                "marking_never_lowered",
                f"a drawn item's marking is never lowered, from {element.handling.classification}: "
                "withdraw it and draw it again",
            )
        self.check_marking(marking, await self.ceiling(case_id), principal)
        await self._source_document_check(given.source_document, principal)
        new_drawn = drawn.model_copy(
            update={
                k: v
                for k, v in {
                    "label": given.label,
                    "grading": given.grading,
                    "source_note": given.source_note,
                    "source_document": given.source_document,
                    "icon": given.icon,
                }.items()
                if v is not None
            }
        )
        # A source note is still given (Amendment 8 item 7), so an item drawn with a document and
        # no note gains its note at its next edit.
        if not (new_drawn.source_note and new_drawn.source_note.strip()):
            raise DrawingRefused(
                "no_source",
                "a drawn item needs a source note; a document of the case may be added to it",
                status=422,
            )
        DrawnAssertion.model_validate(new_drawn.model_dump())
        provenance = element.provenance.model_copy(update={"drawn": new_drawn})
        handling = element.handling.model_copy(update={"classification": marking})
        now = datetime.now(UTC)
        if isinstance(element, Node):
            properties = given.properties if given.properties is not None else element.properties
            entity = self.ontology.entity_type(element.type)
            assert entity is not None
            try:
                validate_properties(entity, properties)
            except Exception as invalid:
                raise DrawingRefused("not_a_property", str(invalid), status=422) from invalid
            await self._write(
                [NodeWrite(
                    id=element.id, type=element.type, properties=properties,
                    provenance=provenance, handling=handling, created_by=principal.id,
                    created_at=now, datasets=[item.dataset_id],
                )],
                [],
            )  # fmt: skip
            if handling != element.handling and self.analytics is not None:
                # ADR-010 Amendment 3 decision 7: raised in place, never lowered and with the same
                # units, so the store now holds exactly `handling`; its events take it in the
                # background (`end_handling`), read at the old marking until then.
                await request_after_write(self.analytics, [(element.id, handling)])
        else:
            # A link's second write of the same pair and audience merges into it (ADR-102), so
            # its body is the latest write's: the edit lands on the same link.
            await self._write(
                [],
                [EdgeWrite(
                    id=element.id, type=element.type, source=element.source,
                    target=element.target, properties=element.properties,
                    provenance=provenance, handling=handling, created_by=principal.id,
                    created_at=now, datasets=[item.dataset_id],
                )],
            )  # fmt: skip
        if self.submissions is not None and handling != element.handling:
            await self._raise_in_rows(case_id, item, handling)
        await self._sent_back_if_verified_meanwhile(case_id, item, principal)
        return DrawnItemMade(element_id=element.id, item_id=item.item_id)

    async def withdraw(
        self,
        case_id: str,
        item_id: str,
        principal: Principal,
        *,
        before_write: Callable[[list[str], list[str]], Awaitable[None]] | None = None,
    ) -> Withdrawn:
        """Decision 5: the author's own item taken out of every read, never deleted. A drawn link
        touching a withdrawn node goes with it, as does a picture of it; its watch ends.

        Rule 3: what the reader may not see goes too, but is told to them in nothing: not named,
        not counted among the links, the pictures or the watches ended. `before_write` is given
        every node and link withdrawn, seen or not, and is called after every refusal and before
        anything is written, so the audit names all of it (ADR-127 Amendment 23's order).

        R94 and R127 Q4's review, M2: a withdrawal changes what a verifier saw, so it is refused as
        an edit is (`_not_while_verified`): a *Verified* item, one a *Verified* link or "same as"
        rests on, and a *Verified* node's picture, until it is sent back."""
        item, element = await self._own_item(case_id, item_id, principal)
        await self._not_while_verified(case_id, item)
        case_items = [i for i in await self.items.in_case(case_id) if i.withdrawn_at is None]
        nodes: list[str] = []
        links: list[str] = []
        withdrawn_items = [item.item_id]
        if item.kind == "node":
            nodes.append(item.element_id)
            for other in case_items:
                if other.kind in ("link", "picture", "match") and item.element_id in (
                    other.source,
                    other.target,
                ):
                    links.append(other.element_id)
                    withdrawn_items.append(other.item_id)
        else:
            links.append(item.element_id)
        # Rule 3 over rule 2: a link the reader may not see is withdrawn with its node, but is not
        # named to them. Read before the withdrawal, which takes every one out of every read.
        seen_links = await self.graph.get_edges(links, principal) if links else []
        seen = {e.id for e in seen_links}
        # A promoted link the withdrawer may not see stays where it is, and nothing here tells
        # them of it: the registry, never the element, says it was promoted (the orchestrator's
        # ruling (a)). One they may see refuses the withdrawal, below.
        kept = {
            i.element_id for i in case_items
            if i.promoted_at is not None and i.element_id in links and i.element_id not in seen
        }  # fmt: skip
        links = [link for link in links if link not in kept]
        withdrawn_items = [
            i for i in withdrawn_items
            if i == item.item_id or next(
                (o.element_id for o in case_items if o.item_id == i), None
            ) not in kept
        ]  # fmt: skip
        pictures = {i.element_id for i in case_items if i.kind == "picture"}
        # Each link going with the node is wholly drawn data still: one promoted into a dataset
        # (L3.4) is changed only by reverting its promotion, so the withdrawal is refused.
        held_in = {i.element_id: i.dataset_id for i in case_items}
        promoted = {i.element_id for i in case_items if i.promoted_at is not None}
        if any(
            e.id in promoted or set(e.datasets) != {held_in.get(e.id, item.dataset_id)}
            for e in seen_links
        ):
            raise DrawingRefused(
                "promoted",
                "a link drawn to this item has been promoted into a dataset: revert that "
                "promotion before withdrawing the item",
            )
        told = {item.item_id} | {
            i.item_id for i in case_items if i.element_id in seen and i.item_id in withdrawn_items
        }
        watched = {w.item_id for w in await self.items.active_watches(case_id) if w.item_id in told}
        if before_write is not None:
            await before_write(nodes, links)
        # Through the graph's own path for a drawn element (`withdraw_drawn`, on the dataset
        # stamping graph every route's service holds): it refuses in a case not yet converted, and
        # clears what was kept from reads after it, as every write does. No other path is taken.
        tx = await self.graph.begin_transaction()
        try:
            await self.graph.withdraw_drawn(  # type: ignore[attr-defined]
                nodes, links, f"{WITHDRAWAL_PREFIX}{item.item_id}", tx, by=principal.id
            )
        except Exception:
            await self.graph.rollback_transaction(tx)
            raise
        await self.graph.commit_transaction(tx)
        await self.items.withdraw(case_id, withdrawn_items, principal.id, datetime.now(UTC))
        named = [link for link in links if link == item.element_id or link in seen]
        return Withdrawn(
            nodes=nodes,
            links=[link for link in named if link not in pictures],
            pictures=[link for link in named if link in pictures],
            watches_ended=len(watched),
        )

    # --- matching -------------------------------------------------------------------------

    async def suggestions(self, board: StoredCaseView, principal: Principal) -> MatchSuggestions:
        """*Looks like a loaded item* (decision 6): for each drawn node on the board, loaded nodes
        of its type the reader may see, by an identifier equal or a name alike. `inferred`."""
        live = [
            i for i in await self.items.on_board(board.case_id, board.id)
            if i.kind == "node" and i.withdrawn_at is None
        ]  # fmt: skip
        drawn_nodes = await self.graph.get_nodes([i.element_id for i in live], principal)
        return await self.alike(drawn_nodes, principal, principal)

    async def alike(
        self, drawn_nodes: Sequence[Node], reading: Principal, decided: Principal
    ) -> MatchSuggestions:
        """The matching itself: loaded nodes read through `reading` alone (the adapter filters
        each by marking and dataset, so one the reader may not see is never a candidate, never
        counted, never ordered: rule 7), less a pair already decided, read through `decided`. A
        merge of a drawn dataset passes the merger scoped to the target alone (L3.9)."""
        principal = reading
        found: list[MatchSuggestion] = []
        more = False
        for drawn in drawn_nodes:
            assert drawn.provenance.drawn is not None
            candidates: dict[str, tuple[Node, float, str]] = {}
            entity = self.ontology.entity_type(drawn.type)
            for key in entity.identifiers if entity is not None else []:
                value = drawn.properties.get(key)
                if isinstance(value, str) and value.strip():
                    hits_by_key = await self.graph.search_nodes(value, principal, limit=MATCH_LIMIT)
                    more = more or len(hits_by_key) >= MATCH_LIMIT
                    for hit in hits_by_key:
                        # Search also matches other indexed properties: the same key, or no hit.
                        if hit.type == drawn.type and hit.properties.get(key) == value:
                            candidates[hit.id] = (hit, 1.0, f"the same {key}")
            label = drawn.provenance.drawn.label
            word = _longest_word(label)
            if word is not None:
                # `word` is never empty, the one thing `suggest_nodes` refuses: nothing is caught.
                hits = await self.graph.suggest_nodes(
                    word, principal, limit=MATCH_LIMIT,
                    options=SuggestOptions(mode="contains", ignore_case=True,
                                           types=(drawn.type,)),
                )  # fmt: skip
                more = more or hits.more
                for hit in hits.nodes:
                    score = _alike(label, display_name(hit))
                    if score >= MATCH_AT and hit.id not in candidates:
                        candidates[hit.id] = (hit, round(score, 2), "a name alike")
            loaded = [
                c for c in candidates.values()
                if c[0].provenance.drawn is None and c[0].id != drawn.id
            ]  # fmt: skip
            if not loaded:
                continue
            settled_links = await self.graph.edges_among(
                [drawn.id, *[c[0].id for c in loaded]], decided, edge_types=[SAME_AS, NOT_SAME_AS]
            )
            settled = {
                e.target if e.source == drawn.id else e.source
                for e in settled_links
                if drawn.id in (e.source, e.target)
            }
            for node, score, why in sorted(loaded, key=lambda c: (-c[1], c[0].id)):
                if node.id in settled:
                    continue
                found.append(MatchSuggestion(drawn=drawn.id, loaded=node, score=score, why=why))
        if len(found) > MATCH_LIMIT:
            found, more = found[:MATCH_LIMIT], True
        return MatchSuggestions(suggestions=found, more=more)

    async def decide(
        self, board: StoredCaseView, given: MatchDecision, principal: Principal
    ) -> str:
        """*Same* or *Not the same*: one link into the layer, neither node changed (rule 6)."""
        item = await self.items.by_element(board.case_id, given.drawn)
        # A drawn item of this board only: another member's private board is not reached from here.
        if (
            item is None
            or item.withdrawn_at is not None
            or item.kind != "node"
            or item.board_id != board.id
        ):
            raise ItemNotFound(given.drawn)
        found = {
            n.id: n for n in await self.graph.get_nodes([given.drawn, given.loaded], principal)
        }
        drawn, loaded = found.get(given.drawn), found.get(given.loaded)
        if drawn is None or loaded is None or loaded.provenance.drawn is not None:
            raise ItemNotFound(given.loaded)
        # Marked as both ends together (`merge_handling`: the higher marking, the stricter code),
        # and within the case's ceiling, like any drawing (Amendment 2 decision 3).
        stricter = merge_handling(drawn.handling, loaded.handling, self.scheme)
        self.check_marking(stricter.classification, await self.ceiling(board.case_id), principal)
        into = await self.into(board.case_id)
        nodes, edges = match_writes(
            drawn, loaded, same=given.same, into=into.dataset_id, principal=principal,
            stricter=stricter,
        )  # fmt: skip
        _, ids = await self._write(nodes, edges)
        # Registered as the board's own, so withdrawing the drawn node takes the decision with it,
        # as it takes a drawn link (the orchestrator's review of L3.3, finding 3).
        await self._register(
            new_item(
                board_id=board.id, case_id=board.case_id, kind="match", element_id=ids[0],
                author=principal.id, dataset_id=into.dataset_id, source=drawn.id,
                target=loaded.id,
            ),
            None,
            edges[0].handling,
            principal,
        )  # fmt: skip
        return ids[0]

    async def ends_on_board(
        self, board: StoredCaseView, node_ids: Sequence[NodeId], principal: Principal
    ) -> list[Node]:
        """The items `node_ids` names, each on this board (drawn on it and live, or placed on it)
        and read as the principal, in order; one that is not is a missing one (rule 3)."""
        for node_id in node_ids:
            item = await self.items.by_element(board.case_id, node_id)
            drawn_here = (
                item is not None
                and item.withdrawn_at is None
                and item.kind == "node"
                and item.board_id == board.id
            )
            if not drawn_here and node_id not in (board.node_ids or []):
                raise ItemNotFound(node_id)
        found = {n.id: n for n in await self.graph.get_nodes(list(node_ids), principal)}
        missing = [i for i in node_ids if i not in found]
        if missing:
            raise ItemNotFound(missing[0])
        return [found[i] for i in node_ids]

    async def place(
        self, board: StoredCaseView, given: BoardReference, principal: Principal
    ) -> list[NodeId]:
        """*Add to the board* (FC9; R94 (2)): an item, or a link's two ends, placed on this board
        as references, each read as the principal first (rule 3: a link or an item not seen, or a
        link with an end not seen, is a missing one, and nothing is placed). What is already on
        the board, placed or drawn on it, is not placed again. The data is untouched (rule 6)."""
        if given.edge_id is not None:
            edges = await self.graph.get_edges([given.edge_id], principal)
            if not edges:
                raise ItemNotFound(given.edge_id)
            wanted = list(dict.fromkeys([edges[0].source, edges[0].target]))
            missing_as = given.edge_id
        else:
            assert given.node_id is not None
            wanted = [given.node_id]
            missing_as = given.node_id
        seen = {n.id for n in await self.graph.get_nodes(wanted, principal)}
        if any(node_id not in seen for node_id in wanted):
            raise ItemNotFound(missing_as)
        held = set(board.node_ids or []) | {
            i.element_id
            for i in await self.items.on_board(board.case_id, board.id)
            if i.kind == "node" and i.withdrawn_at is None
        }
        added = [node_id for node_id in wanted if node_id not in held]
        if added:
            await self.views.update_board(board.case_id, board.id, principal.id, add_node_ids=added)
        return added

    async def attach_evidence(
        self,
        board: StoredCaseView,
        node_id: str,
        principal: Principal,
        *,
        name: str,
        data: bytes,
        marking: str,
        shows: str,
        grading: Grading,
        before_write: Callable[[], Awaitable[None]] | None = None,
    ) -> EvidenceAttached:
        """*Attach evidence* (FC9; R94 (2); C-0525 as revised): an existing item, read as the
        principal (rule 3: one not seen is a missing one), gains a file as evidence. The file is
        drawn into the case's layer as a Document at the drawer's marking, checked against the
        ceiling as any drawn item is, and the item is linked to it by `MENTIONED_IN` (no ontology
        change for 0.7.5). Both are board items, so both are submitted data; the item is placed on
        the board as a reference and is itself untouched (rule 6). Every refusal comes before the
        file is kept or the audit written."""
        shows = shows.strip()
        if not shows:
            raise DrawingRefused("no_shows", "say what the file shows", status=422)
        if self.media is None:
            raise DrawingRefused("no_media_store", "files cannot be stored here", status=503)
        extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        kind = UPLOAD_TYPES.get(extension)
        if kind is None:
            raise DrawingRefused(
                "not_evidence", f"{name!r} is not a file a case takes as evidence", status=415
            )
        media_kind, content_type = kind
        if not await self.graph.get_nodes([node_id], principal):
            raise ItemNotFound(node_id)
        self.check_marking(marking, await self.ceiling(board.case_id), principal)
        into = await self.into(board.case_id)
        ref = reference_for(data, content_type)
        # The layer's own id, as a picture's: never the same element as the same file elsewhere.
        document_id = "content:" + sha256(f"{into.dataset_id}:{ref}".encode()).hexdigest()[:32]
        document_item, link_item = new_id(), new_id()
        now = datetime.now(UTC)
        handling = self._handling(marking, principal)
        about = SimpleNamespace(
            label=name[:200], grading=grading, source_note=shows, source_document=None
        )
        cited = SimpleNamespace(
            label=f"Evidence: {name}"[:200], grading=grading, source_note=shows,
            source_document=document_id,
        )  # fmt: skip
        document = NodeWrite(
            id=document_id,
            type=DOCUMENT_TYPE,
            properties={
                "title": name,
                "media_kind": media_kind,
                "object_ref": ref,
                "size_bytes": len(data),
            },  # fmt: skip
            provenance=self._provenance(document_item, board, principal, about),
            handling=handling,
            created_by=principal.id,
            created_at=now,
            datasets=[into.dataset_id],
        )
        link = EdgeWrite(
            id=new_edge_id(),
            type="MENTIONED_IN",
            source=node_id,
            target=document_id,
            provenance=self._provenance(link_item, board, principal, cited),
            handling=handling,
            created_by=principal.id,
            created_at=now,
            datasets=[into.dataset_id],
        )
        # The audit entry after every refusal and before anything is kept (ADR-127 Amendment 23).
        if before_write is not None:
            await before_write()
        await self.media.put(data, content_type)
        (written,), (edge_id,) = await self._write([document], [link])
        held = new_item(
            board_id=board.id, case_id=board.case_id, kind="node", element_id=written,
            author=principal.id, dataset_id=into.dataset_id, item_id=document_item,
        )  # fmt: skip
        await self._register(held, None, handling, principal)
        mentioned = new_item(
            board_id=board.id, case_id=board.case_id, kind="link", element_id=edge_id,
            author=principal.id, dataset_id=into.dataset_id, item_id=link_item,
            source=node_id, target=written,
        )  # fmt: skip
        await self._register(mentioned, None, handling, principal)
        await self.place(board, BoardReference(node_id=node_id), principal)
        return EvidenceAttached(
            document_id=written, edge_id=edge_id, document_item_id=document_item,
            link_item_id=link_item,
        )  # fmt: skip

    async def analysis_link(
        self, board: StoredCaseView, given: AnalysisLinkInput, principal: Principal
    ) -> DrawnItemMade:
        """*Submit a direct link* from an analysis (FC5; R96; C-0853): a link the person believes
        between a path's two ends, drawn on their own board with the analysis as its source.  Rule 3
        first: every item and every link of the path is read again as the submitter, and one not
        seen is a missing one (the board's one 404); each link must join its two steps, in order.
        The link's handling is the strictest of the path's every element, a floor the analyst may
        raise, never lower. Its source is said in words in its drawn note; the path's ids are the
        audit's alone (the route's). The ends are placed on the board once the link is written
        (review3 S3), and the link is submitted data as any drawn link is; *Same as* is written as
        the board's *Same as…* (rule 6)."""
        path = given.path
        nodes = {
            n.id: n for n in await self.graph.get_nodes(list(dict.fromkeys(path.nodes)), principal)
        }
        missing = next((n for n in path.nodes if n not in nodes), None)
        if missing is not None:
            raise ItemNotFound(missing)
        edges = {
            e.id: e for e in await self.graph.get_edges(list(dict.fromkeys(path.edges)), principal)
        }
        unseen = next((e for e in path.edges if e not in edges), None)
        if unseen is not None:
            raise ItemNotFound(unseen)
        for at, edge_id in enumerate(path.edges):
            joined = {edges[edge_id].source, edges[edge_id].target}
            if joined != {path.nodes[at], path.nodes[at + 1]}:
                raise DrawingRefused(
                    "not_a_path", "the path's links do not join its items in order", status=422
                )
        first, second = nodes[given.source], nodes[given.target]
        same = given.type == SAME_AS
        if not same:
            offered = await self.case_link_types(board.case_id, principal)
            if given.type not in offered:
                raise DrawingRefused(
                    "not_in_the_model", f"{given.type} is not a link type of this case's model",
                    status=422,
                )  # fmt: skip
            edge_type, stored_as = offered[given.type]
            if not _accepts(edge_type.from_types, first.type) or not _accepts(
                edge_type.to_types, second.type
            ):
                raise DrawingRefused(
                    "wrong_ends",
                    f"a {given.type} link runs from {', '.join(edge_type.from_types)} to "
                    f"{', '.join(edge_type.to_types)}, not from {first.type} to {second.type}",
                    status=422,
                )
        # The path's strictest element: the floor of the link's marking (C-0853 Q3).
        floor = first.handling
        held = [*(n.handling for n in nodes.values()), *(e.handling for e in edges.values())]
        for handled in held:
            floor = merge_handling(floor, handled, self.scheme)
        order = list(self.scheme.classification)
        if given.marking in order and order.index(given.marking) < order.index(
            floor.classification
        ):
            raise DrawingRefused(
                "below_the_path",
                f"a link from this path is marked {floor.classification} or higher, as its path is",
                status=422,
            )
        self.check_marking(given.marking, await self.ceiling(board.case_id), principal)
        handling = without_legal_basis(
            merge_handling(floor, self._handling(given.marking, principal), self.scheme)
        )
        self.check_marking(handling.classification, await self.ceiling(board.case_id), principal)
        names = " → ".join(display_name(nodes[n]) for n in path.nodes)
        now = datetime.now(UTC)
        said = (
            'From the analysis "How are these two connected?", '
            f"run on {now.day} {now:%B %Y}: {names}"
        )
        into = await self.into(board.case_id)
        item_id = new_id()
        if same:
            _, matched = match_writes(
                first, second, same=True, into=into.dataset_id, principal=principal,
                stricter=handling,
            )  # fmt: skip
            write = matched[0].model_copy(
                update={
                    "provenance": matched[0].provenance.model_copy(
                        update={"sources": [SourceRef(
                            document_id=f"analysis:{given.source}:{given.target}", locator=said,
                            excerpt_hash="",
                        )]}
                    )
                }
            )  # fmt: skip
            _, (edge_id,) = await self._write([], [write])
            item = new_item(
                board_id=board.id, case_id=board.case_id, kind="match", element_id=edge_id,
                author=principal.id, dataset_id=into.dataset_id, item_id=item_id,
                source=first.id, target=second.id,
            )  # fmt: skip
            await self._register(item, None, write.handling, principal)
            await self._place_ends(board, given, principal)
            return DrawnItemMade(element_id=edge_id, item_id=item_id)
        asserted = SimpleNamespace(
            label="From an analysis", grading=given.grading, source_note=said, source_document=None
        )
        link = EdgeWrite(
            id=new_edge_id(),
            type=stored_as,
            source=given.source,
            target=given.target,
            provenance=self._provenance(item_id, board, principal, asserted),
            handling=handling,
            created_by=principal.id,
            created_at=now,
            datasets=[into.dataset_id],
        )
        _, (edge_id,) = await self._write([], [link])
        item = new_item(
            board_id=board.id, case_id=board.case_id, kind="link", element_id=edge_id,
            author=principal.id, dataset_id=into.dataset_id, item_id=item_id,
            source=given.source, target=given.target,
        )  # fmt: skip
        watch = new_watch(item, dataset_id=into.watched)
        await self._register(item, watch, handling, principal)
        await self._place_ends(board, given, principal)
        return DrawnItemMade(element_id=edge_id, item_id=item_id, watch_id=watch.id)

    async def _place_ends(
        self, board: StoredCaseView, given: AnalysisLinkInput, principal: Principal
    ) -> None:
        """The analysis link's two ends placed on the board, once the link is written (review3's
        S3): a write that fails leaves no reference the person did not ask for."""
        await self.place(board, BoardReference(node_id=given.source), principal)
        await self.place(board, BoardReference(node_id=given.target), principal)

    async def same_as(self, board: StoredCaseView, given: SameAsInput, principal: Principal) -> str:
        """*Same as…* (FC8 part 2; R94, the graph's manual link moved here): any two items on this
        board, each drawn on it and live or placed on it as a reference, read as the principal (rule
        3: one not on the board, or not seen, is a missing one). One confirmed `SAME_AS` into the
        layer, marked as the stricter end, registered as the board's own and so submitted data;
        neither item changes (rule 6)."""
        for node_id in (given.a, given.b):
            item = await self.items.by_element(board.case_id, node_id)
            drawn_here = (
                item is not None
                and item.withdrawn_at is None
                and item.kind == "node"
                and item.board_id == board.id
            )
            if not drawn_here and node_id not in (board.node_ids or []):
                raise ItemNotFound(node_id)
        found = {n.id: n for n in await self.graph.get_nodes([given.a, given.b], principal)}
        first, second = found.get(given.a), found.get(given.b)
        if first is None or second is None:
            raise ItemNotFound(given.b if first is not None else given.a)
        stricter = merge_handling(first.handling, second.handling, self.scheme)
        self.check_marking(stricter.classification, await self.ceiling(board.case_id), principal)
        into = await self.into(board.case_id)
        nodes, edges = match_writes(
            first, second, same=True, into=into.dataset_id, principal=principal, stricter=stricter
        )
        _, ids = await self._write(nodes, edges)
        await self._register(
            new_item(
                board_id=board.id, case_id=board.case_id, kind="match", element_id=ids[0],
                author=principal.id, dataset_id=into.dataset_id, source=first.id, target=second.id,
            ),
            None,
            edges[0].handling,
            principal,
        )  # fmt: skip
        return ids[0]

    # --- pictures (C17; ADR-105 Amendment 3) ----------------------------------------------

    async def _picture_subject(
        self, board: StoredCaseView, node_id: str, principal: Principal
    ) -> BoardItem:
        item = await self.items.by_element(board.case_id, node_id)
        if item is None or item.withdrawn_at is not None or item.kind != "node":
            raise ItemNotFound(node_id)
        # A node on this board only, drawn here or placed here as a reference, as `decide` asks.
        if item.board_id != board.id and node_id not in (board.node_ids or []):
            raise ItemNotFound(node_id)
        if not await self.graph.get_nodes([node_id], principal):
            raise ItemNotFound(node_id)
        if item.author != principal.id:
            raise DrawingRefused(
                "not_your_item", "only the person who drew an item gives it a picture",
                status=403,
            )  # fmt: skip
        # As ADR-105 refuses it, and as the store would after the file was kept: a picture only of
        # a type that may have one.
        (node,) = await self.graph.get_nodes([node_id], principal)
        depicts = self.ontology.edge_type(DEPICTS)
        if depicts is None or node.type not in depicts.to_types:
            raise DrawingRefused(
                "no_picture_for_this_type", f"a {node.type} cannot have a picture of its own",
                status=422,
            )  # fmt: skip
        return item

    async def _depict(
        self,
        board: StoredCaseView,
        subject: BoardItem,
        document_id: str,
        marking: str,
        principal: Principal,
        into: Into,
        document: NodeWrite | None = None,
    ) -> DrawnItemMade:
        now = datetime.now(UTC)
        provenance = Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[SourceRef(document_id=document_id, locator="whole file", excerpt_hash="")],
            first_seen=now,
        )
        link = EdgeWrite(
            id=new_edge_id(),
            type=DEPICTS,
            source=document_id,
            target=subject.element_id,
            properties={"shown": True},
            provenance=provenance,
            handling=self._handling(marking, principal),
            created_by=principal.id,
            created_at=now,
            datasets=[into.dataset_id],
        )
        current = await self._current_picture(board.case_id, subject.element_id, principal)
        if current is None:
            _, (edge_id,) = await self._write([document] if document is not None else [], [link])
        else:
            # ADR-105: a new picture supersedes the one before, which is kept, no longer shown.
            tx = await self.graph.begin_transaction()
            try:
                if document is not None:
                    await self.graph.upsert_nodes([document], tx)
                edge_id = await self.graph.supersede_edge(current, link, tx, old_type=DEPICTS)
            except Exception:
                await self.graph.rollback_transaction(tx)
                raise
            await self.graph.commit_transaction(tx)
        item = new_item(
            board_id=board.id, case_id=board.case_id, kind="picture", element_id=edge_id,
            author=principal.id, dataset_id=into.dataset_id, source=document_id,
            target=subject.element_id,
        )  # fmt: skip
        await self._register(item, None, link.handling, principal)
        return DrawnItemMade(element_id=edge_id, item_id=item.item_id)

    async def _no_verified_picture(
        self, case_id: str, subject: BoardItem, principal: Principal
    ) -> None:
        """R94 (the FS1 recheck, S-A) and R127 Q4: a picture is part of its node, verified with it,
        so a *Verified* node takes no picture, new or replacing one, until it is sent back, as an
        edit of it is refused (`_not_while_verified`). Asked before the file is kept."""
        if self.submissions is None:
            return
        if (held := await self.submissions.state_of(subject.item_id)) and held.state == "verified":
            raise DrawingRefused(
                "sent_back_first",
                "this node has been verified, with its picture: ask for it to be sent back before "
                "changing its picture",
            )

    async def _current_picture(
        self, case_id: str, subject: str, principal: Principal
    ) -> str | None:
        """The drawn node's picture link as `principal` may see it, the newest; `None` for none."""
        held = [
            i.element_id
            for i in await self.items.in_case(case_id)
            if i.kind == "picture" and i.target == subject and i.withdrawn_at is None
        ]
        links = await self.graph.get_edges(held, principal) if held else []
        if not links:
            return None
        return max(links, key=lambda e: e.audit.created_at).id

    async def upload_picture(
        self,
        board: StoredCaseView,
        node_id: str,
        principal: Principal,
        *,
        name: str,
        data: bytes,
        marking: str,
        source_note: str,
        before_write: Callable[[], Awaitable[None]] | None = None,
    ) -> DrawnItemMade:
        """C17 (a): an uploaded image becomes an image `Document` in the layer, with a `DEPICTS`
        link to the drawn node, both carrying the picture's own marking: a reader not cleared for
        the picture sees no picture. Its source note is the Document's own source (decision 7).
        Every refusal comes before the file is kept."""
        if not source_note.strip():
            raise DrawingRefused(
                "no_source", "say where the picture comes from: a source note", status=422
            )
        if self.media is None:
            raise DrawingRefused("no_media_store", "pictures cannot be stored here", status=503)
        extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        content_type = PICTURE_TYPES.get(extension)
        if content_type is None:
            raise DrawingRefused(
                "not_a_picture", f"{name!r} is not a picture (a png, jpeg, webp or gif)",
                status=422,
            )  # fmt: skip
        subject = await self._picture_subject(board, node_id, principal)
        await self._no_verified_picture(board.case_id, subject, principal)
        self.check_marking(marking, await self.ceiling(board.case_id), principal)
        into = await self.into(board.case_id)
        ref = reference_for(data, content_type)
        # The Document's id is the layer's own, so it is never the same element as a copy of
        # the same file uploaded into a source or another case's layer (rule 3).
        document_id = "content:" + sha256(f"{into.dataset_id}:{ref}".encode()).hexdigest()[:32]
        # The audit entry is written after every refusal and before anything is kept (ADR-127
        # Amendment 23): a row without a picture records an attempt; never the reverse.
        if before_write is not None:
            await before_write()
        await self.media.put(data, content_type)
        now = datetime.now(UTC)
        document = NodeWrite(
            id=document_id,
            type=DOCUMENT_TYPE,
            properties={
                "title": name,
                "media_kind": "image",
                "object_ref": ref,
                "size_bytes": len(data),
            },  # fmt: skip
            provenance=Provenance(
                state=ProvenanceState.ASSERTED,
                sources=[
                    SourceRef(
                        document_id=f"upload:{name}", locator=source_note.strip(), excerpt_hash=""
                    )
                ],
                first_seen=now,
            ),  # fmt: skip
            handling=self._handling(marking, principal),
            created_by=principal.id,
            created_at=now,
            datasets=[into.dataset_id],
        )
        return await self._depict(
            board, subject, document_id, marking, principal, into, document=document
        )

    async def choose_picture(
        self,
        board: StoredCaseView,
        node_id: str,
        given: PictureChoice,
        principal: Principal,
        *,
        before_write: Callable[[str], Awaitable[None]] | None = None,
    ) -> DrawnItemMade:
        """C17 (b): an image the case already holds, linked by a `DEPICTS` written into the layer;
        the image stays in its dataset. The link is marked at least as the image is.
        `before_write` is given that marking, after every refusal and before the link is written
        (ADR-127 Amendment 27: a picture is never left unaudited). A Document whose stored file
        is not of a picture type is refused, whatever its `media_kind` says (SE9g)."""
        subject = await self._picture_subject(board, node_id, principal)
        await self._no_verified_picture(board.case_id, subject, principal)
        found = await self.graph.get_nodes([given.document_id], principal)
        if (
            not found
            or found[0].type != DOCUMENT_TYPE
            or found[0].properties.get("media_kind") != "image"
            or not _stored_as_picture(found[0])
        ):
            raise DrawingRefused(
                "not_a_picture", "that is not a picture this case holds", status=422
            )
        if given.marking not in self.scheme.classification:
            raise DrawingRefused(
                "not_a_marking", f"{given.marking} is not a marking of this deployment", status=422
            )
        marking = merge_handling(
            self._handling(given.marking, principal), found[0].handling, self.scheme
        ).classification
        self.check_marking(marking, await self.ceiling(board.case_id), principal)
        into = await self.into(board.case_id)
        if before_write is not None:
            await before_write(marking)
        return await self._depict(board, subject, given.document_id, marking, principal, into)

    async def pictures(self, board: StoredCaseView, principal: Principal) -> dict[str, str]:
        """Each drawn node's picture on the board the reader may see: the newest shown `DEPICTS`
        from an image Document, read through the reader's principal."""
        live = [
            i for i in await self.items.on_board(board.case_id, board.id)
            if i.kind == "picture" and i.withdrawn_at is None
        ]  # fmt: skip
        if not live:
            return {}
        links = await self.graph.get_edges([i.element_id for i in live], principal)
        documents = {
            n.id: n
            for n in await self.graph.get_nodes(list({e.source for e in links}), principal)
            if n.type == DOCUMENT_TYPE and n.properties.get("media_kind") == "image"
        }
        newest: dict[str, Edge] = {}
        for edge in links:
            if edge.source not in documents or edge.properties.get("shown") is False:
                continue
            held = newest.get(edge.target)
            if held is None or edge.audit.created_at > held.audit.created_at:
                newest[edge.target] = edge
        return {target: edge.source for target, edge in newest.items()}

    async def picture_file(
        self, board: StoredCaseView, node_id: str, principal: Principal
    ) -> tuple[bytes, str]:
        if self.media is None:
            raise ItemNotFound(node_id)
        document_id = (await self.pictures(board, principal)).get(node_id)
        if document_id is None:
            raise ItemNotFound(node_id)
        (document,) = await self.graph.get_nodes([document_id], principal)
        # SE9g: a Document chosen before `choose_picture` checked its file answers as none.
        if not _stored_as_picture(document):
            raise ItemNotFound(node_id)
        ref = str(document.properties["object_ref"])
        return await self.media.get(ref), content_type_of(ref)

    # --- watches --------------------------------------------------------------------------

    async def watches(self, case_id: str, principal: Principal) -> list[Any]:
        """The case's drawn-item watches the reader may see: a watch on an item they may not see
        is withheld whole (Amendment 2 decision 8; rule 3)."""
        held = await self.items.active_watches(case_id)
        if not held:
            return []
        nodes = {i.element_id for i in await self.items.in_case(case_id) if i.kind == "node"}
        node_ids = [w.element_id for w in held if w.element_id in nodes]
        edge_ids = [w.element_id for w in held if w.element_id not in nodes]
        seen = (
            {n.id for n in await self.graph.get_nodes(node_ids, principal)} if node_ids else set()
        )
        if edge_ids:
            seen |= {e.id for e in await self.graph.get_edges(edge_ids, principal)}
        return [w for w in held if w.element_id in seen]


def match_writes(
    drawn: Node,
    loaded: Node,
    *,
    same: bool,
    into: str,
    principal: Principal,
    stricter: Handling,
) -> tuple[list[NodeWrite], list[EdgeWrite]]:
    """What a match decision writes: one link, `SAME_AS` (score 1.0, asserted: a manual link,
    `01_DOMAIN_MODEL.md` §4) or `NOT_SAME_AS`, into the layer, marked as the stricter of the two
    ends. No node is written: the two stay two (rule 6)."""
    now = datetime.now(UTC)
    edge_type = SAME_AS if same else NOT_SAME_AS
    return [], [
        EdgeWrite(
            id=new_edge_id(),
            type=edge_type,
            source=drawn.id,
            target=loaded.id,
            properties={"score": 1.0} if same else {},
            provenance=Provenance(
                state=ProvenanceState.ASSERTED,
                sources=[
                    SourceRef(
                        document_id=f"manual:{drawn.id}:{loaded.id}",
                        locator=principal.id,
                        excerpt_hash="",
                    )
                ],
                first_seen=now,
            ),  # fmt: skip
            # Combined from the two ends, so neither's legal basis (ADR-094 Amendment 2).
            handling=without_legal_basis(stricter),
            created_by=principal.id,
            created_at=now,
            datasets=[into],
        )
    ]


def _stored_as_picture(document: Node) -> bool:
    """Whether the Document's stored reference is of a picture type (`PICTURE_TYPES`), by the
    content type its file would be served as. Never by a file's name, and not by `media_kind`,
    which does not say what the file is (SE9g)."""
    ref = document.properties.get("object_ref")
    return isinstance(ref, str) and content_type_of(ref) in PICTURE_TYPES.values()


def _accepts(types: Sequence[str], node_type: str) -> bool:
    return "*" in types or node_type in types


def _normal(text: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", " ", text.casefold()).split())


def resembles(drawn: Node, loaded: Node, ontology: Any) -> tuple[float, str] | None:
    """*Looks like a loaded item*, for one pair, as `Boards.alike` scores what it finds: of the same
    type, the same value of one of its identifiers (1.0), else a name alike (at least `MATCH_AT`);
    `None` otherwise. A drawn watch's run asks it of each node a load wrote (L3.6)."""
    if loaded.type != drawn.type or drawn.provenance.drawn is None:
        return None
    entity = ontology.entity_type(drawn.type)
    for key in entity.identifiers if entity is not None else []:
        value = drawn.properties.get(key)
        if isinstance(value, str) and value.strip() and loaded.properties.get(key) == value:
            return 1.0, f"the same {key}"
    score = _alike(drawn.provenance.drawn.label, display_name(loaded))
    return (round(score, 2), "a name alike") if score >= MATCH_AT else None


def _alike(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, _normal(a), _normal(b)).ratio()


def _longest_word(label: str) -> str | None:
    words = sorted((w for w in _normal(label).split() if len(w) >= 3), key=len, reverse=True)
    return words[0] if words else None


__all__: Sequence[str] = (
    "Boards",
    "BoardNotFound",
    "DrawingRefused",
    "ItemNotFound",
    "Grading",
    "match_writes",
)
