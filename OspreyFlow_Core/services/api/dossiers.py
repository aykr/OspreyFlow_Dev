"""A case's dossiers (FS2; the owner's rulings R96 and R97 of 5 December 2026; the draft ADR-128
Amendment 7, Decisions 2 and 3): the store, the transitions both stores apply, and the rule that
decides who reads a dossier.

A dossier is an analyst's **hypothesis**: the items that bear on it, for and against, each with a
comment; the other dossiers it cites, each pinned to a version; its gaps; and a conclusion with a
word from the UK probability yardstick. It is Working, then closed as Supported or Not supported. It
belongs to its case and never goes to the dataset: small, relational and Postgres, like the case's
purpose, never in the graph.

**Every change is a version.** A change is a pure function from the content held to the next
(`with_*`), applied under one lock per case (an advisory lock in Postgres, an `asyncio.Lock` in
memory, so a limit or a loop check cannot differ between them: rule 15), and stored as a new
version; nothing is overwritten. An earlier version comes back only as a new one (`restore`). A
closed dossier is read-only: every change and every restore is refused (`DossierClosedError`).

**A citation of a dossier is pinned to a version, and never a loop** (Decision 2). Moving a pin is
its own change ("Use version N"), so nothing changes silently. A dossier cannot cite itself, nor one
that cites it at any depth: from the version cited, every dossier reached through the versions its
citations pin, or through what any of them cites now, must not be the citing one
(`_reaches`). The check runs inside the change, under the case's lock, so two citations made
together cannot close a loop between them.

**Rule 3: who reads a dossier, decided in the store's query.** A dossier is readable only when every
item it has cited, in any of its versions, rests on handlings the reader may view
(`DossierStore.readable_ids`, `viewable_handlings_sql`). That is ADR-046's hide-in-full rule carried
over from the assessments R96 folds in: a dossier's words (its hypothesis, comments, gaps and
conclusion) are written about what it cites, so a reader not shown all of it is shown none of it,
and since nothing is overwritten an earlier version counts too. A dossier cited inside one the
reader reads is left out entirely when the reader may not read it (R97: no title, placeholder or
count): `DossierService`, with the graph read as the reader as its second line.

**Assessments become dossiers and keep their ids** (R97 Decision 3; the FS5 notes for FS2), since
FS5's questions name assessments' ids as their dossiers: `content_from_judgement` and `fold`, which
makes each once and never again.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Sequence
from datetime import datetime
from typing import Literal, Protocol

import asyncpg
from pydantic import BaseModel, Field

from conduit_common.identity import new_id
from ontology.errors import HandlingSchemeError
from ontology.handling import HandlingScheme, principal_may_view
from schemas.domain import Handling, Judgement, Principal

from .handling_sql import viewable_handlings_sql

#: A hypothesis, a comment or a gap: R97's limit for the case's own words.
MAX_TEXT_CHARS = 2000
#: A conclusion is longer than a hypothesis. Not in R97; refused by name, never cut.
MAX_CONCLUSION_CHARS = 10000

DossierStatus = Literal["working", "supported", "not_supported"]
ClosedStatus = Literal["supported", "not_supported"]
Side = Literal["for", "against"]
EntryKind = Literal["item", "dossier", "result"]

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS dossiers (
    id TEXT PRIMARY KEY,
    investigation_id TEXT NOT NULL,
    started_by TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    folded BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS dossiers_investigation_id_idx ON dossiers (investigation_id);
CREATE TABLE IF NOT EXISTS dossier_versions (
    dossier_id TEXT NOT NULL REFERENCES dossiers (id),
    version INTEGER NOT NULL,
    made_by TEXT NOT NULL,
    made_at TIMESTAMPTZ NOT NULL,
    restored_from INTEGER,
    content JSONB NOT NULL,
    PRIMARY KEY (dossier_id, version)
);
CREATE TABLE IF NOT EXISTS dossier_publications (
    dossier_id TEXT NOT NULL REFERENCES dossiers (id),
    version INTEGER NOT NULL,
    published_by TEXT NOT NULL,
    published_at TIMESTAMPTZ NOT NULL,
    withdrawn_by TEXT,
    withdrawn_at TIMESTAMPTZ,
    withdrawal_reason TEXT,
    PRIMARY KEY (dossier_id, version)
);
"""


# --- refusals -------------------------------------------------------------------------------


class DossierError(Exception):
    """A refusal `app.py` answers with `status_code` and
    `{"error": error, "detail": <sentence>}`."""

    status_code = 422
    error = "dossier_refused"


class DossierTextError(DossierError):
    error = "invalid_dossier_text"


class DossierNotFoundError(DossierError, LookupError):
    """Not in this case, or not one this reader may read: one answer for both (rule 3)."""

    status_code = 404
    error = "dossier_not_found"

    def __init__(self) -> None:
        super().__init__("That dossier is not in this case.")


