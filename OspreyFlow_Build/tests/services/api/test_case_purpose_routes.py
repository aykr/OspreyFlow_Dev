"""The case purpose's routes (FS5; R97; the draft ADR-128 Amendment 7, Decision 1). Fakes behind
`app.dependency_overrides`, as the brief's route tests (`test_case_brief_routes.py`, whose rig this
reuses): who may call each route (read at Viewer, every change at Author with `work_cases`), what
each change writes to the audit stream and the History, and each refusal on the wire. The
service's own rules are `test_case_purpose.py`; the store's, `test_case_purpose_store.py`.

Each invariant and the case that fails without it:
- a Viewer reads the purpose and questions (`test_a_viewer_reads_the_purpose`);
- a reader without `investigate` (a Reports viewer, a Viewer of the case by R90) is refused the
  read by the right, whatever their level, and nothing of the purpose is sent (R100, R103; ADR-112
  Amendment 10; rule 4) (`test_a_reader_without_investigate_is_refused_the_purpose`);
- an Editor's or a Viewer's change is refused 403, audited as a denial, nothing written
  (`test_a_non_author_cannot_change_the_purpose_and_nothing_is_written`);
- someone with no level gets the missing case's 404, word for word, on every route (rule 4)
  (`test_someone_with_no_level_gets_the_missing_cases_404`, `..._cannot_read_it_either`);
- an Author without `work_cases` is refused by the right
  (`test_an_author_without_work_cases_is_refused_on_every_change`);
- each change is audited by id, never by text, and is one History step with its fixed label
  (`test_each_change_is_audited_by_id_and_is_one_history_step`);
- the limits and rule 5 on the wire: a 21st question, an answer naming no dossier, a status sent
  with words, are each refused in words (`test_the_limits_and_rule_5_are_refused_in_words`);
- an answer naming a dossier the person may not read is the missing dossier's 404, and the reader
  is shown only the dossiers they may read (rule 3)
  (`test_an_answer_names_only_what_its_person_may_read`);
- New case takes an optional purpose and questions, checked whole before the case is made
  (`test_new_case_writes_its_purpose_and_questions_or_makes_no_case`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator
from itertools import count
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_audit,
    get_case_purpose,
    get_history,
    get_investigations,
    get_principal,
    get_valkey,
    get_working_set,
)
from services.api.case_purpose import MAX_QUESTIONS, CasePurposeService, InMemoryCasePurposes
from services.api.history_labels import PURPOSE_EDITED

from schemas.domain import Principal

from .test_case_brief_routes import (
    AUTHOR,
    AUTHOR_WITHOUT_THE_RIGHT,
    EDITOR,
    STRANGER,
    VIEWER,
    _Audit,
    _History,
    _LevelAware,
    _Valkey,
    _Working,
)

C = "/v1/investigations/inv-1"


class _Dossiers:
    """The dossiers' stand-in: one that does not exist and one this reader may not read both answer
    None, as the real resolver does (rule 15)."""

    def __init__(self) -> None:
        self.readers: dict[str, tuple[str, set[str]]] = {}

    def allow(self, dossier: str, title: str, *who: Principal) -> None:
        self.readers[dossier] = (title, {p.id for p in who})

    async def title(self, case_id: str, dossier_id: str, reader: Principal) -> str | None:
        found = self.readers.get(dossier_id)
        if case_id != "inv-1" or found is None or reader.id not in found[1]:
            return None
        return found[0]


class _Rig:
    def __init__(self) -> None:
        self.audit = _Audit()
        self.history = _History()
        self.dossiers = _Dossiers()
        self.store = InMemoryCasePurposes()
        ids = count(1)
        self.service = CasePurposeService(
            self.store, self.dossiers.title, new_id=lambda: f"q-{next(ids)}"
        )
        self.principal = AUTHOR
        self.client = TestClient(app, raise_server_exceptions=False)
        app.dependency_overrides[get_investigations] = lambda: _LevelAware()
        app.dependency_overrides[get_principal] = lambda: self.principal
        app.dependency_overrides[get_audit] = lambda: self.audit
        app.dependency_overrides[get_history] = lambda: self.history
        app.dependency_overrides[get_working_set] = lambda: _Working()
        app.dependency_overrides[get_valkey] = lambda: _Valkey()
        app.dependency_overrides[get_case_purpose] = lambda: self.service

    def as_(self, principal: Principal) -> _Rig:
        self.principal = principal
        return self


@pytest.fixture
def rig() -> Iterator[_Rig]:
    made = _Rig()
    try:
        yield made
    finally:
        app.dependency_overrides.clear()


#: Every route that changes the purpose: (method, path under the case, body). Each is Author's.
WRITES = [
    ("PUT", "/purpose", {"text": "A purpose"}),
    ("POST", "/purpose/questions", {"text": "A question"}),
    ("PUT", "/purpose/questions/q-1", {"text": "Changed"}),
    ("DELETE", "/purpose/questions/q-1", None),
    ("PUT", "/purpose/questions/q-1/status", {"status": "answered", "dossiers": ["d-1"]}),
]


def _send(client: TestClient, method: str, path: str, body: object, case: str = C) -> Any:
    return client.request(method, f"{case}{path}", json=body)


def _custom_case_worker() -> Principal:
    """Someone given, through Admin > Menu, a custom role holding `work_cases` without `investigate`, as the Conduit resolves them
    (`custom_roles.expand`). Author of the case, as AUTHOR is (same id). No built-in role holds `work_cases` without `investigate`."""
    from services.api.custom_roles import expand

    from schemas.rights import Right, rights_for

    worker = expand(AUTHOR.model_copy(update={"roles": ["role:case-worker"]}), {"case-worker": [Right.WORK_CASES]})
    held = rights_for(worker.roles)
    assert Right.WORK_CASES in held and Right.INVESTIGATE not in held
    return worker


def test_a_case_worker_who_may_not_investigate_is_refused_every_purpose_write_and_shown_no_hypothesis(rig: _Rig) -> None:
    """The F2/C4 third review's S2 (an access leak; R162(3); rule 3): each purpose write answered with `CasePurpose`, which carries the
    answering dossiers' hypotheses, on `work_cases` alone, where the purpose is read with `investigate`. Each write now asks
    `investigate` too: 403 `right_required` naming it, nothing written, no hypothesis. Red before: the purpose's write answered 200
    with "The courier's route"."""
    rig.dossiers.allow("d-1", "The courier's route", AUTHOR)
    question = _one_question(rig)
    answered = rig.as_(AUTHOR).client.put(f"{C}/purpose/questions/{question}/status", json={"status": "answered", "dossiers": ["d-1"]})
    assert answered.status_code == 200, answered.text
    before = rig.as_(AUTHOR).client.get(f"{C}/purpose").json()
    rig.as_(_custom_case_worker())
    for method, path, body in WRITES:
        answer = _send(rig.client, method, path.replace("q-1", question), body)
        assert (path, answer.status_code, answer.json()) == (path, 403, {"detail": {"error": "right_required", "right": "investigate"}})
        assert "courier" not in answer.text
    assert rig.as_(AUTHOR).client.get(f"{C}/purpose").json() == before


def _one_question(rig: _Rig) -> str:
    made = rig.as_(AUTHOR).client.post(f"{C}/purpose/questions", json={"text": "Who orchestrates?"})
    assert made.status_code == 201, made.text
    rig.audit.records.clear()
    rig.history.steps.clear()
    return str(made.json()["questions"][-1]["id"])


def test_a_viewer_reads_the_purpose(rig: _Rig) -> None:
    rig.as_(AUTHOR).client.put(f"{C}/purpose", json={"text": "Who moves the money?"})
    rig.as_(AUTHOR).client.post(f"{C}/purpose/questions", json={"text": "Who orchestrates?"})
    read = rig.as_(VIEWER).client.get(f"{C}/purpose")
    assert read.status_code == 200, read.text
    assert read.json() == {
        "purpose": "Who moves the money?",
        "questions": [
            {"id": "q-1", "text": "Who orchestrates?", "status": "open", "dossiers": []},
        ],
    }  # fmt: skip
    assert rig.as_(EDITOR).client.get(f"{C}/purpose").status_code == 200


#: A Reports viewer (R90: `read_cases`, no `investigate`) at each level the rig gives by id.
REPORTS_VIEWERS = [
    Principal(id=p.id, clearance="OFFICIAL", org_unit="unit-1", roles=["reports_viewer"])
    for p in (VIEWER, EDITOR, AUTHOR)
]


@pytest.mark.parametrize("reader", REPORTS_VIEWERS, ids=["viewer", "editor", "author"])
def test_a_reader_without_investigate_is_refused_the_purpose(rig: _Rig, reader: Principal) -> None:
    """R100 and R103 (ADR-112 Amendment 10): the case's reads ask `investigate`, which a Reports
    viewer does not hold. The purpose names the case's questions and the dossiers that answer them,
    so it is refused by the right, as the brief's read is, and no part of it is sent (rule 4)."""
    rig.as_(AUTHOR).client.put(f"{C}/purpose", json={"text": "Who moves the money?"})
    rig.as_(AUTHOR).client.post(f"{C}/purpose/questions", json={"text": "Who orchestrates?"})
    read = rig.as_(reader).client.get(f"{C}/purpose")
    assert read.status_code == 403, read.text
    assert read.json() == {"detail": {"error": "right_required", "right": "investigate"}}
    assert "Who" not in read.text


