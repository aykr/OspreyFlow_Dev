"""The dossiers as each reader reads them, and as each person changes them (FS2; the owner's rulings
R96 and R97 of 5 December 2026; the draft ADR-128 Amendment 7, Decision 2). The store and its
transitions are `dossiers.py`, whose docstring has the rules; this is the part that reads the graph.

**Who reads a dossier: two lines, both as the reader.** The store's query keeps the dossiers every
item of whose every version rests on handlings the reader may view (`readable_ids`). Then every
item those versions cite is read again through the graph as the reader (`get_nodes`, the adapter's
access step: clearance, a restricted handling code, the case's datasets), so an item reclassified
since it was cited hides the dossier too. A system-superseded item counts as visible through its
successor (owner ruling R7, as `assessments.judgement_visible_to` reads it). A dossier failing
either line is not there for this reader: not listed, not readable, no title for FS5's questions,
and refused as absent when named.

**Inside a dossier the reader reads, a cited dossier they may not read is left out entirely**
(R97): no entry, no count, no marking and no sentence in what changed. Every count, marking and
"what changed" here is worked out from what this reader is shown, never from what is stored.

**The marking** is the highest classification of everything shown (an item's as the graph gives it
now; a cited dossier's own marking at the version pinned), and the scheme's lowest when it cites
nothing (`trends.highest`, as the packs' marking).
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable, Sequence
from datetime import UTC, datetime

from pydantic import BaseModel, Field

from conduit_common.identity import new_id as make_id
from ontology.handling import HandlingScheme
from ports.graph import GraphPort
from schemas.domain import Judgement, Node, Principal

from .dossiers import (
    CitedDossierNotFoundError,
    ClosedStatus,
    DossierContent,
    DossierNotFoundError,
    DossierStatus,
    DossierStorage,
    EntryKind,
    EntryNotFoundError,
    ItemNotFoundError,
    Lookup,
    NotPublishedError,
    Publication,
    QuestionNotInCaseError,
    Side,
    StoredEntry,
    StoredVersion,
    VersionNotFoundError,
    clean_text,
    closed_as,
    content_from_judgement,
    reopened_content,
    started,
    with_citation,
    with_comment,
    with_conclusion,
    with_entry,
    with_gap,
    with_pin_moved,
    with_question,
    without_entry,
    without_gap,
)
from .evidence_brief import display_name
from .saved_results import SavedResult
from .trends import highest

STATUS_WORDS: dict[str, str] = {
    "working": "Working",
    "supported": "Supported",
    "not_supported": "Not supported",
}


# --- the wire form --------------------------------------------------------------------------


class DossierEntryView(BaseModel):
    id: str
    kind: EntryKind
    side: Side
    ref: str
    comment: str
    #: An item's name and kind as the graph gives them to this reader now; a cited dossier's
    #: hypothesis and status at the version pinned.
    title: str
    detail: str
    marking: str
    #: A cited dossier's pin, and its newest version ("a newer version exists" when greater).
    version: int | None = None
    latest_version: int | None = None


class DossierGapView(BaseModel):
    id: str
    text: str


class DossierConclusionView(BaseModel):
    text: str
    confidence: str | None


class DossierView(BaseModel):
    """One version of a dossier as this reader is shown it."""

    id: str
    version: int
    latest_version: int
    hypothesis: str
    status: DossierStatus
    question_id: str | None
    marking: str
    entries: list[DossierEntryView]
    gaps: list[DossierGapView]
    conclusion: DossierConclusionView | None
    started_by: str
    started_by_name: str | None = None
    started_at: datetime
    made_by: str
    made_by_name: str | None = None
    made_at: datetime
    restored_from: int | None = None
    folded: bool = False
    #: Its versions published and not withdrawn (FS4).
    published: list[int] = Field(default_factory=list)


class PublishedDossier(BaseModel):
    """A published version, as Reports > Published lists it (R98): what it concluded, who published
    it and when, and its marking as this reader is shown it."""

    dossier_id: str
    version: int
    hypothesis: str
    status: DossierStatus
    confidence: str | None
    marking: str
    published_by: str
    published_by_name: str | None = None
    published_at: datetime


class PublishedDossierList(BaseModel):
    published: list[PublishedDossier] = Field(default_factory=list)


class WithdrawBody(BaseModel):
    reason: str


class DossierSummary(BaseModel):
    """A row of the case's Dossiers list. The counts are of what this reader is shown."""

    id: str
    hypothesis: str
    status: DossierStatus
    question_id: str | None
    for_count: int
    against_count: int
    versions: int
    started_by: str
    started_by_name: str | None = None
    started_at: datetime
    last_by: str
    last_by_name: str | None = None
    last_at: datetime


