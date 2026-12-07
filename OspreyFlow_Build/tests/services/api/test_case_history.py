"""The case's History (FS7; the owner's ruling R96: "Case settings > History: case steps restorable, dossier versions, data events
never undone"; the final prototype's `casesettings` screen, History). One list, newest first, of four kinds, each as this reader may
read it (rules 3 and 7), with a count of each kind of what this reader is shown.

The sources are the build's own: the named-step history (case steps), the dossiers (their versions and publications), FS1's
submitted data (its events) and the case's access history (made, renamed, handed over). The graph refuses as the adapter does
(`test_dossier_service._Graph`).

Each invariant and the case that fails without it:
- the four kinds come together, newest first, each worded, counted as shown (`test_the_four_kinds_come_together_newest_first`);
- a case step offers "Restore to before this": the nearest earlier step holding a snapshot, none for the first, and a step with no
  snapshot (the purpose's edits) is a case event, never restorable (`test_a_case_step_restores_to_the_step_before_it`);
- a data event is never undone, and one about an item the reader may not see is not there at all, nor counted
  (`test_a_data_event_about_a_hidden_item_is_not_there`);
- a dossier the reader may not read gives no entry, and its versions are not counted
  (`test_a_hidden_dossier_gives_no_entry`);
- a dossier's published version is an entry, and a withdrawn one says so (`test_publishing_is_in_the_history`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from services.api.case_history import CaseHistoryService
from services.api.dossier_service import DossierService
from services.api.dossiers import InMemoryDossiers
from services.api.history import HistoryStepSummary
from services.api.investigations import AccessHistoryEntry
from services.api.submissions import InMemorySubmissionStore

from ontology.handling import load_uk_le_scheme
from ontology.yardstick import load_phia_yardstick
from schemas.domain import Principal
from tests.services.api.test_dossier_service import SECRET_SOURCE, VANCE, _Graph, _node

SCHEME = load_uk_le_scheme()
CASE = "case-fenwick"
PRIYA = Principal(id="acct-priya", clearance="SECRET", org_unit="unit-1")
OLU = Principal(id="acct-olu", clearance="OFFICIAL", org_unit="unit-1")
DAY = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
ALIAS = _node("node-alias", "R. Vance")


def at(days: int, hours: int = 0) -> datetime:
    return DAY + timedelta(days=days, hours=hours)


NAMES = {"acct-priya": "Priya Shah", "acct-alex": "Alex Morgan", "acct-tom": "Tom Reid", "acct-demo": "Demo Analyst"}


async def names(who):  # noqa: ANN001, ANN201
    return {w: NAMES[w] for w in who if w in NAMES}


class _Clock:
    def __init__(self) -> None:
        self.now = at(0)

    def __call__(self) -> datetime:
        return self.now


async def _world(graph: _Graph) -> tuple[CaseHistoryService, DossierService, InMemorySubmissionStore, _Clock]:
    clock = _Clock()
    ids = iter(f"id-{n:03d}" for n in range(1000))

    async def no_questions(_case: str) -> set[str]:
        return set()

    dossiers = DossierService(
        InMemoryDossiers(), graph, SCHEME, load_phia_yardstick().labels(), questions=no_questions, names=names,
        now=clock, new_id=lambda: next(ids),
    )  # fmt: skip
    submissions = InMemorySubmissionStore()

    async def steps(case: str) -> list[tuple[HistoryStepSummary, str]]:
        if case != CASE:
            return []
        return [
            (HistoryStepSummary(id="s-1", label="Seeded", created_at=at(0, 1)), "acct-demo"),
            (HistoryStepSummary(id="s-2", label="Edited the purpose or questions", created_at=at(1), restorable=False), "acct-priya"),
            (HistoryStepSummary(id="s-3", label="Removed", created_at=at(2)), "acct-priya"),
            (HistoryStepSummary(id="s-4", label="Expanded", created_at=at(400)), "acct-priya"),  # after the real-clock data event
        ]

    async def access(case: str) -> list[AccessHistoryEntry]:
        return [
            AccessHistoryEntry(changed_at=at(0), changed_by="acct-demo", action="create", subject=CASE),
            AccessHistoryEntry(changed_at=at(2, 1), changed_by="acct-demo", action="hand_over", subject="acct-priya"),
        ]

    history = CaseHistoryService(
        steps=steps, dossiers=dossiers, submissions=submissions, graph=graph, access=access, names=names, scheme=SCHEME
    )
    return history, dossiers, submissions, clock


async def test_the_four_kinds_come_together_newest_first() -> None:
    history, dossiers, submissions, clock = await _world(_Graph(VANCE, ALIAS))
    clock.now = at(3)
    made = await dossiers.start(CASE, PRIYA, "Ryan Vance runs the handset supply on Wing F")
    clock.now = at(4)
    await dossiers.add_item(CASE, made.id, PRIYA, "node-vance", "for", "")
    await submissions.add("node-alias", case_id=CASE, dataset_id="ds-1", by="acct-priya", handlings=[ALIAS.handling])
    read = await history.read(CASE, OLU)
    kinds = [(e.kind, e.what) for e in read.entries]
    assert kinds[0] == ("case_step", "Expanded")
    assert ("dossier", "Dossier “Ryan Vance runs the handset supply on Wing F”: version 2 (added Vance, Ryan as evidence for)") in kinds
    assert ("dossier", "Dossier “Ryan Vance runs the handset supply on Wing F”: version 1 (started the dossier)") in kinds
    assert ("data", "Submitted: R. Vance") in kinds
    assert ("case", "Handed the case to Priya Shah") in kinds
    assert kinds[-1] == ("case", "Created the case")
    assert [e.at for e in read.entries] == sorted((e.at for e in read.entries), reverse=True)
    assert read.counts == {"case_step": 3, "dossier": 2, "data": 1, "case": 3}
    expanded = read.entries[0]
    assert (expanded.by, expanded.by_name) == ("acct-priya", "Priya Shah")
    submitted = next(e for e in read.entries if e.kind == "data")
    assert submitted.never_undone and submitted.restore_step is None


async def test_a_case_step_restores_to_the_step_before_it() -> None:
    history, _, _, _ = await _world(_Graph())
    read = await history.read(CASE, OLU)
    steps = {e.what: e for e in read.entries if e.kind == "case_step"}
    assert steps["Expanded"].restore_step == "s-3"
    assert steps["Removed"].restore_step == "s-1"  # the purpose's edit, between them, holds no snapshot
    assert steps["Seeded"].restore_step is None
    purpose = next(e for e in read.entries if e.what == "Edited the purpose or questions")
    assert (purpose.kind, purpose.restore_step) == ("case", None)


async def test_a_data_event_about_a_hidden_item_is_not_there() -> None:
    history, _, submissions, _ = await _world(_Graph(ALIAS, SECRET_SOURCE))
    await submissions.add("node-source", case_id=CASE, dataset_id="ds-1", by="acct-priya", handlings=[SECRET_SOURCE.handling])
    await submissions.verify("node-source", by="acct-alex", comment="Checked against the log.")
    await submissions.add("node-alias", case_id=CASE, dataset_id="ds-1", by="acct-priya", handlings=[ALIAS.handling])
    shown = await history.read(CASE, OLU)
    assert [e.what for e in shown.entries if e.kind == "data"] == ["Submitted: R. Vance"]
    assert shown.counts["data"] == 1
    assert "Source 41" not in repr(shown)
    cleared = await history.read(CASE, PRIYA)
    assert {e.what for e in cleared.entries if e.kind == "data"} == {
        "Submitted: R. Vance", "Submitted: Source 41", "Verified: Source 41",
    }  # fmt: skip


async def test_a_hidden_dossier_gives_no_entry() -> None:
    history, dossiers, _, _ = await _world(_Graph(VANCE, SECRET_SOURCE))
    hidden = await dossiers.start(CASE, PRIYA, "A source names the supplier")
    await dossiers.add_item(CASE, hidden.id, PRIYA, "node-source", "for", "")
    shown = await history.read(CASE, OLU)
    assert [e for e in shown.entries if e.kind == "dossier"] == []
    assert shown.counts["dossier"] == 0
    assert "A source names" not in repr(shown)
    assert (await history.read(CASE, PRIYA)).counts["dossier"] == 2


async def test_publishing_is_in_the_history() -> None:
    history, dossiers, _, clock = await _world(_Graph(VANCE))
    clock.now = at(3)
    made = await dossiers.start(CASE, PRIYA, "Callum Vance throws the packages himself")
    await dossiers.conclude(CASE, made.id, PRIYA, "No.", "unlikely")
    await dossiers.close(CASE, made.id, PRIYA, "not_supported")
    clock.now = at(4)
    await dossiers.publish(CASE, made.id, PRIYA)
    clock.now = at(6)
    await dossiers.withdraw(CASE, made.id, 3, PRIYA, "Superseded.")
    whats = [e.what for e in (await history.read(CASE, OLU)).entries if e.kind == "dossier"]
    assert "Published version 3 of “Callum Vance throws the packages himself”" in whats
    assert "Withdrew version 3 of “Callum Vance throws the packages himself” from Published" in whats
    assert "Dossier “Callum Vance throws the packages himself”: version 3 (closed as Not supported)" in whats
    opened = next(e for e in (await history.read(CASE, OLU)).entries if e.what.startswith("Published version 3"))
    assert (opened.dossier_id, opened.version) == (made.id, 3)


async def test_the_history_works_out_what_the_reader_sees_once() -> None:
    """Review S5 (FS7): one History read asks the dossier store what this reader may read once, not twice per dossier. The
    store's rule-3 query is `readable_through` since R131 (S2), which replaced `readable_ids` in `DossierService._seen`: counting
    the query no longer asked counted nothing, and this case failed on B5's own head before A2 was merged."""
    history, dossiers, _, _ = await _world(_Graph(VANCE))
    for hypothesis in ("One", "Two", "Three"):
        await dossiers.start(CASE, PRIYA, hypothesis)
    store = dossiers.store
    asked: list[str] = []
    real = store.readable_through

    async def counted(*args, **kwargs):  # noqa: ANN002, ANN003, ANN202
        asked.append("readable_through")
        return await real(*args, **kwargs)

    store.readable_through = counted  # type: ignore[method-assign]
    shown = await history.read(CASE, OLU)
    assert shown.counts["dossier"] == 3
    assert len(asked) == 1