class VersionNotFoundError(DossierError, LookupError):
    status_code = 404
    error = "dossier_version_not_found"

    def __init__(self) -> None:
        super().__init__("That dossier has no such version.")


class EntryNotFoundError(DossierError, LookupError):
    status_code = 404
    error = "dossier_entry_not_found"

    def __init__(self) -> None:
        super().__init__("That is not cited in this dossier.")


class GapNotFoundError(DossierError, LookupError):
    status_code = 404
    error = "dossier_gap_not_found"

    def __init__(self) -> None:
        super().__init__("That gap is not in this dossier.")


class ItemNotFoundError(DossierError, LookupError):
    """The item is not there for the person adding it: absent, or one they may not see, alike."""

    status_code = 404
    error = "item_not_found"

    def __init__(self) -> None:
        super().__init__("That item cannot be found.")


class QuestionNotInCaseError(DossierError, LookupError):
    status_code = 404
    error = "question_not_found"

    def __init__(self) -> None:
        super().__init__("That question is not in this case.")


class AlreadyCitedError(DossierError):
    status_code = 409
    error = "already_cited"

    def __init__(self) -> None:
        super().__init__("This dossier already cites that.")


class CitedDossierNotFoundError(DossierError, LookupError):
    """The dossier cited is not in this case, has no such version, or is not one the person may
    read: one answer (rule 3)."""

    status_code = 404
    error = "cited_dossier_not_found"

    def __init__(self) -> None:
        super().__init__("That dossier, at that version, cannot be cited here.")


class CitationLoopError(DossierError):
    status_code = 409
    error = "citation_loop"


class DossierClosedError(DossierError):
    status_code = 409
    error = "dossier_closed"

    def __init__(self) -> None:
        super().__init__("This dossier is closed, so it cannot be changed.")


class NotClosedError(DossierError):
    status_code = 409
    error = "dossier_not_closed"

    def __init__(self) -> None:
        super().__init__("Only a closed dossier's version can be published or reopened.")


class AlreadyPublishedError(DossierError):
    status_code = 409
    error = "already_published"

    def __init__(self) -> None:
        super().__init__("That version is already published.")


class NotPublishedError(DossierError, LookupError):
    status_code = 404
    error = "publication_not_found"

    def __init__(self) -> None:
        super().__init__("That version is not published, or was withdrawn already.")


class ConclusionNeededError(DossierError):
    error = "conclusion_needed"

    def __init__(self) -> None:
        super().__init__("Closing a dossier needs a conclusion and a confidence.")


class UnknownConfidenceError(DossierError):
    error = "unknown_confidence"

    def __init__(self) -> None:
        super().__init__("Choose a confidence from the yardstick.")


# --- the stored form ------------------------------------------------------------------------


class StoredEntry(BaseModel):
    """One thing a dossier cites, for or against its hypothesis. `ref` is an item's node id, a
    dossier's id (pinned to `version`) or a saved result's id (FS3). `handlings` is what an item or
    a result rests on, as its adder read it: the store's query decides who reads by them. Never on
    the wire as stored."""

    id: str
    kind: EntryKind
    side: Side
    ref: str
    version: int | None = None
    comment: str = ""
    handlings: list[Handling] = Field(default_factory=list)


class Gap(BaseModel):
    id: str
    text: str


class Conclusion(BaseModel):
    text: str = ""
    #: A label of the deployment's yardstick (`ontology/yardstick`), or none chosen yet.
    confidence: str | None = None


class DossierContent(BaseModel):
    """One version's whole content."""

    hypothesis: str
    status: DossierStatus = "working"
    #: The case question it addresses (R97 Decision 2), by id.
    question_id: str | None = None
    entries: list[StoredEntry] = Field(default_factory=list)
    gaps: list[Gap] = Field(default_factory=list)
    conclusion: Conclusion | None = None
    #: What the dossier's own words rest on, beyond what it cites: a migrated pack's notes, joined
    #: into its conclusion, each keeping its marking (FS4). The store's query hides the dossier by
    #: these as by its items' handlings.
    rests_on: list[Handling] = Field(default_factory=list)


class StoredVersion(BaseModel):
    dossier_id: str
    investigation_id: str
    version: int
    made_by: str
    made_at: datetime
    #: The version this one brought back, when it is a restore.
    restored_from: int | None = None
    content: DossierContent
    started_by: str
    started_at: datetime
    #: Made from an assessment (R97 Decision 3).
    folded: bool = False


# --- the transitions ------------------------------------------------------------------------


