"""SE9i (ADR-094 Amendment 2): a Document keeps the legal basis it was uploaded under. What a
mistake would do, and the case that catches it:

- the basis kept on the audit entry alone, as before, or changed on the way in
  (`test_an_upload_stores_the_basis_as_sent_on_the_document_and_none_on_its_link`,
  `test_a_picture_stores_the_basis_on_its_document_and_none_on_its_link`,
  `test_the_seeds_picture_stores_the_basis_on_its_document`);
- a second upload of the same file answered, streamed or kept with its own basis, which the store
  does not hold (`test_a_second_upload_of_the_same_file_leaves_the_first_basis`);
- the basis told to a case that reads only one of the Document's datasets (rules 3 and 4;
  `test_the_adapter_says_the_basis_only_within_the_cases_datasets`,
  `test_the_working_set_says_the_basis_only_within_the_cases_datasets`,
  `test_an_uploader_whose_case_does_not_read_every_dataset_is_told_no_basis`);
- an uploader who cannot read the stored Document told its basis, or told their own as stored
  (`test_an_uploader_who_cannot_read_the_stored_document_is_told_no_basis`);
- a Document hidden from a reader told apart from a missing one
  (`test_a_hidden_document_and_a_missing_one_refuse_alike`);
- something else taking the basis from the Document: a finding, an accepted or hand-marked entity,
  their links, a combined marking, a stored copy (the "the Document alone" cases);
- a drawn merge storing it on its match row or writing it on its `SAME_AS`, or calling a match
  changed because an end holds one, or because a row sent before this rule does
  (`test_a_drawn_merges_match_row_and_link_take_none_and_its_approval_stands`,
  `test_a_row_sent_before_the_rule_is_approved_and_its_link_takes_none`);
- a screening match's link or a pipeline run's markings taking it
  (`test_a_screening_matchs_link_takes_none`, `test_a_pipeline_runs_markings_take_none`);
- an alert's re-mark dropping its node's own, or taking a referent's
  (`test_a_re_mark_leaves_alone_a_node_that_holds_its_own`,
  `test_a_re_marks_revision_keeps_the_nodes_own_and_takes_no_referents`);
- a later revision losing it (`test_a_later_revision_of_the_document_keeps_it`);
- a Document stored without one given one by anything but a later write carrying one
  (`test_a_document_stored_without_one_reads_null_until_its_file_is_uploaded_again`);
- the audit entries changed (asserted beside each upload).

Pure: the graph here merges a second write of a Document with the adapter's own ADR-102 functions,
returns nothing for a node the reader may not read, and sends every read through the adapter's own
`withhold_sources` (rule 15)."""

from __future__ import annotations

import json
from collections.abc import Iterator, Sequence
from dataclasses import replace
from datetime import UTC, date, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.alerts import distinct_handlings, remark_alerts
from services.api.app import (
    app,
    get_audit,
    get_document_content,
    get_entity_pictures,
    get_investigations,
    get_principal,
    get_valkey,
)
from services.api.boards import match_writes
from services.api.document_content import DocumentContentService
from services.api.document_reader import Designation, DocumentReaderService
from services.api.entity_pictures import EntityPictureService
from services.api.kyc_rules import KycContext, screening_finding
from services.api.packs import _item
from services.api.pipeline_run import _run_extract_stage
from services.api.rule_evaluation import alert_handling
from services.api.screening import ScreeningHit
from services.api.working_set.models import DeltaAdd, decode_delta
from services.api.working_set.service import WorkingSetService
from services.extract.candidates import ExtractionCandidate
from services.extract.writer import retract_node
from services.ingest.engine import _fuzzy_same_as
from services.resolve.same_as_writer import _handling_for
from services.search_index.document import node_document

from adapters.graph_arcadedb.naming import physical_type_name
from adapters.graph_arcadedb.serialization import edge_from_element_map, node_from_element_map
from adapters.media_objectstore.testing import InMemoryMediaStore
from ontology.handling import (
    load_uk_le_scheme,
    merge_handling,
    principal_may_read,
    sources_in_full,
    withhold_sources,
)
from ports.recognise import RecognisedEntity, RecogniseResult
from schemas.domain import (
    SAME_AS,
    Alert,
    AlertMode,
    AuditStub,
    Edge,
    EdgeWrite,
    ExpandRequest,
    Handling,
    Node,
    NodeWrite,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
    Subgraph,
    TxId,
)
from schemas.ingest import BranchRunReport, LoadReport
from schemas.merge import merge_datasets, merge_provenance
from schemas.model import ExtractionResult
from tests.ingest.test_pipeline_extract_markings import LOADER, _pipeline
from tests.ingest.test_pipeline_extract_markings import _Graph as _StageGraph
from tests.ingest.test_pipeline_extract_markings import _Recogniser as _NothingFound

