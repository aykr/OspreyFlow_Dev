"""The case routes served without `investigate`, each run against the real app and its real stores: none gives its reader the graph, an
alert's words or reasons, or another person's own things (the gate sweep, R185 and R188, lists 1 and 5; rules 3, 4 and 15).

The investigate gate (`test_case_writes_ask_investigate.py`) lists the case routes served without `investigate`: `BY_DESIGN` with the
role and the right, and `LEFT` with a reason in prose. The case route sweep (`test_case_route_rights_sweep.py`) lists the routes open
to a Reports viewer (`OPENED_BY_REPORTS`). None ran its entries' answers. Here each is run.

**The world**, in the running app's own stores (rule 15: they refuse what they refuse), made through the real routes where one makes
it: a case of `unit-1` over its dataset; a person `ZEPHYRINE` in the graph; an active alert over them carrying its words, a close reason
and a suppression reason; and another person's own things: a hotlist of their value, a watched pattern and its watch, a trend, a rule,
a published dossier and a published report.

**Each run** (`runs`) is one call: a route, the ids it is asked about (real ones: another person's thing, and for a person's own
things the reader's own as well), a body its model takes, and the reader: an Author of exactly the route's rights (with the Rules
place's where the route asks it), never `investigate`; or, for the Reports viewer's routes, a Reports viewer. **Every run's answer is
pinned** (`EXPECTED`): its status, and for any but a success, why. No answer holds a planted word or the person's node id.

**LEFT's reasons as checks** (`LEFT_KIND`, every entry kinded): *a person's own*: another's is answered as one not there (404), the
reader's own is served, and a list holds the reader's own and never another's; *the case's content*: the route resolves the case's
level, and gives nothing planted; *the rules' place*: the route asks the Rules place.

**Shown red** (rule 15): the queue's shaping for a reader without `investigate` dropped, the Reports viewer's queue gives the alert's
words, its reasons and the person's id (`test_the_run_is_red_with_the_queue_s_shaping_dropped`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from services.api.alerts import AlertStore
from services.api.config import PostgresConfig
from services.api.investigations import AccessLevel, InvestigationStore
from services.api.pattern_store import PatternStore

from conduit_common.identity import new_id
from schemas.domain import Alert, AlertMode, Principal
from tests.conftest import default_claims, sign_token
from tests.ingest.test_pattern_rules import ORGANISATION_WITH_A_PHONE
from tests.services.api.case_dataset import dataset_for, give_case_its_dataset
from tests.services.api.test_case_route_rights_sweep import OPENED_BY_REPORTS
from tests.services.api.test_case_writes_ask_investigate import LEFT, PLACE, case_routes
from tests.services.api.test_reports import _app_graph, _node, _write

pytestmark = pytest.mark.store

CASE_PREFIX = "/v1/investigations/{investigation_id}"
AUTHOR = Principal(id="sweep-author", clearance="OFFICIAL", org_unit="unit-1")
READER, OTHER, VIEWER = "sweep-reader", "sweep-other", "sweep-viewer"
PERSON, ALERT_WORDS, CLOSE_WHY, QUIET_WHY = "ZEPHYRINE", "SWEEP ALERT WORDS", "SWEEP CLOSE WHY", "SWEEP QUIET WHY"
OTHERS_VALUE, OTHERS_PATTERN = "SWEEP-OTHERS-HOTLIST", "SWEEP OTHERS PATTERN"
_REVIEW = (date.today() + timedelta(days=30)).isoformat()
#: A one-pixel PNG: the site plan's image.
_PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                     "1f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082")  # fmt: skip

OWN, CASE_CONTENT, RULES_PLACE = "a person's own", "the case's content", "the rules' place"
#: Each LEFT entry's reason, as a kind, each with its check (module docstring).
LEFT_KIND: dict[tuple[str, str], str] = {
    ("GET", ""): CASE_CONTENT, ("GET", "/datasets"): CASE_CONTENT, ("PUT", "/datasets"): CASE_CONTENT, ("PUT", "/tab"): OWN,
    ("PATCH", ""): CASE_CONTENT, ("GET", "/access"): CASE_CONTENT, ("GET", "/author-candidates"): CASE_CONTENT,
    ("PUT", "/author/{account_id}"): CASE_CONTENT, ("POST", "/hotlists"): OWN, ("GET", "/hotlists"): OWN,
    ("PUT", "/hotlists/{hotlist_id}/audience"): OWN, ("POST", "/monitors"): OWN, ("GET", "/monitors"): OWN,
    ("PUT", "/monitors/{monitor_id}/schedule"): OWN, ("POST", "/sites"): CASE_CONTENT, ("POST", "/rules"): RULES_PLACE,
    ("POST", "/rules/{rule_id}/retire"): RULES_PLACE, ("POST", "/rules/{rule_id}/approve"): RULES_PLACE,
    ("POST", "/rules/{rule_id}/reject"): RULES_PLACE, ("POST", "/rules/{rule_id}/change"): RULES_PLACE,
    ("POST", "/rules/sentence"): RULES_PLACE, ("POST", "/rules/{rule_id}/make-live"): RULES_PLACE,
    ("GET", "/trends/options"): CASE_CONTENT, ("POST", "/trends"): CASE_CONTENT, ("GET", "/trends"): CASE_CONTENT,
    ("DELETE", "/trends/{trend_id}"): CASE_CONTENT, ("GET", "/models/engines"): CASE_CONTENT,
}  # fmt: skip


@dataclass
class Run:
    """One call: the route, a label for whose thing it is asked about, its ids, its body, and who asks."""

    method: str
    path: str
    whose: str = ""
    ids: dict[str, str] = field(default_factory=dict)
    body: Any = None
    files: Any = None
    viewer: bool = False
    #: The route stores a file in the object store (a site plan's image).
    needs_object_store: bool = False

    @property
    def key(self) -> str:
        return " ".join(x for x in (("viewer" if self.viewer else "reader"), self.method, self.path or "/", self.whose) if x)


def _token(key: rsa.RSAPrivateKey, sub: str, roles: list[str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {sign_token(key, default_claims(sub=sub, roles=roles, org_unit='unit-1'))}"}


def _route(method: str, path: str) -> APIRoute:
    from services.api.app import app

    return next(r for r in app.routes if isinstance(r, APIRoute) and r.path == CASE_PREFIX + path and method in r.methods)


def _dependency_names(route: APIRoute) -> set[str]:
    def names(dependant: Any) -> set[str]:
        return {getattr(d.call, "__qualname__", "") for d in dependant.dependencies} | {n for d in dependant.dependencies for n in names(d)}

    return names(route.dependant)


def asks_the_place(method: str, path: str) -> bool:
    return any(n.endswith("require_rules_place") for n in _dependency_names(_route(method, path)))


def asks_a_case_level(method: str, path: str) -> bool:
    """The route resolves the case at a level (`_authorized_at`'s dependency), so it answers only someone who may open the case."""
    return any("_authorized_at" in n for n in _dependency_names(_route(method, path)))


def _rights(method: str, path: str) -> set[str]:
    rights = next(r for m, p, r in case_routes() if (m, p) == (method, path))
    held = rights | (PLACE if asks_the_place(method, path) else set())
    assert "investigate" not in held
    return held


async def _world() -> dict[str, str]:
    """The case, its dataset, the graph's person and the alert over them; each reader's level; another person's pattern, and the reader's."""
    store = await InvestigationStore.connect(PostgresConfig.from_env().dsn)
    alerts = await AlertStore.connect(PostgresConfig.from_env().dsn)
    patterns = await PatternStore.connect(PostgresConfig.from_env().dsn)
    try:
        case = await store.create(AUTHOR, name="Sweep case")
        await give_case_its_dataset(case.id, AUTHOR)
        for who in (READER, OTHER):
            await store.set_grant(case.id, who, AccessLevel.AUTHOR, by=AUTHOR)
        await store.set_grant(case.id, VIEWER, AccessLevel.VIEWER, by=AUTHOR)
        async with _app_graph() as graph:
            (person,) = await _write(graph, [_node("Person", {"family_name": PERSON}, dataset=dataset_for(AUTHOR))])
        # Active (a close proposed, waiting for a second person: counted open), so the queue's own view holds it.
        alert = Alert(id=new_id(), rule_id=f"typology:{new_id()}", owner_id="deployer", mode=AlertMode.FULL,
                      referent_node_ids=[person], investigation_id=case.id, dataset_id=dataset_for(AUTHOR),
                      created_at=datetime.now(UTC), typology="structuring", words=ALERT_WORDS, status="closing",
                      disposition="false_positive", disposition_reason=CLOSE_WHY, close_proposed_by="sweep-analyst",
                      close_proposed_at=datetime.now(UTC), suppress_reason=QUIET_WHY, suppressed_by="sweep-analyst",
                      suppressed_until=date.today() + timedelta(days=3))  # fmt: skip
        await alerts.save(alert)

        def person_of(sub: str) -> Principal:
            return Principal(id=sub, clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])

        others = await patterns.save(person_of(OTHER), pattern_id=None, name=OTHERS_PATTERN, definition=ORGANISATION_WITH_A_PHONE)
        own = await patterns.save(person_of(READER), pattern_id=None, name="Sweep reader's pattern", definition=ORGANISATION_WITH_A_PHONE)
        return {"case": case.id, "dataset": dataset_for(AUTHOR), "person": person, "alert": alert.id,
                "others_pattern": others.pattern_id, "own_pattern": own.pattern_id}  # fmt: skip
    finally:
        await store.close()
        await alerts.close()
        await patterns.close()


