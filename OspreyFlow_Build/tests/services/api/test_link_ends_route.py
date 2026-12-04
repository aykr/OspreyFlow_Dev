"""`GET /v1/investigations/{id}/links/{edge_id}/ends` at the route (security batch S5; ruling
R23 of 2 December 2026; ADR-152 decision 11 row X11, proposed): the entity types of one link's
two ends, and nothing else, for the link-type page to choose them
(`apps/pages/server/linkTypes.ts`, batch 2's B2T8 and B2T9).

The access cases (rules 3 and 4; R16), each asked at the route over a working-set store, the
in-memory `FakeWorkingSetStore` here and the real Valkey store in
`test_link_ends_route_store.py`, which runs these same cases:
- a reader who may not open the case is answered as a case that does not exist;
- a link above the reader, or one with an end above the reader, or one whose end has left the
  case, is answered byte for byte as a link that was never in the case: nothing says which;
- the right's refusal (403 `right_required`, `investigate`) comes before the case is looked for;
- a link the reader may see answers exactly its three fields: not the link's own type, its
  ends' ids, names or markings.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from services.api.app import app, get_audit, get_investigations, get_principal, get_working_set
from services.api.investigations import AccessLevel, Investigation, InvestigationNotFoundError
from services.api.working_set.service import WorkingSetService

from schemas.domain import Principal, Subgraph

from .working_set.fakes import FakeGraphPort, FakeWorkingSetStore
from .working_set.test_visible_link import SCHEME, edge, node

READER = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
CLEARED = Principal(id="analyst-2", clearance="SECRET", org_unit="unit-1", roles=["analyst"])
#: Holds no right but reading reports: `investigate` is not theirs.
NO_RIGHT = Principal(id="viewer-1", clearance="SECRET", org_unit="unit-1", roles=["reports_viewer"])
STRANGER = Principal(id="analyst-9", clearance="SECRET", org_unit="unit-1", roles=["analyst"])
#: A reader whose case reads one dataset (ADR-099): cleared for everything seeded, so only the
#: datasets can hide a part from them.
HERE, ELSEWHERE = "ds-harbour", "ds-elsewhere"
SCOPED = Principal(
    id="analyst-3", clearance="SECRET", org_unit="unit-1", roles=["analyst"], datasets=[HERE]
)

FROM, TO, LINK = "person-7f3a", "org-3c9b", "link-quay-9d2e"


class Cases:
    """One case, `case`, which every person may open at Viewer level but `STRANGER`; any other
    id is not a case."""

    def __init__(self, case: str) -> None:
        self.case = case
        self.asked: list[str] = []

    async def get(self, investigation_id: str) -> Investigation:
        if investigation_id != self.case:
            raise InvestigationNotFoundError(investigation_id)
        return Investigation(
            id=self.case,
            name="Harbour inquiry",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
            created_by="alice",
            owning_unit="unit-1",
        )

    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: AccessLevel
    ) -> Investigation:
        self.asked.append(investigation_id)
        if principal.id == STRANGER.id:
            raise InvestigationNotFoundError(investigation_id)
        return await self.get(investigation_id)


class Audit:
    """Keeps what the route records; the case gate records a refusal."""

    def __init__(self) -> None:
        self.records: list[dict[str, object]] = []

    async def record(self, **kwargs: object) -> None:
        self.records.append(kwargs)


async def seed(
    store: Any,
    case: str,
    *,
    source: str | None = "OFFICIAL",
    target: str | None = "OFFICIAL",
    link: str | None = "OFFICIAL",
    elsewhere: str | None = None,
) -> None:
    """A Person linked to an Organisation in `case`. Each of the link and its two ends is
    stored at the classification given, or, at `None`, is not in the case at all."""

    # Each part is in the case's dataset, `HERE`, but the one `elsewhere` names ("source",
    # "target" or "link"), which is in data the case does not read.
    def where(part: str) -> dict[str, list[str]]:
        return {"datasets": [ELSEWHERE if elsewhere == part else HERE]}

    ends = [node(FROM, source).model_copy(update=where("source"))] if source is not None else []
    if target is not None:
        ends.append(node(TO, target).model_copy(update={"type": "Organisation", **where("target")}))
    if ends:
        await store.add_nodes(case, ends)
    if link is not None:
        await store.add_edges(case, [edge(LINK, FROM, TO, link).model_copy(update=where("link"))])


async def answer(
    store: Any, case: str, principal: Principal, *, path_case: str | None = None, link: str = LINK
) -> httpx.Response:
    """The route's answer to `principal` over `store`, driven in the test's own event loop (the
    loop a real store's client was made in)."""
    cases = Cases(case)
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_investigations] = lambda: cases
    app.dependency_overrides[get_audit] = Audit
    app.dependency_overrides[get_working_set] = lambda: WorkingSetService(
        FakeGraphPort(Subgraph(nodes=[], edges=[])), store, SCHEME
    )
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.get(f"/v1/investigations/{path_case or case}/links/{link}/ends")
    finally:
        app.dependency_overrides.clear()


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    """The in-memory store; `test_link_ends_route_store.py` gives the real one by this name."""

    async def fresh(**seeded: Any) -> tuple[FakeWorkingSetStore, str]:
        store = FakeWorkingSetStore()
        await seed(store, "inv-1", **seeded)
        return store, "inv-1"

    yield SimpleNamespace(fresh=fresh)