from .case_dataset import in_a_case_with_a_layer  # noqa: F401 (a fixture)
from .test_alert_citations_written import CUSTOMER, ENTRY_A, ENTRY_B, OWNER, HeldParties, _party
from .test_alert_node_marking import SWEEPER, Stores, _sweep_gate
from .test_document_content import PNG, MediaModel
from .test_drawn_merge import _approved_by_sam, _merge, _second_person, _three, mw  # noqa: F401
from .test_email_extraction import ONTOLOGY, InMemoryCandidates, WritingGraph
from .test_link_events import _Cases
from .test_promotions import pw, world  # noqa: F401 (the fixtures `mw` is made from)
from .working_set.fakes import FakeWorkingSetStore

SCHEME = load_uk_le_scheme()
NOW = datetime(2026, 11, 27, tzinfo=UTC)
#: As typed: the spaces and the reference are part of it.
BASIS = " DPA 2018, Schedule 2 (synthetic) - ref OP-LARCH/7 "
SECOND_BASIS = "Production order (synthetic) ref PO-2"
#: The case reads one dataset, `case-a`.
ANALYST = Principal(
    id="analyst-1",
    clearance="OFFICIAL",
    org_unit="unit-1",
    roles=["analyst"],
    datasets=["case-a"],
)
#: The same person in a case that reads both datasets.
BOTH = ANALYST.model_copy(update={"datasets": ["case-a", "case-b"]})


def _handling(classification: str = "OFFICIAL", basis: str | None = None) -> Handling:
    return Handling(
        classification=classification,
        handling_code="P",
        originator="unit-1",
        owning_unit="unit-1",
        legal_basis=basis,
    )


PROVENANCE = Provenance(
    state=ProvenanceState.ASSERTED,
    sources=[SourceRef(document_id="export.csv", locator="row 1", excerpt_hash="")],
    first_seen=NOW,
)


def _node(
    node_id: str,
    node_type: str = "Person",
    *,
    basis: str | None = None,
    classification: str = "OFFICIAL",
    datasets: Sequence[str] = ("case-a",),
    properties: dict[str, Any] | None = None,
) -> Node:
    return Node(
        id=node_id,
        type=node_type,
        properties=properties or {},
        provenance=PROVENANCE,
        handling=_handling(classification, basis),
        audit=AuditStub(created_at=NOW, created_by="loader-1"),
        datasets=list(datasets),
    )


class Store(WritingGraph):
    """The graph as the adapter keeps and reads it, for the calls made here."""

    def __init__(self) -> None:
        super().__init__()
        self.held: dict[str, Node] = {}
        self.links: list[Edge] = []
        self.superseded_with: list[NodeWrite] = []
        self._links_pending: dict[TxId, list[EdgeWrite]] = {}
        #: What the request's case stamps on a write naming no dataset (`DatasetStampingGraph`).
        self.into = "case-a"

    async def begin_transaction(self) -> TxId:
        tx = await super().begin_transaction()
        self._links_pending[tx] = []
        return tx

    async def upsert_edges(self, edges: Sequence[EdgeWrite], tx: TxId) -> list[str]:
        self._links_pending[tx].extend(edges)
        return await super().upsert_edges(edges, tx)

    async def commit_transaction(self, tx: TxId) -> None:
        for w in self._pending_nodes.get(tx, []):
            held = self.held.get(w.id)
            datasets = w.datasets or [self.into]
            self.held[w.id] = Node(
                id=w.id,
                type=w.type,
                properties=w.properties,
                provenance=(
                    merge_provenance(held.provenance, w.provenance) if held else w.provenance
                ),
                handling=merge_handling(held.handling, w.handling, SCHEME) if held else w.handling,
                audit=held.audit if held else AuditStub(created_at=w.created_at, created_by="t"),
                datasets=merge_datasets(held.datasets if held else None, datasets),
            )
        for e in self._links_pending.pop(tx, []):
            self.links.append(self._link(e))
        await super().commit_transaction(tx)

    def _link(self, e: EdgeWrite) -> Edge:
        return Edge(
            id=e.id,
            type=e.type,
            source=e.source,
            target=e.target,
            properties=e.properties,
            provenance=e.provenance,
            handling=e.handling,
            audit=AuditStub(created_at=e.created_at, created_by=e.created_by),
            datasets=e.datasets or [self.into],
        )

    async def get_node(self, node_id: str, principal: Principal, **_: Any) -> Node | None:
        node = self.held.get(node_id)
        if node is None or not principal_may_read(node.handling, node.datasets, principal, SCHEME):
            return None
        return withhold_sources(node, principal)

    async def get_nodes(self, node_ids: Sequence[str], principal: Principal) -> list[Node]:
        found = [await self.get_node(i, principal) for i in node_ids]
        return [n for n in found if n is not None]

    async def expand(self, req: ExpandRequest, principal: Principal) -> Subgraph:
        edges = [
            withhold_sources(e, principal)
            for e in self.links
            if e.type in (req.edge_types or []) and e.target in req.node_ids
        ]
        return Subgraph(
            nodes=await self.get_nodes([e.source for e in edges], principal), edges=edges
        )

    async def supersede_edge(
        self, edge_id: str, replacement: EdgeWrite, tx: TxId, *, old_type: str
    ) -> str:
        self.links = [e for e in self.links if e.id != edge_id]
        self._links_pending[tx].append(replacement)
        return replacement.id

    async def supersede_node(self, node_id: str, replacement: NodeWrite, tx: TxId, **_: Any) -> str:
        self.superseded_with.append(replacement)
        return replacement.id


