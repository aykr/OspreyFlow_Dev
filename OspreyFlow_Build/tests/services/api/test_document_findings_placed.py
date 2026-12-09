"""FC10 step 2 (R94; the conductor's ruling C-0529): a document's finding is placed on the board, or
dismissed, by a person; the findings list says each one's state. Rules 3, 4 and 5.

`POST /v1/investigations/{id}/documents/{d}/candidates/{c}/place` with `{board_id, marking, grading}`
draws the finding on the placer's own board through the board's own `declare`: Added, asserted by the
placer, the Document its `source_document`, the finding's words and who found them in its source
note; the finding is then *placed*, once. Nothing a model made is written by anything but that act.

What a mistake here would do, and the case that catches it (rule 12):

- a finding written as data by anything but a person's place, or as anyone's but the placer's, or
  verified on their behalf: `test_placing_draws_the_finding_on_the_placers_board_as_added`;
- one finding placed twice (two boards, two clicks): `test_a_finding_is_placed_once`;
- a refused drawing leaving the finding *placed* with nothing on the board:
  `test_a_refused_drawing_gives_the_finding_back`;
- the route answering what the reader may not see, or more than a missing thing's answer (rules 3
  and 4): `test_who_may_place_and_what_is_answered_otherwise`;
- a dismissal without who or why, or a reason past 500 characters:
  `test_dismissing_keeps_who_and_why`;
- the list saying a hidden or out-of-case item is "already in the dataset" (rule 3), or not saying
  each state: `test_the_list_says_each_state_and_already_in_the_dataset_as_the_reader_reads_it`.
- a question's proposal already in the dataset not said in the conversation, or said of an item above the
  reader (the owner's ruling of 9 December; rule 3):
  `test_a_questions_proposal_already_in_the_dataset_is_said_as_the_reader_reads_it`.

Pure: the real routes, `Boards` and `DocumentContentService` over the boards world's fakes, with the
candidates' fake refusing what the Postgres store refuses (rule 15; its Postgres twin is the placement
cases of `test_review_store.py`). The clearance's items: M1
`test_a_placed_finding_is_marked_as_its_document_at_least_and_carries_its_code`; M2 and S2
`test_a_placed_findings_board_is_told_to_its_placer_alone_and_no_account_is_named`; S1
`test_a_drawing_that_fails_after_its_node_is_written_keeps_the_finding_placed`; S5 in
`test_who_may_place_and_what_is_answered_otherwise`.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from services.api.app import app
from services.api.document_content import DocumentContentService
from services.api.review import CandidateStatus
from services.api.submissions import InMemorySubmissionStore
from services.api.working_set.service import WorkingSetService
from services.extract.candidates import ExtractionCandidate

from conduit_common.identity import new_id
from schemas.domain import Principal

from .test_boards import B, GRADE, K, ONTOLOGY, PEOPLE, SCHEME, UNIT, _as, _board, _loaded
from .test_boards import world as world  # noqa: F401  (the boards world)
from .test_email_extraction import HANDLING, InMemoryCandidates
from .working_set.fakes import FakeWorkingSetStore

DOC = "img-1"
#: A second photo, marked above Bob and under a conditional handling code: an item placed from it is
#: marked as it at least, and carries its code (the clearance's M1; rule 3).
SENSITIVE = "img-sensitive"
TEXT = "Seen at the gate: Callum PRICE, NI number AB123456C, with a second man."
PLACE = f"/v1/investigations/{K}/documents/{DOC}/candidates/{{c}}/place"
REJECT = f"/v1/investigations/{K}/documents/{DOC}/candidates/{{c}}/reject"
FINDINGS = f"/v1/investigations/{K}/ingest/candidates?document_id={DOC}"


class _Model:
    """No model is asked here: placing reads nothing new."""


@pytest.fixture
def placed(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:  # noqa: F811
    """The boards world with the photo `img-1` held in case K's working set, a candidates store and a
    submission store; answers the candidates' fake, the submissions and the world."""
    candidates = InMemoryCandidates()
    submissions = InMemorySubmissionStore()
    image = world.graph._graph_nodes[DOC]
    world.graph._graph_nodes[SENSITIVE] = image.model_copy(
        update={
            "id": SENSITIVE,
            "properties": {**image.properties, "title": "Gate camera, night"},
            "handling": image.handling.model_copy(
                update={"classification": "OFFICIAL-SENSITIVE", "handling_code": "C"}
            ),
        }
    )
    working = FakeWorkingSetStore()
    asyncio.run(working.add_nodes(K, [world.graph._graph_nodes[DOC], world.graph._graph_nodes[SENSITIVE]]))
    service = DocumentContentService(
        WorkingSetService(world.graph, working, SCHEME),
        world.graph,
        world.media,
        _Model(),  # type: ignore[arg-type]
        ONTOLOGY,
        candidates,  # type: ignore[arg-type]
        text_model="text-model",
        vision_model="vision-model",
        transcribe_model="speech-model",
        scheme=SCHEME,
    )
    monkeypatch.setattr(app.state, "extraction_candidates", candidates, raising=False)
    monkeypatch.setattr(app.state, "document_content", service, raising=False)
    monkeypatch.setattr(app.state, "submissions", submissions, raising=False)
    candidates.texts[DOC] = (TEXT, UNIT)
    candidates.texts[SENSITIVE] = (TEXT, UNIT)
    yield SimpleNamespace(candidates=candidates, submissions=submissions, world=world)


