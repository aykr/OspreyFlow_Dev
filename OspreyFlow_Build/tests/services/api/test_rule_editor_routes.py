"""The rule editor's routes (`spec/06_DECISIONS.md` ADR-146 decision 3 and Amendment 6, L2.11), with
the real rule store on Postgres, connected inside the app's own event loop: a rule is saved as a
draft on one of the case's own datasets, never moved; it is tested over its dataset's last 30 days as
the person testing; it goes live only once tested, deployed at once by a holder of Deploy alert rules
at Editor who did not write it (ADR-146 Amendment 9: R113 and R90). Rule 4: every new route is refused without its right, outside the case and below
its level. The codec is a stand-in on `app.state.rule_files` (rules-b's own is ADR-146 Amendment 5).

What a mistake would do, and the case that catches it:
- an editor route open without its right, its place, its case or its level:
  `test_each_editor_route_needs_its_right_the_case_and_its_level`;
- a rule saved on a drawn dataset or another case's, moved after saving, or saved for the whole
  deployment: `test_a_rule_is_saved_only_on_the_cases_own_dataset_and_never_moved`;
- a draft saved without its files, or running: `test_a_saved_draft_keeps_its_rule_files_and_never_runs`;
- a rule live untested, a test counting what the tester may not see, or its count told to anyone
  else (rule 7): `test_a_rule_goes_live_only_once_tested_and_its_count_is_the_testers_alone`;
- the writer deploying their own rule, even holding `deploy_rules`, under either policy (R113, ADR-146
  Amendment 9): `test_the_writer_never_deploys_their_own_rule`;
- another holder's Deploy waiting for a third person under a second-person policy (the deployer is the
  second person): `test_another_holders_deploy_goes_live_at_once_under_either_policy`;
- a preview counting a match in a dataset of the case the rule will not watch, or previewing on a
  dataset not the case's own (Amendment 9): `test_a_preview_counts_only_the_rules_one_dataset`.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any

import duckdb
import pytest
from adapters.analytics_duckdb.adapter import AnalyticsDuckDBAdapter
from adapters.analytics_duckdb.schema import create_events_table, create_geometries_table
from conduit_common.identity import new_id
from fastapi import FastAPI
from fastapi.testclient import TestClient
from schemas.domain import Principal
from schemas.sentences import SentenceRuleInput
from services.api.app import (
    app,
    get_analytics,
    get_audit,
    get_datasets,
    get_graph,
    get_handling_scheme,
    get_hotlists_store,
    get_investigations,
    get_ontology,
    get_patterns_store,
    get_principal,
    get_principal_names,
    get_screening_lists,
    get_typology_rules,
)
from services.api.config import PostgresConfig
from services.api.datasets import DRAWN, Dataset, InMemoryDatasetStore
from services.api.investigations import AccessLevel
from services.api.typology_rules import RuleFiles, TypologyRuleStore

from tests.services.api.test_monitoring_routes import _Case
from tests.services.api.test_rule_sentence_routes import _Hotlists, _Patterns
from tests.services.api.test_rule_sentences import ONTOLOGY, SCHEME, _Graph, _node

T0 = datetime(2026, 11, 10, tzinfo=UTC)
LISTED = {"subject": "Person", "conditions": [{"op": "equals", "property": "family_name", "value": "Okafor"}]}


def _files(body: SentenceRuleInput) -> RuleFiles:
    return RuleFiles(bpmn=f"<bpmn>{body.name}</bpmn>".encode(), dmn=f"<dmn>{body.dataset_id}</dmn>".encode())


@asynccontextmanager
async def _no_lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield


class _NoScreeningLists:
    """The rule tested reads no screening list; the store is still asked for, so it is given."""

    async def entries(self, entity_type: str, *, cleared: Any) -> list[Any]:
        return []


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **entry: Any) -> None:
        self.entries.append(entry)


class _Cases(_Case):
    """Two cases, each with its own levels, applied as the real store applies them: a rule is
    reached only through its own case (rule 4, the lane-reviewer's item 12)."""

    def __init__(self, case_id: str, levels: dict[str, AccessLevel], other: str,
                 other_levels: dict[str, AccessLevel]) -> None:  # fmt: skip
        super().__init__(case_id, levels)
        self.other = _Case(other, other_levels)

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: AccessLevel) -> Any:
        if investigation_id == self.other.case_id:
            return await self.other.get_authorized(investigation_id, principal, need=need)
        return await super().get_authorized(investigation_id, principal, need=need)