def _others_things(client: TestClient, key: rsa.RSAPrivateKey, world: dict[str, str]) -> None:
    """Another person's own things, each made through its real route, as they would make it: ids added to `world`."""
    case = f"/v1/investigations/{world['case']}"

    def as_other(method: str, path: str, rights_of: tuple[str, str] | None = None, roles: list[str] | None = None, **kw: Any) -> Any:
        held = roles if roles is not None else [f"right:{r}" for r in sorted(_rights(*rights_of))]  # type: ignore[misc]
        answer = client.request(method, case + path, headers=_token(key, OTHER, held), **kw)
        assert answer.status_code in (200, 201), (method, path, answer.status_code, answer.text)
        return answer.json()

    world["others_hotlist"] = as_other("POST", "/hotlists", ("POST", "/hotlists"),
                                       json={"identifier": OTHERS_VALUE, "review_date": _REVIEW})["id"]  # fmt: skip
    world["others_monitor"] = as_other("POST", "/monitors", ("POST", "/monitors"), json={"pattern_id": world["others_pattern"]})["id"]
    world["others_trend"] = as_other("POST", "/trends", ("POST", "/trends"), json={"title": "Sweep other's trend", "source": "alerts"})["id"]
    world["others_rule"] = as_other("POST", "/rules/sentence", roles=["analyst", "rule_author"], json={
        "name": "Sweep other's rule", "sentence": {"subject": "Person", "scope": "just_me"}, "dataset_id": world["dataset"]})["id"]  # fmt: skip
    # A published dossier and a published report, made by an analyst (who reads and changes the case's dossiers).
    dossier = as_other("POST", "/dossiers", roles=["analyst"], json={"hypothesis": "Sweep: the other's hypothesis"})["id"]
    as_other("PUT", f"/dossiers/{dossier}/conclusion", roles=["analyst"], json={"text": "It holds.", "confidence": "likely"})
    as_other("POST", f"/dossiers/{dossier}/close", roles=["analyst"], json={"status": "supported"})
    as_other("POST", f"/dossiers/{dossier}/publish", roles=["analyst"])
    world["others_dossier"] = dossier
    report = as_other("POST", "/canvas-reports", roles=["analyst"], json={"title": "Sweep: the other's report"})["id"]
    as_other("POST", f"/canvas-reports/{report}/publish", roles=["analyst"])
    world["others_report"] = report


