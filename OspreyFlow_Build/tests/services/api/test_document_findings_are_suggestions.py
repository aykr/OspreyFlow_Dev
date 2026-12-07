"""FC10 (R94; the conductor's ruling C-0529): a document's findings, and words marked in it, are
suggestions, never data. Nothing a recogniser or a model read, and nothing a person marked, is
written to the graph until a person places it on the board, where it is submitted data (Added, then
another person's Verify, then a third's Merge). Rules 3 and 5.

What a mistake here would do, and the case that catches it (rule 12):

- a document's finding written into the case by Accept, one by one or in bulk, or by the review
  queue's generic accept (which reaches only a held Document's findings, so the same thing by
  another door): `test_no_route_accepts_a_documents_finding` (each route asked, nothing written,
  the finding still a suggestion, nothing audited or published);
- marked words written as a node and a `MENTIONED_IN` link, as ADR-098 decision 5 did:
  `test_marked_words_are_a_suggestion_and_nothing_is_written`;
- a mark kept as anything but the person's own suggestion (another's name, a model's, accepted, or
  out of the case's layer): the same case, field by field;
- the mark's route still answering a node or publishing a change to the case's graph:
  `test_the_mark_route_answers_the_suggestion_and_publishes_nothing`.

Pure: the real routes and services over the fakes the service tests keep
(`test_accept_never_sets_document_object_ref.py`'s own app and graph watch).
"""

from __future__ import annotations

import pytest
from services.api.app import app, get_document_reader
from services.api.document_reader import Designation
from services.api.email_extraction import email_document_id
from services.api.review import CandidateStatus

from .case_dataset import TEST_LAYER, in_a_case_with_a_layer  # noqa: F401 (a fixture)
from .test_accept_never_sets_document_object_ref import (
    BASE,

    _App,
    _pending,
    _review_queue,
    _watch,
    _Writes,
    served,  # noqa: F401 - the fixture, used by name
)
from .test_accept_never_sets_document_object_ref import _document_service
from .test_document_reader import _document, _reader
from .test_email_extraction import ANALYST, TEXT, InMemoryCandidates

pytestmark = pytest.mark.usefixtures("in_a_case_with_a_layer")


@pytest.mark.parametrize(
    "route",
    [
        pytest.param("generic", id="the review queue's generic accept"),
        pytest.param("one", id="the document's accept"),
        pytest.param("bulk", id="the document's accept all"),
    ],
)
async def test_no_route_accepts_a_documents_finding(
    served: _App,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    route: str,
) -> None:
    if route == "generic":
        candidates, graph, asked = _review_queue(served, monkeypatch)
        document = "doc-1"
    else:
        service, _, _, candidates, graph, _ = await _document_service()
        asked = _watch(graph, monkeypatch)
        served.serve(documents=service)
        document = "text-1"
    finding = await _pending(candidates, "Person", {"family_name": "MERCER"}, document)

    if route == "generic":
        response = served.client.post(
            f"{BASE}/ingest/candidates/{finding}/accept", json={"properties_override": None}
        )
    elif route == "one":
        response = served.client.post(f"{BASE}/documents/{document}/candidates/{finding}/accept")
    else:
        response = served.client.post(
            f"{BASE}/documents/{document}/candidates/accept", json={"candidate_ids": [finding]}
        )

    # A route nothing serves: FastAPI's own 404, the words of any unknown path.
    assert (response.status_code, response.json()) == (404, {"detail": "Not Found"})
    assert asked == _Writes()
    assert graph.nodes == {}
    assert candidates.records[finding].status is CandidateStatus.PENDING
    assert served.audit.actions == [] and served.valkey.published == []


async def test_marked_words_are_a_suggestion_and_nothing_is_written() -> None:
    doc = _document(email_document_id("ev-1"), event_id="ev-1")
    candidates = InMemoryCandidates()
    reader = await _reader([doc], candidates)
    graph = reader._graph  # type: ignore[attr-defined]
    start = TEXT.index("Dana MERCER")

    result = await reader.designate(
        "inv-1",
        doc.id,
        Designation(entity_type="Person", text="Dana MERCER", start=start, end=start + 11),
        ANALYST,
    )

    # Nothing in the graph: no node, no link (R94: marked words become a suggestion, never data).
    assert graph.nodes == {} and graph.committed_edges == []
    (record,) = candidates.records.values()
    assert result.model_dump() == {"suggestion_id": record.id}
    # The person's own suggestion, still to be placed: never accepted, never a model's.
    assert record.status is CandidateStatus.PENDING
    assert (record.created_by, record.model) == (ANALYST.id, f"analyst:{ANALYST.id}")
    assert record.node_id is None and record.reviewed_by is None
    assert (record.document_id, record.entity_type) == (doc.id, "Person")
    assert record.properties == {"family_name": "MERCER", "given_names": "Dana"}
    assert record.locator == f"char span {start}-{start + 11}"
    # Kept in the case's layer, as a mark made by hand always was (ADR-143 Amendment 1).
    assert record.dataset_id == TEST_LAYER
    # The text it points into is kept, so the page can quote the words.
    assert await candidates.get_document_text(doc.id, ANALYST) == TEXT


async def test_the_mark_route_answers_the_suggestion_and_publishes_nothing(
    served: _App,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    doc = _document(email_document_id("ev-1"), event_id="ev-1")
    candidates = InMemoryCandidates()
    reader = await _reader([doc], candidates)
    asked = _watch(reader._graph, monkeypatch)  # type: ignore[attr-defined]
    # The reader over the fakes, with no parameter for FastAPI to read from the request.
    app.dependency_overrides[get_document_reader] = lambda: reader
    start = TEXT.index("Dana MERCER")

    response = served.client.post(
        f"{BASE}/documents/{doc.id}/designations",
        json={"entity_type": "Person", "text": "Dana MERCER", "start": start, "end": start + 11},
    )

    assert response.status_code == 200, response.text
    (record,) = candidates.records.values()
    assert response.json() == {"suggestion_id": record.id}
    assert asked == _Writes()
    assert served.valkey.published == []
    assert served.audit.actions == ["suggest_in_document"]
