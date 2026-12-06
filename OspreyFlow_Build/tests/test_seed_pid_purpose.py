"""The Prison Intelligence seed's purpose step (R97; the draft ADR-128 Amendment 7, Decision 4):
"The seed writes the case's purpose and four questions (from the script's chapter 1, one per
clause), in place of the brief, as the account its own grant makes Author. Amendment 4's checks
apply to that account unchanged."

Pure: the step is run over the in-memory purpose store (`case_purpose.InMemoryCasePurposes`) and a
level-aware stand-in for the case store. What needs the live stack (the same step against Postgres,
as the account the seed grants Author) is the owner's run of the seed.
"""

from __future__ import annotations

from typing import Any

import pytest
from scripts import seed_pid
from services.api.case_purpose import MAX_TEXT_CHARS, CasePurposeService, InMemoryCasePurposes
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    InvestigationNotFoundError,
)

from schemas.domain import Principal

AUTHOR = Principal(id="osprey-demo-engineer", clearance="OFFICIAL", org_unit="verify")
EDITOR = Principal(id="an-editor", clearance="OFFICIAL", org_unit="verify")
CASE = "case-pid"


class _Cases:
    """Applies a level as the real store does: none is not-found, too low is insufficient."""

    def __init__(self, held: dict[str, AccessLevel]) -> None:
        self.held = held

    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: AccessLevel
    ) -> Any:
        level = self.held.get(principal.id)
        if investigation_id != CASE or level is None:
            raise InvestigationNotFoundError(investigation_id)
        if level.rank < need.rank:
            raise InsufficientAccessError(need.value)
        return object()


async def _no_dossier(case_id: str, dossier_id: str, reader: Principal) -> str | None:
    return None


def _service() -> tuple[CasePurposeService, InMemoryCasePurposes]:
    store = InMemoryCasePurposes()
    return CasePurposeService(store, _no_dossier), store


# --- what the purpose says ----------------------------------------------------------------------


def test_the_purpose_is_the_scripts_sentence_and_the_questions_are_its_four_clauses() -> None:
    """One question per clause, in the script's order, each a question the case answers."""
    clauses = (
        ("orchestrat", "throw-over"),
        ("where", "when", "packages"),
        ("how", "organised"),
        ("disrupt",),
    )
    assert len(seed_pid.QUESTIONS) == 4
    for text, words in zip(seed_pid.QUESTIONS, clauses, strict=True):
        assert all(w in text.lower() for w in words), (text, words)
        assert text.endswith("?")
    purpose = seed_pid.PURPOSE.lower()
    for words in clauses:
        assert all(w in purpose for w in words), (seed_pid.PURPOSE, words)


def test_every_text_is_within_the_limit_and_spelt_in_british_english() -> None:
    for text in (seed_pid.PURPOSE, *seed_pid.QUESTIONS):
        assert 0 < len(text) <= MAX_TEXT_CHARS
        assert "organized" not in text.lower() and "organization" not in text.lower()


# --- the step -------------------------------------------------------------------------------


async def test_the_step_writes_the_purpose_and_the_four_questions_open_as_the_author() -> None:
    service, store = _service()
    summary = await seed_pid.seed_purpose(service, CASE, AUTHOR)
    stored = store.rows[CASE]
    assert stored.purpose == seed_pid.PURPOSE
    assert [q.text for q in stored.questions] == list(seed_pid.QUESTIONS)
    assert all(q.status == "open" for q in stored.questions), "the seed marks nothing answered"
    assert all(q.dossiers == [] for q in stored.questions)
    assert stored.updated_by == AUTHOR.id
    assert summary.written is True and summary.questions == 4 and summary.ok


async def test_a_second_run_adds_nothing_and_says_the_purpose_was_left_alone() -> None:
    service, store = _service()
    await seed_pid.seed_purpose(service, CASE, AUTHOR)
    first = store.rows[CASE].model_dump_json()
    again = await seed_pid.seed_purpose(service, CASE, AUTHOR)
    assert store.rows[CASE].model_dump_json() == first
    assert again.written is False and again.ok and again.questions == 4


async def test_an_authors_own_purpose_is_left_alone_even_when_it_differs() -> None:
    service, store = _service()
    await service.set_purpose(CASE, AUTHOR, "Our own purpose")
    await service.add_question(CASE, AUTHOR, "Our own question?")
    before = store.rows[CASE].model_dump_json()
    summary = await seed_pid.seed_purpose(service, CASE, AUTHOR)
    assert store.rows[CASE].model_dump_json() == before
    assert summary.written is False and summary.ok


# --- as the case's author -------------------------------------------------------------------


async def test_the_step_is_taken_only_by_the_cases_author() -> None:
    await seed_pid.require_author(_Cases({AUTHOR.id: AccessLevel.AUTHOR}), CASE, AUTHOR)