class _World:
    def __init__(self, policy: str = "author_promotes") -> None:
        self.case = f"case-{new_id()}"
        self.other_case = f"case-{new_id()}"

        def who(name: str, *roles: str) -> Principal:
            return Principal(id=f"{name}-{new_id()}", clearance="OFFICIAL", org_unit="unit-1",
                             roles=list(roles), datasets=["ds-1"])  # fmt: skip

        self.author = who("author", "analyst", "rule_author")
        # R90 (ADR-052 Amendment 13): one Author; every other analyst of the unit holds the case at Editor.
        self.checker = who("checker", "analyst", "rule_author")
        self.no_deploy = who("no-deploy", "rule_author")  # an Editor without Deploy alert rules
        self.viewer = who("viewer", "analyst", "rule_author")
        self.no_right = who("no-right", "analyst")
        self.outsider = who("outsider", "analyst", "rule_author")
        self.as_ = self.author
        # An Author of another case reading the same dataset: never this case's rules.
        self.elsewhere = who("elsewhere", "analyst", "rule_author")
        self.investigations = _Cases(self.case, {
            self.author.id: AccessLevel.AUTHOR, self.checker.id: AccessLevel.EDITOR,
            self.no_deploy.id: AccessLevel.EDITOR,
            self.viewer.id: AccessLevel.VIEWER, self.no_right.id: AccessLevel.AUTHOR,
        }, self.other_case, {self.elsewhere.id: AccessLevel.AUTHOR})  # fmt: skip
        self.datasets = InMemoryDatasetStore()
        for dataset in (
            Dataset(id="ds-1", name="Prison records", owning_unit="unit-1", created_at=T0,
                    created_by="eng", promotion_policy=policy),
            Dataset(id="ds-drawn", name="Drawn", owning_unit="unit-1", created_at=T0,
                    created_by="eng", kind=DRAWN),
            Dataset(id="ds-other", name="Elsewhere", owning_unit="unit-1", created_at=T0,
                    created_by="eng"),
        ):  # fmt: skip
            self.datasets.add(dataset)
        self.datasets.cases[self.case] = ["ds-1", "ds-drawn"]
        self.datasets.cases[self.other_case] = ["ds-1"]
        self.audit = _Audit()
        self.patterns = _Patterns()
        self.graph = _Graph([_node("v1", "Person", family_name="Okafor"),
                             _node("h1", "Person", "SECRET", family_name="Okafor")])  # fmt: skip
        self.rules: TypologyRuleStore | None = None

    async def rules_store(self) -> TypologyRuleStore:
        if self.rules is None:
            self.rules = await TypologyRuleStore.connect(PostgresConfig.from_env().dsn)
        return self.rules


class _DatasetGraph(_Graph):
    """The graph read through the adapters' dataset predicate as well (ADR-099; `graph_arcadedb`'s access
    filter): a reader with `datasets` set reads only a node of one of them."""

    def _visible(self, principal: Principal) -> dict[str, Any]:
        seen = super()._visible(principal)
        if principal.datasets is None:
            return seen
        return {i: n for i, n in seen.items() if set(n.datasets) & set(principal.datasets)}


class _NoNames:
    """A directory that knows no one's name, so a version is shown by id alone; the route's own
    reading, not another file's directory left on `app.state`."""

    async def display_names(self, ids: list[str]) -> dict[str, str]:
        return {}


