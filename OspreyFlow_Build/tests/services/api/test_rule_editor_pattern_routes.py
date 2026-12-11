"""A rule over several items, as a drawn pattern, through the rule editor (`spec/06_DECISIONS.md`
ADR-146 Amendment 9 decision 4; the owner's R113, part 5): a draft names one of its writer's own
saved patterns on one of the case's own datasets; it never runs; *Test* counts its matches as the
tester within that dataset; another holder of Deploy alert rules deploys it. The real rule store
and the real pattern store, on Postgres; the graph read through the adapters' dataset predicate.

What a mistake would do, and the case that catches it:
- a draft naming someone else's pattern (rule 3: refused exactly as a missing one), another case's
  or a drawn dataset, or saved without its right, place, case or level (rule 4):
  `test_a_pattern_draft_names_only_its_writers_own_pattern_on_the_cases_own_dataset`;
- a pattern draft running before it is deployed, or its dataset changed:
  `test_a_pattern_draft_never_runs_and_keeps_its_dataset`;
- Test counting a match outside the rule's dataset: `test_a_pattern_test_counts_nothing_outside_the_rules_dataset`;
- Test claiming a period, or over the cap said as a breakdown: `test_a_pattern_test_says_it_matches_now_and_records_no_period`,
  `test_a_pattern_test_over_its_cap_is_refused_in_its_own_words`;
- the writer deploying it, or Deploy before Test: `test_a_pattern_draft_is_tested_in_its_dataset_and_deployed_by_another`;
- a live rule's drawn pattern changed by a new version saved in the builder, with no draft, Test or second person (the S4
  re-check's M-R1): `test_a_live_pattern_rule_runs_the_version_its_draft_pinned`,
  `test_a_live_sentence_rule_runs_the_version_its_draft_pinned`;
- a rule, or a draft, saved before pinning left unpinned at start, pinned again later, or its pin not recorded:
  `test_a_rule_deployed_before_pinning_takes_its_patterns_current_version_once_at_start_recorded`,
  `test_a_draft_saved_before_pinning_takes_its_patterns_current_version_once_at_start_recorded`;
- a severity not kept, or not raised on the alert: `test_a_pattern_rules_severity_is_saved_and_raised_on_its_alerts`;
- a pattern rule said on the load checks as a typology, or as running after each load commits:
  `test_a_pattern_rule_is_said_on_the_load_checks_as_after_each_load_is_saved`.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from schemas.domain import PatternNode, PatternQuery, Principal
from services.api.app import app, get_patterns_store
from services.api.config import PostgresConfig
from services.api.datasets import COMPOSITE, Dataset
from services.api.pattern_store import PatternStore

from tests.services.api.test_rule_editor_routes import T0, _DatasetGraph, _World, _world
from tests.services.api.test_rule_sentences import _node

OKAFOR = PatternQuery(nodes=[PatternNode(var="p", entity_type="Person", where={"family_name": "Okafor"})], edges=[])


def _providing(store: PatternStore) -> Any:
    """A dependency answering `store` (no parameter of its own, which FastAPI would read as a query)."""
    return lambda: store


@pytest.fixture
def world() -> Iterator[tuple[_World, TestClient, PatternStore]]:
    for w, client in _world("author_promotes"):
        patterns = client.portal.call(PatternStore.connect, PostgresConfig.from_env().dsn)  # type: ignore[union-attr]
        app.dependency_overrides[get_patterns_store] = _providing(patterns)
        try:
            yield w, client, patterns
        finally:
            client.portal.call(patterns.close)  # type: ignore[union-attr]


def _save(client: TestClient, patterns: PatternStore, owner: Principal, name: str = "Okafor") -> str:
    saved = client.portal.call(lambda: patterns.save(owner, pattern_id=None, name=name, definition=OKAFOR))  # type: ignore[union-attr]
    return saved.pattern_id


def _base(w: _World) -> str:
    return f"/v1/investigations/{w.case}/rules"


def _draft(w: _World, client: TestClient, pattern_id: str, dataset: str = "ds-1") -> Any:
    return client.post(f"{_base(w)}/drafts/pattern", json={"name": "Okafor seen", "dataset_id": dataset, "pattern_id": pattern_id})


def test_a_pattern_draft_names_only_its_writers_own_pattern_on_the_cases_own_dataset(
    world: tuple[_World, TestClient, PatternStore],
) -> None:
    w, client, patterns = world
    mine = _save(client, patterns, w.author)
    theirs = _save(client, patterns, w.checker, "Theirs")
    made = _draft(w, client, mine)
    assert made.status_code == 201, made.text
    assert made.json()["params"] == {"typology": "pattern", "pattern_id": mine, "max_matches": 200,
                                      "severity": "medium", "pattern_version": 1}  # fmt: skip
    assert made.json()["dataset_id"] == "ds-1"
    refused = _draft(w, client, theirs)
    assert (refused.status_code, refused.json()["error"]) == (404, "pattern_not_found")
    for elsewhere in ("ds-other", "ds-drawn", "ds-missing"):
        wrong = _draft(w, client, mine, elsewhere)
        assert (wrong.status_code, wrong.json()["error"]) == (404, "dataset_not_found"), elsewhere
    body = {"name": "n", "dataset_id": "ds-1", "pattern_id": mine}
    w.as_ = w.outsider
    assert client.post(f"{_base(w)}/drafts/pattern", json=body).status_code == 404
    w.as_ = w.no_right
    no_right = client.post(f"{_base(w)}/drafts/pattern", json=body)
    assert (no_right.status_code, no_right.json()["detail"]["right"]) == (403, "author_rules")
    w.as_ = w.checker  # an Editor: writing a rule stays the Author's (ADR-146 Amendment 9)
    assert client.post(f"{_base(w)}/drafts/pattern", json=body).status_code == 403
    # The review's M1: the PUT refused as the POST is, each way (rule 4).
    put = f"{_base(w)}/{made.json()['id']}/draft/pattern"
    w.as_ = w.outsider
    assert client.put(put, json=body).status_code == 404
    w.as_ = w.no_right
    put_no_right = client.put(put, json=body)
    assert (put_no_right.status_code, put_no_right.json()["detail"]["right"]) == (403, "author_rules")
    w.as_ = w.checker
    assert client.put(put, json=body).status_code == 403
    # The review's S2: a pattern that does not exist is refused with the same body as one that is someone else's (rule 3).
    w.as_ = w.author
    missing = _draft(w, client, "pat-missing")
    assert (missing.status_code, missing.json()) == (refused.status_code, refused.json())


def test_a_pattern_draft_never_runs_and_keeps_its_dataset(world: tuple[_World, TestClient, PatternStore]) -> None:
    w, client, patterns = world
    made = _draft(w, client, _save(client, patterns, w.author))
    rule_id = made.json()["id"]
    assert client.get(f"{_base(w)}/{rule_id}/draft").json()["status"] == "draft"
    store = client.portal.call(w.rules_store)  # type: ignore[union-attr]
    active = client.portal.call(store.list_active_for_case, w.case)  # type: ignore[union-attr]
    assert rule_id not in {r.id for r in active}
    w.datasets.cases[w.case].append("ds-other")
    moved = client.put(f"{_base(w)}/{rule_id}/draft/pattern", json={"name": "n", "dataset_id": "ds-other", "pattern_id": made.json()["params"]["pattern_id"]})
    assert (moved.status_code, moved.json()["error"]) == (409, "rule_dataset_fixed")
    again = client.put(f"{_base(w)}/{rule_id}/draft/pattern", json={"name": "Okafor seen again", "dataset_id": "ds-1", "pattern_id": made.json()["params"]["pattern_id"]})
    assert again.status_code == 200, again.text
    assert client.get(f"{_base(w)}/{rule_id}/draft").json()["name"] == "Okafor seen again"


def test_a_pattern_test_reads_a_composite_only_within_the_readers_own_members(
    world: tuple[_World, TestClient, PatternStore],
) -> None:
    """The re-check's S-A, for the pattern Test: a match only in a composite's member the tester does not
    hold is not counted. Red with the pattern Test's reach the rule's alone (`rule_reach`)."""
    w, client, patterns = world
    w.datasets.add(Dataset(id="ds-2", name="Visits", owning_unit="unit-1", created_at=T0, created_by="eng"))
    w.datasets.add(Dataset(id="ds-both", name="Both", owning_unit="unit-1", created_at=T0, created_by="eng",
                           kind=COMPOSITE, members=["ds-1", "ds-2"]))  # fmt: skip
    w.datasets.cases[w.case] = ["ds-both", "ds-drawn"]
    w.graph = _DatasetGraph([_node("v2", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-2"]})])
    w.author = w.as_ = w.author.model_copy(update={"datasets": ["ds-both", "ds-1", "ds-2"]})
    made = _draft(w, client, _save(client, patterns, w.author), "ds-both")
    assert made.status_code == 201, made.text
    w.as_ = w.author.model_copy(update={"datasets": ["ds-both", "ds-1"]})  # without ds-2
    tested = client.post(f"{_base(w)}/{made.json()['id']}/test")
    assert tested.status_code == 200, tested.text
    assert tested.json()["would_raise"] == 0, tested.text


def test_a_pattern_test_counts_nothing_outside_the_rules_dataset(world: tuple[_World, TestClient, PatternStore]) -> None:
    """The review's M2: the rule on ds-1, the only match in ds-2, the tester reading both: Test counts 0. Red with
    the pattern Test reading the tester's own reach (`principal.datasets`)."""
    w, client, patterns = world
    w.datasets.add(Dataset(id="ds-2", name="Visits", owning_unit="unit-1", created_at=T0, created_by="eng"))
    w.datasets.cases[w.case] = ["ds-1", "ds-2", "ds-drawn"]
    w.graph = _DatasetGraph([_node("v2", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-2"]})])
    w.author = w.as_ = w.author.model_copy(update={"datasets": ["ds-1", "ds-2"]})
    rule_id = _draft(w, client, _save(client, patterns, w.author)).json()["id"]
    tested = client.post(f"{_base(w)}/{rule_id}/test")
    assert tested.status_code == 200, tested.text
    assert tested.json()["would_raise"] == 0, tested.text


def test_a_pattern_test_says_it_matches_now_and_records_no_period(world: tuple[_World, TestClient, PatternStore]) -> None:
    """The review's M3: a pattern is matched against what is stored now, so its Test claims no period: `days` is
    left empty, in the answer and on the version, and its words are the match's own."""
    w, client, patterns = world
    rule_id = _draft(w, client, _save(client, patterns, w.author)).json()["id"]
    tested = client.post(f"{_base(w)}/{rule_id}/test")
    assert tested.status_code == 200, tested.text
    assert tested.json()["days"] is None
    assert tested.json()["words"].startswith("The drawn pattern")
    draft = client.get(f"{_base(w)}/{rule_id}/draft").json()
    assert draft["tested_at"] is not None and draft["tested_days"] is None


def test_a_pattern_test_over_its_cap_is_refused_in_its_own_words(world: tuple[_World, TestClient, PatternStore]) -> None:
    """The review's S3 (rule 2): more matches than the rule's cap is refused in words, never counted in part."""
    w, client, patterns = world
    w.graph = _DatasetGraph([_node(f"v{i}", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-1"]}) for i in range(3)])
    pattern_id = _save(client, patterns, w.author)
    made = client.post(f"{_base(w)}/drafts/pattern", json={"name": "Okafor seen", "dataset_id": "ds-1", "pattern_id": pattern_id, "max_matches": 1})
    assert made.status_code == 201, made.text
    tested = client.post(f"{_base(w)}/{made.json()['id']}/test")
    assert tested.status_code == 409, tested.text
    assert "not alerted on in part" in tested.json()["message"]
    # The conductor's S-R1: the cap is said in items, never "nodes".
    assert "More than 1 items match" in tested.json()["message"], tested.text
    assert "nodes" not in tested.json()["message"]


def test_a_pattern_draft_is_tested_in_its_dataset_and_deployed_by_another(
    world: tuple[_World, TestClient, PatternStore],
) -> None:
    w, client, patterns = world
    w.datasets.add(Dataset(id="ds-2", name="Visits", owning_unit="unit-1", created_at=T0, created_by="eng"))
    w.datasets.cases[w.case] = ["ds-1", "ds-2", "ds-drawn"]
    # Two Okafors, one in each dataset of the case: Test reads the rule's dataset alone.
    w.graph = _DatasetGraph([_node("v1", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-1"]}),
                             _node("v2", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-2"]})])  # fmt: skip
    w.author = w.as_ = w.author.model_copy(update={"datasets": ["ds-1", "ds-2"]})
    rule_id = _draft(w, client, _save(client, patterns, w.author)).json()["id"]
    w.as_ = w.checker
    untested = client.post(f"{_base(w)}/{rule_id}/make-live")
    assert (untested.status_code, untested.json()["error"]) == (409, "rule_untested")
    w.as_ = w.author
    tested = client.post(f"{_base(w)}/{rule_id}/test")
    assert tested.status_code == 200, tested.text
    assert tested.json()["would_raise"] == 1
    # The review's M2: one item, ds-1's, not ds-2's too; the re-check's S-a: said as items, never "node(s)".
    assert "matched 1 item:" in tested.json()["words"], tested.text
    refused = client.post(f"{_base(w)}/{rule_id}/make-live")
    assert (refused.status_code, refused.json()["error"]) == (409, "rule_writer_cannot_deploy")
    w.as_ = w.checker
    live = client.post(f"{_base(w)}/{rule_id}/make-live")
    assert (live.status_code, live.json()["status"]) == (200, "active"), live.text


def test_a_pattern_rules_severity_is_saved_and_raised_on_its_alerts(
    world: tuple[_World, TestClient, PatternStore],
) -> None:
    """The pages review's S4 (the prototype's "Name, Severity" for a rule over several items): the
    draft routes keep the severity asked for, medium when none is; the rules list says it
    (`severity_of`) and its alert is raised at it (`alert_row`). Red with the severity dropped."""
    from schemas.domain import TypologyRule

    from services.api.load_checks import severity_of
    from services.api.rule_evaluation import Finding, alert_row

    w, client, patterns = world
    pattern_id = _save(client, patterns, w.author)
    body = {"name": "Okafor seen", "dataset_id": "ds-1", "pattern_id": pattern_id}
    made = client.post(f"{_base(w)}/drafts/pattern", json={**body, "severity": "high"})
    assert made.status_code == 201, made.text
    assert made.json()["params"]["severity"] == "high"
    rule = TypologyRule.model_validate(made.json())
    assert severity_of(rule) == "high"
    finding = Finding(rule=rule, deployer=w.author, typology="pattern", subject=pattern_id,
                      refs=("v1",), words="matched", node_ids=["v1"])  # fmt: skip
    assert alert_row(finding, None, w.case).severity == "high"
    changed = client.put(f"{_base(w)}/{rule.id}/draft/pattern", json={**body, "severity": "low"})
    assert changed.status_code == 200, changed.text
    assert changed.json()["params"]["severity"] == "low"
    unsaid = client.post(f"{_base(w)}/drafts/pattern", json={**body, "name": "Okafor again"})
    assert unsaid.json()["params"]["severity"] == "medium"
    wrong = client.post(f"{_base(w)}/drafts/pattern", json={**body, "severity": "urgent"})
    assert wrong.status_code == 422


def test_a_pattern_rule_is_said_on_the_load_checks_as_after_each_load_is_saved(
    world: tuple[_World, TestClient, PatternStore],
) -> None:
    """R117 (ADR-146 Amendment 9) on the Studio's *Checks on load* (the S4 review's S1): a pattern
    rule's words say it runs after each load is saved, in items, and never "typology" or
    "commits"; the view names it a pattern, so the page's "runs" column says the same."""
    from schemas.domain import TypologyRule

    from services.api.load_checks import checks_view, rule_words

    w, client, patterns = world
    pattern_id = _save(client, patterns, w.author)
    made = client.post(f"{_base(w)}/drafts/pattern", json={"name": "Okafor seen", "dataset_id": "ds-1", "pattern_id": pattern_id})
    rule = TypologyRule.model_validate(made.json())
    words = rule_words(rule, None)
    assert words == f"Matches of the drawn pattern, up to {rule.params.max_matches} items, after each load is saved."  # type: ignore[union-attr]
    assert "typology" not in words and "commits" not in words
    rule = rule.model_copy(update={"status": "active"})
    (listed,) = checks_view("recipe-1", [rule], None, None).available
    assert (listed.kind, listed.words) == ("pattern", words)


VANCE = PatternQuery(nodes=[PatternNode(var="p", entity_type="Person", where={"family_name": "Vance"})], edges=[])


def _save_over(client: TestClient, w: _World, pattern_id: str) -> None:
    """The writer saves a new version of the pattern through the query builder's own route, as the builder's Save does."""
    w.as_ = w.author
    saved = client.post(f"/v1/investigations/{w.case}/patterns/save",
                        json={"pattern_id": pattern_id, "name": "Okafor", "definition": VANCE.model_dump(mode="json")})  # fmt: skip
    assert saved.status_code in (200, 201), saved.text
    assert saved.json()["version"] == 2


def _live(client: TestClient, w: _World, rule_id: str) -> Any:
    store = client.portal.call(w.rules_store)  # type: ignore[union-attr]
    (rule,) = [r for r in client.portal.call(store.list_active_for_case, w.case) if r.id == rule_id]  # type: ignore[union-attr]
    return rule


def test_a_live_pattern_rule_runs_the_version_its_draft_pinned(world: tuple[_World, TestClient, PatternStore]) -> None:
    """The S4 re-check's M-R1, decision (a): the pattern rule's draft pins its pattern's version when saved; deployed by
    another, it runs that version. A new version saved in the builder (Vance for Okafor) changes nothing live until it is
    saved into a draft, tested and deployed by another person. Red: the live rule read the latest version."""
    from services.api.pattern_rules import judge_pattern

    w, client, patterns = world
    w.graph = _DatasetGraph([_node("v1", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-1"]})])
    pattern_id = _save(client, patterns, w.author)
    rule_id = _draft(w, client, pattern_id).json()["id"]
    assert client.post(f"{_base(w)}/{rule_id}/test").status_code == 200
    w.as_ = w.checker
    assert client.post(f"{_base(w)}/{rule_id}/make-live").json()["status"] == "active"
    _save_over(client, w, pattern_id)
    live = _live(client, w, rule_id)
    found = client.portal.call(lambda: judge_pattern(live, w.author, [], graph=w.graph, patterns=patterns))  # type: ignore[union-attr]
    assert [f.node_ids for f in found] == [["v1"]]
    assert live.params.pattern_version == 1


def test_a_live_sentence_rule_runs_the_version_its_draft_pinned(world: tuple[_World, TestClient, PatternStore]) -> None:
    """The same for a sentence rule's drawn pattern (decision (a)): saved with the draft, pinned at that version, and
    read at it by the live rule however often the writer saves over it in the builder."""
    from services.api.sentence_rules import _context

    w, client, patterns = world
    made = client.post(f"{_base(w)}/drafts", json={"name": "Okafor's", "dataset_id": "ds-1", "sentence": {
        "subject": "Person", "conditions": [{"op": "equals", "property": "family_name", "value": "Okafor"}],
        "severity": "high", "team": "case", "runs": "post_commit", "on_hit": "load", "scope": "this_case"}})  # fmt: skip
    assert made.status_code == 201, made.text
    rule_id = made.json()["id"]
    pattern_id = made.json()["params"]["pattern_id"]
    assert client.post(f"{_base(w)}/{rule_id}/test").status_code == 200
    w.as_ = w.checker
    assert client.post(f"{_base(w)}/{rule_id}/make-live").json()["status"] == "active"
    _save_over(client, w, pattern_id)
    live = _live(client, w, rule_id)

    from types import SimpleNamespace

    # What `_context` reads of the gate for a sentence with no link: the patterns, the case, its graph and model, and no
    # strength store (the defaults).
    # ADR-140 Amendment 26 (draft): the case and event scope it reads for the rule, its own case here.
    gate = SimpleNamespace(patterns=patterns, influencers=None, investigation_id=w.case, graph=w.graph, analytics=None,
                           ontology=None, case_of=lambda _rule: w.case, scope_of=lambda _rule: w.case)  # fmt: skip
    _, pattern, _ = client.portal.call(lambda: _context(live, w.author, gate))  # type: ignore[union-attr, arg-type]
    assert pattern.nodes[0].where == {"family_name": "Okafor"}
    assert (made.json()["params"]["pattern_version"], live.params.pattern_version) == (1, 1)


async def test_a_rule_deployed_before_pinning_takes_its_patterns_current_version_once_at_start_recorded() -> None:
    """M-R1's existing rules (decision (a)): a rule live before versions were pinned runs its pattern's current version
    from the next start on, pinned once and recorded (`rule_pattern_pins`); a later start, or a later version saved,
    moves nothing. Red: no pin, so the rule read the latest version at every run."""
    import uuid

    import asyncpg
    from schemas.domain import PatternRuleParams, TypologyRuleInput
    from services.api.typology_rules import TypologyRuleStore

    name = "mr1_" + uuid.uuid4().hex[:10]
    base = PostgresConfig.from_env().dsn
    conn = await asyncpg.connect(dsn=base)
    await conn.execute(f'CREATE SCHEMA "{name}"')
    await conn.close()
    dsn = f"{base}?search_path={name}"
    writer = Principal(id="writer", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
    patterns = await PatternStore.connect(dsn)
    rules = await TypologyRuleStore.connect(dsn)
    try:
        first = await patterns.save(writer, pattern_id=None, name="Okafor", definition=OKAFOR)
        await patterns.save(writer, pattern_id=first.pattern_id, name="Okafor", definition=OKAFOR)
        made = await rules.create(writer, "case-1", TypologyRuleInput(
            name="Seen", params=PatternRuleParams(pattern_id=first.pattern_id), trigger="post_commit", just_me=True))  # fmt: skip
        assert getattr(made.params, "pattern_version", None) is None  # as a rule deployed before pinning
        await rules.close()
        rules = await TypologyRuleStore.connect(dsn)  # the next start
        (pinned,) = [r for r in await rules.list_active_for_case("case-1") if r.id == made.id]
        assert pinned.params.pattern_version == 2  # type: ignore[union-attr]
        await patterns.save(writer, pattern_id=first.pattern_id, name="Okafor", definition=VANCE)
        await rules.close()
        rules = await TypologyRuleStore.connect(dsn)  # a later start moves nothing
        (again,) = [r for r in await rules.list_active_for_case("case-1") if r.id == made.id]
        assert again.params.pattern_version == 2  # type: ignore[union-attr]
        raw = await asyncpg.connect(dsn=dsn)
        recorded = await raw.fetch("SELECT rule_id, pattern_id, version FROM rule_pattern_pins")
        await raw.close()
        assert [tuple(r) for r in recorded] == [(made.id, first.pattern_id, 2)]
    finally:
        await rules.close()
        await patterns.close()
        conn = await asyncpg.connect(dsn=base)
        await conn.execute(f'DROP SCHEMA "{name}" CASCADE')
        await conn.close()


async def test_a_draft_saved_before_pinning_takes_its_patterns_current_version_once_at_start_recorded() -> None:
    """M-R1's existing drafts (decision (a); the M-R1 review's M2): a draft saved before versions were pinned is tested and
    deployed at its pattern's version as of the next start, pinned once there and recorded as a draft's pin
    (`rule_pattern_pins.of_draft`); a later start, or a later version saved, moves nothing. Red: with the start's drafts
    half gone, the draft stayed unpinned and its Test and Deploy read whatever version was latest then."""
    import uuid

    import asyncpg
    from schemas.domain import PatternRuleParams, TypologyRuleInput
    from services.api.typology_rules import TypologyRuleStore

    name = "mr1d_" + uuid.uuid4().hex[:10]
    base = PostgresConfig.from_env().dsn
    conn = await asyncpg.connect(dsn=base)
    await conn.execute(f'CREATE SCHEMA "{name}"')
    await conn.close()
    dsn = f"{base}?search_path={name}"
    writer = Principal(id="writer", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
    patterns = await PatternStore.connect(dsn)
    rules = await TypologyRuleStore.connect(dsn)
    try:
        first = await patterns.save(writer, pattern_id=None, name="Okafor", definition=OKAFOR)
        await patterns.save(writer, pattern_id=first.pattern_id, name="Okafor", definition=OKAFOR)
        made = await rules.save_draft(writer, "case-1", TypologyRuleInput(
            name="Seen", params=PatternRuleParams(pattern_id=first.pattern_id), trigger="post_commit"),
            dataset_id="ds-1", files=None)  # fmt: skip
        before = await rules.draft(made.id, "case-1", writer)
        assert before is not None and getattr(before.params, "pattern_version", None) is None  # as a draft saved before pinning
        await rules.close()
        rules = await TypologyRuleStore.connect(dsn)  # the next start
        pinned = await rules.draft(made.id, "case-1", writer)
        assert pinned is not None and pinned.params.pattern_version == 2  # type: ignore[union-attr]
        await patterns.save(writer, pattern_id=first.pattern_id, name="Okafor", definition=VANCE)
        await rules.close()
        rules = await TypologyRuleStore.connect(dsn)  # a later start moves nothing
        again = await rules.draft(made.id, "case-1", writer)
        assert again is not None and again.params.pattern_version == 2  # type: ignore[union-attr]
        raw = await asyncpg.connect(dsn=dsn)
        recorded = await raw.fetch("SELECT rule_id, pattern_id, version FROM rule_pattern_pins WHERE of_draft")
        await raw.close()
        assert [tuple(r) for r in recorded] == [(made.id, first.pattern_id, 2)]
    finally:
        await rules.close()
        await patterns.close()
        conn = await asyncpg.connect(dsn=base)
        await conn.execute(f'DROP SCHEMA "{name}" CASCADE')
        await conn.close()
