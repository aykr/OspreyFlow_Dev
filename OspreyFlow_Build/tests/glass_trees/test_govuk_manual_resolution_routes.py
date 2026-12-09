"""GG2h3: the manual link and split routes as the page service's fixture answers them are the real routes' answers (rule 15's second
example), and the real routes never write a link to an end the reader may not see (rule 3; the brief's case 8).

`apps/pages/test/govuk/manualResolutionWorld.json` holds, for each kind of call the GOV.UK pages make or a hand-made post can make, what
the real `POST /v1/investigations/{id}/resolution/link` and `…/split` answer. Its `asked` calls are run here through the real app in
process, over GG4i3's resolution world (`resolutionWorld.json`: the readers, the case and its items), with GG4i3's stand-ins for the
stores (`test_govuk_resolution_scenario.py`) and a graph that also has the two reads and the one write these routes make. The fixture
(`manualResolutionConduit.ts`) sends the world's bodies, so:

* a refusal in the world that is not the route's                     -> `test_each_refusal_in_the_world_is_the_real_route_s`
* an answer that is not the route's shape                             -> `test_an_answer_is_the_real_route_s_shape`
* the route writing a link to an end the reader may not see           -> `test_a_hidden_end_is_refused_and_nothing_is_written`
* the route's order of refusals moving                                -> `test_the_routes_refuse_in_this_order`

It reads named files only and never writes into the repository.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api import app as conduit
from services.api.dataset_scope import set_case_datasets
from services.api.working_set.service import WorkingSetService

from tests.glass_trees import test_govuk_resolution_scenario as h

BUILD = Path(__file__).resolve().parents[2]
WORLD = BUILD.parent / "OspreyFlow_Core" / "apps" / "pages" / "test" / "govuk" / "manualResolutionWorld.json"


class _WritableGraph(h._Graph):
    """GG4i3's graph, with what the manual routes also ask of it: one node as the reader may read it, and the link written."""

    def __init__(self, data: dict[str, Any]) -> None:
        super().__init__(data)
        self.written: list[Any] = []

    async def get_node(self, node_id: str, principal: Any) -> Any:
        node = self.nodes.get(node_id)
        return node if node is not None and self.readable(principal, node) else None

    async def edges_among(self, node_ids: list[str], principal: Any, edge_types: list[str] | None = None) -> list[Any]:
        """C-2309: the link route's one read before it writes, as the adapters answer it: a link only with it and both its ends
        readable to the reader (rule 3)."""
        wanted = set(node_ids)
        return [
            e for e in self.links
            if {e.source, e.target} <= wanted and (not edge_types or e.type in edge_types) and self._link_seen(principal, e)
        ]

    async def begin_transaction(self) -> object:
        return object()

    async def upsert_edges(self, edges: list[Any], tx: object) -> list[str]:
        self.written.extend(edges)
        return [e.id for e in edges]

    async def commit_transaction(self, tx: object) -> None:
        return None

    async def rollback_transaction(self, tx: object) -> None:
        return None


def real_call(data: dict[str, Any], key: str, route: str, body: Any, case: str | None = None) -> tuple[int, Any, list[Any]]:
    """What the real app answers the reader `key` for `POST …/resolution/<route>` with `body`, and the links it wrote."""
    graph = _WritableGraph(data)
    plain, _ = h._service(data, None)
    working_set = WorkingSetService(graph, plain._store, h._SCHEME)  # type: ignore[arg-type]
    principal = h.principal_of(data, key)

    async def principal_in_its_case() -> Any:
        # As `app.get_principal` does once per request: the case's read set and its analyst layer, where a manual link is written.
        set_case_datasets(("ds-suppliers", "layer-case"), layer="layer-case")
        return principal

    overrides = {
        conduit.get_principal: principal_in_its_case,
        conduit.get_handling_scheme: lambda: h._SCHEME,
        conduit.get_config: lambda: None,
        conduit.get_hotlists_store: lambda: None,
        conduit.get_monitors_store: lambda: None,
        conduit.get_patterns_store: lambda: None,
        conduit.get_alerts_store: lambda: None,
        conduit.get_principal_resolver: lambda: None,
        conduit.get_watch_reach: lambda: None,
        # R53: the link's watch evaluation is handed the domain model; none here, as the evaluator's other stand-ins.
        conduit.get_ontology: lambda: None,
        conduit.get_investigations: lambda: h._Investigations(data, data["readers"][key]["level"]),
        conduit.get_audit: lambda: h._Audit(),
        conduit.get_graph: lambda: graph,
        conduit.get_working_set: lambda: working_set,
        conduit.get_valkey: lambda: h._Valkey(),
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).request("POST", f"/v1/investigations/{case or data['case_id']}/resolution/{route}", json=body)
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    try:
        return response.status_code, response.json(), graph.written
    except ValueError:
        return response.status_code, response.text, graph.written


