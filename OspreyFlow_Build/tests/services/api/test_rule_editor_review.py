"""The rule editor's Conduit after the review of 6 December 2026, 13:40 (`~/v075-reports/2026-12-06_1340_review-rule-ed-conduit.md`;
ADR-146 Amendment 9), with the real rule store on Postgres.

What a mistake would do, and the case that catches it:
- Preview refusing a draft whose link is one of its dataset's own screening lists, which Test reads (M1), or
  reading another dataset's list: `test_a_preview_reads_the_rules_datasets_own_screening_list_as_test_does`;
- the offer still saying a second-person dataset's rule waits for approval, which it never does (M2):
  `test_the_offer_no_longer_says_a_rule_waits_for_a_second_person`;
- Preview or Test widening the reader to the rule's dataset rather than narrowing (S4):
  `test_preview_and_test_never_read_a_dataset_the_reader_does_not`;
- a narrowed preview counting a node above the reader's clearance, not audited with its dataset, or writing (S5):
  `test_a_narrowed_preview_counts_only_what_the_reader_may_see_is_audited_and_writes_nothing`;
- a make-live left waiting by the flow before Amendment 9 stranded in a one-Author case (S6):
  `test_a_make_live_left_waiting_goes_back_to_its_draft_and_another_deploys_it`.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from schemas.dataset_model import ReferenceList
from services.api.app import app, get_target_models
from services.api.config import PostgresConfig
from services.api.datasets import COMPOSITE, Dataset
from services.api.list_connector import InMemoryListRows
from services.api.typology_rules import TypologyRuleStore

from tests.services.api.test_rule_editor import _Models, _NoDeploymentLists
from tests.services.api.test_rule_editor_routes import (
    LISTED,
    T0,
    _base,
    _DatasetGraph,
    _draft,
    _made,
    _World,
    _world,
)
from tests.services.api.test_rule_sentences import _node


@pytest.fixture
def world() -> Iterator[tuple[_World, TestClient]]:
    yield from _world("author_promotes")


@pytest.fixture
def strict() -> Iterator[tuple[_World, TestClient]]:
    yield from _world("second_person_reviews")


def _screening(id_: str, dataset_id: str, name: str) -> ReferenceList:
    return ReferenceList(id=id_, dataset_id=dataset_id, name=name, kind="screening", key_column="ref", version=1)


def _preview_with_lists(w: _World, client: TestClient, *, person_rows: Any) -> tuple[Any, Any]:
    """The preview of a sentence on the rule's own list and on another dataset's, with the test app's own stores.
    `person_rows` is what `app.state.person_list_rows` holds meanwhile: the preview reads a list's rows as a person's
    request does (`_person_list_rows`), and falls back to `list_rows` only where that is unset, so a store an
    earlier test in the same process left there is read instead of this test's rows (CI's 404 on 11 December 2026,
    where the live files ran first)."""
    rows = InMemoryListRows()
    own, other = _screening("l-own", "ds-1", "Prison watch"), _screening("l-other", "ds-other", "Elsewhere")
    rows.write(own, [{"ref": "P1", "primary_name": "Ada Okafor", "entity_type": "Person"}])
    rows.write(other, [{"ref": "X", "primary_name": "Someone Else", "entity_type": "Person"}])
    was = getattr(app.state, "person_list_rows", None)
    app.state.list_store, app.state.list_rows = _NoDeploymentLists(), rows
    app.state.person_list_rows = person_rows
    app.dependency_overrides[get_target_models] = lambda: _Models({"ds-1": [], "ds-other": []}, {"ds-1": ["l-own"], "ds-other": ["l-other"]})
    try:
        url = f"/v1/investigations/{w.case}/rules/preview"
        screened = {"subject": "Person", "relationship": {"kind": "on_screening_list", "list_id": "l-own"}}
        read = client.post(url, json={"sentence": screened, "dataset_id": "ds-1"})
        refused = client.post(url, json={"sentence": {**screened, "relationship": {"kind": "on_screening_list", "list_id": "l-other"}}, "dataset_id": "ds-1"})
        return read, refused
    finally:
        app.state.list_store = app.state.list_rows = None
        app.state.person_list_rows = was


def test_a_preview_reads_the_rules_datasets_own_screening_list_as_test_does(world: tuple[_World, TestClient]) -> None:
    w, client = world
    read, refused = _preview_with_lists(w, client, person_rows=None)
    assert read.status_code == 200, read.text
    assert (refused.status_code, refused.json()["error"]) == (404, "list_not_found")


def test_a_store_an_earlier_test_left_as_the_persons_list_rows_is_what_the_preview_would_read(
    world: tuple[_World, TestClient],
) -> None:
    """The plant for the case above, and the cause of CI's 404: with `person_list_rows` left set by another test, the
    preview reads that store, not `list_rows`, finds no `l-own` in it and answers 404. The case above clears it; this
    shows the read really goes through it, so the test above cannot pass by not reaching that read."""
    w, client = world
    read, _ = _preview_with_lists(w, client, person_rows=InMemoryListRows())
    assert (read.status_code, read.json()["error"]) == (404, "list_not_found")


def test_the_offer_no_longer_says_a_rule_waits_for_a_second_person(strict: tuple[_World, TestClient]) -> None:
    w, client = strict
    (offer,) = client.get(f"{_base(w)}/datasets").json()
    assert offer["id"] == "ds-1"
    assert offer["second_person"] is False  # Amendment 9 decision 1: the deployer is the second person


def test_preview_and_test_never_read_a_dataset_the_reader_does_not(world: tuple[_World, TestClient]) -> None:
    w, client = world
    w.datasets.add(Dataset(id="ds-2", name="Visits", owning_unit="unit-1", created_at=T0, created_by="eng"))
    w.datasets.cases[w.case] = ["ds-1", "ds-2", "ds-drawn"]
    w.graph = _DatasetGraph([_node("v1", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-1"]})])
    rule_id = _made(w, client)
    # A reader whose reach in the case does not hold ds-1 (a narrowing a later ruling may make): never widened to it.
    w.author = w.as_ = w.author.model_copy(update={"datasets": ["ds-2"]})
    preview = client.post(f"/v1/investigations/{w.case}/rules/preview", json={"sentence": LISTED, "dataset_id": "ds-1"})
    assert (preview.status_code, preview.json()["would_raise"]) == (200, 0), preview.text
    tested = client.post(f"{_base(w)}/{rule_id}/test")
    # The rule on ds-1 is out of this reader's reach, so it is not found (the composite case below is where Test's own narrowing shows).
    assert tested.status_code == 404, tested.text


def test_test_reads_a_composite_only_within_the_readers_own_members(world: tuple[_World, TestClient]) -> None:
    """The re-check's S-A: a rule on a composite the reader holds, one member of which they do not; a match
    only in that member is not counted by Test. Red with Test's reach the rule's alone (`rule_reach`)."""
    w, client = world
    w.datasets.add(Dataset(id="ds-2", name="Visits", owning_unit="unit-1", created_at=T0, created_by="eng"))
    w.datasets.add(Dataset(id="ds-both", name="Both", owning_unit="unit-1", created_at=T0, created_by="eng",
                           kind=COMPOSITE, members=["ds-1", "ds-2"]))  # fmt: skip
    w.datasets.cases[w.case] = ["ds-both", "ds-drawn"]
    w.graph = _DatasetGraph([_node("v2", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-2"]})])
    w.author = w.as_ = w.author.model_copy(update={"datasets": ["ds-both", "ds-1", "ds-2"]})
    made = _draft(w, client, "ds-both")
    assert made.status_code == 201, made.text
    w.as_ = w.author.model_copy(update={"datasets": ["ds-both", "ds-1"]})  # without ds-2
    tested = client.post(f"{_base(w)}/{made.json()['id']}/test")
    assert tested.status_code == 200, tested.text
    assert tested.json()["would_raise"] == 0, tested.text


def test_a_narrowed_preview_counts_only_what_the_reader_may_see_is_audited_and_writes_nothing(
    world: tuple[_World, TestClient],
) -> None:
    w, client = world
    w.graph = _DatasetGraph([_node("v1", "Person", family_name="Okafor").model_copy(update={"datasets": ["ds-1"]}),
                             _node("h1", "Person", "SECRET", family_name="Okafor").model_copy(update={"datasets": ["ds-1"]})])  # fmt: skip
    before = client.get(_base(w)).json()
    preview = client.post(f"/v1/investigations/{w.case}/rules/preview", json={"sentence": LISTED, "dataset_id": "ds-1"})
    assert (preview.status_code, preview.json()["would_raise"]) == (200, 1), preview.text  # h1 is SECRET
    (entry,) = [e for e in w.audit.entries if e["action"] == "rule_previewed"]
    assert entry["resolved_query"]["dataset_id"] == "ds-1"
    assert client.get(_base(w)).json() == before
    assert w.patterns.saved == []


def test_the_bootstrap_moves_no_untested_pending_change(strict: tuple[_World, TestClient]) -> None:
    """The re-check's S-B: the bootstrap's UPDATE runs at every start and moves only a tested draft left
    waiting; a change waiting untested (a whole-deployment change, `propose_change`) stays pending. Red with
    the UPDATE's `tested_at` clause planted out."""
    w, client = strict
    rule_id = _made(w, client)  # untested
    store = client.portal.call(w.rules_store)  # type: ignore[union-attr]
    client.portal.call(store._pool.execute,  # type: ignore[union-attr]
                       "UPDATE typology_rule_versions SET status = 'pending' WHERE rule_id = $1 AND status = 'draft'",
                       rule_id)  # fmt: skip
    again = client.portal.call(TypologyRuleStore.connect, PostgresConfig.from_env().dsn)  # type: ignore[union-attr]
    client.portal.call(again.close)  # type: ignore[union-attr]
    statuses = [v["status"] for v in client.get(f"{_base(w)}/{rule_id}/versions").json()]
    assert statuses == ["pending"], statuses