def _clean(text: str, what: str, *, limit: int = MAX_TEXT_CHARS, allow_empty: bool = False) -> str:
    cleaned = text.strip()
    if not cleaned and not allow_empty:
        raise DossierTextError(f"A {what} cannot be empty.")
    if len(cleaned) > limit:
        raise DossierTextError(f"A {what} can be at most {limit} characters.")
    return cleaned


#: The text check every dossier word goes through: empty and over-long refused by name, never cut.
clean_text = _clean


def _open(content: DossierContent) -> DossierContent:
    if content.status != "working":
        raise DossierClosedError
    return content


def started(hypothesis: str, question_id: str | None = None) -> DossierContent:
    return DossierContent(hypothesis=_clean(hypothesis, "hypothesis"), question_id=question_id)


def with_hypothesis(content: DossierContent, hypothesis: str) -> DossierContent:
    return _open(content).model_copy(update={"hypothesis": _clean(hypothesis, "hypothesis")})


def with_question(content: DossierContent, question_id: str | None) -> DossierContent:
    return _open(content).model_copy(update={"question_id": question_id or None})


def with_entry(content: DossierContent, entry: StoredEntry) -> DossierContent:
    """An item (or, through `with_citation`, a dossier; through FS3, a saved result) cited once:
    the same thing on both sides, or twice on one, is refused."""
    _open(content)
    if any(e.kind == entry.kind and e.ref == entry.ref for e in content.entries):
        raise AlreadyCitedError
    added = entry.model_copy(update={"comment": _clean(entry.comment, "comment", allow_empty=True)})
    return content.model_copy(update={"entries": [*content.entries, added]})


def _entry(content: DossierContent, entry_id: str) -> StoredEntry:
    for entry in content.entries:
        if entry.id == entry_id:
            return entry
    raise EntryNotFoundError


def _replaced(content: DossierContent, changed: StoredEntry) -> DossierContent:
    entries = [changed if e.id == changed.id else e for e in content.entries]
    return content.model_copy(update={"entries": entries})


def without_entry(content: DossierContent, entry_id: str) -> DossierContent:
    """The prototype's "Take out": the entry goes from this version on; the versions before
    keep it."""
    _entry(_open(content), entry_id)
    return content.model_copy(update={"entries": [e for e in content.entries if e.id != entry_id]})


def with_comment(content: DossierContent, entry_id: str, text: str) -> DossierContent:
    changed = _entry(_open(content), entry_id).model_copy(
        update={"comment": _clean(text, "comment", allow_empty=True)}
    )
    return _replaced(content, changed)


def with_gap(content: DossierContent, gap_id: str, text: str) -> DossierContent:
    _open(content)
    gap = Gap(id=gap_id, text=_clean(text, "gap"))
    return content.model_copy(update={"gaps": [*content.gaps, gap]})


def without_gap(content: DossierContent, gap_id: str) -> DossierContent:
    _open(content)
    if not any(g.id == gap_id for g in content.gaps):
        raise GapNotFoundError
    return content.model_copy(update={"gaps": [g for g in content.gaps if g.id != gap_id]})


def with_conclusion(
    content: DossierContent, text: str, confidence: str | None, labels: Sequence[str]
) -> DossierContent:
    _open(content)
    if confidence is not None and confidence not in labels:
        raise UnknownConfidenceError
    cleaned = _clean(text, "conclusion", limit=MAX_CONCLUSION_CHARS, allow_empty=True)
    return content.model_copy(
        update={"conclusion": Conclusion(text=cleaned, confidence=confidence)}
    )


def closed_as(content: DossierContent, status: ClosedStatus) -> DossierContent:
    """Supported or Not supported: needs a conclusion and a confidence (the prototype's "Needs a
    conclusion and a confidence"). A closed dossier is read-only from here on."""
    _open(content)
    conclusion = content.conclusion
    if conclusion is None or not conclusion.text or conclusion.confidence is None:
        raise ConclusionNeededError
    return content.model_copy(update={"status": status})


def reopened_content(content: DossierContent) -> DossierContent:
    """The prototype's "Reopen": a closed dossier working again, as a new version. The closed
    version, and any publication of it, stay as they were."""
    if content.status == "working":
        raise NotClosedError
    return content.model_copy(update={"status": "working"})


class Publication(BaseModel):
    """A closed version published (R98): frozen, since versions never change; withdrawable once,
    with who, when and why, and kept in the case record after."""

    dossier_id: str
    investigation_id: str
    version: int
    published_by: str
    published_at: datetime
    withdrawn_by: str | None = None
    withdrawn_at: datetime | None = None
    withdrawal_reason: str | None = None


#: `(dossier id, version or None for the latest) -> that version in this case, or None`, read under
#: the change's own lock.
Lookup = Callable[[str, int | None], Awaitable[StoredVersion | None]]


