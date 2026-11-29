"""SE9m rows 7 and 8 (ADR-010 Amendment 3, proposed in `process/lanes/v062/SE9m_ADR.diff`): the analytics routes,
read by an OFFICIAL reader over a real DuckDB store, never count, bucket or name an event by an end the reader cannot
see.

The routes add only the case gate (`app._case_event_filter`); the fix is in the Vault, so these cases ask the
routes' own answers, over the real adapter, seeded through the conformance suite's one seam for an end's handling
(`tests.conformance.registry.with_ends`, by way of the DuckDB factory). They are red on main because that seam can
carry nothing yet (see its docstring), which is the leak.

- Row 7 (built to the conductor's recommendation, for the owner's word): `source_id` and `target_id` stay allowed as
  histogram keys, and the Vault's answer is safe for every reader, so the route answers a corpus with a hidden end
  exactly as one without it (`test_the_histogram_route_names_no_hidden_end_as_a_bucket`). If the owner rules that
  the keys are refused instead, this case becomes the refusal's, in words.
- Row 8: the workspace map's `HotspotHistogram` sends a `cross-filter` with a `target_id` dimension
  (`apps/workspace/src/map/HotspotHistogram.tsx`); its body here is that request's, checked against the component's
  own source, and the reader is given no bucket, so no bar, for a `Location` they cannot see.
- Row 6 at the routes: a hidden end named in the filter (`node_ids`, `value_filters`) answers each of the five
  routes with the same status and body as a node that does not exist.
"""

from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_analytics,
    get_audit,
    get_investigations,
    get_principal,
    get_working_set,
)
from ulid import ULID

from schemas.analytics import EventRecord
from schemas.domain import Handling, Principal
from tests.conformance.registry import ANALYTICS_PORT_ADAPTERS

from .test_analytics_case_routes import _Audit, _WorkingSet
from .test_link_events import _Cases

READER = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
CASE = "inv-1"
SECRET_DEPOT = "depot-secret"
NO_SUCH_DEPOT = "depot-nowhere"
T0 = datetime(2026, 4, 2, 9, tzinfo=UTC)


def _handling(classification: str) -> Handling:
    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


ENDS: dict[str, Handling | None] = {SECRET_DEPOT: _handling("SECRET")}


def _delivery(hours: int, source: str, target: str, edge_id: str, lat: float = 51.5, lon: float = -0.12) -> EventRecord:
    return EventRecord(
        event_id=str(ULID()), edge_id=edge_id, edge_type="DELIVERED_TO", source_id=source, target_id=target,
        occurred_at=T0 + timedelta(hours=hours), lat=lat, lon=lon, properties={"item": "pallet"},
        investigation_scope=CASE, handling=_handling("OFFICIAL"),
    )  # fmt: skip


VISIBLE = [
    _delivery(0, "van-1", "depot-official", "e-1"),
    _delivery(1, "van-2", "depot-official", "e-2"),
]


def _to_secret_depot(*, as_source: bool = False) -> EventRecord:
    """An OFFICIAL delivery whose depot is SECRET in the graph store: earlier than any, at a point of its own."""
    source, target = (SECRET_DEPOT, "van-1") if as_source else ("van-1", SECRET_DEPOT)
    return _delivery(-5, source, target, "e-hidden", lat=51.43, lon=-0.03)


def _duckdb() -> Any:
    (factory,) = [f for f in ANALYTICS_PORT_ADAPTERS if f.label == "analytics_duckdb"]
    return factory


class _Client:
    """The Conduit over a real DuckDB analytics store holding `events`, the ends' handling given through the seam."""

    def __init__(self, events: list[EventRecord]) -> None:
        self._loop = asyncio.new_event_loop()
        self._context = _duckdb().context(events, ends=ENDS)
        adapter = self._loop.run_until_complete(self._context.__aenter__())
        app.dependency_overrides[get_principal] = lambda: READER
        app.dependency_overrides[get_analytics] = lambda: adapter
        app.dependency_overrides[get_audit] = lambda: _Audit()
        app.dependency_overrides[get_investigations] = lambda: _Cases({CASE})
        app.dependency_overrides[get_working_set] = lambda: _WorkingSet()
        self.http = TestClient(app)

    def close(self) -> None:
        app.dependency_overrides.clear()
        self._loop.run_until_complete(self._context.__aexit__(None, None, None))
        self._loop.close()

    def post(self, route: str, body: dict[str, Any]) -> tuple[int, Any]:
        response = self.http.post(route, json=body)
        return response.status_code, response.json()


def _answer(events: list[EventRecord], route: str, body: dict[str, Any]) -> tuple[int, Any]:
    client = _Client(events)
    try:
        return client.post(route, body)
    finally:
        client.close()


