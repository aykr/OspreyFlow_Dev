"""The dossiers' routes (FS2; R96, R97; the draft ADR-128 Amendment 7, Decision 2; rule 4: every read
path has its access case). The real `DossierService` over the in-memory store and a graph that
refuses as the adapter does (`test_dossier_service._Graph`), behind `app.dependency_overrides`, with
the brief's level-aware case store (`test_case_brief_routes._LevelAware`).

Each route's level and right: reading needs Viewer and `investigate` (a Reports viewer reads
published versions only, R100); every change needs Editor and `record_assessment`, as the
assessments R96 folds in.

Each invariant and the case that fails without it:
- a Viewer reads the list, a dossier, its versions and a comparison; a Viewer's change is refused
  403 and writes nothing (`test_a_viewer_reads_and_cannot_change`);
- someone with no level gets the missing case's 404 on every route, word for word
  (`test_someone_with_no_level_gets_the_missing_cases_404_on_every_route`);
- a Reports viewer is refused by the right on every route, reads included
  (`test_a_reports_viewer_is_refused_by_the_right_on_every_route`);
- a dossier the reader may not read is the missing dossier's 404 on every route that names it, the
  same body as one that does not exist (rule 3)
  (`test_a_dossier_you_cannot_read_is_missing_on_every_route`);
- each change is audited by id, never by its words (`test_each_change_is_audited_by_id`), and each Published read too
  (`test_each_published_read_is_audited_by_id`, review M2);
- a refusal on the wire carries its status, code and sentence: closed, a loop, a confidence not on
  the yardstick (`test_refusals_are_said_in_words`);
- an assessment saved is folded into a dossier with its id, so FS5's questions can name it
  (`test_an_assessment_saved_is_folded_with_its_id`);
- FS5's questions resolve their dossiers through this service: one the person may read answers,
  one they may not is the missing dossier's 404 (`test_the_case_questions_resolve_dossiers_here`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from itertools import count
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_audit,
    get_case_purpose,
    get_dossiers,
    get_graph,
    get_history,
    get_investigations,
    get_judgements_store,
    get_principal,
    get_valkey,
    get_working_set,
)
from services.api.case_purpose import CasePurposeService, InMemoryCasePurposes
from services.api.dossier_service import DossierService
from services.api.dossiers import InMemoryDossiers

from ontology.handling import load_uk_le_scheme
from ontology.yardstick import load_phia_yardstick
from schemas.domain import Judgement, Principal

from .test_case_brief_routes import (
    AUTHOR,
    EDITOR,
    STRANGER,
    VIEWER,
    _Audit,
    _History,
    _LevelAware,
    _Valkey,
    _Working,
)
from .test_dossier_service import SECRET_SOURCE, VANCE, _Graph, _questions_of

C = "/v1/investigations/inv-1"
CLEARED_EDITOR = EDITOR.model_copy(update={"clearance": "SECRET"})
REPORTS_VIEWER = VIEWER.model_copy(update={"roles": ["reports_viewer"]})


class _Judgements:
    async def save(self, judgement: Judgement, principal: Principal, graph: object) -> Judgement:
        return judgement


class _Rig:
    def __init__(self) -> None:
        self.audit = _Audit()
        self.history = _History()
        self.graph = _Graph(VANCE, SECRET_SOURCE)
        self.purposes = InMemoryCasePurposes()
        ids = count(1)
        self.dossiers = DossierService(
            InMemoryDossiers(), self.graph, load_uk_le_scheme(), load_phia_yardstick().labels(),
            questions=_questions_of(self.purposes), new_id=lambda: f"d-{next(ids)}",
            now=lambda: datetime(2026, 12, 6, 13, 0, tzinfo=UTC),
        )  # fmt: skip
        self.case_purpose = CasePurposeService(
            self.purposes, self.dossiers.title, new_id=lambda: f"q-{next(ids)}"
        )
        self.principal = EDITOR
        self.client = TestClient(app, raise_server_exceptions=False)
        app.dependency_overrides[get_investigations] = lambda: _LevelAware()
        app.dependency_overrides[get_principal] = lambda: self.principal
        app.dependency_overrides[get_audit] = lambda: self.audit
        app.dependency_overrides[get_history] = lambda: self.history
        app.dependency_overrides[get_working_set] = lambda: _Working()
        app.dependency_overrides[get_valkey] = lambda: _Valkey()
        app.dependency_overrides[get_graph] = lambda: self.graph
        app.dependency_overrides[get_dossiers] = lambda: self.dossiers
        app.dependency_overrides[get_case_purpose] = lambda: self.case_purpose
        app.dependency_overrides[get_judgements_store] = lambda: _Judgements()

    def as_(self, principal: Principal) -> _Rig:
        self.principal = principal
        return self

    def start(self, hypothesis: str = "Vance runs the supply", who: Principal = EDITOR) -> str:
        made = self.as_(who).client.post(f"{C}/dossiers", json={"hypothesis": hypothesis})
        assert made.status_code == 201, made.text
        return str(made.json()["id"])


@pytest.fixture
def rig() -> Iterator[_Rig]:
    made = _Rig()
    try:
        yield made
    finally:
        app.dependency_overrides.clear()


def _custom_writer() -> Principal:
    """The second-round review's S3 (R162(3)): someone given, through Admin > Menu, a custom role holding *Work on dossiers*
    (`record_assessment`) without *Read on cases* (`investigate`), as the Conduit resolves them: `custom_roles.expand` adds the role's
    rights as single grants, which every `require_right` reads. Editor of the case, as EDITOR is (same id)."""
    from services.api.custom_roles import expand

    from schemas.rights import Right, rights_for

    writer = expand(EDITOR.model_copy(update={"roles": ["role:dossier-writer"]}), {"dossier-writer": [Right.RECORD_ASSESSMENT]})
    held = rights_for(writer.roles)
    assert Right.RECORD_ASSESSMENT in held and Right.INVESTIGATE not in held
    return writer


def _reads(d: str) -> list[tuple[str, str, Any]]:
    return [
        ("GET", "/dossiers", None),
        ("GET", f"/dossiers/{d}", None),
        ("GET", f"/dossiers/{d}?version=1", None),
        ("GET", f"/dossiers/{d}/versions", None),
        ("GET", f"/dossiers/{d}/compare?version=1", None),
    ]


def _writes(d: str) -> list[tuple[str, str, Any]]:
    return [
        ("POST", "/dossiers", {"hypothesis": "Another"}),
        ("POST", f"/dossiers/{d}/items", {"node_id": "node-vance", "side": "for", "comment": ""}),
        ("POST", f"/dossiers/{d}/citations", {"dossier_id": "d-x", "version": 1, "side": "for"}),
        ("PUT", f"/dossiers/{d}/entries/e-1/comment", {"comment": "Words"}),
        ("PUT", f"/dossiers/{d}/entries/e-1/version", {"version": 2}),
        ("DELETE", f"/dossiers/{d}/entries/e-1", None),
        ("POST", f"/dossiers/{d}/gaps", {"text": "No forensic report yet."}),
        ("DELETE", f"/dossiers/{d}/gaps/g-1", None),
        ("PUT", f"/dossiers/{d}/conclusion", {"text": "He runs it.", "confidence": "likely"}),
        ("POST", f"/dossiers/{d}/close", {"status": "supported"}),
        ("PUT", f"/dossiers/{d}/question", {"question_id": None}),
        ("POST", f"/dossiers/{d}/restore", {"version": 1}),
        # Review S4 (FS4): the publishing routes, in every sweep that walks the writes.
        ("POST", f"/dossiers/{d}/publish", None),
        ("POST", f"/dossiers/{d}/publications/1/withdraw", {"reason": "Superseded."}),
        ("POST", f"/dossiers/{d}/reopen", None),
        # The F2/C4 third review's S3 (rule 4): citing a saved result, a dossier write like the rest.
        ("POST", f"/dossiers/{d}/results", {"result_id": "r-x", "side": "for"}),
    ]


def _send(client: TestClient, method: str, path: str, body: object, case: str = C) -> Any:
    return client.request(method, f"{case}{path}", json=body)


def test_a_viewer_reads_and_cannot_change(rig: _Rig) -> None:
    d = rig.start()
    rig.as_(EDITOR).client.post(f"{C}/dossiers/{d}/items", json={"node_id": "node-vance", "side": "for"})
    rig.as_(VIEWER)
    for method, path, body in _reads(d):
        assert _send(rig.client, method, path, body).status_code == 200, path
    listed = rig.client.get(f"{C}/dossiers").json()["dossiers"]
    assert [(r["id"], r["for_count"], r["versions"]) for r in listed] == [(d, 1, 2)]
    read = rig.client.get(f"{C}/dossiers/{d}").json()
    assert read["entries"][0]["title"] == "Vance, Ryan" and read["marking"] == "OFFICIAL"
    for method, path, body in _writes(d):
        assert _send(rig.client, method, path, body).status_code == 403, path
    assert rig.client.get(f"{C}/dossiers/{d}").json()["version"] == 2


def test_a_writer_who_may_not_read_drafts_is_refused_every_write_and_shown_no_draft(rig: _Rig) -> None:
    """The second-round review's S3 (an access leak; R162(3); rule 3): every write answered with the dossier's whole view while asking
    `record_assessment` alone, and a draft is read with `investigate`, so a custom role holding the one without the other read the draft
    through a write. Each write now asks `investigate` too: 403 `right_required` naming it, nothing written, no word of the draft.
    Red before: the gap's write answered 201 with the draft, "Vance, Ryan" in it."""
    d = rig.start()
    rig.as_(EDITOR).client.post(f"{C}/dossiers/{d}/items", json={"node_id": "node-vance", "side": "for"})
    version = rig.client.get(f"{C}/dossiers/{d}").json()["version"]
    rig.as_(_custom_writer())
    for method, path, body in _writes(d):
        answer = _send(rig.client, method, path, body)
        assert (path, answer.status_code, answer.json()) == (path, 403, {"detail": {"error": "right_required", "right": "investigate"}})
        assert "Vance" not in answer.text and "Vance runs the supply" not in answer.text
    assert rig.as_(EDITOR).client.get(f"{C}/dossiers/{d}").json()["version"] == version