class _Audit:
    def __init__(self) -> None:
        self.rows: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.rows.append(kwargs)


class _Valkey:
    def __init__(self) -> None:
        self.published: list[str] = []

    async def publish(self, channel: str, message: str) -> int:
        self.published.append(message)
        return 1


class _Recogniser:
    async def recognise(self, text: str) -> RecogniseResult:
        start = text.index("Dana MERCER")
        return RecogniseResult(
            recogniser="fake-ner",
            entities=[
                RecognisedEntity(label="PERSON", text="Dana MERCER", start=start, end=start + 11)
            ],
        )


class _TextModel(MediaModel):
    async def extract(self, req: Any) -> ExtractionResult:
        return ExtractionResult(
            document_id=req.document_id,
            model=req.model,
            data={"Person": [{"family_name": "MERCER", "given_names": "Dana", "confidence": 0.9}]},
        )


class Fx:
    def __init__(self) -> None:
        self.graph = Store()
        self.working = FakeWorkingSetStore()
        self.media = InMemoryMediaStore()
        self.candidates = InMemoryCandidates()
        self.audit = _Audit()
        self.valkey = _Valkey()
        self.working_set = WorkingSetService(self.graph, self.working, SCHEME)
        self.content = DocumentContentService(
            self.working_set,
            self.graph,
            self.media,
            _TextModel(),
            ONTOLOGY,
            self.candidates,  # type: ignore[arg-type]
            text_model="text-model",
            vision_model="vision-model",
            transcribe_model="transcribe-model",
            scheme=SCHEME,
            recogniser=_Recogniser(),
        )
        self.pictures = EntityPictureService(
            self.working_set,
            self.graph,
            self.media,
            ONTOLOGY,
            scheme=SCHEME,
            audit=self.audit,
        )

    def new_canvas(self) -> None:
        """An empty working set, as another case's is."""
        self.working = FakeWorkingSetStore()
        self.working_set._store = self.working

    async def hold(self, *nodes: Node) -> None:
        """Nodes already in the graph and on the case's canvas."""
        for n in nodes:
            self.graph.held[n.id] = n
        await self.working.add_nodes("inv-1", list(nodes))

    def client(self, principal: Principal = ANALYST) -> TestClient:
        app.dependency_overrides[get_principal] = lambda: principal
        app.dependency_overrides[get_document_content] = lambda: self.content
        app.dependency_overrides[get_entity_pictures] = lambda: self.pictures
        app.dependency_overrides[get_audit] = lambda: self.audit
        app.dependency_overrides[get_investigations] = lambda: _Cases({"inv-1"})
        app.dependency_overrides[get_valkey] = lambda: self.valkey
        return TestClient(app)

    def published(self) -> DeltaAdd:
        delta = decode_delta(json.loads(self.valkey.published[-1]))
        assert isinstance(delta, DeltaAdd)
        return delta


@pytest.fixture(autouse=True)
def _clear_overrides() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


def _upload(
    client: TestClient, basis: str, *, holder: str | None = None, data: bytes = b"Dana MERCER."
) -> dict[str, Any]:
    params = {"name": "note.txt", "classification": "OFFICIAL", "legal_basis": basis}
    if holder:
        params["holder"] = holder
    response = client.post("/v1/investigations/inv-1/documents", params=params, content=data)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def _put_picture(client: TestClient, basis: str, node_id: str = "car-1") -> dict[str, Any]:
    response = client.put(
        f"/v1/investigations/inv-1/nodes/{node_id}/picture",
        params={"name": "car.png", "classification": "OFFICIAL", "legal_basis": basis},
        content=PNG,
    )
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def _sent_node(answer_delta: dict[str, Any], node_id: str) -> dict[str, Any]:
    (found,) = [n for n in answer_delta["nodes"] if n["id"] == node_id]
    return dict(found)


