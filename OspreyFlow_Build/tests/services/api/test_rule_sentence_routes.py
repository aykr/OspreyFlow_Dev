"""The sentence builder's routes (`spec/06_DECISIONS.md` ADR-133 decisions 1 and 3, stage (b)):
compile a sentence to its drawn pattern, read a drawn pattern back as a sentence, preview a rule, and
deploy one — each with the case level and the right it needs (rule 4), the scope's own rule (just
me: Editor; this case: Author; the whole deployment: Author and the administrator's right), and a
preview that reveals nothing filtered (rules 3 and 7), refuses past the limit (rule 2) and writes no
alert.

The graph is `test_rule_sentences._Graph` (the adapters' access predicate on every read, every
write refused); the analytics store is the real DuckDB adapter.

What a mistake would do, and the case that catches it:
- a route reachable without the case or the right — `test_each_sentence_route_needs_the_case_and_its_right`;
- the sentence refused to a reader of the draft, or said to one the draft refuses —
  `test_the_compile_read_takes_the_drafts_own_right`;
- a compile that reads or writes a store — `test_the_compile_read_touches_no_store`;
- a rule deployed at a scope its author may not deploy at — `test_the_scope_decides_the_level_and_right_needed`;
- an undeclared name deployed — `test_a_sentence_naming_an_undeclared_property_is_refused_and_nothing_is_saved`;
- a sentence deployed around its checks through the typology route — `test_the_typology_route_refuses_a_sentence`;
- a preview naming or counting a filtered node — `test_a_preview_run_by_an_analyst_reveals_no_filtered_node`;
- a preview counted in part — `test_a_preview_over_the_limit_is_refused_with_limit_exceeded`;
- a preview that writes — `test_a_preview_writes_no_alert_rule_or_pattern`;
- a total too large to count answered as a bare 500, or with the total in it —
  `test_a_preview_whose_total_is_too_large_to_count_is_refused_in_words`.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import duckdb
import pytest
from fastapi.testclient import TestClient
from services.api import rule_sentences
from services.api.app import (
    app,
    get_alerts_store,
    get_analytics,
    get_audit,
    get_graph,
    get_handling_scheme,
    get_hotlists_store,
    get_investigations,
    get_ontology,
    get_patterns_store,
    get_principal,
    get_screening_lists,
    get_typology_rules,
)
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
)

from adapters.analytics_duckdb.adapter import AnalyticsDuckDBAdapter
from adapters.analytics_duckdb.schema import create_events_table, create_geometries_table
from schemas.domain import (
    PatternQuery,
    Principal,
    SavedPattern,
    TypologyRule,
    TypologyRuleInput,
)
from ports.analytics import AMOUNT_TOTAL_RULE
from tests.services.api.test_rule_sentences import ONTOLOGY, SCHEME, _event, _Graph, _node

CASE = Investigation(id="case-s", name="C", created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="a",
                     owning_unit="unit-1")  # fmt: skip
AUTHOR = Principal(id="au", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
ADMIN_AUTHOR = Principal(id="ad", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst", "osprey-admin"])
EDITOR = Principal(id="ed", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
VIEWER = Principal(id="vw", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
NO_LEVEL = Principal(id="none", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
READER = Principal(id="rv", clearance="OFFICIAL", org_unit="unit-1", roles=["reports_viewer"])

LISTED = {"subject": "Person", "conditions": [{"op": "equals", "property": "family_name", "value": "Okafor"}]}
BASE = f"/v1/investigations/{CASE.id}/rules"


class _Cases:
    levels = {"au": AccessLevel.AUTHOR, "ad": AccessLevel.AUTHOR, "ed": AccessLevel.EDITOR,
              "vw": AccessLevel.VIEWER, "rv": AccessLevel.VIEWER}  # fmt: skip

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: AccessLevel) -> Investigation:
        level = self.levels.get(principal.id)
        if investigation_id != CASE.id or level is None:
            raise InvestigationNotFoundError(investigation_id)
        if level.rank < need.rank:
            raise InsufficientAccessError("too low")
        return CASE


class _Refuses:
    """A store a route must not touch: any call is a failure."""

    def __init__(self, name: str) -> None:
        self.name = name

    def __getattr__(self, attr: str) -> Any:
        raise AssertionError(f"the {self.name} was asked to {attr}")


class _Patterns:
    def __init__(self) -> None:
        self.saved: list[tuple[str, str, PatternQuery]] = []

    async def save(self, principal: Principal, *, pattern_id: str | None, name: str, definition: PatternQuery) -> SavedPattern:
        self.saved.append((principal.id, name, definition))
        return SavedPattern(id="sp", pattern_id="pat-new", version=1, name=name, owner_id=principal.id,
                            created_at=datetime(2026, 11, 1, tzinfo=UTC), definition=definition)  # fmt: skip


class _Rules:
    def __init__(self) -> None:
        self.created: list[TypologyRuleInput] = []

    async def create(self, principal: Principal, investigation_id: str, spec: TypologyRuleInput) -> TypologyRule:
        self.created.append(spec)
        return TypologyRule(**spec.model_dump(), id="rule-new", investigation_id=investigation_id,
                            owner_id=principal.id, created_at=datetime(2026, 11, 1, tzinfo=UTC))  # fmt: skip


class _Audit:
    def __init__(self) -> None:
        self.actions: list[str] = []

    async def record(self, **entry: Any) -> None:
        self.actions.append(entry["action"])


class _Hotlists:
    async def list_authorized(self, principal: Principal) -> list[Any]:
        return []


@pytest.fixture
def world() -> Iterator[dict[str, Any]]:
    con = duckdb.connect(":memory:")
    create_events_table(con)
    create_geometries_table(con)
    graph = _Graph([_node("v1", "Person", family_name="Okafor"),
                    _node("h1", "Person", "SECRET", family_name="Okafor", given_names="Hidden")])  # fmt: skip
    things: dict[str, Any] = {"con": con, "graph": graph, "patterns": _Patterns(), "rules": _Rules(), "audit": _Audit()}
    app.dependency_overrides.update({
        get_investigations: _Cases, get_ontology: lambda: ONTOLOGY, get_graph: lambda: graph,
        get_analytics: lambda: AnalyticsDuckDBAdapter(con, SCHEME), get_hotlists_store: _Hotlists,
        get_screening_lists: lambda: _Refuses("screening store"), get_audit: lambda: things["audit"],
        get_patterns_store: lambda: things["patterns"], get_typology_rules: lambda: things["rules"],
        get_alerts_store: lambda: _Refuses("alert store"), get_handling_scheme: lambda: SCHEME,
    })  # fmt: skip
    yield things
    app.dependency_overrides.clear()
    con.close()


def _as(who: Principal) -> TestClient:
    app.dependency_overrides[get_principal] = lambda: who
    return TestClient(app)


def _deploy(who: Principal, **sentence: Any) -> Any:
    return _as(who).post(f"{BASE}/sentence", json={"name": "Okafor", "sentence": {**LISTED, **sentence}})


def test_each_sentence_route_needs_the_case_and_its_right(world: dict[str, Any]) -> None:
    compiled = _as(VIEWER).post(f"{BASE}/sentence/compile", json=LISTED).json()
    calls = [
        ("sentence/read", {"pattern": compiled["pattern"], "sentence": LISTED}),
        ("preview", {"sentence": LISTED}),
        ("sentence", {"name": "Okafor", "sentence": {**LISTED, "scope": "just_me"}}),
    ]
    for path, body in calls:
        assert _as(NO_LEVEL).post(f"{BASE}/{path}", json=body).status_code == 404, path
        refused = _as(READER).post(f"{BASE}/{path}", json=body)
        assert refused.status_code == 403 and refused.json()["detail"]["error"] == "right_required", path
    for path, body in calls[:2]:
        assert _as(VIEWER).post(f"{BASE}/{path}", json=body).status_code == 200, path
    assert _as(VIEWER).post(f"{BASE}/sentence", json=calls[2][1]).status_code == 403  # Editor, at least


RULE_AUTHOR = Principal(id="ra", clearance="OFFICIAL", org_unit="unit-1", roles=["rule_author"])
#: A reader of the case at Viewer with `investigate` and the place's gate passed by none: no
#: `read_alert_queue`, so the draft itself is refused them.
NO_QUEUE = Principal(id="nq", clearance="OFFICIAL", org_unit="unit-1", roles=["right:investigate", "right:author_rules"])


def test_the_compile_read_takes_the_drafts_own_right(world: dict[str, Any]) -> None:
    """ADR-146 Amendment 9 (the S4 review's M2, the conductor's Option 1): the sentence is the
    draft's own parts said in words, so whoever may read the draft may read it: `read_alert_queue`
    and the place, at Viewer. A Rule author, who holds no `investigate`, gets the words; a reader
    the draft refuses gets the draft's own refusal, never the words."""
    _Cases.levels.update({"ra": AccessLevel.VIEWER, "nq": AccessLevel.VIEWER})
    try:
        said = _as(RULE_AUTHOR).post(f"{BASE}/sentence/compile", json=LISTED)
        assert said.status_code == 200, said.text
        assert "Okafor" in said.json()["words"]
        refused = _as(NO_QUEUE).post(f"{BASE}/sentence/compile", json=LISTED)
        draft = _as(NO_QUEUE).get(f"{BASE}/rule-x/draft")
        assert refused.status_code == draft.status_code == 403
        assert refused.json() == draft.json()
        assert "Okafor" not in refused.text
        assert _as(NO_LEVEL).post(f"{BASE}/sentence/compile", json=LISTED).status_code == 404
    finally:
        for who in ("ra", "nq"):
            _Cases.levels.pop(who)


