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

from dataclasses import dataclass, field
from datetime import UTC, datetime
from hashlib import sha256
from typing import Any

import httpx
import pytest
from services.api.app import (
    app,
    get_analytics,
    get_audit,
    get_board_items,
    get_datasets,
    get_extraction_candidates,
    get_graph,
    get_investigations,
    get_media,
    get_model,
    get_ontology,
    get_principal,
)
from services.api.board_store import InMemoryBoardItemStore, new_item
from services.api.config import PostgresConfig
from services.api.dataset_scope import DatasetStampingGraph
from services.api.dossier import get_document_view
from services.api.review import CandidateStatus, DocumentNotFoundError, ExtractionCandidateStore
from services.extract.candidates import ExtractionCandidate

from adapters.media_objectstore.testing import InMemoryMediaStore
from conduit_common.identity import new_id, new_node_id, now_utc
from ontology.loader import load_default_ontology
from schemas.analytics import EventListRequest, EventListResult, EventRecord
from schemas.domain import NodeWrite, Principal, Provenance, ProvenanceState, SourceRef
from schemas.model import ExtractionResult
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
        model="granite4:1b",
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
    document; one holding neither `investigate` nor `read_cases` is refused before the case is looked
    for."""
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
        # R100 (ADR-112 Amendment 10): this read asks `investigate`, which a Reports viewer does not hold.
        no_right, _ = await _ask(graph, candidates, document_id, READER.model_copy(update={"roles": []}))
        assert no_right.status_code == 403
        assert no_right.json()["detail"] == {"error": "right_required", "right": "investigate"}


# --- A12, the owner's ruling of 5 December 2026 (about 08:40): the review queue extracts only a
# document the server holds, under the server's own id (rules 3, 4 and 5; R16) ----------------------
#
# `POST .../ingest/extract` names a Document the reader can read in the case: an upload (`content:`
# and the stored file's hash, its text in the media store) or an email (its text the event's
# excerpt). The route reads that Document through the graph adapter as the reader, and takes the id,
# the marking and the text from it, never from the request. A document the reader cannot read is
# answered as one that does not exist, and nothing of it is stored or changed. The accept writes no
# Document: the node already exists. End to end on one store: extract, preview
# (`GET .../ingest/candidates`), accept, then `GET .../dossier/documents/{doc}`.

EXTRACT_TEXT = "Dana MERCER met Owen QUAY at the quay."
#: A restricted code (`dissemination: restricted` in the default scheme): only a holder of it in
#: the owning unit reads what carries it.
SOURCE_HANDLING = {
    "classification": "OFFICIAL", "handling_code": "R", "originator": SHARED_UNIT,
    "owning_unit": SHARED_UNIT, "action_code": None, "sanitisation_code": None,
}  # fmt: skip
HOLDER = READER.model_copy(update={"id": "analyst-holder", "receivable_handling_codes": ["R"]})
LACKING = READER.model_copy(update={"id": "analyst-lacking", "receivable_handling_codes": []})
#: Another unit's analyst, who stored a text under an id before this ruling.
OTHER_UNIT = Principal(id="analyst-elsewhere", clearance="SECRET", org_unit="unit-2")
PROFILE = {"entity_types": ["Person"]}


class _Model:
    """The model's answer for `EXTRACT_TEXT`: two people, each found once in the text."""

    async def extract(self, req: Any) -> ExtractionResult:
        people = [{"family_name": name, "confidence": 0.9} for name in ("MERCER", "QUAY")]
        data = {"Person": people}
        return ExtractionResult(document_id=req.document_id, model=req.model, data=data)


class _NoDrawnCase:
    async def chosen_of_case(self, _case: str) -> list[Any]:
        return []


class _Emails:
    """The analytics port for one email event, read in its case as `list_events` reads it."""

    def __init__(self, event: EventRecord | None = None) -> None:
        self.event = event

    async def list_events(self, request: EventListRequest, principal: Principal) -> EventListResult:
        wanted = request.filter.event_ids or []
        events = [self.event] if self.event is not None and self.event.event_id in wanted else []
        return EventListResult(events=events, total=len(events))


@dataclass
class _World:
    graph: Any
    candidates: ExtractionCandidateStore
    media: InMemoryMediaStore = field(default_factory=InMemoryMediaStore)
    emails: _Emails = field(default_factory=_Emails)