class DossierVersionRow(BaseModel):
    version: int
    made_by: str
    made_by_name: str | None = None
    made_at: datetime
    restored_from: int | None = None
    #: What changed, in sentences naming only what this reader is shown.
    changes: list[str]


class CompareRow(BaseModel):
    label: str
    then: list[str]
    now: list[str]
    changed: bool


class StartDossierBody(BaseModel):
    hypothesis: str
    question_id: str | None = None


class AddItemBody(BaseModel):
    node_id: str
    side: Side
    comment: str = ""


class CiteDossierBody(BaseModel):
    dossier_id: str
    version: int
    side: Side
    comment: str = ""


class CommentBody(BaseModel):
    comment: str


class PinBody(BaseModel):
    version: int


class GapBody(BaseModel):
    text: str


class ConclusionBody(BaseModel):
    text: str
    confidence: str | None = None


class CloseBody(BaseModel):
    status: ClosedStatus


class QuestionBody(BaseModel):
    question_id: str | None = None


class RestoreBody(BaseModel):
    version: int


class DossierList(BaseModel):
    dossiers: list[DossierSummary] = Field(default_factory=list)


class DossierHistory(BaseModel):
    versions: list[DossierVersionRow] = Field(default_factory=list)


class DossierCompare(BaseModel):
    version: int
    now: int
    rows: list[CompareRow] = Field(default_factory=list)


Names = Callable[[Iterable[str]], Awaitable[dict[str, str]]]
#: `(case id, result id, reader) -> the saved result if this reader may read all of it`: the
#: saved results' own two lines (`SavedResultService.readable`), FS3.
ResultLookup = Callable[[str, str, Principal], Awaitable[SavedResult | None]]
#: `case id -> the ids of its questions`: what a dossier may address. Built in `app.py`, so this
#: module never reaches the case's purpose (FS5's rule-5 walk keeps that to its owners).
QuestionIds = Callable[[str], Awaitable[set[str]]]


async def _no_names(_who: Iterable[str]) -> dict[str, str]:
    return {}


async def _no_results(_case: str, _result: str, _reader: Principal) -> SavedResult | None:
    return None


# --- the service ----------------------------------------------------------------------------


class _Seen:
    """One reader's look at one case for one request: which dossiers they read, and the items as
    the graph gives them to the reader, each read once."""

    def __init__(
        self,
        readable: set[str],
        nodes: dict[str, Node],
        results: dict[str, SavedResult],
        through: dict[str, int] | None = None,
    ) -> None:
        self.readable = readable
        #: R131 (S2): for each dossier, how many of its leading versions this reader may read; a
        #: publication is theirs when its version is within the run.
        self.through = through if through is not None else {}
        self.nodes = nodes
        #: The saved results cited, each as this reader may read it (FS3).
        self.results = results


