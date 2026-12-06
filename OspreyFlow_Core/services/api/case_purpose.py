"""The case's purpose and its questions (FS5; the owner's ruling R97 of 5 December 2026; the draft
ADR-128 Amendment 7, Decision 1 and the migration), replacing the case brief (`case_brief.py`).

A case has an optional **purpose** (a text) and up to twenty **questions this case should answer**,
each open or answered. They are the brief's priority information requirement and its information
requirements under plainer names. Anyone who may read the case reads them; only its Author changes
them, and each change is a History step and an audit entry (the routes', in `app.py`). Small,
relational and Postgres, like the brief: one row per case, stored with the case, never in the graph.

**Rule 5: only a person marks a question answered, and the answer names its dossiers.** An answer
names one dossier or more (`DossierRequiredError` otherwise). `CasePurposeService.answer` is reached
from one route only, the person's own, and from nothing that talks to a model
(`tests/services/api/test_case_purpose_status.py` walks the source).

**Rule 3: a dossier the reader may not read is not there.** A named dossier is a stored id; the
reader is shown it only with the title its own store gives *this reader* (`DossierTitle`), and
otherwise it is not drawn at all: no title, no placeholder, no count. Naming one the person may not
read is refused in the same words as naming one that does not exist. An answer given again keeps the
dossiers the person may not read, as they were, and does not count them against the ten.

**Rule 2: nothing is cut.** A twenty-first question, a text over 2,000 characters, an empty
question, an answer naming no dossier and one naming more than ten are each refused by name.

**One transition, two stores.** Each change is a pure function from the stored purpose to the next
(`with_*`), applied under a row lock in Postgres (`CasePurposeStore`) and under a lock in memory
(`InMemoryCasePurposes`), so a limit cannot differ between them (rule 15).

**The migration, held until FE11** (the conductor's ruling on the FS5 review, M3, option (b)). No
start runs it, and the brief stays the record while its page is the only one. FE11 runs it once
(`CasePurposeStore.migrate_briefs`) as it removes the brief's writes, with FS2's dossiers, and
follows the draft: one dossier per answered requirement, titled with its text, so no answered
question names no dossier. As written here, it makes each case brief into the case's purpose
(`purpose_from_brief`): the priority the purpose, each requirement a question with
its status, an assessment attached a dossier the answer names (R97 Decision 3: an assessment becomes
a dossier, and FS2 keeps its id), and a trend, pattern or view attached carried aside for FS2, never
dropped. A case that already has a purpose is left alone, so a second run migrates nothing twice.
Until FS2's dossier store lands, a dossier is resolved through the assessments (`app.py`).
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Literal, Protocol

import asyncpg
from pydantic import BaseModel, ConfigDict, Field

from conduit_common.identity import new_id
from schemas.domain import Principal

from .case_brief import AttachmentKind, StoredBrief

#: R97: "at most 20" questions, each "at most 2,000 characters"; the purpose the same.
MAX_QUESTIONS = 20
MAX_TEXT_CHARS = 2000
#: Not in R97: a question is answered by a handful of dossiers. Ten, as the brief's attachments,
#: refused by name and never cut; said in the ready report.
MAX_DOSSIERS = 10

QuestionStatus = Literal["open", "answered"]

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS case_purposes (
    investigation_id TEXT PRIMARY KEY,
    purpose JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);
"""


# --- refusals -------------------------------------------------------------------------------


class CasePurposeError(Exception):
    """A refusal `app.py` answers with `status_code` and
    `{"error": error, "detail": <sentence>}`."""

    status_code = 422
    error = "case_purpose_refused"


class InvalidPurposeTextError(CasePurposeError):
    status_code = 422
    error = "invalid_purpose_text"


class QuestionNotFoundError(CasePurposeError):
    """This case holds no question with that id (another case's included)."""

    status_code = 404
    error = "question_not_found"

    def __init__(self) -> None:
        super().__init__("That question is not in this case.")


class TooManyQuestionsError(CasePurposeError):
    status_code = 409
    error = "too_many_questions"

    def __init__(self) -> None:
        super().__init__(f"A case can hold at most {MAX_QUESTIONS} questions.")