def test_the_compile_read_touches_no_store(world: dict[str, Any]) -> None:
    """The S4 review's S5 (rule 12): "reads no store" is the route's claim, and the pages' golden
    fake treats it as a read on that claim (`goldenConduit.ts`'s `PURE_POSTS`). Every store the app
    holds refuses here, so a compile that read or wrote any of them fails, and it records nothing."""
    for name in ("graph", "patterns", "rules"):
        world[name] = _Refuses(f"{name} store")
    app.dependency_overrides.update({
        get_graph: lambda: _Refuses("graph"), get_analytics: lambda: _Refuses("analytics store"),
        get_hotlists_store: lambda: _Refuses("hotlists store"),
    })  # fmt: skip
    response = _as(VIEWER).post(f"{BASE}/sentence/compile", json={**LISTED, "severity": "high"})
    assert response.status_code == 200, response.text
    assert response.json()["pattern"]["nodes"][0]["where"] == {"family_name": "Okafor"}
    assert world["audit"].actions == []


def test_the_scope_decides_the_level_and_right_needed(world: dict[str, Any]) -> None:
    """ADR-146 Amendment 6 (L2.11): this older form keeps rules just for their author; a rule for
    the case, or the whole deployment, is written in the rule editor, through draft, Test and Make
    live, and refused here in words whoever asks (the lane-reviewer's item 2)."""
    assert _deploy(EDITOR, scope="just_me").status_code == 201
    for who, scope in ((AUTHOR, "this_case"), (ADMIN_AUTHOR, "this_case"), (ADMIN_AUTHOR, "deployment")):
        refused = _deploy(who, scope=scope)
        assert (refused.status_code, refused.json()["error"]) == (409, "use_the_rule_editor"), (who.id, scope)
    scopes = [r.params.sentence.scope for r in world["rules"].created]  # type: ignore[union-attr]
    assert scopes == ["just_me"]