async def _reaches(cited: str, version: int, target: str, lookup: Lookup) -> bool:
    """Whether `target` is reached from `cited` at `version`: through every version a citation
    pins, and through what each dossier reached cites now."""
    seen: set[tuple[str, int | None]] = set()
    todo: list[tuple[str, int | None]] = [(cited, version), (cited, None)]
    while todo:
        key = todo.pop()
        if key in seen:
            continue
        seen.add(key)
        if key[0] == target:
            return True
        held = await lookup(*key)
        if held is None:
            continue
        for entry in held.content.entries:
            if entry.kind == "dossier":
                todo += [(entry.ref, entry.version), (entry.ref, None)]
    return False


async def _check_citable(citing: str, cited: str, version: int | None, lookup: Lookup) -> None:
    if cited == citing:
        raise CitationLoopError("A dossier cannot cite itself.")
    if version is None or await lookup(cited, version) is None:
        raise CitedDossierNotFoundError
    if await _reaches(cited, version, citing, lookup):
        raise CitationLoopError(
            "That dossier cites this one, directly or through another, so citing it would make a "
            "loop."
        )


async def with_citation(
    content: DossierContent, citing: str, entry: StoredEntry, lookup: Lookup
) -> DossierContent:
    """Another dossier of the same case cited, pinned to a version that exists, never a loop."""
    _open(content)
    if entry.kind != "dossier":
        raise ValueError("with_citation cites a dossier")
    await _check_citable(citing, entry.ref, entry.version, lookup)
    return with_entry(content, entry.model_copy(update={"handlings": []}))


async def with_pin_moved(
    content: DossierContent, citing: str, entry_id: str, version: int, lookup: Lookup
) -> DossierContent:
    """The prototype's "Use version N": a cited dossier's pin moves, checked as a new citation
    would be."""
    entry = _entry(_open(content), entry_id)
    if entry.kind != "dossier":
        raise EntryNotFoundError
    await _check_citable(citing, entry.ref, version, lookup)
    return _replaced(content, entry.model_copy(update={"version": version}))


def content_from_judgement(judgement: Judgement) -> DossierContent:
    """An assessment as a dossier (R97 Decision 3): its statement the hypothesis, its supporting
    references the items for, its contradicting ones the items against, its band the conclusion's
    confidence. Working, so its person can conclude and close it. The items carry no handlings of
    their own: each is read through the graph as the reader at every read, as the assessment's
    were (`judgement_visible_to`)."""
    sides: list[tuple[Side, list[str]]] = [
        ("for", judgement.supporting),
        ("against", judgement.contradicting),
    ]
    entries = [
        StoredEntry(id=new_id(), kind="item", side=side, ref=ref)
        for side, refs in sides
        for ref in refs
    ]
    # The statement whole, never cut: an assessment's words are kept as written.
    return DossierContent(
        hypothesis=judgement.statement.strip() or "An assessment",
        entries=entries,
        conclusion=Conclusion(text="", confidence=judgement.probability_band),
    )


# --- who reads a dossier (rule 3) -----------------------------------------------------------


def entry_viewable(entry: StoredEntry, reader: Principal, scheme: HandlingScheme) -> bool:
    """The reader may view every handling the entry rests on; a handling this scheme does not know
    (the scheme changed since) is not viewable: fail closed. `packs.item_visible`'s rule."""
    try:
        return all(principal_may_view(h, reader, scheme) for h in entry.handlings)
    except HandlingSchemeError:
        return False


# --- storage --------------------------------------------------------------------------------

Change = Callable[[DossierContent, Lookup], Awaitable[DossierContent]]


class DossierStorage(Protocol):
    async def create(
        self, case_id: str, dossier_id: str, by: str, at: datetime, content: DossierContent
    ) -> StoredVersion: ...

    async def fold(
        self, case_id: str, dossier_id: str, by: str, at: datetime, content: DossierContent
    ) -> bool:
        """Makes the dossier at version 1, marked folded, unless one with this id exists; whether
        it made it."""
        ...

    async def change(
        self, case_id: str, dossier_id: str, by: str, at: datetime, change: Change
    ) -> StoredVersion:
        """Applies `change` to the latest version under the case's lock and stores what it returns
        as the next version. A refusal raised by `change` stores nothing. `DossierNotFoundError`
        for a dossier not in this case."""
        ...

    async def restore(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime
    ) -> StoredVersion: ...

    async def latest(self, case_id: str, dossier_id: str) -> StoredVersion | None: ...

    async def version(
        self, case_id: str, dossier_id: str, version: int
    ) -> StoredVersion | None: ...

    async def history(self, case_id: str, dossier_id: str) -> list[StoredVersion]: ...

    async def list_latest(self, case_id: str) -> list[StoredVersion]: ...

    async def publish(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime
    ) -> Publication:
        """A closed version of this case's dossier, once (`NotClosedError`, `AlreadyPublishedError`,
        `VersionNotFoundError`)."""
        ...

    async def withdraw(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime, reason: str
    ) -> Publication:
        """Once, with who, when and why (`NotPublishedError`)."""
        ...

    async def publications(self, case_id: str) -> list[Publication]:
        """Every publication of the case, withdrawn ones included, newest first."""
        ...

    async def readable_ids(
        self, case_id: str, reader: Principal, scheme: HandlingScheme
    ) -> set[str]:
        """Rule 3, in the store: the case's dossiers every item of whose every version rests on
        handlings `reader` may view."""
        ...


