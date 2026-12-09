"""Dossier document assembly — `spec/08_ACCEPTANCE_SCENARIOS.md` B6: "Message content renders
with the entity spans highlighted in place."

**Accepted candidates only, deliberately.** `09_INGEST_STUDIO.md` §7's own review queue (pending
candidates awaiting accept/reject) is a different, still-unbuilt screen — B6 is post-hoc
inspection of an already-resolved message, not candidate triage, so a `pending` or `rejected`
candidate's span never appears here. A pending candidate has no graph node at all
(`services/api/review.py`'s own accept-time node-minting) and therefore no `Handling` to check
visibility against — it is not merely out of scope, it is not a coherent case.

**The same existence-leak question Stage 3 answered for `explain` rows, one surface over.** A
span whose resolved node fails `narrow_to_visible` is dropped from the response entirely, never
returned in a redacted form — a redacted span still asserts "something was extracted here," the
exact signal `visiblePairs` (Stage 3, the Glass side) already exists to avoid. `narrow_to_visible`
(`services/api/access.py`) is the same function `set_resolution_threshold`/`explain_cluster`
already use — this module is disclosed as its third caller, not a fourth independent copy of the
pattern.
"""

from __future__ import annotations

import re
from collections.abc import Awaitable, Callable

from pydantic import BaseModel
from services.api.access import narrow_to_visible
from services.api.evidence_brief import display_name
from services.api.review import (
    CandidateStatus,
    DocumentNotFoundError,
    ExtractionCandidateRecord,
    ExtractionCandidateStore,
)

from ontology.handling import sources_within_case
from ports.graph import GraphPort
from schemas.domain import Node, NodeId, Principal, ProvenanceState

#: The most documents one answer of `item_documents` carries; `more` counts the rest.
ITEM_DOCUMENTS_CAP = 20
DOCUMENT_TYPE = "Document"

#: `services/extract/candidates.py`'s own `_locate` produces exactly this shape. Anything else —
#: an audio timestamp, a row index — has no in-place text position to highlight; a locator this
#: doesn't match is a fact about the source type, not a defect, and the span is silently dropped.
_CHAR_SPAN = re.compile(r"^char span (\d+)-(\d+)$")


class MessageSpan(BaseModel):
    start: int
    end: int
    node_id: NodeId
    entity_type: str
    #: Mirrors `canvas/nodeAttributes.ts`'s own `provenanceStroke` distinction (solid/dashed for
    #: asserted/inferred) rather than inventing a second visual language for the same fact.
    provenance_state: ProvenanceState


class DocumentView(BaseModel):
    document_id: str
    text: str
    spans: list[MessageSpan]


def _parse_char_span(locator: str) -> tuple[int, int] | None:
    match = _CHAR_SPAN.match(locator)
    if not match:
        return None
    return int(match.group(1)), int(match.group(2))


#: The node a board's item became, by the item's id (`BoardItemStore.get(case, item).element_id`);
#: None when the item is gone.
PlacedNode = Callable[[str], Awaitable[str | None]]


async def get_document_view(
    candidates: ExtractionCandidateStore,
    graph: GraphPort,
    document_id: str,
    principal: Principal,
    *,
    placed_node: PlacedNode | None = None,
) -> DocumentView:
    """The document's text and its findings' spans, each at the node the finding became, among those
    the reader may read (rule 3). A finding accepted before FC10 has its node; one placed on a board
    since (FC10, C-0529) has the node its board item became, found by `placed_node` through the
    board's own registry: internal alone, so no board, item or placer is ever sent. A reader who may
    not read a placed node is given the view a never-placed finding gives; a placement whose item or
    node is gone gives no span, and no error (the review of land-f2c4-c3 r2, item 4)."""
    text = await candidates.get_document_text(document_id, principal)
    records = await candidates.list_for_document(document_id, principal)
    found: list[tuple[ExtractionCandidateRecord, str]] = [
        (record, record.node_id)
        for record in records
        if record.status is CandidateStatus.ACCEPTED and record.node_id is not None
    ]
    if placed_node is not None:
        for record in records:
            if record.status is CandidateStatus.PLACED and record.placed_item_id is not None:
                node_id = await placed_node(record.placed_item_id)
                if node_id is not None:
                    found.append((record, node_id))

    result = await narrow_to_visible(graph, [node_id for _, node_id in found], principal)

    spans: list[MessageSpan] = []
    for record, node_id in found:
        node = result.nodes.get(node_id)
        if node is None:
            continue
        parsed = _parse_char_span(record.locator)
        if parsed is None:
            continue
        start, end = parsed
        spans.append(
            MessageSpan(
                start=start,
                end=end,
                node_id=node.id,
                entity_type=record.entity_type,
                provenance_state=node.provenance.state,
            )
        )
    spans.sort(key=lambda span: span.start)
    return DocumentView(document_id=document_id, text=text, spans=spans)