class DossierService:
    def __init__(
        self,
        store: DossierStorage,
        graph: GraphPort,
        scheme: HandlingScheme,
        labels: Sequence[str],
        *,
        questions: QuestionIds,
        names: Names = _no_names,
        results: ResultLookup = _no_results,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
        new_id: Callable[[], str] = make_id,
    ) -> None:
        self.store = store
        self._graph = graph
        self._scheme = scheme
        self._labels = list(labels)
        self._questions = questions
        self._names = names
        self._results = results
        self._now = now
        self._new_id = new_id

    # --- who reads ------------------------------------------------------------------------

    async def _node_now(self, node_id: str, reader: Principal) -> Node | None:
        """The node as the reader may see it, or the revision that superseded it (R7)."""
        node = await self._graph.get_node(node_id, reader)
        if node is not None:
            return node
        old = await self._graph.get_node(node_id, reader, include_superseded=True)
        successor = old.audit.superseded_by if old is not None else None
        return await self._graph.get_node(successor, reader) if successor else None

    async def _seen(self, case_id: str, reader: Principal) -> _Seen:
        """The store's query first, then each item every candidate version cites, read once
        through the graph as the reader."""
        # R131 (S2): the store's query says how many leading versions each dossier gives this
        # reader; a dossier is theirs to read whole when the run is every version it has.
        runs = await self.store.readable_through(case_id, reader, self._scheme)
        histories = {d: await self.store.history(case_id, d) for d in runs}
        refs = sorted(
            {
                e.ref
                for held in histories.values()
                for v in held
                for e in v.content.entries
                if e.kind == "item"
            }
        )
        nodes = {n.id: n for n in await self._graph.get_nodes(refs, reader)} if refs else {}
        for ref in refs:
            if ref not in nodes and (found := await self._node_now(ref, reader)) is not None:
                nodes[ref] = found
        # A cited saved result counts as an item does: read as the reader through its own two
        # lines, and a dossier citing one they may not read, in any version, is not theirs (FS3).
        cited = sorted(
            {
                e.ref
                for held in histories.values()
                for v in held
                for e in v.content.entries
                if e.kind == "result"
            }
        )
        results: dict[str, SavedResult] = {}
        for ref in cited:
            if (found_result := await self._results(case_id, ref, reader)) is not None:
                results[ref] = found_result

        def shown(v: StoredVersion) -> bool:
            return all(
                (e.ref in nodes) if e.kind == "item" else (e.ref in results)
                for e in v.content.entries
                if e.kind in ("item", "result")
            )

        through: dict[str, int] = {}
        for d, held in histories.items():
            run = 0
            for v in held:
                if v.version > runs[d] or not shown(v):
                    break
                run = v.version
            if run:
                through[d] = run
        readable = {
            d for d, held in histories.items() if held and through.get(d) == held[-1].version
        }
        return _Seen(readable, nodes, results, through)

    async def seen_by(self, case_id: str, reader: Principal) -> _Seen:
        """What this reader may read in the case, worked out once for a caller reading many
        dossiers (review S5: the case's History)."""
        return await self._seen(case_id, reader)

    async def _readable_latest(
        self, case_id: str, dossier_id: str, reader: Principal, seen: _Seen | None = None
    ) -> tuple[StoredVersion, _Seen]:
        if seen is None:
            seen = await self._seen(case_id, reader)
        latest = await self.store.latest(case_id, dossier_id)
        if latest is None or dossier_id not in seen.readable:
            raise DossierNotFoundError
        return latest, seen

    async def title(self, case_id: str, dossier_id: str, reader: Principal) -> str | None:
        """FS5's resolver (`DossierTitle`): the hypothesis, or None when the dossier is not in this
        case or this reader may not read it."""
        try:
            latest, _ = await self._readable_latest(case_id, dossier_id, reader)
        except DossierNotFoundError:
            return None
        return latest.content.hypothesis

    # --- views ----------------------------------------------------------------------------

    async def _entry_view(
        self, case_id: str, entry: StoredEntry, seen: _Seen, *, frozen: bool = False
    ) -> DossierEntryView | None:
        """The entry as this reader is shown it, or None: a cited dossier they may not read."""
        if entry.kind == "item":
            node = seen.nodes.get(entry.ref)
            if node is None:
                return None
            return DossierEntryView(
                id=entry.id, kind="item", side=entry.side, ref=entry.ref, comment=entry.comment,
                title=display_name(node), detail=node.type,
                marking=node.handling.classification,
            )  # fmt: skip
        if entry.kind == "dossier":
            # Re-check M-R2 (R131): inside a publication, a cited dossier is shown when the version
            # it pins is within what this reader may read of it; a later one never hides it.
            if entry.version is None:
                return None
            if frozen:
                if entry.version > seen.through.get(entry.ref, 0):
                    return None
            elif entry.ref not in seen.readable:
                return None
            pinned = await self.store.version(case_id, entry.ref, entry.version)
            latest = await self.store.latest(case_id, entry.ref)
            if pinned is None or latest is None:
                return None
            return DossierEntryView(
                id=entry.id, kind="dossier", side=entry.side, ref=entry.ref,
                comment=entry.comment, title=pinned.content.hypothesis,
                detail=STATUS_WORDS[pinned.content.status],
                # Review M3 (a): inside a frozen read, what the cited version cites counts as
                # that read shows it, so its marking floors at what the read shows.
                marking=await self._marking(case_id, pinned.content, seen, frozen=frozen),
                version=entry.version,
                # Review S3 (R100): a published read tells nothing of a later version.
                latest_version=None if frozen else latest.version,
            )  # fmt: skip
        result = seen.results.get(entry.ref)
        if result is None:
            return None
        return DossierEntryView(
            id=entry.id, kind="result", side=entry.side, ref=entry.ref, comment=entry.comment,
            title=result.title, detail=result.summary,
            marking=highest(
                [h.classification for h in result.handlings], self._scheme.classification
            ) or self._scheme.classification[0],
        )  # fmt: skip

    async def _entries(
        self, case_id: str, content: DossierContent, seen: _Seen, *, frozen: bool = False
    ) -> list[DossierEntryView]:
        shown = [await self._entry_view(case_id, e, seen, frozen=frozen) for e in content.entries]
        return [e for e in shown if e is not None]

    async def _marking(
        self, case_id: str, content: DossierContent, seen: _Seen, *, frozen: bool = False
    ) -> str:
        entries = await self._entries(case_id, content, seen, frozen=frozen)
        return (
            highest([e.marking for e in entries], self._scheme.classification)
            or self._scheme.classification[0]
        )

    async def _view(
        self, case_id: str, held: StoredVersion, latest: int, seen: _Seen, *, frozen: bool = False
    ) -> DossierView:
        entries = await self._entries(case_id, held.content, seen, frozen=frozen)
        names = await self._names({held.started_by, held.made_by})
        content = held.content
        return DossierView(
            id=held.dossier_id,
            version=held.version,
            latest_version=latest,
            hypothesis=content.hypothesis,
            status=content.status,
            question_id=content.question_id,
            marking=highest([e.marking for e in entries], self._scheme.classification)
            or self._scheme.classification[0],
            entries=entries,
            gaps=[DossierGapView(id=g.id, text=g.text) for g in content.gaps],
            conclusion=(
                DossierConclusionView(
                    text=content.conclusion.text, confidence=content.conclusion.confidence
                )
                if content.conclusion is not None
                else None
            ),
            started_by=held.started_by,
            started_by_name=names.get(held.started_by),
            started_at=held.started_at,
            made_by=held.made_by,
            made_by_name=names.get(held.made_by),
            made_at=held.made_at,
            restored_from=held.restored_from,
            folded=held.folded,
            # Re-check M-R1 (rules 3 and 7): a frozen read lists the publications this reader may
            # read, up to the version it sends; a working read, every live one.
            published=sorted(
                p.version
                for p in await self.store.publications(case_id)
                if p.dossier_id == held.dossier_id
                and p.withdrawn_at is None
                and (
                    not frozen
                    or p.version <= min(held.version, seen.through.get(held.dossier_id, 0))
                )
            ),
        )

    async def list_dossiers(
        self, case_id: str, reader: Principal, seen: _Seen | None = None
    ) -> list[DossierSummary]:
        if seen is None:
            seen = await self._seen(case_id, reader)
        rows = [v for v in await self.store.list_latest(case_id) if v.dossier_id in seen.readable]
        names = await self._names({who for v in rows for who in (v.started_by, v.made_by)})
        out: list[DossierSummary] = []
        for v in rows:
            entries = await self._entries(case_id, v.content, seen)
            out.append(
                DossierSummary(
                    id=v.dossier_id,
                    hypothesis=v.content.hypothesis,
                    status=v.content.status,
                    question_id=v.content.question_id,
                    # Cited analysis is its own section (the prototype): not counted here.
                    for_count=sum(e.side == "for" and e.kind != "result" for e in entries),
                    against_count=sum(e.side == "against" and e.kind != "result" for e in entries),
                    versions=v.version,
                    started_by=v.started_by,
                    started_by_name=names.get(v.started_by),
                    started_at=v.started_at,
                    last_by=v.made_by,
                    last_by_name=names.get(v.made_by),
                    last_at=v.made_at,
                )
            )
        return out

    async def read(
        self, case_id: str, dossier_id: str, reader: Principal, version: int | None = None
    ) -> DossierView:
        latest, seen = await self._readable_latest(case_id, dossier_id, reader)
        held = latest
        if version is not None:
            found = await self.store.version(case_id, dossier_id, version)
            if found is None:
                raise VersionNotFoundError
            held = found
        return await self._view(case_id, held, latest.version, seen)

    async def history(
        self, case_id: str, dossier_id: str, reader: Principal, seen: _Seen | None = None
    ) -> list[DossierVersionRow]:
        _, seen = await self._readable_latest(case_id, dossier_id, reader, seen)
        held = await self.store.history(case_id, dossier_id)
        names = await self._names({v.made_by for v in held})
        rows: list[DossierVersionRow] = []
        before: list[DossierEntryView] = []
        for n, version in enumerate(held):
            now_entries = await self._entries(case_id, version.content, seen)
            if n == 0:
                changes = ["Made from an assessment" if version.folded else "Started the dossier"]
            elif version.restored_from is not None:
                changes = [f"Restored version {version.restored_from}"]
            else:
                changes = _changes(held[n - 1].content, version.content, before, now_entries)
            rows.append(
                DossierVersionRow(
                    version=version.version,
                    made_by=version.made_by,
                    made_by_name=names.get(version.made_by),
                    made_at=version.made_at,
                    restored_from=version.restored_from,
                    changes=changes,
                )  # fmt: skip
            )
            before = now_entries
        return rows

    async def compare(
        self, case_id: str, dossier_id: str, reader: Principal, version: int
    ) -> list[CompareRow]:
        latest, seen = await self._readable_latest(case_id, dossier_id, reader)
        then = await self.store.version(case_id, dossier_id, version)
        if then is None:
            raise VersionNotFoundError
        a = await self._lines(case_id, then.content, seen)
        b = await self._lines(case_id, latest.content, seen)
        return [CompareRow(label=k, then=a[k], now=b[k], changed=a[k] != b[k]) for k in a]

    async def _lines(
        self, case_id: str, content: DossierContent, seen: _Seen
    ) -> dict[str, list[str]]:
        entries = await self._entries(case_id, content, seen)
        conclusion = content.conclusion
        said = (
            f"{conclusion.text} ({conclusion.confidence})"
            if conclusion is not None and conclusion.text and conclusion.confidence
            else (conclusion.text if conclusion is not None and conclusion.text else "None")
        )
        return {
            "Hypothesis": [content.hypothesis],
            "Status": [STATUS_WORDS[content.status]],
            "Items": [
                f"{e.side.capitalize()}: {e.title}"
                + (f" (dossier, version {e.version})" if e.kind == "dossier" else "")
                for e in entries
                if e.kind in ("item", "dossier")
            ],
            "Analysis cited": [str(sum(e.kind == "result" for e in entries))],
            "Gaps": [g.text for g in content.gaps],
            "Conclusion": [said],
        }

    # --- changes --------------------------------------------------------------------------

    async def _check_question(self, case_id: str, question_id: str | None) -> None:
        if question_id is None:
            return
        if question_id not in await self._questions(case_id):
            raise QuestionNotInCaseError

    async def _change(
        self,
        case_id: str,
        dossier_id: str,
        principal: Principal,
        change: Callable[[DossierContent, Lookup], Awaitable[DossierContent]],
    ) -> DossierView:
        await self._readable_latest(case_id, dossier_id, principal)
        held = await self.store.change(case_id, dossier_id, principal.id, self._now(), change)
        return await self._view(case_id, held, held.version, await self._seen(case_id, principal))

    def _plain(
        self, change: Callable[[DossierContent], DossierContent]
    ) -> Callable[[DossierContent, Lookup], Awaitable[DossierContent]]:
        async def apply(content: DossierContent, _lookup: Lookup) -> DossierContent:
            return change(content)

        return apply

    async def _shown_entry(
        self, case_id: str, dossier_id: str, principal: Principal, entry_id: str
    ) -> StoredEntry:
        """An entry this person is shown: one inside a cited dossier they may not read is not."""
        latest, seen = await self._readable_latest(case_id, dossier_id, principal)
        for entry in latest.content.entries:
            if entry.id == entry_id and await self._entry_view(case_id, entry, seen) is not None:
                return entry
        raise EntryNotFoundError

    async def start(
        self, case_id: str, principal: Principal, hypothesis: str, question_id: str | None = None
    ) -> DossierView:
        content = started(hypothesis, question_id)
        await self._check_question(case_id, question_id)
        held = await self.store.create(case_id, self._new_id(), principal.id, self._now(), content)
        return await self._view(case_id, held, 1, await self._seen(case_id, principal))

    async def fold(self, judgement: Judgement) -> bool:
        """An assessment made a dossier with its id, once (R97 Decision 3)."""
        return await self.store.fold(
            judgement.investigation_id,
            judgement.id,
            judgement.author,
            judgement.created_at,
            content_from_judgement(judgement),
        )

    async def add_item(
        self,
        case_id: str,
        dossier_id: str,
        principal: Principal,
        node_id: str,
        side: Side,
        comment: str,
    ) -> DossierView:
        """The item read as its adder, through the graph: one they may not see is not there. Its
        handling is the one the graph gave them, for the store's query to decide by."""
        node = await self._graph.get_node(node_id, principal)
        if node is None:
            raise ItemNotFoundError
        entry = StoredEntry(
            id=self._new_id(), kind="item", side=side, ref=node.id, comment=comment,
            handlings=[node.handling],
        )  # fmt: skip
        return await self._change(
            case_id, dossier_id, principal, self._plain(lambda c: with_entry(c, entry))
        )

    async def cite(
        self,
        case_id: str,
        dossier_id: str,
        principal: Principal,
        cited_id: str,
        version: int,
        side: Side,
        comment: str,
    ) -> DossierView:
        """Another dossier of this case, one the person may read, pinned to `version`."""
        # The citing dossier first: one this person may not read is missing, whatever they cite.
        _, seen = await self._readable_latest(case_id, dossier_id, principal)
        if cited_id not in seen.readable and cited_id != dossier_id:
            raise CitedDossierNotFoundError
        entry = StoredEntry(
            id=self._new_id(), kind="dossier", side=side, ref=cited_id, version=version,
            comment=comment,
        )  # fmt: skip

        async def change(content: DossierContent, lookup: Lookup) -> DossierContent:
            return await with_citation(content, dossier_id, entry, lookup)

        return await self._change(case_id, dossier_id, principal, change)

    async def use_version(
        self, case_id: str, dossier_id: str, principal: Principal, entry_id: str, version: int
    ) -> DossierView:
        """ "Use version N" (the prototype): the person moves a cited dossier's pin."""
        await self._shown_entry(case_id, dossier_id, principal, entry_id)

        async def change(content: DossierContent, lookup: Lookup) -> DossierContent:
            return await with_pin_moved(content, dossier_id, entry_id, version, lookup)

        return await self._change(case_id, dossier_id, principal, change)

    async def cite_result(
        self,
        case_id: str,
        dossier_id: str,
        principal: Principal,
        result_id: str,
        side: Side,
        comment: str,
    ) -> DossierView:
        """A saved result of this case the person may read (FS3). Its handlings are copied into
        the entry, so the store's query decides who reads the dossier by them too."""
        from .saved_result_service import ResultNotFoundError

        await self._readable_latest(case_id, dossier_id, principal)
        result = await self._results(case_id, result_id, principal)
        if result is None:
            raise ResultNotFoundError
        entry = StoredEntry(
            id=self._new_id(), kind="result", side=side, ref=result.id, comment=comment,
            handlings=list(result.handlings),
        )  # fmt: skip
        return await self._change(
            case_id, dossier_id, principal, self._plain(lambda c: with_entry(c, entry))
        )

    async def take_out(
        self, case_id: str, dossier_id: str, principal: Principal, entry_id: str
    ) -> DossierView:
        await self._shown_entry(case_id, dossier_id, principal, entry_id)
        return await self._change(
            case_id, dossier_id, principal, self._plain(lambda c: without_entry(c, entry_id))
        )

    async def comment(
        self, case_id: str, dossier_id: str, principal: Principal, entry_id: str, text: str
    ) -> DossierView:
        await self._shown_entry(case_id, dossier_id, principal, entry_id)
        return await self._change(
            case_id, dossier_id, principal, self._plain(lambda c: with_comment(c, entry_id, text))
        )

    async def add_gap(
        self, case_id: str, dossier_id: str, principal: Principal, text: str
    ) -> DossierView:
        gap_id = self._new_id()
        return await self._change(
            case_id, dossier_id, principal, self._plain(lambda c: with_gap(c, gap_id, text))
        )

    async def remove_gap(
        self, case_id: str, dossier_id: str, principal: Principal, gap_id: str
    ) -> DossierView:
        return await self._change(
            case_id, dossier_id, principal, self._plain(lambda c: without_gap(c, gap_id))
        )

    async def conclude(
        self,
        case_id: str,
        dossier_id: str,
        principal: Principal,
        text: str,
        confidence: str | None,
    ) -> DossierView:
        labels = self._labels
        return await self._change(
            case_id,
            dossier_id,
            principal,
            self._plain(lambda c: with_conclusion(c, text, confidence, labels)),
        )

    async def close(
        self, case_id: str, dossier_id: str, principal: Principal, status: ClosedStatus
    ) -> DossierView:
        return await self._change(
            case_id, dossier_id, principal, self._plain(lambda c: closed_as(c, status))
        )

    async def set_question(
        self, case_id: str, dossier_id: str, principal: Principal, question_id: str | None
    ) -> DossierView:
        await self._check_question(case_id, question_id)
        return await self._change(
            case_id, dossier_id, principal, self._plain(lambda c: with_question(c, question_id))
        )

    # --- publishing (FS4; R98) -------------------------------------------------------------

    async def _published_row(
        self, case_id: str, publication: Publication, seen: _Seen
    ) -> PublishedDossier:
        held = await self.store.version(case_id, publication.dossier_id, publication.version)
        if held is None:
            raise VersionNotFoundError
        names = await self._names({publication.published_by})
        conclusion = held.content.conclusion
        return PublishedDossier(
            dossier_id=publication.dossier_id,
            version=publication.version,
            hypothesis=held.content.hypothesis,
            status=held.content.status,
            confidence=conclusion.confidence if conclusion is not None else None,
            # Review M3 (a): the row's marking is the frozen read's (`read_published`), never
            # lower than what that read shows.
            marking=await self._marking(case_id, held.content, seen, frozen=True),
            published_by=publication.published_by,
            published_by_name=names.get(publication.published_by),
            published_at=publication.published_at,
        )

    async def publish(
        self, case_id: str, dossier_id: str, principal: Principal
    ) -> PublishedDossier:
        """The current version, which must be closed: frozen, since versions never change."""
        latest, seen = await self._readable_latest(case_id, dossier_id, principal)
        made = await self.store.publish(
            case_id, dossier_id, latest.version, principal.id, self._now()
        )
        return await self._published_row(case_id, made, seen)

    async def withdraw(
        self, case_id: str, dossier_id: str, version: int, principal: Principal, reason: str
    ) -> PublishedDossier:
        """Gone from what readers read; the version and its publication stay in the record."""
        await self._readable_latest(case_id, dossier_id, principal)
        cleaned = clean_text(reason, "reason")
        gone = await self.store.withdraw(
            case_id, dossier_id, version, principal.id, self._now(), cleaned
        )
        return await self._published_row(case_id, gone, await self._seen(case_id, principal))

    async def reopen(self, case_id: str, dossier_id: str, principal: Principal) -> DossierView:
        """The prototype's "Reopen": working again as a new version; what was published stays."""
        return await self._change(case_id, dossier_id, principal, self._plain(reopened_content))

    async def published(self, case_id: str, reader: Principal) -> list[PublishedDossier]:
        """Each live publication this reader may read, newest first: R131 (S2), decided by the
        published version and the versions before it, never a later one."""
        seen = await self._seen(case_id, reader)
        return [
            await self._published_row(case_id, p, seen)
            for p in await self.store.publications(case_id)
            if p.withdrawn_at is None and p.version <= seen.through.get(p.dossier_id, 0)
        ]

    async def read_published(self, case_id: str, dossier_id: str, reader: Principal) -> DossierView:
        """The newest published version not withdrawn, as this reader is shown it: nothing later
        (review S3, R100), so the published version is sent as the latest, and a cited dossier's
        entry carries no live latest version."""
        seen = await self._seen(case_id, reader)
        # R131 (S2): the newest live publication this reader may read, by its own version and those
        # before it. None: the one not-found answer for a dossier not theirs, else not published.
        live = [
            p.version
            for p in await self.store.publications(case_id)
            if p.dossier_id == dossier_id
            and p.withdrawn_at is None
            and p.version <= seen.through.get(dossier_id, 0)
        ]
        if not live:
            # The F2/C4 clearing review's S2: one answer on Published for a draft, a dossier this
            # reader may not read, and none at all, so no draft is told to exist (rule 3).
            raise NotPublishedError
        held = await self.store.version(case_id, dossier_id, max(live))
        if held is None:
            raise NotPublishedError
        return await self._view(case_id, held, held.version, seen, frozen=True)

    async def published_as_of(
        self, case_id: str, dossier_id: str, reader: Principal, at: datetime
    ) -> DossierView | None:
        """The newest live publication of the dossier made at or before `at` that this reader may
        read (R131, as `read_published`), read frozen; None when there is none. A published
        report's dossier block (the F2/C4 clearing review's M2; R100): a working version is never
        shown there, and nothing done to the dossier after the report's publication changes it."""
        seen = await self._seen(case_id, reader)
        live = [
            p.version
            for p in await self.store.publications(case_id)
            if p.dossier_id == dossier_id
            and p.withdrawn_at is None
            and p.published_at <= at
            and p.version <= seen.through.get(dossier_id, 0)
        ]
        if not live:
            return None
        held = await self.store.version(case_id, dossier_id, max(live))
        if held is None:
            return None
        return await self._view(case_id, held, held.version, seen, frozen=True)

    async def restore(
        self, case_id: str, dossier_id: str, principal: Principal, version: int
    ) -> DossierView:
        _, seen = await self._readable_latest(case_id, dossier_id, principal)
        # The F2/C4 clearing review's S1: a restore is checked as citing is (`cite`): a version
        # citing a dossier this person may not read now is refused, and nothing is written.
        then = await self.store.version(case_id, dossier_id, version)
        if then is not None and any(
            e.kind == "dossier" and e.ref != dossier_id and e.ref not in seen.readable
            for e in then.content.entries
        ):
            raise CitedDossierNotFoundError
        held = await self.store.restore(case_id, dossier_id, version, principal.id, self._now())
        return await self._view(case_id, held, held.version, await self._seen(case_id, principal))


