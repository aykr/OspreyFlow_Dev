"""Standing rule 2, applied to the Dossier's own document assembly (`services/api/dossier.py`,
`GET .../dossier/documents/{document_id}`, Phase 6a Stage 4, B6) — the same existence-leak
question Stage 3 answered for `explain` rows (`test_explain_cluster_access_control.py`), one
surface over: a message's own text can mention an entity the calling principal is not cleared to
see, and the highlighted span must not disclose that it was ever extracted.

Uses the **real** `graph_arcadedb` adapter, for the same reason every other access-control test in
this package does: a fake's own simulated filtering could drift from the real adapter's. Also uses
the **real** `ExtractionCandidateStore` (Postgres) — the accept-then-mark-reviewed flow this test
drives is exactly `accept_candidate`'s own shape, not reimplemented.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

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
from services.api.dossier import get_document_view
from services.api.review import CandidateStatus, ExtractionCandidateStore
from services.extract.candidates import ExtractionCandidate

from conduit_common.identity import new_id, new_node_id, now_utc
from schemas.domain import NodeWrite, Principal, Provenance, ProvenanceState, SourceRef
from tests.conformance.registry import GRAPH_PORT_ADAPTERS, GraphAdapterFactory

from .test_link_ends_route import STRANGER, Audit, Cases

pytestmark = pytest.mark.parametrize("factory", GRAPH_PORT_ADAPTERS, ids=str)

SHARED_UNIT = "unit-1"
OFFICIAL = Principal(id="analyst-official", clearance="OFFICIAL", org_unit=SHARED_UNIT)
SECRET = Principal(id="analyst-secret", clearance="SECRET", org_unit=SHARED_UNIT)

MESSAGE_TEXT = "Dana called Owen about the shipment."
#: `Dana` at 0-4, `Owen` at 13-17 — real character offsets into `MESSAGE_TEXT` above, the same
#: `"char span N-M"` shape `services/extract/candidates.py`'s own `_locate` produces.
DANA_LOCATOR = "char span 0-4"
OWEN_LOCATOR = "char span 13-17"


def _provenance() -> Provenance:
    return Provenance(
        state=ProvenanceState.ASSERTED,
        sources=[SourceRef(document_id="doc-1", locator="p.1", excerpt_hash="a" * 64)],
        first_seen=datetime.now(UTC),
    )


def _handling(classification: str) -> dict[str, str | None]:
    return {
        "classification": classification,
        "handling_code": "P",
        "originator": SHARED_UNIT,
        "owning_unit": SHARED_UNIT,
        "action_code": None,
        "sanitisation_code": None,
    }


def _node_write(classification: str, family_name: str) -> NodeWrite:
    return NodeWrite(
        id=new_node_id(),
        type="Person",
        properties={"family_name": family_name},
        provenance=_provenance(),
        handling=_handling(classification),  # type: ignore[arg-type]
        created_by="loader-1",
        created_at=now_utc(),
    )


def _candidate(document_id: str, locator: str) -> ExtractionCandidate:
    return ExtractionCandidate(
        id=new_id(),
        document_id=document_id,
        entity_type="Person",
        properties={},
        confidence=0.9,
        model="qwen2.5:0.5b-instruct",
        locator=locator,
        excerpt_hash="irrelevant-here",
        handling=_handling("OFFICIAL"),  # type: ignore[arg-type]
    )


@pytest.fixture
async def candidates():
    store = await ExtractionCandidateStore.connect(PostgresConfig.from_env().dsn)
    yield store
    await store.close()


async def test_a_span_naming_a_hidden_entity_is_omitted_not_redacted(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    async with factory.context() as graph:
        visible_write = _node_write("OFFICIAL", "Dana")
        hidden_write = _node_write("SECRET", "Owen")
        tx = await graph.begin_transaction()
        (visible_id, hidden_id) = await graph.upsert_nodes([visible_write, hidden_write], tx)
        await graph.commit_transaction(tx)

        document_id = new_id()
        await candidates.store_document_text(document_id, MESSAGE_TEXT, OFFICIAL)
        (visible_record, hidden_record) = await candidates.store(
            [
                _candidate(document_id, DANA_LOCATOR),
                _candidate(document_id, OWEN_LOCATOR),
            ],
            OFFICIAL,
        )
        await candidates.mark_reviewed(
            visible_record.id, OFFICIAL, status=CandidateStatus.ACCEPTED, node_id=visible_id
        )
        await candidates.mark_reviewed(
            hidden_record.id, OFFICIAL, status=CandidateStatus.ACCEPTED, node_id=hidden_id
        )

        official_view = await get_document_view(candidates, graph, document_id, OFFICIAL)
        assert official_view.text == MESSAGE_TEXT
        assert [span.node_id for span in official_view.spans] == [visible_id]
        assert hidden_id not in [span.node_id for span in official_view.spans]

        secret_view = await get_document_view(candidates, graph, document_id, SECRET)
        assert {span.node_id for span in secret_view.spans} == {visible_id, hidden_id}


async def test_a_pending_candidate_never_appears_as_a_span(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """A pending candidate has no graph node at all — not merely out of scope, not a coherent
    case (`services/api/dossier.py`'s own module docstring)."""
    async with factory.context() as graph:
        document_id = new_id()
        await candidates.store_document_text(document_id, MESSAGE_TEXT, OFFICIAL)
        await candidates.store([_candidate(document_id, DANA_LOCATOR)], OFFICIAL)

        view = await get_document_view(candidates, graph, document_id, OFFICIAL)

        assert view.spans == []


# --- A12, the owner's ruling (a) of 5 December 2026: at the route (rules 3 and 4; R16) -------------
#
# `GET .../dossier/documents/{doc}` sends a document's text only where the reader can read a Document
# node for that document in the case, decided in the graph adapter's own access step (`get_nodes` with
# the reader's case-scoped principal), never by the unit-only text store alone. A document the reader
# holds the unit for but cannot read, and one with no Document node in the case, are each answered
# byte for byte as a document that does not exist.

HERE, ELSEWHERE = "ds-harbour", "ds-elsewhere"
CASE = "c-quay"
READER = Principal(
    id="analyst-1", clearance="OFFICIAL", org_unit=SHARED_UNIT, roles=["analyst"], datasets=[HERE]
)


def _document_write(document_id: str, classification: str = "OFFICIAL", *, dataset: str = HERE,
                    type_: str = "Document") -> NodeWrite:  # fmt: skip
    properties = {"title": "Harbour log"} if type_ == "Document" else {"family_name": "Quay"}
    return NodeWrite(id=document_id, type=type_, properties=properties, provenance=_provenance(),
                     handling=_handling(classification), created_by="loader-1",  # type: ignore[arg-type]
                     created_at=now_utc(), datasets=[dataset])  # fmt: skip


async def _ask(graph: Any, candidates: ExtractionCandidateStore, document_id: str,
               principal: Principal = READER, *, case: str = CASE) -> tuple[httpx.Response, list[Any]]:  # fmt: skip
    audit = Audit()
    app.dependency_overrides.update({
        get_principal: lambda: principal, get_investigations: lambda: Cases(CASE), get_audit: lambda: audit,
        get_graph: lambda: graph, get_extraction_candidates: lambda: candidates,
    })  # fmt: skip
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
            got = await client.get(f"/v1/investigations/{case}/dossier/documents/{document_id}")
    finally:
        app.dependency_overrides.clear()
    return got, audit.records


async def test_a12_a_document_the_reader_cannot_read_in_the_case_is_answered_as_none(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """Every document here has its text stored in the reader's own unit, so the text store alone
    would send each. Only the one with a Document node the reader can read in the case is sent."""
    stem = new_id().lower()
    readable, secret, elsewhere, no_node, not_a_document, never = (
        f"doc-{stem}-{part}" for part in ("readable", "secret", "elsewhere", "nonode", "person", "never")
    )
    async with factory.context() as graph:
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([
            _document_write(readable), _document_write(secret, "SECRET"),
            _document_write(elsewhere, dataset=ELSEWHERE), _document_write(not_a_document, type_="Person"),
        ], tx)  # fmt: skip
        await graph.commit_transaction(tx)
        for document_id in (readable, secret, elsewhere, no_node, not_a_document):
            await candidates.store_document_text(document_id, MESSAGE_TEXT, OFFICIAL)

        shown, shown_audit = await _ask(graph, candidates, readable)
        assert shown.status_code == 200, shown.text
        assert shown.json()["text"] == MESSAGE_TEXT and len(shown_audit) == 1

        missing, missing_audit = await _ask(graph, candidates, never)
        assert missing.status_code == 404, missing.text
        told = []  # each case answered otherwise than a document that does not exist
        for name, document_id in (("above the reader", secret), ("in data the case does not read", elsewhere),
                                  ("no node", no_node), ("a node that is no Document", not_a_document)):  # fmt: skip
            got, got_audit = await _ask(graph, candidates, document_id)
            if (got.status_code, got.content, dict(got.headers), got_audit) != (
                missing.status_code, missing.content, dict(missing.headers), missing_audit
            ) or MESSAGE_TEXT in got.text:
                told.append(name)
        assert told == []


async def test_a12_the_case_gate_comes_before_the_document(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """A reader who may not open the case is answered as a case that does not exist, whatever the
    document; `investigate` is refused before the case is looked for."""
    document_id = f"doc-{new_id().lower()}"
    async with factory.context() as graph:
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([_document_write(document_id)], tx)
        await graph.commit_transaction(tx)
        await candidates.store_document_text(document_id, MESSAGE_TEXT, OFFICIAL)
        stranger, _ = await _ask(graph, candidates, document_id, READER.model_copy(update={"id": STRANGER.id}))
        nowhere, _ = await _ask(graph, candidates, document_id, case="no-such-case")
        assert stranger.status_code == 404
        assert (stranger.status_code, stranger.content) == (nowhere.status_code, nowhere.content)
        no_right, _ = await _ask(graph, candidates, document_id, READER.model_copy(update={"roles": ["reports_viewer"]}))
        assert no_right.status_code == 403
        assert no_right.json()["detail"] == {"error": "right_required", "right": "investigate"}