def test_someone_with_no_level_gets_the_missing_cases_404_on_every_route(rig: _Rig) -> None:
    d = rig.start()
    rig.as_(STRANGER)
    missing = [_send(rig.client, "GET", "/dossiers", None, case="/v1/investigations/nope")]
    for method, path, body in _reads(d) + _writes(d):
        answer = _send(rig.client, method, path, body)
        assert answer.status_code == 404, path
        assert answer.json() == missing[0].json(), path


def test_a_reports_viewer_is_refused_by_the_right_on_every_route(rig: _Rig) -> None:
    d = rig.start()
    rig.as_(REPORTS_VIEWER)
    for method, path, body in _reads(d) + _writes(d):
        answer = _send(rig.client, method, path, body)
        assert answer.status_code == 403, path
        detail = answer.json()["detail"]
        assert isinstance(detail, dict) and detail.get("error") == "right_required", (path, detail)


def test_a_dossier_you_cannot_read_is_missing_on_every_route(rig: _Rig) -> None:
    hidden = rig.start("A source names the supplier", who=CLEARED_EDITOR)
    added = rig.client.post(f"{C}/dossiers/{hidden}/items", json={"node_id": "node-source", "side": "for"})
    assert added.status_code == 201, added.text
    rig.as_(EDITOR)
    absent = rig.client.get(f"{C}/dossiers/no-such-dossier")
    assert absent.status_code == 404
    assert rig.client.get(f"{C}/dossiers").json()["dossiers"] == []
    for method, path, body in _reads(hidden)[1:] + _writes(hidden)[1:]:
        answer = _send(rig.client, method, path, body)
        assert answer.status_code == 404, path
        assert answer.json() == absent.json(), path
    assert rig.as_(CLEARED_EDITOR).client.get(f"{C}/dossiers/{hidden}").status_code == 200