async def _restoring(
    held: StoredVersion, then: StoredVersion | None, lookup: Lookup
) -> DossierContent:
    """An earlier version's content, brought back. Each dossier it cites is checked as a new
    citation is, under the same lock: a restore never closes a loop (the FS2 review, M1)."""
    _open(held.content)
    if then is None:
        raise VersionNotFoundError
    for entry in then.content.entries:
        if entry.kind == "dossier":
            await _check_citable(held.dossier_id, entry.ref, entry.version, lookup)
    return then.content


class InMemoryDossiers:
    """What `DossierStore` does, minus the database: the same transitions, and one lock per case
    held across the change, as the advisory lock is (rule 15)."""

    def __init__(self) -> None:
        self.versions: dict[str, list[StoredVersion]] = {}
        self.published: dict[tuple[str, int], Publication] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    def _lock(self, case_id: str) -> asyncio.Lock:
        return self._locks.setdefault(case_id, asyncio.Lock())

    def _held(self, case_id: str, dossier_id: str) -> list[StoredVersion]:
        held = self.versions.get(dossier_id, [])
        return held if held and held[0].investigation_id == case_id else []

    async def _lookup_in(self, case_id: str) -> Lookup:
        async def lookup(dossier_id: str, version: int | None) -> StoredVersion | None:
            held = self._held(case_id, dossier_id)
            if not held:
                return None
            if version is None:
                return held[-1]
            return held[version - 1] if 0 < version <= len(held) else None

        return lookup

    async def create(
        self, case_id: str, dossier_id: str, by: str, at: datetime, content: DossierContent
    ) -> StoredVersion:
        async with self._lock(case_id):
            if dossier_id in self.versions:
                raise ValueError(f"dossier {dossier_id} exists")
            made = _first(case_id, dossier_id, by, at, content, folded=False)
            self.versions[dossier_id] = [made]
            return made

    async def fold(
        self, case_id: str, dossier_id: str, by: str, at: datetime, content: DossierContent
    ) -> bool:
        async with self._lock(case_id):
            if dossier_id in self.versions:
                return False
            self.versions[dossier_id] = [_first(case_id, dossier_id, by, at, content, folded=True)]
            return True

    async def _append(
        self, case_id: str, dossier_id: str, by: str, at: datetime, make: Callable[
            [StoredVersion, Lookup], Awaitable[tuple[DossierContent, int | None]]
        ],
    ) -> StoredVersion:  # fmt: skip
        async with self._lock(case_id):
            held = self._held(case_id, dossier_id)
            if not held:
                raise DossierNotFoundError
            content, restored_from = await make(held[-1], await self._lookup_in(case_id))
            made = _next(held[-1], by, at, content, restored_from)
            held.append(made)
            return made

    async def change(
        self, case_id: str, dossier_id: str, by: str, at: datetime, change: Change
    ) -> StoredVersion:
        async def make(held: StoredVersion, lookup: Lookup) -> tuple[DossierContent, int | None]:
            return await change(held.content, lookup), None

        return await self._append(case_id, dossier_id, by, at, make)

    async def restore(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime
    ) -> StoredVersion:
        async def make(held: StoredVersion, lookup: Lookup) -> tuple[DossierContent, int | None]:
            return await _restoring(held, await lookup(dossier_id, version), lookup), version

        return await self._append(case_id, dossier_id, by, at, make)

    async def latest(self, case_id: str, dossier_id: str) -> StoredVersion | None:
        held = self._held(case_id, dossier_id)
        return held[-1] if held else None

    async def version(self, case_id: str, dossier_id: str, version: int) -> StoredVersion | None:
        return await (await self._lookup_in(case_id))(dossier_id, version)

    async def history(self, case_id: str, dossier_id: str) -> list[StoredVersion]:
        return list(self._held(case_id, dossier_id))

    async def list_latest(self, case_id: str) -> list[StoredVersion]:
        found = [v[-1] for v in self.versions.values() if v[0].investigation_id == case_id]
        return sorted(found, key=lambda v: (v.started_at, v.dossier_id))

    async def publish(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime
    ) -> Publication:
        async with self._lock(case_id):
            held = await (await self._lookup_in(case_id))(dossier_id, version)
            _publishable(held)
            if (dossier_id, version) in self.published:
                raise AlreadyPublishedError
            made = Publication(
                dossier_id=dossier_id, investigation_id=case_id, version=version, published_by=by,
                published_at=at,
            )  # fmt: skip
            self.published[(dossier_id, version)] = made
            return made

    async def withdraw(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime, reason: str
    ) -> Publication:
        async with self._lock(case_id):
            held = self.published.get((dossier_id, version))
            if held is None or held.investigation_id != case_id or held.withdrawn_at is not None:
                raise NotPublishedError
            gone = held.model_copy(
                update={"withdrawn_by": by, "withdrawn_at": at, "withdrawal_reason": reason}
            )
            self.published[(dossier_id, version)] = gone
            return gone

    async def publications(self, case_id: str) -> list[Publication]:
        mine = [p for p in self.published.values() if p.investigation_id == case_id]
        return sorted(mine, key=lambda p: (p.published_at, p.dossier_id, p.version), reverse=True)

    async def readable_ids(
        self, case_id: str, reader: Principal, scheme: HandlingScheme
    ) -> set[str]:
        return {
            dossier_id
            for dossier_id, held in self.versions.items()
            if held[0].investigation_id == case_id
            and all(entry_viewable(e, reader, scheme) for v in held for e in v.content.entries)
            and all(
                entry_viewable(
                    StoredEntry(
                        id="", kind="item", side="for", ref="", handlings=v.content.rests_on
                    ),
                    reader,
                    scheme,
                )
                for v in held
            )
        }


