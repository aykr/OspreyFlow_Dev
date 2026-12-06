"""The dossier store's contract (FS2; the owner's rulings R96 and R97 of 5 December 2026; the draft
ADR-128 Amendment 7, Decision 2; rule 1: this suite before either store), run against the in-memory
store and the Postgres store alike, with the transitions both apply.

A dossier is an analyst's hypothesis: the items for and against it with a comment each, the other
dossiers it cites (each pinned to a version), its gaps, and a conclusion with a word from the UK
probability yardstick; Working, then Supported or Not supported. Every change is a version, nothing
is overwritten, and an earlier version comes back only as a new one.

Each invariant and the case that fails without it:
- a dossier starts at version 1 with its hypothesis, its person and its question, and round-trips
  (`test_a_dossier_starts_at_version_one_and_round_trips`);
- every change is a new version, the earlier ones kept as they were
  (`test_every_change_is_a_new_version_and_the_old_ones_stay`);
- changes that arrive together each get their own version, none lost, in either store
  (`test_changes_arriving_together_each_get_a_version`);
- restoring brings an earlier version back as a new one, nothing lost
  (`test_restoring_makes_a_new_version`);
- a refusal inside a change stores nothing, and cases do not share
  (`test_a_refused_change_stores_nothing`, `test_cases_do_not_share`);
- each refusal by name, never a cut: an empty or too long hypothesis, comment or gap, an item cited
  twice, a confidence not on the yardstick, closing without a conclusion and a confidence
  (`test_each_refusal_is_by_name`);
- a closed dossier is read-only, and a restore cannot reopen it
  (`test_a_closed_dossier_is_read_only`);
- a dossier cites another of the same case pinned to a version that exists, never itself, and never
  one that cites it at any depth, through any version it pins or holds now
  (`test_a_citation_is_pinned_and_never_a_loop`), and two citations made together cannot close a
  loop between them (`test_two_citations_made_together_cannot_close_a_loop`);
- rule 3 in the store's query: a dossier is readable only when every item it has cited, in any
  version, rests on handlings this reader may view; the query and the Python rule agree on every
  handling (`test_the_query_and_the_python_rule_agree_on_who_reads_a_dossier`);
- an assessment becomes a dossier and keeps its id (FS5 resolves a question's dossiers through those
  ids), once: folding it again changes nothing (`test_an_assessment_folds_into_a_dossier_once`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import asyncio
import contextlib
import itertools
from collections.abc import AsyncIterator
from datetime import UTC, datetime

import asyncpg
import pytest
from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from ontology.yardstick import load_phia_yardstick
from schemas.domain import Handling, Judgement, Principal
from services.api.config import PostgresConfig
from services.api.dossiers import (
    MAX_TEXT_CHARS,
    AlreadyCitedError,
    AlreadyPublishedError,
    CitationLoopError,
    CitedDossierNotFoundError,
    ConclusionNeededError,
    DossierClosedError,
    DossierContent,
    DossierStorage,
    DossierStore,
    DossierTextError,
    EntryNotFoundError,
    InMemoryDossiers,
    NotClosedError,
    NotPublishedError,
    StoredEntry,
    UnknownConfidenceError,
    VersionNotFoundError,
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
    without_entry,
)

SCHEME = load_uk_le_scheme()
LABELS = load_phia_yardstick().labels()
NOW = datetime(2026, 12, 6, 13, 0, tzinfo=UTC)
LATER = datetime(2026, 12, 6, 14, 0, tzinfo=UTC)
PRIYA, ALEX = "acct-priya", "acct-alex"


@contextlib.asynccontextmanager
async def _schema() -> AsyncIterator[str]:
    """A Postgres schema of its own, dropped after."""
    base = PostgresConfig.from_env().dsn
    schema = f"dossiers_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.store)])
async def store(request: pytest.FixtureRequest) -> AsyncIterator[DossierStorage]:
    if request.param == "memory":
        yield InMemoryDossiers()
        return
    async with _schema() as url:
        made = await DossierStore.connect(url)
        try:
            yield made
        finally:
            await made.close()


def _h(classification: str = "OFFICIAL", code: str = "P", unit: str = "unit-1", originator: str = "unit-1") -> Handling:
    return Handling(classification=classification, handling_code=code, owning_unit=unit, originator=originator)


def _item(ref: str, side: str = "for", *handlings: Handling, comment: str = "") -> StoredEntry:
    return StoredEntry(id=new_id(), kind="item", side=side, ref=ref, comment=comment,
                       handlings=list(handlings) or [_h()])  # fmt: skip


def _cite(dossier_id: str, version: int, side: str = "for") -> StoredEntry:
    return StoredEntry(id=new_id(), kind="dossier", side=side, ref=dossier_id, version=version)


async def _start(store: DossierStorage, case: str, hypothesis: str = "Ryan Vance runs the handset supply") -> str:
    dossier = new_id()
    await store.create(case, dossier, PRIYA, NOW, started(hypothesis))
    return dossier


def _plain(change):
    async def apply(content: DossierContent, _lookup: object) -> DossierContent:
        return change(content)

    return apply


async def test_a_dossier_starts_at_version_one_and_round_trips(store: DossierStorage) -> None:
    case, dossier = new_id(), new_id()
    made = await store.create(
        case, dossier, PRIYA, NOW, started("  Ryan Vance runs the handset supply on Wing F  ", question_id="q-1")
    )
    assert (made.dossier_id, made.version, made.made_by, made.made_at) == (dossier, 1, PRIYA, NOW)
    assert made.content == DossierContent(hypothesis="Ryan Vance runs the handset supply on Wing F", question_id="q-1")
    assert made.content.status == "working"

    handset = _item("node-handset", "for", _h("SECRET"), comment="Called 07700 900418 eleven times.")
    await store.change(case, dossier, ALEX, LATER, _plain(lambda c: with_entry(c, handset)))
    read = await store.latest(case, dossier)
    assert read is not None and (read.version, read.made_by, read.made_at) == (2, ALEX, LATER)
    assert read.content.entries == [handset]
    assert read.started_by == PRIYA and read.started_at == NOW
    assert [v.dossier_id for v in await store.list_latest(case)] == [dossier]


async def test_every_change_is_a_new_version_and_the_old_ones_stay(store: DossierStorage) -> None:
    case = new_id()
    dossier = await _start(store, case)
    first, second = _item("node-a"), _item("node-b", "against")
    await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: with_entry(c, first)))
    await store.change(case, dossier, ALEX, LATER, _plain(lambda c: with_entry(c, second)))
    await store.change(case, dossier, ALEX, LATER, _plain(lambda c: without_entry(c, first.id)))
    history = await store.history(case, dossier)
    assert [v.version for v in history] == [1, 2, 3, 4]
    assert [[e.ref for e in v.content.entries] for v in history] == [[], ["node-a"], ["node-a", "node-b"], ["node-b"]]
    again = await store.version(case, dossier, 2)
    assert again is not None and [e.ref for e in again.content.entries] == ["node-a"]
    assert await store.version(case, dossier, 9) is None


async def test_changes_arriving_together_each_get_a_version(store: DossierStorage) -> None:
    case = new_id()
    dossier = await _start(store, case)

    async def add(n: int) -> None:
        async def change(content: DossierContent, _lookup: object) -> DossierContent:
            await asyncio.sleep(0)  # a lookup inside the step, as a citation's loop check makes
            return with_gap(content, f"g-{n}", f"Gap {n}")

        await store.change(case, dossier, PRIYA, NOW, change)

    await asyncio.gather(*(add(n) for n in range(12)))
    latest = await store.latest(case, dossier)
    assert latest is not None and latest.version == 13
    assert sorted(g.id for g in latest.content.gaps) == sorted(f"g-{n}" for n in range(12))


async def test_restoring_makes_a_new_version(store: DossierStorage) -> None:
    case = new_id()
    dossier = await _start(store, case)
    kept = _item("node-a")
    await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: with_entry(c, kept)))
    await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: without_entry(c, kept.id)))
    restored = await store.restore(case, dossier, 2, ALEX, LATER)
    assert (restored.version, restored.restored_from, restored.made_by) == (4, 2, ALEX)
    assert restored.content.entries == [kept]
    assert [v.version for v in await store.history(case, dossier)] == [1, 2, 3, 4]
    with pytest.raises(LookupError):
        await store.restore(case, dossier, 9, ALEX, LATER)


async def test_a_refused_change_stores_nothing(store: DossierStorage) -> None:
    case = new_id()
    dossier = await _start(store, case)
    with pytest.raises(EntryNotFoundError):
        await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: without_entry(c, "no-such-entry")))
    latest = await store.latest(case, dossier)
    assert latest is not None and latest.version == 1


async def test_cases_do_not_share(store: DossierStorage) -> None:
    one, two = new_id(), new_id()
    dossier = await _start(store, one)
    assert await store.latest(two, dossier) is None
    assert await store.list_latest(two) == []
    with pytest.raises(LookupError):
        await store.change(two, dossier, PRIYA, NOW, _plain(lambda c: with_gap(c, "g", "A gap")))
    other = await _start(store, two)
    with pytest.raises(CitedDossierNotFoundError):
        await store.change(one, dossier, PRIYA, NOW, lambda c, look: with_citation(c, dossier, _cite(other, 1), look))


def test_each_refusal_is_by_name() -> None:
    content = started("A hypothesis")
    assert started("x" * MAX_TEXT_CHARS).hypothesis == "x" * MAX_TEXT_CHARS
    with pytest.raises(DossierTextError, match="cannot be empty"):
        started("   ")
    with pytest.raises(DossierTextError, match="2000 characters"):
        started("x" * (MAX_TEXT_CHARS + 1))
    item = _item("node-a")
    held = with_entry(content, item)
    with pytest.raises(AlreadyCitedError):
        with_entry(held, _item("node-a", "against"))
    with pytest.raises(DossierTextError, match="2000 characters"):
        with_comment(held, item.id, "x" * (MAX_TEXT_CHARS + 1))
    with pytest.raises(EntryNotFoundError):
        with_comment(held, "no-such-entry", "words")
    with pytest.raises(DossierTextError, match="cannot be empty"):
        with_gap(held, "g", "  ")
    with pytest.raises(UnknownConfidenceError):
        with_conclusion(held, "He runs it.", "fairly sure", LABELS)
    with pytest.raises(ConclusionNeededError):
        closed_as(held, "supported")
    with pytest.raises(ConclusionNeededError):
        closed_as(with_conclusion(held, "He runs it.", None, LABELS), "supported")
    with pytest.raises(ConclusionNeededError):
        closed_as(with_conclusion(held, "", "likely", LABELS), "not_supported")
    concluded = with_conclusion(held, "  He runs it.  ", "likely", LABELS)
    assert concluded.conclusion is not None and concluded.conclusion.text == "He runs it."
    assert closed_as(concluded, "supported").status == "supported"


async def test_a_closed_dossier_is_read_only(store: DossierStorage) -> None:
    case = new_id()
    dossier = await _start(store, case)
    await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: with_conclusion(c, "He runs it.", "likely", LABELS)))
    await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: closed_as(c, "not_supported")))
    for change in (
        lambda c: with_entry(c, _item("node-z")),
        lambda c: with_gap(c, "g", "A gap"),
        lambda c: with_conclusion(c, "Changed my mind.", "unlikely", LABELS),
        lambda c: closed_as(c, "supported"),
    ):
        with pytest.raises(DossierClosedError):
            await store.change(case, dossier, PRIYA, LATER, _plain(change))
    with pytest.raises(DossierClosedError):
        await store.restore(case, dossier, 1, PRIYA, LATER)
    latest = await store.latest(case, dossier)
    assert latest is not None and (latest.version, latest.content.status) == (3, "not_supported")


async def test_a_citation_is_pinned_and_never_a_loop(store: DossierStorage) -> None:
    case = new_id()
    a = await _start(store, case, "A family network organises the throw-overs")
    b = await _start(store, case, "Ryan Vance runs the handset supply")
    c = await _start(store, case, "Callum Vance throws the packages")

    def cite(citing: str, cited: str, version: int):
        return lambda content, look: with_citation(content, citing, _cite(cited, version), look)

    pinned = await store.change(case, a, PRIYA, NOW, cite(a, b, 1))  # A cites B at version 1
    assert [(e.kind, e.ref, e.version) for e in pinned.content.entries] == [("dossier", b, 1)]
    with pytest.raises(CitedDossierNotFoundError):
        await store.change(case, b, PRIYA, NOW, cite(b, c, 7))  # no version 7
    with pytest.raises(CitedDossierNotFoundError):
        await store.change(case, b, PRIYA, NOW, cite(b, "no-such-dossier", 1))
    with pytest.raises(CitationLoopError, match="itself"):
        await store.change(case, a, PRIYA, NOW, cite(a, a, 1))
    with pytest.raises(CitationLoopError):
        await store.change(case, b, PRIYA, NOW, cite(b, a, 2))  # B citing A, which cites B
    await store.change(case, b, PRIYA, NOW, cite(b, c, 1))  # B cites C: A -> B -> C
    # C citing A: A now cites B at version 1, which cites nothing, but B as it is now cites C.
    with pytest.raises(CitationLoopError):
        await store.change(case, c, PRIYA, NOW, cite(c, a, 2))
    # Through a pinned version too: B takes C out again, but A's pin on B is version 1 only.
    held = await store.latest(case, b)
    assert held is not None
    await store.change(case, b, PRIYA, NOW, _plain(lambda content: without_entry(content, held.content.entries[0].id)))
    # "Use version 2": A's pin on B moves to version 2, which cites C; nothing moves it silently.
    moved = await store.change(
        case, a, PRIYA, NOW, lambda content, look: with_pin_moved(content, a, pinned.content.entries[0].id, 2, look)
    )
    assert [(e.ref, e.version) for e in moved.content.entries] == [(b, 2)]
    with pytest.raises(CitationLoopError):
        await store.change(case, c, PRIYA, NOW, cite(c, a, 3))
    with pytest.raises(AlreadyCitedError):  # a dossier is cited once; its pin moves instead
        await store.change(case, a, PRIYA, NOW, cite(a, b, 3))
    # A pin moved to a version that would close a loop is refused as a citation would be: C cites
    # B at version 3 (which cites nothing); moving that pin back to version 2 (which cites C) is not.
    to_b = await store.change(case, c, PRIYA, NOW, cite(c, b, 3))
    with pytest.raises(CitationLoopError):
        await store.change(
            case, c, PRIYA, NOW, lambda content, look: with_pin_moved(content, c, to_b.content.entries[0].id, 2, look)
        )


async def test_two_citations_made_together_cannot_close_a_loop(store: DossierStorage) -> None:
    case = new_id()
    a = await _start(store, case, "A")
    b = await _start(store, case, "B")

    async def cite(citing: str, cited: str) -> bool:
        async def change(content: DossierContent, look) -> DossierContent:
            await asyncio.sleep(0)
            return await with_citation(content, citing, _cite(cited, 1), look)

        try:
            await store.change(case, citing, PRIYA, NOW, change)
        except CitationLoopError:
            return False
        return True

    results = await asyncio.gather(cite(a, b), cite(b, a))
    assert results.count(True) == 1


HANDLINGS = [
    _h(), _h("SECRET"), _h("TOP SECRET"), _h(code="R"), _h(code="R", unit="unit-2", originator="unit-2"),
    _h(code="R", unit="unit-2", originator="unit-1"), _h("NOT A CLASSIFICATION"), _h(code="NOT-A-CODE"),
]  # fmt: skip
READERS = [
    Principal(id="o", clearance="OFFICIAL", org_unit="unit-1"),
    Principal(id="s", clearance="SECRET", org_unit="unit-1"),
    Principal(id="s-r", clearance="SECRET", org_unit="unit-1", receivable_handling_codes=["R"]),
    Principal(id="s-r2", clearance="SECRET", org_unit="unit-2", receivable_handling_codes=["R"]),
    Principal(id="unknown", clearance="NOT A CLEARANCE", org_unit="unit-1"),
]


async def test_the_query_and_the_python_rule_agree_on_who_reads_a_dossier(store: DossierStorage) -> None:
    from services.api.packs import item_visible

    case = new_id()
    expected: dict[str, list[Handling]] = {}
    for combo in [(h,) for h in HANDLINGS] + list(itertools.combinations(HANDLINGS, 2)):
        dossier = await _start(store, case, "One hypothesis per combination")
        # The item cited in an earlier version only: taking it out does not make it readable,
        # since the version that cites it is kept (nothing is overwritten).
        entry = _item(f"node-{new_id()}", "for", *combo)
        await store.change(case, dossier, PRIYA, NOW, _plain(lambda c, e=entry: with_entry(c, e)))
        await store.change(case, dossier, PRIYA, NOW, _plain(lambda c, e=entry: without_entry(c, e.id)))
        expected[dossier] = list(combo)
    plain = await _start(store, case, "Cites nothing")
    elsewhere = await _start(store, new_id(), "Another case's")
    for reader in READERS:
        readable = await store.readable_ids(case, reader, SCHEME)
        want = {d for d, hs in expected.items() if item_visible(hs, reader, SCHEME)} | {plain}
        assert readable == want, reader.id
        assert elsewhere not in readable


async def test_the_query_says_how_many_leading_versions_each_reader_may_read(store: DossierStorage) -> None:
    """R131 (the owner's ruling on the FS4 review's S2, 6 December 2026): who reads a publication is decided by the published
    version and the versions before it, never a later one. So the store's query says, for each dossier of the case, how many of
    its leading versions the reader may read: a version citing what they may not see ends the run, and what comes after it never
    lengthens it. The query and the Python rule agree on every handling and reader, in both stores."""
    from services.api.packs import item_visible

    case = new_id()
    expected: dict[str, list[Handling]] = {}
    for combo in [(h,) for h in HANDLINGS] + list(itertools.combinations(HANDLINGS, 2)):
        dossier = await _start(store, case, "One hypothesis per combination")  # version 1: nothing cited
        entry = _item(f"node-{new_id()}", "for", *combo)
        await store.change(case, dossier, PRIYA, NOW, _plain(lambda c, e=entry: with_entry(c, e)))  # version 2 cites it
        await store.change(case, dossier, PRIYA, NOW, _plain(lambda c, e=entry: without_entry(c, e.id)))  # version 3 does not
        expected[dossier] = list(combo)
    plain = await _start(store, case, "Cites nothing")
    elsewhere = await _start(store, new_id(), "Another case's")
    for reader in READERS:
        through = await store.readable_through(case, reader, SCHEME)
        want = {d: (3 if item_visible(hs, reader, SCHEME) else 1) for d, hs in expected.items()} | {plain: 1}
        assert through == want, reader.id
        assert elsewhere not in through


async def test_an_assessment_folds_into_a_dossier_once(store: DossierStorage) -> None:
    case = new_id()
    judgement = Judgement(
        id="judgement-0001", investigation_id=case, statement="Vance runs the supply",
        probability_band="likely", supporting=["node-a", "node-b"], contradicting=["node-c"],
        author=ALEX, created_at=NOW,
    )  # fmt: skip
    content = content_from_judgement(judgement)
    assert content.hypothesis == "Vance runs the supply" and content.status == "working"
    assert [(e.kind, e.side, e.ref) for e in content.entries] == [
        ("item", "for", "node-a"), ("item", "for", "node-b"), ("item", "against", "node-c"),
    ]  # fmt: skip
    assert content.conclusion is not None and content.conclusion.confidence == "likely"
    assert await store.fold(case, judgement.id, judgement.author, judgement.created_at, content) is True
    assert await store.fold(case, judgement.id, judgement.author, judgement.created_at, content) is False
    folded = await store.latest(case, "judgement-0001")
    assert folded is not None and (folded.version, folded.made_by, folded.folded) == (1, ALEX, True)
    assert folded.content == content


@pytest.mark.store
async def test_the_assessments_already_held_are_folded_once() -> None:
    """Each judgement already stored becomes a dossier with its id, in its case; a second run makes
    nothing twice, and a judgement whose id is already a dossier's is left alone."""
    from services.api.assessments import JudgementStore

    async with _schema() as url:
        judgements = await JudgementStore.connect(url)
        store = await DossierStore.connect(url)
        try:
            assert await store.fold_judgements() == 0
            async with judgements._pool.acquire() as conn:  # rows as an earlier release wrote them
                for n, case in ((1, "case-a"), (2, "case-a"), (3, "case-b")):
                    await conn.execute(
                        "INSERT INTO judgements (id, investigation_id, owning_unit, statement, "
                        "probability_band, supporting, contradicting, author, created_at) "
                        "VALUES ($1, $2, 'unit-1', $3, 'likely', $4, '{}', $5, $6)",
                        f"judgement-{n}", case, f"Statement {n}", [f"node-{n}"], ALEX, NOW,
                    )  # fmt: skip
            await store.fold(
                "case-a", "judgement-2", PRIYA, NOW, started("Already a dossier")
            )
            assert await store.fold_judgements() == 2
            assert await store.fold_judgements() == 0
            one = await store.latest("case-a", "judgement-1")
            assert one is not None and (one.folded, one.made_by, one.content.hypothesis) == (
                True, ALEX, "Statement 1",
            )  # fmt: skip
            assert [e.ref for e in one.content.entries] == ["node-1"]
            kept = await store.latest("case-a", "judgement-2")
            assert kept is not None and kept.content.hypothesis == "Already a dossier"
            assert await store.latest("case-b", "judgement-3") is not None
            assert await store.latest("case-a", "judgement-3") is None
        finally:
            await store.close()
            await judgements.close()