@pytest.mark.parametrize("field", ["source_id", "target_id"])
def test_the_histogram_route_names_no_hidden_end_as_a_bucket(field: str) -> None:
    """`POST /v1/analytics/histogram` takes a caller-chosen `field`. On `target_id` the SECRET depot is the target;
    on `source_id` it is the source. Red on main: a bucket labelled with the SECRET depot's id, and a total of 3."""
    body = {"filter": {"investigation_scope": CASE}, "bucketing": "categorical", "field": field}
    hidden = _to_secret_depot(as_source=field == "source_id")
    without = _answer(VISIBLE, "/v1/analytics/histogram", body)
    with_it = _answer([*VISIBLE, hidden], "/v1/analytics/histogram", body)
    assert without[0] == 200, without
    assert SECRET_DEPOT not in {b["label"] for b in with_it[1]["buckets"]}
    assert with_it == without


#: The panel's own dimension, as `HotspotHistogram.tsx` declares it (`TARGET_ID_DIMENSION`); checked against the
#: component's source below, so a change to the panel's request is a change to this case.
HOTSPOT_DIMENSION = {"name": "target_id", "bucketing": "categorical", "field": "target_id"}
_HOTSPOT_TSX = (
    Path(__file__).resolve().parents[4] / "OspreyFlow_Core" / "apps" / "workspace" / "src" / "map" / "HotspotHistogram.tsx"
)


def _hotspot_body(location_edge_types: list[str]) -> dict[str, Any]:
    """What the panel sends with no timeline window and no cells (`buildEventFilter(scope, null, null, null)` and
    the panel's own `edge_types`)."""
    return {
        "filter": {"investigation_scope": CASE, "window": None, "node_ids": [], "edge_types": location_edge_types},
        "dimensions": [HOTSPOT_DIMENSION],
    }


def test_the_hotspot_panels_dimension_is_the_one_this_case_sends() -> None:
    source = _HOTSPOT_TSX.read_text(encoding="utf-8")
    declared = re.search(r"const TARGET_ID_DIMENSION = \{(.*?)\};", source, re.S)
    assert declared, "HotspotHistogram.tsx no longer declares TARGET_ID_DIMENSION: re-read the panel's request"
    pairs = dict(re.findall(r'(\w+): "([^"]+)"', declared.group(1)))
    assert pairs == HOTSPOT_DIMENSION
    assert "fetchCrossFilter(" in source and "dimensions: [TARGET_ID_DIMENSION]" in source


def test_the_hotspot_panels_request_draws_no_bar_for_a_hidden_location() -> None:
    """Row 8: the reader cannot see the `Location` node `depot-secret`. The panel's request is answered with no
    bucket for it (`rankTargetIdBuckets` draws one bar per bucket), and as for a case without that delivery."""
    body = _hotspot_body(["DELIVERED_TO"])
    without = _answer(VISIBLE, "/v1/analytics/cross-filter", body)
    with_it = _answer([*VISIBLE, _to_secret_depot()], "/v1/analytics/cross-filter", body)
    assert without[0] == 200, without
    assert SECRET_DEPOT not in {b["label"] for b in with_it[1]["target_id"]["buckets"]}
    assert with_it == without


_ROUTE_BODIES: dict[str, dict[str, Any]] = {
    "/v1/analytics/histogram": {"bucketing": "categorical", "field": "target_id"},
    "/v1/analytics/cross-filter": {"dimensions": [HOTSPOT_DIMENSION]},
    "/v1/analytics/first-seen": {},
    "/v1/analytics/geobins": {"precision": 10},
    "/v1/analytics/sightings": {},
}


@pytest.mark.parametrize("naming", ["node_ids", "value_filters"])
@pytest.mark.parametrize("route", sorted(_ROUTE_BODIES))
def test_a_hidden_end_named_in_the_filter_answers_each_route_as_a_missing_one(
    route: str, naming: str
) -> None:
    """Row 2's oracle and row 6's status, at the routes: the same status code and the same body for the SECRET
    depot as for a depot no store holds. Red on main: the SECRET depot's delivery is counted, so its total is above
    zero."""
    events = [*VISIBLE, _to_secret_depot()]

    def body(node: str) -> dict[str, Any]:
        named = {"node_ids": [node]} if naming == "node_ids" else {"value_filters": {"target_id": [node]}}
        return {"filter": {"investigation_scope": CASE, **named}, **_ROUTE_BODIES[route]}

    hidden = _answer(events, route, body(SECRET_DEPOT))
    missing = _answer(events, route, body(NO_SUCH_DEPOT))
    assert missing[0] == 200, missing
    assert hidden == missing