def test_each_change_is_audited_by_id(rig: _Rig) -> None:
    d = rig.start()
    rig.audit.records.clear()
    rig.client.post(f"{C}/dossiers/{d}/gaps", json={"text": "A secret-sounding gap"})
    rig.client.put(f"{C}/dossiers/{d}/conclusion", json={"text": "Words never audited", "confidence": None})
    assert rig.audit.actions == ["dossier_gap_add", "dossier_conclusion_set"]
    assert all(r["resolved_query"]["dossier_id"] == d for r in rig.audit.records)
    assert "secret-sounding" not in repr(rig.audit.records)
    assert "never audited" not in repr(rig.audit.records)


def test_refusals_are_said_in_words(rig: _Rig) -> None:
    d = rig.start()
    bad = rig.client.put(f"{C}/dossiers/{d}/conclusion", json={"text": "x", "confidence": "fairly sure"})
    assert (bad.status_code, bad.json()["error"]) == (422, "unknown_confidence")
    early = rig.client.post(f"{C}/dossiers/{d}/close", json={"status": "supported"})
    assert (early.status_code, early.json()["error"]) == (422, "conclusion_needed")
    assert early.json()["detail"] == "Closing a dossier needs a conclusion and a confidence."
    loop = rig.client.post(f"{C}/dossiers/{d}/citations", json={"dossier_id": d, "version": 1, "side": "for"})
    assert (loop.status_code, loop.json()["error"]) == (409, "citation_loop")
    rig.client.put(f"{C}/dossiers/{d}/conclusion", json={"text": "He runs it.", "confidence": "likely"})
    assert rig.client.post(f"{C}/dossiers/{d}/close", json={"status": "supported"}).status_code == 200
    closed = rig.client.post(f"{C}/dossiers/{d}/gaps", json={"text": "Too late"})
    assert (closed.status_code, closed.json()["error"]) == (409, "dossier_closed")


