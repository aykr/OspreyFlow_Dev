"""ADR-090's routes: who may propose, read, withdraw and decide, and what `/v1/ontology` shows. The
case level is `_authorized_at`'s (`test_investigation_levels.py` holds the table); here, that the
levels and the administrator's role hold end to end, that another unit's administrator is told
nothing, and that a proposal's own label is never sent to the Glass (rule 7)."""

from __future__ import annotations

from typing import Any

import asyncio
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_audit,
    get_investigations,
    get_link_types,
    get_ontology,
    get_principal,
)
from services.api.investigations import AccessLevel, Investigation, InvestigationNotFoundError
from services.api.link_types import LinkTypeService

from ontology.loader import load_default_ontology
from schemas.domain import Principal
from schemas.rights import ANALYST, Right

from .test_investigation_access_routes import _Audit, _Store
from .test_link_type_service import Graph, MemoryStore, WorkingSet

# Scoped to the case's dataset, as `app.get_principal` scopes every request in a case: a case
# reading no dataset cannot propose (ADR-143 Amendment 4).
ALICE = Principal(
    id="alice", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"], datasets=["ds-1"]
)
#: R90 (ADR-052 Amendment 13): a level comes from the role, so the case's Viewer holds every Analyst
#: right but `work_cases`, with `read_cases`.
BOB = Principal(
    id="bob", clearance="OFFICIAL", org_unit="unit-1", datasets=["ds-1"],
    roles=[f"right:{r.value}" for r in sorted(ANALYST) if r is not Right.WORK_CASES]
    + ["right:read_cases"],
)  # fmt: skip
ADMIN = Principal(id="admin-1", clearance="OFFICIAL", org_unit="unit-1", roles=["osprey-admin"])
OTHER_ADMIN = Principal(
    id="admin-9", clearance="OFFICIAL", org_unit="unit-9", roles=["osprey-admin"]
)


class _Cases(_Store):
    async def get(self, investigation_id: str) -> Investigation:
        if investigation_id != "inv-1":
            raise InvestigationNotFoundError(investigation_id)
        return self.case


def _made_before_am3(world: _World, pid: str) -> None:
    """The administrator's decisions are for proposals that name no dataset alone (those made
    before ADR-099 Amendment 3 among them; ADR-090 Amendment 4): the proposal is stored as one."""
    world.store.rows[pid] = world.store.rows[pid].model_copy(update={"dataset_id": None})
    asyncio.run(world.service.refresh())


class _World:
    def __init__(self) -> None:
        self.cases = _Cases()
        self.cases.grants["bob"] = AccessLevel.VIEWER
        # The core, carrying a pack version without composing any pack's types in.
        self.ontology = load_default_ontology().model_copy(update={"packs": {"niem": 3}})
        self.store = MemoryStore()
        self.service = LinkTypeService(
            self.store,
            self.ontology,
            Graph(),
            WorkingSet(),
            self.cases,  # type: ignore[arg-type]
        )
        asyncio.run(self.service.refresh())

    def client(self, principal: Principal) -> TestClient:
        app.dependency_overrides[get_investigations] = lambda: self.cases
        app.dependency_overrides[get_principal] = lambda: principal
        app.dependency_overrides[get_audit] = lambda: _Audit()
        app.dependency_overrides[get_link_types] = lambda: self.service
        app.dependency_overrides[get_ontology] = lambda: self.ontology
        return TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def world() -> Iterator[_World]:
    yield _World()
    app.dependency_overrides.clear()


PROPOSAL = {
    "name": "KNOWN_TO",
    "from_types": ["Person"],
    "to_types": ["Person"],
    "directed": False,
    "reason": "They know each other by sight",
}


def _propose(world: _World, who: Principal = ALICE, **over: object) -> Any:
    """A case's proposal as it is made now (FC8 part 2; R94): through `LinkTypeService` as the drawer, by the board's new kind
    of link (`draw_link` with `new_type`). The case's own proposal routes went with it."""
    body: dict[str, Any] = {**PROPOSAL, **over}
    return asyncio.run(
        world.service.propose(
            "inv-1", who, name=body["name"], from_types=body["from_types"], to_types=body["to_types"],
            directed=body["directed"], colour=None, thickness=None, label=None, reason=body["reason"],
        )
    )  # fmt: skip


