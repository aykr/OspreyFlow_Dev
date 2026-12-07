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

**Rule 5:** the load writes the elements as they are (`promote_elements` adds the dataset, nothing
else), so a merge confirms nothing: an `inferred` element stays `inferred`.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from schemas.domain import Principal

from .boards import Boards
from .promotions import PromotionRefused, Promotions, _Read
from .submissions import SubmissionRefused, SubmissionStore

GIVEN_BACK = "The load failed, and nothing was written."


class MergeRefused(Exception):
    """A merge refused, said in words: `code` and `message` for the route, with its status."""

    def __init__(self, code: str, message: str, status: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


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
    load_id: str | None = None
    promotion_id: str | None = None


async def merge_submitted(
    *,
    promotions: Promotions,
    boards: Boards,
    submissions: SubmissionStore,
    case_id: str,
    item_ids: Sequence[str],
    merger: Principal,
    confirm: bool,
) -> MergeOutcome:
    """The dry run (`confirm` false: counted, nothing written) or the merge of `item_ids`, one
    case's, as one load."""
    chosen = list(dict.fromkeys(item_ids))
    if not chosen:
        raise MergeRefused("nothing_chosen", "Choose at least one item to merge.", 422)
    # 1. Rule 3's first line: the store's query, the state and the reader's filter in one WHERE.
    held_rows = await submissions.of_case(case_id, merger, boards.scheme, state="verified")
    verified = {s.item_id: s for s in held_rows}
    if any(i not in verified for i in chosen):
        raise MergeItemMissing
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
    # 4. Rule 3's second line: each read through the graph as the merger.
    seen = {r.item.item_id: r for r in await promotions._seen(case_id, None, merger)}
    if any(i not in seen for i in chosen):
        raise MergeItemMissing
    # 5. A node's pictures: only those its verifier read, and the merger may read (one they may
    # not stays behind, on the board).
    reads: list[_Read] = [seen[i] for i in chosen]
    riding: list[str] = []
    for item_id in chosen:
        if seen[item_id].item.kind != "node":
            continue
        try:
            pictures = await boards.merge_pictures(case_id, item_id, by=merger.id)
        except SubmissionRefused as refusal:
            raise MergeRefused(refusal.code, str(refusal), 409) from refusal
        riding += [p.item_id for p in pictures if p.item_id in seen]
    reads += [seen[p] for p in riding]
    # 6. The promotion's own checks, on exactly what goes; a chosen link that cannot land waits.
    problems = await promotions._problems(reads, dataset, case_id, merger)
    goes, left = await promotions._plan(reads, problems, chosen, dataset, merger)
    waiting = [x for x in left if x.item_id in chosen]
    if waiting:
        raise MergeRefused("link_waits", _waits(waiting[0].item_id, seen, promotions), 422)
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
        new_types=(),
    )
    if not confirm:
        return outcome
    # 8. Each claimed first; every claim given back if anything after fails.
    claimed: list[str] = []
    try:
        for item_id in chosen:
            await submissions.merge(item_id, by=merger.id)
            claimed.append(item_id)
        record = await promotions._record(
            trigger="submitted_merge", case_id=case_id, board_id=None, dataset=dataset,
            layer_id=goes[0].item.dataset_id, proposer=merger, goes=goes, left=[], submitted=True,
        )  # fmt: skip
        done = await promotions._commit(record, by=merger.id)
    except BaseException as failed:
        for item_id in claimed:
            await submissions.merge_given_back(item_id, by=merger.id, words=GIVEN_BACK)
        if isinstance(failed, SubmissionRefused):
            raise MergeRefused(failed.code, str(failed), 409) from failed
        raise
    return MergeOutcome(**{**outcome.__dict__, "load_id": done.load_id, "promotion_id": done.id})


def _waits(item_id: str, seen: dict[str, _Read], promotions: Promotions) -> str:
    """ "<link> waits for <end> to be verified and merged with it: a link goes only with both its
    ends." The end named is a drawn item of the case the merger may read and that does not go; with
    none such, the words name no end."""
    link = seen[item_id]
    ends = {link.item.source, link.item.target}
    named = [
        promotions._label(r) for r in seen.values()
        if r.item.kind == "node" and r.item.element_id in ends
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