def runs(world: dict[str, str]) -> list[Run]:
    """Every run: LEFT, BY_DESIGN's other routes and OPENED_BY_REPORTS, each with real ids and a body its model takes. Handing the case
    over and removing it go last, as each changes the world the others run in."""
    sentence = {"name": "Sweep reader's sentence", "sentence": {"subject": "Person", "scope": "just_me"}, "dataset_id": world["dataset"]}
    reader = [
        Run("GET", ""), Run("GET", "/access"), Run("GET", "/datasets"), Run("PUT", "/datasets", body={"dataset_ids": [world["dataset"]]}),
        Run("PUT", "/tab", body={"hidden": True}), Run("PATCH", "", body={"name": "Sweep case, renamed"}),
        Run("GET", "/author-candidates"),
        Run("POST", "/hotlists", body={"identifier": "SWEEP-READERS-VALUE", "review_date": _REVIEW}), Run("GET", "/hotlists"),
        Run("PUT", "/hotlists/{hotlist_id}/audience", "another's", {"hotlist_id": world["others_hotlist"]}, {"audience": "only_me"}),
        Run("PUT", "/hotlists/{hotlist_id}/audience", "own", {"hotlist_id": "@reader POST /hotlists"}, {"audience": "only_me"}),
        Run("POST", "/monitors", body={"pattern_id": world["own_pattern"]}), Run("GET", "/monitors"),
        Run("PUT", "/monitors/{monitor_id}/schedule", "another's", {"monitor_id": world["others_monitor"]}, {"every": "weekly", "hour": 5, "weekday": 1}),
        Run("PUT", "/monitors/{monitor_id}/schedule", "own", {"monitor_id": "@reader POST /monitors"}, {"every": "weekly", "hour": 5, "weekday": 1}),
        Run("POST", "/sites", files={"image": ("plan.png", _PNG, "image/png")}, body={"label": "Sweep plan", "marking": "OFFICIAL"},
            needs_object_store=True),
        Run("POST", "/rules", body={"name": "Sweep reader's rule", "dataset_id": world["dataset"], "just_me": True,
                                    "params": {"typology": "structuring", "threshold": 10000, "window_days": 7, "minimum_count": 3}}),
        Run("POST", "/rules/sentence", body=sentence),
        Run("POST", "/rules/{rule_id}/change", "another's", {"rule_id": world["others_rule"]}, sentence),
        Run("POST", "/rules/{rule_id}/reject", "another's", {"rule_id": world["others_rule"]}, {"reason": "Not this one"}),
        Run("POST", "/rules/{rule_id}/approve", "another's", {"rule_id": world["others_rule"]}),
        Run("POST", "/rules/{rule_id}/make-live", "another's", {"rule_id": world["others_rule"]}),
        Run("POST", "/rules/{rule_id}/retire", "another's", {"rule_id": world["others_rule"]}),
        Run("GET", "/trends/options"), Run("POST", "/trends", body={"title": "Sweep reader's trend", "source": "alerts"}),
        Run("GET", "/trends"), Run("DELETE", "/trends/{trend_id}", "another's", {"trend_id": world["others_trend"]}),
        Run("GET", "/models/engines"), Run("GET", "/data-feeds"), Run("GET", "/reports"), Run("GET", "/reports/feed"),
        Run("GET", "/published/dossiers"), Run("GET", "/published/dossiers/{dossier_id}", "another's", {"dossier_id": world["others_dossier"]}),
        Run("GET", "/published/reports"), Run("GET", "/published/reports/{report_id}", "another's", {"report_id": world["others_report"]}),
    ]  # fmt: skip
    viewer = [Run(m, p[len(CASE_PREFIX):], viewer=True) for m, p in sorted(OPENED_BY_REPORTS) if "{" not in p[len(CASE_PREFIX):] and m == "GET"]
    viewer += [Run("PUT", "/tab", body={"hidden": True}, viewer=True),
               Run("GET", "/published/dossiers/{dossier_id}", "another's", {"dossier_id": world["others_dossier"]}, viewer=True),
               Run("GET", "/published/reports/{report_id}", "another's", {"report_id": world["others_report"]}, viewer=True)]  # fmt: skip
    last = [Run("PUT", "/author/{account_id}", "another's", {"account_id": OTHER}), Run("DELETE", "")]
    return reader + viewer + last


