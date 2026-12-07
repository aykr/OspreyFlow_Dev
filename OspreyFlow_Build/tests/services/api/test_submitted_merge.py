"""FC11's merge at the route (R94; B3's ADR-143 Amendment 10 decisions 3, 5, 6 and 7; the conductor's C-0520 and Q3 (a);
rules 3, 4 and 5). `POST /v1/submissions/merge` takes one case's chosen verified items, each with the content token the
merger's queue showed (`{case_id, items: [{item_id, content}], confirm}`):
- `confirm: false` is the dry run: what would go, counted, and nothing written
  (`test_the_dry_run_counts_what_would_go_and_writes_nothing`);
- `confirm: true` is one load into the case's dataset, through the promotions registry (trigger `submitted_merge`, so Runs
  lists it and it reverts as one); each item *Merged* by the merger, out of the queue, and no longer editable
  (`test_a_merge_is_one_load_its_items_merged_by_the_merger_and_kept`);
- never the item's adder or verifier (`test_the_adder_and_the_verifier_never_merge`); an item not *Verified*, or not in the
  merger's queue, is the missing item's 404 (`test_an_item_not_verified_is_the_missing_items_answer`);
- (rule 3) an item the merger may not read answers word for word as a missing one, nothing written
  (`test_an_item_the_merger_may_not_read_is_never_told`);
- only one of the dataset's Authors merges into it (`test_only_an_author_of_the_dataset_merges_into_it`);
- the content its verifier verified, or nothing (`test_an_item_changed_since_the_queue_was_read_is_refused`);
- a link goes only with both its ends (`test_a_link_whose_end_does_not_land_waits`);
- all or nothing: a load that fails gives every claim back (`test_a_load_that_fails_writes_nothing_and_gives_the_claims_back`);
- (rule 5) a merge confirms nothing: an `inferred` element is `inferred` after it
  (`test_a_merge_confirms_nothing_model_made`);
- (rule 4) `merge_submitted` is asked first (`test_merge_needs_the_right_to_merge_submitted_data`).
THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from services.api.app import app
from services.api.investigations import AccessLevel
from services.api.submissions import InMemorySubmissionStore

from schemas.domain import ProvenanceState

from .test_boards import K, _as, _item, _link
from .test_promotions import pw as pw  # noqa: F401  (the promotions' world)
from .test_promotions import world as world  # noqa: F401
from .test_submission_routes import MISSING

MERGE = "/v1/submissions/merge"


@pytest.fixture
def subs(pw: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> Iterator[InMemorySubmissionStore]:  # noqa: F811
    """A plain store: every item here is drawn after submitted data began, so it reaches the dataset by Verify and Merge
    alone. Dana, Erin and Fred, Data engineers of the unit, work case K (R90; this world's fake is granted it)."""
    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    for who in ("dana", "erin", "fred", "sam"):
        monkeypatch.setitem(pw.cases.grants[K], who, AccessLevel.EDITOR)
    yield store


def _board() -> str:
    from .test_boards import _board as board

    return board("alice", start="selection", node_ids=["p-loaded"])


def _verified(board: str, *, marking: str = "OFFICIAL", label: str = "Unknown male", by: str = "bob") -> dict[str, Any]:
    """A node Alice drew, verified by Bob (or by Sam, cleared higher, for one marked above Bob)."""
    made = _item(board, "alice", label=label, marking=marking)
    _verify(made["item_id"], who=by)
    return made


def _verify(item_id: str, who: str = "bob") -> None:
    content = _as(who).get(f"/v1/investigations/{K}/submissions").json()
    token = next(r["content"] for r in content if r["item_id"] == item_id)
    answer = _as(who).post(
        f"/v1/investigations/{K}/submissions/{item_id}/verify",
        json={"comment": "Matches the custody record", "content": token},
    )
    assert answer.status_code == 200, answer.text


def _queued(who: str = "dana") -> dict[str, str]:
    """The merger's queue, item id to the content token it shows."""
    answer = _as(who).get("/v1/submissions/queue")
    assert answer.status_code == 200, answer.text
    return {r["item_id"]: r["content"] for r in answer.json()}


def _merge(item_ids: list[str], *, confirm: bool, who: str = "dana", tokens: dict[str, str] | None = None) -> Any:
    shown = tokens if tokens is not None else _queued(who)
    return _as(who).post(
        MERGE,
        json={"case_id": K, "items": [{"item_id": i, "content": shown.get(i, "none")} for i in item_ids], "confirm": confirm},
    )


def _in_src(pw: SimpleNamespace, element_id: str) -> bool:
    return "src" in pw.graph.node(element_id).datasets


def test_the_dry_run_counts_what_would_go_and_writes_nothing(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    board = _board()
    made = _verified(board)
    link = _link(board, made["element_id"], "p-loaded")
    assert link.status_code == 201, link.text
    link_item = str(link.json()["item_id"])
    _verify(link_item)
    answer = _merge([made["item_id"], link_item], confirm=False)
    assert answer.status_code == 200, answer.text
    body = answer.json()
    assert body["dry_run"] is True
    assert (body["dataset_id"], body["nodes"], body["links"], body["pictures"], body["new_types"]) == ("src", 1, 1, 0, [])
    assert body["load_id"] is None
    # Nothing written: both still Verified, in the queue, and the node in no dataset.
    assert {subs.items[i].state for i in (made["item_id"], link_item)} == {"verified"}
    assert set(_queued()) == {made["item_id"], link_item}
    assert not _in_src(pw, made["element_id"])
    assert pw.store.records == {}


def test_a_merge_is_one_load_its_items_merged_by_the_merger_and_kept(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    board = _board()
    made = _verified(board)
    link = _link(board, made["element_id"], "p-loaded")
    link_item = str(link.json()["item_id"])
    _verify(link_item)
    answer = _merge([made["item_id"], link_item], confirm=True)
    assert answer.status_code == 201, answer.text
    body = answer.json()
    assert body["dry_run"] is False and body["load_id"] and body["promotion_id"]
    assert (body["nodes"], body["links"]) == (1, 1)
    # One load: the same element, now in the dataset (decision 8 carries over), one promotion commit.
    assert _in_src(pw, made["element_id"])
    assert pw.graph.promotions == 1
    # Each item Merged by Dana, out of the queue.
    for item in (made["item_id"], link_item):
        assert (subs.items[item].state, subs.items[item].merged_by) == ("merged", "dana")
        assert pw.items.items[item].promoted_at is not None
    assert _queued() == {}
    # In Runs as one load, its own kind, committed.
    runs = _as("dana").get("/v1/datasets/src/promotions")
    assert runs.status_code == 200, runs.text
    ours = [r for r in runs.json()["promotions"] if r["id"] == body["promotion_id"]]
    assert [(r["trigger"], r["status"]) for r in ours] == [("submitted_merge", "committed")]
    # A merged item is no longer editable by its adder (the FS1 note: what was loaded stays as loaded).
    edited = _as("alice").patch(f"/v1/investigations/{K}/board-items/{made['item_id']}", json={"label": "Changed after"})
    assert edited.status_code == 409, edited.text


def test_the_adder_and_the_verifier_never_merge(pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch) -> None:
    """Sam holds both rights (Analyst and Data engineer) and is an Author of the dataset: he verifies Alice's node, and so
    never merges it; nor does an adder who is also a merger (decision 3, the store's rule, whatever the rights)."""
    monkeypatch.setitem(pw.cases.grants[K], "sam", AccessLevel.EDITOR)
    board = _board()
    made = _item(board, "alice")
    _verify(made["item_id"], who="sam")
    answer = _merge([made["item_id"]], confirm=True, who="sam")
    assert answer.status_code == 409, answer.text
    assert answer.json()["detail"]["error"] == "own_item"
    assert subs.items[made["item_id"]].state == "verified"
    assert not _in_src(pw, made["element_id"])


def test_an_item_not_verified_is_the_missing_items_answer(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    board = _board()
    added = _item(board, "alice")
    for item in (added["item_id"], "no-such-item"):
        answer = _merge([item], confirm=True, tokens={})
        assert (answer.status_code, answer.json()) == (404, {"detail": MISSING}), item
    assert subs.items[added["item_id"]].state == "added"


def test_an_item_the_merger_may_not_read_is_never_told(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    """Rule 3: Erin, a Data engineer and an Author of the dataset cleared to OFFICIAL, is answered for a verified item marked
    above her exactly as for one that does not exist; the dry run tells her nothing either."""
    board = _board()
    secret = _verified(board, marking="OFFICIAL-SENSITIVE", label="Source", by="sam")
    tokens = _queued("dana")
    for confirm in (False, True):
        for item in (secret["item_id"], "no-such-item"):
            answer = _merge([item], confirm=confirm, who="erin", tokens=tokens)
            assert (answer.status_code, answer.json()) == (404, {"detail": MISSING}), (item, confirm)
    assert subs.items[secret["item_id"]].state == "verified"
    assert not _in_src(pw, secret["element_id"])


def test_only_an_author_of_the_dataset_merges_into_it(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    """Fred holds `merge_submitted` and works case K, but is no Author of the dataset's home case: refused in words, the
    dry run too, nothing written (the promotion decision's own gate, ADR-143 decision 10)."""
    board = _board()
    made = _verified(board)
    for confirm in (False, True):
        answer = _merge([made["item_id"]], confirm=confirm, who="fred")
        assert answer.status_code == 403, answer.text
        assert answer.json()["detail"]["error"] == "not_an_author"
    assert subs.items[made["item_id"]].state == "verified"


def test_an_item_changed_since_the_queue_was_read_is_refused(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    board = _board()
    made = _verified(board)
    stale = {made["item_id"]: "not-what-the-queue-shows"}
    answer = _merge([made["item_id"]], confirm=True, tokens=stale)
    assert answer.status_code == 409, answer.text
    assert answer.json()["detail"]["error"] == "changed_since_read"
    assert subs.items[made["item_id"]].state == "verified"
    assert not _in_src(pw, made["element_id"])


def test_a_link_whose_end_does_not_land_waits(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    """A link goes only with both its ends: each in the dataset already, or merged in the same load. A verified link whose
    drawn end is not chosen is refused in words, the end named, and nothing is written."""
    board = _board()
    made = _verified(board)
    link = _link(board, made["element_id"], "p-loaded")
    link_item = str(link.json()["item_id"])
    _verify(link_item)
    answer = _merge([link_item], confirm=True)
    assert answer.status_code == 422, answer.text
    assert answer.json()["detail"]["error"] == "link_waits"
    assert "Unknown male" in answer.json()["detail"]["message"]
    assert subs.items[link_item].state == "verified"
    assert pw.graph.promotions == 0


def test_a_load_that_fails_writes_nothing_and_gives_the_claims_back(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    board = _board()
    made = _verified(board)
    other = _verified(board, label="Unknown female")

    async def fails(*_: Any, **__: Any) -> None:
        raise RuntimeError("the graph refused the load")

    monkeypatch.setattr(pw.graph, "promote_elements", fails)
    with pytest.raises(RuntimeError):
        _merge([made["item_id"], other["item_id"]], confirm=True)
    for item in (made["item_id"], other["item_id"]):
        assert subs.items[item].state == "verified", item
        assert subs.items[item].verified_by == "bob"
        assert [e.action for e in subs.events if e.item_id == item][-2:] == ["merged", "merge_given_back"]
        assert pw.items.items[item].promoted_at is None
    assert set(_queued()) == {made["item_id"], other["item_id"]}


def test_a_merge_confirms_nothing_model_made(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    """Rule 5: the merge loads what was verified as it is. An element whose provenance is `inferred` (a suggestion placed
    on the board) is still `inferred` in the dataset; only a person's own decision confirms it."""
    board = _board()
    made = _verified(board)
    node = pw.graph.node(made["element_id"])
    inferred = node.model_copy(update={"provenance": node.provenance.model_copy(update={"state": ProvenanceState.INFERRED})})
    pw.graph._graph_nodes[made["element_id"]] = inferred
    answer = _merge([made["item_id"]], confirm=True)
    assert answer.status_code == 201, answer.text
    assert _in_src(pw, made["element_id"])
    after = pw.graph.node(made["element_id"]).provenance
    assert (after.state, after.confirmed_by) == (ProvenanceState.INFERRED, None)


def test_merge_needs_the_right_to_merge_submitted_data(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    """Rule 4: Bob, an Analyst, holds no `merge_submitted`: refused by the right, in its words, before any read."""
    board = _board()
    made = _verified(board, label="Seen")
    answer = _as("bob").post(MERGE, json={"case_id": K, "items": [{"item_id": made["item_id"], "content": "x"}], "confirm": False})
    assert answer.status_code == 403, answer.text
    assert answer.json()["detail"]["right"] == "merge_submitted"
    assert subs.items[made["item_id"]].state == "verified"
