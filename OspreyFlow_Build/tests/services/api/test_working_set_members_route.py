"""`GET /v1/investigations/{id}/working-set/members`: the case's working set as the reader may see it (the owner's ruling R68 of
4 December 2026, option (b): the map's "the graph now" mode reads it in place of a saved view). Through the real app: the real
`get_principal`, which scopes the reader to the case's read set, and the case's own level check. The working set is
`FakeWorkingSetStore`; what is withheld is decided by the Conduit's own projection (`WorkingSetService.visible_membership`, the
same `_project` the stream's snapshot runs for this reader), so the route sends what the reader's graph page already draws.

The same cases against real stores (Postgres for the case and its read set, ArcadeDB for the graph) are
`test_working_set_members_route_store.py` (R16: a new read path's access-control test at the route, with a store).

What a mistake here would do, and the case that catches it (rule 12):
- an item the reader may not see (a SECRET item for an OFFICIAL reader, an item of a dataset the case does not read), or a link to
  one, sent, or its presence told by the answer's length, order or any count: `the_hidden_items_are_absent_byte_for_byte`, red
  with the route handing the projection a SECRET-cleared copy of the reader
  (`the_hidden_items_are_seen_under_the_plant`);
- a reader with no level on the case told the case exists: `a_reader_without_the_case_is_answered_as_no_case`;
- a reader without `investigate` (a Reports viewer) sent the case's graph, which R103 (the owner, 6 December 2026) closed to
  them as the live stream is: `a_reports_viewer_is_refused_it`;
- a view past the working-set cap sent whole, where the stream sends `DeltaViewOverCap` (ADR-124 decision 2: a shared case's stored
  set may hold more than the cap; rule 2), or counted from anything but the reader's own view (rule 3):
  `a_view_past_the_cap_is_refused_with_the_readers_own_figures` (the review's M1).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

# ruff: noqa: F811 - `world` is a fixture, taken by name
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from dataclasses import dataclass
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from services.api.app import app
from services.api.working_set import service as service_module
from services.api.working_set.service import WorkingSetService

from schemas.domain import Edge, Node, Principal

from .test_case_views import CASE, PEOPLE, _Audit, _in, _Investigations, _Resolver, _World
from .working_set.fakes import FakeWorkingSetStore
from .working_set.test_visible_link import SCHEME, edge, node

#: Every item and link the case's working set holds in the first world: two the OFFICIAL reader may see and a link between them,
#: a SECRET item, an item of a dataset the case does not read, and a link to each of those.
ALL_NODES: list[Node] = [
    _in("src", node("open")),
    _in("src", node("near")),
    _in("src", node("secret", "SECRET")),
    _in("other", node("elsewhere")),
]
ALL_EDGES: list[Edge] = [
    _in("src", edge("e-open-near", "open", "near")),
    _in("src", edge("e-open-secret", "open", "secret")),
    _in("src", edge("e-near-elsewhere", "near", "elsewhere")),
]
#: The working set that never held the hidden ones.
SEEN_NODES = ALL_NODES[:2]
SEEN_EDGES = ALL_EDGES[:1]
HIDDEN = ("secret", "elsewhere", "e-open-secret", "e-near-elsewhere")


def members_path(case_id: str) -> str:
    return f"/v1/investigations/{case_id}/working-set/members"


Hold = Callable[[Sequence[Node], Sequence[Edge]], Awaitable[None]]


@dataclass
class Harness:
    """What a case below needs, offline or on the stores: a client as each person, the case's id, a case id nobody holds, and how to
    replace what the case's working set holds."""

    as_: Callable[[str], httpx.AsyncClient]
    case_id: str
    no_case_id: str
    hold: Hold


async def the_hidden_items_are_absent_byte_for_byte(h: Harness) -> None:
    await h.hold(ALL_NODES, ALL_EDGES)
    held = await h.as_("bob").get(members_path(h.case_id))
    assert held.status_code == 200, held.text
    body = held.json()
    assert sorted(body) == ["edges", "nodes"]  # nothing beside the items and links: no count of what is withheld (rule 3)
    assert [n["id"] for n in body["nodes"]] == ["near", "open"]
    assert [e["id"] for e in body["edges"]] == ["e-open-near"]
    for hidden in HIDDEN:
        assert hidden not in held.text
    await h.hold(SEEN_NODES, SEEN_EDGES)
    never = await h.as_("bob").get(members_path(h.case_id))
    assert never.status_code == 200
    assert held.content == never.content