def _named(entry: DossierEntryView) -> str:
    if entry.kind == "dossier":
        return f"the dossier “{entry.title}”"
    if entry.kind == "result":
        return f"the saved result “{entry.title}”"
    return entry.title


def _changes(
    before: DossierContent,
    after: DossierContent,
    shown_before: list[DossierEntryView],
    shown_after: list[DossierEntryView],
) -> list[str]:
    """What changed from one version to the next, naming only what this reader is shown."""
    said: list[str] = []
    if before.hypothesis != after.hypothesis:
        said.append("Changed the hypothesis")
    if before.question_id != after.question_id:
        said.append("Changed the question it addresses")
    old = {e.id: e for e in shown_before}
    new = {e.id: e for e in shown_after}
    for entry in shown_after:
        if entry.id not in old:
            verb = "Added" if entry.kind == "item" else "Cited"
            said.append(f"{verb} {_named(entry)} as evidence {entry.side}")
        elif entry.comment != old[entry.id].comment:
            said.append(f"Changed the comment on {_named(entry)}")
        elif entry.version != old[entry.id].version:
            said.append(f"Used version {entry.version} of {_named(entry)}")
    said += [f"Took out {_named(e)}" for e in shown_before if e.id not in new]
    old_gaps = {g.id for g in before.gaps}
    new_gaps = {g.id for g in after.gaps}
    said += ["Added a gap"] * len(new_gaps - old_gaps)
    said += ["Took out a gap"] * len(old_gaps - new_gaps)
    if before.conclusion != after.conclusion:
        said.append("Changed the conclusion")
    if before.status != after.status:
        # Review M1: a Reopen takes a closed dossier back to working; it is not a close.
        said.append(
            "Reopened the dossier"
            if after.status == "working"
            else f"Closed as {STATUS_WORDS[after.status]}"
        )
    return said or ["Changed the dossier"]


__all__ = [
    "AddItemBody",
    "CiteDossierBody",
    "CloseBody",
    "CommentBody",
    "CompareRow",
    "ConclusionBody",
    "DossierCompare",
    "DossierEntryView",
    "DossierHistory",
    "DossierList",
    "DossierService",
    "DossierSummary",
    "DossierVersionRow",
    "DossierView",
    "PublishedDossier",
    "PublishedDossierList",
    "WithdrawBody",
    "GapBody",
    "PinBody",
    "QuestionBody",
    "RestoreBody",
    "StartDossierBody",
]