class DossierRequiredError(CasePurposeError):
    status_code = 422
    error = "dossier_required"

    def __init__(self) -> None:
        super().__init__("Name the dossier that answers this question.")


class TooManyDossiersError(CasePurposeError):
    status_code = 409
    error = "too_many_dossiers"

    def __init__(self) -> None:
        super().__init__(f"An answer can name at most {MAX_DOSSIERS} dossiers.")


class DossiersWithOpenError(CasePurposeError):
    status_code = 422
    error = "dossiers_with_open"

    def __init__(self) -> None:
        super().__init__("A question opened again names no dossier.")


class DossierNotFoundError(CasePurposeError):
    """The dossier does not exist, or this person may not read it: one answer for both (rule 3)."""

    status_code = 404
    error = "dossier_not_found"

    def __init__(self) -> None:
        super().__init__("That dossier cannot be named here.")


# --- the stored form ------------------------------------------------------------------------


class StoredQuestion(BaseModel):
    id: str
    text: str
    status: QuestionStatus = "open"
    #: Who marked it answered and when: kept, not sent (the FS5 recheck, S-R1: a re-answer moves
    #: the time, so a sent time would move for a reader whose dossiers did not change).
    answered_by: str | None = None
    answered_at: datetime | None = None
    #: The dossiers the answer names, by id, in the order named.
    dossiers: list[str] = Field(default_factory=list)


class CarriedAttachment(BaseModel):
    """A brief's trend, pattern or view attachment, carried by the migration for FS2 to cite in a
    dossier (R97 Decision 3). Never on the wire."""

    model_config = ConfigDict(frozen=True)

    question_id: str
    kind: AttachmentKind
    id: str


class StoredPurpose(BaseModel):
    investigation_id: str
    purpose: str = ""
    questions: list[StoredQuestion] = Field(default_factory=list)
    carried: list[CarriedAttachment] = Field(default_factory=list)
    updated_by: str | None = None
    updated_at: datetime | None = None


# --- the transitions ------------------------------------------------------------------------


def _clean(text: str, what: str, *, allow_empty: bool = False) -> str:
    cleaned = text.strip()
    if not cleaned and not allow_empty:
        raise InvalidPurposeTextError(f"A {what} cannot be empty.")
    if len(cleaned) > MAX_TEXT_CHARS:
        raise InvalidPurposeTextError(f"A {what} can be at most {MAX_TEXT_CHARS} characters.")
    return cleaned


def _touched(held: StoredPurpose, by: str, now: datetime, **changes: object) -> StoredPurpose:
    return held.model_copy(update={"updated_by": by, "updated_at": now, **changes})


def _one(held: StoredPurpose, question_id: str) -> StoredQuestion:
    for question in held.questions:
        if question.id == question_id:
            return question
    raise QuestionNotFoundError


def _replaced(held: StoredPurpose, changed: StoredQuestion) -> list[StoredQuestion]:
    return [changed if q.id == changed.id else q for q in held.questions]


def with_purpose(held: StoredPurpose, text: str, by: str, now: datetime) -> StoredPurpose:
    """The purpose is optional: an empty text clears it."""
    return _touched(held, by, now, purpose=_clean(text, "purpose", allow_empty=True))


def with_question_added(
    held: StoredPurpose, question_id: str, text: str, by: str, now: datetime
) -> StoredPurpose:
    cleaned = _clean(text, "question")
    if len(held.questions) >= MAX_QUESTIONS:
        raise TooManyQuestionsError
    added = StoredQuestion(id=question_id, text=cleaned)
    return _touched(held, by, now, questions=[*held.questions, added])


def with_question_edited(
    held: StoredPurpose, question_id: str, text: str, by: str, now: datetime
) -> StoredPurpose:
    """New words for a question; its answer, if it has one, stays."""
    changed = _one(held, question_id).model_copy(update={"text": _clean(text, "question")})
    return _touched(held, by, now, questions=_replaced(held, changed))


def without_question(
    held: StoredPurpose, question_id: str, by: str, now: datetime
) -> StoredPurpose:
    """The question goes, with its answer and anything the migration carried for it."""
    _one(held, question_id)
    kept = [q for q in held.questions if q.id != question_id]
    carried = [c for c in held.carried if c.question_id != question_id]
    return _touched(held, by, now, questions=kept, carried=carried)