def test_a_deployed_sentence_saves_its_drawn_pattern_as_the_authors_and_points_at_it(world: dict[str, Any]) -> None:
    response = _deploy(AUTHOR, severity="high", scope="just_me")
    assert response.status_code == 201, response.text
    (owner, name, pattern), = world["patterns"].saved
    assert (owner, name) == ("au", "Rule: Okafor")
    assert pattern.nodes[0].where == {"family_name": "Okafor"}
    (rule,) = world["rules"].created
    assert (rule.params.typology, rule.params.pattern_id, rule.params.sentence.severity) == ("sentence", "pat-new", "high")  # type: ignore[union-attr]
    assert world["audit"].actions[-1] == "rule_deployed"


def test_a_sentence_naming_an_undeclared_property_is_refused_and_nothing_is_saved(world: dict[str, Any]) -> None:
    bad = {"subject": "Person", "conditions": [{"op": "equals", "property": "shoe_size", "value": "9"}]}
    for path, body in (("sentence/compile", bad), ("preview", {"sentence": bad}),
                       ("sentence", {"name": "n", "sentence": {**bad, "scope": "just_me"}})):  # fmt: skip
        response = _as(AUTHOR).post(f"{BASE}/{path}", json=body)
        assert response.status_code == 422, path
        assert response.json() == {"error": "sentence_refused", "blank": "conditions[0]", "reason": "unknown_property",
                                   "detail": "'Person' declares no property 'shoe_size'"}  # fmt: skip
    assert world["patterns"].saved == [] and world["rules"].created == []


