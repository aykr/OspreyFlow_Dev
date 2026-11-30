"""What a run keeps in the run ledger beside it (`06_DECISIONS.md` ADR-127 decision 6 and
Amendment 5): the `LoadRecord` of each load it made, so a revert needs nothing but the ledger.

**When.** A load's record is written when its graph transaction commits (`LedgerSink.committed`,
called by `load_with_rules` straight after the commit), before the events, the geometry points, the
post-commit rules, the resolution jobs and the change stream, so a failure in any of them still
leaves the record. The geometry refs a load inserts are recorded just before they are inserted
(`LedgerSink.geometries`). The run's ledger row is started before the load, so each record is
appended to a row that already exists.

**Whose.** A plain run made one load. A pipeline run made one per source branch, each under its own
`load_id` and with its own source, so each is independently revertible (`BranchRunReport`); the
pipeline's own id has no events or links, and extract and enrich stages write inferred elements that
no load record covers yet. A release of held rows is a load of its own, recorded with the id of the
load that held the rows.

**Never returned.** The records hold ids of elements some readers may not see. No route returns
them: `RecipeRunStore` selects no record column into `RecipeRun`, the one shape the routes read
(`test_run_ledger_read_side.py`), and the routes that answer a load's report answer a view without
its id lists (`report_view`)."""

from __future__ import annotations

from collections.abc import Collection, Iterable, Mapping, Sequence
from contextlib import AbstractAsyncContextManager
from datetime import UTC, datetime
from typing import Protocol, overload

from services.ingest.engine import distinct_markings
from services.ingest.load_ledger import load_record_from_report
from services.ingest.snapshot_withdrawal import DroppedRow

from ontology.errors import HandlingSchemeError
from ontology.handling import HandlingScheme, principal_may_view
from schemas.domain import Handling, HeldRow, Principal
from schemas.ingest import (
    BranchRunReportView,
    LoadRecord,
    LoadReport,
    LoadReportView,
    PipelineRunReport,
    PipelineRunReportView,
    RejectionRecord,
    RowElements,
    SourceWatermark,
)


class _RunLedger(Protocol):
    async def add_record(
        self,
        run_id: str,
        record: LoadRecord,
        *,
        row_keys: Sequence[str] = (),
        row_key_fingerprint: str = "",
        row_elements: Mapping[str, RowElements] | None = None,
        withdrawn_row_keys: Sequence[str] = (),
    ) -> None: ...

    async def fingerprints(self, recipe_id: str, case: str) -> dict[str, int]: ...

    def hold_row_keys(self, recipe_id: str, case: str) -> AbstractAsyncContextManager[None]: ...

    async def kept_row_keys(self, recipe_id: str, case: str, keys: Sequence[str]) -> set[str]: ...

    async def add_geometries(self, run_id: str, load_id: str, refs: list[str]) -> None: ...

    async def add_rule_writes(
        self,
        run_id: str,
        load_id: str,
        *,
        node_ids: list[str],
        created_edge_ids: list[str],
        merged_edge_ids: list[str],
    ) -> None: ...

    async def mark_uncovered(self, run_id: str, load_id: str) -> None: ...

    async def watermark(
        self, recipe_id: str, case: str, source_id: str
    ) -> SourceWatermark | None: ...

    async def dropped_row_keys(
        self, recipe_id: str, case: str, *, present: Collection[str]
    ) -> Sequence[DroppedRow]: ...

    async def withdrawn_event_ids(self, load_id: str) -> list[str]: ...

    async def withdrawn_row_keys_among(
        self, recipe_id: str, case: str, keys: Sequence[str]
    ) -> set[str]: ...

    async def withdrawn_row_links(
        self, recipe_id: str, case: str, keys: Sequence[str]
    ) -> dict[str, dict[str, str]]: ...