def _finding(
    placed: SimpleNamespace,
    properties: dict[str, Any] | None = None,
    *,
    model: str = "local-model",
    span: tuple[int, int] = (18, 30),
    document: str = DOC,
    by: Principal | None = None,
) -> str:
    """A pending finding of the photo, as the extract route stores one: Callum PRICE by default."""
    (record,) = asyncio.run(
        placed.candidates.store(
            [
                ExtractionCandidate(
                    id=new_id(),
                    document_id=document,
                    entity_type="Person",
                    properties=properties or {"family_name": "PRICE", "given_names": "Callum"},
                    confidence=0.9,
                    model=model,
                    locator=f"char span {span[0]}-{span[1]}",
                    excerpt_hash="h",
                    handling=HANDLING,
                )
            ],
            by or PEOPLE["alice"],
        )
    )
    return record.id


def _place(finding: str, board: str, who: str = "alice", *, document: str = DOC, **body: Any) -> Any:
    return _as(who).post(
        PLACE.format(c=finding).replace(f"/documents/{DOC}/", f"/documents/{document}/"),
        json={"board_id": board, "marking": "OFFICIAL", "grading": GRADE, **body},
    )


def test_placing_draws_the_finding_on_the_placers_board_as_added(placed: SimpleNamespace) -> None:
    board = _board("alice")
    finding = _finding(placed)
    writes_before = len(placed.world.graph.node_writes)

    answer = _place(finding, board)

    assert answer.status_code == 201, answer.text
    made = answer.json()
    # One node, on Alice's board, as any item drawn there: Added, hers, never verified for her (rule 5).
    (write,) = placed.world.graph.node_writes[writes_before:]
    assert write.type == "Person"
    assert write.properties == {"family_name": "PRICE", "given_names": "Callum"}
    assert write.created_by == "alice"
    item = placed.submissions.items[made["item_id"]]
    assert (item.state, item.added_by, item.verified_by) == ("added", "alice", None)
    # The Document is its evidence, and its source note says whose finding it was and quotes the words.
    assert [s.document_id for s in write.provenance.sources] == [DOC]
    drawn = write.provenance.drawn
    assert drawn is not None and (drawn.asserted_by, drawn.source_document) == ("alice", DOC)
    assert write.provenance.state.value == "asserted"
    note = drawn.source_note or ""
    assert "Callum PRICE" in note and "found by a model" in note
    # The finding is placed, once, by Alice, with the item it became.
    record = placed.candidates.records[finding]
    assert record.status is CandidateStatus.PLACED
    assert (record.reviewed_by, record.placed_item_id, record.placed_board_id) == (
        "alice", made["item_id"], board,
    )  # fmt: skip
    assert "place_document_finding" in [r["action"] for r in placed.world.audit.records]


def test_a_finding_is_placed_once(placed: SimpleNamespace) -> None:
    first, second = _board("alice"), _board("alice")
    finding = _finding(placed)
    assert _place(finding, first).status_code == 201
    writes = len(placed.world.graph.node_writes)

    again = _place(finding, second)

    assert again.status_code == 409, again.text
    assert again.json() == {"error": "candidate_not_pending"}
    assert len(placed.world.graph.node_writes) == writes
    assert placed.candidates.records[finding].placed_board_id == first