def named_dossiers(dossiers: list[str]) -> list[str]:
    """The dossiers an answer names, each once, in the order named: one at least
    (`DossierRequiredError`) and ten at most (`TooManyDossiersError`), each refused by name. Decided
    from the request alone, before any dossier is looked up (the FS5 review, S1)."""
    named: list[str] = []
    for dossier in (d.strip() for d in dossiers):
        if dossier and dossier not in named:
            named.append(dossier)
    if not named:
        raise DossierRequiredError
    if len(named) > MAX_DOSSIERS:
        raise TooManyDossiersError
    return named


def with_answer(
    held: StoredPurpose,
    question_id: str,
    dossiers: list[str],
    by: str,
    now: datetime,
    hidden: frozenset[str] = frozenset(),
) -> StoredPurpose:
    """Rule 5: a person marks the question answered, naming its dossiers. `hidden` is what that
    person may not read among the dossiers the question already names: those stay, first and as
    they were, and are not counted against the ten (rule 3); what the person names replaces the
    rest."""
    current = _one(held, question_id)
    named = named_dossiers(dossiers)
    kept = [d for d in current.dossiers if d in hidden]
    changed = current.model_copy(
        update={
            "status": "answered",
            "answered_by": by,
            "answered_at": now,
            "dossiers": kept + [d for d in named if d not in kept],
        }
    )
    return _touched(held, by, now, questions=_replaced(held, changed))


def with_reopened(
    held: StoredPurpose,
    question_id: str,
    by: str,
    now: datetime,
    hidden: frozenset[str] = frozenset(),
) -> StoredPurpose:
    """Open again (the FS5 review, S2): the dossiers its person may read go; one they may not read
    stays, as a re-answer keeps it, so the question stays answered for whoever may read that one.
    With none left it is open: the answer, its person and its time go."""
    current = _one(held, question_id)
    kept = [d for d in current.dossiers if d in hidden]
    if kept:
        changed = current.model_copy(update={"dossiers": kept})
    else:
        changed = current.model_copy(
            update={"status": "open", "answered_by": None, "answered_at": None, "dossiers": []}
        )
    return _touched(held, by, now, questions=_replaced(held, changed))


def purpose_from_brief(brief: StoredBrief) -> StoredPurpose:
    """The migration's one step (R97): the brief's priority the purpose, each requirement a question
    with its id, text and status, an assessment attached a dossier the answer names, and every
    other attachment carried for FS2."""
    questions: list[StoredQuestion] = []
    carried: list[CarriedAttachment] = []
    for requirement in brief.requirements:
        dossiers = [a.id for a in requirement.attachments if a.kind == "assessment"]
        carried += [
            CarriedAttachment(question_id=requirement.id, kind=a.kind, id=a.id)
            for a in requirement.attachments
            if a.kind != "assessment"
        ]
        questions.append(
            StoredQuestion(
                id=requirement.id,
                text=requirement.text,
                status=requirement.status,
                answered_by=requirement.answered_by,
                answered_at=requirement.answered_at,
                dossiers=dossiers,
            )
        )
    return StoredPurpose(
        investigation_id=brief.investigation_id,
        purpose=brief.priority,
        questions=questions,
        carried=carried,
        updated_by=brief.updated_by,
        updated_at=brief.updated_at,
    )


# --- storage --------------------------------------------------------------------------------

Change = Callable[[StoredPurpose], StoredPurpose]
AsyncChange = Callable[[StoredPurpose], Awaitable[StoredPurpose]]


class CasePurposeStorage(Protocol):
    async def get(self, investigation_id: str) -> StoredPurpose:
        """The case's purpose, an empty one for a case that has none. Writes nothing."""
        ...

    async def update(self, investigation_id: str, change: Change) -> StoredPurpose:
        """Applies `change` as one step nothing else interleaves with, stores what it returns and
        returns it. A refusal raised by `change` stores nothing."""
        ...

    async def update_async(self, investigation_id: str, change: AsyncChange) -> StoredPurpose:
        """`update` for a change that looks something up against the very purpose it changes."""
        ...