class LedgerSink:
    """A load's way of writing to its run's ledger row: `committed` appends the load's record,
    `geometries` adds the refs of the points it inserts. One sink serves every branch of a pipeline
    run, so each branch's record is appended as its own graph transaction commits."""

    def __init__(
        self,
        ledger: _RunLedger,
        run_id: str,
        *,
        created_by: str,
        investigation_id: str,
        started_at: datetime,
        released_from: str | None = None,
    ) -> None:
        self._ledger = ledger
        self._run_id = run_id
        self._created_by = created_by
        self._investigation_id = investigation_id
        self._started_at = started_at
        self._released_from = released_from
        self.markings: list[Handling] = []

    async def committed(self, report: LoadReport, *, source: str) -> None:
        # The markings of what has committed so far, for a run that then fails (Amendment 26).
        self.markings = distinct_markings(self.markings, report.markings)
        # The record and the keys of the rows this load wrote go in together, in one transaction of
        # the ledger, after the graph's commit (ADR-127 decision 5): never a key for a row that did
        # not load, and never a record without the keys of the rows it loaded.
        await self._ledger.add_record(
            self._run_id,
            load_record_from_report(
                report,
                source=source,
                created_by=self._created_by,
                started_at=self._started_at,
                now=datetime.now(UTC),
                investigation_id=self._investigation_id,
                released_from=self._released_from,
            ),
            row_keys=report.kept_row_keys,
            row_key_fingerprint=report.row_key_fingerprint or "",
            # ADR-110 Amendment 8 point 2: what each kept row wrote, kept with its key.
            row_elements=report.kept_row_elements,
            withdrawn_row_keys=report.withdrawn_row_keys,
        )

    async def kept(self, recipe_id: str, case: str, keys: Sequence[str]) -> set[str]:
        return await self._ledger.kept_row_keys(recipe_id, case, keys)

    async def fingerprints(self, recipe_id: str, case: str) -> dict[str, int]:
        return await self._ledger.fingerprints(recipe_id, case)

    def hold_row_keys(self, recipe_id: str, case: str) -> AbstractAsyncContextManager[None]:
        return self._ledger.hold_row_keys(recipe_id, case)

    # ADR-110 Amendments 8 point 3 and 15: what a full snapshot's withdrawal asks of the ledger.
    async def dropped_row_keys(
        self, recipe_id: str, case: str, *, present: Collection[str]
    ) -> Sequence[DroppedRow]:
        return await self._ledger.dropped_row_keys(recipe_id, case, present=present)

    async def withdrawn_event_ids(self, load_id: str) -> list[str]:
        return await self._ledger.withdrawn_event_ids(load_id)

    async def withdrawn_row_keys_among(
        self, recipe_id: str, case: str, keys: Sequence[str]
    ) -> set[str]:
        return await self._ledger.withdrawn_row_keys_among(recipe_id, case, keys)

    async def withdrawn_row_links(
        self, recipe_id: str, case: str, keys: Sequence[str]
    ) -> dict[str, dict[str, str]]:
        return await self._ledger.withdrawn_row_links(recipe_id, case, keys)

    async def watermark(self, recipe_id: str, case: str, source_id: str) -> SourceWatermark | None:
        return await self._ledger.watermark(recipe_id, case, source_id)

    async def geometries(self, load_id: str, refs: Sequence[str]) -> None:
        await self._ledger.add_geometries(self._run_id, load_id, list(refs))

    async def rule_writes(
        self,
        load_id: str,
        *,
        node_ids: Sequence[str],
        created_edge_ids: Sequence[str],
        merged_edge_ids: Sequence[str],
    ) -> None:
        """What an alert raised after the commit wrote, added to the load's record."""
        await self._ledger.add_rule_writes(
            self._run_id,
            load_id,
            node_ids=list(node_ids),
            created_edge_ids=list(created_edge_ids),
            merged_edge_ids=list(merged_edge_ids),
        )

    async def uncovered(self, load_id: str) -> None:
        """An extract or enrich stage fed by this load wrote elements no record covers."""
        await self._ledger.mark_uncovered(self._run_id, load_id)


def released_from_of(held: Sequence[HeldRow]) -> str:
    """The one load the rows of a release were held by. Rows of two loads are not one release
    (`release_held_rows` refuses them too); this refuses them rather than name one of the two."""
    originals = {h.load_id for h in held}
    if len(originals) != 1:
        raise ValueError("a release names the rows of one load, and these are of several")
    return next(iter(originals))


def _load_view(report: LoadReport, reader: Principal, scheme: HandlingScheme) -> LoadReportView:
    fields = set(LoadReportView.model_fields) - {"rejections"}
    view = LoadReportView.model_validate(report.model_dump(include=fields))
    view.rejections = _readable_rejections(report.rejections, reader, scheme)
    return view