def _world(policy: str) -> Iterator[tuple[_World, TestClient]]:
    w = _World(policy)
    con = duckdb.connect(":memory:")
    create_events_table(con)
    create_geometries_table(con)
    previous = app.router.lifespan_context
    app.router.lifespan_context = _no_lifespan
    app.state.rule_files = _files
    app.dependency_overrides.update({
        get_principal: lambda: w.as_, get_investigations: lambda: w.investigations,
        get_ontology: lambda: ONTOLOGY, get_patterns_store: lambda: w.patterns,
        get_typology_rules: w.rules_store, get_audit: lambda: w.audit,
        get_datasets: lambda: w.datasets, get_graph: lambda: w.graph,
        get_analytics: lambda: AnalyticsDuckDBAdapter(con, SCHEME), get_hotlists_store: _Hotlists,
        get_screening_lists: _NoScreeningLists, get_principal_names: _NoNames,
        get_handling_scheme: lambda: SCHEME,
    })  # fmt: skip
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            yield w, client
            if w.rules is not None:
                client.portal.call(w.rules.close)  # type: ignore[union-attr]
    finally:
        app.dependency_overrides.clear()
        app.router.lifespan_context = previous
        app.state.rule_files = None
        con.close()


@pytest.fixture
def world() -> Iterator[tuple[_World, TestClient]]:
    yield from _world("author_promotes")


@pytest.fixture
def strict() -> Iterator[tuple[_World, TestClient]]:
    yield from _world("second_person_reviews")


def _base(w: _World) -> str:
    return f"/v1/investigations/{w.case}/rules"


def _draft(w: _World, client: TestClient, dataset: str = "ds-1", **sentence: Any) -> Any:
    return client.post(f"{_base(w)}/drafts", json={
        "name": "Okafor", "dataset_id": dataset, "sentence": {**LISTED, **sentence}})  # fmt: skip


def _made(w: _World, client: TestClient) -> str:
    made = _draft(w, client)
    assert made.status_code == 201, made.text
    return str(made.json()["id"])


def test_each_editor_route_needs_its_right_the_case_and_its_level(
    world: tuple[_World, TestClient],
) -> None:
    w, client = world
    rule_id = _made(w, client)
    body = {"name": "Okafor", "dataset_id": "ds-1", "sentence": LISTED}
    writes = [
        ("GET", "datasets", None), ("POST", "drafts", body), ("PUT", f"{rule_id}/draft", body),
        ("POST", f"{rule_id}/test", None),
    ]  # fmt: skip
    for method, path, payload in writes:
        url = f"{_base(w)}/{path}"
        w.as_ = w.outsider
        assert client.request(method, url, json=payload).status_code == 404, path
        w.as_ = w.no_right
        refused = client.request(method, url, json=payload)
        assert refused.status_code == 403, path
        assert refused.json()["detail"]["right"] == "author_rules", path
        w.as_ = w.viewer
        assert client.request(method, url, json=payload).status_code == 403, path
    w.as_ = w.viewer
    assert client.get(f"{_base(w)}/{rule_id}/draft").status_code == 200
    assert client.post(f"{_base(w)}/{rule_id}/make-live").status_code == 403
    w.as_ = w.outsider
    assert client.get(f"{_base(w)}/{rule_id}/draft").status_code == 404
    assert client.post(f"{_base(w)}/{rule_id}/make-live").status_code == 404
    w.as_ = w.author
    offers = client.get(f"{_base(w)}/datasets")
    assert offers.status_code == 200
    assert [o["id"] for o in offers.json()] == ["ds-1"]


