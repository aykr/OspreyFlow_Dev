"""Held rows belong to the dataset (WP-DS item 3 and Q1, approved by the owner on 5 December 2026; ADR-140 Amendment 25):
the rows a check held on a run are read, released and rejected in Load data > the dataset > Runs > the run, by a data
engineer holding the release right, through `/v1/datasets/{dataset_id}/held-rows…`, behind the dataset's own gate and
the routes' own rights, with no case asked. Rules 3 and 4 at each route, as the app runs it (`get_principal` scoping the
reader to the dataset, `require_studio_dataset` answering anyone it does not reach):

- another unit's dataset is answered 404 exactly as a dataset that does not exist
  (`test_another_units_dataset_is_answered_as_a_missing_one`);
- a held row of another dataset of the reader's own unit is not listed, and deciding it is answered as a row that does
  not exist, nothing decided (`test_a_row_of_another_dataset_is_neither_listed_nor_decided`);
- a reader without the route's right is refused 403 `right_required`, before any dataset is looked at
  (`test_no_right_is_refused_403`);
- a row marked above the reader is not listed, the list byte-identical to one that never held it, and deciding it is
  answered as a row that does not exist (`test_a_row_above_the_reader_is_not_listed_and_its_absence_not_detectable`);
- a composite dataset's held rows are not decided, refused by `refuse_loading_a_composite` after the gate
  (`test_composite_schedules.py`).

The held-rows store is this file's double, filtering by dataset, marking and reach as its query does and refusing a
decision on any row it would not list (rule 15); the real store's own filter is exercised live in
`tests/ingest/test_use_it_only.py` (`test_a_held_row_shows_nothing_its_reader_may_not_read`).
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from ontology.handling import load_uk_le_scheme, principal_may_view
from schemas.domain import Handling, HeldRow, Principal
from services.api.app import app
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.held_rows import HeldRowNotFoundError

SCHEME = load_uk_le_scheme()
PEOPLE = {
    name: Principal(id=pid, clearance="OFFICIAL", org_unit=unit, roles=roles)
    for name, pid, unit, roles in (
        ("engineer", "de-1", "unit-1", ["data_engineer"]),
        ("stranger", "de-9", "unit-2", ["data_engineer"]),
        ("viewer", "rv-1", "unit-1", ["reports_viewer"]),
    )
}


def _handling(classification: str = "OFFICIAL") -> Handling:
    return Handling(
        classification=classification,
        handling_code="P",
        owning_unit="unit-1",
        originator="unit-1",
    )


def _held(held_id: str, dataset: str, classification: str = "OFFICIAL") -> HeldRow:
    return HeldRow(
        id=held_id, dataset_id=dataset, recipe_id="r-a", recipe_version=1, load_id=f"load-{dataset}",
        source="/var/lib/osprey/ingest/uploaded/calls.csv", row_index=3, row={"caller": "07700 900001"},
        rule_id="rule-1", reason="the check could not judge it", handling=_handling(classification),
        held_at=datetime(2026, 12, 5, 9, tzinfo=UTC),
    )  # fmt: skip


class _HeldRows:
    """`HeldRowStore` as its queries answer: the rows of the asked dataset alone, at a marking the reader may read and
    in their reach; a decision on any id it would not list is refused whole (`HeldRowNotFoundError`), nothing
    decided."""

    def __init__(self, rows: Sequence[HeldRow]) -> None:
        self.rows = {r.id: r for r in rows}
        self.decided: list[str] = []

    def _readable(
        self, row: HeldRow, dataset_ids: Sequence[str], reader: Principal
    ) -> bool:
        reach = reader.datasets is None or row.dataset_id in reader.datasets
        return (
            row.dataset_id in dataset_ids
            and reach
            and principal_may_view(row.handling, reader, SCHEME)
        )

    async def list_authorized(
        self, dataset_ids: Sequence[str], principal: Principal, *, status: str = "held"
    ) -> list[HeldRow]:
        return [
            r
            for r in self.rows.values()
            if r.status == status and self._readable(r, dataset_ids, principal)
        ]

    async def get_authorized(
        self, held_id: str, dataset_id: str, principal: Principal
    ) -> HeldRow:
        row = self.rows.get(held_id)
        if row is None or not self._readable(row, [dataset_id], principal):
            raise HeldRowNotFoundError(held_id)
        return row

    async def decide_for_reader(
        self,
        held_ids: Sequence[str],
        dataset_id: str,
        principal: Principal,
        *,
        status: str,
        reason: str | None,
    ) -> list[HeldRow]:
        found = [self.rows.get(i) for i in held_ids]
        if any(
            r is None
            or r.status != "held"
            or not self._readable(r, [dataset_id], principal)
            for r in found
        ):
            raise HeldRowNotFoundError(", ".join(held_ids))
        decided = []
        for row in found:
            assert row is not None
            self.rows[row.id] = row.model_copy(
                update={"status": status, "decided_by": principal.id}
            )
            self.decided.append(row.id)
            decided.append(self.rows[row.id])
        return decided


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]

    def resolve(self, token: str) -> Principal:
        return PEOPLE[token]


class _NoCases:
    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return []


class _Audit:
    async def record(self, **kwargs: Any) -> None:
        return None


class _WholeDeploymentRules:
    """`TypologyRuleStore.rule_cases` for rules of the whole deployment, which every reviewer is
    told of (ADR-140 Amendment 26, draft, ruling (c)); a case rule's row is withheld from a reviewer
    who may not open its case, proven live in `test_dataset_load_rule_gate_live.py`."""

    async def rule_cases(self, rule_ids: Sequence[str]) -> dict[str, str | None]:
        return dict.fromkeys(rule_ids)


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    for d, unit in (("ds-a", "unit-1"), ("ds-c", "unit-1"), ("ds-s", "unit-2")):
        datasets.add(Dataset(id=d, name=d, owning_unit=unit, created_at=datetime(2026, 1, 1, tzinfo=UTC),
                             created_by="s"))  # fmt: skip
    held = _HeldRows([
        _held("h-a", "ds-a"), _held("h-a-secret", "ds-a", "SECRET"), _held("h-c", "ds-c"), _held("h-s", "ds-s"),
    ])  # fmt: skip
    state = {"principal_resolver": _Resolver(), "investigations": _NoCases(), "datasets": datasets,
             "held_rows": held, "audit": _Audit(), "handling_scheme": SCHEME,
             "typology_rules": _WholeDeploymentRules()}  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    yield SimpleNamespace(client=TestClient(app), held=held)


def _as(person: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {person}"}


def _list(world: SimpleNamespace, dataset: str, person: str = "engineer") -> Any:
    return world.client.get(f"/v1/datasets/{dataset}/held-rows", headers=_as(person))


def _reject(
    world: SimpleNamespace, dataset: str, ids: list[str], person: str = "engineer"
) -> Any:
    return world.client.post(f"/v1/datasets/{dataset}/held-rows/reject", headers=_as(person),
                             json={"ids": ids, "reason": "not ours"})  # fmt: skip


def test_the_dataset_lists_its_own_held_rows_and_needs_no_case(
    world: SimpleNamespace,
) -> None:
    listed = _list(world, "ds-a")
    assert listed.status_code == 200, listed.text
    assert [r["id"] for r in listed.json()] == ["h-a"]
    assert all(
        r["dataset_id"] == "ds-a" and "investigation_id" not in r for r in listed.json()
    )
    done = _reject(world, "ds-a", ["h-a"])
    assert done.status_code == 200 and done.json()[0]["status"] == "rejected"
    assert world.held.decided == ["h-a"]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/v1/datasets/{d}/held-rows"),
        ("POST", "/v1/datasets/{d}/held-rows/reject"),
        ("POST", "/v1/datasets/{d}/ingest/recipes/r-a/held-rows/release"),
    ],
)
def test_another_units_dataset_is_answered_as_a_missing_one(
    world: SimpleNamespace, method: str, path: str
) -> None:
    body = {"ids": ["h-a"], "reason": "x"}
    theirs = world.client.request(
        method, path.format(d="ds-a"), headers=_as("stranger"), json=body
    )
    missing = world.client.request(
        method, path.format(d="no-such"), headers=_as("stranger"), json=body
    )
    assert theirs.status_code == 404, theirs.text
    assert (theirs.status_code, theirs.json()) == (missing.status_code, missing.json())
    assert world.held.decided == []


def test_a_row_of_another_dataset_is_neither_listed_nor_decided(
    world: SimpleNamespace,
) -> None:
    """`ds-c` is the engineer's unit's too, and reached: its row is still not `ds-a`'s, so it is not listed there and
    rejecting it through `ds-a` is answered as a row that does not exist."""
    assert "h-c" not in [r["id"] for r in _list(world, "ds-a").json()]
    theirs = _reject(world, "ds-a", ["h-c"])
    missing = _reject(world, "ds-a", ["no-such-row"])
    assert theirs.status_code == 404
    assert (theirs.status_code, theirs.json()) == (missing.status_code, missing.json())
    with_ours = _reject(world, "ds-a", ["h-a", "h-c"])
    assert with_ours.status_code == 404 and world.held.decided == [], (
        "refused whole, nothing decided"
    )


@pytest.mark.parametrize(
    ("method", "path", "right"),
    [
        ("GET", "/v1/datasets/ds-a/held-rows", "read_held_rows"),
        ("POST", "/v1/datasets/ds-a/held-rows/reject", "decide_held_rows"),
        (
            "POST",
            "/v1/datasets/ds-a/ingest/recipes/r-a/held-rows/release",
            "decide_held_rows",
        ),
    ],
)
def test_no_right_is_refused_403(
    world: SimpleNamespace, method: str, path: str, right: str
) -> None:
    answer = world.client.request(
        method, path, headers=_as("viewer"), json={"ids": ["h-a"], "reason": "x"}
    )
    assert answer.status_code == 403, answer.text
    assert answer.json()["detail"] == {"error": "right_required", "right": right}
    assert world.held.decided == []


def test_a_row_above_the_reader_is_not_listed_and_its_absence_not_detectable(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 3: the SECRET row of `ds-a` is not listed for an OFFICIAL engineer, and the list is byte-identical to one
    from a store that never held it; rejecting it is answered as a row that does not exist."""
    shown = _list(world, "ds-a")
    never = _HeldRows([r for r in world.held.rows.values() if r.id != "h-a-secret"])
    monkeypatch.setattr(app.state, "held_rows", never, raising=False)
    assert _list(world, "ds-a").content == shown.content
    monkeypatch.setattr(app.state, "held_rows", world.held, raising=False)
    above = _reject(world, "ds-a", ["h-a-secret"])
    missing = _reject(world, "ds-a", ["no-such-row"])
    assert (above.status_code, above.json()) == (missing.status_code, missing.json()) == (
        404, {"error": "held_row_not_found"},
    )  # fmt: skip
    assert world.held.decided == []


def test_no_held_rows_route_remains_under_a_case() -> None:
    from fastapi.routing import APIRoute

    under_a_case = [
        r.path for r in app.routes
        if isinstance(r, APIRoute) and r.path.startswith("/v1/investigations/") and "held-rows" in r.path
    ]  # fmt: skip
    assert under_a_case == []