@pytest.mark.parametrize(("method", "path", "body"), WRITES)
@pytest.mark.parametrize("who", [EDITOR, VIEWER], ids=["editor", "viewer"])
def test_a_non_author_cannot_change_the_purpose_and_nothing_is_written(
    rig: _Rig, method: str, path: str, body: object, who: Principal
) -> None:
    rig.dossiers.allow("d-1", "The courier's route", AUTHOR, EDITOR, VIEWER)
    _one_question(rig)
    before = rig.store.rows["inv-1"].model_dump_json()
    answer = _send(rig.as_(who).client, method, path, body)
    assert answer.status_code == 403, answer.text
    assert rig.store.rows["inv-1"].model_dump_json() == before
    assert rig.history.steps == []
    assert rig.audit.actions == ["access_denied"]


@pytest.mark.parametrize(("method", "path", "body"), WRITES)
def test_someone_with_no_level_gets_the_missing_cases_404(
    rig: _Rig, method: str, path: str, body: object
) -> None:
    rig.dossiers.allow("d-1", "The courier's route", AUTHOR, STRANGER)
    shown = _send(rig.as_(STRANGER).client, method, path, body)
    elsewhere = _send(rig.client, method, path, body, case="/v1/investigations/no-such-case")
    assert shown.status_code == elsewhere.status_code == 404
    assert shown.json() == elsewhere.json()
    assert rig.store.rows == {}
    assert rig.history.steps == []