# --- publishing a closed version, withdrawing it, reopening (FS4; R98; the draft ADR-152 Amendment 7, Decision 2) ---------------


async def _closed(store: DossierStorage, case: str, hypothesis: str = "Vance runs the supply") -> str:
    dossier = await _start(store, case, hypothesis)
    await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: with_conclusion(c, "He runs it.", "likely", LABELS)))
    await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: closed_as(c, "supported")))
    return dossier


async def test_a_closed_version_is_published_once_and_withdrawn_once(store: DossierStorage) -> None:
    case = new_id()
    working = await _start(store, case)
    with pytest.raises(NotClosedError):
        await store.publish(case, working, 1, PRIYA, NOW)
    dossier = await _closed(store, case)
    with pytest.raises(VersionNotFoundError):
        await store.publish(case, dossier, 9, PRIYA, NOW)
    with pytest.raises(NotClosedError):
        await store.publish(case, dossier, 2, PRIYA, NOW)  # version 2 is the working one with the conclusion
    made = await store.publish(case, dossier, 3, PRIYA, NOW)
    assert (made.dossier_id, made.version, made.published_by, made.withdrawn_at) == (dossier, 3, PRIYA, None)
    with pytest.raises(AlreadyPublishedError):
        await store.publish(case, dossier, 3, ALEX, LATER)
    assert [(p.dossier_id, p.version) for p in await store.publications(case)] == [(dossier, 3)]
    assert await store.publications(new_id()) == []
    gone = await store.withdraw(case, dossier, 3, ALEX, LATER, "Superseded by version 5.")
    assert (gone.withdrawn_by, gone.withdrawn_at, gone.withdrawal_reason) == (ALEX, LATER, "Superseded by version 5.")
    with pytest.raises(NotPublishedError):
        await store.withdraw(case, dossier, 3, ALEX, LATER, "Twice")
    with pytest.raises(NotPublishedError):
        await store.withdraw(new_id(), dossier, 3, ALEX, LATER, "Another case")
    assert [(p.version, p.withdrawn_by) for p in await store.publications(case)] == [(3, ALEX)]