async def the_hidden_items_are_seen_under_the_plant(h: Harness, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15: with the route handing the projection a SECRET-cleared copy of the reader, the SECRET item and its link are sent, so
    the case above would fail."""
    real = WorkingSetService.visible_membership

    async def cleared(self: WorkingSetService, investigation_id: str, principal: Principal) -> Any:
        return await real(self, investigation_id, principal.model_copy(update={"clearance": "SECRET"}))

    monkeypatch.setattr(WorkingSetService, "visible_membership", cleared)
    await h.hold(ALL_NODES, ALL_EDGES)
    planted = await h.as_("bob").get(members_path(h.case_id))
    assert planted.status_code == 200
    assert "secret" in [n["id"] for n in planted.json()["nodes"]]
    await h.hold(SEEN_NODES, SEEN_EDGES)
    assert planted.content != (await h.as_("bob").get(members_path(h.case_id))).content


async def a_reader_without_the_case_is_answered_as_no_case(h: Harness) -> None:
    await h.hold(ALL_NODES, ALL_EDGES)
    outsider = await h.as_("carol").get(members_path(h.case_id))
    nobody = await h.as_("carol").get(members_path(h.no_case_id))
    assert outsider.status_code == nobody.status_code == 404
    assert outsider.json() == nobody.json()
    for held in ("open", "near", *HIDDEN):
        assert held not in outsider.text


async def a_reports_viewer_is_refused_it(h: Harness) -> None:
    """Rita is a Viewer of the case whose role holds no `investigate` (a Reports Viewer): R103 refuses her the working set, 403
    `right_required` before the case is looked for, so a case that does not exist is refused her the same, and no item is sent."""
    await h.hold(ALL_NODES, ALL_EDGES)
    read = await h.as_("rita").get(members_path(h.case_id))
    nowhere = await h.as_("rita").get(members_path(h.no_case_id))
    assert read.status_code == 403, read.text
    assert read.json() == {"detail": {"error": "right_required", "right": "investigate"}}
    assert (nowhere.status_code, nowhere.content) == (read.status_code, read.content)
    for held in ("open", "near", *HIDDEN):
        assert held not in read.text


async def a_view_past_the_cap_is_refused_with_the_readers_own_figures(h: Harness, monkeypatch: pytest.MonkeyPatch) -> None:
    """The cap lowered to two items. Bob (OFFICIAL) may see two of the four stored: his view is within it, and he is sent it. Alice
    (SECRET) may see three: hers is past it, and she is refused as the stream refuses her (`DeltaViewOverCap`), with rule 2's typed
    `limit_exceeded` and its three options, her own figure (3, never the stored 4) and no item."""
    monkeypatch.setattr(service_module, "MAX_NODES", 2)
    await h.hold(ALL_NODES, ALL_EDGES)
    within = await h.as_("bob").get(members_path(h.case_id))
    assert within.status_code == 200, within.text
    assert [n["id"] for n in within.json()["nodes"]] == ["near", "open"]
    past = await h.as_("alice").get(members_path(h.case_id))
    assert past.status_code == 409, past.text
    assert past.json() == {
        "error": "limit_exceeded",
        "cap_kind": "nodes",
        "cap": 2,
        "would_be": 3,
        "options": ["save_as_view", "filter", "promote_to_batch"],
    }
    for held in ("open", "near", *HIDDEN):
        assert held not in past.text


# --- offline: the in-memory case and read set of `test_case_views.py` ---------------------------------------------------------


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    held = _World()
    working = FakeWorkingSetStore()
    state = {
        "principal_resolver": _Resolver(),
        "investigations": _Investigations(),
        "datasets": held.datasets,
        "audit": _Audit(),
        "graph": held.graph,
        "working_set": WorkingSetService(held.graph, working, SCHEME),
        "target_models": None,
    }
    saved = {k: getattr(app.state, k, None) for k in state}
    for key, value in state.items():
        setattr(app.state, key, value)

    async def hold(nodes: Sequence[Node], edges: Sequence[Edge]) -> None:
        await working.clear(CASE)
        await working.add_nodes(CASE, list(nodes))
        await working.add_edges(CASE, list(edges))

    clients: list[httpx.AsyncClient] = []

    def as_(who: str) -> httpx.AsyncClient:
        assert who in PEOPLE
        client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t", headers={"Authorization": f"Bearer {who}"}
        )
        clients.append(client)
        return client

    try:
        yield SimpleNamespace(harness=Harness(as_=as_, case_id=CASE, no_case_id="no-such-case", hold=hold))
    finally:
        for client in clients:
            await client.aclose()
        for key, value in saved.items():
            setattr(app.state, key, value)


async def test_the_hidden_items_are_absent_byte_for_byte(world: SimpleNamespace) -> None:
    await the_hidden_items_are_absent_byte_for_byte(world.harness)


async def test_the_hidden_items_are_seen_under_the_plant(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    await the_hidden_items_are_seen_under_the_plant(world.harness, monkeypatch)


async def test_a_reader_without_the_case_is_answered_as_no_case(world: SimpleNamespace) -> None:
    await a_reader_without_the_case_is_answered_as_no_case(world.harness)


async def test_a_reports_viewer_is_refused_it(world: SimpleNamespace) -> None:
    await a_reports_viewer_is_refused_it(world.harness)


async def test_a_view_past_the_cap_is_refused_with_the_readers_own_figures(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    await a_view_past_the_cap_is_refused_with_the_readers_own_figures(world.harness, monkeypatch)
