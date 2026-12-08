"""FC11's merge: one case's verified submitted items, one load into the case's dataset (R94; B3's
ADR-143 Amendment 10 decisions 3, 5, 6 and 7; the conductor's C-0520 and Q3 (a)).

**What a merge is.** A load, written as a promotion's commit is (decision 7, "merging is a load"):
one graph transaction, all or nothing, recorded in the promotions registry with its own trigger
(`submitted_merge`), so the dataset's Runs list it and `revert_promotion` takes it back as one. Each
item goes *Verified* → *Merged* through the store's own `merge` (the two-person rule, from
*Verified* only), and takes `promoted_at`, so its adder no longer edits it.

**In order, each its own call site:**
1. **Rule 3, the first line:** the store's query gives the case's *Verified* submissions the merger
   may view (`of_case(..., state="verified")`); a chosen item not among them, hidden or missing or
   not *Verified*, is the missing item's answer.
2. **The two-person rule** (decision 3): never the item's adder or verifier, said in words, whatever
   the rights.
3. **The dataset:** the case's own (`Promotions._target`), and only one of its Authors merges into
   it (the promotion decision's gate, ADR-143 decision 10).
4. **Rule 3, the second line:** each item read through the graph as the merger (`Promotions._seen`);
   one they may not read is the missing item's answer too.
5. **A node's pictures** ride with it: only those its verifier read (`Boards.merge_pictures`, R127
   Q4's review M1).
6. **The promotion's own checks** (`_problems`, `_plan`): the model, the composites, the gazetteer;
   a link goes only with both its ends, each in the dataset already or merged in the same load, or
   it waits (`link_waits`, its end named).
7. **The dry run** stops here, counted, with nothing written.
8. **The merge:** each item claimed first (`merge`), so two merges at once never load one item; then
   the record and the load. Anything that fails after a claim gives every claim back
   (`merge_given_back`), so a refused or failed load leaves every item *Verified*, its verification
   kept, and the dataset as it was.

**New types** (C-0520, Q1 (a)): a chosen type proposal is accepted into the dataset's model (basis
*Direct*, its verifier's comment the reason) and that version made live with *Make live*'s steps,
before the items load; only by a holder of `accept_types` and `edit_target_model` (each named when
missing), only over a live model with no draft open, and a link of a new type goes only with its
type (`type_waits`). All or nothing, literally (C-0919): the accepts go into a draft the merge opens
itself, discarded if anything fails before *Make live*; a failure after it makes the previous
version live again by *Make live*'s own path, audited as restored after a failed merge; every claim
goes back. A revert of a merge that succeeded takes back the load, not the type.

**Rule 5:** the load writes the elements as they are (`promote_elements` adds the dataset, nothing
else), so a merge confirms nothing: an `inferred` element stays `inferred`.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass

from schemas.domain import Principal
from schemas.rights import Right, rights_for

from .boards import Boards
from .link_types import LinkTypeService, ProposalStatus
from .promotion_store import PromotionRecord
from .promotions import PromotionRefused, Promotions, _Read
from .submissions import SubmissionRefused, SubmissionStore
from .target_models import TargetModelStore

GIVEN_BACK = "The load failed, and nothing was written."

logger = logging.getLogger(__name__)


class MergeRefused(Exception):
    """A merge refused, said in words: `code` and `message` for the route, with its status, and the
    right it needs where that is the reason (REQ-044)."""

    def __init__(self, code: str, message: str, status: int, *, right: str | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.right = right


class MergeItemMissing(Exception):
    """A chosen item the merger may not merge for a reason they may not be told: hidden, missing,
    not *Verified*, or not theirs to read. The route answers it word for word as a missing item
    (rule 3)."""


@dataclass(frozen=True)
class MergeOutcome:
    dry_run: bool
    case_id: str
    dataset_id: str
    dataset_name: str
    nodes: int
    links: int
    pictures: int
    new_types: tuple[str, ...]
    #: Where a new type goes with the merge: the live version now, and the one the merge makes.
    model_from: int | None = None
    model_to: int | None = None
    load_id: str | None = None
    promotion_id: str | None = None


#: C-0520: a merge that makes a model version live needs the rights the Model tab's *Add it to the
#: draft model* and *Make live* ask, each named when missing.
MODEL_RIGHTS: tuple[tuple[Right, str], ...] = (
    (Right.ACCEPT_TYPES, "add a new type to the dataset's model"),
    (Right.EDIT_TARGET_MODEL, "make a version of the dataset's model live"),
)


async def merge_submitted(
    *,
    promotions: Promotions,
    boards: Boards,
    submissions: SubmissionStore,
    link_types: LinkTypeService | None,
    models: TargetModelStore,
    make_live: Callable[[str, int], Awaitable[object]],
    restore_previous: Callable[[str, int], Awaitable[object]],
    case_id: str,
    item_ids: Sequence[str],
    merger: Principal,
    confirm: bool,
) -> MergeOutcome:
    """The dry run (`confirm` false: counted, nothing written) or the merge of `item_ids`, one
    case's: its new types first, made live in the dataset's model (`make_live`, *Make live*'s own
    steps), then its items as one load."""
    chosen = list(dict.fromkeys(item_ids))
    if not chosen:
        raise MergeRefused("nothing_chosen", "Choose at least one item to merge.", 422)
    # 1. Rule 3's first line: the store's query, the state and the reader's filter in one WHERE.
    held_rows = await submissions.of_case(case_id, merger, boards.scheme, state="verified")
    verified = {s.item_id: s for s in held_rows}
    if any(i not in verified for i in chosen):
        raise MergeItemMissing
    types_chosen = [i for i in chosen if verified[i].kind == "type_proposal"]
    elements = [i for i in chosen if i not in types_chosen]
    # 2. The two-person rule, before anything about the dataset or the graph is asked.
    for item_id in chosen:
        held = verified[item_id]
        if merger.id in (held.added_by, held.verified_by):
            raise MergeRefused(
                "own_item",
                "You added this item, so another person must merge it."
                if held.added_by == merger.id
                else "You verified this item, so a third person must merge it.",
                409,
            )
    # 3. The dataset, and its Authors alone.
    dataset, refused = await promotions._target(case_id)
    if dataset is None:
        raise MergeRefused(
            "nothing_to_merge_into", refused or "This case has no dataset to merge into.", 409
        )
    if not await promotions.is_author_of(dataset.id, merger):
        raise MergeRefused(
            "not_an_author", "Only one of the dataset's Authors can merge into it.", 403
        )
    # 4. The case's new types, as the merger reads them (`case_types`): each pending proposal's
    # name and the label its links are written under. A chosen one not among them is missing.
    pending: dict[str, str] = {}
    new_types: dict[str, tuple[str, str]] = {}
    if link_types is not None:
        for name, offered in (await link_types.case_types(case_id, merger)).items():
            if offered.proposal_id is not None:
                pending[offered.storage_name] = offered.proposal_id
                if offered.proposal_id in types_chosen:
                    new_types[offered.proposal_id] = (name, offered.storage_name)
    if any(p not in new_types for p in types_chosen):
        raise MergeItemMissing
    model_from: int | None = None
    if new_types:
        # C-0520's gate: the rights that make a version live, each named; then a live model to
        # add to, and no draft already open (making a version live makes the whole draft live).
        held_rights = rights_for(merger.roles)
        for right, doing in MODEL_RIGHTS:
            if right not in held_rights:
                raise MergeRefused(
                    "right_required",
                    f"Merging a new type needs the right to {doing}, which you do not hold.",
                    403,
                    right=right.value,
                )
        live = await models.live(dataset.id)
        if live is None:
            raise MergeRefused(
                "no_live_model",
                f"{dataset.name} has no live model yet: make its first version live on the Model "
                "tab before merging a new type into it.",
                409,
            )
        if await models.draft(dataset.id) is not None:
            raise MergeRefused(
                "draft_open",
                f"{dataset.name}'s model has a draft open: make it live or discard it on the Model "
                "tab first, so that this merge makes live only its own new types.",
                409,
            )
        model_from = live.version
    # 5. Rule 3's second line: each element read through the graph as the merger.
    seen = {r.item.item_id: r for r in await promotions._seen(case_id, None, merger)}
    if any(i not in seen for i in elements):
        raise MergeItemMissing
    # 6. A node's pictures: only those its verifier read, and the merger may read (one they may
    # not stays behind, on the board).
    reads: list[_Read] = [seen[i] for i in elements]
    riding: list[str] = []
    for item_id in elements:
        if seen[item_id].item.kind != "node":
            continue
        try:
            pictures = await boards.merge_pictures(case_id, item_id, by=merger.id)
        except SubmissionRefused as refusal:
            raise MergeRefused(refusal.code, str(refusal), 409) from refusal
        riding += [p.item_id for p in pictures if p.item_id in seen]
    reads += [seen[p] for p in riding]
    # 7. New types first: a link of a new type goes only with its type (or after it).
    going = {storage for _name, storage in new_types.values()}
    for read in reads:
        written = getattr(read.element, "type", None)
        if read.item.kind != "node" and written in pending and written not in going:
            # R154 (rule 3): the type is named, and said to wait for its verification, only when
            # the merger may view its proposal's submission row, as the queue lists it.
            viewable = {
                s.item_id for s in await submissions.of_case(case_id, merger, boards.scheme)
            }
            if pending[written] in viewable:
                words = (
                    f"{promotions._label(read)} waits for its new type, "
                    f"{str(written).split('__')[0]}, to be verified and merged with it: new types "
                    "come first."
                )
            else:
                words = f"{promotions._label(read)} waits for its type: new types come first."
            raise MergeRefused("type_waits", words, 422)
    # 8. The promotion's own checks, on exactly what goes. A link of a type this merge makes live
    # is not refused for being outside the model it is about to join; every other check stands.
    problems = await promotions._problems(reads, dataset, case_id, merger)
    for read in reads:
        if getattr(read.element, "type", None) in going:
            problems[read.item.item_id] = [
                p for p in problems[read.item.item_id] if p[0] != "types"
            ]
    goes, left = await promotions._plan(reads, problems, elements, dataset, merger)
    waiting = [x for x in left if x.item_id in elements]
    if waiting:
        # R154 (rule 3): an end is named only as the queue names it, by a submission row the
        # merger may view, read through the store's own line as the merger; and only one that
        # does not go.
        viewable = {s.item_id for s in await submissions.of_case(case_id, merger, boards.scheme)}
        named = viewable - {r.item.item_id for r in reads}
        raise MergeRefused("link_waits", _waits(waiting[0].item_id, seen, promotions, named), 422)
    nodes = sum(1 for r in goes if r.item.kind == "node")
    pictures_going = sum(1 for r in goes if r.item.kind == "picture")
    outcome = MergeOutcome(
        dry_run=not confirm,
        case_id=case_id,
        dataset_id=dataset.id,
        dataset_name=dataset.name,
        nodes=nodes,
        links=len(goes) - nodes - pictures_going,
        pictures=pictures_going,
        new_types=tuple(name for name, _storage in new_types.values()),
        model_from=model_from,
        model_to=None if model_from is None else model_from + 1,
    )
    if not confirm:
        return outcome
    # 9. All or nothing, literally (C-0919): each claimed first; the types accepted into a draft
    # the merge opens itself and made live; then the load. Anything that fails before the load is
    # committed leaves the model exactly as the merge found it: its own draft discarded, or, once
    # *Make live* has run, the previous version made live again by *Make live*'s own path; and
    # every claim given back. A load that committed before something after it raised is in the
    # dataset: its claims stand, and the model with them (review3's S4).
    claimed: list[str] = []
    opened_version: int | None = None
    statuses: dict[str, ProposalStatus] = {}
    record = None
    done = None
    try:
        for item_id in chosen:
            await submissions.merge(item_id, by=merger.id)
            claimed.append(item_id)
        if new_types:
            assert link_types is not None
            statuses = {p.id: p.status for p in await link_types.dataset_proposals(dataset.id)}
            draft = await models.open_draft(dataset.id, merger)
            opened_version = draft.version
            for proposal_id in new_types:
                reason = verified[proposal_id].verified_comment or "Verified."
                await link_types.accept(
                    dataset.id, proposal_id, merger, basis="direct", reason=reason
                )
            draft = await models.draft(dataset.id) or draft
            await make_live(dataset.id, draft.version)
            await link_types.refresh()
        if goes:
            record = await promotions._record(
                trigger="submitted_merge", case_id=case_id, board_id=None, dataset=dataset,
                layer_id=goes[0].item.dataset_id, proposer=merger, goes=goes, left=[],
                submitted=True,
            )  # fmt: skip
            done = await promotions._commit(record, by=merger.id)
    except BaseException as failed:
        if record is not None and await _committed(promotions, record.id):
            raise
        await _undo(
            dataset_id=dataset.id, models=models, link_types=link_types, promotions=promotions,
            record=record,
            restore_previous=restore_previous, submissions=submissions, merger=merger,
            opened_version=opened_version, model_from=model_from, statuses=statuses,
            type_names=[name for name, _storage in new_types.values()], claimed=claimed,
        )  # fmt: skip
        if isinstance(failed, SubmissionRefused):
            raise MergeRefused(failed.code, str(failed), 409) from failed
        raise
    if done is None:
        return outcome
    return MergeOutcome(**{**outcome.__dict__, "load_id": done.load_id, "promotion_id": done.id})


async def _undo(
    *,
    dataset_id: str,
    models: TargetModelStore,
    link_types: LinkTypeService | None,
    promotions: Promotions,
    record: PromotionRecord | None,
    restore_previous: Callable[[str, int], Awaitable[object]],
    submissions: SubmissionStore,
    merger: Principal,
    opened_version: int | None,
    model_from: int | None,
    statuses: dict[str, ProposalStatus],
    type_names: Sequence[str],
    claimed: Sequence[str],
) -> None:
    """A failed merge undone, each step decided by the state as it is now, never by how far the
    merge thought it got (review3's second pass, M1), and each in its own `try`, so one that fails
    is logged and the rest still run, the claims always last given back:
    0. the load's own record, if still awaiting review, rejected;
    1. the merge's own draft, if it is still open, discarded;
    2. the version the merge found, if another is live, made live again (*Make live*'s own path);
    3. each proposal the merge moved from pending given back to pending (M2);
    4. every claim given back, *Verified* again."""

    async def step(what: str, act: Callable[[], Awaitable[object]]) -> None:
        try:
            await act()
        except Exception:
            logger.exception("a failed merge into %s: undoing %s failed", dataset_id, what)

    async def the_record() -> None:
        # The load's own record, if nothing closed it: an open promotion keeps its items from every
        # later merge (`_pending_items`), so a record still awaiting review is rejected.
        if record is None:
            return
        held = await promotions.store.get(record.id)
        if held is not None and held.status == "awaiting_review":
            await promotions.reject(held, was="awaiting_review", by=merger.id, reason=GIVEN_BACK)

    async def the_draft() -> None:
        held = await models.draft(dataset_id)
        if opened_version is not None and held is not None and held.version == opened_version:
            await models.discard_draft(dataset_id, merger)

    async def the_version() -> None:
        # Only the merge's own version (its draft, made live as `opened_version`): a later one is
        # someone else's, left as it is and logged (review3's third pass, M1; C-0956).
        live = await models.live(dataset_id)
        if model_from is None or live is None or live.version == model_from:
            return
        if live.version == opened_version:
            await restore_previous(dataset_id, model_from)
        else:
            logger.error(
                "a failed merge into %s: version %s is live, not the merge's own %s: left as it is",
                dataset_id, live.version, opened_version,
            )  # fmt: skip

    async def the_proposals() -> None:
        # Only while the model in force no longer holds the merge's types (restored, or never made
        # live): a type left in force stays accepted, so its items alone wait (M2); and only the
        # merge's own types and those merged into them (S1).
        if link_types is None:
            return
        live = await models.live(dataset_id)
        in_force = {
            e.name for e in (live.extensions if live is not None else []) if e.retired_in is None
        }
        if statuses and not (set(type_names) & in_force):
            await link_types.reopen_after_a_failed_merge(dataset_id, statuses, names=type_names)
        else:
            await link_types.refresh()

    await step("its load's record", the_record)
    await step("its draft", the_draft)
    await step("its model version", the_version)
    await step("its new types", the_proposals)
    for item_id in claimed:
        await step(
            f"the claim on {item_id}",
            lambda item_id=item_id: submissions.merge_given_back(  # type: ignore[misc]
                item_id, by=merger.id, words=GIVEN_BACK
            ),
        )


async def _committed(promotions: Promotions, promotion_id: str) -> bool:
    """Whether the load's record says committed: its graph transaction committed (`_commit` marks a
    load whose graph commit then fails rejected, so a committed record is a load in the dataset)."""
    held = await promotions.store.get(promotion_id)
    return held is not None and held.status == "committed"


def _waits(item_id: str, seen: dict[str, _Read], promotions: Promotions, nameable: set[str]) -> str:
    """ "<link> waits for <end> to be verified and merged with it: a link goes only with both its
    ends." The end named is a drawn item of the case the merger may read, whose submission row they
    may view, and that does not go (`nameable`, R154: as the queue's `waits_for`); with none such,
    the words name no end, so they never say a submission exists that the merger may not see."""
    link = seen[item_id]
    ends = {link.item.source, link.item.target}
    named = [
        promotions._label(r) for r in seen.values()
        if r.item.kind == "node" and r.item.element_id in ends and r.item.item_id in nameable
    ]  # fmt: skip
    if named:
        return (
            f"{promotions._label(link)} waits for {named[0]} to be verified and merged with it: "
            "a link goes only with both its ends."
        )
    return f"{promotions._label(link)} waits for its ends: a link goes only with both its ends."


__all__ = [
    "GIVEN_BACK",
    "MergeItemMissing",
    "MergeOutcome",
    "MergeRefused",
    "PromotionRefused",
    "merge_submitted",
]