class InMemoryCasePurposes:
    """What `CasePurposeStore` does, minus the database: the same transitions, and one lock per
    case held across the change, as the row lock is, so twenty holds here too (rule 15)."""

    def __init__(self) -> None:
        self.rows: dict[str, StoredPurpose] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    async def get(self, investigation_id: str) -> StoredPurpose:
        return self.rows.get(investigation_id) or StoredPurpose(investigation_id=investigation_id)

    async def update(self, investigation_id: str, change: Change) -> StoredPurpose:
        async def apply(held: StoredPurpose) -> StoredPurpose:
            return change(held)

        return await self.update_async(investigation_id, apply)

    async def update_async(self, investigation_id: str, change: AsyncChange) -> StoredPurpose:
        async with self._locks.setdefault(investigation_id, asyncio.Lock()):
            changed = await change(await self.get(investigation_id))
            self.rows[investigation_id] = changed
            return changed


class CasePurposeStore:
    """Postgres. One row per case; a change locks that row for its length."""

    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> CasePurposeStore:
        """Makes the table; migrates nothing (the FS5 review, M3: `migrate_briefs` is FE11's)."""
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5)
        async with pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(97097)")
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def migrate_briefs(self) -> int:
        """Each brief of a case with no purpose yet becomes its purpose; how many were made. Run by
        nothing at start: FE11 runs it once, as it removes the brief's writes, with FS2's dossiers
        (the conductor's ruling on the FS5 review, M3). Until then the brief is the record."""
        async with self._pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(97097)")
            if await conn.fetchval("SELECT to_regclass('case_briefs')") is None:
                return 0
            return await _migrate_briefs(conn)

    async def close(self) -> None:
        await self._pool.close()

    async def get(self, investigation_id: str) -> StoredPurpose:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT purpose FROM case_purposes WHERE investigation_id = $1", investigation_id
            )
        if row is None:
            return StoredPurpose(investigation_id=investigation_id)
        return StoredPurpose.model_validate_json(row["purpose"])

    async def update(self, investigation_id: str, change: Change) -> StoredPurpose:
        async def apply(held: StoredPurpose) -> StoredPurpose:
            return change(held)

        return await self.update_async(investigation_id, apply)

    async def update_async(self, investigation_id: str, change: AsyncChange) -> StoredPurpose:
        empty = StoredPurpose(investigation_id=investigation_id)
        async with self._pool.acquire() as conn, conn.transaction():
            await conn.execute(
                "INSERT INTO case_purposes (investigation_id, purpose, updated_at) "
                "VALUES ($1, $2, $3) ON CONFLICT (investigation_id) DO NOTHING",
                investigation_id,
                empty.model_dump_json(),
                datetime.now(UTC),
            )
            row = await conn.fetchrow(
                "SELECT purpose FROM case_purposes WHERE investigation_id = $1 FOR UPDATE",
                investigation_id,
            )
            assert row is not None
            changed = await change(StoredPurpose.model_validate_json(row["purpose"]))
            await conn.execute(
                "UPDATE case_purposes SET purpose = $2, updated_at = $3 "
                "WHERE investigation_id = $1",
                investigation_id,
                changed.model_dump_json(),
                datetime.now(UTC),
            )
        return changed


async def _migrate_briefs(conn: asyncpg.Connection) -> int:
    """Each brief of a case with no purpose yet becomes its purpose; a case with one is left alone.
    Run under the store's advisory lock, inside its transaction. How many were made."""
    rows = await conn.fetch(
        "SELECT b.brief FROM case_briefs b "
        "WHERE NOT EXISTS "
        "(SELECT 1 FROM case_purposes p WHERE p.investigation_id = b.investigation_id)"
    )
    count = 0
    for row in rows:
        made = purpose_from_brief(StoredBrief.model_validate_json(row["brief"]))
        written = await conn.fetchval(
            "INSERT INTO case_purposes (investigation_id, purpose, updated_at) "
            "VALUES ($1, $2, $3) ON CONFLICT (investigation_id) DO NOTHING "
            "RETURNING investigation_id",
            made.investigation_id,
            made.model_dump_json(),
            datetime.now(UTC),
        )
        count += written is not None
    return count


