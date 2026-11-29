"""SE4c: the Admin dataset routes check the administrator's unit (the owner's ruling A-O-A4 of
28 November 2026; rules 3, 4, 12 and 15). The real app, `require_right` and the routes run; the
stores are stand-ins that hold what the real ones hold.

Four routes (and, from round 2, a fifth: `/authors`, the owner's send-back of 29 November)
checked only `administer_system`, so an administrator of one unit could change, or read the cases
or the Authors of, another unit's dataset. Their neighbours, the dry run and Admin's Delete, answered
another unit's administrator as for a dataset that does not exist (ADR-143 Amendment 5).

What a mistake would do, and the case that catches it:

- one of the five changing, or reading, another unit's dataset: `test_another_units_dataset_is_
  untouched_and_unread`, for each route, on the real call site;
- the refusal telling a dataset of another unit from a missing one, by status, body, or by the
  order of the checks (a composite's 409, or a not-yet-live dataset's 409, before the unit is
  asked): `test_the_refusal_is_the_one_a_missing_dataset_gets` and
  `test_the_unit_is_asked_before_any_other_refusal`;
- the check refusing an administrator of the dataset's own unit, or a route not run at all:
  `test_an_administrator_of_the_datasets_own_unit_is_still_answered`;
- the check removed from a route and these cases staying green:
  `test_the_checks_fail_with_the_unit_check_removed`, red with the helper every route calls
  replaced by one that only asks that the dataset exists, in the shape the routes call it.

Every other `/v1/admin/datasets/…` route, and whether it checks the unit, is listed in
`OTHER_ROUTES` and held by `test_the_other_dataset_routes_are_the_ones_listed`.
"""

from __future__ import annotations

import json
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api import app as app_module
from services.api.app import app
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.investigations import AccessLevel, Investigation

from ontology.handling import load_uk_le_scheme
from ports.graph import DatasetFootprint
from schemas.admin import PersonAccount
from schemas.dataset_model import HomeCase
from schemas.domain import Principal

T0 = datetime(2026, 1, 1, tzinfo=UTC)

#: Unit A's administrators (and one of unit B's, and one with no unit), as the resolver finds them.
PEOPLE = {
    "admin_a": Principal(
        id="adm-a", clearance="SECRET", org_unit="unit-a", roles=["osprey-admin"]
    ),
    "admin_b": Principal(
        id="adm-b", clearance="SECRET", org_unit="unit-b", roles=["osprey-admin"]
    ),
    "admin_none": Principal(
        id="adm-n", clearance="SECRET", org_unit="", roles=["osprey-admin"]
    ),
}
PERSONS = {"adm-a", "adm-b", "adm-n", "per-2"}

#: A name and a case that only unit B's dataset holds: nothing of them may reach unit A's answer.
SECRET_NAMES = (
    "Custody suites of unit B", "Op Heron of unit B", "case-b-open", "case-b-home",
    "Name of adm-b", "adm-b",
)  # fmt: skip


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]


class _Names:
    async def people(self, ids: Any) -> set[str] | None:
        return {i for i in ids if i in PERSONS}

    async def display_names(self, ids: Any) -> dict[str, str]:
        return {i: f"Name of {i}" for i in ids if i in PERSONS}


class _Directory:
    async def list_people(self) -> list[PersonAccount]:
        return [
            PersonAccount(id=i, username=i, name=i, enabled=True, roles=[])
            for i in sorted(PERSONS)
        ]


