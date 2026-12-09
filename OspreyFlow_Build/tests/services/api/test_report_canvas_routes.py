"""The report canvas's routes (FS6; the owner's rulings R99 and R100; the draft ADR-152 Amendment 7, decision 5; rule 4: every read
path has its access case). The real `ReportCanvasService` over the in-memory store, with the analytics and graph fakes of
`test_report_canvas_service.py` that refuse as the adapters do, behind `app.dependency_overrides`, with the brief's level-aware case
store (`test_case_brief_routes._LevelAware`).

Each route's level and right, as the dossiers' (R100): a draft is read with Viewer and `investigate`, and changed with Editor and
`record_assessment`; a published version is read with Viewer and `read_reports`, so a Reports viewer reads published versions only.

Each invariant and the case that fails without it:
- a Viewer reads the list and a report; a Viewer's change is refused 403 and writes nothing
  (`test_a_viewer_reads_and_cannot_change`);
- someone with no level gets the missing case's 404 on every route, word for word
  (`test_someone_with_no_level_gets_the_missing_cases_404_on_every_route`);
- a Reports viewer is refused by the right on every draft route, and reads the published one
  (`test_a_reports_viewer_reads_only_what_is_published`);
- a report not in the case is one 404 on every route that names it (`test_a_report_not_in_the_case_is_missing_on_every_route`);
- each change and each published read is audited by id, never by its words (`test_each_change_and_published_read_is_audited_by_id`);
- a published read tells nothing of a later version (review S3's rule for dossiers, R100), and a withdrawal needs its reason
  (`test_a_published_report_is_frozen_and_withdrawn_with_a_reason`);
- each block's figures are the reader's own, computed at read time: two readers of one report see their own counts
  (`test_each_reader_is_shown_their_own_figures`);
- Move up and Move down (R99: every drag a button) change a block's place with the one before or after it in reading order, in one
  version, even where the two sat at the same place or the one before is first; at an end it is refused, and nothing is written
  (`test_move_up_and_down_change_places_with_the_neighbour_in_reading_order`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import app, get_audit, get_investigations, get_principal, get_report_canvas
from schemas.domain import Principal

from .test_case_brief_routes import EDITOR, STRANGER, VIEWER, _Audit, _LevelAware
from .test_report_canvas_service import _world

C = "/v1/investigations/inv-1"
CLEARED_EDITOR = EDITOR.model_copy(update={"clearance": "SECRET"})
REPORTS_VIEWER = VIEWER.model_copy(update={"roles": ["reports_viewer"]})
BLOCK = {"source": "event", "kind": "CALLED", "view": "count", "date_from": "2026-03-01", "date_to": "2026-04-30"}


class _Rig:
    def __init__(self) -> None:
        self.audit = _Audit()
        self.reports, self.store, self.analytics, self.dossiers = _world()
        self.principal = EDITOR
        self.client = TestClient(app, raise_server_exceptions=False)
        app.dependency_overrides[get_investigations] = lambda: _LevelAware()
        app.dependency_overrides[get_principal] = lambda: self.principal
        app.dependency_overrides[get_audit] = lambda: self.audit
        app.dependency_overrides[get_report_canvas] = lambda: self.reports

    def as_(self, principal: Principal) -> _Rig:
        self.principal = principal
        return self

    def start(self, title: str = "Throw-over weeks", who: Principal = EDITOR) -> str:
        made = self.as_(who).client.post(f"{C}/canvas-reports", json={"title": title})
        assert made.status_code == 201, made.text
        return str(made.json()["id"])

    def block(self, r: str) -> str:
        added = self.as_(EDITOR).client.post(f"{C}/canvas-reports/{r}/blocks", json=BLOCK)
        assert added.status_code == 201, added.text
        return str(added.json()["blocks"][-1]["block"]["id"])


@pytest.fixture
def rig() -> Iterator[_Rig]:
    made = _Rig()
    try:
        yield made
    finally:
        app.dependency_overrides.clear()


def _custom_writer() -> Principal:
    """The second-round review's S3 (R162(3)): someone given, through Admin > Menu, a custom role holding *Work on dossiers*
    (`record_assessment`) without *Read on cases* (`investigate`), as the Conduit resolves them: `custom_roles.expand` adds the role's
    rights as single grants, which every `require_right` reads. Editor of the case, as EDITOR is (same id)."""
    from services.api.custom_roles import expand

    from schemas.rights import Right, rights_for

    writer = expand(EDITOR.model_copy(update={"roles": ["role:dossier-writer"]}), {"dossier-writer": [Right.RECORD_ASSESSMENT]})
    held = rights_for(writer.roles)
    assert Right.RECORD_ASSESSMENT in held and Right.INVESTIGATE not in held
    return writer


def _reads(r: str) -> list[tuple[str, str, Any]]:
    return [("GET", "/canvas-reports", None), ("GET", f"/canvas-reports/{r}", None), ("GET", f"/canvas-reports/{r}?version=1", None)]


def _writes(r: str, b: str = "b-1") -> list[tuple[str, str, Any]]:
    return [
        ("POST", "/canvas-reports", {"title": "Another"}),
        ("PUT", f"/canvas-reports/{r}/title", {"title": "Renamed"}),
        ("POST", f"/canvas-reports/{r}/blocks", BLOCK),
        ("PUT", f"/canvas-reports/{r}/blocks/{b}", {"view": "over_time"}),
        ("PUT", f"/canvas-reports/{r}/blocks/{b}/place", {"x": 0, "y": 4, "w": 6, "h": 4}),
        ("POST", f"/canvas-reports/{r}/blocks/{b}/order", {"direction": "up"}),
        ("DELETE", f"/canvas-reports/{r}/blocks/{b}", None),
        ("POST", f"/canvas-reports/{r}/tidy", None),
        ("POST", f"/canvas-reports/{r}/publish", None),
        ("POST", f"/canvas-reports/{r}/publications/1/withdraw", {"reason": "Superseded."}),
    ]


def _published(r: str) -> list[tuple[str, str, Any]]:
    return [("GET", "/published/reports", None), ("GET", f"/published/reports/{r}", None)]


def _stored(store: Any) -> str:
    """Every stored version and publication, serialised: a deep, by-value picture a write in place cannot share (a shallow copy of the
    store's dict shares its lists, so a change made in place changes the copy too)."""
    return json.dumps(
        {
            "versions": {r: [v.model_dump(mode="json") for v in held] for r, held in store.versions.items()},
            "published": {f"{r}/{n}": p.model_dump(mode="json") for (r, n), p in store.published.items()},
        },
        sort_keys=True,
    )


def _send(client: TestClient, method: str, path: str, body: object, case: str = C) -> Any:
    return client.request(method, f"{case}{path}", json=body)


def test_a_viewer_reads_and_cannot_change(rig: _Rig) -> None:
    r = rig.start()
    b = rig.block(r)
    rig.as_(VIEWER)
    for method, path, body in _reads(r):
        assert _send(rig.client, method, path, body).status_code == 200, path
    before = _stored(rig.store)
    for method, path, body in _writes(r, b):
        assert _send(rig.client, method, path, body).status_code == 403, path
    assert _stored(rig.store) == before


def test_the_stored_snapshot_sees_a_version_changed_in_place(rig: _Rig) -> None:
    """Rule 15 for `test_a_viewer_reads_and_cannot_change`: its "writes nothing" was `versions.copy()`, a shallow copy whose lists are the
    store's own, so a write that changed a stored version in place changed the "before" with it and the check could not fail. The
    snapshot is a serialised form; a change made in place (a block's place, a title, a publication) shows in it, and shows in no
    shallow copy."""
    r = rig.start()
    rig.block(r)
    rig.as_(EDITOR).client.post(f"{C}/canvas-reports/{r}/publish")
    shallow = rig.store.versions.copy()
    before = _stored(rig.store)
    held = rig.store.versions[r]
    held[-1].content.blocks[0].x = 9  # a write in place, the way the old check could not see
    assert shallow == rig.store.versions  # the shallow copy shares it: the old check stayed green
    assert _stored(rig.store) != before
    held[-1].content.blocks[0].x = 0
    assert _stored(rig.store) == before
    rig.store.published[(r, 2)].version = 3  # and the publications, which a retitle or a withdrawal would change
    assert _stored(rig.store) != before


def test_a_writer_who_may_not_read_drafts_is_refused_every_write_and_shown_no_draft(rig: _Rig) -> None:
    """The second-round review's S3 for the canvas (R162(3); rule 3): its writes answered with the report's whole view, figures
    included, on `record_assessment` alone, where a draft is read with `investigate`. Each now asks `investigate` too: 403
    `right_required` naming it, nothing written, no word of the draft. Red before: the retitle answered 200 with the draft."""
    r = rig.start("Throw-over weeks")
    b = rig.block(r)
    before = _stored(rig.store)
    rig.as_(_custom_writer())
    for method, path, body in _writes(r, b):
        answer = _send(rig.client, method, path, body)
        assert (path, answer.status_code, answer.json()) == (path, 403, {"detail": {"error": "right_required", "right": "investigate"}})
        assert "Throw-over weeks" not in answer.text and "CALLED" not in answer.text
    assert _stored(rig.store) == before


def test_someone_with_no_level_gets_the_missing_cases_404_on_every_route(rig: _Rig) -> None:
    r = rig.start()
    rig.as_(STRANGER)
    answers = {path: _send(rig.client, m, path, body) for m, path, body in [*_reads(r), *_writes(r), *_published(r)]}
    assert {path: a.status_code for path, a in answers.items()} == dict.fromkeys(answers, 404)
    assert len({a.text for a in answers.values()}) == 1


def test_a_reports_viewer_reads_only_what_is_published(rig: _Rig) -> None:
    r = rig.start()
    rig.block(r)
    assert rig.as_(EDITOR).client.post(f"{C}/canvas-reports/{r}/publish").status_code == 201
    rig.as_(REPORTS_VIEWER)
    for method, path, body in [*_reads(r), *_writes(r)]:
        answer = _send(rig.client, method, path, body)
        assert (answer.status_code, answer.json()["detail"]["error"]) == (403, "right_required"), path
    listed = rig.client.get(f"{C}/published/reports").json()["published"]
    assert [(p["id"], p["version"]) for p in listed] == [(r, 2)]
    assert rig.client.get(f"{C}/published/reports/{r}").status_code == 200


def test_a_report_not_in_the_case_is_missing_on_every_route(rig: _Rig) -> None:
    rig.start()
    for method, path, body in [*_reads("no-such-report")[1:], *_writes("no-such-report")[1:], *_published("no-such-report")[1:]]:
        answer = _send(rig.as_(EDITOR).client, method, path, body)
        assert answer.status_code == 404, path
        assert answer.json()["error"] in ("report_not_found", "publication_not_found"), path


def test_each_change_and_published_read_is_audited_by_id(rig: _Rig) -> None:
    r = rig.start("Words never audited")
    rig.block(r)
    rig.as_(EDITOR).client.post(f"{C}/canvas-reports/{r}/publish")
    rig.as_(REPORTS_VIEWER).client.get(f"{C}/published/reports")
    rig.client.get(f"{C}/published/reports/{r}")
    assert rig.audit.actions == ["report_start", "report_block_add", "report_publish", "list_published_reports", "read_published_report"]
    assert all(rec["resolved_query"].get("report_id") == r for rec in rig.audit.records if rec["action"] != "list_published_reports")
    assert "never audited" not in repr(rig.audit.records)


def test_a_published_report_is_frozen_and_withdrawn_with_a_reason(rig: _Rig) -> None:
    r = rig.start()
    rig.block(r)
    published = rig.as_(EDITOR).client.post(f"{C}/canvas-reports/{r}/publish").json()
    rig.client.put(f"{C}/canvas-reports/{r}/title", json={"title": "Renamed after"})
    read = rig.as_(REPORTS_VIEWER).client.get(f"{C}/published/reports/{r}").json()
    assert (read["version"], read["latest_version"], read["title"]) == (published["version"], published["version"], "Throw-over weeks")
    empty = rig.as_(EDITOR).client.post(f"{C}/canvas-reports/{r}/publications/{published['version']}/withdraw", json={"reason": " "})
    assert empty.status_code == 422
    gone = rig.client.post(f"{C}/canvas-reports/{r}/publications/{published['version']}/withdraw", json={"reason": "Superseded."})
    assert gone.status_code == 200
    assert rig.as_(REPORTS_VIEWER).client.get(f"{C}/published/reports").json()["published"] == []
    assert rig.client.get(f"{C}/published/reports/{r}").status_code == 404


def test_each_reader_is_shown_their_own_figures(rig: _Rig) -> None:
    r = rig.start()
    rig.block(r)
    theirs = rig.as_(EDITOR).client.get(f"{C}/canvas-reports/{r}").json()["blocks"][0]
    cleared = rig.as_(CLEARED_EDITOR).client.get(f"{C}/canvas-reports/{r}").json()["blocks"][0]
    assert theirs != cleared
    assert theirs["withheld"] is True and cleared["withheld"] is False


def _reading(view: dict[str, Any]) -> list[str]:
    """The blocks in reading order, as a page draws them: top to bottom, then left to right, then as listed."""
    held = [(b["block"]["y"], b["block"]["x"], n, b["block"]["id"]) for n, b in enumerate(view["blocks"])]
    return [i for *_, i in sorted(held)]


def test_move_up_and_down_change_places_with_the_neighbour_in_reading_order(rig: _Rig) -> None:
    r = rig.start()
    first, second, third = rig.block(r), rig.block(r), rig.block(r)
    client = rig.as_(EDITOR).client
    read = client.get(f"{C}/canvas-reports/{r}").json()
    # Three blocks added at the same place: the order is the list's, and the first is the one at the top.
    assert _reading(read) == [first, second, third]
    version = read["version"]

    up = client.post(f"{C}/canvas-reports/{r}/blocks/{second}/order", json={"direction": "up"})
    assert up.status_code == 200, up.text
    assert _reading(up.json()) == [second, first, third]
    assert up.json()["version"] == version + 1

    # Tidied two to a row, the one before shares the row: Move up still changes their order.
    tidied = client.post(f"{C}/canvas-reports/{r}/tidy").json()
    assert _reading(tidied) == [second, first, third]
    assert _reading(client.post(f"{C}/canvas-reports/{r}/blocks/{first}/order", json={"direction": "up"}).json()) == [first, second, third]
    down = client.post(f"{C}/canvas-reports/{r}/blocks/{second}/order", json={"direction": "down"}).json()
    assert _reading(down) == [first, third, second]
    # Each keeps to the grid, and the places held are the same places as before, exchanged.
    assert sorted((b["block"]["x"], b["block"]["y"], b["block"]["w"], b["block"]["h"]) for b in down["blocks"]) == sorted(
        (b["block"]["x"], b["block"]["y"], b["block"]["w"], b["block"]["h"]) for b in tidied["blocks"]
    )

    held = down["version"]
    for block, direction in ((first, "up"), (second, "down")):
        refused = client.post(f"{C}/canvas-reports/{r}/blocks/{block}/order", json={"direction": direction})
        assert (refused.status_code, refused.json()["error"]) == (409, "block_at_end"), direction
    assert client.post(f"{C}/canvas-reports/{r}/blocks/{first}/order", json={"direction": "left"}).status_code == 422
    missing = client.post(f"{C}/canvas-reports/{r}/blocks/b-none/order", json={"direction": "up"})
    assert (missing.status_code, missing.json()["error"]) == (404, "block_not_found")
    assert client.get(f"{C}/canvas-reports/{r}").json()["version"] == held
    assert rig.audit.actions.count("report_block_move") == 3
    assert all(rec["resolved_query"].get("block_id") for rec in rig.audit.records if rec["action"] == "report_block_move")


async def _secret_dossier(rig: _Rig) -> str:
    """A dossier in the case that rests on a SECRET item: CLEARED_EDITOR may read it, EDITOR (OFFICIAL) may not."""
    hidden = await rig.dossiers.start("inv-1", CLEARED_EDITOR, "A source names the supplier")
    await rig.dossiers.add_item("inv-1", hidden.id, CLEARED_EDITOR, "node-source", "for", "")
    return str(hidden.id)


def _hidden_block(rig: _Rig, r: str) -> str:
    """A dossier block EDITOR is not shown, added by CLEARED_EDITOR through the route, so its id is the route's own `b-…`, never the
    dossier's (the N-fixes review's S4: a shown set keyed on the block's id in place of its dossier would then be found out)."""
    import asyncio

    dossier = asyncio.run(_secret_dossier(rig))
    added = rig.as_(CLEARED_EDITOR).client.post(f"{C}/canvas-reports/{r}/blocks", json={"source": "dossier", "kind": dossier, "view": "summary"})
    assert added.status_code == 201, added.text
    (block,) = [b["block"]["id"] for b in added.json()["blocks"] if b["block"]["source"] == "dossier"]
    assert block.startswith("b-") and block != dossier
    return str(block)


def test_a_dossier_block_naming_a_dossier_the_adder_cannot_read_or_none_is_refused_alike(rig: _Rig) -> None:
    """The N-fixes review's M1 (rule 3): an Editor adding a dossier block that names a dossier they may not read is refused, and in the
    same words as one naming no dossier at all, so the answer tells "hidden" from "absent" in nothing; nothing is written. Without it
    the per-reader cap never refused: no block the adder could not read was ever in their own shown set. Red before: both 201."""
    import asyncio

    r = rig.start()
    dossier = asyncio.run(_secret_dossier(rig))
    before = _stored(rig.store)
    client = rig.as_(EDITOR).client
    hidden = client.post(f"{C}/canvas-reports/{r}/blocks", json={"source": "dossier", "kind": dossier, "view": "summary"})
    absent = client.post(f"{C}/canvas-reports/{r}/blocks", json={"source": "dossier", "kind": "d-no-such", "view": "summary"})
    assert (hidden.status_code, hidden.json().get("error")) == (422, "report_refused")
    assert hidden.json() == absent.json()
    assert _stored(rig.store) == before
    # One the adder may read is added, as before.
    assert rig.as_(CLEARED_EDITOR).client.post(f"{C}/canvas-reports/{r}/blocks", json={"source": "dossier", "kind": dossier, "view": "summary"}).status_code == 201


@pytest.mark.parametrize(
    ("method", "tail", "body"),
    [
        pytest.param("PUT", "/place", {"x": 6, "y": 0, "w": 6, "h": 4}, id="place"),
        pytest.param("PUT", "", {"view": "summary"}, id="change"),
        pytest.param("DELETE", "", None, id="remove"),
    ],
)
def test_a_hidden_block_is_not_found_by_place_change_or_remove(rig: _Rig, method: str, tail: str, body: object) -> None:
    """The N-fixes review's M2 (rule 3), one case per route: *Place*, a change and *Remove* of a dossier block EDITOR is not shown
    answer `block_not_found`, word for word a block that is not there, as Move up and Move down do, and write nothing. The person
    cleared for it still acts on it. Red before: 200, the hidden block placed, changed or removed."""
    r = rig.start()
    rig.block(r)
    block = _hidden_block(rig, r)
    before = _stored(rig.store)
    client = rig.as_(EDITOR).client
    hidden = client.request(method, f"{C}/canvas-reports/{r}/blocks/{block}{tail}", json=body)
    missing = client.request(method, f"{C}/canvas-reports/{r}/blocks/b-none{tail}", json=body)
    assert (hidden.status_code, hidden.json().get("error")) == (404, "block_not_found")
    assert hidden.json() == missing.json()
    assert _stored(rig.store) == before
    cleared = rig.as_(CLEARED_EDITOR).client.request(method, f"{C}/canvas-reports/{r}/blocks/{block}{tail}", json=body)
    assert cleared.status_code == 200, cleared.text


def test_a_change_is_audited_even_when_its_figures_then_fail(rig: _Rig) -> None:
    """The F2/C4 clearing review's M5: a change is stored before its figures are worked out, so it is audited as soon as it is
    stored; a failure working out the figures (an analytics store down) answers an error, and the stored version is still in the
    audit. Red before: the block stored, and no `report_block_add` entry."""
    r = rig.start()

    async def down(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError("the analytics store did not answer")

    rig.reports._view = down  # type: ignore[method-assign]
    answer = rig.as_(EDITOR).client.post(f"{C}/canvas-reports/{r}/blocks", json=BLOCK)
    assert answer.status_code == 500
    assert rig.audit.actions == ["report_start", "report_block_add"]


def test_the_published_read_gives_one_answer_for_a_draft_and_for_no_report(rig: _Rig) -> None:
    """The F2/C4 clearing review's S2 (rule 3): on Published, a report that exists only as a draft and no report at all are one
    answer, word for word. Red before: `report_not_found` for none, `publication_not_found` for a draft."""
    draft = rig.start()
    rig.as_(REPORTS_VIEWER)
    answers = [rig.client.get(f"{C}/published/reports/{r}") for r in (draft, "no-such-report")]
    assert [a.status_code for a in answers] == [404, 404]
    assert answers[0].json() == answers[1].json()
    assert answers[0].json()["error"] == "publication_not_found"