def test_a_cases_proposal_is_offered_in_it_marked_as_proposed(world: _World) -> None:
    made = _propose(world)
    offered = world.client(BOB).get("/v1/investigations/inv-1/link-types").json()["types"]
    known = [t for t in offered if t["definition"]["name"] == "KNOWN_TO"]
    assert len(known) == 1 and known[0]["proposal_id"] == made.id
    assert all("__" not in t["definition"]["name"] for t in offered)


def test_a_stranger_cannot_tell_the_case_exists(world: _World) -> None:
    stranger = Principal(id="eve", clearance="OFFICIAL", org_unit="unit-2", roles=["analyst"])
    assert world.client(stranger).get("/v1/investigations/inv-1/link-types").status_code == 404
    assert world.store.rows == {}


def test_a_refused_name_says_why(world: _World) -> None:
    from services.api.link_types import ProposalRefusedError

    with pytest.raises(ProposalRefusedError):
        _propose(world, name="ASSOCIATE_OF")


def test_only_an_administrator_of_the_unit_lists_and_decides(world: _World) -> None:
    pid = _propose(world).id
    _made_before_am3(world, pid)
    assert world.client(ALICE).get("/v1/admin/link-types").status_code == 403
    assert world.client(OTHER_ADMIN).get("/v1/admin/link-types").json() == {"proposals": []}
    promote = {"basis": "direct", "reason": "A loader backs it"}
    assert (
        world.client(OTHER_ADMIN)
        .post(f"/v1/admin/link-types/{pid}/promote", json=promote)
        .status_code
        == 404
    )
    assert (
        world.client(ALICE).post(f"/v1/admin/link-types/{pid}/promote", json=promote).status_code
        == 403
    )
    listed = world.client(ADMIN).get("/v1/admin/link-types").json()["proposals"]
    assert [p["id"] for p in listed] == [pid]
    done = world.client(ADMIN).post(f"/v1/admin/link-types/{pid}/promote", json=promote)
    assert done.status_code == 200 and done.json()["status"] == "promoted"


def test_the_administrators_list_holds_no_proposal_that_names_a_dataset(world: _World) -> None:
    """L2.7 (ADR-090 Amendment 4; ADR-143 decision 5 and Amendment 4's strict reading): with Admin's
    Proposed types gone, `/v1/admin/link-types` lists only the proposals that name no dataset. A proposal that names one is decided on its dataset's Model
    tab, whose words are withheld above the reader's clearance, so the administrator's list never
    carries its words. Red with the store's `dataset_id IS NULL` removed."""
    bound = _propose(world).id
    assert world.store.rows[bound].dataset_id is not None
    listed = world.client(ADMIN).get("/v1/admin/link-types").json()["proposals"]
    assert bound not in [p["id"] for p in listed]
    assert PROPOSAL["reason"] not in str(listed)


def test_the_ontology_route_shows_a_promoted_type_and_never_a_proposals_label(
    world: _World,
) -> None:
    pid = _propose(world).id
    _made_before_am3(world, pid)
    before = world.client(BOB).get("/v1/ontology").json()
    assert (
        all("__" not in t["name"] for t in before["edge_types"]) and before["storage_aliases"] == {}
    )
    world.client(ADMIN).post(
        f"/v1/admin/link-types/{pid}/promote", json={"basis": "probabilistic", "reason": "Useful"}
    )
    after = world.client(BOB).get("/v1/ontology").json()
    assert "KNOWN_TO" in [t["name"] for t in after["edge_types"]]
    assert after["overlay_revision"] == 1 and after["version"] == before["version"]
    # The world carries {"niem": 3}, so a route or overlay refresh that empties packs fails.
    assert "packs" in after and after["packs"] == world.ontology.packs


def test_the_cases_own_proposal_routes_are_gone(world: _World) -> None:
    """FC8 part 2 (the conductor's 15:27 answer 1): a new link type is a board submission, so the case's own proposal and its
    withdrawal are paths nothing serves; the case's list of types stays (the board reads it). Red: both answered."""
    made = world.client(ALICE).post("/v1/investigations/inv-1/link-types", json=PROPOSAL)
    assert made.status_code == 405, made.text
    pid = _propose(world).id
    withdrawn = world.client(ALICE).post(f"/v1/investigations/inv-1/link-types/{pid}/withdraw", json={"reason": "x"})
    assert withdrawn.status_code == 404, withdrawn.text
    assert world.store.rows[pid].status.value == "pending"
    assert world.client(BOB).get("/v1/investigations/inv-1/link-types").status_code == 200