class _Cases:
    """Cases and their grants, as the real store holds them; a note of every read of them."""

    def __init__(self) -> None:
        self.made: dict[str, Investigation] = {}
        self.grants: dict[str, dict[str, AccessLevel]] = {}
        self.asked: list[str] = []

    def seed(
        self, case_id: str, name: str, unit: str, grants: dict[str, AccessLevel]
    ) -> None:
        self.made[case_id] = Investigation(
            id=case_id, name=name, created_at=T0, created_by="seed", owning_unit=unit
        )
        self.grants[case_id] = dict(grants)

    async def admin_states(self, ids: Sequence[str]) -> dict[str, tuple[str, bool]]:
        self.asked.append("admin_states")
        return {i: (self.made[i].name, False) for i in ids if i in self.made}

    async def list_grants(self, case_id: str) -> dict[str, AccessLevel]:
        self.asked.append("list_grants")
        return dict(self.grants.get(case_id, {}))

    async def replace_authors(
        self, case_id: str, owners: Sequence[str], *, by: Any, audit: Any
    ) -> list[str]:
        before = sorted(
            a for a, lvl in self.grants[case_id].items() if lvl == AccessLevel.AUTHOR
        )
        self.grants[case_id] = {o: AccessLevel.AUTHOR for o in owners}
        await audit("the-transaction", before)
        return before


class _Graph:
    """The graph store's footprint read: numbers per dataset, and a note of what it was asked."""

    def __init__(self) -> None:
        self.asked: list[list[str]] = []

    async def dataset_footprints(
        self, dataset_ids: Sequence[str], principal: Principal
    ) -> dict[str, DatasetFootprint]:
        self.asked.append(list(dataset_ids))
        return {d: DatasetFootprint(nodes=3, edges=2) for d in dataset_ids}


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.entries.append(kwargs)


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    # Unit A's `ds-a` is live (a home case); unit B's `ds-b` is live too, and unit B holds a
    # composite and a dataset not yet live, to tell a refusal from a 409.
    for ds_id, name, unit in (
        ("ds-a", "Prison records", "unit-a"),
        ("ds-b", "Custody suites of unit B", "unit-b"),
        ("ds-b-new", "Not live yet of unit B", "unit-b"),
    ):
        datasets.add(
            Dataset(
                id=ds_id, name=name, owning_unit=unit, created_at=T0, created_by="seed"
            )
        )
    datasets.add(
        Dataset(id="cmp-b", name="Both of unit B", owning_unit="unit-b", created_at=T0,
                created_by="seed", kind="composite", members=["ds-b"])
    )  # fmt: skip
    cases, graph, audit = _Cases(), _Graph(), _Audit()
    cases.seed(
        "case-a-home", "Prison records home", "unit-a", {"adm-a": AccessLevel.AUTHOR}
    )
    cases.seed("case-b-home", "Custody home", "unit-b", {"adm-b": AccessLevel.AUTHOR})
    cases.seed(
        "case-b-open", "Op Heron of unit B", "unit-b", {"adm-b": AccessLevel.AUTHOR}
    )
    datasets.cases["case-a-home"] = ["ds-a"]
    datasets.cases["case-b-home"] = ["ds-b"]
    datasets.cases["case-b-open"] = ["ds-b"]
    datasets.homes["ds-a"] = HomeCase(
        dataset_id="ds-a", investigation_id="case-a-home", made_at=T0, made_by="seed"
    )
    datasets.homes["ds-b"] = HomeCase(
        dataset_id="ds-b", investigation_id="case-b-home", made_at=T0, made_by="seed"
    )
    state = {
        "principal_resolver": _Resolver(), "investigations": cases, "datasets": datasets,
        "graph": graph, "audit": audit, "principal_names": _Names(),
        "identity_admin": _Directory(), "handling_scheme": load_uk_le_scheme(),
    }  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    yield SimpleNamespace(
        client=TestClient(app), datasets=datasets, cases=cases, graph=graph, audit=audit
    )


@dataclass(frozen=True)
class Route:
    name: str
    method: str
    suffix: str
    body: dict[str, Any] | None
    audited: bool = True


#: The four routes this slice is about, each with a body the route would accept.
FOUR = [
    Route("egress", "PUT", "egress", {"egress": "any"}),
    Route("promotion-policy", "PUT", "promotion-policy",
          {"promotion_policy": "second_person_reviews"}),
    Route("owners", "PUT", "owners", {"people": ["per-2"]}),
    Route("cases", "GET", "cases", None),
]  # fmt: skip
#: Round 2: the owner folded `/authors` in (RULINGS.md, 29 November 2026): the same fault, an
#: administrator of another unit was told the dataset's Authors, by account and name. It writes
#: nothing, so it audits nothing (`audited=False`).
AUTHORS = Route("authors", "GET", "authors", None, audited=False)
ROUTES = [*FOUR, AUTHORS]
ALL = pytest.mark.parametrize("route", ROUTES, ids=[r.name for r in ROUTES])