# --- what is stored ------------------------------------------------------------------------


async def test_an_upload_stores_the_basis_as_sent_on_the_document_and_none_on_its_link() -> None:
    fx = Fx()
    await fx.hold(_node("phone-1"))
    answer = _upload(fx.client(), BASIS, holder="phone-1")
    document_id = answer["document_id"]

    assert fx.graph.held[document_id].handling.legal_basis == BASIS
    assert "legal_basis" not in fx.graph.held[document_id].properties
    (holds,) = fx.graph.links
    assert (holds.type, holds.handling.legal_basis) == ("HOLDS", None)

    assert _sent_node(answer["delta"], document_id)["handling"]["legal_basis"] == BASIS
    assert [e["handling"]["legal_basis"] for e in answer["delta"]["edges"]] == [None]
    held = await fx.working.get_node("inv-1", document_id)
    assert held is not None and held.handling.legal_basis == BASIS

    # The audit entry is as it was: the same keys, the same values.
    (row,) = fx.audit.rows
    assert row["action"] == "upload_document"
    assert row["resolved_query"] == {
        "name": "note.txt",
        "size": len(b"Dana MERCER."),
        "holder": "phone-1",
        "classification": "OFFICIAL",
        "legal_basis": BASIS,
    }


async def test_a_second_upload_of_the_same_file_leaves_the_first_basis() -> None:
    fx = Fx()
    client = fx.client()
    first = _upload(client, BASIS)
    second = _upload(client, SECOND_BASIS)
    document_id = first["document_id"]
    assert second["document_id"] == document_id

    assert fx.graph.held[document_id].handling.legal_basis == BASIS
    assert _sent_node(second["delta"], document_id)["handling"]["legal_basis"] == BASIS
    (live,) = fx.published().nodes
    assert live.handling.legal_basis == BASIS
    held = await fx.working.get_node("inv-1", document_id)
    assert held is not None and held.handling.legal_basis == BASIS
    assert SECOND_BASIS not in "".join(fx.valkey.published)
    # The later upload's own basis is on its audit entry alone, and the first's is unchanged.
    assert [r["resolved_query"]["legal_basis"] for r in fx.audit.rows] == [BASIS, SECOND_BASIS]


async def test_a_picture_stores_the_basis_on_its_document_and_none_on_its_link() -> None:
    fx = Fx()
    await fx.hold(_node("car-1", "Vehicle"))
    client = fx.client()
    answer = _put_picture(client, BASIS)
    document_id = answer["document_id"]

    assert fx.graph.held[document_id].handling.legal_basis == BASIS
    (depicts,) = fx.graph.links
    assert (depicts.type, depicts.handling.legal_basis) == ("DEPICTS", None)
    assert _sent_node(answer["deltas"][0], document_id)["handling"]["legal_basis"] == BASIS
    assert [e["handling"]["legal_basis"] for e in answer["deltas"][0]["edges"]] == [None]

    again = _put_picture(client, SECOND_BASIS)
    assert again["document_id"] == document_id
    assert fx.graph.held[document_id].handling.legal_basis == BASIS
    assert _sent_node(again["deltas"][0], document_id)["handling"]["legal_basis"] == BASIS
    assert [e.handling.legal_basis for e in fx.graph.links] == [None]
    assert SECOND_BASIS not in "".join(fx.valkey.published)

    assert [r["action"] for r in fx.audit.rows] == ["set_entity_picture"] * 2
    assert set(fx.audit.rows[0]["resolved_query"]) == {
        "node_id",
        "document_id",
        "name",
        "size",
        "classification",
        "legal_basis",
    }
    assert [r["resolved_query"]["legal_basis"] for r in fx.audit.rows] == [BASIS, SECOND_BASIS]


async def test_the_seeds_picture_stores_the_basis_on_its_document() -> None:
    fx = Fx()
    await fx.hold(_node("car-1", "Vehicle"))
    worker = ANALYST.model_copy(update={"id": "seed-worker"})
    assert await fx.pictures.attach_for_seed(
        "inv-1", "car-1", worker, name="car.png", data=PNG, legal_basis=BASIS
    )
    (document,) = [n for n in fx.graph.held.values() if n.type == "Document"]
    assert document.handling.legal_basis == BASIS
    assert [e.handling.legal_basis for e in fx.graph.links] == [None]


# --- who may read it (rules 3 and 4) -------------------------------------------------------


def _record(datasets: list[str]) -> dict[str, Any]:
    """A stored record as the adapter's element map gives it."""
    return {
        "id": "doc-1",
        "label": physical_type_name("Document"),
        "properties": {},
        "provenance": PROVENANCE.model_dump(mode="json"),
        "handling": _handling(basis=BASIS).model_dump(mode="json"),
        "audit": AuditStub(created_at=NOW, created_by="t").model_dump(mode="json"),
        "datasets": datasets,
        "source": "a",
        "target": "b",
    }