def test_someone_with_no_level_cannot_read_it_either(rig: _Rig) -> None:
    rig.as_(AUTHOR).client.put(f"{C}/purpose", json={"text": "Secret purpose"})
    shown = rig.as_(STRANGER).client.get(f"{C}/purpose")
    elsewhere = rig.client.get("/v1/investigations/no-such-case/purpose")
    assert shown.status_code == elsewhere.status_code == 404
    assert shown.json() == elsewhere.json()
    assert "Secret purpose" not in shown.text


@pytest.mark.parametrize(("method", "path", "body"), WRITES)
def test_an_author_without_work_cases_is_refused_on_every_change(
    rig: _Rig, method: str, path: str, body: object
) -> None:
    answer = _send(rig.as_(AUTHOR_WITHOUT_THE_RIGHT).client, method, path, body)
    assert answer.status_code == 403, answer.text
    assert answer.json()["detail"] == {"error": "right_required", "right": "work_cases"}
    assert rig.store.rows == {}


def test_each_change_is_audited_by_id_and_is_one_history_step(rig: _Rig) -> None:
    rig.dossiers.allow("d-1", "The courier's route", AUTHOR)
    question = _one_question(rig)
    steps = [
        ("PUT", "/purpose", {"text": "A purpose no audit may hold"}, "case_purpose_set"),
        ("PUT", f"/purpose/questions/{question}", {"text": "Words no audit may hold"}, "case_question_edit"),
        ("PUT", f"/purpose/questions/{question}/status", {"status": "answered", "dossiers": ["d-1"]},
         "case_question_answered"),
        ("PUT", f"/purpose/questions/{question}/status", {"status": "open"}, "case_question_reopened"),
        ("DELETE", f"/purpose/questions/{question}", None, "case_question_remove"),
        ("POST", "/purpose/questions", {"text": "Another"}, "case_question_add"),
    ]  # fmt: skip
    #: The FS5 review, M1: answering and opening again name dossiers a reader may not read, so,
    #: as the brief's attach and detach, they are audited and are no History step every reader sees.
    no_step = {"case_question_answered", "case_question_reopened"}
    for method, path, body, action in steps:
        rig.audit.records.clear()
        rig.history.steps.clear()
        answer = _send(rig.as_(AUTHOR).client, method, path, body)
        assert answer.status_code in (200, 201), (path, answer.text)
        assert rig.audit.actions == [action], path
        assert "no audit may hold" not in repr(rig.audit.records)
        if action in no_step:
            assert rig.history.steps == [], path
            continue
        (step,) = rig.history.steps
        assert step["label"] == PURPOSE_EDITED and step["nodes"] == [] and step["edges"] == []


