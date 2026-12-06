"""Admin › People's Filter and order, asked of the Conduit (the conductor's 11:07 ruling, option 1; ADR-152 decision 5: no page filters
after retrieval): `GET /v1/admin/people` takes `name`, `unit`, `role`, `status` and `order=name`, and the identity adapter narrows
its own read of the directory (`find_people`), never the route and never the page.

Each invariant and the test that fails without it (rule 12):
- each filter is the rule `people_matching` states: `test_each_filter_narrows_by_its_own_rule`, `test_the_name_order`;
- the route hands the reader's filters to the adapter and narrows nothing itself: `test_the_route_asks_the_adapter_with_the_filters`;
- every filter is behind the right to manage people, asked before the directory (rule 4):
  `test_each_filter_is_refused_without_manage_people`;
- a filtered answer is never wider than the same reader's unfiltered one, for every filter and pair of filters, and never names a
  person the directory read leaves out: `test_a_filtered_answer_is_never_wider_than_the_readers_own`;
- a value that is not a status or an order is refused, and the directory not asked:
  `test_an_unknown_status_or_order_is_refused_and_nothing_is_asked`;
- the audit records what was asked: `test_the_audit_records_the_filters`.

People are not scoped to the reader's units in 0.7.5 (ADR-145 Amendment 24 point 5: the `identity_admin` port has no query by
unit until 0.7.6), so "never wider than the reader's own" is the whole of what a filter may reveal here.

The Keycloak adapter's own `find_people` is `test_identity_admin.py`'s `test_find_people_narrows_the_realms_own_read`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import itertools
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import app, get_audit, get_identity_admin, get_principal
from services.api.identity_admin import FindsPeople, PeopleQuery, people_matching

from schemas.admin import PersonAccount
from schemas.domain import Principal

ADMIN = Principal(id="admin-1", clearance="OFFICIAL", org_unit="unit-north", roles=["osprey-admin"])
ANALYST = Principal(id="analyst-1", clearance="SECRET", org_unit="unit-north", roles=["analyst"])

PEOPLE = [
    PersonAccount(id="p-zoe", username="zoe.north", name="Zoe North", enabled=True, roles=["analyst"],
                  org_unit="unit-north", clearance="SECRET"),
    PersonAccount(id="p-amir", username="amir.north", name="Amir North", enabled=True, roles=["data_engineer"],
                  org_unit="unit-north", clearance="OFFICIAL", signed_in=False),
    PersonAccount(id="p-ben", username="ben.south", name="Ben South", enabled=False, roles=["analyst"],
                  org_unit="unit-south", clearance="OFFICIAL"),
    PersonAccount(id="p-cy", username="cy.west", name="cy West", enabled=True, roles=["analyst", "role:night-desk"],
                  org_unit="unit-south", must_set_password=True),
    PersonAccount(id="admin-1", username="admin", name="Admin", enabled=True, roles=["osprey-admin"], org_unit="unit-north"),
]  # fmt: skip


def _ids(people: list[PersonAccount]) -> list[str]:
    return [p.id for p in people]


def test_each_filter_narrows_by_its_own_rule() -> None:
    def ids(**kw: Any) -> list[str]:
        return _ids(people_matching(PEOPLE, PeopleQuery(**kw)))

    assert ids() == _ids(PEOPLE), "no filter: the read as it came"
    assert ids(name="NORTH") == ["p-zoe", "p-amir"], "the name, any case"
    assert ids(name=" ben.south ") == ["p-ben"], "or the sign-in name, trimmed"
    assert ids(unit="unit-south") == ["p-ben", "p-cy"], "the unit, exactly"
    assert ids(unit="unit") == [], "never a part of a unit"
    assert ids(role="analyst") == ["p-zoe", "p-ben", "p-cy"], "a role the person holds"
    assert ids(role="role:night-desk") == ["p-cy"], "a custom role by its grant"
    assert ids(status="active") == ["p-zoe", "admin-1"]
    assert ids(status="invited") == ["p-amir", "p-cy"], "not signed in yet, or a password to set"
    assert ids(status="disabled") == ["p-ben"], "disabled, whatever else"
    assert ids(unit="unit-north", status="invited") == ["p-amir"], "filters together"


def test_the_name_order() -> None:
    by_name = people_matching(PEOPLE, PeopleQuery(order="name"))
    assert [p.name for p in by_name] == ["Admin", "Amir North", "Ben South", "cy West", "Zoe North"]
    assert _ids(people_matching(PEOPLE, PeopleQuery(order="name", unit="unit-south"))) == [
        "p-ben",
        "p-cy",
    ]


class _Directory(FindsPeople):
    """The adapter's directory read, standing in for the identity provider; `find_people` is the adapters' own (`FindsPeople`)."""

    def __init__(self) -> None:
        self.asked: list[PeopleQuery | None] = []

    async def list_people(self) -> list[PersonAccount]:
        return list(PEOPLE)

    async def find_people(self, query: PeopleQuery) -> list[PersonAccount]:
        self.asked.append(query)
        return await super().find_people(query)


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.records.append(kwargs)


@pytest.fixture
def world() -> Any:
    directory, audit = _Directory(), _Audit()
    app.dependency_overrides[get_identity_admin] = lambda: directory
    app.dependency_overrides[get_audit] = lambda: audit
    app.dependency_overrides[get_principal] = lambda: ADMIN
    yield TestClient(app), directory, audit
    app.dependency_overrides.clear()


def test_the_route_asks_the_adapter_with_the_filters(world: Any) -> None:
    client, directory, _ = world
    response = client.get(
        "/v1/admin/people",
        params={
            "unit": "unit-north",
            "status": "invited",
            "order": "name",
            "name": "a",
            "role": "data_engineer",
        },
    )
    assert response.status_code == 200
    assert [p["id"] for p in response.json()] == ["p-amir"]
    assert directory.asked == [
        PeopleQuery(
            name="a", unit="unit-north", role="data_engineer", status="invited", order="name"
        )
    ]
    directory.asked.clear()
    assert [p["id"] for p in client.get("/v1/admin/people").json()] == _ids(PEOPLE)
    assert directory.asked == [PeopleQuery()], (
        "no filter: the adapter is asked for everyone it holds"
    )


FILTERS = ["name=north", "unit=unit-north", "role=analyst", "status=active", "order=name"]


@pytest.mark.parametrize("query", FILTERS)
def test_each_filter_is_refused_without_manage_people(world: Any, query: str) -> None:
    client, directory, _ = world
    app.dependency_overrides[get_principal] = lambda: ANALYST
    assert client.get(f"/v1/admin/people?{query}").status_code == 403
    assert directory.asked == [], "the right is asked before the directory"


def test_a_filtered_answer_is_never_wider_than_the_readers_own(world: Any) -> None:
    client, _, _ = world
    own = {p["id"] for p in client.get("/v1/admin/people").json()}
    values = {
        "name": ["north", "zz", "ADMIN"],
        "unit": ["unit-north", "unit-south", "unit-east"],
        "role": ["analyst", "osprey-admin", "role:night-desk", "nobody"],
        "status": ["active", "invited", "disabled"],
    }
    singles = [{k: v} for k, vs in values.items() for v in vs]
    pairs = [
        {a: x, b: y}
        for a, b in itertools.combinations(values, 2)
        for x in values[a]
        for y in values[b]
    ]
    for params in singles + pairs:
        answer = client.get("/v1/admin/people", params=params)
        assert answer.status_code == 200, params
        got = [p["id"] for p in answer.json()]
        assert set(got) <= own, params
        assert len(got) == len(set(got)), ("never a person twice", params)


@pytest.mark.parametrize("query", ["status=sleeping", "status=", "order=unit", "order="])
def test_an_unknown_status_or_order_is_refused_and_nothing_is_asked(world: Any, query: str) -> None:
    client, directory, _ = world
    assert client.get(f"/v1/admin/people?{query}").status_code == 422
    assert directory.asked == []


def test_the_audit_records_the_filters(world: Any) -> None:
    client, _, audit = world
    client.get("/v1/admin/people", params={"unit": "unit-south", "order": "name"})
    (record,) = audit.records
    assert record["action"] == "list_people"
    assert record["resolved_query"] == {"unit": "unit-south", "order": "name"}
    assert record["result_cardinality"] == 2