@pytest.mark.parametrize("read", [node_from_element_map, edge_from_element_map])
def test_the_adapter_says_the_basis_only_within_the_cases_datasets(read: Any) -> None:
    record = _record(["case-a", "case-b"])

    within = read(record, BOTH)
    assert (within.handling.legal_basis, within.provenance.sources_withheld) == (BASIS, False)

    outside = read(record, ANALYST)
    assert (outside.handling.legal_basis, outside.provenance.sources_withheld) == (None, True)
    assert outside.handling.classification == "OFFICIAL"
    assert BASIS not in outside.model_dump_json()

    # An element naming no dataset cannot be confirmed within a scoped reader's case.
    assert read(_record([]), ANALYST).handling.legal_basis is None
    # The Conduit's own work reads it, and so does a read that is written back.
    assert read(record).handling.legal_basis == BASIS
    with sources_in_full():
        assert read(record, ANALYST).handling.legal_basis == BASIS


async def test_the_working_set_says_the_basis_only_within_the_cases_datasets() -> None:
    fx = Fx()
    await fx.hold(_node("doc-1", "Document", basis=BASIS, datasets=["case-a", "case-b"]))

    (within,), _ = await fx.working_set.visible_membership("inv-1", BOTH)
    assert within.handling.legal_basis == BASIS
    (outside,), _ = await fx.working_set.visible_membership("inv-1", ANALYST)
    assert (outside.handling.legal_basis, outside.provenance.sources_withheld) == (None, True)

    stored = DeltaAdd(seq=1, nodes=[fx.graph.held["doc-1"]])
    live = fx.working_set.project_delta(stored, ANALYST)
    assert BASIS not in live.model_dump_json()
    # Nothing stored is changed.
    held = await fx.working.get_node("inv-1", "doc-1")
    assert held is not None and held.handling.legal_basis == BASIS


async def test_an_uploader_whose_case_does_not_read_every_dataset_is_told_no_basis() -> None:
    fx = Fx()
    # The same file, first uploaded in a case that reads `case-b`.
    fx.graph.into = "case-b"
    other = ANALYST.model_copy(update={"datasets": ["case-b"]})
    first = _upload(fx.client(other), BASIS)
    document_id = first["document_id"]
    fx.new_canvas()  # the second upload is another case's, with a working set of its own
    fx.graph.into = "case-a"

    answer = _upload(fx.client(), SECOND_BASIS)
    sent = _sent_node(answer["delta"], document_id)
    assert sent["handling"]["legal_basis"] is None
    assert sent["provenance"]["sources_withheld"] is True
    assert BASIS not in str(answer) and SECOND_BASIS not in str(answer)
    live = fx.working_set.project_delta(fx.published(), ANALYST)
    assert isinstance(live, DeltaAdd)
    assert [n.handling.legal_basis for n in live.nodes] == [None]
    (mine,), _ = await fx.working_set.visible_membership("inv-1", ANALYST)
    assert (mine.handling.legal_basis, mine.provenance.sources_withheld) == (None, True)
    assert fx.graph.held[document_id].handling.legal_basis == BASIS


async def test_an_uploader_who_cannot_read_the_stored_document_is_told_no_basis() -> None:
    fx = Fx()
    client = fx.client()
    document_id = _upload(client, BASIS)["document_id"]
    # The stored Document is now above the uploader (ADR-102: a later write elsewhere raised it).
    raised = fx.graph.held[document_id].handling.model_copy(update={"classification": "SECRET"})
    fx.graph.held[document_id] = fx.graph.held[document_id].model_copy(update={"handling": raised})
    fx.new_canvas()
    fx.valkey.published.clear()

    answer = _upload(client, SECOND_BASIS)
    assert _sent_node(answer["delta"], document_id)["handling"]["legal_basis"] is None
    assert BASIS not in str(answer) and SECOND_BASIS not in str(answer)
    assert [n.handling.legal_basis for n in fx.published().nodes] == [None]
    held = await fx.working.get_node("inv-1", document_id)
    assert held is not None and held.handling.legal_basis is None
    assert fx.graph.held[document_id].handling.legal_basis == BASIS


async def test_a_hidden_document_and_a_missing_one_refuse_alike() -> None:
    fx = Fx()
    await fx.hold(
        _node(
            "hidden-1",
            "Document",
            basis=BASIS,
            classification="SECRET",
            properties={"object_ref": "x.txt", "media_kind": "text"},
        )
    )
    answers = []
    for document_id in ("hidden-1", "no-such-document"):
        response = fx.client().get(f"/v1/investigations/inv-1/documents/{document_id}/file")
        answers.append((response.status_code, response.json()))
    assert answers[0] == answers[1]
    assert answers[0][0] == 404
    assert await fx.graph.get_node("hidden-1", ANALYST) is None