def test_a_rule_is_saved_only_on_the_cases_own_dataset_and_never_moved(
    world: tuple[_World, TestClient],
) -> None:
    w, client = world
    for elsewhere in ("ds-drawn", "ds-other", "ds-missing"):
        refused = _draft(w, client, elsewhere)
        assert (refused.status_code, refused.json()["error"]) == (404, "dataset_not_found"), elsewhere
    nowhere = client.post(f"{_base(w)}/drafts", json={"name": "Okafor", "sentence": LISTED})
    assert (nowhere.status_code, nowhere.json()["detail"]["error"]) == (422, "dataset_required")
    wide = _draft(w, client, scope="deployment")
    assert wide.status_code == 422 and "converted per dataset" in wide.text
    rule_id = _made(w, client)
    moved = client.put(f"{_base(w)}/{rule_id}/draft", json={
        "name": "Okafor", "dataset_id": "ds-other", "sentence": LISTED})  # fmt: skip
    assert moved.status_code == 404  # another case's dataset is no dataset of this case's
    w.datasets.cases[w.case].append("ds-other")
    moved = client.put(f"{_base(w)}/{rule_id}/draft", json={
        "name": "Okafor", "dataset_id": "ds-other", "sentence": LISTED})  # fmt: skip
    assert (moved.status_code, moved.json()["error"]) == (409, "rule_dataset_fixed")


def test_a_saved_draft_keeps_its_rule_files_and_never_runs(world: tuple[_World, TestClient]) -> None:
    w, client = world
    rule_id = _made(w, client)
    draft = client.get(f"{_base(w)}/{rule_id}/draft").json()
    assert draft["status"] == "draft"
    store = client.portal.call(w.rules_store)  # type: ignore[union-attr]
    assert client.portal.call(store.rule_files, rule_id, draft["version"]) == RuleFiles(  # type: ignore[union-attr]
        bpmn=b"<bpmn>Okafor</bpmn>", dmn=b"<dmn>ds-1</dmn>")  # fmt: skip
    active = client.portal.call(store.list_active_for_case, w.case)  # type: ignore[union-attr]
    assert rule_id not in {r.id for r in active}
    assert "rule_draft_saved" in [e["action"] for e in w.audit.entries]


def test_a_rule_goes_live_only_once_tested_and_its_count_is_the_testers_alone(
    world: tuple[_World, TestClient],
) -> None:
    w, client = world
    rule_id = _made(w, client)
    w.as_ = w.checker  # R113: the deployer is never the writer
    untested = client.post(f"{_base(w)}/{rule_id}/make-live")
    assert (untested.status_code, untested.json()["error"]) == (409, "rule_untested")
    w.as_ = w.author
    tested = client.post(f"{_base(w)}/{rule_id}/test")
    assert tested.status_code == 200, tested.text
    assert (tested.json()["would_raise"], tested.json()["days"]) == (1, 30)  # h1 is SECRET
    assert client.get(f"{_base(w)}/{rule_id}/draft").json()["would_raise"] == 1
    w.as_ = w.checker
    assert client.get(f"{_base(w)}/{rule_id}/draft").json()["would_raise"] is None
    # The versions route, too (the lane-reviewer's item 1): no reader but the tester is told.
    assert {v["would_raise"] for v in client.get(f"{_base(w)}/{rule_id}/versions").json()} == {None}
    (entry,) = [e for e in w.audit.entries if e["action"] == "rule_tested"]
    assert entry["result_cardinality"] == 0 and "would_raise" not in str(entry["resolved_query"])
    # R113 (ADR-146 Amendment 9): deployed by another holder of `deploy_rules`, never the writer.
    w.as_ = w.checker
    live = client.post(f"{_base(w)}/{rule_id}/make-live")
    assert (live.status_code, live.json()["status"]) == (200, "active")


@pytest.mark.parametrize("policy", ["author_promotes", "second_person_reviews"])
def test_the_writer_never_deploys_their_own_rule(policy: str) -> None:
    """R113 (ADR-146 Amendment 9): "Deploy by a holder of Deploy alert rules, never the writer". The
    draft's writer is refused in words though they hold `deploy_rules` and the case's Author level,
    under either dataset policy; nothing changes, and no change waits. Red with today's make-live,
    which takes the writer's Deploy (at once, or as a request for a second person)."""
    for w, client in _world(policy):
        rule_id = _made(w, client)
        assert client.post(f"{_base(w)}/{rule_id}/test").status_code == 200
        refused = client.post(f"{_base(w)}/{rule_id}/make-live")
        assert refused.status_code == 409, refused.text
        assert refused.json()["error"] == "rule_writer_cannot_deploy", refused.text
        assert "never" in refused.json()["message"]
        assert client.get(f"{_base(w)}/{rule_id}/draft").json()["status"] == "draft"
        assert "pending" not in {v["status"] for v in client.get(f"{_base(w)}/{rule_id}/versions").json()}
        assert not {"rule_made_live", "rule_make_live_proposed"} & {e["action"] for e in w.audit.entries}


