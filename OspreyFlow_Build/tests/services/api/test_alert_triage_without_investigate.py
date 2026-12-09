"""Every alert route gives a reader without `investigate` no graph content, and no free-text reason's words (the owner's R183 items 5
and 6, the conductor's word of 9 December 2026; rules 3 and 4).

The triage routes (claim, release, close, approve, send back, assign, suppress) answer with the alert as stored, and the queue's rows
carry it with a summary that names its entities: each gave a Rule author, a Reports viewer (the queue's rows: ADR-145 Amendment 4
decision 10) and a custom role holding the queue's rights without `investigate` the alert's node, link and event ids, its words (which
carry entity ids) and the words of its reasons (the close's, the proposed close's, the suppression's). Now each is shaped as the
explanation is (`alert_queue.alert_without_graph`): no reference to the graph, a summary from its rule alone, and in place of each
reason's words one sentence saying a reason was given (`REASON_WITHHELD`), so the reader sees that it exists and never what it says.
No count is added to these answers: the explanation's counts are the only ones, taken over lists read as the reader. A holder of
`investigate` (the analyst) still gets every id and every reason's words.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from schemas.domain import Alert, Principal
from services.api import app as app_module

from tests.services.api.test_alert_evidence_withheld import CASE, _alert
from tests.services.api.test_alert_read_without_investigate import (
    ANALYST,
    REPORTS_VIEWER,
    WITHOUT,
    custom_reader,
    graph_words_in,
    routes_over,
)

#: The reasons' own words, each naming an entity as an analyst would: none may reach a reader without `investigate`.
CLOSE_WHY = "Checked: Name of n-a is the courier"
SUPPRESS_WHY = "Quiet while Name of n-b is in hospital"
SEND_BACK_WHY = "Look again at Name of n-a"
#: Words found only in the reasons ("Name of" is also how the directory fake names a person, which the explanation may say: ADR-106).
REASON_WORDS = ("courier", "hospital", "Look again")


def _one(name: str, **update: Any) -> Alert:
    base = _alert(name, nodes=["n-a", "n-b"], edges=["e-1"], events=["t-1"], words=f"Finding {name} over n-a")
    return base.model_copy(update={"disposition_reason": CLOSE_WHY, "suppress_reason": SUPPRESS_WHY, **update})


#: One alert per route, in the state its route acts on; each carries a close reason and a suppression reason as stored.
ALERTS = {
    "claim": _one("tr-claim"),
    "release": _one("tr-release", status="claimed", assignee=None),
    "disposition": _one("tr-close"),
    "approve-close": _one("tr-approve", status="closing", disposition="false_positive", close_proposed_by="someone-else"),
    "send-back": _one("tr-send", status="closing", disposition="false_positive", close_proposed_by="someone-else"),
    "assign": _one("tr-assign"),
    "suppress": _one("tr-suppress", routed_team="team-1"),
}
#: Suppressed today (What raises alerts lists it beside its rule), with both reasons as stored (the review's M1).
QUIET = _one("tr-quiet", suppressed_until=datetime.now(UTC).date() + timedelta(days=3), suppressed_by="lead-1")
UNTIL = (datetime.now(UTC).date() + timedelta(days=5)).isoformat()
BODIES: dict[str, dict[str, Any] | None] = {
    "claim": None,
    "release": None,
    "disposition": {"disposition": "false_positive", "reason": CLOSE_WHY},
    "approve-close": None,
    "send-back": {"reason": SEND_BACK_WHY},
    "assign": {"assignee": "member-2"},
    "suppress": {"until": UNTIL, "reason": SUPPRESS_WHY},
}
#: Each route, as the gate names it: (method, path under the case).
ROUTES = {name: ("POST", f"/alert-queue/{{alert_id}}/{name}") for name in ALERTS} | {"queue": ("GET", "/alert-queue")}
#: The alert routes that carry no alert's content (the gate's NO_ALERT_CONTENT), run over the same alerts (the review's M2).
NO_CONTENT_ROUTES = {
    "sources": ("GET", "/alert-sources"),
    "counts": ("GET", "/alert-queue/counts"),
    "assignees": ("GET", "/alert-assignees"),
    "teams": ("GET", "/alert-teams"),
}


@contextmanager
def triage_routes(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[TestClient, dict[str, Principal]]]:
    """The routes over the seven alerts. Whom an alert may be given to, and the team the reader leads today, are the directory's and
    the custom-role store's: here `member-2` may be given one, and every reader leads `team-1`."""

    async def allowed(*_: Any) -> set[str]:
        return {"member-2"}

    async def leads(*_: Any) -> set[str]:
        return {"team-1"}

    monkeypatch.setattr(app_module, "_alert_assignee_ids", allowed)
    monkeypatch.setattr(app_module, "_leads_today", leads)
    with routes_over([*ALERTS.values(), QUIET], hotlists=_NoWatches()) as (client, who, _):
        app_module.app.dependency_overrides.update({
            app_module.get_typology_rules: lambda: _OneRule(),
            app_module.get_monitors_store: lambda: _NoWatches(),
            app_module.get_patterns_store: lambda: _NoWatches(),
        })  # fmt: skip
        yield client, who


