"""The demo's alert rules (`scripts/seed_demo_rules.py`; WP-DEMO for RULE-ED; the owner's R113; ADR-146
Amendment 9), through the Conduit's own rule-editor routes with the real rule store on Postgres and the
deployment's own ontology (the PID types and dated links the demo rules name). Synthetic throughout.

What a mistake would do, and the case that catches it:
- a demo rule deployed by its writer, or not tested first, or the draft left running:
  `test_the_seed_writes_one_deployed_rule_and_one_draft_through_the_routes`;
- a second run adding a second copy of either: `test_a_second_run_adds_nothing`;
- a seed that names its writer as its deployer going on regardless:
  `test_a_writer_named_as_deployer_is_refused_by_the_route_and_stops_the_seed`.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from ontology.packs import load_deployment_ontology
from scripts.seed_demo_rules import DEMO_RULES, SeedRulesRefused, seed_demo_rules
from services.api.app import app, get_ontology

from tests.services.api.test_rule_editor_routes import _World, _world

ONTOLOGY = load_deployment_ontology()


@pytest.fixture
def demo() -> Iterator[tuple[_World, TestClient]]:
    for w, client in _world("author_promotes"):
        app.dependency_overrides[get_ontology] = lambda: ONTOLOGY
        yield w, client


def _caller(w: _World, client: TestClient, deployer: Any = None) -> Any:
    people = {"writer": w.author, "deployer": deployer or w.checker}

    def call(as_: str, method: str, path: str, json: Any) -> tuple[int, Any]:
        w.as_ = people[as_]
        reply = client.request(method, path, json=json)
        return reply.status_code, (reply.json() if reply.content else None)

    return call


def _rules(w: _World, client: TestClient) -> list[dict[str, Any]]:
    # The case's own: the list also shows rules other cases keep on the same dataset (the shared test store's).
    w.as_ = w.author
    listed = client.get(f"/v1/investigations/{w.case}/rules").json()
    return [r for r in listed if r["investigation_id"] == w.case]


def test_the_seed_writes_one_deployed_rule_and_one_draft_through_the_routes(
    demo: tuple[_World, TestClient],
) -> None:
    w, client = demo
    done = seed_demo_rules(w.case, _caller(w, client))
    deployed = [name for name, _, deploy in DEMO_RULES if deploy]
    drafted = [name for name, _, deploy in DEMO_RULES if not deploy]
    assert (done.deployed, done.drafted, done.kept) == (deployed, drafted, [])
    by_name = {r["name"]: r for r in _rules(w, client)}
    assert {n: by_name[n]["status"] for n in deployed + drafted} == {
        **dict.fromkeys(deployed, "active"),
        **dict.fromkeys(drafted, "draft"),
    }
    assert all(by_name[n]["dataset_id"] == "ds-1" for n in by_name)
    # Tested by its writer, deployed by another (R113): the audit says who did each.
    actions = [(e["action"], e["principal"].id) for e in w.audit.entries]
    assert ("rule_tested", w.author.id) in actions
    assert ("rule_made_live", w.checker.id) in actions
    assert not [a for a in actions if a[0] == "rule_made_live" and a[1] == w.author.id]
    # A draft never runs.
    store = client.portal.call(w.rules_store)  # type: ignore[union-attr]
    active = client.portal.call(store.list_active_for_case, w.case)  # type: ignore[union-attr]
    assert {r.name for r in active if r.investigation_id == w.case} == set(deployed)


def test_a_second_run_adds_nothing(demo: tuple[_World, TestClient]) -> None:
    w, client = demo
    seed_demo_rules(w.case, _caller(w, client))
    before = _rules(w, client)
    again = seed_demo_rules(w.case, _caller(w, client))
    assert (again.deployed, again.drafted) == ([], [])
    assert sorted(again.kept) == sorted(name for name, _, _ in DEMO_RULES)
    assert len(_rules(w, client)) == len(before)


def test_a_writer_named_as_deployer_is_refused_by_the_route_and_stops_the_seed(
    demo: tuple[_World, TestClient],
) -> None:
    w, client = demo
    with pytest.raises(SeedRulesRefused, match="was not deployed"):
        seed_demo_rules(w.case, _caller(w, client, deployer=w.author))
    assert not [r for r in _rules(w, client) if r["status"] == "active"]
