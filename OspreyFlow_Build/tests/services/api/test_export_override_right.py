"""Every export route that takes an override asks for `export_override` for it (SE4b; the owner's
ruling of 28 November 2026, R-O4 (a)).

**The finding.** `Right.EXPORT_OVERRIDE` was declared and read by nothing. Both export routes asked
only for `Right.EXPORT`, so a holder of `export` alone could send a justification and an originator
reference and export an item that asks its originator first: the very step the right exists to gate
(the Admin role catalogue says: "Export an item that asks its originator first, with a reason").

**The routes** (found by reading `services/api` for the two override fields, `justification` and
`originator_reference`, on a request that reaches an export gate; `OVERRIDE_ROUTES` pins them, and
`test_the_override_routes_are_the_routes_that_take_the_fields` reads the request models so a third
route taking the fields fails here until it is added):

- `submit_export_route`: `POST /v1/investigations/{id}/export` (`ExportRequest`);
- `export_pack_route`: `POST /v1/investigations/{id}/packs/{pack}/export` (`PackExportRequest`).

**What each case proves**, through the test client over the real routes, the real gate, the real
ledger store over a pool that refuses what Postgres refuses, and a pack store holding a real item
that asks its originator first:

1. an `export` holder without `export_override` who sends a justification and an originator
   reference (or either alone) is refused, 403 `right_required` naming `export_override`, with a
   sentence in words, and nothing is exported: no ledger row, no audit row, no artefact, and none
   of what was sent is given back;
2. the refusal does not depend on whether the item asks its originator: sending an override at all
   is the attempt;
3. an `export` holder without the right who sends no override is unchanged: an item that asks its
   originator first is still answered `override_required` (422), an item that does not still
   exports, with no justification recorded as given;
4. a holder of both rights overrides exactly as before: 200, one ledger row saying a justification
   and an originator reference were given, and no content of either in it;
5. **rule 15, the planted faults at the real call site:** the check is removed from one route's own
   function (its body is compiled again with the call to the check a no-op), and that route's case
   goes red (the override is accepted, a row is written) while the other route's stays green.
"""

from __future__ import annotations

import dataclasses
import types
from collections.abc import Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from schemas.domain import Principal
from schemas.rights import Right, rights_for
from tests.services.api.test_export_ledger_completeness import (
    CASE,
    PACK,
    SECRET,
    FakePool,
    _Audit,
    _handling,
    _Names,
    _NoAlerts,
    _NoGraph,
    _scheme,
    _store,
    _walk,
    _WorkingSet,
)

NOW = datetime(2026, 11, 28, 9, 0, tzinfo=UTC)

#: The name the check is called by at each route's own call site (the planted faults below find it
#: in the route's code, so they are planted where the real call is).
CHECK = "refuse_override_without_the_right"

#: Holds `export` and nothing else: the person the finding is about.
EXPORT_ONLY = Principal(id="exporter-1", clearance="OFFICIAL", org_unit="unit-1",
                        roles=["right:export"])  # fmt: skip
#: The Analyst role holds both rights, as the role catalogue says.
BOTH = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])

JUSTIFICATION = f"cleared by telephone {SECRET}"
REFERENCE = f"ref {SECRET}"


def _asks_its_originator() -> Any:
    """A handling whose sanitisation code asks the originator first (S2, in the UK scheme)."""
    return _handling().model_copy(update={"sanitisation_code": "S2"})


class _Packs:
    """A pack with one note that rests on the handling given: the real `readable_version` shape."""

    def __init__(self, blocking: bool) -> None:
        self.blocking = blocking

    async def get(self, case_id: str, pack_id: str) -> Any:
        from schemas.packs import ReportPack

        return ReportPack(id=PACK, investigation_id=CASE, title="Pack", created_by="ed",
                          created_at=NOW, updated_at=NOW)  # fmt: skip

    async def readable_version(self, pack_id: str, principal: Principal, scheme: Any) -> Any:
        from services.api.packs import PackVersion, StoredPackItem

        item = StoredPackItem(
            id="i1", kind="note", marking="OFFICIAL", added_by="ed", added_at=NOW,
            note="a note",
            handlings=[_asks_its_originator() if self.blocking else _handling()],
        )  # fmt: skip
        return PackVersion(pack_id=PACK, version=2, published_at=NOW, published_by="ed",
                           items=[item]), [item], False  # fmt: skip