async def test_reopening_makes_a_new_working_version_and_the_published_one_stays(store: DossierStorage) -> None:
    case = new_id()
    dossier = await _closed(store, case)
    await store.publish(case, dossier, 3, PRIYA, NOW)
    with pytest.raises(DossierClosedError):
        await store.change(case, dossier, PRIYA, NOW, _plain(lambda c: with_gap(c, "g", "A gap")))
    reopened = await store.change(case, dossier, ALEX, LATER, _plain(reopened_content))
    assert (reopened.version, reopened.content.status) == (4, "working")
    await store.change(case, dossier, ALEX, LATER, _plain(lambda c: with_gap(c, "g", "A gap")))
    frozen = await store.version(case, dossier, 3)
    assert frozen is not None and (frozen.content.status, frozen.content.gaps) == ("supported", [])
    working = await _start(store, case, "Still working")
    with pytest.raises(NotClosedError):
        await store.change(case, working, PRIYA, NOW, _plain(reopened_content))


async def test_a_restore_cannot_close_a_citation_loop(store: DossierStorage) -> None:
    """The review's M1, step by step: a restore brings back a citation, and it is checked as a new citation is."""
    case = new_id()
    a = await _start(store, case, "A")
    b = await _start(store, case, "B")
    cited = await store.change(case, a, PRIYA, NOW, lambda c, look: with_citation(c, a, _cite(b, 1), look))  # A v2
    await store.change(case, a, PRIYA, NOW, _plain(lambda c: without_entry(c, cited.content.entries[0].id)))  # A v3
    await store.change(case, b, PRIYA, NOW, lambda c, look: with_citation(c, b, _cite(a, 3), look))  # B cites A v3
    with pytest.raises(CitationLoopError):
        await store.restore(case, a, 2, PRIYA, LATER)  # would bring back A -> B while B -> A
    latest = await store.latest(case, a)
    assert latest is not None and latest.version == 3
    # A restore bringing back a citation that makes no loop is kept.
    c = await _start(store, case, "C")
    pinned = await store.change(case, c, PRIYA, NOW, lambda x, look: with_citation(x, c, _cite(b, 1), look))
    await store.change(case, c, PRIYA, NOW, _plain(lambda x: without_entry(x, pinned.content.entries[0].id)))
    back = await store.restore(case, c, 2, PRIYA, LATER)
    assert [(e.ref, e.version) for e in back.content.entries] == [(b, 1)]

