"""The case purpose store's contract (FS5; the owner's ruling R97 of 5 December 2026; the draft
ADR-128 Amendment 7, Decision 1 and the migration; rule 1: this suite before either store), run
against the in-memory store and the Postgres store alike, with the transitions both apply.

Each invariant and the case that fails without it:
- a case with no purpose reads as an empty one (`test_a_case_with_none_reads_as_an_empty_one`);
- the purpose, the questions, a question's status, who answered it and when, and its dossiers
  round-trip (`test_a_purpose_round_trips`);
- a refusal inside a change stores nothing (`test_a_refused_change_stores_nothing`), and cases do
  not share (`test_cases_do_not_share`);
- twenty questions at most, held when requests arrive together, in either store
  (`test_the_twenty_hold_when_requests_arrive_together`);
- a text over 2,000 characters, an empty question, a twenty-first question, an answer naming no
  dossier and one naming more than ten are each refused by name, never cut (rule 2)
  (`test_each_limit_is_refused_by_name`);
- marking answered names the dossiers and records the person; reopening clears both
  (`test_an_answer_names_its_dossiers_and_its_person`);
- a dossier the person answering may not read is kept as it was, and not counted against them (rule
  3) (`test_an_answer_keeps_the_dossiers_the_person_cannot_read`);
- a brief becomes a purpose: the priority the purpose, each requirement a question with its status,
  an assessment attached the dossier it names, the other attachments carried for FS2
  (`test_a_brief_becomes_a_purpose`);
- (Postgres) a start migrates nothing (the FS5 review, M3: FE11 runs the migration once, as it
  removes the brief's writes); run, the migration takes each brief once, and a case that already
  has a purpose is left alone (`test_the_briefs_already_held_are_migrated_once`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator
from datetime import UTC, datetime

import asyncpg
import pytest
from services.api.case_brief import (
    CaseBriefStore,
    StoredAttachment,
    StoredBrief,
    StoredRequirement,
    with_attachment,
    with_priority,
    with_requirement_added,
    with_status,
)
from services.api.case_purpose import (
    MAX_DOSSIERS,
    MAX_QUESTIONS,
    MAX_TEXT_CHARS,
    CarriedAttachment,
    CasePurposeStorage,
    CasePurposeStore,
    DossierRequiredError,
    InMemoryCasePurposes,
    InvalidPurposeTextError,
    QuestionNotFoundError,
    StoredPurpose,
    StoredQuestion,
    TooManyDossiersError,
    TooManyQuestionsError,
    purpose_from_brief,
    with_answer,
    with_purpose,
    with_question_added,
    with_question_edited,
    with_reopened,
    without_question,
)
from services.api.config import PostgresConfig

from conduit_common.identity import new_id

NOW = datetime(2026, 12, 6, 9, 0, tzinfo=UTC)
AUTHOR, OTHER = "acct-author", "acct-other"


@contextlib.asynccontextmanager
async def _schema() -> AsyncIterator[str]:
    """A Postgres schema of its own, dropped after."""
    base = PostgresConfig.from_env().dsn
    schema = f"purpose_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.store)])
async def store(request: pytest.FixtureRequest) -> AsyncIterator[CasePurposeStorage]:
    if request.param == "memory":
        yield InMemoryCasePurposes()
        return
    async with _schema() as url:
        made = await CasePurposeStore.connect(url)
        try:
            yield made
        finally:
            await made.close()


async def _add(store: CasePurposeStorage, case: str, text: str) -> str:
    question_id = new_id()
    await store.update(case, lambda p: with_question_added(p, question_id, text, AUTHOR, NOW))
    return question_id


async def test_a_case_with_none_reads_as_an_empty_one(store: CasePurposeStorage) -> None:
    case = new_id()
    assert await store.get(case) == StoredPurpose(investigation_id=case)


async def test_a_purpose_round_trips(store: CasePurposeStorage) -> None:
    case = new_id()
    await store.update(
        case, lambda p: with_purpose(p, "  Who moves the money through the wharf?  ", AUTHOR, NOW)
    )
    first = await _add(store, case, "Who orchestrates the deliveries?")
    second = await _add(store, case, "Where and when are they made?")
    await store.update(case, lambda p: with_answer(p, second, ["d-1", "d-2"], OTHER, NOW))

    read = await store.get(case)
    assert read.purpose == "Who moves the money through the wharf?"
    assert [(q.id, q.text, q.status) for q in read.questions] == [
        (first, "Who orchestrates the deliveries?", "open"),
        (second, "Where and when are they made?", "answered"),
    ]
    answered = read.questions[1]
    assert (answered.answered_by, answered.answered_at, answered.dossiers) == (
        OTHER,
        NOW,
        ["d-1", "d-2"],
    )
    assert (read.updated_by, read.updated_at) == (OTHER, NOW)


async def test_a_refused_change_stores_nothing(store: CasePurposeStorage) -> None:
    case = new_id()
    kept = await _add(store, case, "Who orchestrates?")
    with pytest.raises(InvalidPurposeTextError):
        await store.update(
            case, lambda p: with_question_edited(p, kept, "x" * (MAX_TEXT_CHARS + 1), AUTHOR, NOW)
        )
    with pytest.raises(QuestionNotFoundError):
        await store.update(case, lambda p: with_answer(p, "no-such-question", ["d-1"], AUTHOR, NOW))
    assert [(q.id, q.text, q.status) for q in (await store.get(case)).questions] == [
        (kept, "Who orchestrates?", "open")
    ]


async def test_cases_do_not_share(store: CasePurposeStorage) -> None:
    one, two = new_id(), new_id()
    await store.update(one, lambda p: with_purpose(p, "The first case's purpose", AUTHOR, NOW))
    question = await _add(store, one, "Only the first case's question")
    assert await store.get(two) == StoredPurpose(investigation_id=two)
    with pytest.raises(QuestionNotFoundError):
        await store.update(two, lambda p: with_answer(p, question, ["d-1"], AUTHOR, NOW))


async def test_the_twenty_hold_when_requests_arrive_together(store: CasePurposeStorage) -> None:
    case = new_id()

    async def add(n: int) -> bool:
        question_id = new_id()

        async def change(p: StoredPurpose) -> StoredPurpose:
            await asyncio.sleep(
                0
            )  # a lookup inside the step, as an answer's readability check makes
            return with_question_added(p, question_id, f"Question {n}", AUTHOR, NOW)

        try:
            await store.update_async(case, change)
        except TooManyQuestionsError:
            return False
        return True

    results = await asyncio.gather(*(add(n) for n in range(MAX_QUESTIONS + 5)))
    assert results.count(True) == MAX_QUESTIONS
    assert len((await store.get(case)).questions) == MAX_QUESTIONS


def _purpose(*questions: StoredQuestion) -> StoredPurpose:
    return StoredPurpose(investigation_id="c-1", questions=list(questions))


def test_each_limit_is_refused_by_name() -> None:
    empty = _purpose()
    assert with_purpose(empty, "x" * MAX_TEXT_CHARS, AUTHOR, NOW).purpose == "x" * MAX_TEXT_CHARS
    assert (
        with_purpose(empty, "   ", AUTHOR, NOW).purpose == ""
    )  # the purpose is optional: an empty one clears it
    with pytest.raises(InvalidPurposeTextError, match="2000 characters"):
        with_purpose(empty, "x" * (MAX_TEXT_CHARS + 1), AUTHOR, NOW)
    with pytest.raises(InvalidPurposeTextError, match="cannot be empty"):
        with_question_added(empty, "q-1", "  ", AUTHOR, NOW)
    with pytest.raises(InvalidPurposeTextError, match="2000 characters"):
        with_question_added(empty, "q-1", "x" * (MAX_TEXT_CHARS + 1), AUTHOR, NOW)
    full = _purpose(*(StoredQuestion(id=f"q-{n}", text=f"Q{n}") for n in range(MAX_QUESTIONS)))
    with pytest.raises(TooManyQuestionsError, match=f"at most {MAX_QUESTIONS} questions"):
        with_question_added(full, "q-new", "One more", AUTHOR, NOW)
    one = _purpose(StoredQuestion(id="q-1", text="Who?"))
    with pytest.raises(DossierRequiredError, match="dossier"):
        with_answer(one, "q-1", [], AUTHOR, NOW)
    with pytest.raises(DossierRequiredError, match="dossier"):
        with_answer(one, "q-1", ["  "], AUTHOR, NOW)
    many = [f"d-{n}" for n in range(MAX_DOSSIERS + 1)]
    with pytest.raises(TooManyDossiersError, match=f"at most {MAX_DOSSIERS} dossiers"):
        with_answer(one, "q-1", many, AUTHOR, NOW)
    assert (
        len(with_answer(one, "q-1", many[:MAX_DOSSIERS], AUTHOR, NOW).questions[0].dossiers)
        == MAX_DOSSIERS
    )
    # A dossier named twice is named once: the limit counts dossiers, not words in the request.
    assert with_answer(one, "q-1", ["d-1", "d-1"], AUTHOR, NOW).questions[0].dossiers == ["d-1"]
    with pytest.raises(QuestionNotFoundError):
        without_question(one, "q-2", AUTHOR, NOW)


def test_an_answer_names_its_dossiers_and_its_person() -> None:
    one = _purpose(StoredQuestion(id="q-1", text="Who?"))
    answered = with_answer(one, "q-1", ["d-1"], OTHER, NOW).questions[0]
    assert (answered.status, answered.answered_by, answered.answered_at, answered.dossiers) == (
        "answered",
        OTHER,
        NOW,
        ["d-1"],
    )
    reopened = with_reopened(_purpose(answered), "q-1", AUTHOR, NOW).questions[0]
    assert (reopened.status, reopened.answered_by, reopened.answered_at, reopened.dossiers) == (
        "open",
        None,
        None,
        [],
    )
    # Editing a question's words keeps its answer; removing it removes it.
    edited = with_question_edited(
        _purpose(answered), "q-1", "Who, exactly?", AUTHOR, NOW
    ).questions[0]
    assert (edited.text, edited.status, edited.dossiers) == ("Who, exactly?", "answered", ["d-1"])
    assert without_question(_purpose(answered), "q-1", AUTHOR, NOW).questions == []


def test_an_answer_keeps_the_dossiers_the_person_cannot_read() -> None:
    held = StoredQuestion(
        id="q-1",
        text="Who?",
        status="answered",
        answered_by=OTHER,
        answered_at=NOW,
        dossiers=["d-hidden", "d-seen"],
    )
    later = datetime(2026, 12, 7, tzinfo=UTC)
    # The person answering again cannot read d-hidden: it stays, first, as it was; what they name
    # replaces what they can see.
    again = with_answer(
        _purpose(held), "q-1", ["d-new"], AUTHOR, later, hidden=frozenset({"d-hidden"})
    ).questions[0]
    assert again.dossiers == ["d-hidden", "d-new"]
    # The ten count what they can see: ten of their own beside a hidden one is not refused.
    ten = [f"d-{n}" for n in range(MAX_DOSSIERS)]
    assert len(
        with_answer(_purpose(held), "q-1", ten, AUTHOR, later, hidden=frozenset({"d-hidden"}))
        .questions[0]
        .dossiers
    ) == (MAX_DOSSIERS + 1)


def test_a_brief_becomes_a_purpose() -> None:
    answered_at = datetime(2026, 11, 2, tzinfo=UTC)
    brief = StoredBrief(
        investigation_id="c-1",
        priority="Who is orchestrating the deliveries?",
        requirements=[
            StoredRequirement(
                id="r-1", text="Who?", attachments=[StoredAttachment(kind="trend", id="t-1")]
            ),
            StoredRequirement(
                id="r-2",
                text="Where?",
                status="answered",
                answered_by="acct-analyst",
                answered_at=answered_at,
                attachments=[
                    StoredAttachment(kind="assessment", id="j-1"),
                    StoredAttachment(kind="pattern", id="p-1"),
                    StoredAttachment(kind="view", id="c-9"),
                ],
            ),
        ],
        updated_by="acct-analyst",
        updated_at=answered_at,
    )
    made = purpose_from_brief(brief)
    assert made.purpose == "Who is orchestrating the deliveries?"
    assert [
        (q.id, q.text, q.status, q.answered_by, q.answered_at, q.dossiers) for q in made.questions
    ] == [
        ("r-1", "Who?", "open", None, None, []),
        ("r-2", "Where?", "answered", "acct-analyst", answered_at, ["j-1"]),
    ]
    assert made.carried == [
        CarriedAttachment(question_id="r-1", kind="trend", id="t-1"),
        CarriedAttachment(question_id="r-2", kind="pattern", id="p-1"),
        CarriedAttachment(question_id="r-2", kind="view", id="c-9"),
    ]
    assert (made.updated_by, made.updated_at) == ("acct-analyst", answered_at)
    # Removing a question drops what was carried for it: nothing is left for FS2 to cite in a
    # dossier with no question.
    assert without_question(made, "r-1", AUTHOR, NOW).carried == made.carried[1:]


@pytest.mark.store
async def test_the_briefs_already_held_are_migrated_once() -> None:
    async with _schema() as url:
        briefs = await CaseBriefStore.connect(url)
        try:
            await briefs.update(
                "c-brief", lambda b: with_priority(b, "Who is orchestrating?", AUTHOR, NOW)
            )
            await briefs.update(
                "c-brief", lambda b: with_requirement_added(b, "r-1", "Who?", AUTHOR, NOW)
            )
            await briefs.update("c-brief", lambda b: with_status(b, "r-1", "answered", OTHER, NOW))
            await briefs.update(
                "c-brief",
                lambda b: with_attachment(
                    b, "r-1", StoredAttachment(kind="assessment", id="j-1"), AUTHOR, NOW
                ),
            )
            await briefs.update(
                "c-own", lambda b: with_priority(b, "The brief's words", AUTHOR, NOW)
            )
        finally:
            await briefs.close()
        # A start migrates nothing (the FS5 review, M3, the conductor's option (b)): the brief stays
        # the record until FE11 runs the migration once, as it removes the brief's writes.
        store = await CasePurposeStore.connect(url)
        try:
            assert await store.get("c-brief") == StoredPurpose(investigation_id="c-brief")
            # c-own has its purpose before the migration runs: it is left alone.
            await store.update(
                "c-own", lambda p: with_purpose(p, "The purpose's own words", AUTHOR, NOW)
            )
            assert await store.migrate_briefs() == 1
            migrated = await store.get("c-brief")
            assert migrated.purpose == "Who is orchestrating?"
            assert [(q.id, q.status, q.answered_by, q.dossiers) for q in migrated.questions] == [
                ("r-1", "answered", OTHER, ["j-1"])
            ]
            assert (await store.get("c-own")).purpose == "The purpose's own words"
            # The Author changes it after the migration: run again, it migrates nothing twice.
            await store.update("c-brief", lambda p: with_purpose(p, "Changed since", AUTHOR, NOW))
            assert await store.migrate_briefs() == 0
            assert (await store.get("c-brief")).purpose == "Changed since"
        finally:
            await store.close()
