"""Verify (`spec/09_INGEST_STUDIO.md` §5) — the dry run over a saved
`RowTemplate`, bridging a `StudioRecipeDraft` to `services/ingest/engine.py`'s
`dry_run_recipe`.

The same bounded sample Profile/Map already read (`ready_for_profile`, the
`generic-csv`-only connector gate, `resolve_source_handling` — all reused
from `studio_profile.py`/`studio_map.py`, not reimplemented). §5's own
access-control mechanism — an `on_match: reference` lookup going through
the ordinary `GraphPort.find_node` under the requesting principal — lives in
`dry_run_recipe` itself, not here; this module's own job is building the
recipe stub, grouping rejections by reason, and applying §3's
independent-minimums masking to whatever this run would *create* (a
referenced node's own values are never touched here — `find_node`'s access
filter already decided this principal may see that node at all).
"""

from __future__ import annotations

import asyncio
from collections import defaultdict
from collections.abc import Awaitable, Callable, Mapping, Sequence

from services.ingest.ceiling import DeploymentCeiling, refuse_rows_above_the_ceiling
from services.ingest.engine import RowKeys, dry_run_recipe
from services.ingest.pipeline import staging_from_pipeline
from services.ingest.profiler import DEFAULT_SAMPLE_SIZE, _shape_mask
from services.ingest.recipe_rules import RecipeRuleError, check_reference_matches
from services.ingest.reference_list_import import lists_for_run
from services.ingest.staged_run import dry_run_staged_recipe
from services.ingest.staging_catalogue import StagingError

from ontology.handling import HandlingScheme, principal_may_view
from ports.graph import GraphPort
from schemas.domain import Edge, EdgeWrite, Handling, Node, NodeWrite, OntologySchema, Principal
from schemas.ingest import (
    ExpertStepDisclosure,
    Recipe,
    RecipeDefaults,
    RejectionGroup,
    RejectionRecord,
    StudioRecipeDraft,
    VerifyEdgeCount,
    VerifyEntityCount,
    VerifyReport,
)
from schemas.monitoring import CheckNotJudged, WouldRaise

from .load_checks import as_writes, readable_in_full
from .studio_map import resolve_source_handling
from .studio_profile import (
    RecipeNotReadyForProfileError,
    connector_for,
    row_markings,
    sample_markings,
)
from .studio_profile import _read_rows as _read_recipe_rows
from .studio_staging import (
    DATASET_WITHHELD,
    WITHHELD,
    StagedTestInputs,
    source_tables,
    subscribed_in,
)

__all__ = ["JudgeChecks", "RowTemplateMissingError", "run_verify"]

#: ADR-133 decision 6: the pipeline's checks over what the sample would write, as `load_checks.
#: would_raise` judges them.
JudgeChecks = Callable[
    [Sequence[NodeWrite | EdgeWrite], Mapping[str, Node]],
    Awaitable[tuple[list[WouldRaise], list[CheckNotJudged], int]],
]

#: Rejection samples are capped per reason (studio_verify.py's own
#: `RejectionGroup.samples`) — `count` itself never is, so a reason with 400
#: rejections still reports 400, only the number of *samples* shown is
#: bounded. Matches `09_INGEST_STUDIO.md` §5: "grouped by cause with
#: samples", not "every rejected row listed".
_MAX_SAMPLES_PER_REASON = 5

#: What Test of a pipeline with no staging steps says when it withholds the run (rule 3; carried
#: from L1.4's independent review): the row template's own conditions and bindings could be used
#: to tell a hidden cell's value through the counts and rejections, so masking values is not enough.
TEST_WITHHELD = (
    "The test is withheld: some of the rows it reads are above your clearance or restricted to "
    "another unit, and the pipeline's own settings could be used to tell their values."
)


class RowTemplateMissingError(Exception):
    """Raised when Verify is invoked before Map has ever saved a row
    template — `09_INGEST_STUDIO.md` §3: "the studio does not let you map
    until it has run", and the same discipline applies one stage further:
    there is nothing to dry-run without a template."""