#: Rights a route asks in its body beyond its own (a just-me sentence is a watch: `keep_watches`), held by the reader so the run reaches
#: past them; none is `investigate`.
EXTRA_RIGHTS: dict[tuple[str, str], set[str]] = {
    ("POST", "/rules/sentence"): {"keep_watches"},
    ("POST", "/rules/{rule_id}/change"): {"keep_watches"},
}
#: Every run's answer, and why where it is not a success. A run answering otherwise fails the test, so no refusal passes unexplained.
EXPECTED: dict[str, tuple[int, str]] = {
    "reader GET /": (200, ""), "reader GET /access": (200, ""), "reader GET /datasets": (200, ""), "reader PUT /datasets": (200, ""),
    "reader PUT /tab": (204, ""), "reader PATCH /": (200, ""),
    "reader GET /author-candidates": (502, "reads the people from the identity provider's admin API, which the test stores do not hold"),
    "reader POST /hotlists": (201, ""), "reader GET /hotlists": (200, ""),
    "reader PUT /hotlists/{hotlist_id}/audience another's": (404, "another person's hotlist is answered as one not there (OWN)"),
    "reader PUT /hotlists/{hotlist_id}/audience own": (200, ""),
    "reader POST /monitors": (201, ""), "reader GET /monitors": (200, ""),
    "reader PUT /monitors/{monitor_id}/schedule another's": (404, "another person's watch is answered as one not there (OWN)"),
    "reader PUT /monitors/{monitor_id}/schedule own": (200, ""),
    "reader POST /sites": (201, ""), "reader POST /rules": (201, ""), "reader POST /rules/sentence": (201, ""),
    "reader POST /rules/{rule_id}/change another's": (200, "FINDING for the conductor: any Author holding the route's rights and "
                                                         "keep_watches changes another person's just-me rule's sentence; no owner "
                                                         "check (ownership, not a read: not changed)"),
    "reader POST /rules/{rule_id}/reject another's": (403, "rejecting a proposed change is the administrator's (ADR-133 decision 7), named"),
    "reader POST /rules/{rule_id}/approve another's": (403, "approving a proposed change is the administrator's (ADR-133 decision 7), named"),
    "reader POST /rules/{rule_id}/make-live another's": (409, "the rule has no draft to make live, said in words"),
    "reader POST /rules/{rule_id}/retire another's": (200, "FINDING for the conductor: any Author holding deploy_rules retires another "
                                                         "person's just-me rule; no owner check (ownership, not a read: not changed)"),
    "reader GET /trends/options": (200, ""), "reader POST /trends": (201, ""), "reader GET /trends": (200, ""),
    "reader DELETE /trends/{trend_id} another's": (204, "a trend is the case's, not a person's (LEFT: as GET …/trends lists them)"),
    "reader GET /models/engines": (200, ""), "reader GET /data-feeds": (200, ""), "reader GET /reports": (200, ""),
    "reader GET /reports/feed": (200, ""), "reader GET /published/dossiers": (200, ""),
    "reader GET /published/dossiers/{dossier_id} another's": (200, ""), "reader GET /published/reports": (200, ""),
    "reader GET /published/reports/{report_id} another's": (200, ""),
    "viewer GET /": (200, ""), "viewer GET /access": (200, ""), "viewer GET /alert-queue": (200, ""),
    "viewer GET /alert-queue/counts": (200, ""), "viewer GET /data-feeds": (200, ""), "viewer GET /datasets": (200, ""),
    "viewer GET /models/engines": (200, ""), "viewer GET /published/dossiers": (200, ""), "viewer GET /published/reports": (200, ""),
    "viewer GET /reports": (200, ""), "viewer GET /reports/feed": (200, ""), "viewer PUT /tab": (204, ""),
    "viewer GET /published/dossiers/{dossier_id} another's": (200, ""), "viewer GET /published/reports/{report_id} another's": (200, ""),
    "reader PUT /author/{account_id} another's": (502, "checks the new Author among the identity provider's people (not held here)"),
    "reader DELETE /": (204, ""),
}  # fmt: skip


