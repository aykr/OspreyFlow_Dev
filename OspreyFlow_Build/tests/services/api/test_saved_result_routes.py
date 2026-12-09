"""The saved results' routes (FS3; R96, R97; rule 4: every read path has its access case). The real `SavedResultService` and
`DossierService` over the in-memory stores, the analyses given by `get_result_runners` (as the person, for the case), and a graph
that refuses as the adapter does.

Reading needs Viewer and `investigate` (a Reports viewer reads published reports only, R100); saving and citing need Editor and
`record_assessment`, as a dossier's changes do.

Each invariant and the case that fails without it:
- a Viewer lists and reads results and cannot save one (`test_a_viewer_reads_and_cannot_save`);
- someone with no level gets the missing case's 404 on every route, word for word
  (`test_someone_with_no_level_gets_the_missing_cases_404_on_every_route`);
- a Reports viewer is refused by the right on every route (`test_a_reports_viewer_is_refused_by_the_right_on_every_route`);
- a result the reader may not read is the missing result's 404, read or cited, in one body
  (`test_a_result_you_cannot_read_is_missing_read_or_cited`);
- what was found is never taken from the request: a body carrying it is refused (`test_the_answer_is_never_taken_from_the_request`);
- each save is audited by id; a query answered as a job is 409 `result_too_large` and keeps nothing
  (`test_a_save_is_audited_by_id_and_a_job_is_refused`);
- a result cited in a dossier shows as Analysis cited (`test_a_result_is_cited_in_a_dossier`);
- with the real runners (`get_result_runners`), a query too large to answer at once is refused 409 and NO pattern job is submitted,
  so nothing is kept anywhere; one small enough is matched and kept (the FS3 review, M2; rule 15: the real call, not a fake that
  submits nothing) (`test_the_real_runners_refuse_a_large_query_without_queuing_a_job`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from itertools import count
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_audit,
    get_dossiers,
    get_graph,
    get_history,
    get_investigations,
    get_principal,
    get_handling_scheme,
    get_jobs,
    get_ontology,
    get_result_runners,
    get_saved_results,
    get_valkey,
    get_working_set,
)
from services.api.dossier_service import DossierService
from services.api.dossiers import InMemoryDossiers
from services.api.saved_result_service import ResultRunners, SavedResultService
from services.api.saved_results import InMemorySavedResults

from ontology.handling import load_uk_le_scheme
from ontology.yardstick import load_phia_yardstick
from schemas.domain import Principal

from .test_case_brief_routes import (
    EDITOR,
    STRANGER,
    VIEWER,
    _Audit,
    _History,
    _LevelAware,
    _Valkey,
    _Working,
)
from .test_dossier_service import SECRET_SOURCE, _Graph
from .test_saved_result_service import OKAFOR, PRYCE, VANCE, WING, _Analyses

C = "/v1/investigations/inv-1"
CLEARED = EDITOR.model_copy(update={"clearance": "SECRET"})
REPORTS_VIEWER = VIEWER.model_copy(update={"roles": ["reports_viewer"]})
QUERY = {"nodes": [{"var": "p", "entity_type": "Person"}], "edges": []}


class _Rig:
    def __init__(self) -> None:
        self.audit = _Audit()
        self.graph = _Graph(VANCE, WING, OKAFOR, PRYCE, SECRET_SOURCE)
        self.analyses = _Analyses()
        ids = count(1)
        now = datetime(2026, 12, 6, 14, 0, tzinfo=UTC)
        scheme = load_uk_le_scheme()
        self.results = SavedResultService(
            InMemorySavedResults(), self.graph, scheme, connections=self.analyses.connections,
            query=self.analyses.query, trend=self.analyses.trend, now=lambda: now, new_id=lambda: f"r-{next(ids)}",
        )  # fmt: skip

        async def no_questions(_case: str) -> set[str]:
            return set()

        self.dossiers = DossierService(
            InMemoryDossiers(), self.graph, scheme, load_phia_yardstick().labels(), questions=no_questions,
            results=self.results.readable, now=lambda: now, new_id=lambda: f"d-{next(ids)}",
        )  # fmt: skip
        runners = ResultRunners(connections=self.analyses.connections, query=self.analyses.query, trend=self.analyses.trend)
        self.principal = EDITOR
        self.client = TestClient(app, raise_server_exceptions=False)
        app.dependency_overrides[get_investigations] = lambda: _LevelAware()
        app.dependency_overrides[get_principal] = lambda: self.principal
        app.dependency_overrides[get_audit] = lambda: self.audit
        app.dependency_overrides[get_history] = lambda: _History()
        app.dependency_overrides[get_working_set] = lambda: _Working()
        app.dependency_overrides[get_valkey] = lambda: _Valkey()
        app.dependency_overrides[get_graph] = lambda: self.graph
        app.dependency_overrides[get_saved_results] = lambda: self.results
        app.dependency_overrides[get_result_runners] = lambda: runners
        app.dependency_overrides[get_dossiers] = lambda: self.dossiers

    def as_(self, principal: Principal) -> _Rig:
        self.principal = principal
        return self

    def save_route(self, who: Principal = EDITOR) -> str:
        made = self.as_(who).client.post(
            f"{C}/results", json={"kind": "connections", "connections": {"source": "n-vance", "target": "n-pryce"}}
        )
        assert made.status_code == 201, made.text
        return str(made.json()["id"])

    def save_secret(self) -> str:
        made = self.as_(CLEARED).client.post(f"{C}/results", json={"kind": "query", "query": QUERY, "title": "With a source"})
        assert made.status_code == 201, made.text
        return str(made.json()["id"])


@pytest.fixture
def rig() -> Iterator[_Rig]:
    made = _Rig()
    try:
        yield made
    finally:
        app.dependency_overrides.clear()


def _all(r: str) -> list[tuple[str, str, Any]]:
    return [
        ("GET", "/results", None),
        ("GET", f"/results/{r}", None),
        ("POST", "/results", {"kind": "connections", "connections": {"source": "n-vance", "target": "n-pryce"}}),
        ("POST", "/dossiers/d-x/results", {"result_id": r, "side": "for"}),
    ]


def _send(client: TestClient, method: str, path: str, body: object, case: str = C) -> Any:
    return client.request(method, f"{case}{path}", json=body)


def _custom_saver() -> Principal:
    """Someone given, through Admin > Menu, a custom role holding `record_assessment` without `investigate`, as the Conduit resolves
    them (`custom_roles.expand`: the role's rights as single grants). Editor of the case, as EDITOR is (same id)."""
    from services.api.custom_roles import expand

    from schemas.rights import Right, rights_for

    saver = expand(EDITOR.model_copy(update={"roles": ["role:result-saver"]}), {"result-saver": [Right.RECORD_ASSESSMENT]})
    held = rights_for(saver.roles)
    assert Right.RECORD_ASSESSMENT in held and Right.INVESTIGATE not in held
    return saver


def test_a_saver_who_may_not_investigate_is_refused_and_shown_nothing_found(rig: _Rig) -> None:
    """The F2/C4 third review's S1 (an access leak; R162(3); rule 3): saving a result runs the connections, the query or the trend as
    the person and answers with what it found, on `record_assessment` alone, where each of those reads asks `investigate`. Saving
    (and citing a saved result) now asks `investigate` too: 403 `right_required` naming it, nothing kept, nothing found shown.
    Red before: the save answered 201 with the path through Wing F and Okafor, Lee."""
    r = rig.save_route()
    kept = [x["id"] for x in rig.as_(EDITOR).client.get(f"{C}/results").json()["results"]]
    rig.as_(_custom_saver())
    for method, path, body in _all(r)[2:]:
        answer = _send(rig.client, method, path, body)
        assert (path, answer.status_code, answer.json()) == (path, 403, {"detail": {"error": "right_required", "right": "investigate"}})
        assert "Okafor" not in answer.text and "Wing" not in answer.text
    assert [x["id"] for x in rig.as_(EDITOR).client.get(f"{C}/results").json()["results"]] == kept


def test_a_viewer_reads_and_cannot_save(rig: _Rig) -> None:
    r = rig.save_route()
    rig.as_(VIEWER)
    listed = rig.client.get(f"{C}/results").json()["results"]
    assert [(x["id"], x["title"], x["summary"]) for x in listed] == [
        (r, "How are these connected? Vance, Ryan to Pryce, Jamie", "3 steps: through Wing F and Okafor, Lee")
    ]
    assert rig.client.get(f"{C}/results/{r}").json()["marking"] == "OFFICIAL"
    for method, path, body in _all(r)[2:]:
        assert _send(rig.client, method, path, body).status_code == 403, path


def test_someone_with_no_level_gets_the_missing_cases_404_on_every_route(rig: _Rig) -> None:
    r = rig.save_route()
    rig.as_(STRANGER)
    missing = _send(rig.client, "GET", "/results", None, case="/v1/investigations/nope").json()
    for method, path, body in _all(r):
        answer = _send(rig.client, method, path, body)
        assert (answer.status_code, answer.json()) == (404, missing), path


def test_a_reports_viewer_is_refused_by_the_right_on_every_route(rig: _Rig) -> None:
    r = rig.save_route()
    rig.as_(REPORTS_VIEWER)
    for method, path, body in _all(r):
        answer = _send(rig.client, method, path, body)
        assert answer.status_code == 403 and answer.json()["detail"]["error"] == "right_required", path


def test_a_result_you_cannot_read_is_missing_read_or_cited(rig: _Rig) -> None:
    secret = rig.save_secret()
    dossier = rig.as_(EDITOR).client.post(f"{C}/dossiers", json={"hypothesis": "Vance runs the supply"}).json()["id"]
    absent = rig.client.get(f"{C}/results/no-such-result")
    assert absent.status_code == 404
    assert rig.client.get(f"{C}/results/{secret}").json() == absent.json()
    cited = rig.client.post(f"{C}/dossiers/{dossier}/results", json={"result_id": secret, "side": "for"})
    assert (cited.status_code, cited.json()) == (404, absent.json())
    assert rig.client.get(f"{C}/results").json()["results"] == []


def test_the_answer_is_never_taken_from_the_request(rig: _Rig) -> None:
    sent = rig.client.post(
        f"{C}/results",
        json={"kind": "connections", "connections": {"source": "n-vance", "target": "n-pryce"}, "summary": "Made up", "found": {}},
    )
    assert sent.status_code == 422
    assert rig.client.get(f"{C}/results").json()["results"] == []
    asked = rig.client.post(f"{C}/results", json={"kind": "connections"})
    assert asked.status_code == 422


def test_a_save_is_audited_by_id_and_a_job_is_refused(rig: _Rig) -> None:
    r = rig.save_route()
    assert rig.audit.actions[-1] == "result_save"
    assert rig.audit.records[-1]["resolved_query"] == {"result_id": r, "kind": "connections"}
    rig.analyses.job = True
    refused = rig.client.post(f"{C}/results", json={"kind": "query", "query": QUERY, "title": "Too much"})
    assert (refused.status_code, refused.json()["error"]) == (409, "result_too_large")
    assert [x["id"] for x in rig.client.get(f"{C}/results").json()["results"]] == [r]


def test_a_result_is_cited_in_a_dossier(rig: _Rig) -> None:
    r = rig.save_route()
    dossier = rig.client.post(f"{C}/dossiers", json={"hypothesis": "Vance runs the supply"}).json()["id"]
    cited = rig.client.post(f"{C}/dossiers/{dossier}/results", json={"result_id": r, "side": "for", "comment": "Close."})
    assert cited.status_code == 201, cited.text
    (entry,) = cited.json()["entries"]
    assert (entry["kind"], entry["title"], entry["comment"]) == ("result", "How are these connected? Vance, Ryan to Pryce, Jamie", "Close.")
    assert rig.audit.actions[-1] == "dossier_cite_result"


class _Jobs:
    """Records every job submitted, as the real queue would queue it."""

    def __init__(self) -> None:
        self.submitted: list[tuple[str, dict[str, Any]]] = []

    async def submit(self, job_type: str, payload: dict[str, Any]) -> str:
        self.submitted.append((job_type, payload))
        return f"job-{len(self.submitted)}"


class _MatchingGraph(_Graph):
    """The adapter's two pattern reads: a count up to the ceiling, and the match itself."""

    def __init__(self, count: int, *nodes) -> None:  # noqa: ANN002
        super().__init__(*nodes)
        self.count = count
        self.matched = 0

    async def match_count(self, pattern, principal, *, ceiling):  # noqa: ANN001, ANN201
        return min(self.count, ceiling)

    async def match(self, pattern, principal):  # noqa: ANN001, ANN201
        from schemas.domain import Subgraph

        self.matched += 1
        return Subgraph(nodes=[VANCE], edges=[])


def test_the_real_runners_refuse_a_large_query_without_queuing_a_job(rig: _Rig) -> None:
    jobs = _Jobs()
    large = _MatchingGraph(5000, VANCE)
    del app.dependency_overrides[get_result_runners]  # the real runners from here on
    app.dependency_overrides[get_jobs] = lambda: jobs
    app.dependency_overrides[get_graph] = lambda: large
    app.dependency_overrides[get_ontology] = lambda: object()
    app.dependency_overrides[get_handling_scheme] = lambda: load_uk_le_scheme()
    from services.api.app import get_analytics, get_trend_store, get_typology_rules

    for dep in (get_analytics, get_trend_store, get_typology_rules):
        app.dependency_overrides[dep] = lambda: object()
    query = {**QUERY, "limit": 1000}
    refused = rig.as_(EDITOR).client.post(f"{C}/results", json={"kind": "query", "query": query, "title": "Too much"})
    assert (refused.status_code, refused.json()["error"]) == (409, "result_too_large")
    assert jobs.submitted == [] and large.matched == 0
    small = _MatchingGraph(3, VANCE)
    app.dependency_overrides[get_graph] = lambda: small
    kept = rig.client.post(f"{C}/results", json={"kind": "query", "query": query, "title": "Small"})
    assert kept.status_code == 201, kept.text
    assert jobs.submitted == [] and small.matched == 1



def test_saving_a_trend_asks_run_analysis_and_is_audited_as_its_read(rig: _Rig, monkeypatch: pytest.MonkeyPatch) -> None:
    """The F2/C4 clearing review's S9, through the real runners: saving a trend as a result reads its figures as the trend's own
    route does, so it asks `run_analysis` (refused 403 `right_required` without it, nothing kept) and leaves the same
    `read_trend` entry beside `result_save`. Red before: saved by `record_assessment` alone, with no `read_trend`."""
    from datetime import UTC, datetime

    from services.api import app as app_module
    from services.api.app import get_analytics, get_trend_store, get_typology_rules

    from schemas.analytics import CountedHandling, TrendPoint, TrendResult
    from schemas.trends import TrendDefinition, TrendDefinitionInput, TrendFigures

    at = datetime(2026, 12, 8, 9, 0, tzinfo=UTC)
    saved = TrendDefinition(id="trend-ferry", investigation_id="inv-1", title="Ferry calls", event_types=["CALLED"],
                            created_by=EDITOR.id, created_at=at, updated_at=at)  # fmt: skip

    class _Trends:
        async def get(self, case_id: str, trend_id: str) -> TrendDefinition | None:
            return saved if trend_id == saved.id else None

    async def figures(*_args: Any, **_kwargs: Any) -> TrendFigures:
        handling = CountedHandling(classification="OFFICIAL", handling_code="P", originator="unit-1", owning_unit="unit-1")
        return TrendFigures(
            definition=TrendDefinitionInput(**saved.model_dump(include=set(TrendDefinitionInput.model_fields))),
            result=TrendResult(interval="week", measure="count", total=2, events=2, classifications=["OFFICIAL"],
                               handlings=[handling], points=[TrendPoint(period_start=at, value=2)]),  # fmt: skip
            as_of=at, window_start=at, marking="OFFICIAL",
        )

    del app.dependency_overrides[get_result_runners]  # the real runners from here on
    monkeypatch.setattr(app_module, "_trend_figures", figures)
    app.dependency_overrides[get_trend_store] = lambda: _Trends()
    for dep in (get_analytics, get_typology_rules):
        app.dependency_overrides[dep] = lambda: object()
    app.dependency_overrides[get_ontology] = lambda: object()
    app.dependency_overrides[get_handling_scheme] = lambda: load_uk_le_scheme()
    body = {"kind": "trend", "trend_id": "trend-ferry"}
    no_analysis = EDITOR.model_copy(update={"roles": ["right:record_assessment", "right:investigate"]})
    refused = rig.as_(no_analysis).client.post(f"{C}/results", json=body)
    assert refused.status_code == 403, refused.text
    assert (refused.status_code, refused.json()["detail"]["error"], refused.json()["detail"]["right"]) == (
        403, "right_required", "run_analysis",
    )  # fmt: skip
    assert rig.audit.actions == []
    kept = rig.as_(EDITOR).client.post(f"{C}/results", json=body)
    assert kept.status_code == 201, kept.text
    assert rig.audit.actions == ["read_trend", "result_save"]