def test_the_basis_is_not_indexed() -> None:
    document = _node("doc-1", "Document", basis=BASIS, properties={"title": "note.txt"})
    assert BASIS not in str(node_document(document, ONTOLOGY))


# --- the Document alone --------------------------------------------------------------------


async def _held_text_document(fx: Fx) -> str:
    ref = await fx.media.put(b"Dana MERCER wrote this.", "text/plain")
    await fx.hold(
        _node(
            "doc-1",
            "Document",
            basis=BASIS,
            properties={"title": "note.txt", "media_kind": "text", "object_ref": ref},
        )
    )
    return "doc-1"


@pytest.mark.parametrize("using", ["recogniser", "model"])
async def test_a_finding_takes_none(using: Any) -> None:
    """A finding, a suggestion since FC10 (nothing is accepted from it into the graph), takes its
    Document's marking and never its legal basis."""
    fx = Fx()
    document_id = await _held_text_document(fx)
    found = await fx.content.extract("inv-1", document_id, ANALYST, using=using)
    (candidate,) = found.candidates
    assert candidate.handling.legal_basis is None
    assert [r.handling.legal_basis for r in fx.candidates.records.values()] == [None]
    # Nothing written; the Document still holds its own.
    assert fx.graph.links == []
    assert fx.graph.held[document_id].handling.legal_basis == BASIS


def test_a_finding_however_it_is_made_takes_none() -> None:
    """Every finding is an `ExtractionCandidate` (a question's proposal, a hand mark, a pipeline's
    extraction, a record read back from the queue), so the model itself holds none."""
    candidate = ExtractionCandidate(
        id="c-1",
        document_id="doc-1",
        entity_type="Person",
        properties={"family_name": "MERCER"},
        confidence=0.9,
        model="m",
        locator="char span 0-4",
        excerpt_hash="",
        handling=_handling(basis=BASIS),
    )
    assert candidate.handling == _handling()


@pytest.mark.usefixtures("in_a_case_with_a_layer")
async def test_words_marked_by_hand_take_none() -> None:
    """Marked words are a suggestion since FC10, written nowhere in the graph; the suggestion takes
    the Document's marking and never its legal basis."""
    fx = Fx()
    document_id = await _held_text_document(fx)
    reader = DocumentReaderService(
        fx.working_set,
        None,  # type: ignore[arg-type]
        fx.graph,
        fx.candidates,  # type: ignore[arg-type]
        media=fx.media,
    )
    made = await reader.designate(
        "inv-1",
        document_id,
        Designation(entity_type="Person", text="Dana MERCER", start=0, end=11),
        # Unscoped: the fixture gives the writer a layer, but no case scope adds it to a reader.
        ANALYST.model_copy(update={"datasets": None}),
    )
    assert fx.candidates.records[made.suggestion_id].handling.legal_basis is None
    assert fx.graph.links == []
    assert [r.handling.legal_basis for r in fx.candidates.records.values()] == [None]


@pytest.mark.parametrize("others", [0, 1])
def test_an_alerts_marking_takes_none(others: int) -> None:
    resting_on = [_handling(basis=BASIS), *[_handling()] * others]
    marking = alert_handling(SCHEME, resting_on)
    assert marking is not None and marking.legal_basis is None


def test_a_resolution_links_marking_takes_none() -> None:
    class _Candidate:
        node_a, node_b = "a", "b"

    nodes = {"a": _node("a", "Document", basis=BASIS), "b": _node("b", "Document", basis=BASIS)}
    assert _handling_for(_Candidate(), nodes, SCHEME).legal_basis is None  # type: ignore[arg-type]


@pytest.mark.parametrize("scheme", [SCHEME, None])
def test_a_matched_rows_resolution_link_takes_none(scheme: Any) -> None:
    class _Plan:
        class step:
            class same_as:
                left, right = "l", "r"

        def score(self, row: int) -> float:
            return 0.9

        def same_as_edge(self) -> Any:
            return None

        def same_as_properties(self, score: float) -> dict[str, Any]:
            return {}

    handlings = {"l": _handling(basis=BASIS), "r": _handling(basis=BASIS)}
    resolved = _fuzzy_same_as(_Plan(), 0, {"l": "a", "r": "b"}, handlings, scheme)
    assert resolved is not None and resolved.handling is not None
    assert resolved.handling.get("legal_basis") is None