def test_the_limits_and_rule_5_are_refused_in_words(rig: _Rig) -> None:
    client = rig.as_(AUTHOR).client
    for n in range(MAX_QUESTIONS):
        assert client.post(f"{C}/purpose/questions", json={"text": f"Q{n}"}).status_code == 201
    over = client.post(f"{C}/purpose/questions", json={"text": "One more"})
    assert (over.status_code, over.json()["error"]) == (409, "too_many_questions")
    assert f"at most {MAX_QUESTIONS} questions" in over.json()["detail"]
    named_none = client.put(f"{C}/purpose/questions/q-1/status", json={"status": "answered"})
    assert (named_none.status_code, named_none.json()["error"]) == (422, "dossier_required")
    # S1: an eleventh dossier is refused by name, as the service says it; one named eleven times is
    # one dossier.
    eleven = client.put(f"{C}/purpose/questions/q-1/status",
                        json={"status": "answered", "dossiers": [f"d-{n}" for n in range(11)]})  # fmt: skip
    assert (eleven.status_code, eleven.json()["error"]) == (409, "too_many_dossiers")
    rig.dossiers.allow("d-1", "One", AUTHOR)
    once = client.put(f"{C}/purpose/questions/q-1/status",
                      json={"status": "answered", "dossiers": ["d-1"] * 11})  # fmt: skip
    assert once.status_code == 200, once.text
    # S3: a reopening that names dossiers is refused in the purpose's one shape.
    named = client.put(f"{C}/purpose/questions/q-1/status", json={"status": "open", "dossiers": ["d"]})
    assert (named.status_code, named.json()["error"]) == (422, "dossiers_with_open")
    assert "names no dossier" in named.json()["detail"]
    # Rule 5: words never carry a status, and a reopening names no dossier.
    smuggled = client.put(f"{C}/purpose/questions/q-1", json={"text": "x", "status": "answered"})
    assert smuggled.status_code == 422
    long = client.put(f"{C}/purpose", json={"text": "x" * 2001})
    assert (long.status_code, long.json()["error"]) == (422, "invalid_purpose_text")
    assert all(q.status == "open" for q in rig.store.rows["inv-1"].questions[1:])