def test_an_assessment_saved_is_folded_with_its_id(rig: _Rig) -> None:
    saved = rig.client.post(
        f"{C}/judgements",
        json={"investigation_id": "inv-1", "statement": "Vance runs the supply",
              "probability_band": "likely", "supporting": ["node-vance"]},
    )  # fmt: skip
    assert saved.status_code == 201, saved.text
    judgement_id = saved.json()["id"]
    folded = rig.client.get(f"{C}/dossiers/{judgement_id}")
    assert folded.status_code == 200, folded.text
    assert folded.json()["hypothesis"] == "Vance runs the supply" and folded.json()["folded"] is True


def test_the_case_questions_resolve_dossiers_here(rig: _Rig) -> None:
    readable = rig.start("Vance runs the supply")
    hidden = rig.start("A source names the supplier", who=CLEARED_EDITOR)
    rig.client.post(f"{C}/dossiers/{hidden}/items", json={"node_id": "node-source", "side": "for"})
    rig.as_(AUTHOR)
    made = rig.client.post(f"{C}/purpose/questions", json={"text": "Who orchestrates?"})
    question = made.json()["questions"][-1]["id"]
    answered = rig.client.put(
        f"{C}/purpose/questions/{question}/status", json={"status": "answered", "dossiers": [readable]}
    )
    assert answered.status_code == 200, answered.text
    assert answered.json()["questions"][0]["dossiers"] == [{"id": readable, "title": "Vance runs the supply"}]
    refused = rig.client.put(
        f"{C}/purpose/questions/{question}/status", json={"status": "answered", "dossiers": [hidden]}
    )
    assert (refused.status_code, refused.json()["error"]) == (404, "dossier_not_found")


# --- publishing (FS4; R98) ----------------------------------------------------------------------------------------------------


def _close(rig: _Rig, d: str) -> None:
    rig.client.put(f"{C}/dossiers/{d}/conclusion", json={"text": "He runs it.", "confidence": "likely"})
    assert rig.client.post(f"{C}/dossiers/{d}/close", json={"status": "supported"}).status_code == 200


def test_a_closed_dossier_is_published_and_a_reports_viewer_reads_it(rig: _Rig) -> None:
    d = rig.start()
    early = rig.client.post(f"{C}/dossiers/{d}/publish")
    assert (early.status_code, early.json()["error"]) == (409, "dossier_not_closed")
    _close(rig, d)
    published = rig.client.post(f"{C}/dossiers/{d}/publish")
    assert published.status_code == 201, published.text
    assert (published.json()["version"], published.json()["status"]) == (3, "supported")
    assert rig.audit.actions[-1] == "dossier_publish"
    rig.as_(REPORTS_VIEWER)
    listed = rig.client.get(f"{C}/published/dossiers").json()["published"]
    assert [(p["dossier_id"], p["version"]) for p in listed] == [(d, 3)]
    read = rig.client.get(f"{C}/published/dossiers/{d}")
    assert (read.status_code, read.json()["version"]) == (200, 3)
    assert rig.client.get(f"{C}/dossiers/{d}").status_code == 403  # the draft is not theirs (R100)
    rig.as_(EDITOR)
    rig.client.post(f"{C}/dossiers/{d}/reopen")
    rig.client.post(f"{C}/dossiers/{d}/gaps", json={"text": "A new gap"})
    assert rig.as_(REPORTS_VIEWER).client.get(f"{C}/published/dossiers/{d}").json()["gaps"] == []
    gone = rig.as_(EDITOR).client.post(f"{C}/dossiers/{d}/publications/3/withdraw", json={"reason": "Superseded."})
    assert gone.status_code == 200 and rig.audit.actions[-1] == "dossier_withdraw"
    assert rig.as_(REPORTS_VIEWER).client.get(f"{C}/published/dossiers").json()["published"] == []
    unpublished = rig.client.get(f"{C}/published/dossiers/{d}")
    assert (unpublished.status_code, unpublished.json()["error"]) == (404, "publication_not_found")