def may_see_counts(markings: Iterable[Handling], reader: Principal, scheme: HandlingScheme) -> bool:
    """Whether `reader` may view every one of `markings` (rule 3, ADR-127 Amendment 23): a count of
    what a load wrote includes each row it wrote, so it is shown only to a reader who may view the
    marking of each (a higher classification, or a restricted code of another unit, withholds
    it)."""
    try:
        return all(principal_may_view(m, reader, scheme) for m in markings)
    except HandlingSchemeError:
        # A stored marking the scheme does not know cannot be shown to be viewable: that run's
        # counts are withheld, and the listing it is in carries on (ADR-127 Amendment 26).
        return False


#: What stands in for a rejected row's `sample` where the reader may not read the row's marking.
SAMPLE_WITHHELD = (
    "withheld: the row is above your clearance or restricted to another unit "
    "(its row number and cause are shown)"
)


def _readable_rejections(
    rejections: Sequence[RejectionRecord], reader: Principal, scheme: HandlingScheme
) -> list[RejectionRecord]:
    """A rejection keeps its row number and its cause, and its `sample` (the whole row) only where
    the reader may view the row's marking (rule 3, ADR-127 Amendment 26). The marking itself is
    never returned. A rejection with no marking holds nothing of the row."""
    shown: list[RejectionRecord] = []
    for rejection in rejections:
        marking = rejection.marking
        # An unresolvable row is masked for everyone: a stand-in marking judged by unit could be
        # held by a unit an administrator creates.
        if rejection.sample_unreadable or (
            marking is not None and not may_see_counts([marking], reader, scheme)
        ):
            rejection = rejection.model_copy(update={"sample": SAMPLE_WITHHELD})
        shown.append(rejection.model_copy(update={"marking": None, "sample_unreadable": False}))
    return shown


@overload
def report_view(
    report: LoadReport, reader: Principal, scheme: HandlingScheme
) -> LoadReportView: ...


@overload
def report_view(
    report: PipelineRunReport, reader: Principal, scheme: HandlingScheme
) -> PipelineRunReportView: ...


def report_view(
    report: LoadReport | PipelineRunReport, reader: Principal, scheme: HandlingScheme
) -> LoadReportView | PipelineRunReportView:
    """A report as a route answers `reader`: its counts and words, and none of the id lists (rules 3
    and 7). A link an earlier load wrote, listed as merged into, would be told to the loader whether
    or not they may read it.

    **And no count at all** where the reader may not view every marking the load's rows were
    written at (`report.markings`; a pipeline's is the union over its branches): `withheld` is set,
    every count is zero and the lists are empty, as the ledger's own view does (rule 3, ADR-127
    Amendment 23). The ids and the name of the recipe and load are not counts and stay."""
    withheld = not may_see_counts(report.markings, reader, scheme)
    if isinstance(report, LoadReport):
        if withheld:
            # ADR-140 decision 16: the expert steps are disclosed in every run report, withheld or
            # not: they are the pipeline's settings, never a count or a row's value.
            return LoadReportView(
                load_id=report.load_id,
                recipe_id=report.recipe_id,
                recipe_version=report.recipe_version,
                expert_steps=report.expert_steps,
                # IS4f: which named rows a release left held, said to the releaser, who may read
                # each (the store's filter let them name it); words, never a count of the load.
                release_notes=report.release_notes,
                withheld=True,
            )
        return _load_view(report, reader, scheme)
    expert_steps = [d for b in report.branches for d in b.report.expert_steps]
    if withheld:
        return PipelineRunReportView(
            load_id=report.load_id,
            recipe_id=report.recipe_id,
            recipe_version=report.recipe_version,
            expert_steps=expert_steps,
            withheld=True,
        )
    data = report.model_dump(
        include=set(PipelineRunReportView.model_fields) - {"branches", "rejections"}
    )
    data.pop("expert_steps", None)
    return PipelineRunReportView(
        **data,
        expert_steps=expert_steps,
        rejections=_readable_rejections(report.rejections, reader, scheme),
        branches=[
            BranchRunReportView(
                source_id=b.source_id,
                source_label=b.source_label,
                report=_load_view(b.report, reader, scheme),
            )
            for b in report.branches
        ],
    )