class _OneRule:
    """The case's one rule, `r1`, which every alert here was raised by (`typology:r1`)."""

    async def list_for_case(self, investigation_id: str, principal: Principal) -> list[Any]:
        from schemas.domain import TypologyRule
        from schemas.sentences import RuleSentence, SentenceRuleParams

        from tests.services.api.test_alert_evidence_withheld import NOW

        return [TypologyRule(id="r1", investigation_id=CASE, owner_id="deployer", name="Structuring", created_at=NOW,
                             trigger="post_commit", dataset_id="ds-1",
                             params=SentenceRuleParams(pattern_id="p", sentence=RuleSentence.model_validate({"subject": "Person"})))]  # fmt: skip


class _NoWatches:
    """The reader's own hotlists and watched patterns, and the patterns store: none here."""

    async def list_authorized(self, principal: Principal) -> list[Any]:
        return []

    async def get_authorized(self, *_: Any) -> Any:
        raise AssertionError("no watched pattern here")


def answer(client: TestClient, who: dict[str, Principal], reader: Principal, name: str) -> tuple[int, Any]:
    """One route's status and body as `reader`."""
    who["as"] = reader
    if name == "queue":
        response = client.get(f"/v1/investigations/{CASE}/alert-queue", params={"status": "all"})
    elif name in NO_CONTENT_ROUTES:
        response = client.get(f"/v1/investigations/{CASE}" + NO_CONTENT_ROUTES[name][1])
    else:
        url = f"/v1/investigations/{CASE}/alert-queue/{ALERTS[name].id}/{name}"
        body = BODIES[name]
        response = client.post(url, json=body) if body is not None else client.post(url)
    return response.status_code, response.json()


def reason_words_in(body: Any) -> list[str]:
    import json

    text = json.dumps(body)
    return [w for w in REASON_WORDS if w in text]


def alerts_in(name: str, body: Any) -> list[dict[str, Any]]:
    return [row["alert"] for row in body] if name == "queue" else [body]


@pytest.mark.parametrize("name", sorted(ROUTES))
@pytest.mark.parametrize("reader", sorted(WITHOUT))
def test_a_reader_without_investigate_is_given_no_graph_and_no_reasons_words(
    monkeypatch: pytest.MonkeyPatch, reader: str, name: str
) -> None:
    """Red before: each route gave the Rule author and the custom role the alert as stored, its ids, its words and its reasons."""
    with triage_routes(monkeypatch) as (client, who):
        status, body = answer(client, who, WITHOUT[reader], name)
    assert status == 200, (name, body)
    assert graph_words_in(body) == [] and reason_words_in(body) == [], (name, graph_words_in(body), reason_words_in(body))
    for alert in alerts_in(name, body):
        assert (alert["referent_node_ids"], alert["edge_ids"], alert["event_ids"], alert["words"]) == ([], [], [], None)
        # That a reason exists is said; never its words.
        assert alert["disposition_reason"] in (None, app_module.alert_queue.REASON_WITHHELD), alert["id"]
        assert alert["suppress_reason"] in (None, app_module.alert_queue.REASON_WITHHELD), alert["id"]
    if name == "queue":
        assert {row["summary"] for row in body} == {"structuring"}