async def _send(world: _World, principal: Principal, method: str, path: str,
                body: Any = None) -> tuple[httpx.Response, list[Any]]:  # fmt: skip
    """One request to the case's routes as `principal`, the graph the Conduit's own stamping wrapper
    over the store, writing into the case's dataset."""
    audit = Audit()
    stamping = DatasetStampingGraph(world.graph, dataset=HERE)
    app.dependency_overrides.update({
        get_principal: lambda: principal, get_investigations: lambda: Cases(CASE),
        get_audit: lambda: audit, get_graph: lambda: stamping,
        get_extraction_candidates: lambda: world.candidates, get_model: _Model,
        get_ontology: load_default_ontology, get_datasets: _NoDrawnCase,
        get_media: lambda: world.media, get_analytics: lambda: world.emails,
    })  # fmt: skip
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as client:
            got = await client.request(method, f"/v1/investigations/{CASE}{path}", json=body)
    finally:
        app.dependency_overrides.clear()
    return got, audit.records


async def _held_text(world: _World, text: str = EXTRACT_TEXT, *, handling: Any = None,
                     dataset: str = HERE) -> str:  # fmt: skip
    """A text file the server holds, as an upload keeps it: the file in the media store and a
    Document naming it, its id `content:` and the file's hash. Returns the Document's id."""
    ref = await world.media.put(text.encode(), "text/plain")
    # Unique per call: the candidate store is shared across tests, and one text would name one id.
    document_id = f"content:{sha256(f'{dataset}:{ref}:{new_id()}'.encode()).hexdigest()[:32]}"
    write = NodeWrite(
        id=document_id, type="Document",
        properties={"title": "Quay log.txt", "media_kind": "text", "object_ref": ref},
        provenance=_provenance(), handling=handling or SOURCE_HANDLING,  # type: ignore[arg-type]
        created_by="analyst-holder", created_at=now_utc(), datasets=[dataset],
    )  # fmt: skip
    tx = await world.graph.begin_transaction()
    await world.graph.upsert_nodes([write], tx)
    await world.graph.commit_transaction(tx)
    return document_id


async def _extract(world: _World, document_id: str, principal: Principal = HOLDER,
                   **extra: Any) -> tuple[httpx.Response, list[Any]]:  # fmt: skip
    body = {"document_id": document_id, "profile": PROFILE, "model": "granite4:1b"}
    return await _send(world, principal, "POST", "/ingest/extract", {**body, **extra})


async def _preview(world: _World, document_id: str) -> list[str]:
    """The review queue's preview for the holder: the pending findings' ids."""
    got, _ = await _send(world, HOLDER, "GET", f"/ingest/candidates?document_id={document_id}")
    assert got.status_code == 200, got.text
    return [c["id"] for c in got.json() if c["status"] == "pending"]


async def _accept_refused(world: _World, candidate_id: str) -> None:
    """FC10 (R94; C-0529): a document's finding is placed on the board, never accepted into the
    graph, so the review queue's accept is a path nothing serves, and nothing is audited."""
    accept = f"/ingest/candidates/{candidate_id}/accept"
    got, audit = await _send(world, HOLDER, "POST", accept, {})
    assert (got.status_code, got.json(), audit) == (404, {"detail": "Not Found"}, [])


async def _dossier(world: _World, document_id: str,
                   principal: Principal) -> tuple[httpx.Response, list[Any]]:  # fmt: skip
    return await _send(world, principal, "GET", f"/dossier/documents/{document_id}")


def _answer(got: httpx.Response, audit: list[Any]) -> tuple[Any, ...]:
    return got.status_code, got.content, dict(got.headers), audit


def _as_stored(node: Any) -> tuple[Any, ...]:
    return node.properties, node.datasets, node.handling, node.audit.revision


