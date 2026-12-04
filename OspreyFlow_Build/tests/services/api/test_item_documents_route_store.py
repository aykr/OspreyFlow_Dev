"""`GET /v1/investigations/{case}/nodes/{node}/documents` at the route, on the real stores (security
batch S6; release gate F1; batch 3's shape, `2026-12-02_batch3-dossier-route.diff`; rules 3 and 4;
ruling R16): one item's documents for the dossier page (`apps/pages/server/dossier.ts`).

The graph is the real ArcadeDB adapter, where the access step lives (the item and every document it
cites are read through it with the reader's case-scoped principal), and the document texts and
their spans are the real Postgres `ExtractionCandidateStore`, in a schema of its own. The cases:
- an item above the reader, or in data the case does not read, is the same 404 as one not there;
- a reader who may not open the case is answered as a case that does not exist;
- `investigate` is refused (403 `right_required`) before the case is looked for;
- a document the item cites that is above the reader, in data the case does not read, or no
  Document at all is left out, and the answer is byte for byte the answer for an item that never
  cited it: no count, length or order says it was there; `more` counts only what the reader may
  read past the first 20;
- an item whose sources are in data the case does not read says so (`sources_withheld`) and
  sends no document;
- a span naming an item above the reader is left out (as `dossier/documents/{id}` leaves it out).

Run where both stores are given: the Conduit's store-backed job, once `ci.yml` lists it (the
security batch's diff for the owner).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import (
    app,
    get_audit,
    get_extraction_candidates,
    get_graph,
    get_investigations,
    get_principal,
)
from services.api.config import PostgresConfig
from services.api.review import CandidateStatus, ExtractionCandidateStore
from services.extract.candidates import ExtractionCandidate

from adapters.graph_arcadedb.testing import arcadedb_adapter
from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from ontology.loader import load_default_ontology
from schemas.domain import Handling, NodeWrite, Principal, Provenance, ProvenanceState, SourceRef

from .test_link_ends_route import Audit, Cases

pytestmark = pytest.mark.store

ONTOLOGY = load_default_ontology()
SCHEME = load_uk_le_scheme()
WHEN = datetime(2026, 3, 3, tzinfo=UTC)
CASE = "c-quay"
HERE, ELSEWHERE = "ds-harbour", "ds-elsewhere"
UNIT = "unit-1"

READER = Principal(
    id="analyst-1", clearance="OFFICIAL", org_unit=UNIT, roles=["analyst"], datasets=[HERE]
)
NO_RIGHT = READER.model_copy(update={"id": "viewer-1", "roles": ["reports_viewer"]})
#: `Cases` refuses this id: they hold no level in the case.
STRANGER = READER.model_copy(update={"id": "analyst-9"})
LOADER = Principal(id="loader-1", clearance="SECRET", org_unit=UNIT, datasets=None)

CRANE, GHOST, STRAY, HIDDEN_NAME = "n-crane", "n-ghost", "n-stray", "n-hidden"
LOG, NOTE, SECRET_DOC, OTHER_DOC = "doc-log", "doc-note", "doc-secret", "doc-elsewhere"
LOG_TEXT = "Night shift began at 22:00. Quay crane 4 lifted two containers. Mr Hidden watched."
NOTE_TEXT = "Ask the gate whether Quay crane 4 was booked."


def _handling(classification: str = "OFFICIAL") -> Handling:
    return Handling(
        classification=classification, handling_code="P", originator=UNIT, owning_unit=UNIT
    )


def _source(document_id: str) -> SourceRef:
    return SourceRef(document_id=document_id, locator="char span 0-1", excerpt_hash="a" * 64)


def _write(
    node_id: str,
    type_: str,
    properties: dict[str, Any],
    cites: list[str],
    *,
    classification: str = "OFFICIAL",
    dataset: str = HERE,
) -> NodeWrite:
    return NodeWrite(
        id=node_id,
        type=type_,
        properties=properties,
        provenance=Provenance(
            state=ProvenanceState.ASSERTED,
            sources=[_source(d) for d in cites] or [_source("files/load.csv")],
            first_seen=WHEN,
        ),
        handling=_handling(classification),
        created_by="loader-1",
        created_at=WHEN,
        datasets=[dataset],
    )


def _asset(node_id: str, name: str, cites: list[str], **kw: Any) -> NodeWrite:
    return _write(node_id, "Person", {"family_name": name}, cites, **kw)


def _document(document_id: str, title: str | None, **kw: Any) -> NodeWrite:
    return _write(document_id, "Document", {"title": title} if title else {}, [], **kw)


def readable(n: int) -> list[str]:
    """The ids of `n` further readable Documents, beyond the log and the note."""
    return [f"doc-more-{i:02d}" for i in range(n)]


#: Every hidden or absent thing an item can cite: a document above the reader, one in data the case
#: does not read, an id nothing has, a file that is a source but not a Document, and an item the
#: reader may see that is not a Document.
WITNESS = "n-witness"
HIDDEN_CITES = [SECRET_DOC, OTHER_DOC, "doc-never-written", "files/calls.csv", WITNESS]


@asynccontextmanager
async def stores() -> AsyncIterator[tuple[Any, ExtractionCandidateStore]]:
    """A fresh ArcadeDB database and a Postgres schema of their own."""
    base = PostgresConfig.from_env().dsn
    schema = f"item_documents_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    candidates = await ExtractionCandidateStore.connect(
        f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    )
    try:
        async with arcadedb_adapter(ONTOLOGY, SCHEME) as graph:
            yield graph, candidates
    finally:
        await candidates.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def seed(
    graph: Any,
    candidates: ExtractionCandidateStore,
    *,
    crane_cites: list[str],
    more: int = 0,
) -> None:
    """The case's world. `crane` cites `crane_cites` in that order; `more` further readable
    Documents exist (cited only where `crane_cites` names them)."""
    documents = [
        _document(LOG, "Harbour log, 3 March"),
        _document(NOTE, None),
        _document(SECRET_DOC, "Source report", classification="SECRET"),
        _document(OTHER_DOC, "Another unit's log", dataset=ELSEWHERE),
        *(_document(d, f"Further log {d[-2:]}") for d in readable(more)),
    ]
    items = [
        _asset(CRANE, "Crane", crane_cites),
        _asset(GHOST, "Ghost", [LOG], classification="SECRET"),
        _asset(STRAY, "Stray", [LOG], dataset=ELSEWHERE),
        _asset(HIDDEN_NAME, "Hidden", [LOG], classification="SECRET"),
        _asset(WITNESS, "Witness", [LOG]),
    ]
    tx = await graph.begin_transaction()
    await graph.upsert_nodes([*documents, *items], tx)
    await graph.commit_transaction(tx)
    for document in documents:
        text = LOG_TEXT if document.id == LOG else NOTE_TEXT
        await candidates.store_document_text(document.id, text, LOADER)
    # Accepted spans in the log: the crane, and a person above the reader.
    spans = [(CRANE, LOG_TEXT.index("Quay crane 4"), 12), (HIDDEN_NAME, LOG_TEXT.index("Mr"), 9)]
    for node_id, start, length in spans:
        (record,) = await candidates.store(
            [
                ExtractionCandidate(
                    id=new_id(),
                    document_id=LOG,
                    entity_type="Person",
                    properties={},
                    confidence=0.9,
                    model="m",
                    locator=f"char span {start}-{start + length}",
                    excerpt_hash="b" * 64,
                    handling=_handling(),
                )
            ],
            LOADER,
        )
        await candidates.mark_reviewed(
            record.id, LOADER, status=CandidateStatus.ACCEPTED, node_id=node_id
        )


async def ask(
    graph: Any,
    candidates: ExtractionCandidateStore,
    principal: Principal = READER,
    *,
    node: str = CRANE,
    case: str = CASE,
) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_investigations] = lambda: Cases(CASE)
    app.dependency_overrides[get_audit] = Audit
    app.dependency_overrides[get_graph] = lambda: graph
    app.dependency_overrides[get_extraction_candidates] = lambda: candidates
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.get(f"/v1/investigations/{case}/nodes/{node}/documents")
    finally:
        app.dependency_overrides.clear()


async def answer_in_a_world(principal: Principal = READER, **world: Any) -> httpx.Response:
    async with stores() as (graph, candidates):
        await seed(graph, candidates, **world)
        return await ask(graph, candidates, principal)


# What a reader may read.


async def test_an_items_documents_come_in_its_order_with_its_spans_and_no_hidden_name() -> None:
    got = await answer_in_a_world(crane_cites=[LOG, NOTE])
    assert got.status_code == 200, got.text
    body = got.json()
    assert body["node"] == {"id": CRANE, "label": "Crane", "entity_type": "Person"}
    assert (body["sources_withheld"], body["more"]) == (False, 0)
    assert [d["document_id"] for d in body["documents"]] == [LOG, NOTE]
    log, note = body["documents"]
    assert (log["title"], log["text"], note["title"], note["text"]) == (
        "Harbour log, 3 March",
        LOG_TEXT,
        None,
        NOTE_TEXT,
    )
    assert [(s["node_id"], s["start"]) for s in log["spans"]] == [
        (CRANE, LOG_TEXT.index("Quay crane 4"))
    ]
    assert HIDDEN_NAME not in got.text


# Rule 3: hidden reads as never there.


async def test_a_hidden_or_absent_document_is_left_out_byte_for_byte() -> None:
    """Each hidden cite, at the front, between and at the end of the readable ones."""
    clean = await answer_in_a_world(crane_cites=[LOG, NOTE])
    hidden = await answer_in_a_world(crane_cites=[SECRET_DOC, LOG, *HIDDEN_CITES, NOTE, OTHER_DOC])
    assert clean.status_code == 200, clean.text
    assert (hidden.status_code, hidden.content) == (clean.status_code, clean.content)
    for name in ("Source report", "Another unit", SECRET_DOC, OTHER_DOC):
        assert name not in hidden.text


async def test_more_counts_only_what_the_reader_may_read_past_the_first_twenty() -> None:
    cites = [LOG, NOTE, *readable(20)]
    clean = await answer_in_a_world(crane_cites=cites, more=20)
    hidden = await answer_in_a_world(crane_cites=[*HIDDEN_CITES, *cites, SECRET_DOC], more=20)
    assert clean.status_code == 200, clean.text
    body = clean.json()
    assert (len(body["documents"]), body["more"]) == (20, 2)
    assert (hidden.status_code, hidden.content) == (clean.status_code, clean.content)


async def test_an_item_the_reader_may_not_see_is_the_same_404_as_one_not_there() -> None:
    async with stores() as (graph, candidates):
        await seed(graph, candidates, crane_cites=[LOG])
        missing = await ask(graph, candidates, node="n-nowhere")
        assert missing.status_code == 404, missing.text
        for node in (GHOST, STRAY):
            got = await ask(graph, candidates, node=node)
            assert (got.status_code, got.content) == (missing.status_code, missing.content), node
        # A Document asked as an item is read as any item.
        assert (await ask(graph, candidates, node=SECRET_DOC)).content == missing.content


async def test_an_items_sources_in_data_the_case_does_not_read_are_withheld() -> None:
    """The item is read in both datasets; its sources only where the case reads all of them
    (`sources_within_case`): here it reads one, so no document is sent, and none is named."""
    async with stores() as (graph, candidates):
        await seed(graph, candidates, crane_cites=[LOG])
        both = _asset("n-shared", "Shared", [LOG, NOTE]).model_copy(
            update={"datasets": [HERE, ELSEWHERE]}
        )
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([both], tx)
        await graph.commit_transaction(tx)
        got = await ask(graph, candidates, node="n-shared")
    assert got.status_code == 200, got.text
    assert got.json() == {
        "node": {"id": "n-shared", "label": "Shared", "entity_type": "Person"},
        "sources_withheld": True,
        "documents": [],
        "more": 0,
    }


# The case's gate and the right.


async def test_the_case_gate_and_the_right() -> None:
    async with stores() as (graph, candidates):
        await seed(graph, candidates, crane_cites=[LOG])
        refused = await ask(graph, candidates, STRANGER)
        nowhere = await ask(graph, candidates, case="no-such-case")
        assert refused.status_code == 404
        assert (refused.status_code, refused.content) == (nowhere.status_code, nowhere.content)
        no_right = await ask(graph, candidates, NO_RIGHT)
        assert no_right.status_code == 403
        assert no_right.json()["detail"] == {"error": "right_required", "right": "investigate"}
        elsewhere = await ask(graph, candidates, NO_RIGHT, case="no-such-case")
        assert (elsewhere.status_code, elsewhere.content) == (403, no_right.content)
