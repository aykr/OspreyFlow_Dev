"""The dossiers as each reader reads them, and as each person changes them (FS2; R96, R97; the draft
ADR-128 Amendment 7, Decision 2; rule 3; rule 4: every read path here has its access case).

The store decides in its query who reads a dossier (`test_dossier_store.py`); this suite proves the
service on top of it, with the graph read as the reader as its second line. The fake graph refuses
what the adapter refuses (rule 15): a node whose handling the reader may not view is not there, for
`get_node` and `get_nodes` alike, and a superseded node only through `include_superseded`.

Each invariant and the case that fails without it:
- a reader not shown every item a dossier has cited is not shown the dossier at all: not listed,
  not readable, no title for FS5's questions
  (`test_a_reader_not_shown_every_item_is_not_shown_the_dossier`);
- an item reclassified since it was cited hides the dossier too, though its stored handling would
  pass the query (`test_an_item_reclassified_since_hides_the_dossier`);
- a cited dossier the reader may not read is left out entirely: no entry, no count, no marking
  (`test_a_cited_dossier_the_reader_cannot_read_is_left_out`);
- the marking is the highest of everything shown, a cited dossier's own marking included
  (`test_the_marking_is_the_highest_of_what_it_cites`);
- a cited dossier changed since its pin says so, and nothing moves the pin but the person
  (`test_a_newer_version_of_a_cited_dossier_is_said`);
- an item is read as its adder: one they may not see is refused as one that is not there, and its
  handling is the one the graph gave them (`test_an_item_is_read_as_its_adder`);
- a dossier cited must be one the person may read (`test_citing_a_dossier_you_cannot_read_is_refused`);
- each version says what changed, naming only what this reader is shown
  (`test_each_version_says_what_changed_to_this_reader`);
- compare sets a version beside now, row by row (`test_compare_sets_a_version_beside_now`);
- FS5's questions resolve their dossiers here, an assessment folded keeping its id
  (`test_the_case_purpose_resolves_dossiers_here`);
- a question named must be one of this case's (`test_a_dossier_addresses_only_this_cases_question`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime

import pytest
from services.api.case_purpose import InMemoryCasePurposes, with_question_added
from services.api.dossier_service import DossierService
from services.api.dossiers import (
    CitedDossierNotFoundError,
    DossierNotFoundError,
    InMemoryDossiers,
    ItemNotFoundError,
    NotPublishedError,
    QuestionNotInCaseError,
    content_from_judgement,
)

from ontology.handling import load_uk_le_scheme, principal_may_view
from ontology.yardstick import load_phia_yardstick
from schemas.domain import (
    AuditStub,
    Handling,
    Judgement,
    Node,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
)

SCHEME = load_uk_le_scheme()
NOW = datetime(2026, 12, 6, 13, 0, tzinfo=UTC)
CASE = "case-fenwick"
PRIYA = Principal(id="acct-priya", clearance="SECRET", org_unit="unit-1")
OFFICIAL_READER = Principal(id="acct-olu", clearance="OFFICIAL", org_unit="unit-1")


def _node(node_id: str, name: str, classification: str = "OFFICIAL", type_: str = "Person") -> Node:
    return Node(
        id=node_id,
        type=type_,
        properties={"name": name},
        provenance=Provenance(state=ProvenanceState.ASSERTED, first_seen=NOW,
                              sources=[SourceRef(document_id="doc-1", locator="row 1", excerpt_hash="h")]),
        handling=Handling(classification=classification, handling_code="P", originator="unit-1",
                          owning_unit="unit-1"),  # fmt: skip
        audit=AuditStub(created_at=NOW, created_by="seed"),
    )


class _Graph:
    """Refuses as the adapter does: a node is there for a principal only when they may view its
    handling; a superseded one only through `include_superseded`, which lifts nothing else."""

    def __init__(self, *nodes: Node, superseded: dict[str, str] | None = None) -> None:
        self.nodes = {n.id: n for n in nodes}
        self.superseded = superseded or {}

    def _sees(self, node: Node, who: Principal) -> bool:
        return principal_may_view(node.handling, who, SCHEME)

    async def get_node(self, node_id: str, principal: Principal, *, include_superseded: bool = False) -> Node | None:
        node = self.nodes.get(node_id)
        if node is None or not self._sees(node, principal):
            return None
        if node_id in self.superseded and not include_superseded:
            return None
        if node_id in self.superseded:
            return node.model_copy(update={"audit": node.audit.model_copy(update={"superseded_by": self.superseded[node_id]})})
        return node

    async def get_nodes(self, node_ids: Sequence[str], principal: Principal) -> list[Node]:
        return [n for i in node_ids if (n := await self.get_node(i, principal)) is not None]


VANCE = _node("node-vance", "Vance, Ryan")
HANDSET = _node("node-handset", "Seized handset", type_="Device")
FAIRLOP = _node("node-fairlop", "Fairlop, Dominic")
SECRET_SOURCE = _node("node-source", "Source 41", classification="SECRET")


def _questions_of(purposes: InMemoryCasePurposes):  # noqa: ANN202
    async def ids(case_id: str) -> set[str]:
        return {q.id for q in (await purposes.get(case_id)).questions}

    return ids


def _service(graph: _Graph, purposes: InMemoryCasePurposes | None = None) -> DossierService:
    ids = iter(f"id-{n:03d}" for n in range(1000))
    return DossierService(
        InMemoryDossiers(), graph, SCHEME, load_phia_yardstick().labels(),
        questions=_questions_of(purposes or InMemoryCasePurposes()), now=lambda: NOW, new_id=lambda: next(ids),
    )  # fmt: skip


async def test_a_reader_not_shown_every_item_is_not_shown_the_dossier() -> None:
    service = _service(_Graph(VANCE, SECRET_SOURCE))
    open_one = await service.start(CASE, PRIYA, "Vance runs the supply")
    await service.add_item(CASE, open_one.id, PRIYA, "node-vance", "for", "Found in his cell.")
    hidden = await service.start(CASE, PRIYA, "A source names the supplier")
    await service.add_item(CASE, hidden.id, PRIYA, "node-source", "for", "")
    # Taking the secret item out leaves it in version 2, so the dossier stays hidden.
    read = await service.read(CASE, hidden.id, PRIYA)
    await service.take_out(CASE, hidden.id, PRIYA, read.entries[0].id)

    assert [d.id for d in await service.list_dossiers(CASE, OFFICIAL_READER)] == [open_one.id]
    assert {d.id for d in await service.list_dossiers(CASE, PRIYA)} == {open_one.id, hidden.id}
    with pytest.raises(DossierNotFoundError):
        await service.read(CASE, hidden.id, OFFICIAL_READER)
    with pytest.raises(DossierNotFoundError):
        await service.history(CASE, hidden.id, OFFICIAL_READER)
    assert await service.title(CASE, hidden.id, OFFICIAL_READER) is None
    assert await service.title(CASE, hidden.id, PRIYA) == "A source names the supplier"
    assert await service.title("another-case", open_one.id, PRIYA) is None


async def test_an_item_reclassified_since_hides_the_dossier() -> None:
    graph = _Graph(VANCE)
    service = _service(graph)
    dossier = await service.start(CASE, PRIYA, "Vance runs the supply")
    await service.add_item(CASE, dossier.id, PRIYA, "node-vance", "for", "")
    graph.nodes["node-vance"] = _node("node-vance", "Vance, Ryan", classification="SECRET")
    assert await service.list_dossiers(CASE, OFFICIAL_READER) == []
    with pytest.raises(DossierNotFoundError):
        await service.read(CASE, dossier.id, OFFICIAL_READER)


async def test_a_cited_dossier_the_reader_cannot_read_is_left_out() -> None:
    service = _service(_Graph(VANCE, HANDSET, SECRET_SOURCE))
    inner = await service.start(CASE, PRIYA, "A source names the supplier")
    await service.add_item(CASE, inner.id, PRIYA, "node-source", "for", "")
    outer = await service.start(CASE, PRIYA, "A family network organises the throw-overs")
    await service.add_item(CASE, outer.id, PRIYA, "node-vance", "for", "")
    await service.add_item(CASE, outer.id, PRIYA, "node-handset", "against", "")
    await service.cite(CASE, outer.id, PRIYA, inner.id, 2, "for", "The source says so.")

    seen = await service.read(CASE, outer.id, OFFICIAL_READER)
    assert [(e.kind, e.title) for e in seen.entries] == [("item", "Vance, Ryan"), ("item", "Seized handset")]
    assert inner.id not in seen.model_dump_json()
    (row,) = await service.list_dossiers(CASE, OFFICIAL_READER)
    assert (row.for_count, row.against_count) == (1, 1)
    assert seen.marking == "OFFICIAL"

    full = await service.read(CASE, outer.id, PRIYA)
    assert [(e.kind, e.title) for e in full.entries][-1] == ("dossier", "A source names the supplier")
    (row,) = [r for r in await service.list_dossiers(CASE, PRIYA) if r.id == outer.id]
    assert (row.for_count, row.against_count) == (2, 1)


async def test_the_marking_is_the_highest_of_what_it_cites() -> None:
    service = _service(_Graph(VANCE, SECRET_SOURCE))
    inner = await service.start(CASE, PRIYA, "A source names the supplier")
    await service.add_item(CASE, inner.id, PRIYA, "node-source", "for", "")
    outer = await service.start(CASE, PRIYA, "Vance runs the supply")
    await service.add_item(CASE, outer.id, PRIYA, "node-vance", "for", "")
    assert (await service.read(CASE, outer.id, PRIYA)).marking == "OFFICIAL"
    await service.cite(CASE, outer.id, PRIYA, inner.id, 2, "for", "")
    read = await service.read(CASE, outer.id, PRIYA)
    assert read.marking == "SECRET"
    assert [e.marking for e in read.entries] == ["OFFICIAL", "SECRET"]
    empty = await service.start(CASE, PRIYA, "Cites nothing yet")
    assert (await service.read(CASE, empty.id, PRIYA)).marking == SCHEME.classification[0]


async def test_a_newer_version_of_a_cited_dossier_is_said() -> None:
    service = _service(_Graph(VANCE, HANDSET))
    inner = await service.start(CASE, PRIYA, "Vance has the handset")
    outer = await service.start(CASE, PRIYA, "Vance runs the supply")
    await service.cite(CASE, outer.id, PRIYA, inner.id, 1, "for", "")
    await service.add_item(CASE, inner.id, PRIYA, "node-handset", "for", "")
    (cited,) = (await service.read(CASE, outer.id, PRIYA)).entries
    assert (cited.version, cited.latest_version) == (1, 2)
    await service.use_version(CASE, outer.id, PRIYA, cited.id, 2)
    (cited,) = (await service.read(CASE, outer.id, PRIYA)).entries
    assert (cited.version, cited.latest_version) == (2, 2)


async def test_an_item_is_read_as_its_adder() -> None:
    service = _service(_Graph(VANCE, SECRET_SOURCE))
    dossier = await service.start(CASE, OFFICIAL_READER, "Vance runs the supply")
    with pytest.raises(ItemNotFoundError):  # one not there for the adder, a 404
        await service.add_item(CASE, dossier.id, OFFICIAL_READER, "node-source", "for", "")
    with pytest.raises(ItemNotFoundError):
        await service.add_item(CASE, dossier.id, OFFICIAL_READER, "node-nobody-holds", "for", "")
    added = await service.add_item(CASE, dossier.id, OFFICIAL_READER, "node-vance", "for", "")
    assert (added.entries[0].title, added.entries[0].detail, added.entries[0].marking) == (
        "Vance, Ryan", "Person", "OFFICIAL",
    )  # fmt: skip
    stored = await service.store.latest(CASE, dossier.id)
    assert stored is not None and stored.content.entries[0].handlings == [VANCE.handling]


async def test_citing_a_dossier_you_cannot_read_is_refused() -> None:
    service = _service(_Graph(VANCE, SECRET_SOURCE))
    hidden = await service.start(CASE, PRIYA, "A source names the supplier")
    await service.add_item(CASE, hidden.id, PRIYA, "node-source", "for", "")
    mine = await service.start(CASE, OFFICIAL_READER, "Vance runs the supply")
    with pytest.raises(CitedDossierNotFoundError):
        await service.cite(CASE, mine.id, OFFICIAL_READER, hidden.id, 1, "for", "")
    with pytest.raises(CitedDossierNotFoundError):
        await service.cite(CASE, mine.id, OFFICIAL_READER, "no-such-dossier", 1, "for", "")


async def test_each_version_says_what_changed_to_this_reader() -> None:
    service = _service(_Graph(VANCE, FAIRLOP, SECRET_SOURCE))
    inner = await service.start(CASE, PRIYA, "A source names the supplier")
    await service.add_item(CASE, inner.id, PRIYA, "node-source", "for", "")
    dossier = await service.start(CASE, PRIYA, "Vance runs the supply")
    await service.add_item(CASE, dossier.id, PRIYA, "node-vance", "for", "")
    await service.add_item(CASE, dossier.id, PRIYA, "node-fairlop", "against", "He may be the receiver.")
    await service.add_gap(CASE, dossier.id, PRIYA, "No forensic report on the handset yet.")
    await service.cite(CASE, dossier.id, PRIYA, inner.id, 2, "for", "")
    await service.restore(CASE, dossier.id, PRIYA, 2)

    def said(rows) -> list[tuple[int, list[str]]]:  # noqa: ANN001
        return [(r.version, r.changes) for r in rows]

    assert said(await service.history(CASE, dossier.id, PRIYA)) == [
        (1, ["Started the dossier"]),
        (2, ["Added Vance, Ryan as evidence for"]),
        (3, ["Added Fairlop, Dominic as evidence against"]),
        (4, ["Added a gap"]),
        (5, ["Cited the dossier “A source names the supplier” as evidence for"]),
        (6, ["Restored version 2"]),
    ]
    to_official = said(await service.history(CASE, dossier.id, OFFICIAL_READER))
    assert to_official[4] == (5, ["Changed the dossier"])
    assert "A source names" not in repr(to_official)


async def test_compare_sets_a_version_beside_now() -> None:
    service = _service(_Graph(VANCE, FAIRLOP))
    dossier = await service.start(CASE, PRIYA, "Vance runs the supply")
    await service.add_item(CASE, dossier.id, PRIYA, "node-vance", "for", "")
    await service.add_item(CASE, dossier.id, PRIYA, "node-fairlop", "against", "")
    rows = {r.label: r for r in await service.compare(CASE, dossier.id, PRIYA, 2)}
    assert rows["Hypothesis"].then == rows["Hypothesis"].now == ["Vance runs the supply"]
    assert not rows["Hypothesis"].changed
    assert rows["Items"].then == ["For: Vance, Ryan"]
    assert rows["Items"].now == ["For: Vance, Ryan", "Against: Fairlop, Dominic"]
    assert rows["Items"].changed
    assert rows["Conclusion"].now == ["None"]
    with pytest.raises(LookupError):
        await service.compare(CASE, dossier.id, PRIYA, 9)


async def test_the_case_purpose_resolves_dossiers_here() -> None:
    service = _service(_Graph(VANCE))
    judgement = Judgement(
        id="judgement-0001", investigation_id=CASE, statement="Vance runs the supply",
        probability_band="likely", supporting=["node-vance"], author=PRIYA.id, created_at=NOW,
    )  # fmt: skip
    assert await service.fold(judgement) is True
    assert await service.title(CASE, "judgement-0001", OFFICIAL_READER) == "Vance runs the supply"
    assert content_from_judgement(judgement).entries[0].ref == "node-vance"


async def test_a_dossier_addresses_only_this_cases_question() -> None:
    purposes = InMemoryCasePurposes()
    await purposes.update(CASE, lambda p: with_question_added(p, "q-1", "Who orchestrates?", PRIYA.id, NOW))
    await purposes.update("other", lambda p: with_question_added(p, "q-9", "Elsewhere?", PRIYA.id, NOW))
    service = _service(_Graph(), purposes)
    made = await service.start(CASE, PRIYA, "Vance runs the supply", question_id="q-1")
    assert made.question_id == "q-1"
    with pytest.raises(QuestionNotInCaseError):
        await service.start(CASE, PRIYA, "Elsewhere", question_id="q-9")
    with pytest.raises(QuestionNotInCaseError):
        await service.set_question(CASE, made.id, PRIYA, "q-9")


# --- publishing (FS4; R98; the draft ADR-152 Amendment 7, Decision 2) ---------------------------------------------------------


async def _closed_dossier(service: DossierService, hypothesis: str, *nodes: str) -> str:
    made = await service.start(CASE, PRIYA, hypothesis)
    for node in nodes:
        await service.add_item(CASE, made.id, PRIYA, node, "for", "")
    await service.conclude(CASE, made.id, PRIYA, "On the evidence, yes.", "likely")
    await service.close(CASE, made.id, PRIYA, "supported")
    return made.id


async def test_a_closed_dossier_is_published_and_read_as_published() -> None:
    from services.api.dossiers import NotClosedError, NotPublishedError

    service = _service(_Graph(VANCE, HANDSET, SECRET_SOURCE))
    working = await service.start(CASE, PRIYA, "Still working")
    with pytest.raises(NotClosedError):
        await service.publish(CASE, working.id, PRIYA)
    dossier = await _closed_dossier(service, "Vance runs the supply", "node-vance")
    published = await service.publish(CASE, dossier, PRIYA)
    assert (published.version, published.status, published.confidence) == (4, "supported", "likely")
    # Reopened and changed afterwards: the published version is what readers read, unchanged.
    await service.reopen(CASE, dossier, PRIYA)
    await service.add_item(CASE, dossier, PRIYA, "node-handset", "for", "")
    read = await service.read_published(CASE, dossier, OFFICIAL_READER)
    assert (read.version, [e.title for e in read.entries], read.status) == (4, ["Vance, Ryan"], "supported")
    assert [p.dossier_id for p in await service.published(CASE, OFFICIAL_READER)] == [dossier]
    assert (await service.read(CASE, dossier, PRIYA)).published == [4]
    # Withdrawn: gone from what readers read; the version stays in the record.
    await service.withdraw(CASE, dossier, 4, PRIYA, "Superseded.")
    assert await service.published(CASE, OFFICIAL_READER) == []
    with pytest.raises(NotPublishedError):
        await service.read_published(CASE, dossier, OFFICIAL_READER)
    assert (await service.read(CASE, dossier, PRIYA, version=4)).status == "supported"


async def test_a_published_dossier_a_reader_may_not_read_is_not_there_for_them() -> None:
    service = _service(_Graph(VANCE, SECRET_SOURCE))
    hidden = await _closed_dossier(service, "A source names the supplier", "node-source")
    await service.publish(CASE, hidden, PRIYA)
    assert await service.published(CASE, OFFICIAL_READER) == []
    with pytest.raises(NotPublishedError):  # Published's one not-found answer (the F2/C4 review's S2)
        await service.read_published(CASE, hidden, OFFICIAL_READER)
    assert [p.dossier_id for p in await service.published(CASE, PRIYA)] == [hidden]


async def test_a_later_version_citing_a_hidden_item_never_hides_what_was_published() -> None:
    """R131 (S2): who reads a publication is decided by the published version and the versions before it. A version reopened
    after it that cites an item the reader may not see does not take the publication from Published, nor from its read; the
    working dossier is still not theirs (R120), and a publication made after the hidden item is not theirs either."""
    from services.api.dossiers import NotPublishedError

    service = _service(_Graph(VANCE, SECRET_SOURCE))
    dossier = await _closed_dossier(service, "Vance runs the supply", "node-vance")
    first = await service.publish(CASE, dossier, PRIYA)
    await service.reopen(CASE, dossier, PRIYA)
    await service.add_item(CASE, dossier, PRIYA, "node-source", "for", "")
    assert [(p.dossier_id, p.version) for p in await service.published(CASE, OFFICIAL_READER)] == [(dossier, first.version)]
    read = await service.read_published(CASE, dossier, OFFICIAL_READER)
    assert (read.version, [e.title for e in read.entries]) == (first.version, ["Vance, Ryan"])
    with pytest.raises(DossierNotFoundError):
        await service.read(CASE, dossier, OFFICIAL_READER)
    assert dossier not in [d.id for d in await service.list_dossiers(CASE, OFFICIAL_READER)]
    # Closed and published again, citing the hidden item: that publication is PRIYA's to read, not theirs.
    await service.conclude(CASE, dossier, PRIYA, "Yes, and a source agrees.", "likely")
    await service.close(CASE, dossier, PRIYA, "supported")
    second = await service.publish(CASE, dossier, PRIYA)
    assert [(p.dossier_id, p.version) for p in await service.published(CASE, OFFICIAL_READER)] == [(dossier, first.version)]
    theirs = await service.read_published(CASE, dossier, OFFICIAL_READER)
    assert theirs.version == first.version
    # Re-check M-R1 (rules 3 and 7): the frozen read lists only the publications this reader may read, up to the version sent.
    assert theirs.published == [first.version]
    assert (await service.read_published(CASE, dossier, PRIYA)).published == [first.version, second.version]
    assert (await service.read_published(CASE, dossier, PRIYA)).version == second.version
    # The first withdrawn: nothing published is theirs, and the read is Published's one not-found answer (the F2/C4 review's
    # S2: the same for a draft, a dossier not theirs, and none).
    await service.withdraw(CASE, dossier, first.version, PRIYA, "Superseded.")
    assert await service.published(CASE, OFFICIAL_READER) == []
    with pytest.raises(NotPublishedError):
        await service.read_published(CASE, dossier, OFFICIAL_READER)


async def test_a_cited_dossiers_later_version_never_hides_it_in_a_publication() -> None:
    """Re-check M-R2 (R131, the conductor's call): inside a publication, a cited dossier is shown when the version it pins is within
    what this reader may read of it; a later version of the cited dossier that cites a hidden item does not hide it."""
    service = _service(_Graph(VANCE, SECRET_SOURCE))
    cited = await _closed_dossier(service, "Vance runs the supply", "node-vance")
    citing = await service.start(CASE, PRIYA, "The supply runs through the wing")
    await service.cite(CASE, citing.id, PRIYA, cited, 4, "for", "")
    await service.conclude(CASE, citing.id, PRIYA, "Yes.", "likely")
    await service.close(CASE, citing.id, PRIYA, "supported")
    await service.publish(CASE, citing.id, PRIYA)
    await service.reopen(CASE, cited, PRIYA)
    await service.add_item(CASE, cited, PRIYA, "node-source", "for", "")
    (entry,) = (await service.read_published(CASE, citing.id, OFFICIAL_READER)).entries
    assert (entry.kind, entry.ref, entry.version, entry.title) == ("dossier", cited, 4, "Vance runs the supply")


async def test_a_withdrawal_needs_its_reason() -> None:
    from services.api.dossiers import DossierTextError

    service = _service(_Graph(VANCE))
    dossier = await _closed_dossier(service, "Vance runs the supply", "node-vance")
    await service.publish(CASE, dossier, PRIYA)
    with pytest.raises(DossierTextError, match="cannot be empty"):
        await service.withdraw(CASE, dossier, 4, PRIYA, "  ")


async def test_a_reopened_version_says_reopened_not_closed_as_working() -> None:
    """Review M1 (FS4): the version a Reopen makes reads "Reopened the dossier"; the close before it keeps "Closed as …"."""
    service = _service(_Graph(VANCE))
    dossier = await _closed_dossier(service, "Vance runs the supply", "node-vance")
    await service.reopen(CASE, dossier, PRIYA)
    rows = await service.history(CASE, dossier, OFFICIAL_READER)
    assert [r.changes for r in rows[-2:]] == [["Closed as Supported"], ["Reopened the dossier"]]


async def test_the_published_read_sends_only_what_was_published() -> None:
    """Review S3 (FS4; R100): a Reports viewer reading a publication learns no later version: the version sent as the latest is
    the published one, and a cited dossier's entry carries no live latest version."""
    service = _service(_Graph(VANCE))
    cited = await _closed_dossier(service, "Vance runs the supply", "node-vance")
    citing = await service.start(CASE, PRIYA, "The supply runs through the wing")
    await service.cite(CASE, citing.id, PRIYA, cited, 4, "for", "")
    await service.conclude(CASE, citing.id, PRIYA, "Yes.", "likely")
    await service.close(CASE, citing.id, PRIYA, "supported")
    published = await service.publish(CASE, citing.id, PRIYA)
    await service.reopen(CASE, citing.id, PRIYA)
    await service.reopen(CASE, cited, PRIYA)
    read = await service.read_published(CASE, citing.id, OFFICIAL_READER)
    assert (read.version, read.latest_version) == (published.version, published.version)
    (entry,) = read.entries
    assert (entry.version, entry.latest_version) == (4, None)
    # The working read still tells an editor of the newer version.
    live = await service.read(CASE, citing.id, PRIYA)
    assert live.entries[0].latest_version == 5


async def test_the_page_fixtures_version_words_are_the_services() -> None:
    """Review M1 (rule 15): the pages' fixture Conduit says each version's change in words it takes from
    `apps/pages/test/fixtures/dossier_versions/words.json`; each template there, filled in, is what the real service says."""
    import json
    from pathlib import Path

    words = json.loads((Path(__file__).resolve().parents[4] / "OspreyFlow_Core" / "apps" / "pages" / "test" / "fixtures"
                        / "dossier_versions" / "words.json").read_text(encoding="utf-8"))  # fmt: skip
    service = _service(_Graph(VANCE, HANDSET))

    async def last(dossier: str) -> list[str]:
        return (await service.history(CASE, dossier, PRIYA))[-1].changes

    cited = await _closed_dossier(service, "Vance runs the supply", "node-vance")
    made = await service.start(CASE, PRIYA, "The supply runs through the wing")
    said: dict[str, list[str]] = {"started": await last(made.id)}
    await service.add_item(CASE, made.id, PRIYA, "node-handset", "against", "")
    said["added"] = await last(made.id)
    await service.cite(CASE, made.id, PRIYA, cited, 3, "against", "")
    said["cited"] = await last(made.id)
    dossier_entry = next(e for e in (await service.read(CASE, made.id, PRIYA)).entries if e.kind == "dossier")
    await service.use_version(CASE, made.id, PRIYA, dossier_entry.id, 4)
    said["used_version"] = await last(made.id)
    gap = await service.add_gap(CASE, made.id, PRIYA, "Who pays him?")
    said["gap"] = await last(made.id)
    await service.remove_gap(CASE, made.id, PRIYA, gap.gaps[0].id)
    said["removed_gap"] = await last(made.id)
    await service.add_gap(CASE, made.id, PRIYA, "Who pays him?")
    await service.conclude(CASE, made.id, PRIYA, "Yes.", "likely")
    said["conclusion"] = await last(made.id)
    await service.close(CASE, made.id, PRIYA, "supported")
    said["closed_supported"] = await last(made.id)
    await service.reopen(CASE, made.id, PRIYA)
    said["reopened"] = await last(made.id)
    await service.close(CASE, made.id, PRIYA, "not_supported")
    said["closed_not_supported"] = await last(made.id)
    await service.reopen(CASE, made.id, PRIYA)
    await service.restore(CASE, made.id, PRIYA, 2)
    said["restored"] = await last(made.id)
    handset = next(e for e in (await service.read(CASE, made.id, PRIYA)).entries if e.kind == "item")
    await service.take_out(CASE, made.id, PRIYA, handset.id)
    said["took_out"] = await last(made.id)

    fill = {"title": "Seized handset", "side": "against", "dossier": "Vance runs the supply", "version": 4, "restored": 2}
    expected = {key: [t.format(**fill) for t in templates] for key, templates in words.items()}
    assert expected == said


async def test_a_published_rows_marking_is_the_frozen_reads_own() -> None:
    """The F2/C4 clearing review's M3 (a): a published dossier's marking, in the Published list and for each cited dossier inside
    its frozen read, is worked out as that read shows it: a dossier cited at a version the reader may read, though they may not
    read it now, counts at what it held then. Red before: the list said lower than the read, and the cited dossier's marking
    left out the dossier it cites."""
    sensitive = _node("node-ledger", "Ledger page", classification="OFFICIAL-SENSITIVE", type_="Document")
    service = _service(_Graph(VANCE, sensitive, SECRET_SOURCE))
    reader = Principal(id="acct-os", clearance="OFFICIAL-SENSITIVE", org_unit="unit-1")
    labels = load_phia_yardstick().labels()
    c = await service.start(CASE, PRIYA, "The ledger is the supplier's")
    await service.add_item(CASE, c.id, PRIYA, "node-ledger", "for", "")  # C v2: OFFICIAL-SENSITIVE
    b = await service.start(CASE, PRIYA, "The supplier pays the wing")
    await service.cite(CASE, b.id, PRIYA, c.id, 2, "for", "")  # B v2 cites C v2
    a = await service.start(CASE, PRIYA, "Vance runs the supply")
    await service.cite(CASE, a.id, PRIYA, b.id, 2, "for", "")
    await service.conclude(CASE, a.id, PRIYA, "The ledger and the payments agree.", labels[3])
    await service.close(CASE, a.id, PRIYA, "supported")
    await service.publish(CASE, a.id, PRIYA)
    # Later B and C each hold a SECRET item: this reader reads each only up to the version cited.
    await service.add_item(CASE, b.id, PRIYA, "node-source", "for", "")
    await service.add_item(CASE, c.id, PRIYA, "node-source", "for", "")
    read = await service.read_published(CASE, a.id, reader)
    (entry,) = read.entries
    assert (entry.title, entry.marking) == ("The supplier pays the wing", "OFFICIAL-SENSITIVE")
    assert read.marking == "OFFICIAL-SENSITIVE"
    (row,) = await service.published(CASE, reader)
    assert row.marking == read.marking


async def test_a_restore_cannot_bring_back_a_citation_the_restorer_may_not_cite() -> None:
    """The F2/C4 clearing review's S1: restoring a version is checked as citing is. A version that cites a dossier the restorer
    may not read now is refused (`CitedDossierNotFoundError`), as citing it would be, and nothing is written. Red before: the
    restore brought the citation back."""
    service = _service(_Graph(VANCE, SECRET_SOURCE))
    a = await service.start(CASE, PRIYA, "Vance runs the supply")
    b = await service.start(CASE, PRIYA, "The supplier pays the wing")
    cited = await service.cite(CASE, a.id, PRIYA, b.id, 1, "for", "")  # A v2 cites B v1
    await service.take_out(CASE, a.id, PRIYA, cited.entries[0].id)  # A v3
    await service.add_item(CASE, b.id, PRIYA, "node-source", "for", "")  # B: no longer OLU's to read
    with pytest.raises(CitedDossierNotFoundError):
        await service.restore(CASE, a.id, OFFICIAL_READER, 2)
    assert (await service.read(CASE, a.id, PRIYA)).version == 3
    # PRIYA may read B, so PRIYA's restore stands.
    assert [e.ref for e in (await service.restore(CASE, a.id, PRIYA, 2)).entries] == [b.id]