async def test_a12_the_review_queue_extracts_a_held_document_under_its_own_id_and_marking(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """The findings name the held Document's id and carry its marking, read from its stored file;
    the holder of its code reads the Document in the dossier, and a reader without it is answered as
    for a document that does not exist. No finding can be accepted (FC10): the Document is as it
    was, no item is marked in its text, and both findings are still suggestions."""
    async with factory.context() as graph:
        world = _World(graph, candidates)
        document_id = await _held_text(world)
        (before,) = await graph.get_nodes([document_id], HOLDER)

        extracted, _ = await _extract(world, document_id)
        assert extracted.status_code == 200, extracted.text
        found = extracted.json()
        assert {(c["document_id"], c["handling"]["handling_code"]) for c in found} == {
            (document_id, "R")
        }
        pending = await _preview(world, document_id)
        assert len(pending) == 2
        await _accept_refused(world, pending[0])

        shown, shown_audit = await _dossier(world, document_id, HOLDER)
        assert shown.status_code == 200, shown.text
        assert shown.json()["text"] == EXTRACT_TEXT and len(shown_audit) == 1
        assert shown.json()["spans"] == []
        never = _answer(*await _dossier(world, f"content:{new_id().lower()}", LACKING))
        refused = await _dossier(world, document_id, LACKING)
        assert _answer(*refused) == never and EXTRACT_TEXT not in refused[0].text

        (after,) = await graph.get_nodes([document_id], HOLDER)
        assert _as_stored(after) == _as_stored(before)
        assert sorted(await _preview(world, document_id)) == sorted(pending)


async def test_a12_an_email_is_extracted_from_its_own_event_under_its_own_id(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """An email's Document reads its text from the event it was made from, in the case."""
    event_id = f"ev-{new_id().lower()}"
    async with factory.context() as graph:
        event = EventRecord(
            event_id=event_id, edge_id="e-1", edge_type="EMAILED", source_id="a", target_id="b",
            occurred_at=now_utc(), properties={"excerpt": EXTRACT_TEXT}, investigation_scope=CASE,
            handling=SOURCE_HANDLING,  # type: ignore[arg-type]
        )  # fmt: skip
        world = _World(graph, candidates, emails=_Emails(event))
        document_id = f"email:{event_id}"
        write = NodeWrite(
            id=document_id, type="Document", properties={"title": "Quay", "event_id": event_id},
            provenance=_provenance(), handling=SOURCE_HANDLING,  # type: ignore[arg-type]
            created_by="analyst-holder", created_at=now_utc(), datasets=[HERE],
        )  # fmt: skip
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([write], tx)
        await graph.commit_transaction(tx)

        extracted, _ = await _extract(world, document_id)
        assert extracted.status_code == 200, extracted.text
        assert {c["document_id"] for c in extracted.json()} == {document_id}
        assert await candidates.get_document_text(document_id, HOLDER) == EXTRACT_TEXT


async def test_a12_the_extract_route_takes_no_text_or_marking_from_the_request(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """The old body, text and marking given under a caller's id, is refused (422) and stores
    nothing: the route reads both from the server's own record."""
    document_id = f"doc-{new_id().lower()}-given"
    async with factory.context() as graph:
        world = _World(graph, candidates)
        for extra in ({"text": EXTRACT_TEXT}, {"handling": SOURCE_HANDLING},
                      {"text": EXTRACT_TEXT, "handling": SOURCE_HANDLING}):  # fmt: skip
            got, audit = await _extract(world, document_id, **extra)
            assert got.status_code == 422, got.text
            assert audit == []
        with pytest.raises(DocumentNotFoundError):
            await candidates.get_document_text(document_id, HOLDER)
        assert await candidates.list_for_document(document_id, HOLDER) == []


async def test_a12_naming_a_document_the_reader_cannot_read_changes_and_stores_nothing(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """The older overwrite flaw, closed by the server's id: another unit's text stored under an id
    before this ruling, and Documents the reader cannot read (in data the case does not read,
    above them, under a code they do not hold). Each extraction naming one is answered as for a
    document that does not exist; the text and its unit are unchanged, no finding is stored, and
    each Document is as it was. Also the guard beneath: an accept writes no node onto any of them."""
    async with factory.context() as graph:
        world = _World(graph, candidates)
        no_node = f"doc-{new_id().lower()}-legacy"
        elsewhere = await _held_text(world, "Elsewhere text.", dataset=ELSEWHERE)
        secret = await _held_text(world, "Secret text.", handling={**SOURCE_HANDLING,
                                  "classification": "SECRET", "handling_code": "P"})  # fmt: skip
        restricted = await _held_text(world, "Restricted text.")
        names = {no_node: HOLDER, elsewhere: HOLDER, secret: HOLDER, restricted: LACKING}
        for document_id in names:
            await candidates.store_document_text(document_id, "ORIGINAL", OTHER_UNIT)
        stored = {
            n.id: _as_stored(n)
            for n in await graph.get_nodes(list(names), OTHER_UNIT.model_copy(
                update={"org_unit": SHARED_UNIT, "receivable_handling_codes": ["R"]}))
        }  # fmt: skip
        assert set(stored) == {elsewhere, secret, restricted}

        never = _answer(*await _extract(world, f"content:{new_id().lower()}"))
        assert never[0] == 404
        told = [d for d, who in names.items() if _answer(*await _extract(world, d, who)) != never]
        assert told == []
        everywhere = OTHER_UNIT.model_copy(update={"org_unit": SHARED_UNIT,
                                                   "receivable_handling_codes": ["R"]})  # fmt: skip
        for document_id, who in names.items():
            assert await candidates.texts_for_index([document_id]) == {
                document_id: ("ORIGINAL", OTHER_UNIT.org_unit)
            }
            assert await candidates.list_for_document(document_id, who) == []
        after = {n.id: _as_stored(n) for n in await graph.get_nodes(list(names), everywhere)}
        assert after == stored


async def test_a12_extract_preview_and_two_accepts_write_nothing_new(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """Both findings of one held document asked to be accepted (FC10: a path nothing serves): the
    Document is as it was (its properties, datasets, marking and revision), no node cites it, and
    both findings are still suggestions."""
    async with factory.context() as graph:
        world = _World(graph, candidates)
        document_id = await _held_text(world)
        (before,) = await graph.get_nodes([document_id], HOLDER)
        extracted, _ = await _extract(world, document_id)
        assert extracted.status_code == 200, extracted.text
        pending = await _preview(world, document_id)
        for candidate_id in pending:
            await _accept_refused(world, candidate_id)

        (after,) = await graph.get_nodes([document_id], HOLDER)
        assert _as_stored(after) == _as_stored(before)
        assert await graph.get_nodes(pending, HOLDER) == []
        assert sorted(await _preview(world, document_id)) == sorted(pending)


# --- The review queue's own list and accept (the review of 5 December 2026, M1; rules 3 and 4) -----
#
# Both read a document's findings only where the caller can read its Document in the case, read
# through the graph adapter as the caller before anything is read or written: a reader of the same
# unit without the Document's code, and a reader whose case does not read the Document's data, are
# each answered exactly as for a document, or a finding, that does not exist. A finding is kept in
# the Document's dataset, so no finding is left with no dataset, in reach of every case.

#: Holds R in the same unit, in a case that reads only the other dataset.
OTHER_CASE = HOLDER.model_copy(update={"id": "analyst-other-case", "datasets": [ELSEWHERE]})
REFUSED = (("without the Document's code", LACKING), ("in another case", OTHER_CASE))


def _queue(document_id: str) -> str:
    return f"/ingest/candidates?document_id={document_id}"


async def test_a12_the_review_queues_list_answers_a_reader_who_cannot_read_the_document_as_none(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    async with factory.context() as graph:
        world = _World(graph, candidates)
        document_id = await _held_text(world)
        extracted, _ = await _extract(world, document_id)
        assert extracted.status_code == 200, extracted.text

        never_id = f"content:{new_id().lower()}"
        told = []
        for name, who in REFUSED:
            never = _answer(*await _send(world, who, "GET", _queue(never_id)))
            got = await _send(world, who, "GET", _queue(document_id))
            if _answer(*got) != never or "MERCER" in got[0].text:
                told.append(name)
        assert told == []

        listed, _ = await _send(world, HOLDER, "GET", _queue(document_id))
        assert listed.status_code == 200, listed.text
        assert {c["dataset_id"] for c in listed.json()} == {HERE}, listed.json()


async def test_a12_the_review_queues_accept_answers_a_reader_who_cannot_read_the_document_as_none(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """Accept, and reject (group 3's gate, 16c2ad88a, brought in by the merge of 2f613fcdc): a
    reader who cannot read the Document gets exactly a never-existing finding's answer."""
    async with factory.context() as graph:
        world = _World(graph, candidates)
        document_id = await _held_text(world)
        extracted, _ = await _extract(world, document_id)
        assert extracted.status_code == 200, extracted.text
        pending = await _preview(world, document_id)

        told = []
        for name, who in REFUSED:
            for verb in ("accept", "reject"):
                never = _answer(*await _send(world, who, "POST", f"/ingest/candidates/{new_id()}/{verb}", {}))
                got = _answer(*await _send(world, who, "POST", f"/ingest/candidates/{pending[0]}/{verb}", {}))
                if got != never:
                    told.append(f"{verb}, {name}")
        assert told == []
        # Nothing was accepted or rejected: both findings are still pending for the holder.
        assert sorted(await _preview(world, document_id)) == sorted(pending)


async def test_a12_findings_kept_under_an_id_no_document_names_are_answered_as_none(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """Group 3's case, on the held-document contract: findings and text kept under an id no
    Document names (as an extract before the gate could keep them; the extract now refuses that
    id) are answered, even to their extractor, as a document and a finding that do not exist, on
    the list, accept and reject."""
    async with factory.context() as graph:
        world = _World(graph, candidates)
        document_id = f"content:{new_id().lower()}-no-document"
        await candidates.store_document_text(document_id, EXTRACT_TEXT, HOLDER)
        records = await candidates.store(
            [_candidate(document_id, "char span 5-11"), _candidate(document_id, "char span 21-25")],
            HOLDER,
            dataset_id=HERE,
        )
        never_id = f"content:{new_id().lower()}-never"
        never_list = _answer(*await _send(world, HOLDER, "GET", _queue(never_id)))
        assert _answer(*await _send(world, HOLDER, "GET", _queue(document_id))) == never_list
        for verb in ("accept", "reject"):
            never = _answer(*await _send(world, HOLDER, "POST", f"/ingest/candidates/{new_id()}/{verb}", {}))
            got = _answer(*await _send(world, HOLDER, "POST", f"/ingest/candidates/{records[0].id}/{verb}", {}))
            assert got == never, verb


# --- The Ingest Studio pipeline's extract stage (the recheck of 10:55): a review-queue override
# above its Document's own marking is refused at the source, so no finding is queued marked above
# the Document a reader of it is let through to. A raising override for a direct graph write stays
# allowed, where the adapter's own access applies to the nodes written. ------------------------------


class _Recogniser:
    """Finds MERCER and QUAY in `EXTRACT_TEXT`, as a recogniser would."""

    async def recognise(self, text: str) -> Any:
        from ports.recognise import RecognisedEntity, RecogniseResult

        found = [RecognisedEntity(label="PERSON", text=n, start=text.index(n), end=text.index(n) + len(n))
                 for n in ("MERCER", "QUAY") if n in text]  # fmt: skip
        return RecogniseResult(recogniser="fake:1", entities=found)


async def _pipeline_extract(graph: Any, candidates: ExtractionCandidateStore, output: str) -> tuple[Any, str]:  # fmt: skip
    """The pipeline's extract stage over one held text Document marked P (LACKING may read it),
    with a handling override of R and its reason: the stage's report and the Document's id."""
    from types import SimpleNamespace

    from services.api import pipeline_run

    from adapters.media_objectstore.testing import InMemoryMediaStore
    from ontology.handling import load_uk_le_scheme
    from schemas.ingest import PipelineEdge, PipelineGraph, PipelineNode, PipelineNodeKind

    media = InMemoryMediaStore()
    ref = await media.put(EXTRACT_TEXT.encode(), "text/plain")
    document_id = f"content:{new_id().lower()}"
    write = NodeWrite(
        id=document_id, type="Document", properties={"title": "Open log.txt", "media_kind": "text", "object_ref": ref},
        provenance=_provenance(), handling={**SOURCE_HANDLING, "handling_code": "P"},  # type: ignore[arg-type]
        created_by="loader-1", created_at=now_utc(), datasets=[HERE],
    )  # fmt: skip
    tx = await graph.begin_transaction()
    await graph.upsert_nodes([write], tx)
    await graph.commit_transaction(tx)
    extract = PipelineNode(id="ext", kind=PipelineNodeKind.EXTRACT, label="Extract", config={
        "library": "stanza", "output": output, "media": "text",
        "handling_override": SOURCE_HANDLING, "override_reason": "the source is restricted",
    })  # fmt: skip
    pipeline = PipelineGraph(
        nodes=[PipelineNode(id="src", kind=PipelineNodeKind.SOURCE, label="Files"), extract],
        edges=[PipelineEdge(source="src", target="ext")],
    )
    branch = SimpleNamespace(source_id="src", report=SimpleNamespace(created_node_ids=[document_id]))
    report, _written = await pipeline_run._run_extract_stage(
        extract, pipeline=pipeline, branches=[branch], graph=DatasetStampingGraph(graph, dataset=HERE),  # type: ignore[list-item]
        ontology=load_default_ontology(), principal=HOLDER, recogniser_for=lambda _name: _Recogniser(),
        candidates=candidates, media=media, scheme=load_uk_le_scheme(),
    )  # fmt: skip
    return report, document_id


async def test_pipeline_a_review_queue_override_above_its_document_is_refused_at_the_source(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """R findings under a P Document LACKING may read: refused in the run's own words, nothing
    queued, and LACKING lists, accepts and rejects nothing of it."""
    async with factory.context() as graph:
        report, document_id = await _pipeline_extract(graph, candidates, "review_queue")
        assert report.candidates_queued == 0, report
        assert any("above" in r and "marking" in r for r in report.refusals), report.refusals
        assert await candidates.list_for_document(document_id, HOLDER) == []

        listed, _ = await _send(_World(graph, candidates), LACKING, "GET", _queue(document_id))
        assert listed.status_code == 200, listed.text
        assert listed.json() == []


async def test_pipeline_a_raising_override_still_writes_to_the_graph(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """For a direct graph write the override stands: the nodes are R, and the adapter's own access
    keeps them from LACKING."""
    async with factory.context() as graph:
        report, _document_id = await _pipeline_extract(graph, candidates, "inferred_graph")
        assert report.refusals == [], report.refusals
        assert report.handling_overridden == report.nodes_written_inferred == 2


async def test_a_placed_finding_is_spanned_only_for_a_reader_who_may_read_its_node(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore
) -> None:
    """The review of land-f2c4-c3 r2, item 4 (a regression from FC10, which left no finding accepted): a document's findings placed on
    a board are spanned in its view, at the node each became, found through the board's own item registry (`placed_node`), read as the
    reader (rule 3). A reader who may not read a placed node is given exactly the view they had before it was placed: no span, no
    count, no gap. No view names the board, the board's item, or who placed it. A placement whose board item is gone, or whose node
    is, gives no span and no error. Each span carries its node's provenance state as stored: nothing promotes it (rule 5)."""
    async with factory.context() as graph:
        visible_write = _node_write("OFFICIAL", "Dana")
        hidden_write = _node_write("SECRET", "Owen")
        tx = await graph.begin_transaction()
        (visible_id, hidden_id) = await graph.upsert_nodes([visible_write, hidden_write], tx)
        await graph.commit_transaction(tx)

        document_id = new_id()
        await candidates.store_document_text(document_id, MESSAGE_TEXT, OFFICIAL)
        dana, owen, gone_item, gone_node = await candidates.store(
            [_candidate(document_id, loc) for loc in (DANA_LOCATOR, OWEN_LOCATOR, DANA_LOCATOR, OWEN_LOCATOR)], OFFICIAL
        )
        registry = {"item-dana": visible_id, "item-owen": hidden_id, "item-gone-node": new_node_id()}  # the board's items

        async def placed_node(item_id: str) -> str | None:
            return registry.get(item_id)  # "item-gone" is no longer on its board

        async def place(record: Any, item: str) -> None:
            await candidates.claim_placement(record.id, SECRET, board_id="board-of-the-placer")
            await candidates.set_placed_item(record.id, item)

        await place(dana, "item-dana")
        before = await get_document_view(candidates, graph, document_id, OFFICIAL, placed_node=placed_node)
        await place(owen, "item-owen")
        await place(gone_item, "item-gone")
        await place(gone_node, "item-gone-node")

        official = await get_document_view(candidates, graph, document_id, OFFICIAL, placed_node=placed_node)
        secret = await get_document_view(candidates, graph, document_id, SECRET, placed_node=placed_node)

        assert [span.node_id for span in official.spans] == [visible_id]
        # The hidden placement, the gone item and the gone node change nothing the official reader is given.
        assert official.model_dump() == before.model_dump()
        assert {span.node_id for span in secret.spans} == {visible_id, hidden_id}
        for view in (official, secret):
            sent = view.model_dump_json()
            assert not any(word in sent for word in ("item-", "board-of-the-placer", SECRET.id)), sent
        state = {span.node_id: span.provenance_state for span in secret.spans}
        assert state[visible_id] == visible_write.provenance.state and state[hidden_id] == hidden_write.provenance.state


async def _placed_spans(route: str, graph: Any, candidates: ExtractionCandidateStore, items: InMemoryBoardItemStore,
                        document_id: str, node_id: str) -> list[str]:  # fmt: skip
    """The span node ids one request gives READER, over the real route and so the real `_placed_node`
    (`app.py`) over `items`: the dossier's document view, or the item-documents route (the node's
    own document list). The route must answer 200, whatever the placement."""
    app.dependency_overrides.update({
        get_principal: lambda: READER, get_investigations: lambda: Cases(CASE), get_audit: lambda: Audit(),
        get_graph: lambda: graph, get_extraction_candidates: lambda: candidates, get_board_items: lambda: items,
    })  # fmt: skip
    path = f"/dossier/documents/{document_id}" if route == "dossier" else f"/nodes/{node_id}/documents"
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
            got = await client.get(f"/v1/investigations/{CASE}{path}")
    finally:
        app.dependency_overrides.clear()
    assert got.status_code == 200, got.text
    view = got.json() if route == "dossier" else got.json()["documents"][0]
    return [span["node_id"] for span in view["spans"]]


def _readable_person(document_id: str) -> NodeWrite:
    """A Person READER may read in the case, citing the document, so every route can reach it."""
    return _node_write("OFFICIAL", "Dana").model_copy(update={
        "datasets": [HERE],
        "provenance": Provenance(
            state=ProvenanceState.ASSERTED, first_seen=datetime.now(UTC),
            sources=[SourceRef(document_id=document_id, locator="p.1", excerpt_hash="a" * 64)],
        ),
    })  # fmt: skip


#: What each placement is, as the board's registry holds it: (case, kind, withdrawn). The control is
#: a live node of this case; each of the others is one thing the real `_placed_node` must refuse.
PLACEMENTS = {
    "control": (CASE, "node", False),
    "withdrawn": (CASE, "node", True),
    "not-a-node": (CASE, "link", False),
    "another-case": ("c-elsewhere", "node", False),
}


@pytest.mark.parametrize("route", ["dossier", "item-documents"])
@pytest.mark.parametrize("placement", PLACEMENTS)
async def test_a_placed_finding_is_spanned_only_for_a_live_node_item_of_this_case_through_the_real_lookup(
    factory: GraphAdapterFactory, candidates: ExtractionCandidateStore, placement: str, route: str
) -> None:
    """The review of land-f2c4-c3 r2, M1 (rule 12): `_placed_node` (`app.py`) gives no span for a
    withdrawn item, an item that is no node, or an item of another case; the dossier's and the
    item-documents routes are driven over the real helper and a board registry that, like
    `board_store.get`, answers only for the case asked. The element each refused item names is a node
    READER can read, so a deleted check shows as a span, not as nothing. The control is spanned."""
    case, kind, withdrawn = PLACEMENTS[placement]
    document_id = f"doc-{new_id().lower()}"
    async with factory.context() as graph:
        person = _readable_person(document_id)
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([_document_write(document_id), person], tx)
        await graph.commit_transaction(tx)
        await candidates.store_document_text(document_id, MESSAGE_TEXT, OFFICIAL)
        (finding,) = await candidates.store([_candidate(document_id, DANA_LOCATOR)], OFFICIAL)
        await candidates.claim_placement(finding.id, READER, board_id="board-of-the-placer")
        await candidates.set_placed_item(finding.id, "item-1")

        items = InMemoryBoardItemStore()
        item = new_item(board_id="b-1", case_id=case, kind=kind, element_id=person.id,  # type: ignore[arg-type]
                        author="analyst-1", dataset_id=HERE, item_id="item-1")  # fmt: skip
        await items.add(item, None)
        if withdrawn:
            await items.withdraw(case, ["item-1"], "analyst-1", now_utc())

        spans = await _placed_spans(route, graph, candidates, items, document_id, person.id)
        assert spans == ([person.id] if placement == "control" else []), (placement, spans)