def kind_problems(statuses: dict[str, int], answers: dict[str, Any]) -> list[str]:
    """Each LEFT entry held to its kind's check (module docstring)."""
    found = []
    for (method, path), kind in sorted(LEFT_KIND.items()):
        mine = [k for k in statuses if k.startswith(f"reader {method} {path or '/'}") and k.split(" ")[2] == (path or "/")]
        if kind == OWN and "{" in path:
            if statuses.get(f"reader {method} {path} another's") != 404 or not 200 <= statuses.get(f"reader {method} {path} own", 0) < 300:
                found.append(f"{method} {path}: another's not refused as missing, or the reader's own not served")
        elif kind == OWN and method == "GET":
            listed = str(answers.get(f"reader {method} {path}"))
            if OTHERS_VALUE in listed or OTHERS_PATTERN in listed or not ("SWEEP-READERS-VALUE" in listed or "Sweep reader's pattern" in listed
                                                                         or answers.get(f"reader {method} {path}")):
                found.append(f"{method} {path}: lists another's, or not the reader's own")
        elif kind == CASE_CONTENT and not asks_a_case_level(method, path):
            found.append(f"{method} {path}: answers without the case's level")
        elif kind == RULES_PLACE and not asks_the_place(method, path):
            found.append(f"{method} {path}: does not ask the Rules place")
        if not mine and (method, path) != ("PUT", "/tab"):
            found.append(f"{method} {path}: not run")
    return found