# The answer to a reader who may see the link.


async def test_a_link_the_reader_may_see_answers_its_ends_types_and_nothing_else(
    world: SimpleNamespace,
) -> None:
    store, case = await world.fresh()
    got = await answer(store, case, READER)
    assert got.status_code == 200, got.text
    assert got.json() == {"link_id": LINK, "from_type": "Person", "to_type": "Organisation"}
    for withheld in (FROM, TO, "ASSOCIATED_WITH", "OFFICIAL"):
        assert withheld not in got.text


async def test_a_reader_cleared_for_a_secret_link_and_ends_is_answered(
    world: SimpleNamespace,
) -> None:
    store, case = await world.fresh(source="SECRET", target="SECRET", link="SECRET")
    got = await answer(store, case, CLEARED)
    assert (got.status_code, got.json()) == (
        200,
        {"link_id": LINK, "from_type": "Person", "to_type": "Organisation"},
    )


# Rule 3: hidden reads as never there.

HIDDEN_AND_ABSENT = [
    pytest.param({"source": "SECRET"}, {"source": None}, id="its-from-end-above-the-reader"),
    pytest.param({"target": "SECRET"}, {"target": None}, id="its-to-end-above-the-reader"),
    pytest.param({"link": "SECRET"}, {"link": None}, id="the-link-above-the-reader"),
]


@pytest.mark.parametrize(("hidden", "absent"), HIDDEN_AND_ABSENT)
async def test_a_hidden_link_answers_byte_for_byte_as_one_never_in_the_case(
    world: SimpleNamespace, hidden: dict[str, Any], absent: dict[str, Any]
) -> None:
    held, case = await world.fresh(**hidden)
    withheld = await answer(held, case, READER)
    never, other = await world.fresh(link=None, source=None, target=None)
    not_there = await answer(never, other, READER)
    assert withheld.status_code == 404, withheld.text
    assert (withheld.status_code, withheld.content, withheld.headers.get("content-length")) == (
        not_there.status_code,
        not_there.content,
        not_there.headers.get("content-length"),
    )
    # The hidden part stored, against the same world with that part never written.
    half, third = await world.fresh(**absent)
    assert (await answer(half, third, READER)).content == withheld.content
    assert FROM not in withheld.text and TO not in withheld.text


ELSEWHERE_AND_ABSENT = [
    pytest.param("source", {"source": None}, id="its-from-end-in-data-the-case-does-not-read"),
    pytest.param("target", {"target": None}, id="its-to-end-in-data-the-case-does-not-read"),
    pytest.param("link", {"link": None}, id="the-link-in-data-the-case-does-not-read"),
]


@pytest.mark.parametrize(("elsewhere", "absent"), ELSEWHERE_AND_ABSENT)
async def test_a_link_or_end_in_data_the_case_does_not_read_answers_as_one_never_there(
    world: SimpleNamespace, elsewhere: str, absent: dict[str, Any]
) -> None:
    """The security batch's review, item 3 (rule 3; ADR-099): the case's datasets are asked as
    well as the marking. A reader cleared for every part, whose case reads `HERE` alone, is
    answered for a part held in `ELSEWHERE` byte for byte as for that part never written. The
    plant: the parts judged by marking alone, and the link is answered."""
    readable, case = await world.fresh()
    got = await answer(readable, case, SCOPED)
    assert (got.status_code, got.json()["to_type"]) == (200, "Organisation")
    held, case = await world.fresh(elsewhere=elsewhere)
    withheld = await answer(held, case, SCOPED)
    never, other = await world.fresh(**absent)
    not_there = await answer(never, other, SCOPED)
    assert withheld.status_code == 404, withheld.text
    assert (withheld.status_code, withheld.content) == (not_there.status_code, not_there.content)


async def test_a_link_the_reader_may_not_see_is_answered_alike_whatever_the_other_parts(
    world: SimpleNamespace,
) -> None:
    """Nothing in the refusal follows which part was hidden: four hidden parts, one answer."""
    bodies = set()
    for hidden in (
        {"source": "SECRET"},
        {"target": "SECRET"},
        {"link": "SECRET"},
        {"source": "SECRET", "target": "SECRET", "link": "SECRET"},
    ):
        store, case = await world.fresh(**hidden)
        got = await answer(store, case, READER)
        bodies.add((got.status_code, got.content))
    assert len(bodies) == 1


# The case's gate and the right.


async def test_a_reader_who_may_not_open_the_case_is_answered_as_a_case_that_does_not_exist(
    world: SimpleNamespace,
) -> None:
    store, case = await world.fresh()
    refused = await answer(store, case, STRANGER)
    nowhere = await answer(store, case, READER, path_case="no-such-case")
    assert refused.status_code == 404
    assert (refused.status_code, refused.content) == (nowhere.status_code, nowhere.content)
    assert "Person" not in refused.text


async def test_without_investigate_the_right_is_refused_before_the_case_is_looked_for(
    world: SimpleNamespace,
) -> None:
    store, case = await world.fresh()
    refused = await answer(store, case, NO_RIGHT)
    assert refused.status_code == 403
    assert refused.json()["detail"] == {"error": "right_required", "right": "investigate"}
    missing = await answer(store, case, NO_RIGHT, path_case="no-such-case")
    assert (missing.status_code, missing.content) == (refused.status_code, refused.content)