# --- the wire form --------------------------------------------------------------------------


class CaseQuestionDossier(BaseModel):
    id: str
    title: str


class CaseQuestion(BaseModel):
    """No who and no when: the person who answered and the time are kept, not sent. The status is
    per reader (the FS5 review, M1): `answered` only to a reader who may read at least one of the
    dossiers it names; to any other it is `open`, exactly as a question never answered, since an
    answer always names a dossier and an empty list would tell of a hidden one. No time (the FS5
    recheck, S-R1): a re-answer that adds a dossier one reader may not read moves it, and that
    reader would see it move with nothing else changed."""

    id: str
    text: str
    status: QuestionStatus
    dossiers: list[CaseQuestionDossier] = Field(default_factory=list)


class CasePurpose(BaseModel):
    """What the Glass reads. No count and no last-changed time: each would let a reader notice a
    dossier they may not read (rule 3). Nor a question's time of answer (the FS5 recheck, S-R1)."""

    purpose: str = ""
    questions: list[CaseQuestion] = Field(default_factory=list)


class PurposeTextBody(BaseModel):
    """The purpose, or a question's words. `extra="forbid"`: a status sent with words is refused
    (rule 5), not ignored."""

    model_config = ConfigDict(extra="forbid")

    text: str


class QuestionStatusBody(BaseModel):
    """Rule 5's one body: *answered* names its dossiers; *open* names none."""

    model_config = ConfigDict(extra="forbid")

    status: QuestionStatus
    #: No list cap here (the FS5 review, S1): the service refuses an eleventh dossier by name, after
    #: a dossier named twice is counted once.
    dossiers: list[str] = Field(default_factory=list)


# --- the service ----------------------------------------------------------------------------

#: `(case id, dossier id, the reader) -> its title, or None when it does not exist, is not this
#: case's, or this reader may not read it`. Built in `app.py` over the dossiers' own store and its
#: own access rule; nothing here judges who may read a dossier.
DossierTitle = Callable[[str, str, Principal], Awaitable[str | None]]


def check_new(purpose: str, questions: list[str]) -> None:
    """New case's two optional fields, checked whole before the case is made: the refusal a write
    would give, raised with nothing written."""
    held = with_purpose(StoredPurpose(investigation_id=""), purpose, "", _EPOCH)
    for n, text in enumerate(questions):
        held = with_question_added(held, str(n), text, "", _EPOCH)


_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