def test_the_reports_viewer_s_queue_rows_name_no_entity_and_say_no_reason() -> None:
    """The Reports Viewer reads the queue's rows without the place (ADR-145 Amendment 4 decision 10) and without `investigate`."""
    with pytest.MonkeyPatch.context() as mp, triage_routes(mp) as (client, who):
        status, body = answer(client, who, REPORTS_VIEWER, "queue")
    assert status == 200 and len(body) == len(ALERTS) + 1
    assert graph_words_in(body) == [] and reason_words_in(body) == []
    assert {row["alert"]["disposition_reason"] for row in body} == {app_module.alert_queue.REASON_WITHHELD}


@pytest.mark.parametrize("name", sorted(ROUTES))
def test_a_holder_of_investigate_still_gets_the_ids_and_the_reasons_words(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    """Rule 4's other half: the analyst's answers are as before."""
    with triage_routes(monkeypatch) as (client, who):
        status, body = answer(client, who, ANALYST, name)
    assert status == 200, (name, body)
    for alert in alerts_in(name, body):
        assert alert["referent_node_ids"] == ["n-a", "n-b"] and alert["edge_ids"] == ["e-1"]
        assert (alert["disposition_reason"], alert["suppress_reason"]) == (CLOSE_WHY, SUPPRESS_WHY)
    if name == "queue":
        assert all("Name of n-a" in row["summary"] for row in body)


def test_a_reason_never_given_is_not_said_to_exist() -> None:
    """The marker stands for words that are there, and only then: an alert with no reason is shown none (rule 3: not a count, a fact)."""
    from services.api.alert_queue import alert_without_graph

    bare = _one("bare", disposition_reason=None, suppress_reason=None)
    assert (alert_without_graph(bare).disposition_reason, alert_without_graph(bare).suppress_reason) == (None, None)


def test_the_custom_reader_holds_the_queue_s_rights_and_not_investigate() -> None:
    assert WITHOUT["custom"] == custom_reader({"read_alert_queue", "triage_alerts"})


@pytest.mark.parametrize("where", ["explain", "address"])
@pytest.mark.parametrize("reader", sorted(WITHOUT))
def test_the_explanation_says_a_reason_exists_and_never_its_words(monkeypatch: pytest.MonkeyPatch, reader: str, where: str) -> None:
    """R183 item 6 on the explanation and the alert's own address: red with F2/C4's shaping, which kept the reasons' words."""
    url = {"explain": f"/v1/investigations/{CASE}/alert-queue/tr-approve", "address": "/v1/alerts/tr-approve"}[where]
    with triage_routes(monkeypatch) as (client, who):
        who["as"] = WITHOUT[reader]
        response = client.get(url)
    body = response.json()
    alert = body["explanation"]["alert"] if where == "address" else body["alert"]
    assert response.status_code == 200 and reason_words_in(body) == [], (where, reason_words_in(body))
    assert (alert["disposition_reason"], alert["suppress_reason"]) == (app_module.alert_queue.REASON_WITHHELD,) * 2


@pytest.mark.parametrize("reader", sorted(WITHOUT))
def test_what_raises_alerts_says_a_suppression_s_reason_exists_and_never_its_words(monkeypatch: pytest.MonkeyPatch, reader: str) -> None:
    """The review's M1 (R183 item 6): What raises alerts lists each alert suppressed today beside its rule, with its reason, and gave
    a reader without `investigate` the reason's words. Red before: `SUPPRESS_WHY` in the answer."""
    with triage_routes(monkeypatch) as (client, who):
        status, body = answer(client, who, WITHOUT[reader], "sources")
    assert status == 200, body
    assert reason_words_in(body) == [] and graph_words_in(body) == [], (reason_words_in(body), graph_words_in(body))
    suppressed = [s for source in body["sources"] for s in source.get("suppressed", [])]
    assert [(s["alert_id"], s["reason"]) for s in suppressed] == [("tr-quiet", app_module.alert_queue.REASON_WITHHELD)]


def test_a_holder_of_investigate_reads_the_suppression_s_reason() -> None:
    with pytest.MonkeyPatch.context() as mp, triage_routes(mp) as (client, who):
        status, body = answer(client, who, ANALYST, "sources")
    assert status == 200
    assert [s["reason"] for source in body["sources"] for s in source.get("suppressed", [])] == [SUPPRESS_WHY]


def test_a_custom_role_holding_investigate_reads_the_graph_and_the_reasons_at_all_three_sites() -> None:
    """The review of landing R (S2, rule 4): a custom role that grants `investigate` must be read as holding it wherever these routes
    decide by it: the queue (`read_alert_queue`), the explanation (`explain_alert`) and What raises alerts (`read_alert_sources`).
    The reader is resolved as the Conduit resolves one (`custom_roles.expand`, which `with_custom_roles` applies in `get_principal`),
    so its rights are single grants on the principal that `rights_for(principal.roles)` reads, as `require_right` does."""
    from schemas.rights import Right, rights_for
    from services.api.custom_roles import expand

    from tests.services.api.test_alert_read_without_investigate import _person

    holder = expand(_person("custom-1", ["role:investigators"]),
                    {"investigators": [Right.READ_ALERT_QUEUE, Right.TRIAGE_ALERTS, Right.INVESTIGATE]})  # fmt: skip
    assert Right.INVESTIGATE in rights_for(holder.roles) and "role:investigators" in holder.roles
    with pytest.MonkeyPatch.context() as mp, triage_routes(mp) as (client, who):
        status, queue = answer(client, who, holder, "queue")
        explained = client.get(f"/v1/investigations/{CASE}/alert-queue/tr-approve")
        sources_status, sources = answer(client, who, holder, "sources")
    assert status == 200 and all(row["alert"]["referent_node_ids"] == ["n-a", "n-b"] for row in queue), queue
    assert explained.status_code == 200 and explained.json()["alert"]["disposition_reason"] == CLOSE_WHY, explained.text
    assert sources_status == 200
    assert [s["reason"] for source in sources["sources"] for s in source.get("suppressed", [])] == [SUPPRESS_WHY]


def test_a_custom_role_holding_investigate_is_read_through_the_real_get_principal() -> None:
    """The review of e56816ed7 (S3, rule 15): the case above builds its reader with `expand` and replaces `get_principal`, so it could
    not see `with_custom_roles` dropped from `get_principal`. Here the reader goes through the real `get_principal`: the token resolves
    to the person with their token's role alone (`role:investigators`), and the custom-role store expands it as `CustomRoleStore.expand`
    does (the real `custom_roles.expand` over the role's current rights). They read the suppression's reason at What raises alerts.
    Red with `with_custom_roles` dropped from `get_principal`."""
    from schemas.rights import Right
    from services.api.custom_roles import custom_role_ids, expand

    from tests.services.api.test_alert_read_without_investigate import _person

    token_person = _person("custom-1", ["role:investigators"])
    current = {"investigators": [Right.READ_ALERT_QUEUE, Right.TRIAGE_ALERTS, Right.INVESTIGATE]}

    class _Resolver:
        async def resolve_principal(self, token: str) -> Principal:
            assert token == "custom-token"
            return token_person

    class _CustomRoles:
        async def expand(self, principal: Principal) -> Principal:
            return expand(principal, {i: current[i] for i in custom_role_ids(principal.roles) if i in current})

    with pytest.MonkeyPatch.context() as mp, triage_routes(mp) as (client, _):
        app_module.app.dependency_overrides.pop(app_module.get_principal)
        mp.setattr(app_module.app.state, "principal_resolver", _Resolver(), raising=False)
        mp.setattr(app_module.app.state, "custom_roles", _CustomRoles(), raising=False)
        response = client.get(f"/v1/investigations/{CASE}" + NO_CONTENT_ROUTES["sources"][1],
                              headers={"Authorization": "Bearer custom-token"})  # fmt: skip
    assert response.status_code == 200, response.text
    assert [s["reason"] for source in response.json()["sources"] for s in source.get("suppressed", [])] == [SUPPRESS_WHY]
