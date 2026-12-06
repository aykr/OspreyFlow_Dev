"""The case purpose service (FS5; R97; the draft ADR-128 Amendment 7, Decisions 1 and 4), on the
in-memory store with a dossier stand-in that refuses as the real store refuses (rule 15): a dossier
that does not exist and one this reader may not read both answer None.

Each invariant and the case that fails without it:
- a dossier the reader may not read is not shown: no title, no placeholder, no count, the answer
  equal to one for a question that never named it (rule 3)
  (`test_a_dossier_the_reader_may_not_read_is_not_there`);
- naming a dossier one may not read is refused in the words for one that does not exist, and
  stores nothing (`test_naming_a_hidden_dossier_is_refused_as_a_missing_one`);
- an answer given again keeps the dossiers its person may not read and does not show them
  (`test_an_answer_again_keeps_what_its_person_cannot_read`);
- what is read is decided on every read: a dossier no longer readable drops out at once
  (`test_a_dossier_no_longer_readable_drops_out_at_once`);
- a re-answer that adds a dossier a reader may not read changes nothing that reader reads, its
  time included (the FS5 recheck, S-R1)
  (`test_a_re_answer_naming_a_hidden_dossier_changes_nothing_another_reader_reads`);
- the wire form carries no count, no who, no last-changed time and no time of answer
  (`test_the_wire_form_says_nothing_more`);
- a new case's purpose and questions are checked whole before the case is made, then written whole
  (`test_a_new_cases_purpose_is_checked_whole_then_written_whole`);
- the seed writes once, never over a purpose an Author wrote, every question open (rule 5)
  (`test_the_seed_writes_once_and_every_question_open`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from datetime import UTC, datetime
from itertools import count

import pytest
from services.api.case_purpose import (
    MAX_QUESTIONS,
    MAX_TEXT_CHARS,
    CasePurpose,
    CasePurposeService,
    CaseQuestion,
    DossierNotFoundError,
    InMemoryCasePurposes,
    InvalidPurposeTextError,
    TooManyQuestionsError,
    check_new,
)

from schemas.domain import Principal

CASE = "c-wharf"
NOW = datetime(2026, 12, 6, 9, 0, tzinfo=UTC)
ANNA = Principal(id="anna", clearance="SECRET", org_unit="unit-1", roles=["analyst"])
BEN = Principal(id="ben", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])


class Dossiers:
    """The dossier store's stand-in: who may read which dossier of which case, and its title. One
    that does not exist and one this reader may not read both answer None, as the real one does."""

    def __init__(self) -> None:
        self.readers: dict[tuple[str, str], tuple[str, set[str]]] = {}

    def allow(self, dossier: str, title: str, *who: Principal, case: str = CASE) -> None:
        self.readers[(case, dossier)] = (title, {p.id for p in who})

    def revoke(self, dossier: str, case: str = CASE) -> None:
        title, _ = self.readers[(case, dossier)]
        self.readers[(case, dossier)] = (title, set())

    async def title(self, case_id: str, dossier_id: str, reader: Principal) -> str | None:
        found = self.readers.get((case_id, dossier_id))
        if found is None or reader.id not in found[1]:
            return None
        return found[0]


@pytest.fixture
def dossiers() -> Dossiers:
    return Dossiers()


@pytest.fixture
def store() -> InMemoryCasePurposes:
    return InMemoryCasePurposes()


@pytest.fixture
def service(store: InMemoryCasePurposes, dossiers: Dossiers) -> CasePurposeService:
    ids = count(1)
    return CasePurposeService(
        store, dossiers.title, new_id=lambda: f"q-{next(ids)}", now=lambda: NOW
    )


async def test_a_dossier_the_reader_may_not_read_is_not_there(
    service: CasePurposeService, dossiers: Dossiers
) -> None:
    dossiers.allow("d-open", "The courier's route", ANNA, BEN)
    dossiers.allow("d-secret", "The source's account", ANNA)
    await service.add_question(CASE, ANNA, "Who orchestrates?")
    await service.add_question(CASE, ANNA, "Where?")
    await service.answer(CASE, "q-1", ANNA, ["d-secret", "d-open"])
    await service.answer(CASE, "q-2", ANNA, ["d-open"])
    for_anna = await service.read(CASE, ANNA)
    assert [[(d.id, d.title) for d in q.dossiers] for q in for_anna.questions] == [
        [("d-secret", "The source's account"), ("d-open", "The courier's route")],
        [("d-open", "The courier's route")],
    ]
    for_ben = await service.read(CASE, BEN)
    assert [[d.id for d in q.dossiers] for q in for_ben.questions] == [["d-open"], ["d-open"]]
    # Ben's answer for q-1 is the one he would read had d-secret never been named.
    assert for_ben.questions[0].model_dump(exclude={"id", "text"}) == for_ben.questions[
        1
    ].model_dump(exclude={"id", "text"})


async def test_a_question_answered_only_by_hidden_dossiers_reads_as_open(
    service: CasePurposeService, dossiers: Dossiers
) -> None:
    """The FS5 review, M1 (the conductor's option (a), "the status is per reader"): an answer names
    at least one dossier, so `answered` with no dossier would tell a reader a hidden one exists. To
    a reader who may read none of a question's dossiers it is open, with no time, exactly as a
    question never answered."""
    dossiers.allow("d-secret", "The source's account", ANNA)
    await service.add_question(CASE, ANNA, "Who orchestrates?")
    await service.add_question(CASE, ANNA, "Never answered")
    await service.answer(CASE, "q-1", ANNA, ["d-secret"])
    for_ben = await service.read(CASE, BEN)
    assert for_ben.questions[0].model_dump(exclude={"id", "text"}) == for_ben.questions[
        1
    ].model_dump(exclude={"id", "text"})
    assert for_ben.questions[0].status == "open"
    # Anna, who may read it, reads it answered.
    assert (await service.read(CASE, ANNA)).questions[0].status == "answered"


async def test_a_re_answer_naming_a_hidden_dossier_changes_nothing_another_reader_reads(
    store: InMemoryCasePurposes, dossiers: Dossiers
) -> None:
    """The FS5 recheck, S-R1: a re-answer moves the time it was answered. Were that time on the
    wire, Ben would see it move when Anna adds a dossier he may not read, his dossier list
    unchanged. So the time is kept, not sent, and his read before and after is the same, with a
    clock that moves between the two answers."""
    ticks = count(0)
    ids = count(1)
    service = CasePurposeService(
        store,
        dossiers.title,
        new_id=lambda: f"q-{next(ids)}",
        now=lambda: NOW.replace(minute=next(ticks)),
    )
    dossiers.allow("d-open", "The courier's route", ANNA, BEN)
    dossiers.allow("d-secret", "The source's account", ANNA)
    await service.add_question(CASE, ANNA, "Who orchestrates?")
    await service.answer(CASE, "q-1", ANNA, ["d-open"])
    before = (await service.read(CASE, BEN)).model_dump(mode="json")
    first = (await store.get(CASE)).questions[0].answered_at
    await service.answer(CASE, "q-1", ANNA, ["d-open", "d-secret"])
    # The time kept moved (the clock is not still), so an equal read below is not by accident.
    assert (await store.get(CASE)).questions[0].answered_at != first
    assert (await service.read(CASE, BEN)).model_dump(mode="json") == before


async def test_a_reopening_keeps_what_its_person_cannot_read(
    service: CasePurposeService, dossiers: Dossiers, store: InMemoryCasePurposes
) -> None:
    """The FS5 review, S2: opening a question again drops only the dossiers its person may read;
    one they may not stays, and the question stays answered for whoever may read it."""
    dossiers.allow("d-secret", "The source's account", ANNA)
    dossiers.allow("d-open", "The courier's route", ANNA, BEN)
    await service.add_question(CASE, ANNA, "Who orchestrates?")
    await service.answer(CASE, "q-1", ANNA, ["d-secret", "d-open"])
    shown = await service.reopen(CASE, "q-1", BEN)
    assert (shown.questions[0].status, shown.questions[0].dossiers) == ("open", [])
    held = (await store.get(CASE)).questions[0]
    assert (held.status, held.dossiers) == ("answered", ["d-secret"])
    assert (await service.read(CASE, ANNA)).questions[0].status == "answered"
    # Opened by one who may read every dossier: open for all.
    await service.reopen(CASE, "q-1", ANNA)
    assert (await store.get(CASE)).questions[0].status == "open"


async def test_naming_a_hidden_dossier_is_refused_as_a_missing_one(
    service: CasePurposeService, dossiers: Dossiers, store: InMemoryCasePurposes
) -> None:
    dossiers.allow("d-secret", "The source's account", ANNA)
    await service.add_question(CASE, ANNA, "Who orchestrates?")
    with pytest.raises(DossierNotFoundError) as hidden:
        await service.answer(CASE, "q-1", BEN, ["d-secret"])
    with pytest.raises(DossierNotFoundError) as missing:
        await service.answer(CASE, "q-1", BEN, ["d-none"])
    assert str(hidden.value) == str(missing.value) == "That dossier cannot be named here."
    assert (await store.get(CASE)).questions[0].status == "open"
    # Another case's dossier is not this case's.
    dossiers.allow("d-elsewhere", "Another case's", ANNA, case="c-other")
    with pytest.raises(DossierNotFoundError):
        await service.answer(CASE, "q-1", ANNA, ["d-elsewhere"])


async def test_an_answer_again_keeps_what_its_person_cannot_read(
    service: CasePurposeService, dossiers: Dossiers, store: InMemoryCasePurposes
) -> None:
    dossiers.allow("d-secret", "The source's account", ANNA)
    dossiers.allow("d-ben", "Ben's dossier", ANNA, BEN)
    await service.add_question(CASE, ANNA, "Who orchestrates?")
    await service.answer(CASE, "q-1", ANNA, ["d-secret"])
    shown = await service.answer(CASE, "q-1", BEN, ["d-ben"])
    assert [d.id for d in shown.questions[0].dossiers] == ["d-ben"]
    assert (await store.get(CASE)).questions[0].dossiers == ["d-secret", "d-ben"]
    assert (await store.get(CASE)).questions[0].answered_by == "ben"


async def test_a_dossier_no_longer_readable_drops_out_at_once(
    service: CasePurposeService, dossiers: Dossiers
) -> None:
    dossiers.allow("d-open", "The courier's route", ANNA, BEN)
    await service.add_question(CASE, ANNA, "Who orchestrates?")
    await service.answer(CASE, "q-1", ANNA, ["d-open"])
    dossiers.revoke("d-open")
    assert (await service.read(CASE, BEN)).questions[0].dossiers == []


def test_the_wire_form_says_nothing_more() -> None:
    assert set(CasePurpose.model_fields) == {"purpose", "questions"}
    assert set(CaseQuestion.model_fields) == {"id", "text", "status", "dossiers"}


async def test_a_new_cases_purpose_is_checked_whole_then_written_whole(
    service: CasePurposeService, store: InMemoryCasePurposes
) -> None:
    with pytest.raises(TooManyQuestionsError):
        check_new("Why", [f"Q{n}" for n in range(MAX_QUESTIONS + 1)])
    with pytest.raises(InvalidPurposeTextError):
        check_new("x" * (MAX_TEXT_CHARS + 1), [])
    with pytest.raises(InvalidPurposeTextError):
        check_new("Why", ["Who?", "  "])
    check_new("", [])  # both are optional
    made = await service.start(CASE, ANNA, "Who moves the money?", ["Who?", "Where?"])
    assert (made.purpose, [q.text for q in made.questions]) == (
        "Who moves the money?",
        ["Who?", "Where?"],
    )
    assert {q.status for q in made.questions} == {"open"}
    assert (await store.get(CASE)).updated_by == "anna"


async def test_the_seed_writes_once_and_every_question_open(
    service: CasePurposeService, store: InMemoryCasePurposes
) -> None:
    assert await service.seed_if_empty(CASE, ANNA, "The seed's purpose", ["One?", "Two?"])
    assert not await service.seed_if_empty(CASE, ANNA, "Again", ["Three?"])
    held = await store.get(CASE)
    assert (held.purpose, [(q.text, q.status) for q in held.questions]) == (
        "The seed's purpose",
        [("One?", "open"), ("Two?", "open")],
    )
    # A purpose an Author wrote is never overwritten, nor is a question list with no purpose.
    await service.set_purpose("c-own", ANNA, "")
    await service.add_question("c-own", ANNA, "The Author's own")
    assert not await service.seed_if_empty("c-own", ANNA, "The seed's", ["One?"])
    assert [q.text for q in (await store.get("c-own")).questions] == ["The Author's own"]