def test_the_typology_route_refuses_a_sentence(world: dict[str, Any]) -> None:
    body = {"name": "n", "trigger": "post_commit",
            "params": {"typology": "sentence", "pattern_id": "anything", "sentence": LISTED}}  # fmt: skip
    response = _as(AUTHOR).post(BASE, json=body)
    assert response.status_code == 422
    assert "sentence builder" in response.json()["detail"]
    assert world["rules"].created == []


def test_a_drawn_pattern_reads_back_as_the_sentence(world: dict[str, Any]) -> None:
    compiled = _as(VIEWER).post(f"{BASE}/sentence/compile", json=LISTED).json()
    assert compiled["words"].startswith("When a Person whose family name is Okafor")
    compiled["pattern"]["nodes"][0]["where"] = {"family_name": "Adeyemi"}
    read = _as(VIEWER).post(f"{BASE}/sentence/read", json={"pattern": compiled["pattern"], "sentence": LISTED}).json()
    assert read["conditions"] == [{"op": "equals", "property": "family_name", "value": "Adeyemi"}]


def test_a_preview_run_by_an_analyst_reveals_no_filtered_node(world: dict[str, Any]) -> None:
    response = _as(VIEWER).post(f"{BASE}/preview", json={"sentence": LISTED})
    assert response.status_code == 200
    body = response.json()
    assert (body["would_raise"], [e["node_id"] for e in body["examples"]]) == (1, ["v1"])
    assert "h1" not in response.text and "Hidden" not in response.text