@pytest.mark.parametrize(
    ("held", "who"),
    [
        ({"an-editor": AccessLevel.EDITOR}, EDITOR),
        ({"an-editor": AccessLevel.VIEWER}, EDITOR),
        ({}, EDITOR),
    ],
    ids=["editor", "viewer", "no level"],
)
async def test_a_persona_who_is_not_the_author_is_refused_by_name_before_anything_is_written(
    held: dict[str, AccessLevel], who: Principal
) -> None:
    """The purpose is the Author's to write. A seed run with an account that is not the case's Author
    (the case was made by someone else, `--investigation-scope` named another) stops with a refusal
    saying so, rather than writing through the store as someone with no standing."""
    with pytest.raises(seed_pid.SeedRefusal) as refused:
        await seed_pid.require_author(_Cases(held), CASE, who)
    assert who.id in str(refused.value) and "Author" in str(refused.value)


# --- who writes it on a real deployment (ADR-128 Amendment 4, kept by Amendment 7) -----------------------------------

#: The grants `seed_internal` passes, by ADR-113 decision 8: the admin authors the case and the data
#: engineer, who runs the seed, edits it.
ADMIN_SUB = "sub-demo-admin"
ENGINEER_SUB = "sub-demo-engineer"
PACK_GRANTS = [
    f"{ADMIN_SUB}=author",
    "sub-demo-analyst=editor",
    f"{ENGINEER_SUB}=editor",
    "sub-demo-report-viewer=viewer",
]
PACK_LEVELS = {
    ADMIN_SUB: AccessLevel.AUTHOR,
    "sub-demo-analyst": AccessLevel.EDITOR,
    ENGINEER_SUB: AccessLevel.EDITOR,
    "sub-demo-report-viewer": AccessLevel.VIEWER,
}


async def test_under_the_packs_grants_the_purpose_is_written_as_the_account_granted_author() -> None:
    """Found installing the pack on the owner's deployment: the seed runs as the engineer, whom the
    pack makes an Editor, so the step refused and the install stopped (ADR-128 Amendment 4). The
    purpose is written as the account the seed's own grants make Author, which passes the check."""
    engineer = seed_pid.engineer("verify", ENGINEER_SUB)
    author = seed_pid.purpose_author(PACK_GRANTS, engineer)
    assert author.id == ADMIN_SUB
    assert author.roles == []
    await seed_pid.require_author(_Cases(PACK_LEVELS), CASE, author)
    with pytest.raises(seed_pid.SeedRefusal):
        await seed_pid.require_author(_Cases(PACK_LEVELS), CASE, engineer)


def test_with_no_author_granted_the_seeder_who_made_the_case_writes_it() -> None:
    """A seed with no grants (the local stack, no identity provider) makes the case as the seeder,
    who is its Author."""
    engineer = seed_pid.engineer("verify")
    assert seed_pid.purpose_author([f"{ENGINEER_SUB}=editor"], engineer) == engineer


def test_two_accounts_granted_author_are_refused_by_name_rather_than_one_guessed() -> None:
    with pytest.raises(seed_pid.SeedRefusal) as refused:
        seed_pid.purpose_author(["a=author", "b=author"], seed_pid.engineer("verify"))
    assert "a" in str(refused.value) and "b" in str(refused.value)


def test_a_refusal_of_the_purpose_is_one_the_seed_prints_by_name() -> None:
    assert seed_pid.SeedRefusal in seed_pid.REFUSALS


# --- what it prints -------------------------------------------------------------------------


def test_the_lines_say_what_was_written_and_what_was_left_alone() -> None:
    written = seed_pid.purpose_lines(
        seed_pid.PurposeSummary(written=True, questions=4, ok=True), AUTHOR.id
    )
    left = seed_pid.purpose_lines(
        seed_pid.PurposeSummary(written=False, questions=4, ok=True), AUTHOR.id
    )
    assert written[0] == f"case purpose: the purpose and 4 questions written, as {AUTHOR.id}, all open"
    assert any("left alone" in line for line in left)
    assert not any("FAILED" in line for line in written + left)


def test_a_purpose_that_is_not_there_fails_its_check_and_the_seeds_exit() -> None:
    summary = seed_pid.PurposeSummary(written=False, questions=0, ok=False)
    lines = seed_pid.purpose_lines(summary, AUTHOR.id)
    assert any("check FAILED" in line for line in lines)
    assert seed_pid.exit_code(files_ok=True, pictures_ok=True, demo_ok=True, purpose_ok=False) == 1
    assert seed_pid.exit_code(files_ok=True, pictures_ok=True, demo_ok=True, purpose_ok=True) == 0
    assert seed_pid.exit_code(files_ok=True, pictures_ok=True, demo_ok=True) == 0


async def test_the_summary_is_read_back_from_the_store_and_not_assumed() -> None:
    """A step that reports 'written' must have read the purpose back: with a store that silently
    drops the write the check fails, as the seed's pictures and inferred links' checks do."""

    class Forgetful:
        async def seed_if_empty(self, *args: Any) -> bool:
            return True

        async def read(self, investigation_id: str, principal: Principal) -> Any:
            from services.api.case_purpose import CasePurpose

            return CasePurpose()

    summary = await seed_pid.seed_purpose(Forgetful(), CASE, AUTHOR)  # type: ignore[arg-type]
    assert summary.written is True
    assert summary.ok is False and summary.questions == 0