class CasePurposeService:
    def __init__(
        self,
        store: CasePurposeStorage,
        dossier_title: DossierTitle,
        *,
        new_id: Callable[[], str] = new_id,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._store = store
        self._dossier_title = dossier_title
        self._new_id = new_id
        self._now = now

    async def _view(self, held: StoredPurpose, reader: Principal) -> CasePurpose:
        """The purpose as `reader` may read it: a dossier with no title for them is not there. One
        look-up per distinct dossier, however often it is named."""
        titles: dict[str, str | None] = {}
        questions: list[CaseQuestion] = []
        for question in held.questions:
            shown: list[CaseQuestionDossier] = []
            for dossier in question.dossiers:
                if dossier not in titles:
                    titles[dossier] = await self._dossier_title(
                        held.investigation_id, dossier, reader
                    )
                title = titles[dossier]
                if title is not None:
                    shown.append(CaseQuestionDossier(id=dossier, title=title))
            answered = question.status == "answered" and bool(shown)
            questions.append(
                CaseQuestion(
                    id=question.id,
                    text=question.text,
                    status="answered" if answered else "open",
                    dossiers=shown,
                )
            )
        return CasePurpose(purpose=held.purpose, questions=questions)

    async def _change(
        self, investigation_id: str, reader: Principal, change: Change
    ) -> CasePurpose:
        return await self._view(await self._store.update(investigation_id, change), reader)

    async def read(self, investigation_id: str, reader: Principal) -> CasePurpose:
        return await self._view(await self._store.get(investigation_id), reader)

    async def set_purpose(
        self, investigation_id: str, principal: Principal, text: str
    ) -> CasePurpose:
        now = self._now()
        return await self._change(
            investigation_id, principal, lambda p: with_purpose(p, text, principal.id, now)
        )

    async def add_question(
        self, investigation_id: str, principal: Principal, text: str
    ) -> CasePurpose:
        question_id, now = self._new_id(), self._now()
        return await self._change(
            investigation_id,
            principal,
            lambda p: with_question_added(p, question_id, text, principal.id, now),
        )

    async def edit_question(
        self, investigation_id: str, question_id: str, principal: Principal, text: str
    ) -> CasePurpose:
        now = self._now()
        return await self._change(
            investigation_id,
            principal,
            lambda p: with_question_edited(p, question_id, text, principal.id, now),
        )

    async def remove_question(
        self, investigation_id: str, question_id: str, principal: Principal
    ) -> CasePurpose:
        now = self._now()
        return await self._change(
            investigation_id,
            principal,
            lambda p: without_question(p, question_id, principal.id, now),
        )

    async def answer(
        self, investigation_id: str, question_id: str, principal: Principal, dossiers: list[str]
    ) -> CasePurpose:
        """Rule 5: a person's, and only a person's, request to the status route reaches here
        (`test_case_purpose_status.py`). Each dossier named must be one this person may read in
        this case; one they may not is refused as one that does not exist (rule 3)."""
        _one(await self._store.get(investigation_id), question_id)
        for dossier in named_dossiers(dossiers):
            if await self._dossier_title(investigation_id, dossier, principal) is None:
                raise DossierNotFoundError
        now = self._now()

        async def change(locked: StoredPurpose) -> StoredPurpose:
            # Which named dossiers this person may not read is decided against the row the lock
            # holds, so one named by another person meanwhile is kept, not dropped.
            hidden = await self._hidden_from(investigation_id, locked, question_id, principal)
            return with_answer(locked, question_id, dossiers, principal.id, now, hidden)

        held = await self._store.update_async(investigation_id, change)
        return await self._view(held, principal)

    async def _hidden_from(
        self, investigation_id: str, held: StoredPurpose, question_id: str, reader: Principal
    ) -> frozenset[str]:
        """The dossiers `held`'s question names that `reader` may not read, looked up once each."""
        hidden: set[str] = set()
        for dossier in _one(held, question_id).dossiers:
            if await self._dossier_title(investigation_id, dossier, reader) is None:
                hidden.add(dossier)
        return frozenset(hidden)

    async def reopen(
        self, investigation_id: str, question_id: str, principal: Principal
    ) -> CasePurpose:
        """Open again what this person may read of the answer (S2): a dossier they may not read is
        kept, decided against the row the lock holds."""
        now = self._now()

        async def change(locked: StoredPurpose) -> StoredPurpose:
            hidden = await self._hidden_from(investigation_id, locked, question_id, principal)
            return with_reopened(locked, question_id, principal.id, now, hidden)

        _one(await self._store.get(investigation_id), question_id)
        held = await self._store.update_async(investigation_id, change)
        return await self._view(held, principal)

    def _whole(
        self, held: StoredPurpose, by: str, purpose: str, questions: list[str]
    ) -> StoredPurpose:
        now = self._now()
        written = with_purpose(held, purpose, by, now)
        for text in questions:
            written = with_question_added(written, self._new_id(), text, by, now)
        return written

    async def start(
        self, investigation_id: str, principal: Principal, purpose: str, questions: list[str]
    ) -> CasePurpose:
        """New case's write, in one step: the purpose and every question, all open, or nothing."""
        return await self._change(
            investigation_id, principal, lambda p: self._whole(p, principal.id, purpose, questions)
        )

    async def seed_if_empty(
        self, investigation_id: str, principal: Principal, purpose: str, questions: list[str]
    ) -> bool:
        """The demo seed's write (R97 Decision 4), as the account its own grant makes Author: the
        whole purpose in one step when the case holds none, and nothing when it holds any (an
        Author's own words are never overwritten; a second seed writes nothing). Every question is
        written open: this sets no status (rule 5). No route reaches it."""
        written = False

        def change(held: StoredPurpose) -> StoredPurpose:
            nonlocal written
            if held.purpose or held.questions:
                return held
            written = True
            return self._whole(held, principal.id, purpose, questions)

        await self._store.update(investigation_id, change)
        return written
