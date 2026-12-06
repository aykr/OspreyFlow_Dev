"""The packs' migration into dossiers (FS4; the owner's ruling R98; the draft ADR-152 Amendment 7,
Decision 1; the conductor's direction of 6 December 2026, 14:16). Run once, by nothing at start: the
change that removes the Packs place (FC12) runs it, as FE11 runs `migrate_briefs`.

Each pack becomes one dossier with the pack's id. A pack already migrated, or an id already a
dossier's, is left alone, so a second run makes nothing twice.

- **Versions (point 1).** Each published pack version becomes a dossier version, in order, and the
  pack's draft becomes the latest version.
- **Items (point 4).**
  - An entity becomes an item, its caption the comment.
  - An assessment becomes the folded assessment's dossier (its id kept, R97 Decision 3), folded
    from the snapshot if it is not there yet, and cited at version 1.
  - A trend becomes a saved result built from the pack's frozen snapshot, never recomputed.
  - An alert becomes an item for each node it names, with "Cited by alert ‹id›" in the comment.
  - Each keeps the handlings it rested on in the pack.
- **Notes (point 3).** They are joined, in order, into the conclusion's words, each with its marking
  written before it. The dossier rests on each note's handlings (`DossierContent.rests_on`), so a
  note's marking still decides who reads it.
- **A published version (point 2) is the owner's to rule.** `published_versions` has no default:
  - `close_without_confidence`: the version is closed as Supported with no confidence and
    published, and a withdrawn one is withdrawn with its reason;
  - `not_published`: the version stays a working version, and nothing is published.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from schemas.domain import Handling, Judgement

from .dossiers import (
    Conclusion,
    DossierContent,
    DossierStore,
    EntryKind,
    Publication,
    StoredEntry,
    content_from_judgement,
)
from .packs import PackStore, StoredPackItem
from .saved_results import SavedResult, SavedResultStore

PublishedVersions = Literal["close_without_confidence", "not_published"]


async def _content(
    case_id: str,
    title: str,
    items: list[StoredPackItem],
    *,
    closed: bool,
    dossiers: DossierStore,
    results: SavedResultStore,
) -> DossierContent:
    entries: list[StoredEntry] = []
    seen: set[tuple[str, str]] = set()
    notes: list[str] = []
    rests_on: list[Handling] = []

    def add(
        kind: EntryKind,
        ref: str,
        comment: str,
        handlings: list[Handling],
        version: int | None = None,
    ) -> None:
        if (kind, ref) in seen:
            return
        seen.add((kind, ref))
        entries.append(
            StoredEntry(
                id=f"pack-{len(entries)}-{ref}",
                kind=kind,
                side="for",
                ref=ref,
                version=version,
                comment=comment,
                handlings=handlings,
            )  # fmt: skip
        )

    for item in items:
        if item.entity is not None:
            add("item", item.entity.node_id, item.entity.caption, list(item.handlings))
        elif item.assessment is not None:
            a = item.assessment
            judgement = Judgement(
                id=a.judgement_id, investigation_id=case_id, statement=a.statement,
                probability_band=a.probability_band, supporting=a.supporting,
                contradicting=a.contradicting, author=a.author, created_at=a.created_at,
            )  # fmt: skip
            await dossiers.fold(
                case_id, a.judgement_id, a.author, a.created_at, content_from_judgement(judgement)
            )
            add("dossier", a.judgement_id, "", [], version=1)
        elif item.trend is not None:
            result_id = f"pack-trend-{item.id}"
            if await results.get(case_id, result_id) is None:
                figures = item.trend
                await results.save(
                    SavedResult(
                        id=result_id,
                        investigation_id=case_id,
                        kind="trend",
                        title=figures.definition.title,
                        summary=(
                            f"{figures.result.events} events over {figures.definition.weeks} weeks"
                        ),
                        inputs={"trend_id": item.trend_id},
                        found=figures.model_dump(mode="json"),
                        handlings=list(item.handlings),
                        saved_by=item.added_by,
                        saved_at=item.added_at,
                    )  # fmt: skip
                )
            add("result", result_id, "", list(item.handlings))
        elif item.alert is not None:
            for entity in item.alert.entities:
                add(
                    "item",
                    entity.node_id,
                    f"Cited by alert {item.alert.alert_id}",
                    list(item.handlings),
                )
        elif item.note is not None:
            notes.append(f"({item.marking}) {item.note}")
            rests_on += list(item.handlings)
    words = "\n\n".join(notes)
    if closed and not words:
        words = f"Migrated from the pack “{title}”"
    return DossierContent(
        hypothesis=title.strip() or "A pack",
        status="supported" if closed else "working",
        entries=entries,
        conclusion=Conclusion(text=words, confidence=None) if words else None,
        rests_on=rests_on,
    )


async def migrate_packs(
    packs: PackStore,
    dossiers: DossierStore,
    results: SavedResultStore,
    *,
    published_versions: PublishedVersions,
) -> int:
    """Each pack not yet a dossier becomes one; how many were made."""
    made = 0
    for pack in await packs.every_pack():
        if await dossiers.latest(pack.investigation_id, pack.id) is not None:
            continue
        closed = published_versions == "close_without_confidence"
        versions: list[tuple[str, datetime, DossierContent]] = []
        publications: list[Publication] = []
        for summary in pack.versions:
            held = await packs.version(pack.id, summary.version)
            if held is None:
                continue
            content = await _content(
                pack.investigation_id, pack.title, held.items, closed=closed,
                dossiers=dossiers, results=results,
            )  # fmt: skip
            versions.append((held.published_by, held.published_at, content))
            if closed:
                publications.append(
                    Publication(
                        dossier_id=pack.id,
                        investigation_id=pack.investigation_id,
                        version=len(versions),
                        published_by=held.published_by,
                        published_at=held.published_at,
                        withdrawn_by=held.withdrawn_by,
                        withdrawn_at=held.withdrawn_at,
                        withdrawal_reason=held.withdrawal_reason,
                    )  # fmt: skip
                )
        draft = await _content(
            pack.investigation_id, pack.title, await packs.items(pack.id), closed=False,
            dossiers=dossiers, results=results,
        )  # fmt: skip
        versions.append((pack.created_by, pack.updated_at, draft))
        if await dossiers.import_dossier(
            pack.investigation_id,
            pack.id,
            versions,
            publications,
        ):
            made += 1
    return made


__all__ = ["PublishedVersions", "migrate_packs"]
