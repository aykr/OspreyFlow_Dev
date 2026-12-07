"""Submitted data at the route (FS1; the owner's ruling R94; B3's draft ADR-143 Amendment 10 and ADR-145 Amendment 23; rules 3 and 4).

On the boards' own test world (`test_boards.py`: its graph stand-in withholds an element from a reader whose clearance is below
its marking, as the adapter does), with the in-memory submission store:

- an item drawn on a board is *Added*, by its drawer, and the case's list shows it to a reader of the case
  (`test_a_drawn_item_is_added_by_its_drawer`);
- *Verify* needs `verify_submitted` and Editor or above on the case; never one's own item; a comment required; each refusal
  in the route's words (`test_verify_is_another_editors_with_a_comment`);
- *Reject* returns the item to *Added* with its reason (`test_a_rejection_returns_the_item_with_its_reason`);
- Load data's queue needs `merge_submitted`, holds the verified items of the cases the caller's own case list holds (under
  R90, a Data engineer's unit's cases) alone, and its merger may reject one (`test_the_queue_is_the_mergers_and_holds_their_units_verified_items`);
- (rule 3) an item whose element the reader may not read is not listed, and acting on it is the missing item's 404, word for
  word (`test_an_item_the_reader_may_not_read_is_never_told`); nor is one in Load data's queue, to a merger of the case's
  unit who may not read it (`test_the_queue_never_tells_a_merger_of_an_item_they_may_not_read`);
- (review3's S1) a hidden item and a missing one take the same path, neither reading the graph
  (`test_a_hidden_submission_and_a_missing_one_take_the_same_path`); (S2) the queue reads no case whose verified items the
  merger may not view (`test_the_queue_reads_no_case_for_a_hidden_verified_item`);
- (review3's M1) a drawn item's submission keeps its element's handling, and an edit's raised marking reaches it
  (`test_a_drawn_items_handling_reaches_its_submission_and_an_edit_refreshes_it`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from services.api.app import app
from services.api.submissions import InMemorySubmissionStore

from schemas.domain import Principal
from services.api.investigations import AccessLevel

from .test_boards import PEOPLE, UNIT, K, _as, _board, _item, _link
from .test_boards import world as world  # noqa: F401  (the boards' fixture, used below)

ERIN = Principal(id="erin", clearance="SECRET", org_unit=UNIT, roles=["data_engineer"])
OTTO = Principal(id="otto", clearance="SECRET", org_unit="unit-2", roles=["data_engineer"])
OLIVE = Principal(id="olive", clearance="OFFICIAL", org_unit=UNIT, roles=["data_engineer"])
MISSING = {"error": "submission_not_found", "message": "There is no such submitted item."}


@pytest.fixture
def subs(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> Iterator[InMemorySubmissionStore]:  # noqa: F811
    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    monkeypatch.setitem(PEOPLE, "erin", ERIN)
    monkeypatch.setitem(PEOPLE, "otto", OTTO)
    # R90: a Data engineer of the case's unit works it, an Editor (the real store derives it; this world's fake is granted it).
    # Otto, of another unit, holds nothing on it.
    monkeypatch.setitem(world.cases.grants[K], "erin", AccessLevel.EDITOR)
    yield store


def _drawn(who: str = "alice", marking: str = "OFFICIAL") -> str:
    board = _board(who)
    return str(_item(board, who=who, marking=marking)["item_id"])


def _content(item: str, who: str) -> str:
    """The item's content token as `who` reads it on the case's list; one they cannot read sends a
    token of nothing, as a page that never showed it would."""
    listed = _as(who).get(f"/v1/investigations/{K}/submissions")
    rows = listed.json() if listed.status_code == 200 else []
    return next((str(r["content"]) for r in rows if r["item_id"] == item), "none")


def _verify(
    item: str, who: str, comment: str = "Matches the custody record", content: str | None = None
) -> tuple[int, dict]:  # type: ignore[type-arg]
    body = {"comment": comment, "content": content or _content(item, who)}
    answer = _as(who).post(f"/v1/investigations/{K}/submissions/{item}/verify", json=body)
    return answer.status_code, answer.json()


def test_a_drawn_item_is_added_by_its_drawer(subs: InMemorySubmissionStore) -> None:
    item = _drawn()
    listed = _as("bob").get(f"/v1/investigations/{K}/submissions")
    assert listed.status_code == 200, listed.text
    [row] = [r for r in listed.json() if r["item_id"] == item]
    assert (row["state"], row["added_by"], row["kind"]) == ("added", "alice", "node")


def test_a_reports_viewer_never_reads_the_submitted_data(subs: InMemorySubmissionStore) -> None:
    # M3 (the FS1 review): the list is part of how additions reach a dataset, so it keeps
    # `investigate` alone, as the board's promotions list does; `read_cases` does not open it.
    _drawn()
    refused = _as("rita").get(f"/v1/investigations/{K}/submissions")
    assert (refused.status_code, refused.json()["detail"]) == (
        403,
        {"error": "right_required", "right": "investigate"},
    )


def test_verify_is_another_editors_with_a_comment(subs: InMemorySubmissionStore) -> None:
    item = _drawn()
    status, body = _verify(item, "alice")
    assert (status, body["detail"]["error"]) == (409, "own_item")
    assert "another person" in body["detail"]["message"]
    status, body = _verify(item, "bob", comment="   ")
    assert (status, body["detail"]["error"]) == (422, "words_required")
    # A Reports viewer reads the case but holds no verify right: the right's refusal, before anything else.
    status, body = _verify(item, "rita")
    assert (status, body["detail"]) == (403, {"error": "right_required", "right": "verify_submitted"})
    status, body = _verify(item, "bob")
    assert status == 200, body
    assert (body["state"], body["verified_by"], body["verified_comment"]) == ("verified", "bob", "Matches the custody record")
    status, body = _verify(item, "carol")  # another unit's case is not carol's: the case's own 404
    assert status == 404


def _edit(item: str, label: str) -> Any:
    return _as("alice").patch(f"/v1/investigations/{K}/board-items/{item}", json={"label": label})


def _sent_back_first(answer: Any) -> None:
    assert answer.status_code == 409, answer.text
    assert answer.json()["error"] == "sent_back_first"
    assert "ask for it to be sent back" in answer.json()["detail"]


def test_a_verified_item_is_not_changed_until_it_is_sent_back(
    subs: InMemorySubmissionStore,
) -> None:
    # M1 (the FS1 review): what reaches the merger is what its verifier saw. The adder's edit of a
    # Verified item is refused; once it is sent back (rejected to Added), it is theirs to change.
    item = _drawn()
    assert _verify(item, "bob")[0] == 200
    _sent_back_first(_edit(item, "Tall man"))
    assert subs.items[item].state == "verified"
    back = _as("bob").post(
        f"/v1/investigations/{K}/submissions/{item}/reject", json={"reason": "Say who"}
    )
    assert back.status_code == 200, back.text
    assert _edit(item, "Tall man").status_code == 200


def test_an_item_a_verified_link_or_same_as_rests_on_is_not_changed(
    subs: InMemorySubmissionStore, world: SimpleNamespace  # noqa: F811
) -> None:
    # A verified link: an edit of either end would change what its verifier saw.
    board = _board()
    one, two = _item(board), _item(board, label="Unknown female")
    made = _link(board, one["element_id"], two["element_id"])
    assert made.status_code == 201, made.text
    link = str(made.json()["item_id"])
    assert _edit(one["item_id"], "Tall man").status_code == 200  # Added: still the adder's
    assert _verify(link, "bob")[0] == 200
    _sent_back_first(_edit(one["item_id"], "Taller man"))
    _sent_back_first(_edit(two["item_id"], "Short woman"))
    # A verified "same as": its drawn end is not changed either.
    board = _board(start="selection", node_ids=["p-loaded"])
    drawn = _item(board, label="Mercer", properties={"family_name": "Mercer"})
    decided = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/matches",
        json={"drawn": drawn["element_id"], "loaded": "p-loaded", "same": True},
    )
    assert decided.status_code == 201, decided.text
    listed = _as("bob").get(f"/v1/investigations/{K}/submissions").json()
    [same] = [r["item_id"] for r in listed if r["kind"] == "match"]
    assert _verify(same, "bob")[0] == 200
    _sent_back_first(_edit(drawn["item_id"], "Mercer, J."))


def test_a_verification_landing_during_an_edit_sends_the_item_back(
    subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The FS1 recheck, S-B: Bob verifies between the edit's check and its write. What he verified
    # is not what the item now says, so the edit sends it back to Added, said in its history.
    from services.api.boards import Boards

    item = _drawn()
    real = Boards._write

    async def verified_meanwhile(self: Boards, *args: Any, **kwargs: Any) -> Any:
        if subs.items[item].state == "added":
            await subs.verify(item, by="bob", comment="Matches the custody record")
        return await real(self, *args, **kwargs)

    monkeypatch.setattr(Boards, "_write", verified_meanwhile)
    assert _edit(item, "Tall man").status_code == 200
    assert subs.items[item].state == "added"
    last = subs.events[-1]
    assert (last.item_id, last.action, last.by) == (item, "rejected", "alice")
    assert "while it was being verified" in (last.words or "")


def _picture(board: str, node: str, data: bytes = b"first") -> Any:
    return _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{node}/picture",
        params={"name": "tall.png", "marking": "OFFICIAL", "source_note": "Gate camera"},
        content=data,
    )


def test_an_item_a_verified_picture_rests_on_is_not_changed(
    subs: InMemorySubmissionStore, world: SimpleNamespace  # noqa: F811
) -> None:
    # The FS1 recheck, S-C: a picture is the third kind that rests on a drawn node.
    board = _board()
    node = _item(board)
    shown = _picture(board, node["element_id"])
    assert shown.status_code == 201, shown.text
    assert _verify(str(shown.json()["item_id"]), "bob")[0] == 200
    _sent_back_first(_edit(node["item_id"], "Tall man"))


def test_a_verified_picture_is_not_replaced_until_it_is_sent_back(
    subs: InMemorySubmissionStore, world: SimpleNamespace  # noqa: F811
) -> None:
    # The FS1 recheck, S-A: a new picture supersedes the node's picture, so a Verified one is not
    # replaced until it is sent back; refused before the file is kept.
    board = _board()
    node = _item(board)
    first = _picture(board, node["element_id"])
    picture = str(first.json()["item_id"])
    assert _verify(picture, "bob")[0] == 200
    files = dict(world.media.files)
    _sent_back_first(_picture(board, node["element_id"], b"second"))
    assert world.media.files == files
    # Choosing a picture the case holds supersedes it too.
    chosen = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/nodes/{node['element_id']}/picture",
        json={"document_id": "img-1", "marking": "OFFICIAL"},
    )
    _sent_back_first(chosen)
    back = _as("bob").post(
        f"/v1/investigations/{K}/submissions/{picture}/reject", json={"reason": "Wrong man"}
    )
    assert back.status_code == 200, back.text
    assert _picture(board, node["element_id"], b"second").status_code == 201


def test_verify_holds_to_the_content_its_verifier_read(subs: InMemorySubmissionStore) -> None:
    # The FS1 recheck 2, M-4: Bob opens Alice's item; Alice changes it while it is Added; Bob's
    # Verify carries what he read, so it is refused in words, and the item stays Added until he
    # reads it again. What reaches the merger is what its verifier saw.
    item = _drawn()
    read = _content(item, "bob")
    assert _edit(item, "Tall man").status_code == 200
    status, body = _verify(item, "bob", content=read)
    assert status == 409, body
    assert body["detail"]["error"] == "changed_since_read"
    assert "read it again" in body["detail"]["message"]
    assert subs.items[item].state == "added"
    again = _content(item, "bob")
    assert again != read
    assert _verify(item, "bob", content=again)[0] == 200


def test_verify_holds_to_a_links_ends_and_an_items_properties_as_read(
    subs: InMemorySubmissionStore,
) -> None:
    # The FS1 recheck 3, M-5: a link's verifier verifies what it joins, so an edit of either end
    # after they read it refuses their Verify of the link. S-I: a properties-only edit counts too.
    board = _board()
    one, two = _item(board), _item(board, label="Unknown female")
    made = _link(board, one["element_id"], two["element_id"])
    assert made.status_code == 201, made.text
    link = str(made.json()["item_id"])
    read = _content(link, "bob")
    assert _edit(one["item_id"], "Tall man").status_code == 200  # the link is Added: allowed
    status, body = _verify(link, "bob", content=read)
    assert status == 409, body
    assert body["detail"]["error"] == "changed_since_read"
    assert _verify(link, "bob", content=_content(link, "bob"))[0] == 200
    # S-I: the properties alone, on an item no verified link rests on.
    item = _drawn()
    read = _content(item, "bob")
    changed = _as("alice").patch(
        f"/v1/investigations/{K}/board-items/{item}", json={"properties": {"family_name": "Short"}}
    )
    assert changed.status_code == 200, changed.text
    status, body = _verify(item, "bob", content=read)
    assert status == 409, body


def test_an_end_the_reader_may_not_read_never_moves_their_token(
    subs: InMemorySubmissionStore, world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch  # noqa: F811
) -> None:
    # The FS1 recheck 4, S-J (rule 4 on M-5's read of a link's ends): Bob may read a link but not
    # one of its ends. That end is a fixed marker in his token, so its change never moves his
    # token, and the token holds neither its id nor its content. The adapter, as this world's
    # graph, returns no link with an end its reader may not read; the read here returns a link by
    # its own body alone, as one that did would, so the marker's branch is exercised.
    import hashlib

    from services.api.boards import UNREAD_END, content_token

    graph = world.graph

    async def by_body_alone(edge_ids: Any, principal: Principal) -> list[Any]:
        edges = graph._world_edges()
        held = [edges[i] for i in sorted(set(edge_ids)) if i in edges]
        return [e for e in held if graph._edge_readable(principal, e)]

    monkeypatch.setattr(graph, "get_edges", by_body_alone)
    board = _board()
    seen = _item(board)
    hidden = _item(board, label="Source", marking="OFFICIAL-SENSITIVE")  # above Bob's OFFICIAL
    made = _link(board, seen["element_id"], hidden["element_id"])
    assert made.status_code == 201, made.text
    link = str(made.json()["item_id"])
    # Since review3's second S1 the store's own query holds the link to its ends too, and would not
    # give Bob this row at all; the row here keeps the link's own handling alone, as a store that
    # did would, so the second line's marker branch is still exercised.
    subs.handlings[link] = subs.handlings[link][:1]
    before = _content(link, "bob")
    # What Bob reads: the link by its body, its readable end through the graph as him.
    bob = PEOPLE["bob"]
    (edge,) = asyncio.run(by_body_alone([made.json()["element_id"]], bob))
    (end,) = asyncio.run(graph.get_nodes([seen["element_id"]], bob))
    folded = [content_token(edge), content_token(end), UNREAD_END]
    assert before == hashlib.sha256("|".join(folded).encode()).hexdigest()[:32]
    assert _edit(hidden["item_id"], "A different source").status_code == 200
    assert _content(link, "bob") == before
    # Alice reads both ends: the same edit moves her token.
    assert _content(link, "alice") != before


def test_a_rejection_returns_the_item_with_its_reason(subs: InMemorySubmissionStore) -> None:
    item = _drawn()
    answer = _as("bob").post(f"/v1/investigations/{K}/submissions/{item}/reject", json={"reason": "The date is wrong"})
    assert answer.status_code == 200, answer.text
    assert (answer.json()["state"], answer.json()["rejected_reason"]) == ("added", "The date is wrong")
    refused = _as("alice").post(f"/v1/investigations/{K}/submissions/{item}/reject", json={"reason": "Mine"})
    assert (refused.status_code, refused.json()["detail"]["error"]) == (409, "own_item")


def test_the_queue_is_the_mergers_and_holds_their_units_verified_items(subs: InMemorySubmissionStore) -> None:
    item, waiting = _drawn(), _drawn()
    assert _verify(item, "bob")[0] == 200
    refused = _as("bob").get("/v1/submissions/queue")
    assert refused.status_code == 403
    assert refused.json()["detail"] == {"error": "right_required", "right": "merge_submitted"}
    queue = _as("erin").get("/v1/submissions/queue")
    assert queue.status_code == 200, queue.text
    assert [r["item_id"] for r in queue.json()] == [item]
    assert waiting not in [r["item_id"] for r in queue.json()]
    assert _as("otto").get("/v1/submissions/queue").json() == []
    back = _as("erin").post(f"/v1/submissions/{item}/reject", json={"reason": "Wrong dataset"})
    assert back.status_code == 200, back.text
    assert (back.json()["state"], back.json()["rejected_by"]) == ("added", "erin")
    assert _as("erin").get("/v1/submissions/queue").json() == []
    # Another unit's merger cannot reach it either: the missing item's answer.
    assert _verify(item, "bob")[0] == 200
    gone = _as("otto").post(f"/v1/submissions/{item}/reject", json={"reason": "x"})
    assert (gone.status_code, gone.json()["detail"]) == (404, MISSING)


def test_an_item_the_reader_may_not_read_is_never_told(subs: InMemorySubmissionStore) -> None:
    # Above Bob's OFFICIAL clearance, within the case's ceiling (OFFICIAL-SENSITIVE).
    secret = _drawn("alice", marking="OFFICIAL-SENSITIVE")
    listed = _as("bob").get(f"/v1/investigations/{K}/submissions").json()
    assert secret not in [r["item_id"] for r in listed]
    status, body = _verify(secret, "bob")
    missing_status, missing_body = _verify("no-such-item", "bob")
    assert (status, body) == (missing_status, missing_body) == (404, {"detail": MISSING})
    # *Reject* on the case too, asserted on its own (S3), not through what it shares with *Verify*.
    base = f"/v1/investigations/{K}/submissions"
    rejected = _as("bob").post(f"{base}/{secret}/reject", json={"reason": "x"})
    missing = _as("bob").post(f"{base}/no-such-item/reject", json={"reason": "x"})
    assert (rejected.status_code, rejected.json()) == (missing.status_code, missing.json())
    assert rejected.json() == {"detail": MISSING}


def test_the_queue_never_tells_a_merger_of_an_item_they_may_not_read(
    subs: InMemorySubmissionStore, world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch  # noqa: F811
) -> None:
    # Rule 3 on Load data's queue: Olive merges for the case's unit but is cleared to OFFICIAL alone.
    monkeypatch.setitem(PEOPLE, "olive", OLIVE)
    monkeypatch.setitem(world.cases.grants[K], "olive", AccessLevel.EDITOR)
    secret = _drawn("alice", marking="OFFICIAL-SENSITIVE")
    asyncio.run(subs.verify(secret, by="carol", comment="Matches the custody record"))
    # Erin, cleared, has it waiting: the item is in the queue for whoever may read it.
    assert secret in [r["item_id"] for r in _as("erin").get("/v1/submissions/queue").json()]
    assert secret not in [r["item_id"] for r in _as("olive").get("/v1/submissions/queue").json()]
    refused = _as("olive").post(f"/v1/submissions/{secret}/reject", json={"reason": "x"})
    missing = _as("olive").post("/v1/submissions/no-such-item/reject", json={"reason": "x"})
    assert (refused.status_code, refused.json()) == (missing.status_code, missing.json()) == (404, {"detail": MISSING})


def _graph_reads(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Each case `Boards.readable_content` reads through the graph: the slow step a hidden submission
    and a missing one must both skip, or both take (S1, S2)."""
    from services.api.boards import Boards

    reads: list[str] = []
    real = Boards.readable_content

    async def counted(self: Boards, case_id: str, principal: Principal) -> Any:
        reads.append(case_id)
        return await real(self, case_id, principal)

    monkeypatch.setattr(Boards, "readable_content", counted)
    return reads