def test_a_make_live_left_waiting_goes_back_to_its_draft_and_another_deploys_it(strict: tuple[_World, TestClient]) -> None:
    w, client = strict
    rule_id = _made(w, client)
    assert client.post(f"{_base(w)}/{rule_id}/test").status_code == 200
    # As the flow before Amendment 9 left it: the writer's make-live waiting for a second person.
    store = client.portal.call(w.rules_store)  # type: ignore[union-attr]
    client.portal.call(store._pool.execute,  # type: ignore[union-attr]
                       "UPDATE typology_rule_versions SET status = 'pending', asked_by = $2 WHERE rule_id = $1 AND status = 'draft'",
                       rule_id, w.author.id)  # fmt: skip
    # The store's bootstrap, as at the Conduit's next start, sends it back to its draft, its test kept.
    again = client.portal.call(TypologyRuleStore.connect, PostgresConfig.from_env().dsn)  # type: ignore[union-attr]
    client.portal.call(again.close)  # type: ignore[union-attr]
    draft = client.get(f"{_base(w)}/{rule_id}/draft").json()
    assert draft is not None and draft["status"] == "draft" and draft["tested_at"] is not None
    w.as_ = w.checker
    live = client.post(f"{_base(w)}/{rule_id}/make-live")
    assert (live.status_code, live.json()["status"]) == (200, "active"), live.text