@dataclasses.dataclass(frozen=True)
class Route:
    name: str
    path: str
    request_model: str

    def body(self, *, blocking: bool, justification: str | None, reference: str | None) -> Any:
        body: dict[str, Any] = {}
        if justification is not None:
            body["justification"] = justification
        if reference is not None:
            body["originator_reference"] = reference
        if self.name == "submit_export_route":
            handling = _asks_its_originator() if blocking else _handling()
            body |= {
                "artefact_kind": "subgraph",
                "resolution_threshold": 0.5,
                "items": [{"id": "e1", "kind": "edge", "label": "an edge",
                           "handling": handling.model_dump(mode="json")}],
            }  # fmt: skip
        return body

    def stores(self, blocking: bool) -> dict[str, Any]:
        config = SimpleNamespace(export_manifest_policy="disclose")
        stores: dict[str, Any] = {"get_handling_scheme": _scheme(), "get_config": config,
                                  "get_graph": _NoGraph()}  # fmt: skip
        if self.name == "submit_export_route":
            stores["get_judgements_store"] = object()
        else:
            stores |= {"get_pack_store": _Packs(blocking), "get_alerts_store": _NoAlerts(),
                       "get_analytics": object(), "get_principal_names": _Names()}  # fmt: skip
        return stores


OVERRIDE_ROUTES: dict[str, Route] = {
    "submit_export_route": Route("submit_export_route", f"/v1/investigations/{CASE}/export",
                                 "ExportRequest"),
    "export_pack_route": Route("export_pack_route",
                               f"/v1/investigations/{CASE}/packs/{PACK}/export",
                               "PackExportRequest"),
}  # fmt: skip


@dataclasses.dataclass
class Run:
    pool: FakePool
    audit: _Audit
    response: Any

    @property
    def rows(self) -> list[dict[str, Any]]:
        return self.pool.rows


def _route_of(app: Any, name: str) -> APIRoute:
    (route,) = [r for r in app.routes if isinstance(r, APIRoute) and r.endpoint.__name__ == name]
    return route


def _call(
    route: Route,
    who: Principal,
    *,
    blocking: bool = False,
    justification: str | None = None,
    reference: str | None = None,
    check_removed: bool = False,
) -> Run:
    """One request to the real route as `who`, the routes' stores replaced by stand-ins that refuse
    what the real ones refuse (`FakePool`) and the case opened at Editor, which is not the question
    here. With `check_removed`, this one route's own function is compiled again with a call to the
    check that does nothing: the planted fault, at the route's real call site."""
    from services.api import app as app_module
    from services.api.investigations import Investigation

    pool = FakePool()
    audit = _Audit()
    stores = {"get_export_ledger": _store(pool), "get_audit": audit,
              "get_working_set": _WorkingSet(False), **route.stores(blocking)}  # fmt: skip
    app = app_module.app
    target = _route_of(app, route.name)
    investigation = Investigation(id=CASE, name="Case", created_at=NOW, created_by="alice",
                                  owning_unit="unit-1", domains=[])  # fmt: skip
    original = target.dependant.call
    try:
        app.dependency_overrides[app_module.get_principal] = lambda: who
        for sub in _walk(target.dependant):
            call = sub.call
            if hasattr(call, "required_level"):
                app.dependency_overrides[call] = lambda: investigation
            elif (getattr(call, "__name__", "").startswith("get_")
                  and call is not app_module.get_principal):  # fmt: skip
                app.dependency_overrides[call] = (lambda s: lambda: s)(
                    stores.get(call.__name__, object())
                )  # fmt: skip
        if check_removed:
            assert CHECK in original.__code__.co_names, (
                f"{route.name} does not call {CHECK}: there is no call site to plant a fault at"
            )
            planted_globals = {**original.__globals__, CHECK: lambda *a, **k: None}
            target.dependant.call = types.FunctionType(
                original.__code__, planted_globals, original.__name__, original.__defaults__,
                original.__closure__,
            )  # fmt: skip
        client = TestClient(app, raise_server_exceptions=False)
        response = client.post(
            route.path,
            json=route.body(blocking=blocking, justification=justification, reference=reference),
            headers={"Authorization": "Bearer x"},
        )  # fmt: skip
    finally:
        target.dependant.call = original
        app.dependency_overrides.clear()
    return Run(pool, audit, response)


