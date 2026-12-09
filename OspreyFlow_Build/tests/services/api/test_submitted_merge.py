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


def _olive_merges(pw: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """Olive, a Data engineer cleared to OFFICIAL alone, works case K and is one of `src`'s Authors (its case's Author)."""
    from .test_boards import PEOPLE
    from .test_promotions import HOME
    from .test_submission_routes import OLIVE

    monkeypatch.setitem(PEOPLE, "olive", OLIVE)
    monkeypatch.setitem(pw.cases.grants[K], "olive", AccessLevel.EDITOR)
    monkeypatch.setitem(pw.cases.grants[HOME], "olive", AccessLevel.AUTHOR)


def _held_above_olive(subs: InMemorySubmissionStore, board: str, item_id: str) -> None:
    """The item's submission row held above Olive by the store's own line alone: its element stays as it was."""
    above = _item(board, "alice", label="Held", marking="OFFICIAL-SENSITIVE")["item_id"]
    subs.handlings[item_id] = list(subs.handlings[above])


def test_a_refused_merge_never_names_an_end_whose_submission_the_merger_may_not_view(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """R154 (the owner; rule 3), as the queue's `waits_for` does (the FC11 clearance's M1): Olive may read a link and both its
    ends' elements, but one end's submission is held above her. Her merge of the link is refused whole, `link_waits`, and
    its words name no end: "waits for <end>" would tell her a submission exists that she may not see. Before the row is
    held, the same merge names the end, so the set-up is live; the dry run says the same as the merge."""
    _olive_merges(pw, monkeypatch)
    board = _board()
    one = _verified(board)
    two = _item(board, "alice", label="Unknown female")
    made = _link(board, one["element_id"], two["element_id"])
    assert made.status_code == 201, made.text
    link = str(made.json()["item_id"])
    _verify(link)
    named = _merge([one["item_id"], link], confirm=False, who="olive")
    assert named.status_code == 422, named.text
    assert named.json()["detail"]["error"] == "link_waits"
    assert "Unknown female" in named.json()["detail"]["message"]
    _held_above_olive(subs, board, two["item_id"])
    for confirm in (False, True):
        refused = _merge([one["item_id"], link], confirm=confirm, who="olive")
        assert refused.status_code == 422, refused.text
        assert refused.json()["detail"]["error"] == "link_waits"
        assert "Unknown female" not in refused.text
        # The clearance's S3: the exact unnamed sentence, so no other wording can name the end.
        assert refused.json()["detail"]["message"] == (
            "seen together waits for its ends: a link goes only with both its ends."
        )
    for item in (one["item_id"], link):
        assert subs.items[item].state == "verified"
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


# --- step 1b: a new type in a merge (C-0520: Q1 (a), with the gate) --------------------------------------------------------


def _new_type_drawn(pw: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    """`src` with a live model; the real `LinkTypeService`; on Alice's board two people and a link of a new type, MET_AT_NIGHT,
    each verified by Bob, the type's own row too. Answers the item ids, the live version and the service."""
    import asyncio

    from .test_boards import PEOPLE
    from .test_dataset_model_routes import _Recipes
    from .test_promotions import _the_real_link_types

    # *Make live* flags the pipelines a version changes: the Studio's recipes, none here.
    monkeypatch.setattr(app.state, "studio_recipes", _Recipes(), raising=False)
    # And teaches the graph the dataset's types where a deployment has that seam: none in this world (an earlier module may
    # leave its own, over a closed client, on the shared app's state).
    monkeypatch.setattr(app.state, "dataset_types", None, raising=False)

    opened = asyncio.run(pw.models.open_draft("src", PEOPLE["dana"]))
    live, _previous = asyncio.run(pw.models.make_live("src", opened.version, PEOPLE["dana"]))
    service = _the_real_link_types(pw, monkeypatch)
    board = _board()
    one, two = _item(board, "alice"), _item(board, "alice", label="Second man")
    link = _link(
        board, one["element_id"], two["element_id"],
        type="MET_AT_NIGHT", new_type={"name": "MET_AT_NIGHT", "reason": "No type says they met at night."},
    )  # fmt: skip
    assert link.status_code == 201, link.text
    link_item = str(link.json()["item_id"])
    store: InMemorySubmissionStore = app.state.submissions
    (proposal,) = [s.item_id for s in store.items.values() if s.kind == "type_proposal"]
    for item in (proposal, one["item_id"], two["item_id"], link_item):
        _verify(item)
    return {"proposal": proposal, "one": one, "two": two, "link": link_item, "live": live.version, "service": service}


def test_a_new_type_is_merged_first_and_its_model_version_made_live(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The dry run names the new type and the version it makes ("domain model version N to N+1") and writes nothing; the
    merge accepts the type into the dataset's model (basis Direct, the verifier's comment its reason), makes that version
    live, then loads the items, the link under its type, as one merge."""
    import asyncio

    drawn = _new_type_drawn(pw, monkeypatch)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]
    dry = _merge(chosen, confirm=False)
    assert dry.status_code == 200, dry.text
    body = dry.json()
    assert (body["new_types"], body["model_from"], body["model_to"]) == (["MET_AT_NIGHT"], drawn["live"], drawn["live"] + 1)
    assert (body["nodes"], body["links"]) == (2, 1)
    assert asyncio.run(pw.models.live("src")).version == drawn["live"]
    assert asyncio.run(pw.models.draft("src")) is None
    assert subs.items[drawn["proposal"]].state == "verified"
    done = _merge(chosen, confirm=True)
    assert done.status_code == 201, done.text
    after = done.json()
    assert (after["model_from"], after["model_to"]) == (drawn["live"], drawn["live"] + 1)
    live = asyncio.run(pw.models.live("src"))
    assert live.version == drawn["live"] + 1
    assert "MET_AT_NIGHT" in str(live.extensions)
    assert all(subs.items[i].state == "merged" and subs.items[i].merged_by == "dana" for i in chosen)
    assert _in_src(pw, drawn["one"]["element_id"]) and _in_src(pw, drawn["two"]["element_id"])


def test_a_merge_that_makes_a_version_live_needs_the_right_to_make_one_live(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """C-0520's gate: Mona holds `merge_submitted` and is an Author of the dataset, but neither the right that adds a type to
    the model nor the one that makes a version live. A merge carrying a new type is refused her in words, the right named,
    the dry run too, nothing written; a merge of the people alone is hers."""
    import asyncio

    from schemas.domain import Principal

    from .test_boards import PEOPLE, UNIT

    drawn = _new_type_drawn(pw, monkeypatch)
    mona = Principal(id="mona", clearance="SECRET", org_unit=UNIT,
                     roles=["right:merge_submitted", "right:investigate", "right:work_cases"])  # fmt: skip
    monkeypatch.setitem(PEOPLE, "mona", mona)
    monkeypatch.setitem(pw.cases.grants[K], "mona", AccessLevel.EDITOR)
    monkeypatch.setitem(pw.cases.grants["home-src"], "mona", AccessLevel.AUTHOR)
    tokens = _queued("dana")
    for confirm in (False, True):
        refused = _merge([drawn["proposal"], drawn["link"], drawn["one"]["item_id"], drawn["two"]["item_id"]],
                         confirm=confirm, who="mona", tokens=tokens)  # fmt: skip
        assert refused.status_code == 403, refused.text
        assert refused.json()["detail"]["error"] == "right_required"
        assert refused.json()["detail"]["right"] in ("accept_types", "edit_target_model")
    assert asyncio.run(pw.models.live("src")).version == drawn["live"]
    assert subs.items[drawn["proposal"]].state == "verified"
    people = _merge([drawn["one"]["item_id"], drawn["two"]["item_id"]], confirm=True, who="mona", tokens=tokens)
    assert people.status_code == 201, people.text


def test_a_new_type_is_not_merged_over_a_draft_already_open(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Making a version live makes the whole draft live: with a draft already open (someone's work on the Model tab), a merge
    carrying a new type is refused in words, and nothing is written; the draft stays as it was."""
    import asyncio

    from .test_boards import PEOPLE

    drawn = _new_type_drawn(pw, monkeypatch)
    opened = asyncio.run(pw.models.open_draft("src", PEOPLE["dana"]))
    for confirm in (False, True):
        refused = _merge([drawn["proposal"]], confirm=confirm)
        assert refused.status_code == 409, refused.text
        assert refused.json()["detail"]["error"] == "draft_open"
    assert asyncio.run(pw.models.draft("src")).version == opened.version
    assert asyncio.run(pw.models.live("src")).version == drawn["live"]
    assert subs.items[drawn["proposal"]].state == "verified"


def test_a_link_of_a_new_type_waits_for_its_type(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """New types come first: a link of a new type goes only with its type, or after it. Chosen without it, the merge is
    refused in words naming the type, and nothing is written."""
    drawn = _new_type_drawn(pw, monkeypatch)
    refused = _merge([drawn["link"], drawn["one"]["item_id"], drawn["two"]["item_id"]], confirm=True)
    assert refused.status_code == 422, refused.text
    assert refused.json()["detail"]["error"] == "type_waits"
    assert "MET_AT_NIGHT" in refused.json()["detail"]["message"]
    assert subs.items[drawn["link"]].state == "verified"
    assert not _in_src(pw, drawn["one"]["element_id"])


def test_a_link_waiting_for_a_type_the_merger_may_not_view_does_not_name_it(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """R154 (rule 3) on `type_waits`, as the queue does: a type proposal whose submission row is held above the merger is
    not in their queue, so a merge of its link without it is refused whole, `type_waits`, in words that name neither the
    type nor its proposal waiting "to be verified". Before the row is held, the same merge names the type."""
    drawn = _new_type_drawn(pw, monkeypatch)
    _olive_merges(pw, monkeypatch)
    chosen = [drawn["link"], drawn["one"]["item_id"], drawn["two"]["item_id"]]
    named = _merge(chosen, confirm=False, who="olive")
    assert named.status_code == 422, named.text
    assert named.json()["detail"]["error"] == "type_waits"
    assert "MET_AT_NIGHT" in named.json()["detail"]["message"]
    _held_above_olive(subs, _board(), drawn["proposal"])
    assert drawn["proposal"] not in _queued("olive")
    for confirm in (False, True):
        refused = _merge(chosen, confirm=confirm, who="olive")
        assert refused.status_code == 422, refused.text
        assert refused.json()["detail"]["error"] == "type_waits"
        assert "MET_AT_NIGHT" not in refused.text
        assert "to be verified" not in refused.text
        assert refused.json()["detail"]["message"] == "seen together waits for its type: new types come first."
    assert subs.items[drawn["link"]].state == "verified"
    assert not _in_src(pw, drawn["one"]["element_id"])


def test_a_new_types_merge_still_refuses_a_link_outside_the_model(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The model check is relieved only for the links of the types this merge makes live (rule 15: a relief wider than that
    stayed green until this case). Chosen with a new type, a verified link of an ontology type outside the dataset's model
    is refused as the promotion's check refuses it, the dry run too, and nothing is written."""
    import asyncio

    # Drawn while src has no live model (the case reads the ontology), then left outside the version made live next.
    board = _board()
    x, y = _item(board, "alice", label="Co-defendant one"), _item(board, "alice", label="Co-defendant two")
    linked = _link(board, x["element_id"], y["element_id"], type="CO_DEFENDANT_OF")
    assert linked.status_code == 201, linked.text
    outside = str(linked.json()["item_id"])
    drawn = _new_type_drawn(pw, monkeypatch)
    for item in (x["item_id"], y["item_id"], outside):
        _verify(item)
    # The type is outside src's live model: a merge of that link and its ends alone is refused by the model's check.
    alone = _merge([x["item_id"], y["item_id"], outside], confirm=False)
    assert alone.status_code == 422, alone.text
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"], x["item_id"], y["item_id"], outside]
    for confirm in (False, True):
        refused = _merge(chosen, confirm=confirm)
        assert refused.status_code == 422, refused.text
        assert "CO_DEFENDANT_OF" in refused.text
    assert asyncio.run(pw.models.live("src")).version == drawn["live"]
    assert all(subs.items[i].state == "verified" for i in chosen)


# --- C-0919: all or nothing is literal; a merge that fails leaves the model exactly as it found it ---------------------------


def _model_names(pw: SimpleNamespace) -> str:
    import asyncio

    return str(asyncio.run(pw.models.live("src")).extensions)


def test_a_make_live_that_fails_after_the_accepts_leaves_no_draft_and_nothing_live(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The accepts go into a draft the merge opens itself; a *Make live* that fails after them discards it: no draft is
    left open, the types and the items are *Verified* again, and the live model is the one the merge found."""
    import asyncio

    drawn = _new_type_drawn(pw, monkeypatch)
    before = _model_names(pw)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]

    async def refused(*_: Any, **__: Any) -> Any:
        raise RuntimeError("the store refused to make the version live")

    monkeypatch.setattr(pw.models, "make_live", refused)
    with pytest.raises(RuntimeError):
        _merge(chosen, confirm=True)
    assert asyncio.run(pw.models.draft("src")) is None
    assert asyncio.run(pw.models.live("src")).version == drawn["live"]
    assert _model_names(pw) == before and "MET_AT_NIGHT" not in before
    assert all(subs.items[i].state == "verified" for i in chosen)
    assert not _in_src(pw, drawn["one"]["element_id"])


def test_a_load_that_fails_after_make_live_restores_the_previous_version(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """*Make live* ran, then the load failed: the merge makes the previous version live again through *Make live*'s own
    path (a copy of the earlier version, made live), audited as restored after a failed merge. Every claim goes back."""
    import asyncio

    from services.api.promotions import Promotions

    drawn = _new_type_drawn(pw, monkeypatch)
    before = _model_names(pw)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]

    async def fails(self: Promotions, record: Any, *, by: str | None) -> Any:
        raise RuntimeError("the load failed before it wrote")

    monkeypatch.setattr(Promotions, "_commit", fails)
    with pytest.raises(RuntimeError):
        _merge(chosen, confirm=True)
    live = asyncio.run(pw.models.live("src"))
    assert live.version == drawn["live"] + 2  # the merge's version, then the restored copy of the one it found
    # The model store never rewrites a version (a revert copies the earlier one forward): the merge's type is kept in the
    # history as retired in the restored version, so the model in force is the one the merge found.
    assert "MET_AT_NIGHT" not in before
    assert [(e.name, e.retired_in) for e in live.extensions] == [("MET_AT_NIGHT", live.version)]
    assert asyncio.run(pw.models.draft("src")) is None
    made = [r for r in pw.audit.records if r["action"] == "make_model_live"]
    assert [r["resolved_query"].get("restored_after") for r in made][-2:] == [None, "a failed merge"]
    assert all(subs.items[i].state == "verified" for i in chosen)
    assert not _in_src(pw, drawn["one"]["element_id"])


def test_a_load_that_committed_and_then_raised_keeps_its_claims(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review3's S4: a `_commit` whose graph transaction committed and which then raises (a later write of its own) leaves
    the load in the dataset, so the claims stand: nothing is given back to be merged twice, and the model stays live."""
    import asyncio

    from services.api.promotions import Promotions

    drawn = _new_type_drawn(pw, monkeypatch)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]
    real = Promotions._commit

    async def writes_then_raises(self: Promotions, record: Any, *, by: str | None) -> Any:
        await real(self, record, by=by)
        raise RuntimeError("a write after the load's commit failed")

    monkeypatch.setattr(Promotions, "_commit", writes_then_raises)
    with pytest.raises(RuntimeError):
        _merge(chosen, confirm=True)
    assert _in_src(pw, drawn["one"]["element_id"])
    assert all(subs.items[i].state == "merged" for i in chosen)
    assert asyncio.run(pw.models.live("src")).version == drawn["live"] + 1
    assert "MET_AT_NIGHT" in _model_names(pw)


def test_a_new_type_is_not_merged_into_a_dataset_with_no_live_model(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A merge never makes a dataset's first version live (that asks who answers for it, on the Model tab): refused in
    words, the dry run too, and nothing written."""
    import asyncio

    drawn = _new_type_drawn(pw, monkeypatch)

    async def none(dataset_id: str) -> Any:
        return None

    monkeypatch.setattr(pw.models, "live", none)
    for confirm in (False, True):
        refused = _merge([drawn["proposal"]], confirm=confirm)
        assert refused.status_code == 409, refused.text
        assert refused.json()["detail"]["error"] == "no_live_model"
    assert asyncio.run(pw.models.draft("src")) is None
    assert subs.items[drawn["proposal"]].state == "verified"


# --- review3's S1: each rule-3 line has a case only it catches -----------------------------------------------------------


def test_rule_3_the_stores_line_alone_hides_a_row_held_above_the_merger(pw: SimpleNamespace, subs: InMemorySubmissionStore) -> None:
    """The row's own handling, as the store holds it, is above Erin while the element is not (a raise the row has and the
    graph read would not catch): the store's query alone hides it, and she is answered as for a missing item. Dana, cleared
    above it, may merge it, so nothing else refuses it."""
    board = _board()
    made = _verified(board, label="Held high")
    item = made["item_id"]
    subs.handlings[item] = [h.model_copy(update={"classification": "OFFICIAL-SENSITIVE"}) for h in subs.handlings[item]]
    tokens = _queued("dana")
    answer = _merge([item], confirm=False, who="erin", tokens=tokens)
    assert (answer.status_code, answer.json()) == (404, {"detail": MISSING})
    assert _merge([item], confirm=False, who="dana", tokens=tokens).status_code == 200


def test_rule_3_the_graphs_line_alone_hides_an_element_reclassified_above_the_merger(
    pw: SimpleNamespace, subs: InMemorySubmissionStore
) -> None:
    """The element was reclassified above Erin and its row not yet refreshed: the store's query lets the row through, and
    the graph read as the merger alone hides it; she is answered as for a missing item. Dana may merge it."""
    board = _board()
    made = _verified(board, label="Reclassified")
    node = pw.graph.node(made["element_id"])
    raised = node.model_copy(update={"handling": node.handling.model_copy(update={"classification": "OFFICIAL-SENSITIVE"})})
    pw.graph._graph_nodes[made["element_id"]] = raised
    tokens = _queued("dana")
    answer = _merge([made["item_id"]], confirm=False, who="erin", tokens=tokens)
    assert (answer.status_code, answer.json()) == (404, {"detail": MISSING})
    assert _merge([made["item_id"]], confirm=False, who="dana", tokens=tokens).status_code == 200


# --- review3's second pass: M1 (undo by state, each step its own) and M2 (the types pending again) ---------------------------


class _LearnFails:
    """A deployment's dataset-types seam whose `learn` fails once, after the store has made the version live (the window
    review3 names: `learn`, the pipeline flags, the pauses or the audit)."""

    def __init__(self) -> None:
        self.failed = False

    def refuse_a_clash(self, dataset_id: str, extensions: Any) -> None:
        return None

    async def learn(self, dataset_id: str, extensions: Any) -> None:
        if not self.failed:
            self.failed = True
            raise RuntimeError("the graph refused the new types")


def _in_force(pw: SimpleNamespace) -> list[str]:
    import asyncio

    live = asyncio.run(pw.models.live("src"))
    return sorted(e.name for e in live.extensions if e.retired_in is None)


def test_make_live_failing_after_the_store_made_it_live_is_undone_by_its_state(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """*Make live* raised after the store had made the version live: the undo reads the state, not a flag. The version
    found is in force again, no draft is left, every item and type is *Verified*, and the original error is the one
    raised."""
    import asyncio

    drawn = _new_type_drawn(pw, monkeypatch)
    before = _in_force(pw)
    monkeypatch.setattr(app.state, "dataset_types", _LearnFails(), raising=False)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]
    with pytest.raises(RuntimeError, match="the graph refused the new types"):
        _merge(chosen, confirm=True)
    assert _in_force(pw) == before and "MET_AT_NIGHT" not in before
    assert asyncio.run(pw.models.draft("src")) is None
    assert all(subs.items[i].state == "verified" for i in chosen)
    assert not _in_src(pw, drawn["one"]["element_id"])


def test_a_failed_merge_gives_its_types_back_to_pending_so_they_merge_after(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review3's M2: the accepts are undone with the rest. A failed merge leaves its type proposal pending (not accepted,
    which no merge could take again), and the same merge, tried again once nothing fails, goes through."""
    from services.api.link_types import ProposalStatus

    drawn = _new_type_drawn(pw, monkeypatch)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]
    real = pw.models.make_live
    calls = {"n": 0}

    async def fails_once(*args: Any, **kwargs: Any) -> Any:
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("the store refused to make the version live")
        return await real(*args, **kwargs)

    monkeypatch.setattr(pw.models, "make_live", fails_once)
    with pytest.raises(RuntimeError):
        _merge(chosen, confirm=True)
    assert drawn["service"]._store.rows[drawn["proposal"]].status is ProposalStatus.PENDING
    again = _merge(chosen, confirm=True)
    assert again.status_code == 201, again.text
    assert all(subs.items[i].state == "merged" for i in chosen)


def test_an_undo_step_that_fails_is_logged_and_the_claims_still_go_back(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Review3's second pass, M1: each undo step is its own. The load failed after *Make live*, and making the found
    version live again fails too: that failure is logged, the claims are still given back, and the error raised is the
    load's own, not the undo's."""
    import logging

    from services.api.promotions import Promotions

    drawn = _new_type_drawn(pw, monkeypatch)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]

    async def load_fails(self: Promotions, record: Any, *, by: str | None) -> Any:
        raise RuntimeError("the load failed before it wrote")

    async def revert_fails(*_: Any, **__: Any) -> Any:
        raise RuntimeError("the earlier version could not be copied")

    monkeypatch.setattr(Promotions, "_commit", load_fails)
    monkeypatch.setattr(pw.models, "revert", revert_fails)
    with caplog.at_level(logging.ERROR, logger="services.api.submitted_merge"), pytest.raises(RuntimeError, match="the load failed"):
        _merge(chosen, confirm=True)
    assert "undoing its model version failed" in caplog.text
    assert all(subs.items[i].state == "verified" for i in chosen)


def test_the_undo_never_discards_a_draft_someone_else_opened_meanwhile(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The undo discards only the merge's own draft, read by its version, never by how far the merge got: *Make live* used
    the merge's draft, a data engineer then opened one of their own on the Model tab, and the load failed. Their draft is
    left as it is (rule 15: a flag-driven discard stayed green until this case)."""
    import asyncio

    from services.api.promotions import Promotions

    from .test_boards import PEOPLE

    drawn = _new_type_drawn(pw, monkeypatch)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]
    theirs: dict[str, int] = {}

    async def another_draft_then_fail(self: Promotions, record: Any, *, by: str | None) -> Any:
        theirs["version"] = (await pw.models.open_draft("src", PEOPLE["dana"])).version
        raise RuntimeError("the load failed before it wrote")

    monkeypatch.setattr(Promotions, "_commit", another_draft_then_fail)
    with pytest.raises(RuntimeError, match="the load failed"):
        _merge(chosen, confirm=True)
    held = asyncio.run(pw.models.draft("src"))
    assert held is not None and held.version == theirs["version"]
    assert all(subs.items[i].state == "verified" for i in chosen)


# --- review3's third pass: the undo touches only what is the merge's own -------------------------------------------------


def test_the_undo_never_restores_over_a_version_someone_else_made_live(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """M1: after the merge's *Make live*, a data engineer makes a later version live of their own; then the load fails. The
    live version is theirs, not the merge's, so it is left as it is (logged); the claims go back."""
    import asyncio

    from services.api.promotions import Promotions

    from .test_boards import PEOPLE

    drawn = _new_type_drawn(pw, monkeypatch)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]
    theirs: dict[str, int] = {}

    async def theirs_live_then_fail(self: Promotions, record: Any, *, by: str | None) -> Any:
        opened = await pw.models.open_draft("src", PEOPLE["dana"])
        live, _previous = await pw.models.make_live("src", opened.version, PEOPLE["dana"])
        theirs["version"] = live.version
        raise RuntimeError("the load failed before it wrote")

    monkeypatch.setattr(Promotions, "_commit", theirs_live_then_fail)
    with pytest.raises(RuntimeError, match="the load failed"):
        _merge(chosen, confirm=True)
    assert asyncio.run(pw.models.live("src")).version == theirs["version"]
    assert all(subs.items[i].state == "verified" for i in chosen[1:])


def test_a_type_left_live_by_the_undo_keeps_its_proposal_accepted(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """M2: someone's draft is open, so the version the merge found cannot be made live again and the merge's type stays in
    force (C-0956's known limit). Its proposal then stays accepted, so the state is coherent: the type is merged, and only
    the items wait, *Verified*, for another merge, which goes through."""
    import asyncio

    from services.api.link_types import ProposalStatus
    from services.api.promotions import Promotions

    from .test_boards import PEOPLE

    drawn = _new_type_drawn(pw, monkeypatch)
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]
    real = Promotions._commit
    calls = {"n": 0}

    async def a_draft_then_fail_once(self: Promotions, record: Any, *, by: str | None) -> Any:
        calls["n"] += 1
        if calls["n"] == 1:
            await pw.models.open_draft("src", PEOPLE["dana"])
            raise RuntimeError("the load failed before it wrote")
        return await real(self, record, by=by)

    monkeypatch.setattr(Promotions, "_commit", a_draft_then_fail_once)
    with pytest.raises(RuntimeError, match="the load failed"):
        _merge(chosen, confirm=True)
    assert "MET_AT_NIGHT" in _in_force(pw)
    assert drawn["service"]._store.rows[drawn["proposal"]].status is ProposalStatus.ACCEPTED
    assert all(subs.items[i].state == "verified" for i in chosen[1:])
    asyncio.run(pw.models.discard_draft("src", PEOPLE["dana"]))
    again = _merge(chosen[1:], confirm=True)
    assert again.status_code == 201, again.text


def test_the_undo_reopens_only_the_merges_own_types(
    pw: SimpleNamespace, subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    """S1: a data engineer accepts another, unrelated proposal of the dataset while the merge runs; the merge then fails.
    Its own type is given back to pending; theirs stays accepted."""
    import asyncio

    from services.api.link_types import ProposalStatus

    from .test_boards import PEOPLE

    drawn = _new_type_drawn(pw, monkeypatch)
    board = _board()
    a, b = _item(board, "alice", label="Third man"), _item(board, "alice", label="Fourth man")
    other = _link(board, a["element_id"], b["element_id"], type="SEEN_AT_GATE",
                  new_type={"name": "SEEN_AT_GATE", "reason": "No type says seen at the gate."})  # fmt: skip
    assert other.status_code == 201, other.text
    (unrelated,) = [p for p, row in drawn["service"]._store.rows.items() if row.name == "SEEN_AT_GATE"]
    chosen = [drawn["proposal"], drawn["one"]["item_id"], drawn["two"]["item_id"], drawn["link"]]

    async def theirs_accepted_then_refused(dataset_id: str, version: int, principal: Any) -> Any:
        await drawn["service"].accept("src", unrelated, PEOPLE["dana"], basis="direct", reason="Seen on the gate log.")
        raise RuntimeError("the store refused to make the version live")

    monkeypatch.setattr(pw.models, "make_live", theirs_accepted_then_refused)
    with pytest.raises(RuntimeError, match="refused to make the version live"):
        _merge(chosen, confirm=True)
    rows = drawn["service"]._store.rows
    assert rows[drawn["proposal"]].status is ProposalStatus.PENDING
    assert rows[unrelated].status is ProposalStatus.ACCEPTED
    assert asyncio.run(pw.models.live("src")).version == drawn["live"]