def test_a_refused_drawing_gives_the_finding_back(placed: SimpleNamespace) -> None:
    """The board refuses a marking above the case's ceiling in its own words, as its item route does;
    nothing is drawn and the finding is a suggestion still, placeable again."""
    board = _board("alice")
    finding = _finding(placed)
    as_items = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/items",
        json={"label": "x", "type": "Person", "marking": "SECRET", "grading": GRADE, "source_note": "n",
              "properties": {"family_name": "PRICE"}},  # fmt: skip
    )
    writes = len(placed.world.graph.node_writes)

    refused = _place(finding, board, marking="SECRET")

    assert (refused.status_code, refused.json()) == (as_items.status_code, as_items.json())
    assert len(placed.world.graph.node_writes) == writes
    record = placed.candidates.records[finding]
    assert record.status is CandidateStatus.PENDING
    assert (record.reviewed_by, record.placed_item_id, record.placed_board_id) == (None, None, None)
    assert _place(finding, board).status_code == 201


def test_who_may_place_and_what_is_answered_otherwise(
    placed: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    board = _board("alice")
    finding = _finding(placed)
    writes = len(placed.world.graph.node_writes)
    missing = _place("no-such-finding", board)
    assert missing.status_code == 404, missing.text
    # Another unit's finding is answered byte for byte as one that is not there (rules 3 and 4).
    theirs = _finding(placed, by=Principal(id="zed", clearance="SECRET", org_unit="unit-2", roles=["analyst"]))
    assert (_place(theirs, board).status_code, _place(theirs, board).json()) == (missing.status_code, missing.json())
    # A finding of another Document, posted under this one: the same answer.
    other_doc = _finding(placed, document="doc-elsewhere")
    assert (_place(other_doc, board).status_code, _place(other_doc, board).json()) == (
        missing.status_code, missing.json(),
    )  # fmt: skip
    # S5: Dismiss answers it as Place does, a finding that is not there.
    dismissed = _as("alice").post(REJECT.format(c=other_doc), json={"reason": "x"})
    assert (dismissed.status_code, dismissed.json()) == (missing.status_code, missing.json())
    # Another person's board is never drawn on: as the board's own item route answers it.
    bobs = _board("bob")
    as_items = _as("alice").post(
        f"/v1/investigations/{K}/boards/{bobs}/items",
        json={"label": "x", "type": "Person", "marking": "OFFICIAL", "grading": GRADE, "source_note": "n"},
    )
    on_bobs = _place(finding, bobs)
    assert (on_bobs.status_code, on_bobs.json()) == (as_items.status_code, as_items.json())
    # A Viewer of the case (Rita), a reader without the case (Carol, B's alone), and a holder of
    # Investigate without Submit data are refused before anything is read.
    assert _place(finding, board, who="rita").status_code in (403, 404)
    assert _place(finding, board, who="carol").status_code == 404
    monkeypatch.setitem(PEOPLE, "ivy", Principal(id="ivy", clearance="SECRET", org_unit=UNIT, roles=["right:investigate"]))
    monkeypatch.setitem(placed.world.cases.grants[K], "ivy", placed.world.cases.grants[K]["bob"])
    no_right = _place(finding, board, who="ivy")
    assert no_right.status_code == 403 and no_right.json()["detail"]["right"] == "submit_data"
    # A Document the reader may not see is the 404 of one not there.
    hidden_doc = _as("alice").post(
        f"/v1/investigations/{K}/documents/p-secret/candidates/{finding}/place",
        json={"board_id": board, "marking": "OFFICIAL", "grading": GRADE},
    )
    absent_doc = _as("alice").post(
        f"/v1/investigations/{K}/documents/no-such-doc/candidates/{finding}/place",
        json={"board_id": board, "marking": "OFFICIAL", "grading": GRADE},
    )
    assert (hidden_doc.status_code, hidden_doc.json()) == (absent_doc.status_code, absent_doc.json()) == (
        404, {"error": "document_not_found"},
    )  # fmt: skip
    assert len(placed.world.graph.node_writes) == writes
    assert placed.candidates.records[finding].status is CandidateStatus.PENDING
    assert B not in str(missing.json())


def test_dismissing_keeps_who_and_why(placed: SimpleNamespace) -> None:
    finding, plain = _finding(placed), _finding(placed)
    too_long = _as("alice").post(REJECT.format(c=finding), json={"reason": "x" * 501})
    assert too_long.status_code == 422
    assert placed.candidates.records[finding].status is CandidateStatus.PENDING

    answer = _as("alice").post(REJECT.format(c=finding), json={"reason": "Not him: wrong date of birth."})
    assert answer.status_code == 200, answer.text
    record = placed.candidates.records[finding]
    assert (record.status, record.reviewed_by, record.review_reason) == (
        CandidateStatus.REJECTED, "alice", "Not him: wrong date of birth.",
    )  # fmt: skip
    # No body at all is a dismissal without a reason, as before FC10.
    assert _as("alice").post(REJECT.format(c=plain)).status_code == 200
    assert placed.candidates.records[plain].review_reason is None
    assert _as("alice").post(REJECT.format(c=finding), json={"reason": "again"}).status_code == 409


def test_the_list_says_each_state_and_already_in_the_dataset_as_the_reader_reads_it(
    placed: SimpleNamespace,
) -> None:
    graph = placed.world.graph
    # Three items holding an NI number: one the case reads, one above Bob, one in a dataset case K does not read.
    graph._graph_nodes["p-high"] = _loaded("p-high", "SECRET", family_name="Hidden", nino="ZZ999999Z")
    graph._graph_nodes["p-away"] = _loaded("p-away", family_name="Away", nino="YY888888Y").model_copy(
        update={"datasets": ["elsewhere"]}
    )
    known = _finding(placed, {"family_name": "Mercer", "nino": "AB123456C"})
    high = _finding(placed, {"family_name": "Hidden", "nino": "ZZ999999Z"})
    away = _finding(placed, {"family_name": "Away", "nino": "YY888888Y"})
    new = _finding(placed, {"family_name": "PRICE", "given_names": "Callum"})
    board = _board("alice")
    to_place, to_dismiss = _finding(placed), _finding(placed)
    assert _place(to_place, board).status_code == 201
    assert _as("alice").post(REJECT.format(c=to_dismiss), json={"reason": "Duplicate"}).status_code == 200

    def listed(who: str) -> dict[str, dict[str, Any]]:
        answer = _as(who).get(FINDINGS)
        assert answer.status_code == 200, answer.text
        return {r["id"]: r for r in answer.json()}

    alice, bob = listed("alice"), listed("bob")
    assert alice[known]["in_dataset"] is True and bob[known]["in_dataset"] is True
    # Above Bob: never said to him; Alice, cleared, is told.
    assert alice[high]["in_dataset"] is True and bob[high]["in_dataset"] is False
    # In a dataset the case does not read: not "in the dataset" for anyone (rule 3, the case's scope).
    assert alice[away]["in_dataset"] is False
    assert alice[new]["in_dataset"] is False
    # Each state; who acted is said only by the directory's name, and this world has no directory (S2: never
    # the account id). The named case is test_a_placed_findings_board_is_told_to_its_placer_alone_….
    assert (alice[to_place]["status"], alice[to_place]["reviewed_by_name"], alice[to_place]["placed_board_id"]) == (
        "placed", None, board,
    )  # fmt: skip
    assert (alice[to_dismiss]["status"], alice[to_dismiss]["review_reason"], alice[to_dismiss]["reviewed_by_name"]) == (
        "rejected", "Duplicate", None,
    )  # fmt: skip
    assert alice[to_place]["in_dataset"] is None


def test_a_placed_finding_is_marked_as_its_document_at_least_and_carries_its_code(placed: SimpleNamespace) -> None:
    """The clearance's M1 (rule 3): the drawn item holds the Document's words (its properties, and the source
    note's quote and title), so it is never marked below the Document, and it carries the Document's handling
    code; never its legal basis (ADR-094 Amendment 2). A reader cleared below the Document reads neither."""
    board = _board("alice")
    finding = _finding(placed, document=SENSITIVE)
    writes = len(placed.world.graph.node_writes)

    below = _place(finding, board, document=SENSITIVE, marking="OFFICIAL")

    assert below.status_code == 422, below.text
    assert below.json()["error"] == "below_the_document"
    assert "Callum" not in below.text and "Gate camera" not in below.text
    assert len(placed.world.graph.node_writes) == writes
    assert placed.candidates.records[finding].status is CandidateStatus.PENDING

    made = _place(finding, board, document=SENSITIVE, marking="OFFICIAL-SENSITIVE")
    assert made.status_code == 201, made.text
    (write,) = placed.world.graph.node_writes[writes:]
    assert (write.handling.classification, write.handling.handling_code) == ("OFFICIAL-SENSITIVE", "C")
    assert write.handling.legal_basis is None
    # Bob, cleared to OFFICIAL, reads the item no more than he reads the Document.
    element = made.json()["element_id"]
    bob = PEOPLE["bob"]
    assert asyncio.run(placed.world.graph.get_nodes([SENSITIVE], bob)) == []
    assert asyncio.run(placed.world.graph.get_nodes([element], bob)) == []


def test_a_drawing_that_fails_after_its_node_is_written_keeps_the_finding_placed(
    placed: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The clearance's S1: `declare` writes the node, then registers it. A failure after the write leaves the
    item on the board, so the finding must not go back to a suggestion and be placed a second time: it keeps
    the claim, with the item it became. A failure before any write gives the claim back (the refused case
    above)."""
    from services.api import boards as boards_module

    async def fails(*_: Any, **__: Any) -> None:
        raise RuntimeError("the submission store did not answer")

    board = _board("alice")
    finding = _finding(placed)
    registers = boards_module.Boards._register
    monkeypatch.setattr(boards_module.Boards, "_register", fails)
    writes = len(placed.world.graph.node_writes)
    with pytest.raises(RuntimeError):
        _place(finding, board)
    assert len(placed.world.graph.node_writes) == writes + 1
    record = placed.candidates.records[finding]
    assert record.status is CandidateStatus.PLACED and record.placed_item_id is not None
    monkeypatch.setattr(boards_module.Boards, "_register", registers)
    again = _place(finding, board)
    assert (again.status_code, again.json()) == (409, {"error": "candidate_not_pending"})
    assert len(placed.world.graph.node_writes) == writes + 1


class _Names:
    """A name directory whose names are not account ids, as a deployment's is: Bob has no name in it."""

    async def display_names(self, accounts: Any) -> dict[str, str]:
        return {a: "Alice Ash" for a in accounts if a == "alice"}


def test_a_placed_findings_board_is_told_to_its_placer_alone_and_no_account_is_named(
    placed: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The clearance's M2 (rules 3 and 4): a board is its maker's own, so the board and the item a finding
    became are sent to the person who placed it, and to nobody else; and S2: who placed or dismissed it is
    said by the directory's name, never by an account id, and not at all where the directory has none."""
    monkeypatch.setattr(app.state, "principal_names", _Names(), raising=False)
    board = _board("alice")
    to_place, to_dismiss = _finding(placed), _finding(placed)
    assert _place(to_place, board).status_code == 201
    assert _as("bob").post(REJECT.format(c=to_dismiss), json={"reason": "Not him"}).status_code == 200

    def listed(who: str) -> dict[str, dict[str, Any]]:
        answer = _as(who).get(FINDINGS)
        assert answer.status_code == 200, answer.text
        return {r["id"]: r for r in answer.json()}

    alice, bob = listed("alice"), listed("bob")
    assert (alice[to_place]["placed_board_id"], alice[to_place]["placed_item_id"]) == (
        board, placed.candidates.records[to_place].placed_item_id,
    )  # fmt: skip
    assert (bob[to_place]["placed_board_id"], bob[to_place]["placed_item_id"]) == (None, None)
    # Rule 7 (the re-check): the account that placed it goes to that person alone; others read the name.
    assert bob[to_place]["reviewed_by"] is None and alice[to_place]["reviewed_by"] == "alice"
    assert alice[to_dismiss]["reviewed_by"] is None and bob[to_dismiss]["reviewed_by"] == "bob"
    # And the account that made each finding (the conductor's ruling on created_by, rule 7): to its holder alone.
    assert alice[to_place]["created_by"] == "alice" and bob[to_place]["created_by"] is None
    # A mark made by hand names its maker in `model` ("analyst:<id>"): to anyone else, "analyst" alone.
    mark = _finding(placed, model="analyst:alice")
    assert listed("alice")[mark]["model"] == "analyst:alice"
    assert (listed("bob")[mark]["model"], listed("bob")[mark]["created_by"]) == ("analyst", None)
    assert board not in str(bob)
    assert alice[to_place]["reviewed_by_name"] == bob[to_place]["reviewed_by_name"] == "Alice Ash"
    assert alice[to_dismiss]["reviewed_by_name"] is None


def test_a_questions_proposal_already_in_the_dataset_is_said_as_the_reader_reads_it(
    placed: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The owner's ruling of 9 December 2026 on FC10: a finding already in the dataset says so and offers no
    action, on every page that shows one. A question's proposal is a finding of its Document, so the
    conversation (and the answer just asked) names the pending proposals already in the case's datasets,
    `in_dataset`, read as each reader reads them, as the findings list does (rule 3: an item above the
    reader is never said to be there). Placed or dismissed proposals are not named: they offer nothing."""
    from datetime import UTC, datetime

    from services.api.questions import QuestionAnswer

    graph = placed.world.graph
    graph._graph_nodes["p-high"] = _loaded("p-high", "SECRET", family_name="Hidden", nino="ZZ999999Z")
    known = _finding(placed, {"family_name": "Mercer", "nino": "AB123456C"}, model="question-model")
    high = _finding(placed, {"family_name": "Hidden", "nino": "ZZ999999Z"}, model="question-model")
    new = _finding(placed, model="question-model")
    gone = _finding(placed, {"family_name": "Mercer", "nino": "AB123456C"}, model="question-model")
    assert _as("alice").post(REJECT.format(c=gone)).status_code == 200
    answer = QuestionAnswer(
        id="q1", author="alice", question="Who?", answer="Them.", citations=[],
        candidates=[placed.candidates.records[c] for c in (known, high, new, gone)],
        unplaced=0, created_at=datetime(2026, 12, 9, tzinfo=UTC),
    )  # fmt: skip

    class _Questions:
        async def history(self, *_: object, **__: object) -> list[QuestionAnswer]:
            return [answer]

        async def ask(self, *_: object, **__: object) -> QuestionAnswer:
            return answer

    class _Names:
        async def display_names(self, ids: object) -> dict[str, str]:
            return {}

    monkeypatch.setattr(app.state, "questions", _Questions(), raising=False)
    monkeypatch.setattr(app.state, "principal_names", _Names(), raising=False)

    def conversation(who: str) -> list[str]:
        reply = _as(who).get(f"/v1/investigations/{K}/questions")
        assert reply.status_code == 200, reply.text
        (only,) = reply.json()
        return only["in_dataset"]

    assert conversation("alice") == [known, high]
    # Above Bob: never said to him (rule 3).
    assert conversation("bob") == [known]
    asked = _as("bob").post(f"/v1/investigations/{K}/questions", json={"question": "Who?"})
    assert asked.status_code == 200, asked.text
    assert asked.json()["in_dataset"] == [known]

    # Another unit's item (the review of 9 December; rules 4 and 15). Both items carry the restricted code R, which Alice is
    # now let receive, at a marking she clears, in the case's dataset: the only difference is the unit, so her own unit's is
    # said and the other unit's never is.
    monkeypatch.setitem(PEOPLE, "alice", PEOPLE["alice"].model_copy(update={"receivable_handling_codes": ["R"]}))

    def restricted(node_id: str, unit: str, nino: str) -> Any:
        item = _loaded(node_id, family_name=node_id, nino=nino)
        return item.model_copy(
            update={"handling": item.handling.model_copy(update={"handling_code": "R", "owning_unit": unit, "originator": unit})}
        )

    graph._graph_nodes["p-ours"] = restricted("p-ours", UNIT, "RR111111R")
    graph._graph_nodes["p-theirs"] = restricted("p-theirs", "unit-2", "TT222222T")
    ours = _finding(placed, {"family_name": "Ours", "nino": "RR111111R"}, model="question-model")
    theirs = _finding(placed, {"family_name": "Theirs", "nino": "TT222222T"}, model="question-model")
    answer = answer.model_copy(
        update={"candidates": [*answer.candidates, placed.candidates.records[ours], placed.candidates.records[theirs]]}
    )
    assert conversation("alice") == [known, high, ours]
    asked = _as("alice").post(f"/v1/investigations/{K}/questions", json={"question": "Who?"})
    assert asked.status_code == 200, asked.text
    assert asked.json()["in_dataset"] == [known, high, ours]