@pytest.mark.parametrize("policy", ["author_promotes", "second_person_reviews"])
def test_another_holders_deploy_goes_live_at_once_under_either_policy(policy: str) -> None:
    """R113 (ADR-146 Amendment 9): another holder of `deploy_rules` (at Editor, R90) deploys,
    and the rule goes live at once: that deployer is the second person, so a dataset's second-person
    policy is met with no third. Red with the policy still sending the deployer's Deploy to wait."""
    for w, client in _world(policy):
        rule_id = _made(w, client)
        assert client.post(f"{_base(w)}/{rule_id}/test").status_code == 200
        w.as_ = w.checker
        live = client.post(f"{_base(w)}/{rule_id}/make-live")
        assert live.status_code == 200, live.text  # the status said first: a refusal shows its own words
        assert (live.json()["status"], live.json()["pending_action"]) == ("active", None), live.text
        (entry,) = [e for e in w.audit.entries if e["action"] == "rule_made_live"]
        assert entry["principal"].id == w.checker.id


@pytest.mark.parametrize("policy", ["author_promotes", "second_person_reviews"])
def test_an_editor_holding_deploy_rules_deploys_the_one_authors_rule(policy: str) -> None:
    """R113 meeting R90 (ADR-146 Amendment 9; the conductor's ruling of 13:24): a case has one Author, who
    writes the rule and never deploys it; any analyst of the case's unit, at Editor, who holds
    `deploy_rules`, deploys it at once; an Editor without the right is refused for it. Red with
    make-live asking the Author's level, when no one but the writer could deploy."""
    for w, client in _world(policy):
        levels = {**w.investigations.levels}
        # One Author who may write rules (the world's `no_right` is an Author holding no rule right at all, for rule 4's test).
        authors = [who for who, level in levels.items() if level == AccessLevel.AUTHOR and who != w.no_right.id]
        assert authors == [w.author.id]
        rule_id = _made(w, client)
        assert client.post(f"{_base(w)}/{rule_id}/test").status_code == 200
        w.as_ = w.no_deploy
        refused = client.post(f"{_base(w)}/{rule_id}/make-live")
        assert refused.status_code == 403, refused.text
        assert refused.json()["detail"]["right"] == "deploy_rules"
        w.as_ = w.author
        assert client.post(f"{_base(w)}/{rule_id}/make-live").json()["error"] == "rule_writer_cannot_deploy"
        w.as_ = w.checker
        live = client.post(f"{_base(w)}/{rule_id}/make-live")
        assert live.status_code == 200, live.text  # the status said first: a refusal shows its own words
        assert live.json()["status"] == "active", live.text