def test_an_answer_names_only_what_its_person_may_read(rig: _Rig) -> None:
    rig.dossiers.allow("d-open", "The courier's route", AUTHOR, VIEWER)
    rig.dossiers.allow("d-secret", "The source's account", AUTHOR)
    question = _one_question(rig)
    client = rig.as_(AUTHOR).client
    hidden = rig.dossiers.readers.pop("d-secret")
    refused = client.put(f"{C}/purpose/questions/{question}/status",
                         json={"status": "answered", "dossiers": ["d-secret"]})  # fmt: skip
    missing = client.put(f"{C}/purpose/questions/{question}/status",
                         json={"status": "answered", "dossiers": ["d-none"]})  # fmt: skip
    assert refused.status_code == missing.status_code == 404
    assert refused.json() == missing.json()
    rig.dossiers.readers["d-secret"] = hidden
    done = client.put(f"{C}/purpose/questions/{question}/status",
                      json={"status": "answered", "dossiers": ["d-secret", "d-open"]})  # fmt: skip
    assert done.status_code == 200, done.text
    seen = rig.as_(VIEWER).client.get(f"{C}/purpose").json()["questions"][0]
    assert seen["status"] == "answered"
    assert seen["dossiers"] == [{"id": "d-open", "title": "The courier's route"}]


def test_new_case_writes_its_purpose_and_questions_or_makes_no_case(
    rig: _Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    from services.api import app as app_module

    made: list[str] = []

    async def create(principal: Principal, **kwargs: Any) -> Any:
        from datetime import UTC, datetime

        from services.api.investigations import Investigation

        made.append(principal.id)
        return Investigation(id="inv-new", name="A case", created_at=datetime.now(UTC),
                             created_by=principal.id, owning_unit="unit-1")  # fmt: skip

    class _Investigations(_LevelAware):
        pass

    holder = _Investigations()
    holder.create = create  # type: ignore[attr-defined]
    app.dependency_overrides[get_investigations] = lambda: holder

    class _Datasets:
        async def list_for(self, principal: Principal) -> list[Any]:
            from types import SimpleNamespace

            return [SimpleNamespace(id="ds-1")]

        async def set_for_case(self, *args: Any, **kwargs: Any) -> None:
            return None

    class _Models:
        async def live(self, dataset_id: str) -> None:
            return None

    async def derived(investigation: Any, *args: Any) -> Any:
        return investigation

    app.dependency_overrides[app_module.get_datasets] = lambda: _Datasets()
    app.dependency_overrides[app_module.get_target_models] = lambda: _Models()
    monkeypatch.setattr(app_module, "with_derived_packs", derived)
    client = rig.as_(AUTHOR).client
    too_many = client.post("/v1/investigations", json={
        "name": "A case", "dataset_ids": ["ds-1"], "purpose": "Why",
        "questions": [f"Q{n}" for n in range(MAX_QUESTIONS + 1)]})  # fmt: skip
    assert (too_many.status_code, too_many.json()["error"]) == (409, "too_many_questions")
    assert made == []
    created = client.post("/v1/investigations", json={
        "name": "A case", "dataset_ids": ["ds-1"], "purpose": "Who moves the money?",
        "questions": ["Who?", "Where?"]})  # fmt: skip
    assert created.status_code == 201, created.text
    held = rig.store.rows["inv-new"]
    assert (held.purpose, [q.text for q in held.questions]) == (
        "Who moves the money?",
        ["Who?", "Where?"],
    )
    plain = client.post("/v1/investigations", json={"name": "B", "dataset_ids": ["ds-1"]})
    assert plain.status_code == 201, plain.text