ROUTES = pytest.mark.parametrize("name", sorted(OVERRIDE_ROUTES))
SENT = pytest.mark.parametrize(
    "justification, reference",
    [(JUSTIFICATION, REFERENCE), (JUSTIFICATION, None), (None, REFERENCE)],
    ids=["both fields", "justification alone", "originator reference alone"],
)


def _assert_refused_in_words_and_nothing_exported(run: Run) -> None:
    response = run.response
    assert response.status_code == 403, response.text[:300]
    detail = response.json()["detail"]
    assert detail["error"] == "right_required"
    assert detail["right"] == Right.EXPORT_OVERRIDE.value
    words = detail["message"]
    assert isinstance(words, str) and len(words.split()) >= 8, "the refusal is a sentence"
    assert "export override" in words.lower()
    assert "nothing was exported" in words.lower()
    assert run.rows == [], "a refused override wrote a ledger row"
    assert run.audit.rows == [], "a refused override was recorded as an export"
    for artefact in ("mark", "ledger_entry_id", "manifest", "items"):
        assert artefact not in response.json(), f"the refusal carries the artefact's {artefact}"
    assert SECRET not in response.text, "the refusal gives back what it was sent"


# --- 1 and 2: the refusal -------------------------------------------------------------------------


def test_the_two_principals_hold_what_the_cases_say() -> None:
    """The cases mean what they say: one holds `export` alone, the other both."""
    assert rights_for(EXPORT_ONLY.roles) == {Right.EXPORT}
    assert {Right.EXPORT, Right.EXPORT_OVERRIDE} <= rights_for(BOTH.roles)


@ROUTES
@SENT
@pytest.mark.parametrize("blocking", [True, False], ids=["item asks originator", "item does not"])
def test_an_export_holder_without_the_override_right_is_refused_in_words(
    name: str, justification: str | None, reference: str | None, blocking: bool
) -> None:
    run = _call(OVERRIDE_ROUTES[name], EXPORT_ONLY, blocking=blocking,
                justification=justification, reference=reference)  # fmt: skip
    _assert_refused_in_words_and_nothing_exported(run)


# --- 3: unchanged for an export with no override --------------------------------------------------


@ROUTES
def test_an_export_holder_with_no_override_still_exports_what_asks_for_none(name: str) -> None:
    run = _call(OVERRIDE_ROUTES[name], EXPORT_ONLY)
    assert run.response.status_code == 200, run.response.text[:300]
    (row,) = run.rows
    assert row["principal_id"] == EXPORT_ONLY.id
    assert row["justification_given"] is False
    assert row["originator_reference_given"] is False


@ROUTES
def test_an_export_holder_with_no_override_is_still_told_an_override_is_needed(name: str) -> None:
    """Unchanged: the item that asks its originator first is answered `override_required`, not the
    new refusal (which is for sending an override, not for lacking one)."""
    run = _call(OVERRIDE_ROUTES[name], EXPORT_ONLY, blocking=True)
    assert run.response.status_code == 422, run.response.text[:300]
    assert run.response.json()["error"] == "override_required"
    assert run.rows == []


@ROUTES
@pytest.mark.parametrize("empty", ["", None], ids=["empty string", "absent"])
def test_empty_override_fields_are_no_attempt(name: str, empty: str | None) -> None:
    """What the gate would read as not given (an empty field a form sends) is not an attempt, so a
    holder of `export` alone is not refused for it. The attempt is exactly what the gate reads as
    given, never narrower (a field the gate counts as given must be asked for)."""
    run = _call(OVERRIDE_ROUTES[name], EXPORT_ONLY, justification=empty, reference=empty)
    assert run.response.status_code == 200, run.response.text[:300]
    (row,) = run.rows
    assert row["justification_given"] is False