def _call(world: SimpleNamespace, person: str, route: Route, dataset: str) -> Any:
    return world.client.request(
        route.method,
        f"/v1/admin/datasets/{dataset}/{route.suffix}",
        json=route.body,
        headers={"Authorization": f"Bearer {person}"},
    )


def _state(world: SimpleNamespace) -> str:
    """Everything a refused route must leave as it was."""
    return json.dumps(
        {
            "datasets": {k: v.model_dump(mode="json") for k, v in world.datasets.datasets.items()},
            "grants": world.cases.grants,
        },
        default=str, sort_keys=True,
    )  # fmt: skip


def _leaks(
    world: SimpleNamespace, person: str, route: Route, dataset: str
) -> list[str]:
    """What an administrator of another unit managed against `dataset`: the reasons the answer is
    not 'no such dataset', the dataset changed, anything read, or anything audited. Empty is right."""
    before, asked_before = _state(world), len(world.cases.asked)
    answer = _call(world, person, route, dataset)
    missing = _call(world, person, route, "no-such-dataset")
    found: list[str] = []
    if answer.status_code != 404:
        found.append(f"status {answer.status_code}, not 404")
    if (answer.status_code, answer.json()) != (missing.status_code, missing.json()):
        found.append("the answer differs from a missing dataset's")
    if _state(world) != before:
        found.append("the dataset was changed")
    if len(world.cases.asked) != asked_before or world.graph.asked:
        found.append("a case or a count was read")
    if world.audit.entries:
        found.append("an entry was audited")
    found += [f"{s!r} in the answer" for s in SECRET_NAMES if s in answer.text]
    return found


@ALL
@pytest.mark.parametrize("person", ["admin_a", "admin_none"])
def test_another_units_dataset_is_untouched_and_unread(
    world: SimpleNamespace, route: Route, person: str
) -> None:
    """The finding, at the real call site: an administrator of unit A (or of no unit) on unit B's
    dataset. It is red on main, where the change is made or the cases are listed."""
    assert _leaks(world, person, route, "ds-b") == []


@ALL
def test_the_refusal_is_the_one_a_missing_dataset_gets(
    world: SimpleNamespace, route: Route
) -> None:
    """Rule 3: its existence is not told. Same status, same body, word for word."""
    other = _call(world, "admin_a", route, "ds-b")
    missing = _call(world, "admin_a", route, "no-such-dataset")
    assert other.status_code == missing.status_code == 404, other.text
    assert (
        other.json()
        == missing.json()
        == {
            "error": "dataset_not_found",
            "detail": "There is no such dataset.",
        }
    )
    assert other.text == missing.text


@pytest.mark.parametrize(
    ("route_name", "dataset"),
    [("promotion-policy", "cmp-b"), ("owners", "ds-b-new")],
    ids=["a composite of another unit", "a dataset of another unit that is not live"],
)
def test_the_unit_is_asked_before_any_other_refusal(
    world: SimpleNamespace, route_name: str, dataset: str
) -> None:
    """A composite is refused 409 `composite_read_only` and a dataset not live 409 for want of an
    owner. Asked of another unit's administrator, either would tell that the dataset exists."""
    route = next(r for r in FOUR if r.name == route_name)
    assert _leaks(world, "admin_a", route, dataset) == []
    # The same refusals still stand for the unit's own administrator, so the order is what is tested.
    own = _call(world, "admin_b", route, dataset)
    assert own.status_code == 409, own.text


@ALL
def test_an_administrator_of_the_datasets_own_unit_is_still_answered(
    world: SimpleNamespace, route: Route
) -> None:
    """Not a blanket refusal: the administrator of the dataset's own unit is answered, and the
    change is made and audited as before."""
    answer = _call(world, "admin_a", route, "ds-a")
    assert answer.status_code == 200, answer.text
    assert answer.json().get("dataset_id", answer.json().get("id")) == "ds-a"
    if route.audited:
        assert [e["action"] for e in world.audit.entries]
    if (
        route is AUTHORS
    ):  # the own unit's administrator is still told the Authors, by name
        assert [p["id"] for p in answer.json()["people"]] == ["adm-a"]


