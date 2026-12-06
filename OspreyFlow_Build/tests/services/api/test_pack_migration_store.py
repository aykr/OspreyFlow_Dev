"""The packs' migration into dossiers (FS4; R98; the draft ADR-152 Amendment 7, Decision 1; the conductor's direction of 14:16):
a run-once step, held like `migrate_briefs`, run by the change that removes the Packs place (FC12). Postgres: packs were only ever
kept there.

Each pack becomes one dossier, with the pack's id:
- each published version a dossier version, in order, and the draft the latest version (point 1);
- an entity an item; an assessment the folded assessment's dossier, cited at version 1; a trend a saved result built from the frozen
  snapshot, not recomputed; an alert an item per node it cites, its alert named in the comment (point 4);
- the notes joined into the conclusion, in order, each keeping its marking, so the dossier rests on it (point 3);
- **point 2 is the owner's:** a published version is either closed and published with no confidence (`close_without_confidence`), or
  kept as a working version and not published (`not_published`). The step takes the choice as an argument with no default, so it
  cannot run until he rules. Each way has its test.

Each invariant and the case that fails without it:
- a pack becomes a dossier with its id, versions in order, its items mapped (`test_a_pack_becomes_a_dossier_with_its_versions`);
- a note's marking still decides who reads the dossier (`test_a_notes_marking_still_decides_who_reads`);
- the owner's two ways (`test_a_published_version_closed_without_confidence_stays_published`,
  `test_a_published_version_not_published_stays_working`);
- a second run migrates nothing, and an existing dossier with the pack's id is left alone (`test_the_migration_runs_once`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import contextlib
from collections.abc import AsyncIterator
from datetime import UTC, datetime

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.dossiers import DossierStore, started
from services.api.pack_migration import migrate_packs
from services.api.packs import PackStore, StoredPackItem
from services.api.saved_results import SavedResultStore

from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from schemas.analytics import TrendResult
from schemas.domain import Handling, Principal
from schemas.packs import AssessmentSnapshot, EntitySnapshot
from schemas.trends import TrendDefinitionInput, TrendFigures

pytestmark = pytest.mark.store

SCHEME = load_uk_le_scheme()
NOW = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)
CASE = "case-fenwick"
PRIYA = Principal(id="acct-priya", clearance="SECRET", org_unit="unit-1")
OLU = Principal(id="acct-olu", clearance="OFFICIAL", org_unit="unit-1")


def _h(classification: str = "OFFICIAL") -> Handling:
    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


@contextlib.asynccontextmanager
async def _stores() -> AsyncIterator[tuple[PackStore, DossierStore, SavedResultStore]]:
    base = PostgresConfig.from_env().dsn
    schema = f"packmig_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    url = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    packs = await PackStore.connect(url)
    dossiers = await DossierStore.connect(url)
    results = await SavedResultStore.connect(url)
    try:
        yield packs, dossiers, results
    finally:
        for s in (packs, dossiers, results):
            await s.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


def _item(kind: str, *handlings: Handling, **fields: object) -> StoredPackItem:
    return StoredPackItem(id=new_id(), kind=kind, marking=(handlings or (_h(),))[0].classification, added_by=PRIYA.id,
                          added_at=NOW, handlings=list(handlings) or [_h()], **fields)  # fmt: skip


def _trend() -> TrendFigures:
    return TrendFigures(
        definition=TrendDefinitionInput(title="Throw-overs a week", event_types=["Incident"]),
        result=TrendResult(interval="week", measure="count", points=[], total=4, events=4),
        as_of=NOW, window_start=NOW,
    )  # fmt: skip


async def _pack(packs: PackStore) -> str:
    pack = await packs.create(CASE, "The handset supply on Wing F", PRIYA)
    await packs.add_item(pack.id, _item("entity", entity=EntitySnapshot(node_id="n-vance", entity_type="Person", name="Vance, Ryan", caption="Found in his cell.")))
    await packs.add_item(pack.id, _item("assessment", assessment=AssessmentSnapshot(
        judgement_id="judgement-0001", statement="Vance runs the supply", probability_band="likely",
        supporting=["n-vance"], author=PRIYA.id, created_at=NOW)))  # fmt: skip
    await packs.add_item(pack.id, _item("trend", trend_id="t-1", trend=_trend()))
    await packs.add_item(pack.id, _item("note", note="Seen at the fence twice."))
    await packs.publish(pack.id, PRIYA)
    await packs.add_item(pack.id, _item("note", _h("SECRET"), note="A source names the drop times."))
    return pack.id


async def test_a_pack_becomes_a_dossier_with_its_versions() -> None:
    async with _stores() as (packs, dossiers, results):
        pack_id = await _pack(packs)
        assert await migrate_packs(packs, dossiers, results, published_versions="not_published") == 1
        history = await dossiers.history(CASE, pack_id)
        assert [v.version for v in history] == [1, 2]  # the published version, then the draft
        first, draft = history
        assert first.content.hypothesis == "The handset supply on Wing F"
        assert [(e.kind, e.ref) for e in first.content.entries] == [
            ("item", "n-vance"), ("dossier", "judgement-0001"), ("result", first.content.entries[2].ref),
        ]  # fmt: skip
        assert first.content.entries[0].comment == "Found in his cell."
        assert first.content.entries[1].version == 1
        assert first.content.conclusion is not None and first.content.conclusion.text == "(OFFICIAL) Seen at the fence twice."
        assert draft.content.conclusion is not None and draft.content.conclusion.text == (
            "(OFFICIAL) Seen at the fence twice.\n\n(SECRET) A source names the drop times."
        )
        trend = await results.get(CASE, first.content.entries[2].ref)
        assert trend is not None and (trend.kind, trend.title, trend.found["result"]["events"]) == ("trend", "Throw-overs a week", 4)
        assessment = await dossiers.latest(CASE, "judgement-0001")
        assert assessment is not None and assessment.folded and assessment.content.hypothesis == "Vance runs the supply"


async def test_a_notes_marking_still_decides_who_reads() -> None:
    async with _stores() as (packs, dossiers, results):
        pack_id = await _pack(packs)
        await migrate_packs(packs, dossiers, results, published_versions="not_published")
        assert pack_id in await dossiers.readable_ids(CASE, PRIYA, SCHEME)
        assert pack_id not in await dossiers.readable_ids(CASE, OLU, SCHEME)


async def test_a_published_version_closed_without_confidence_stays_published() -> None:
    async with _stores() as (packs, dossiers, results):
        pack_id = await _pack(packs)
        await migrate_packs(packs, dossiers, results, published_versions="close_without_confidence")
        first = await dossiers.version(CASE, pack_id, 1)
        assert first is not None and first.content.status == "supported"
        assert first.content.conclusion is not None and first.content.conclusion.confidence is None
        assert [(p.dossier_id, p.version, p.withdrawn_at) for p in await dossiers.publications(CASE)] == [(pack_id, 1, None)]
        draft = await dossiers.latest(CASE, pack_id)
        assert draft is not None and draft.content.status == "working"


async def test_a_published_version_not_published_stays_working() -> None:
    async with _stores() as (packs, dossiers, results):
        pack_id = await _pack(packs)
        await migrate_packs(packs, dossiers, results, published_versions="not_published")
        first = await dossiers.version(CASE, pack_id, 1)
        assert first is not None and first.content.status == "working"
        assert await dossiers.publications(CASE) == []


async def test_the_migration_runs_once() -> None:
    async with _stores() as (packs, dossiers, results):
        await _pack(packs)
        taken = await packs.create(CASE, "Already a dossier", PRIYA)
        await dossiers.create(CASE, taken.id, PRIYA.id, NOW, started("An analyst's own dossier"))
        assert await migrate_packs(packs, dossiers, results, published_versions="not_published") == 1
        assert await migrate_packs(packs, dossiers, results, published_versions="not_published") == 0
        kept = await dossiers.latest(CASE, taken.id)
        assert kept is not None and kept.content.hypothesis == "An analyst's own dossier"