def world() -> dict[str, Any]:
    return json.loads(WORLD.read_text(encoding="utf-8"))


def body_of(asked: dict[str, Any]) -> Any:
    body = dict(asked["body"])
    if "reason_length" in body:
        body["reason"] = "x" * body.pop("reason_length")
    return body


@pytest.fixture(scope="module")
def runs() -> dict[str, tuple[int, Any, list[Any]]]:
    data = h.world()
    return {
        name: real_call(data, row["asked"]["reader"], row["asked"]["route"], body_of(row["asked"]), row["asked"].get("case"))
        for name, row in world()["calls"].items()
    }


def test_the_world_names_every_kind_the_fixture_answers() -> None:
    names = set(world()["calls"])
    for name in ("link", "split", "viewer", "no_right", "unshared", "elsewhere", "other_case", "hidden_end", "no_link", "not_in_case", "link_not_in_case", "same_node", "too_long", "unknown_key"):
        assert name in names, name


def test_each_refusal_in_the_world_is_the_real_route_s(runs: dict[str, tuple[int, Any, list[Any]]]) -> None:
    for name, row in world()["calls"].items():
        status, body, _ = runs[name]
        if row["status"] == 200:
            continue
        assert (status, body) == (row["status"], row["body"]), name


def test_an_answer_is_the_real_route_s_shape(runs: dict[str, tuple[int, Any, list[Any]]]) -> None:
    for name, row in world()["calls"].items():
        status, body, written = runs[name]
        if row["status"] != 200:
            continue
        assert status == 200, (name, body)
        assert sorted(body) == sorted(row["body"]), name
        assert body["delta"]["op"] == row["body"]["delta"]["op"] == "reproject"
        assert body["delta"]["reason"] == row["body"]["delta"]["reason"]
        asked = row["asked"]
        assert [(e.type, e.source, e.target) for e in written] == [("SAME_AS" if asked["route"] == "link" else "NOT_SAME_AS", asked["body"]["node_a"], asked["body"]["node_b"])], name


def test_a_hidden_end_is_refused_and_nothing_is_written(runs: dict[str, tuple[int, Any, list[Any]]]) -> None:
    # The pier office's SECRET contact, p-dana-s, and its SECRET suggested link to Dana, are not the analyst's to see (OFFICIAL).
    # Since C-2309 the link route confirms only a SAME_AS the reader sees: the same answer, byte for byte, as a pair with no link.
    assert runs["hidden_end"][:2] == runs["no_link"][:2]
    assert runs["hidden_end"][0] == 422 and runs["hidden_end"][1]["error"] == "no_link_to_confirm"
    assert runs["hidden_end"][2] == runs["no_link"][2] == []
    # Split, which needs no link, still refuses a hidden end as an item not in the case.
    assert runs["not_in_case"][:2] == (404, {"error": "node_not_in_working_set"})
    assert runs["not_in_case"][2] == []
    # The same pair asked by the cleared reader is written: the refusal is the reader's clearance, not the pair.
    data = h.world()
    status, _, written = real_call(data, "cleared", "link", {"node_a": "p-dana-1", "node_b": "p-dana-s", "reason": "r"})
    assert status == 200 and len(written) == 1


def test_the_routes_refuse_in_this_order() -> None:
    """The right before the case, the case before the body, the body before the items: a call wrong in two ways is refused for the first."""
    data = h.world()
    too_long = {"node_a": "p-dana-1", "node_b": "p-dana-s", "reason": "x" * 1001}
    assert real_call(data, "no-right", "link", too_long, "c-other")[0] == 403
    assert real_call(data, "viewer", "link", too_long)[:2] == (403, {"detail": "editor needed"})
    assert real_call(data, "analyst", "link", too_long, "c-other")[0] == 404
    assert real_call(data, "analyst", "link", too_long)[0] == 422
    assert real_call(data, "analyst", "link", {"node_a": "p-dana-s", "node_b": "p-dana-s", "reason": "r"})[:2] == (422, {"error": "same_node_assertion"})