def test_the_own_units_changes_are_made(world: SimpleNamespace) -> None:
    egress, policy, owners = FOUR[0], FOUR[1], FOUR[2]
    assert _call(world, "admin_a", egress, "ds-a").json()["egress"] == "any"
    assert world.datasets.datasets["ds-a"].egress == "any"
    assert _call(world, "admin_a", policy, "ds-a").json()["promotion_policy"] == (
        "second_person_reviews"
    )
    assert _call(world, "admin_a", owners, "ds-a").status_code == 200
    assert set(world.cases.grants["case-a-home"]) == {"per-2"}
    # And each unit's administrator reaches their own, not the other's.
    assert _call(world, "admin_b", egress, "ds-b").status_code == 200
    assert _call(world, "admin_b", egress, "ds-a").status_code == 404


async def _exists_only(datasets: Any, dataset_id: str, principal: Any) -> Any:
    """The helper as it would be with the unit check removed: the dataset need only exist (and not
    be a layer), as `_admin_dataset_of` answers, called as the routes call it."""
    return await app_module._admin_dataset_of(datasets, dataset_id)


@ALL
def test_the_checks_fail_with_the_unit_check_removed(
    world: SimpleNamespace, route: Route, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15, red for the reason it claims: with the unit check taken out of the helper every
    route calls, the case that passes above reports the dataset changed or read. Without this, the
    cases could not have failed for the missing check, only for another cause."""
    assert _leaks(world, "admin_a", route, "ds-b") == []
    monkeypatch.setattr(app_module, "_admin_dataset_of_own_unit", _exists_only)
    found = _leaks(world, "admin_a", route, "ds-b")
    assert found, f"{route.name} gave no sign of the unit check being gone"
    assert "status 200, not 404" in found


def test_the_neighbours_use_the_same_helper(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """One rule, not two: the dry run and Admin's Delete ask the unit through the same helper, so
    taking it out is seen on them too (`test_admin_dataset_cases.py` holds their own cases)."""
    path = "/v1/admin/datasets/ds-b/cases/case-b-open/delete/dry-run"
    headers = {"Authorization": "Bearer admin_a"}
    assert world.client.post(path, headers=headers).status_code == 404
    monkeypatch.setattr(app_module, "_admin_dataset_of_own_unit", _exists_only)
    assert world.client.post(path, headers=headers).status_code != 404


#: Every other `/v1/admin/datasets/…` route of the Conduit (SE4c's brief, point 3), as found on
#: main on 28 November 2026, and whether it asks the unit. Fixed here, not fixed by this slice:
#: a route without the check is a question for the conductor.
OTHER_ROUTES = {
    # (method, path template): (where, asks the dataset's unit?)
    ("GET", "/v1/admin/datasets"): ("services/api/app.py admin_datasets_route", False),
    ("POST", "/v1/admin/datasets/{dataset_id}/cases/{investigation_id}/{action}/dry-run"): (
        "services/api/app.py layer_action_dry_run_route", True,
    ),
    ("POST", "/v1/admin/datasets/{dataset_id}/cases/{investigation_id}/delete"): (
        "services/api/app.py admin_delete_removed_case_layer", True,
    ),
}  # fmt: skip


def test_the_other_dataset_routes_are_the_ones_listed() -> None:
    """A new `/v1/admin/datasets/…` route is not added unlisted: this fails until it is named
    above with whether it asks the unit (rule 12)."""
    found = {
        (m, r.path)
        for r in app.routes
        if r.path.startswith("/v1/admin/datasets")  # type: ignore[attr-defined]
        for m in getattr(r, "methods", ())
        if m != "HEAD"
    }
    checked = {
        (r.method, f"/v1/admin/datasets/{{dataset_id}}/{r.suffix}") for r in ROUTES
    }
    assert found == checked | set(OTHER_ROUTES)