def planted_in(text: str, world: dict[str, str]) -> list[str]:
    """What the world planted, found in an answer: the graph's person by name and node id, the alert's words and both reasons, and
    another person's hotlist value and pattern. The alert's own id is not among them: the queue lists its alerts by id (R183)."""
    return [w for w in (PERSON, ALERT_WORDS, CLOSE_WHY, QUIET_WHY, OTHERS_VALUE, OTHERS_PATTERN, world["person"]) if w in text]


#: Runs that store a file, so need the object store (`MINIO_ENDPOINT`): where none runs (the R63 test stores hold none; CI's does)
#: they are not run, and recorded as not run (-1), and only these may be.
NEEDS_THE_OBJECT_STORE = {"reader POST /sites"}


def object_store_up() -> bool:
    import os
    import socket

    host, _, port = os.environ.get("MINIO_ENDPOINT", "localhost:9000").partition(":")
    try:
        socket.create_connection((host, int(port or 9000)), timeout=1).close()
        return True
    except OSError:
        return False


def run_all(client: TestClient, key: rsa.RSAPrivateKey, world: dict[str, str], chosen: list[Run]) -> tuple[dict[str, int], dict[str, Any], list[str]]:
    """Each run: its status, its answer, and what of the planted world it held."""
    statuses: dict[str, int] = {}
    answers: dict[str, Any] = {}
    found: list[str] = []
    store_up = object_store_up()
    for run in chosen:
        if run.needs_object_store and not store_up:
            statuses[run.key] = -1
            continue
        url = (CASE_PREFIX + run.path).replace("{investigation_id}", world["case"])
        for name, value in run.ids.items():
            # "@<run>": the id that run's own create answered (the reader's own item).
            url = url.replace("{" + name + "}", str(answers[value[1:]]["id"]) if value.startswith("@") else value)
        held = _rights(run.method, run.path) | EXTRA_RIGHTS.get((run.method, run.path), set())
        sub, roles = (VIEWER, ["reports_viewer"]) if run.viewer else (READER, [f"right:{r}" for r in sorted(held)])
        if run.files is not None:
            answer = client.request(run.method, url, headers=_token(key, sub, roles), data=run.body, files=run.files)
        else:
            answer = client.request(run.method, url, headers=_token(key, sub, roles), json=run.body)
        statuses[run.key] = answer.status_code
        try:
            answers[run.key] = answer.json()
        except ValueError:
            answers[run.key] = answer.text
        if held := planted_in(answer.text, world):
            found.append(f"{run.key}: {held}")
    return statuses, answers, found