def _publishable(held: StoredVersion | None) -> StoredVersion:
    if held is None:
        raise VersionNotFoundError
    if held.content.status == "working":
        raise NotClosedError
    return held


def _first(
    case_id: str, dossier_id: str, by: str, at: datetime, content: DossierContent, *, folded: bool
) -> StoredVersion:
    return StoredVersion(
        dossier_id=dossier_id,
        investigation_id=case_id,
        version=1,
        made_by=by,
        made_at=at,
        content=content,
        started_by=by,
        started_at=at,
        folded=folded,
    )


def _next(
    held: StoredVersion, by: str, at: datetime, content: DossierContent, restored_from: int | None
) -> StoredVersion:
    return held.model_copy(
        update={
            "version": held.version + 1,
            "made_by": by,
            "made_at": at,
            "content": content,
            "restored_from": restored_from,
        }
    )


_SELECT = (
    "SELECT d.id, d.investigation_id, d.started_by, d.started_at, d.folded, v.version, v.made_by, "
    "v.made_at, v.restored_from, v.content FROM dossiers d JOIN dossier_versions v "
    "ON v.dossier_id = d.id"
)


def _row(row: asyncpg.Record) -> StoredVersion:
    return StoredVersion(
        dossier_id=row["id"],
        investigation_id=row["investigation_id"],
        version=row["version"],
        made_by=row["made_by"],
        made_at=row["made_at"],
        restored_from=row["restored_from"],
        content=DossierContent.model_validate_json(row["content"]),
        started_by=row["started_by"],
        started_at=row["started_at"],
        folded=row["folded"],
    )


def _publication(row: asyncpg.Record, case_id: str) -> Publication:
    return Publication(
        dossier_id=row["dossier_id"],
        investigation_id=case_id,
        version=row["version"],
        published_by=row["published_by"],
        published_at=row["published_at"],
        withdrawn_by=row["withdrawn_by"],
        withdrawn_at=row["withdrawn_at"],
        withdrawal_reason=row["withdrawal_reason"],
    )