@pytest.mark.usefixtures("in_a_case_with_a_layer")
async def test_a_manual_link_takes_none() -> None:
    fx = Fx()
    await fx.hold(_node("a", "Document", basis=BASIS), _node("b", "Document", basis=BASIS))
    await fx.working_set.manual_link("inv-1", "a", "b", ANALYST)
    assert [e.handling.legal_basis for e in fx.graph.links] == [None]


def test_a_drawn_matchs_link_takes_none() -> None:
    _, (link,) = match_writes(
        _node("drawn"),
        _node("loaded", "Document", basis=BASIS),
        same=True,
        into="case-a",
        principal=ANALYST,
        stricter=merge_handling(_handling(), _handling(basis=BASIS), SCHEME),
    )
    assert link.handling.legal_basis is None


# A drawn merge (ADR-143 Amendment 2), through the real app: the match is the drawn Mercer and the
# loaded one, which holds a basis.


def _the_loaded_end_holds_one(held: SimpleNamespace) -> None:
    loaded = held.graph._graph_nodes["p-loaded"]
    held.graph._graph_nodes["p-loaded"] = loaded.model_copy(
        update={"handling": loaded.handling.model_copy(update={"legal_basis": BASIS})}
    )


def test_a_drawn_merges_match_row_and_link_take_none_and_its_approval_stands(
    mw: SimpleNamespace,  # noqa: F811
) -> None:
    _the_loaded_end_holds_one(mw)
    _second_person(mw)
    sent = _merge(mw, _three(mw))
    assert sent.status_code == 201, sent.text
    promotion = sent.json()["id"]
    (row,) = mw.store.matches[promotion]
    assert Handling.model_validate_json(row.handling).legal_basis is None

    # The approval reads both ends again: an end's basis is no change to the match.
    approved = _approved_by_sam(mw, promotion)
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "committed"
    (link,) = [e for e in mw.graph.edges() if e.type == SAME_AS]
    assert link.handling.legal_basis is None
    # The loaded end keeps its own.
    assert mw.graph.node("p-loaded").handling.legal_basis == BASIS


def test_a_row_sent_before_the_rule_is_approved_and_its_link_takes_none(
    mw: SimpleNamespace,  # noqa: F811
) -> None:
    _the_loaded_end_holds_one(mw)
    _second_person(mw)
    sent = _merge(mw, _three(mw))
    assert sent.status_code == 201, sent.text
    promotion = sent.json()["id"]
    # As a merge sent before this rule stored it: the combined marking with the end's basis.
    (row,) = mw.store.matches[promotion]
    held = Handling.model_validate_json(row.handling).model_copy(update={"legal_basis": BASIS})
    mw.store.matches[promotion] = [replace(row, handling=held.model_dump_json())]

    approved = _approved_by_sam(mw, promotion)
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "committed"
    (link,) = [e for e in mw.graph.edges() if e.type == SAME_AS]
    assert link.handling.legal_basis is None


@pytest.mark.parametrize("holds_one", ["the screened party", "the listed parties already held"])
async def test_a_screening_matchs_link_takes_none(holds_one: str) -> None:
    screened = SimpleNamespace(**vars(OWNER))
    parties = [_party("a-party", ENTRY_A), _party("b-party", ENTRY_B, "SECRET")]
    for holder in [screened] if holds_one == "the screened party" else parties:
        holder.handling = holder.handling.model_copy(update={"legal_basis": BASIS})
    gate = _sweep_gate(HeldParties([]), Stores())
    ctx = KycContext(
        graph=HeldParties(parties),  # type: ignore[arg-type]
        scheme=SCHEME,
        screening=None,  # type: ignore[arg-type]
        compute=None,
        today=date(2026, 11, 27),
    )
    hits = [ScreeningHit(entry=ENTRY_A, score=0.97), ScreeningHit(entry=ENTRY_B, score=0.95)]
    finding = await screening_finding(gate.rules[0], SWEEPER, CUSTOMER, screened, hits, ctx)  # type: ignore[arg-type]
    links = [w for w in finding.pending if w.type == SAME_AS]
    assert [(w.target, w.handling.legal_basis) for w in links] == [
        ("a-party", None),
        ("b-party", None),
    ]