@pytest.fixture
def api_env(jwks_url: str) -> Iterator[None]:
    from tests.services.api.test_reports import api_env as reports_env

    yield from reports_env.__wrapped__(jwks_url)  # type: ignore[attr-defined]


@pytest.fixture
def app_client(api_env: None) -> Iterator[TestClient]:
    from tests.services.api.test_reports import _app_client

    with _app_client() as client:
        yield client


def test_every_left_entry_has_a_kind() -> None:
    assert set(LEFT_KIND) == set(LEFT), sorted(set(LEFT) ^ set(LEFT_KIND))


def _run_the_world(client: TestClient, key: rsa.RSAPrivateKey) -> tuple[dict[str, str], dict[str, int], dict[str, Any], list[str]]:
    world = asyncio.run(_world())
    _others_things(client, key, world)
    statuses, answers, found = run_all(client, key, world, runs(world))
    return world, statuses, answers, found


def test_each_case_route_served_without_investigate_gives_nothing_it_should_not(
    app_client: TestClient, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """Lists 1 and 5: every run's answer is the one pinned (EXPECTED), none holds anything planted, and each LEFT entry holds to its
    kind's check."""
    key, _ = keypair
    _, statuses, answers, found = _run_the_world(app_client, key)
    assert found == []
    not_run = {k for k, s in statuses.items() if s == -1}
    assert not_run <= NEEDS_THE_OBJECT_STORE and (not_run == set() or not object_store_up()), not_run
    assert {k: s for k, s in statuses.items() if s != -1 and EXPECTED.get(k, (None,))[0] != s} == {}
    assert set(statuses) == set(EXPECTED), sorted(set(statuses) ^ set(EXPECTED))
    assert kind_problems(statuses, answers) == []


def test_the_run_is_red_with_the_queue_s_shaping_dropped(
    app_client: TestClient, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15, at the route the run reaches: the queue's shaping for a reader without investigate (`queued_without_graph`) left out,
    the Reports viewer's queue gives the alert's words, both reasons and the person's node id, and the run says so."""
    from services.api import app as app_module

    monkeypatch.setattr(app_module.alert_queue, "queued_without_graph", lambda row: row)
    key, _ = keypair
    world, statuses, answers, found = _run_the_world(app_client, key)
    assert statuses["viewer GET /alert-queue"] == 200
    (queue,) = [f for f in found if f.startswith("viewer GET /alert-queue:")]
    assert all(w in queue for w in (ALERT_WORDS, CLOSE_WHY, QUIET_WHY, world["person"])), queue


def test_the_kind_checks_find_their_planted_faults() -> None:
    """Rule 15: another's thing served, the reader's own refused; a list holding another's; a case route answered without the case's
    level; a rules route without the place: each found."""
    statuses = {"reader PUT /hotlists/{hotlist_id}/audience another's": 200, "reader PUT /hotlists/{hotlist_id}/audience own": 404}
    answers = {"reader GET /hotlists": {"hotlists": [{"identifier": OTHERS_VALUE}]}}
    problems = kind_problems(statuses, answers)
    assert "PUT /hotlists/{hotlist_id}/audience: another's not refused as missing, or the reader's own not served" in problems
    assert "GET /hotlists: lists another's, or not the reader's own" in problems
    assert asks_a_case_level("GET", "/trends") and asks_a_case_level("POST", "/rules/{rule_id}/retire")
    assert asks_the_place("POST", "/rules/{rule_id}/retire") and not asks_the_place("GET", "/datasets")