def _group_rejections(rejections: list[RejectionRecord]) -> list[RejectionGroup]:
    by_reason: dict[str, list[RejectionRecord]] = defaultdict(list)
    for rejection in rejections:
        by_reason[rejection.reason].append(rejection)
    return [
        RejectionGroup(
            reason=reason,
            count=len(records),
            samples=[
                r.model_copy(update={"marking": None}) for r in records[:_MAX_SAMPLES_PER_REASON]
            ],
        )
        for reason, records in by_reason.items()
    ]


def _mask_value(value: object) -> str:
    return _shape_mask(str(value))


def _masked_sample(rows: Sequence[Mapping[str, object]], row_index: int) -> str:
    """A rejected row as its sample reads, each value shape-masked and each column name kept."""
    if not 0 <= row_index < len(rows):
        return ""
    return str({name: _mask_value(value) for name, value in rows[row_index].items()})


async def run_verify(
    draft: StudioRecipeDraft,
    principal: Principal,
    scheme: HandlingScheme,
    graph: GraphPort,
    ontology: OntologySchema,
    *,
    row_keys: RowKeys | None = None,
    investigation_id: str | None = None,
    checks: JudgeChecks | None = None,
    locations: Sequence[str] | None = None,
    staging: StagedTestInputs | None = None,
) -> VerifyReport:
    """`row_keys` and `investigation_id` (ADR-127 decision 5): given the store of loaded rows and
    the case, the dry run counts the rows the run would skip by the draft's own `deduplicate`, as
    the run counts them, and writes nothing (it only asks the store which keys the case kept).

    `checks` (ADR-133 decision 6, stage (d)): the pipeline's checks on load, judging what the sample
    would write that this principal may read in full (`load_checks.would_raise`), writing nothing;
    their would-be alerts are reported beside the rejections.

    `locations` (build order step 30): the files a run of this recipe reads
    (`run_source.files_a_run_reads`), read here in the run's order, so Verify checks what the run
    will load — a pipeline's source node naming its own file once made Verify read the draft's
    while the run read the node's. Left out, the draft's own file, as before.

    `staging` (ADR-140 Amendment 12): for a pipeline with staging steps, the dataset's lists and
    the store their rows are kept in. Test then runs the steps over the first rows of each source
    and Map over the last table, as the load does (`staged_run.dry_run_staged_recipe`), so Test
    and the load reject the same rows. A rejection's sample is left empty: its refs say where."""
    if not draft.ready_for_profile:
        raise RecipeNotReadyForProfileError(draft.recipe_id)
    if draft.row_template is None:
        raise RowTemplateMissingError(draft.recipe_id)
    # ADR-127 Amendment 37: a reference the store cannot find would show here as "would create"
    # for every row, which is a mistake the author should be told, not a result.
    check_reference_matches(draft.row_template, ontology)

    source_handling = resolve_source_handling(draft)
    expert_steps: list[ExpertStepDisclosure] = []
    steps = staging_from_pipeline(draft.pipeline) if draft.pipeline is not None else None
    if steps and staging is None:
        raise RecipeRuleError(
            ["This pipeline has staging steps, which Test runs only with the dataset's lists."]
        )
    all_rows = (
        []
        if steps
        else (
            _read_recipe_rows(draft)
            if not locations
            else [
                row
                for location in locations
                for row in _read_recipe_rows(draft.model_copy(update={"source_location": location}))
            ]
        )
    )
    sampled = all_rows[:DEFAULT_SAMPLE_SIZE]
    sample_is_whole_source = len(all_rows) <= DEFAULT_SAMPLE_SIZE

    recipe = Recipe(
        id=draft.recipe_id,
        version=draft.version,
        label=draft.label,
        # Round 13bf: the profile's own settings, not just its id — `connector_for`'s own
        # docstring has the defect this replaces. It also raises
        # `ConnectorNotAvailableError` for an unavailable profile, which is the gate that
        # used to be an inline `{"generic-csv"}` set a few lines above.
        connector=connector_for(draft),
        # No publish-time staleness concept exists yet for a draft (Publish
        # is a later stage) — pinning to the live ontology's own version is
        # the same non-issue `studio_map.py`'s own recipe stub sidesteps,
        # not a claim this draft targets that version permanently.
        ontology_version=ontology.version,
        defaults=RecipeDefaults.for_source(draft.handling, draft.legal_basis),
        row_template=draft.row_template,
        deduplicate=draft.deduplicate,
    )

    if steps and staging is not None:
        recipe = recipe.model_copy(update={"staging": steps})
        assert draft.pipeline is not None
        # The drawer's sample's two guards (the orchestrator's review of L1.4, rules 3 and 4): the
        # reader writes the steps, so Test's counts and rejections over rows the reader may not view
        # could answer questions about a hidden value; and the files and lists are the dataset's,
        # read by a case that reads it. Either way Test, and the Map and Load Preview that run it,
        # give nothing of the run, refused in the drawer's words.
        if draft.dataset_id and draft.dataset_id not in (principal.datasets or []):
            raise RecipeRuleError([DATASET_WITHHELD])
        try:
            read = source_tables(
                draft, draft.pipeline, load_id="test", limit=DEFAULT_SAMPLE_SIZE + 1,
                declared=staging.declared,
            )  # fmt: skip
            # R226: a Lookup's lists are read from the store, off the event loop.
            lists = await asyncio.to_thread(
                lists_for_run,
                steps,
                staging.references,
                dataset_id=draft.dataset_id or "",
                storage=staging.storage,
                subscribed=subscribed_in(staging.references),
            )
        except StagingError as refused:
            raise RecipeRuleError(refused.problems) from refused
        tested_rows = [r for rows in read.raw.values() for r in rows[:DEFAULT_SAMPLE_SIZE]]
        if not sample_markings(draft, scheme, tested_rows).readable_by(principal, scheme):
            raise RecipeRuleError([WITHHELD])
        sample_is_whole_source = all(
            len(t.rows) <= DEFAULT_SAMPLE_SIZE for t in read.tables.values()
        )
        for table in read.tables.values():
            del table.rows[DEFAULT_SAMPLE_SIZE:]
        try:
            tested = await dry_run_staged_recipe(
                recipe,
                sources=read.tables,
                lists=lists,
                dataset_id=draft.dataset_id or "",
                subscribed=subscribed_in(staging.references),
                graph=graph,
                ontology=ontology,
                principal=principal,
                scheme=scheme,
                row_keys=row_keys,
                investigation_scope=investigation_id,
            )
        except StagingError as refused:
            raise RecipeRuleError(refused.problems) from refused
        result = tested.result
        expert_steps = tested.expert_steps
        sampled = tested_rows
        result.rejections = [r.model_copy(update={"sample": ""}) for r in result.rejections]
        result.rows_read = sum(len(t.rows) for t in read.tables.values())
    else:
        # The staged path's two guards, on the path without steps too (rules 3 and 4; carried from
        # L1.4's independent review): a case not reading the recipe's dataset is given nothing,
        # and neither is a reader not cleared for every row the sample reads.
        if draft.dataset_id and draft.dataset_id not in (principal.datasets or []):
            raise RecipeRuleError([DATASET_WITHHELD])
        if not sample_markings(draft, scheme, sampled).readable_by(principal, scheme):
            raise RecipeRuleError([TEST_WITHHELD])
        result = await dry_run_recipe(
            recipe,
            sampled,
            graph=graph,
            ontology=ontology,
            principal=principal,
            source=(locations[0] if locations else draft.source_location) or draft.recipe_id,
            scheme=scheme,
            row_keys=row_keys,
            investigation_scope=investigation_id,
        )
        # ADR-148 Amendment 3: the dry run judged the sample against the deployment's ceiling, as
        # the load judges every row, after the same `deduplicate` check. The rest of the file is
        # judged too, so a file the load would refuse is told here in its words, but only for an
        # author cleared to read every row of it: the refusal would otherwise tell of a row the
        # sample's guard keeps from them (rules 3 and 4). Off the loop, as the load's is.
        if not sample_is_whole_source and await asyncio.to_thread(
            lambda: sample_markings(draft, scheme, all_rows).readable_by(principal, scheme)
        ):
            await asyncio.to_thread(
                refuse_rows_above_the_ceiling, recipe, all_rows, DeploymentCeiling.from_env()
            )

    # Each simulated node and link is masked by its own resolved marking (ADR-127 decision 3: the
    # source's own is only the lowest a row may carry), and a rejected row, which resolved to none,
    # by every marking a row of the source may carry (`source_markings`).
    def may_view(marking: Handling) -> bool:
        return principal_may_view(marking, principal, scheme)

    def masked_by_own_marking(element: Node | Edge) -> bool:
        return not may_view(element.handling)

    values_masked = not may_view(source_handling)
    nodes = [
        node.model_copy(
            update={"properties": {k: _mask_value(v) for k, v in node.properties.items()}}
        )
        if node.id in result.created_node_ids and (values_masked or masked_by_own_marking(node))
        else node
        for node in result.nodes
    ]
    # Every edge is this run's own creation (§5: an edge has no
    # `match_on`/`on_match` to reference by).
    edges = [
        edge.model_copy(
            update={"properties": {k: _mask_value(v) for k, v in edge.properties.items()}}
        )
        if values_masked or masked_by_own_marking(edge)
        else edge
        for edge in result.edges
    ]

    def _row_masked(row_index: int) -> bool:
        # A row whose own marking this reader may not view, when the sample is to hand (a staged
        # Test's is not).
        return not steps and 0 <= row_index < len(sampled) and rejected_row_unreadable(row_index)

    def rejected_row_unreadable(row_index: int) -> bool:
        row = sampled[row_index] if 0 <= row_index < len(sampled) else None
        return not row_markings(draft, scheme, row).readable_by(principal, scheme)

    # A rejected row resolved to no marking: it is masked unless the principal may view every
    # marking *that row's* declared and bound cells could give (an unreadable one gives them all).
    # A staged Test's rejections carry no sample at all (their refs say where), so there is
    # nothing of a row to mask, and `sampled` is not the table their row numbers count in.
    rejections = [
        rejection.model_copy(update={"sample": _masked_sample(sampled, rejection.row_index)})
        if not steps and (values_masked or rejected_row_unreadable(rejection.row_index))
        else rejection
        for rejection in result.rejections
    ]
    shown = {n.id: n for n in nodes}
    would: tuple[list[WouldRaise], list[CheckNotJudged], int] = ([], [], 0)
    if checks is not None:
        created = [n for n in result.nodes if n.id in result.created_node_ids]
        readable_edges = [
            e for e in result.edges if not (values_masked or masked_by_own_marking(e))
        ]
        would = await checks(as_writes(readable_in_full(created, shown), readable_edges), shown)
    values_masked = (
        values_masked
        or nodes != result.nodes
        or edges != result.edges
        or rejections != result.rejections
    )

    return VerifyReport(
        rows_read=result.rows_read,
        rows_deduplicated=result.rows_deduplicated,
        rows_already_loaded=result.rows_already_loaded,
        would_hold=result.would_hold,
        # Slice 12: the matched value as the nodes show it: shape-masked for a reader who may not
        # clear the source, or where the item's own node is masked; a found node's value is the
        # store's, which `find_node` let this reader see.
        row_outcomes=[
            o.model_copy(update={"value": _mask_value(o.value)})
            if o.value is not None and (values_masked or _row_masked(o.row_index))
            else o
            for o in result.row_outcomes
        ],
        row_outcome_rows=result.row_outcome_rows,
        sample_is_whole_source=sample_is_whole_source,
        values_masked=values_masked,
        entities_by_type={
            name: VerifyEntityCount(created=c.created, referenced=c.referenced)
            for name, c in result.entities_by_type.items()
        },
        edges_by_type={
            name: VerifyEdgeCount(created=c.created) for name, c in result.edges_by_type.items()
        },
        rejections=_group_rejections(rejections),
        nodes=nodes,
        edges=edges,
        would_raise=would[0],
        checks_not_judged=would[1],
        checks_judged=would[2],
        expert_steps=expert_steps,
    )