def test_each_published_read_is_audited_by_id(rig: _Rig) -> None:
    """Review M2 (R124): reading Published is audited, as the published packs' reads were (ADR-113 decision 5): the list by the
    count it sent, one publication by its dossier and version, never its words."""
    d = rig.start("Words never audited on a read")
    _close(rig, d)
    rig.client.post(f"{C}/dossiers/{d}/publish")
    rig.audit.records.clear()
    rig.as_(REPORTS_VIEWER)
    assert rig.client.get(f"{C}/published/dossiers").status_code == 200
    assert rig.client.get(f"{C}/published/dossiers/{d}").status_code == 200
    assert rig.audit.actions == ["list_published_dossiers", "read_published_dossier"]
    listed, read = rig.audit.records
    assert listed["result_cardinality"] == 1
    assert (read["resolved_query"], read["result_cardinality"]) == ({"dossier_id": d, "version": 3}, 1)
    assert "never audited" not in repr(rig.audit.records)


def test_publishing_routes_keep_their_levels_rights_and_the_hidden_dossier_missing(rig: _Rig) -> None:
    hidden = rig.start("A source names the supplier", who=CLEARED_EDITOR)
    rig.client.post(f"{C}/dossiers/{hidden}/items", json={"node_id": "node-source", "side": "for"})
    _close(rig, hidden)
    assert rig.client.post(f"{C}/dossiers/{hidden}/publish").status_code == 201
    absent = rig.as_(EDITOR).client.get(f"{C}/dossiers/no-such-dossier").json()
    # Published's read gives its one not-found answer, the same as for no dossier (the F2/C4 review's S2).
    none = rig.client.get(f"{C}/published/dossiers/no-such-dossier").json()
    hidden_read = rig.client.get(f"{C}/published/dossiers/{hidden}")
    assert (hidden_read.status_code, hidden_read.json()) == (404, none)
    for method, path, body in [
        ("POST", f"/dossiers/{hidden}/publish", None),
        ("POST", f"/dossiers/{hidden}/reopen", None),
        ("POST", f"/dossiers/{hidden}/publications/3/withdraw", {"reason": "No"}),
    ]:
        answer = _send(rig.client, method, path, body)
        assert (answer.status_code, answer.json()) == (404, absent), path
    assert rig.client.get(f"{C}/published/dossiers").json()["published"] == []
    rig.as_(VIEWER)
    for path, body in (
        (f"/dossiers/{hidden}/publish", None),
        (f"/dossiers/{hidden}/reopen", None),
        (f"/dossiers/{hidden}/publications/3/withdraw", {"reason": "No"}),  # review S4
    ):
        assert _send(rig.client, "POST", path, body).status_code == 403, path
    rig.as_(STRANGER)
    for path in ("/published/dossiers", f"/published/dossiers/{hidden}"):
        assert _send(rig.client, "GET", path, None).status_code == 404, path


def test_the_published_read_gives_one_answer_for_a_draft_and_for_no_dossier(rig: _Rig) -> None:
    """The F2/C4 clearing review's S2 (rule 3): on Published, a dossier that exists only as a draft, one this reader may not
    read, and no dossier at all are one answer, word for word, so a Reports viewer cannot tell a draft exists. Red before:
    `dossier_not_found` for none, `publication_not_found` for a draft."""
    draft = rig.start()
    rig.as_(REPORTS_VIEWER)
    answers = [rig.client.get(f"{C}/published/dossiers/{d}") for d in (draft, "no-such-dossier")]
    assert [a.status_code for a in answers] == [404, 404]
    assert answers[0].json() == answers[1].json()
    assert answers[0].json()["error"] == "publication_not_found"