@ROUTES
def test_a_blank_but_not_empty_field_is_an_attempt(name: str) -> None:
    """The gate counts " " as given (it tests truthiness), so the right is asked for it too: a
    check that stripped first would let a whitespace override through."""
    run = _call(OVERRIDE_ROUTES[name], EXPORT_ONLY, blocking=True, justification=" ",
                reference=" ")  # fmt: skip
    assert run.response.status_code == 403, run.response.text[:300]
    assert run.rows == []


# --- 4: a holder of both overrides exactly as before ----------------------------------------------


@ROUTES
def test_a_holder_of_both_rights_overrides_as_before(name: str) -> None:
    run = _call(OVERRIDE_ROUTES[name], BOTH, blocking=True, justification=JUSTIFICATION,
                reference=REFERENCE)  # fmt: skip
    assert run.response.status_code == 200, run.response.text[:300]
    (row,) = run.rows
    assert row["principal_id"] == BOTH.id
    assert row["justification_given"] is True
    assert row["originator_reference_given"] is True
    assert SECRET not in repr(row), "an override's content reached the ledger row"
    assert run.audit.rows, "the export is recorded"


@ROUTES
def test_a_holder_of_both_with_half_an_override_is_told_what_is_missing_as_before(
    name: str,
) -> None:
    run = _call(OVERRIDE_ROUTES[name], BOTH, blocking=True, justification=JUSTIFICATION)
    assert run.response.status_code == 422, run.response.text[:300]
    assert run.response.json()["error"] == "override_required"
    assert run.rows == []


# --- 5: rule 15, the planted faults ---------------------------------------------------------------


@ROUTES
def test_the_refusal_is_green_with_the_check_in_place(name: str) -> None:
    """The control for the planted faults: the same request, the check not removed, is refused."""
    run = _call(OVERRIDE_ROUTES[name], EXPORT_ONLY, blocking=True, justification=JUSTIFICATION,
                reference=REFERENCE)  # fmt: skip
    assert run.response.status_code == 403


@ROUTES
def test_with_the_check_removed_from_this_route_its_case_goes_red(name: str) -> None:
    """The planted fault: the call to the check is a no-op in this one route's own function. The
    override is then accepted and a row written, so the refusal case above would fail for it."""
    mine = _call(OVERRIDE_ROUTES[name], EXPORT_ONLY, blocking=True, justification=JUSTIFICATION,
                 reference=REFERENCE, check_removed=True)  # fmt: skip
    assert mine.response.status_code == 200, "the planted fault was not reached"
    assert len(mine.rows) == 1, "the planted fault exported nothing, so it proves nothing"
    with pytest.raises(AssertionError):
        _assert_refused_in_words_and_nothing_exported(mine)
    # The other route is untouched by this plant: its own check still refuses.
    (other,) = [r for n, r in OVERRIDE_ROUTES.items() if n != name]
    untouched = _call(other, EXPORT_ONLY, blocking=True, justification=JUSTIFICATION,
                      reference=REFERENCE)  # fmt: skip
    _assert_refused_in_words_and_nothing_exported(untouched)


# --- the routes are the routes that take the fields -----------------------------------------------


def _request_models_with_the_override_fields() -> Iterator[str]:
    from pydantic import BaseModel
    from services.api import app as app_module

    for route in app_module.app.routes:
        if not isinstance(route, APIRoute):
            continue
        for param in route.dependant.body_params:
            model = param.field_info.annotation
            fields = {"justification", "originator_reference"}
            if (isinstance(model, type) and issubclass(model, BaseModel)
                    and fields <= set(model.model_fields)):  # fmt: skip
                yield route.endpoint.__name__


def test_the_override_routes_are_the_routes_that_take_the_fields() -> None:
    """A route whose request takes both override fields is one of `OVERRIDE_ROUTES`, and each of
    those calls the check. A new route that takes the fields fails here until it asks for the right
    (rule 12: the sentence 'every export route that takes an override asks for it' names this)."""
    from services.api import app as app_module

    found = set(_request_models_with_the_override_fields())
    assert found == set(OVERRIDE_ROUTES), (
        f"routes taking the override fields: {sorted(found)}; "
        f"covered by this file: {sorted(OVERRIDE_ROUTES)}"
    )
    for name in OVERRIDE_ROUTES:
        endpoint = _route_of(app_module.app, name).endpoint
        assert CHECK in endpoint.__code__.co_names, f"{name} does not call {CHECK}"
