"""The case's History (FS7; the owner's ruling R96: "Case settings > History: case steps restorable,
dossier versions, data events never undone"; the final prototype's `casesettings` screen).

One list, newest first, of four kinds, composed from the build's own records for one reader:

- **Case steps** (the named-step history, `history.py`): what was in the case. Each offers "Restore
  to before this", which restores the nearest earlier step holding a snapshot (the restore route
  re-projects its bodies for the person restoring); the first step offers none. A step's label is
  fixed text with no number and no name (ADR-124 decision 8). A step holding no snapshot (an edit of
  the purpose and questions) is listed as a case event, never restorable.
- **Dossiers** (`dossier_service.py`): each version and each publication of a dossier this reader
  may read, worded as the dossier's own versions are for this reader. A dossier they may not read
  gives no entry and no count (rule 3).
- **Data** (FS1's submitted data, `submissions.py`): each event of each item submitted in the case,
  never undone; a mistake in the data is corrected by submitting again. An item the graph does not
  give this reader gives no entry and no count.
- **Case**: the case made, renamed, handed over (the access history), and the purpose's edits.

The counts are of what this reader is shown, never of what is stored (rule 7).
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from ontology.handling import HandlingScheme
from ports.graph import GraphPort
from schemas.domain import Principal

from .dossier_service import DossierService
from .evidence_brief import display_name
from .history import HistoryStepSummary
from .investigations import AccessHistoryEntry
from .submissions import SubmissionStore

HistoryKind = Literal["case_step", "dossier", "data", "case"]
KINDS: tuple[HistoryKind, ...] = ("case_step", "dossier", "data", "case")

DATA_WORDS = {
    "added": "Submitted",
    "verified": "Verified",
    "rejected": "Rejected, back to Added",
    "merged": "Merged into the dataset",
}
CASE_WORDS = {
    "create": "Created the case",
    "rename": "Renamed the case",
    "domains": "Changed the case's kinds of data",
    "pole": "Changed the case's kinds of data",
    "remove": "Removed the case",
    "grant": "Changed who can open the case",
    "revoke": "Changed who can open the case",
}


class HistoryEntry(BaseModel):
    at: datetime
    by: str
    by_name: str | None = None
    kind: HistoryKind
    what: str
    #: A case step's "Restore to before this": the step to restore, or none.
    restore_step: str | None = None
    #: A dossier entry's "Open": the dossier and its version.
    dossier_id: str | None = None
    version: int | None = None
    #: A data event: listed, never undone.
    never_undone: bool = False


class CaseHistory(BaseModel):
    entries: list[HistoryEntry] = Field(default_factory=list)
    #: How many of each kind this reader is shown.
    counts: dict[str, int] = Field(default_factory=dict)


Steps = Callable[[str], Awaitable[list[tuple[HistoryStepSummary, str]]]]
Access = Callable[[str], Awaitable[list[AccessHistoryEntry]]]
Names = Callable[[Iterable[str]], Awaitable[dict[str, str]]]


def _lower_first(text: str) -> str:
    return text[:1].lower() + text[1:]


class CaseHistoryService:
    def __init__(
        self,
        *,
        steps: Steps,
        dossiers: DossierService,
        submissions: SubmissionStore,
        graph: GraphPort,
        access: Access,
        names: Names,
        scheme: HandlingScheme,
    ) -> None:
        self._steps = steps
        self._dossiers = dossiers
        self._submissions = submissions
        self._graph = graph
        self._access = access
        self._names = names
        #: The deployment's handling scheme: B3's store decides in its own query which
        #: submitted items this reader is shown.
        self._scheme = scheme

    async def _step_entries(self, case_id: str) -> list[HistoryEntry]:
        out: list[HistoryEntry] = []
        before: str | None = None
        for step, by in await self._steps(case_id):
            if not step.restorable:
                out.append(HistoryEntry(at=step.created_at, by=by, kind="case", what=step.label))
                continue
            out.append(
                HistoryEntry(
                    at=step.created_at,
                    by=by,
                    kind="case_step",
                    what=step.label,
                    restore_step=before,
                )  # fmt: skip
            )
            before = step.id
        return out

    async def _dossier_entries(self, case_id: str, reader: Principal) -> list[HistoryEntry]:
        out: list[HistoryEntry] = []
        # Review S5: what the reader sees, worked out once for every dossier's rows.
        seen = await self._dossiers.seen_by(case_id, reader)
        rows = await self._dossiers.list_dossiers(case_id, reader, seen)
        titles = {row.id: row.hypothesis for row in rows}
        for row in rows:
            for version in await self._dossiers.history(case_id, row.id, reader, seen):
                said = "; ".join(_lower_first(c) for c in version.changes)
                out.append(
                    HistoryEntry(
                        at=version.made_at,
                        by=version.made_by,
                        kind="dossier",
                        what=f"Dossier “{row.hypothesis}”: version {version.version} ({said})",
                        dossier_id=row.id,
                        version=version.version,
                    )  # fmt: skip
                )
        for publication in await self._dossiers.store.publications(case_id):
            title = titles.get(publication.dossier_id)
            if title is None:
                continue
            out.append(
                HistoryEntry(
                    at=publication.published_at,
                    by=publication.published_by,
                    kind="dossier",
                    what=f"Published version {publication.version} of “{title}”",
                    dossier_id=publication.dossier_id,
                    version=publication.version,
                )  # fmt: skip
            )
            if publication.withdrawn_at is not None and publication.withdrawn_by is not None:
                out.append(
                    HistoryEntry(
                        at=publication.withdrawn_at,
                        by=publication.withdrawn_by,
                        kind="dossier",
                        what=f"Withdrew version {publication.version} of “{title}” from Published",
                        dossier_id=publication.dossier_id,
                        version=publication.version,
                    )  # fmt: skip
                )
        return out

    async def _data_entries(self, case_id: str, reader: Principal) -> list[HistoryEntry]:
        # Rule 3 in the store's query first (B3's `of_case`, as the reader), then the graph read
        # as the reader below.
        submitted = await self._submissions.of_case(case_id, reader, self._scheme)
        wanted = sorted({s.item_id for s in submitted})
        shown = {n.id: n for n in await self._graph.get_nodes(wanted, reader)} if wanted else {}
        out: list[HistoryEntry] = []
        for submission in submitted:
            node = shown.get(submission.item_id)
            if node is None:
                continue  # an item this reader may not see: no entry, no count (rule 3)
            for event in await self._submissions.history(submission.item_id):
                out.append(
                    HistoryEntry(
                        at=event.at,
                        by=event.by,
                        kind="data",
                        what=f"{DATA_WORDS.get(event.action, 'Changed')}: {display_name(node)}",
                        never_undone=True,
                    )  # fmt: skip
                )
        return out

    async def _case_entries(self, case_id: str) -> list[HistoryEntry]:
        """Made, renamed and the like; a handover is worded with its person's name in `read`."""
        out: list[HistoryEntry] = []
        for entry in await self._access(case_id):
            if entry.action in ("hand_over", "change_author"):
                continue
            out.append(
                HistoryEntry(
                    at=entry.changed_at,
                    by=entry.changed_by,
                    kind="case",
                    what=CASE_WORDS.get(entry.action, "Changed the case"),
                )  # fmt: skip
            )
        return out

    async def read(self, case_id: str, reader: Principal) -> CaseHistory:
        entries = await self._step_entries(case_id)
        entries += await self._dossier_entries(case_id, reader)
        entries += await self._data_entries(case_id, reader)
        entries += await self._case_entries(case_id)
        handed = [
            e for e in await self._access(case_id) if e.action in ("hand_over", "change_author")
        ]
        names = await self._names({e.by for e in entries} | {h.changed_by for h in handed}
                                  | {h.subject for h in handed})  # fmt: skip
        for h in handed:
            to = names.get(h.subject, "another person")
            verb = "Handed the case to" if h.action == "hand_over" else "Made the Author"
            entries.append(
                HistoryEntry(at=h.changed_at, by=h.changed_by, kind="case", what=f"{verb} {to}")
            )
        named = [e.model_copy(update={"by_name": names.get(e.by)}) for e in entries]
        named.sort(key=lambda e: e.at, reverse=True)
        return CaseHistory(
            entries=named, counts={k: sum(e.kind == k for e in named) for k in KINDS}
        )


__all__ = ["CaseHistory", "CaseHistoryService", "HistoryEntry", "HistoryKind"]