def test_a_preview_counts_only_the_rules_one_dataset(world: tuple[_World, TestClient]) -> None:
    """ADR-146 Amendment 9 (the conductor's ruling of 12:57): *Preview on the last 90 days* runs within the
    rule's one dataset, as *Test* does, so a match in another dataset of the same case is not counted;
    a dataset that is not the case's own is refused as one that does not exist (rule 3). The graph
    reads through the adapters' dataset predicate (a node outside the reader's datasets is not read),
    so the fake refuses what the store refuses (rule 15). Red with the preview over the case's data."""
    w, client = world
    w.datasets.add(Dataset(id="ds-2", name="Visits", owning_unit="unit-1", created_at=T0, created_by="eng"))
    w.datasets.cases[w.case] = ["ds-1", "ds-2", "ds-drawn"]
    w.author = w.as_ = w.author.model_copy(update={"datasets": ["ds-1", "ds-2"]})
    w.graph = _DatasetGraph([_node("v1", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-1"]}),
                             _node("v2", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-2"]})])  # fmt: skip
    url = f"/v1/investigations/{w.case}/rules/preview"
    both = client.post(url, json={"sentence": LISTED})
    assert both.status_code == 200, both.text
    assert both.json()["would_raise"] == 2  # the reader's own reach, unnarrowed: both datasets
    for dataset in ("ds-1", "ds-2"):
        one = client.post(url, json={"sentence": LISTED, "dataset_id": dataset})
        assert one.status_code == 200, one.text
        assert one.json()["would_raise"] == 1, dataset
    for elsewhere in ("ds-other", "ds-drawn", "ds-missing"):
        refused = client.post(url, json={"sentence": LISTED, "dataset_id": elsewhere})
        assert refused.status_code == 404, (elsewhere, refused.text)
        assert refused.json()["error"] == "dataset_not_found", elsewhere
    w.as_ = w.outsider  # rule 4: no case of theirs, no preview on its dataset
    assert client.post(url, json={"sentence": LISTED, "dataset_id": "ds-1"}).status_code == 404


def test_the_stored_files_are_the_codecs_at_every_saved_version(world: tuple[_World, TestClient]) -> None:
    """ADR-146 Amendment 5, rules' half: every save writes beside its version exactly what rules-b's
    codec writes for the rule as saved (`rule_standards.rule_files`), the real codec, not a stand-in;
    saving again rewrites them. Red with the save storing files from the sentence before it was
    normalised, or not rewriting them on a second save."""
    from rule_standards import rule_files

    w, client = world
    app.state.rule_files = None  # the real codec
    store = client.portal.call(w.rules_store)  # type: ignore[union-attr]
    first = {"name": "Okafor", "dataset_id": "ds-1", "sentence": LISTED}
    made = client.post(f"{_base(w)}/drafts", json=first)
    assert made.status_code == 201, made.text
    rule_id = made.json()["id"]
    again = {**first, "sentence": {**LISTED, "severity": "low"}}
    for body in (first, again):
        if body is again:
            assert client.put(f"{_base(w)}/{rule_id}/draft", json=body).status_code == 200
        draft = client.get(f"{_base(w)}/{rule_id}/draft").json()
        kept = client.portal.call(store.rule_files, rule_id, draft["version"])  # type: ignore[union-attr]
        expected = rule_files(SentenceRuleInput.model_validate(
            {**body, "sentence": draft["params"]["sentence"]}), dataset_id="ds-1")  # fmt: skip
        assert kept is not None and (kept.bpmn, kept.dmn) == (expected.bpmn, expected.dmn)



def test_another_cases_author_reaches_none_of_this_cases_rule(world: tuple[_World, TestClient]) -> None:
    """Rule 4 at the store's own filter (the lane-reviewer's item 12): an Author of another case,
    reading the same dataset, asking through their own case for this case's rule, finds nothing,
    as a missing rule; and changes nothing."""
    w, client = world
    rule_id = _made(w, client)
    w.as_ = w.elsewhere
    there = f"/v1/investigations/{w.other_case}/rules/{rule_id}"
    for method, path, body in (("GET", "draft", None), ("GET", "versions", None), ("POST", "test", None),
                               ("POST", "make-live", None), ("POST", "approve", None),
                               ("POST", "reject", {"reason": "no"}),
                               ("PUT", "draft", {"name": "n", "dataset_id": "ds-1", "sentence": LISTED})):  # fmt: skip
        answer = client.request(method, f"{there}/{path}", json=body)
        if path in ("approve", "reject"):
            # ADR-146 Amendment 9: only a whole-deployment change waits, so these ask the administrator
            # first, for every rule alike: a refusal that says nothing of this one.
            assert answer.status_code == 403, path
            continue
        assert (answer.status_code, answer.json().get("error")) == (404, "rule_not_found"), path
    w.as_ = w.author
    assert client.get(f"{_base(w)}/{rule_id}/draft").json()["name"] == "Okafor"


def test_a_save_naming_a_type_outside_the_datasets_live_model_is_refused(world: tuple[_World, TestClient]) -> None:
    """ADR-146 decision 3 at the save (rule 12; the lane-reviewer's item 18): the dataset's live
    model narrows what the sentence may name. Red with the save checked against the deployment's
    whole ontology."""
    from types import SimpleNamespace

    from services.api.app import get_target_models

    w, client = world

    class _Models:
        async def live(self, dataset_id: str) -> Any:
            return SimpleNamespace(packs=["finance"], reference_lists=[])

    app.dependency_overrides[get_ontology] = lambda: ONTOLOGY.model_copy(
        update={"type_packs": {**ONTOLOGY.type_packs, "Person": "prison"}})
    app.dependency_overrides[get_target_models] = lambda: _Models()
    refused = _draft(w, client)
    assert refused.status_code == 422, refused.text
    assert "Person" in refused.text
    assert w.patterns.saved == []


# --- Test is bounded in time and stopped when its client leaves (R254) ---------------------------


_P1_DRAFT = {"subject": "Endpoint", "relationship": {"kind": "within_steps", "steps": 2, "other_type": "Device"},
             "conditions": [{"op": "equals", "property": "endpoint_kind", "value": "msisdn"}]}  # fmt: skip


def _slow_test(w: _World, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, Any]:
    """P1 drafted on ds-1 over eight numbers read two at a time, each read 0.3 s (four reads; eight
    `expand`s on the loop R254 replaced)."""
    from services.api import rule_sentences

    from tests.services.api.test_rule_sentence_routes import _Slow
    from tests.services.api.test_rule_sentences import _numbers_and_handsets

    made = _draft(w, client, **_P1_DRAFT)
    assert made.status_code == 201, made.text
    w.graph = _Slow(_numbers_and_handsets(8), 0.3)
    monkeypatch.setattr(rule_sentences, "REACH_CHUNK", 2)
    return str(made.json()["id"]), w.graph


def test_a_test_past_its_time_limit_is_refused_could_not_test_and_its_reads_stop(
    world: tuple[_World, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    """R254: past the limit Test is refused in words (`could_not_test`, a 409 the rule editor says
    as itself), nothing is kept on the draft, and its reads are cancelled. Red before R254: no
    limit, so 200 after every read."""
    import time

    from services.api import rule_run_limits

    w, client = world
    rule_id, slow = _slow_test(w, client, monkeypatch)
    monkeypatch.setattr(rule_run_limits, "TIME_LIMIT_SECONDS", 0.45)
    started = time.monotonic()
    refused = client.post(f"{_base(w)}/{rule_id}/test")
    took = time.monotonic() - started
    assert refused.status_code == 409, refused.text
    assert refused.json()["error"] == "could_not_test"
    assert refused.json()["message"].startswith("Could not test")
    assert took < 1.5, took
    began = slow.began
    time.sleep(0.8)
    assert (slow.began, slow.cancelled) == (began, 1), "a read went on after the refusal"
    assert client.get(f"{_base(w)}/{rule_id}/draft").json()["would_raise"] is None
    assert not [e for e in w.audit.entries if e["action"] == "rule_tested"]


def test_a_test_whose_client_leaves_stops_its_reads(
    world: tuple[_World, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    """R254: the person leaves; Test's reads stop within the one in flight, nothing is kept on the
    draft, and nobody is answered 200. Red before R254: every read ran to the end."""
    import time

    from tests.services.api.test_rule_sentence_routes import _post_and_leave

    w, client = world
    rule_id, slow = _slow_test(w, client, monkeypatch)
    started = time.monotonic()
    sent = client.portal.call(lambda: _post_and_leave(f"{_base(w)}/{rule_id}/test", {}, leave_after=0.4))  # type: ignore[union-attr]
    took = time.monotonic() - started
    assert took < 1.2, took
    assert slow.began <= 2 and slow.cancelled == 1, (slow.began, slow.ended, slow.cancelled)
    assert [m.get("status") for m in sent if m["type"] == "http.response.start"] != [200]
    assert client.get(f"{_base(w)}/{rule_id}/draft").json()["would_raise"] is None
