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
  (`test_each_reader_is_shown_their_own_figures`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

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
        self.reports, self.store, self.analytics, _ = _world()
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


def _reads(r: str) -> list[tuple[str, str, Any]]:
    return [("GET", "/canvas-reports", None), ("GET", f"/canvas-reports/{r}", None), ("GET", f"/canvas-reports/{r}?version=1", None)]


def _writes(r: str, b: str = "b-1") -> list[tuple[str, str, Any]]:
    return [
        ("POST", "/canvas-reports", {"title": "Another"}),
        ("PUT", f"/canvas-reports/{r}/title", {"title": "Renamed"}),
        ("POST", f"/canvas-reports/{r}/blocks", BLOCK),
        ("PUT", f"/canvas-reports/{r}/blocks/{b}", {"view": "over_time"}),
        ("PUT", f"/canvas-reports/{r}/blocks/{b}/place", {"x": 0, "y": 4, "w": 6, "h": 4}),
        ("DELETE", f"/canvas-reports/{r}/blocks/{b}", None),
        ("POST", f"/canvas-reports/{r}/tidy", None),
        ("POST", f"/canvas-reports/{r}/publish", None),
        ("POST", f"/canvas-reports/{r}/publications/1/withdraw", {"reason": "Superseded."}),
    ]


def _published(r: str) -> list[tuple[str, str, Any]]:
    return [("GET", "/published/reports", None), ("GET", f"/published/reports/{r}", None)]


def _send(client: TestClient, method: str, path: str, body: object, case: str = C) -> Any:
    return client.request(method, f"{case}{path}", json=body)


def test_a_viewer_reads_and_cannot_change(rig: _Rig) -> None:
    r = rig.start()
    b = rig.block(r)
    rig.as_(VIEWER)
    for method, path, body in _reads(r):
        assert _send(rig.client, method, path, body).status_code == 200, path
    before = rig.store.versions.copy() if hasattr(rig.store, "versions") else None
    for method, path, body in _writes(r, b):
        assert _send(rig.client, method, path, body).status_code == 403, path
    if before is not None:
        assert rig.store.versions == before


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