async def readable_document(graph: GraphPort, document_id: str, principal: Principal) -> Node:
    """The Document node of that id as `principal` reads it in the case, through the graph
    adapter's own access step with the caller's case-scoped principal (rule 3): the gate of the
    dossier route and of the review queue's list and accept (the owner's rulings of 5 December
    2026). One above the caller, in data the case does not read, with no node, or whose node is no
    Document is `DocumentNotFoundError`: the answer for a document that does not exist."""
    found = await graph.get_nodes([document_id], principal)
    node = next((n for n in found if n.id == document_id and n.type == DOCUMENT_TYPE), None)
    if node is None:
        raise DocumentNotFoundError(document_id)
    return node


async def readable_document_view(
    candidates: ExtractionCandidateStore,
    graph: GraphPort,
    document_id: str,
    principal: Principal,
    *,
    placed_node: PlacedNode | None = None,
) -> DocumentView:
    """`GET .../dossier/documents/{document_id}` (A12, the owner's ruling (a) of 5 December 2026):
    the document's text only where the caller can read a Document node for it in the case, read
    through the graph adapter's own access step with the caller's case-scoped principal (rule 3),
    as `item_documents` reads its cites. One above them, in data the case does not read, with no
    node, or whose node is no Document is `DocumentNotFoundError` before any text is read: the
    answer for a document that does not exist."""
    await readable_document(graph, document_id, principal)
    return await get_document_view(
        candidates, graph, document_id, principal, placed_node=placed_node
    )


class ItemRef(BaseModel):
    id: NodeId
    label: str
    entity_type: str


class ItemDocument(BaseModel):
    document_id: str
    title: str | None
    text: str
    spans: list[MessageSpan]


class ItemDocuments(BaseModel):
    """`GET .../nodes/{node_id}/documents` (security batch S6; batch 3's shape): one item's
    documents for the dossier page."""

    node: ItemRef
    sources_withheld: bool
    documents: list[ItemDocument]
    #: The documents past the first `ITEM_DOCUMENTS_CAP` that the caller may read (rule 2).
    more: int


class ItemNotFoundError(Exception):
    """An item not there and one the caller may not see: one answer, a 404."""


async def item_documents(
    candidates: ExtractionCandidateStore,
    graph: GraphPort,
    node_id: str,
    principal: Principal,
    *,
    placed_node: PlacedNode | None = None,
) -> ItemDocuments:
    """One item's documents, each judged in the graph adapter as the caller (rule 3), never by the
    unit-only text store alone (A12).

    The item is read through the adapter's access step with the caller's case-scoped principal:
    one above them or in data the case does not read is `ItemNotFoundError`, as one not there.
    Its sources are said only where every dataset it belongs to is one the case reads
    (`sources_within_case`, ADR-130); otherwise `sources_withheld` and no document. The documents
    it cites are read in one batched `get_nodes`, so a cite above the caller, in data the case does
    not read, or naming no Document is simply not among them: the answer is the one for an item
    that never cited it. Each kept document's text and spans are `get_document_view`'s, spans
    naming an item the caller may not see already left out; a Document with no stored text is
    sent with none."""
    found = await graph.get_nodes([node_id], principal)
    item = next((n for n in found if n.id == node_id), None)
    if item is None:
        raise ItemNotFoundError(node_id)
    ref = ItemRef(id=item.id, label=display_name(item), entity_type=item.type)
    if item.provenance.sources_withheld or not sources_within_case(item.datasets, principal):
        return ItemDocuments(node=ref, sources_withheld=True, documents=[], more=0)
    cited = list(dict.fromkeys(source.document_id for source in item.provenance.sources))
    readable = (
        {n.id: n for n in await graph.get_nodes(cited, principal) if n.type == DOCUMENT_TYPE}
        if cited
        else {}
    )
    ordered = [readable[d] for d in cited if d in readable]
    documents: list[ItemDocument] = []
    for document in ordered[:ITEM_DOCUMENTS_CAP]:
        title = document.properties.get("title")
        try:
            view = await get_document_view(
                candidates, graph, document.id, principal, placed_node=placed_node
            )
            text, spans = view.text, view.spans
        except DocumentNotFoundError:
            text, spans = "", []
        documents.append(
            ItemDocument(
                document_id=document.id,
                title=title if isinstance(title, str) else None,
                text=text,
                spans=spans,
            )
        )
    return ItemDocuments(
        node=ref,
        sources_withheld=False,
        documents=documents,
        more=max(0, len(ordered) - ITEM_DOCUMENTS_CAP),
    )