def test_a_hidden_submission_and_a_missing_one_take_the_same_path(
    subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Review3's S1: Verify and Reject on an item above Bob's clearance must not read the graph when
    # a missing item does not, or the time taken tells it exists. The store's query refuses both alike.
    secret = _drawn("alice", marking="OFFICIAL-SENSITIVE")
    reads = _graph_reads(monkeypatch)
    base = f"/v1/investigations/{K}/submissions"
    for item in (secret, "no-such-item"):
        before = len(reads)
        for act, body in (("verify", {"comment": "x", "content": "none"}), ("reject", {"reason": "x"})):
            answer = _as("bob").post(f"{base}/{item}/{act}", json=body)
            assert (answer.status_code, answer.json()) == (404, {"detail": MISSING}), (item, act)
        assert len(reads) == before, (item, reads)
    # A submission Bob may view is read through the graph, the second line.
    seen = _drawn()
    _as("bob").post(f"{base}/{seen}/reject", json={"reason": "Wrong date"})
    assert reads == [K]


def test_the_queue_reads_no_case_for_a_hidden_verified_item(
    subs: InMemorySubmissionStore, world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch  # noqa: F811
) -> None:
    # Review3's S2: a case whose only verified item Olive may not view is read as a case with none:
    # the state and the reader's filter are in the store's one query, so no graph read follows.
    monkeypatch.setitem(PEOPLE, "olive", OLIVE)
    monkeypatch.setitem(world.cases.grants[K], "olive", AccessLevel.EDITOR)
    secret = _drawn("alice", marking="OFFICIAL-SENSITIVE")
    asyncio.run(subs.verify(secret, by="carol", comment="Matches the custody record"))
    reads = _graph_reads(monkeypatch)
    assert _as("olive").get("/v1/submissions/queue").json() == []
    assert reads == []
    assert [r["item_id"] for r in _as("erin").get("/v1/submissions/queue").json()] == [secret]
    assert reads == [K]


def test_a_drawn_items_handling_reaches_its_submission_and_an_edit_refreshes_it(
    subs: InMemorySubmissionStore,
) -> None:
    # Review3's M1: the store's query filters on the element's handling as its adder wrote it, and as
    # an edit raises it; until then Bob, cleared to OFFICIAL, would be given a row he may not view.
    item = _drawn()
    assert [h.classification for h in subs.handlings[item]] == ["OFFICIAL"]
    raised = _as("alice").patch(f"/v1/investigations/{K}/board-items/{item}", json={"marking": "OFFICIAL-SENSITIVE"})
    assert raised.status_code == 200, raised.text
    assert [h.classification for h in subs.handlings[item]] == ["OFFICIAL-SENSITIVE"]
    assert item not in [r["item_id"] for r in _as("bob").get(f"/v1/investigations/{K}/submissions").json()]
    # A link, a "same as" and a picture are added with their own element's handling too.
    board = _board()
    one, two = _item(board), _item(board, label="Unknown female")
    link = str(_link(board, one["element_id"], two["element_id"]).json()["item_id"])
    assert [h.classification for h in subs.handlings[link]] == ["OFFICIAL", "OFFICIAL", "OFFICIAL"]


def test_a_link_whose_end_the_reader_may_not_view_takes_the_missing_items_path(
    subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Review3's second S1: a link's row carries its ends' handlings as well as its own, as the graph's
    # first line holds a link to its ends. Bob may view the link's marking but not one end's: Verify and
    # Reject on it answer as on a missing item, with no graph read.
    board = _board()
    seen = _item(board)
    hidden = _item(board, label="Source", marking="OFFICIAL-SENSITIVE")  # above Bob's OFFICIAL
    made = _link(board, seen["element_id"], hidden["element_id"])
    assert made.status_code == 201, made.text
    link = str(made.json()["item_id"])
    assert sorted(h.classification for h in subs.handlings[link]) == ["OFFICIAL", "OFFICIAL", "OFFICIAL-SENSITIVE"]
    reads = _graph_reads(monkeypatch)
    base = f"/v1/investigations/{K}/submissions"
    for item in (link, "no-such-item"):
        for act, body in (("verify", {"comment": "x", "content": "none"}), ("reject", {"reason": "x"})):
            answer = _as("bob").post(f"{base}/{item}/{act}", json=body)
            assert (answer.status_code, answer.json()) == (404, {"detail": MISSING}), (item, act)
    assert reads == []


def test_an_ends_raised_marking_reaches_the_rows_resting_on_it(
    subs: InMemorySubmissionStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    # An end raised by its author's edit refreshes the row of each link, "same as" and picture resting on it.
    board = _board()
    one, two = _item(board), _item(board, label="Unknown female")
    link = str(_link(board, one["element_id"], two["element_id"]).json()["item_id"])
    raised = _as("alice").patch(f"/v1/investigations/{K}/board-items/{one['item_id']}", json={"marking": "OFFICIAL-SENSITIVE"})
    assert raised.status_code == 200, raised.text
    # By position (review3's re-check, S1): the link's own entry, then its source's, then its target's. Only the raised
    # end's entry moves, so a later raise of the other end is still found.
    assert [h.classification for h in subs.handlings[link]] == ["OFFICIAL", "OFFICIAL-SENSITIVE", "OFFICIAL"]
    again = _as("alice").patch(f"/v1/investigations/{K}/board-items/{two['item_id']}", json={"marking": "OFFICIAL-SENSITIVE"})
    assert again.status_code == 200, again.text
    assert [h.classification for h in subs.handlings[link]] == ["OFFICIAL", "OFFICIAL-SENSITIVE", "OFFICIAL-SENSITIVE"]
    reads = _graph_reads(monkeypatch)
    answer = _as("bob").post(f"/v1/investigations/{K}/submissions/{link}/reject", json={"reason": "x"})
    assert (answer.status_code, answer.json(), reads) == (404, {"detail": MISSING}, [])


def test_a_links_own_marking_is_never_changed_and_its_row_keeps_its_ends(subs: InMemorySubmissionStore) -> None:
    # Review3's re-check, M1: a link's row is its own handling and its two ends'. A drawn link's marking is never changed by
    # an edit (ADR-102: `link_marking_kept`), and an edit that is allowed (its label) leaves all three entries as they are.
    board = _board()
    seen = _item(board)
    hidden = _item(board, label="Source", marking="OFFICIAL-SENSITIVE")
    link = str(_link(board, seen["element_id"], hidden["element_id"]).json()["item_id"])
    before = list(subs.handlings[link])
    refused = _as("alice").patch(f"/v1/investigations/{K}/board-items/{link}", json={"marking": "OFFICIAL-SENSITIVE"})
    assert (refused.status_code, refused.json()["error"]) == (409, "link_marking_kept"), refused.text
    relabelled = _as("alice").patch(f"/v1/investigations/{K}/board-items/{link}", json={"label": "Knows"})
    assert relabelled.status_code == 200, relabelled.text
    assert subs.handlings[link] == before and len(before) == 3