class DossierStore:
    """Postgres. A dossier row and one row per version; every change takes the case's advisory
    lock for its transaction."""

    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> DossierStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5)
        async with pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(96096)")
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def fold_judgements(self) -> int:
        """Each assessment already stored whose id is no dossier's yet becomes one, with its id, in
        its case (R97 Decision 3); how many were made. Run at every start: a second run makes
        nothing twice. An assessment saved afterwards is folded by its route."""
        from .assessments import _row_to_judgement

        async with self._pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(96096)")
            if await conn.fetchval("SELECT to_regclass('judgements')") is None:
                return 0
            rows = await conn.fetch(
                "SELECT * FROM judgements j WHERE NOT EXISTS "
                "(SELECT 1 FROM dossiers d WHERE d.id = j.id) ORDER BY created_at, id"
            )
            made = 0
            for row in rows:
                judgement = _row_to_judgement(row)
                first = _first(
                    judgement.investigation_id,
                    judgement.id,
                    judgement.author,
                    judgement.created_at,
                    content_from_judgement(judgement),
                    folded=True,
                )
                made += await self._insert_first(conn, first)
            return made

    @staticmethod
    async def _case_lock(conn: asyncpg.Connection, case_id: str) -> None:
        await conn.execute("SELECT pg_advisory_xact_lock(96096, hashtext($1))", case_id)

    @staticmethod
    def _lookup_on(conn: asyncpg.Connection, case_id: str) -> Lookup:
        async def lookup(dossier_id: str, version: int | None) -> StoredVersion | None:
            which = "v.version = $3" if version is not None else "TRUE"
            row = await conn.fetchrow(
                f"{_SELECT} WHERE d.id = $1 AND d.investigation_id = $2 AND {which} "
                "ORDER BY v.version DESC LIMIT 1",
                dossier_id,
                case_id,
                *([version] if version is not None else []),
            )
            return _row(row) if row else None

        return lookup

    async def _insert_first(self, conn: asyncpg.Connection, made: StoredVersion) -> bool:
        inserted = await conn.fetchval(
            "INSERT INTO dossiers (id, investigation_id, started_by, started_at, folded) "
            "VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING RETURNING id",
            made.dossier_id,
            made.investigation_id,
            made.started_by,
            made.started_at,
            made.folded,
        )
        if inserted is None:
            return False
        await self._insert_version(conn, made)
        return True

    @staticmethod
    async def _insert_version(conn: asyncpg.Connection, made: StoredVersion) -> None:
        await conn.execute(
            "INSERT INTO dossier_versions (dossier_id, version, made_by, made_at, restored_from, "
            "content) VALUES ($1, $2, $3, $4, $5, $6)",
            made.dossier_id,
            made.version,
            made.made_by,
            made.made_at,
            made.restored_from,
            made.content.model_dump_json(),
        )

    async def create(
        self, case_id: str, dossier_id: str, by: str, at: datetime, content: DossierContent
    ) -> StoredVersion:
        made = _first(case_id, dossier_id, by, at, content, folded=False)
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            if not await self._insert_first(conn, made):
                raise ValueError(f"dossier {dossier_id} exists")
        return made

    async def import_dossier(
        self,
        case_id: str,
        dossier_id: str,
        versions: list[tuple[str, datetime, DossierContent]],
        publications: list[Publication],
    ) -> bool:
        """A whole dossier written at once, with its versions in order and its publications, unless
        one with this id exists; whether it wrote it. For a migration alone (`pack_migration.py`,
        FS4), which no route reaches: it writes what it is given, as a migration must."""
        if not versions:
            raise ValueError("a dossier has at least one version")
        by, at, content = versions[0]
        first = _first(case_id, dossier_id, by, at, content, folded=False)
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            if not await self._insert_first(conn, first):
                return False
            held = first
            for by, at, content in versions[1:]:
                held = _next(held, by, at, content, None)
                await self._insert_version(conn, held)
            for p in publications:
                await conn.execute(
                    "INSERT INTO dossier_publications (dossier_id, version, published_by, "
                    "published_at, withdrawn_by, withdrawn_at, withdrawal_reason) "
                    "VALUES ($1, $2, $3, $4, $5, $6, $7)",
                    dossier_id,
                    p.version,
                    p.published_by,
                    p.published_at,
                    p.withdrawn_by,
                    p.withdrawn_at,
                    p.withdrawal_reason,
                )
        return True

    async def fold(
        self, case_id: str, dossier_id: str, by: str, at: datetime, content: DossierContent
    ) -> bool:
        made = _first(case_id, dossier_id, by, at, content, folded=True)
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            return await self._insert_first(conn, made)

    async def _append(
        self, case_id: str, dossier_id: str, by: str, at: datetime, make: Callable[
            [StoredVersion, Lookup], Awaitable[tuple[DossierContent, int | None]]
        ],
    ) -> StoredVersion:  # fmt: skip
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            lookup = self._lookup_on(conn, case_id)
            held = await lookup(dossier_id, None)
            if held is None:
                raise DossierNotFoundError
            content, restored_from = await make(held, lookup)
            made = _next(held, by, at, content, restored_from)
            await self._insert_version(conn, made)
        return made

    async def change(
        self, case_id: str, dossier_id: str, by: str, at: datetime, change: Change
    ) -> StoredVersion:
        async def make(held: StoredVersion, lookup: Lookup) -> tuple[DossierContent, int | None]:
            return await change(held.content, lookup), None

        return await self._append(case_id, dossier_id, by, at, make)

    async def restore(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime
    ) -> StoredVersion:
        async def make(held: StoredVersion, lookup: Lookup) -> tuple[DossierContent, int | None]:
            return await _restoring(held, await lookup(dossier_id, version), lookup), version

        return await self._append(case_id, dossier_id, by, at, make)

    async def latest(self, case_id: str, dossier_id: str) -> StoredVersion | None:
        async with self._pool.acquire() as conn:
            return await self._lookup_on(conn, case_id)(dossier_id, None)

    async def version(self, case_id: str, dossier_id: str, version: int) -> StoredVersion | None:
        async with self._pool.acquire() as conn:
            return await self._lookup_on(conn, case_id)(dossier_id, version)

    async def history(self, case_id: str, dossier_id: str) -> list[StoredVersion]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"{_SELECT} WHERE d.id = $1 AND d.investigation_id = $2 ORDER BY v.version",
                dossier_id,
                case_id,
            )
        return [_row(r) for r in rows]

    async def list_latest(self, case_id: str) -> list[StoredVersion]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"{_SELECT} WHERE d.investigation_id = $1 AND v.version = "
                "(SELECT MAX(version) FROM dossier_versions m WHERE m.dossier_id = d.id) "
                "ORDER BY d.started_at, d.id",
                case_id,
            )
        return [_row(r) for r in rows]

    async def publish(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime
    ) -> Publication:
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            _publishable(await self._lookup_on(conn, case_id)(dossier_id, version))
            made = await conn.fetchval(
                "INSERT INTO dossier_publications "
                "(dossier_id, version, published_by, published_at) VALUES ($1, $2, $3, $4) "
                "ON CONFLICT DO NOTHING RETURNING dossier_id",
                dossier_id,
                version,
                by,
                at,
            )
            if made is None:
                raise AlreadyPublishedError
        return Publication(
            dossier_id=dossier_id, investigation_id=case_id, version=version, published_by=by,
            published_at=at,
        )  # fmt: skip

    async def withdraw(
        self, case_id: str, dossier_id: str, version: int, by: str, at: datetime, reason: str
    ) -> Publication:
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            row = await conn.fetchrow(
                "UPDATE dossier_publications p SET withdrawn_by = $4, withdrawn_at = $5, "
                "withdrawal_reason = $6 FROM dossiers d WHERE p.dossier_id = d.id "
                "AND d.investigation_id = $1 AND p.dossier_id = $2 AND p.version = $3 "
                "AND p.withdrawn_at IS NULL RETURNING p.*",
                case_id,
                dossier_id,
                version,
                by,
                at,
                reason,
            )
        if row is None:
            raise NotPublishedError
        return _publication(row, case_id)

    async def publications(self, case_id: str) -> list[Publication]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT p.* FROM dossier_publications p JOIN dossiers d ON d.id = p.dossier_id "
                "WHERE d.investigation_id = $1 "
                "ORDER BY p.published_at DESC, p.dossier_id DESC, p.version DESC",
                case_id,
            )
        return [_publication(r, case_id) for r in rows]

    async def readable_ids(
        self, case_id: str, reader: Principal, scheme: HandlingScheme
    ) -> set[str]:
        viewable, params = viewable_handlings_sql("e->'handlings'", reader, scheme, 2)
        # The same parameters, for what the words rest on: `viewable_handlings_sql` numbers from 2
        # in both, so one set of parameters serves both clauses.
        words, _ = viewable_handlings_sql("w.content->'rests_on'", reader, scheme, 2)
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT d.id FROM dossiers d WHERE d.investigation_id = $1 AND NOT EXISTS ("
                "SELECT 1 FROM dossier_versions v, "
                "jsonb_array_elements(v.content->'entries') AS e "
                f"WHERE v.dossier_id = d.id AND NOT {viewable}) "
                "AND NOT EXISTS (SELECT 1 FROM dossier_versions w "
                f"WHERE w.dossier_id = d.id AND NOT {words})",
                case_id,
                *params,
            )
        return {r["id"] for r in rows}


__all__ = [
    "MAX_CONCLUSION_CHARS",
    "MAX_TEXT_CHARS",
    "AlreadyCitedError",
    "AlreadyPublishedError",
    "NotClosedError",
    "NotPublishedError",
    "Publication",
    "reopened_content",
    "CitationLoopError",
    "CitedDossierNotFoundError",
    "Conclusion",
    "ConclusionNeededError",
    "DossierClosedError",
    "DossierContent",
    "DossierError",
    "DossierNotFoundError",
    "DossierStorage",
    "DossierStore",
    "DossierTextError",
    "EntryNotFoundError",
    "Gap",
    "GapNotFoundError",
    "InMemoryDossiers",
    "ItemNotFoundError",
    "QuestionNotInCaseError",
    "StoredEntry",
    "StoredVersion",
    "UnknownConfidenceError",
    "VersionNotFoundError",
    "clean_text",
    "closed_as",
    "content_from_judgement",
    "entry_viewable",
    "started",
    "with_citation",
    "with_comment",
    "with_conclusion",
    "with_entry",
    "with_gap",
    "with_hypothesis",
    "with_pin_moved",
    "with_question",
    "without_entry",
    "without_gap",
]