def test_a_preview_over_the_limit_is_refused_with_limit_exceeded(world: dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    world["graph"].nodes.update({f"v{i}": _node(f"v{i}", "Person", family_name="Okafor") for i in range(2, 5)})
    defaults = dict(rule_sentences.preview_sentence.__kwdefaults__ or {})
    monkeypatch.setattr(rule_sentences.preview_sentence, "__kwdefaults__", {**defaults, "cap": 3})
    response = _as(VIEWER).post(f"{BASE}/preview", json={"sentence": LISTED})
    assert response.status_code == 409
    assert {k: response.json()[k] for k in ("error", "cap", "would_be")} == {"error": "limit_exceeded", "cap": 3, "would_be": 4}


def test_a_preview_writes_no_alert_rule_or_pattern(world: dict[str, Any]) -> None:
    world["patterns"] = _Refuses("pattern store")
    world["rules"] = _Refuses("rule store")
    response = _as(AUTHOR).post(f"{BASE}/preview", json={"sentence": {**LISTED, "severity": "high"}})
    assert response.status_code == 200 and response.json()["would_raise"] == 1
    assert world["audit"].actions == ["rule_previewed"]  # the read, recorded; nothing raised


def test_a_preview_whose_total_is_too_large_to_count_is_refused_in_words(world: dict[str, Any]) -> None:
    """ADR-133 Amendment 10 over the wire: two payments of 6 × 10^27 make a total the adapter
    refuses (`AmountTotalOutOfRange`). The preview answers 422 in the port's words, never a bare
    500 and never the total or an amount."""
    world["graph"].nodes.update({"a1": _node("a1", "Endpoint", value_normalised="acct-1"),
                                 "a2": _node("a2", "Endpoint", value_normalised="acct-2")})  # fmt: skip
    recent = datetime.now(UTC) - timedelta(days=3)
    paid = [_event("a1", "a2", recent - timedelta(hours=h), edge_type="TRANSACTED", amount=6e27).model_copy(
        update={"investigation_scope": CASE.id}) for h in (1, 2)]  # fmt: skip
    asyncio.run(AnalyticsDuckDBAdapter(world["con"], SCHEME).load_events(paid))
    amount = {"kind": "amount", "link_type": "TRANSACTED", "amount_property": "amount", "over": 10000,
              "within_days": 7}  # fmt: skip
    response = _as(VIEWER).post(f"{BASE}/preview", json={"sentence": {"subject": "Endpoint", "frequency": amount}})
    assert response.status_code == 422, (response.status_code, response.text[:200])
    assert response.json() == {"error": "amount_total_out_of_range", "detail": AMOUNT_TOTAL_RULE}
    assert "6000000" not in response.text and "e+27" not in response.text and "e27" not in response.text


# --- a preview is bounded in time and stopped when its client leaves (R254) ----------------------


class _Slow(_Graph):
    """`_Graph` whose every walk (`expand`, `reaching`) takes `pause` seconds, keeping how many began,
    ended and were cancelled: the stand-in for a store kept busy by a large preview."""

    def __init__(self, source: _Graph, pause: float) -> None:
        super().__init__(list(source.nodes.values()), source.edges)
        self.pause = pause
        self.began = self.ended = self.cancelled = 0

    async def _slowly(self) -> None:
        self.began += 1
        try:
            await asyncio.sleep(self.pause)
        except asyncio.CancelledError:
            self.cancelled += 1
            raise
        self.ended += 1

    async def expand(self, req: Any, principal: Principal) -> Any:
        await self._slowly()
        return await super().expand(req, principal)

    async def reaching(self, *args: Any) -> Any:
        await self._slowly()
        return await super().reaching(*args)  # type: ignore[misc]


def _slow_p1(world: dict[str, Any], monkeypatch: pytest.MonkeyPatch, pause: float) -> _Slow:
    """Eight numbers, read two at a time, each read `pause` seconds: the whole preview takes four
    reads (eight `expand`s, one per number, on the loop R254 replaced)."""
    from tests.services.api.test_rule_sentences import _numbers_and_handsets

    slow = _Slow(_numbers_and_handsets(8), pause)
    app.dependency_overrides[get_graph] = lambda: slow
    monkeypatch.setattr(rule_sentences, "REACH_CHUNK", 2)
    return slow


_P1_BODY = {"sentence": {"subject": "Endpoint", "relationship": {"kind": "within_steps", "steps": 2, "other_type": "Device"},
                         "conditions": [{"op": "equals", "property": "endpoint_kind", "value": "msisdn"}]}}  # fmt: skip


def test_a_preview_past_its_time_limit_is_refused_in_words_and_its_reads_stop(
    world: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """R254: past the limit the preview is refused, typed and in words, never counted in part, and
    its reads are cancelled, not left running. Red before R254: no limit, so 200 after every read."""
    import time

    from services.api import rule_run_limits

    slow = _slow_p1(world, monkeypatch, pause=0.3)
    monkeypatch.setattr(rule_run_limits, "TIME_LIMIT_SECONDS", 0.45)
    started = time.monotonic()
    response = _as(VIEWER).post(f"{BASE}/preview", json=_P1_BODY)
    took = time.monotonic() - started
    assert response.status_code == 409, (response.status_code, response.text[:200])
    assert response.json()["error"] == "could_not_preview"
    assert response.json()["message"].startswith("Could not preview")
    assert took < 1.2, took
    began = slow.began
    time.sleep(0.8)
    assert (slow.began, slow.cancelled) == (began, 1), "a read went on after the refusal"
    assert "rule_previewed" not in world["audit"].actions


class _StoreTimesOut(_Graph):
    """`_Graph` whose `reaching` fails as the ArcadeDB client does when one chunk outruns its read
    timeout (30 s; measured live, R254: a 500-number chunk beside three hubs)."""

    async def reaching(self, *args: Any) -> Any:
        import httpx

        raise httpx.ReadTimeout("timed out")


def test_a_store_that_times_out_is_refused_could_not_preview_not_a_server_error(
    world: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """R254: a chunk the store does not answer within its client's timeout is the same "could not
    preview in the time allowed" as the overall limit, typed and in words. Red before: a 500."""
    from tests.services.api.test_rule_sentences import _numbers_and_handsets

    source = _numbers_and_handsets(8)
    app.dependency_overrides[get_graph] = lambda: _StoreTimesOut(list(source.nodes.values()), source.edges)
    response = _as(VIEWER).post(f"{BASE}/preview", json=_P1_BODY)
    assert response.status_code == 409, (response.status_code, response.text[:200])
    assert response.json()["error"] == "could_not_preview"
    assert response.json()["message"].startswith("Could not preview")
    assert "rule_previewed" not in world["audit"].actions


async def _post_and_leave(path: str, body: dict[str, Any], *, leave_after: float) -> list[dict[str, Any]]:
    """The route called as uvicorn calls it, by a client that goes away after `leave_after`
    seconds: its body, then `http.disconnect`. What the route sent is returned."""
    import json

    raw = json.dumps(body).encode()
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST",
             "scheme": "http", "path": path, "raw_path": path.encode(), "root_path": "", "query_string": b"",
             "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(raw)).encode())],
             "client": ("127.0.0.1", 5000), "server": ("testserver", 80)}  # fmt: skip
    told = False

    async def receive() -> dict[str, Any]:
        nonlocal told
        if not told:
            told = True
            return {"type": "http.request", "body": raw, "more_body": False}
        await asyncio.sleep(leave_after)
        return {"type": "http.disconnect"}

    sent: list[dict[str, Any]] = []

    async def send(message: dict[str, Any]) -> None:
        sent.append(message)

    await app(scope, receive, send)
    return sent


def test_a_preview_whose_client_leaves_stops_its_reads(
    world: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """R254: the person leaves (the pages service gives up, the browser closes): the preview's reads
    stop within the one in flight, and it answers nobody 200. Red before R254: every read ran to the
    end, 2.4 s, and the count went to a closed socket."""
    import time

    slow = _slow_p1(world, monkeypatch, pause=0.3)
    app.dependency_overrides[get_principal] = lambda: VIEWER
    started = time.monotonic()
    sent = asyncio.run(_post_and_leave(f"{BASE}/preview", _P1_BODY, leave_after=0.4))
    took = time.monotonic() - started
    assert took < 1.0, took
    assert slow.began <= 2 and slow.cancelled == 1, (slow.began, slow.ended, slow.cancelled)
    assert [m.get("status") for m in sent if m["type"] == "http.response.start"] != [200]
    assert "rule_previewed" not in world["audit"].actions