@pytest.mark.parametrize("override", [False, True])
async def test_a_pipeline_runs_markings_take_none(override: bool) -> None:
    config: dict[str, Any] = {}
    if override:
        config = {
            "handling_override": _handling("SECRET").model_dump(mode="json"),
            "override_reason": "the findings are restricted (synthetic)",
        }
    pipeline, stage = _pipeline(**config)
    media = InMemoryMediaStore()
    ref = await media.put(b"A short synthetic report.", "text/plain")
    document = _node(
        "doc-1",
        "Document",
        basis=BASIS,
        properties={"title": "A report", "media_kind": "text", "object_ref": ref},
    )
    loaded = LoadReport(load_id="p:a", recipe_id="r", recipe_version=1, created_node_ids=["doc-1"])
    report, _written = await _run_extract_stage(
        stage,
        pipeline=pipeline,
        branches=[BranchRunReport(source_id="a", source_label="A", report=loaded)],
        graph=_StageGraph(document),  # type: ignore[arg-type]
        ontology=ONTOLOGY,
        principal=LOADER,
        recogniser_for=lambda name: _NothingFound(),
        candidates=None,
        media=media,
        scheme=load_uk_le_scheme(),
    )
    assert report.documents_read == 1
    assert report.markings == [_handling(), *([_handling("SECRET")] if override else [])]
    assert BASIS not in report.model_dump_json()


# An alert's re-mark rewrites the same node (ADR-102): its own basis stays, and it takes no
# referent's.


class _AlertRows:
    def __init__(self) -> None:
        self.named: list[str] = []

    async def handlings_of(self, alert_id: str) -> list[Handling]:
        return []

    async def set_alert_node(self, alert_id: str, node_id: str, *, was: str) -> bool:
        self.named.append(node_id)
        return True


def _alert_over_a_customer() -> Alert:
    return Alert(
        id="a-1",
        rule_id="typology:r",
        owner_id="o",
        mode=AlertMode.FULL,
        referent_node_ids=["cust-1"],
        alert_node_id="alert-node",
        created_at=NOW,
    )


async def test_a_re_mark_leaves_alone_a_node_that_holds_its_own() -> None:
    fx = Fx()
    await fx.hold(_node("alert-node", "Alert", basis=BASIS), _node("cust-1", basis=SECOND_BASIS))
    rows = _AlertRows()
    report = await remark_alerts(fx.graph, rows, SCHEME, [_alert_over_a_customer()])  # type: ignore[arg-type]
    assert (report.checked, report.remarked, report.unsafe) == (1, [], [])
    assert (fx.graph.superseded_with, rows.named) == ([], [])


@pytest.mark.parametrize("own", [BASIS, None], ids=["holds one", "holds none"])
async def test_a_re_marks_revision_keeps_the_nodes_own_and_takes_no_referents(
    own: str | None,
) -> None:
    fx = Fx()
    await fx.hold(
        _node("alert-node", "Alert", basis=own),
        _node("cust-1", basis=SECOND_BASIS, classification="SECRET"),
    )
    rows = _AlertRows()
    report = await remark_alerts(fx.graph, rows, SCHEME, [_alert_over_a_customer()])  # type: ignore[arg-type]
    assert report.remarked == ["a-1"]
    (revision,) = fx.graph.superseded_with
    assert (revision.handling.classification, revision.handling.legal_basis) == ("SECRET", own)
    assert rows.named == [revision.id]


def test_the_copies_kept_to_judge_an_alert_or_a_pack_item_take_none() -> None:
    marked = [_handling(basis=BASIS), _handling(basis=SECOND_BASIS)]
    assert distinct_handlings(marked) == [_handling()]
    item = _item("assessment", ANALYST, marked[:1], SCHEME)
    assert item.handlings == [_handling()]


# --- a later revision, and a Document without one ------------------------------------------


async def test_a_later_revision_of_the_document_keeps_it() -> None:
    fx = Fx()
    await fx.hold(_node("doc-1", "Document", basis=BASIS, datasets=["case-a", "case-b"]))
    tx = await fx.graph.begin_transaction()
    # By a reader whose case reads one of its two datasets, who is not told the basis.
    await retract_node(fx.graph, "doc-1", ANALYST, tx=tx)
    (revision,) = fx.graph.superseded_with
    assert revision.handling.legal_basis == BASIS


async def test_a_document_stored_without_one_reads_null_until_its_file_is_uploaded_again() -> None:
    fx = Fx()
    client = fx.client()
    document_id = _upload(client, BASIS)["document_id"]
    # As an upload made before this left it: the basis on its audit entry alone.
    before = fx.graph.held[document_id]
    without = before.model_copy(update={"handling": _handling()})
    fx.graph.held[document_id] = without
    await fx.working.add_nodes("inv-1", [without])

    (read,), _ = await fx.working_set.visible_membership("inv-1", ANALYST)
    assert (read.handling.legal_basis, read.provenance.sources_withheld) == (None, False)

    answer = _upload(client, SECOND_BASIS)
    assert fx.graph.held[document_id].handling.legal_basis == SECOND_BASIS
    assert _sent_node(answer["delta"], document_id)["handling"]["legal_basis"] == SECOND_BASIS
    # The copy the case's canvas is drawn from says what the store now holds.
    (now,), _ = await fx.working_set.visible_membership("inv-1", ANALYST)
    assert now.handling.legal_basis == SECOND_BASIS
