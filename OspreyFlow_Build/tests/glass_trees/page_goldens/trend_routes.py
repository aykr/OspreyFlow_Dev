"""The trends routes' goldens (slice GR4d1): `GET /v1/investigations/{id}/trends` (`list_trends`), `GET …/trends/{trend_id}/figures`
(`trend_figures`), `DELETE …/trends/{trend_id}` (`delete_trend`), the case's packs (`GET …/packs`) and adding a trend to one
(`POST …/packs/{pack_id}/items`), all in `services/api/app.py`, run in process for the GOV.UK Trends page (`apps/pages/server/trends.ts`;
`apps/pages/test/govuk/trends.test.ts`).

**What runs for real:** the app and each route, its right (`run_analysis`, or `record_assessment` for a pack), its case dependency (Viewer
to read, **Editor to delete or add**: the 403 for a Viewer and the same 404 for no level as for no case), **the whole of `_trend_figures`**
(`validate_definition`, `to_request`, `_case_event_filter` with its own level check, `name_series`, the marking by the handling scheme),
`mark_outside_case_domains` over the case's domains, the 404 "no such trend in this case", the 409 `limit_exceeded` handler, the add route's
`_build_pack_item` (the trend's figures frozen as the reader), and the audit rows.

**What stands in, at the narrowest seam:** the trend store's storage (`MemoryTrends`: `list_for_case`, `get` and `delete`, as the real
store's SQL answers them); **the analytics port's `trend`** (`Events`), which counts a world's synthetic events **as the reader it is
handed** (an event above their clearance is not counted, as the real adapter's predicate asks), checks the port's own bounds before
counting (`max_periods`, `max_series`: `TrendLimitExceeded`, never a cut), and groups by the requested field; the pack store, the cases,
the names and the audit are `pack_routes`' stand-ins.

**The worlds**, every event and trend synthetic (rule 9), in the case `case-estuary` (`now` is the goldens' fixed 23 November 2026):

* `trends`: three saved trends: "Ferry crossings" (meetings, eight weeks), "Toll payments" (a link type of a domain pack the case does not
  read: `outside_case_domains`), "Calls by caller" (split by a caller field with thirteen values, past the port's twelve series: 409);
  read by an OFFICIAL and a SECRET editor (the SECRET one counts one more meeting, and its marking is SECRET);
* `trends-add`: the official editor adds "Ferry crossings" to the case's one pack; `trends-nopack`: the case holds no pack;
* `trends-delete`: the official editor deletes "Ferry crossings", and the list after it holds two;
* `trends-cite` (FC7, R98: Trends' Add to pack becomes Cite in a dossier): the citing editor reads the case's dossiers (one working:
  "Ferries carry the parcels"; one closed, "Callum throws them himself", which a trend cannot be cited in), saves "Ferry crossings" as
  a result (`POST …/results`, its figures counted by the real
  `get_result_runners` as the reader) and cites it in that dossier (`POST …/dossiers/{dossier}/results`); `trends-nodossier`: the case
  holds no dossier;
* `trends-viewer`: a Viewer of the case, refused the delete for the level (403);
* refusals: a reader of reports alone (no `run_analysis`: 403), the outsider (no level: 404), a trend not in the case (404);
* `quiet`: a case with no trend.
"""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from . import pack_routes as packs_world
from .shapes import Ask, Golden

ROUTE_ID = "trend-routes"
#: Every module on the routes' path that reads the clock: `_trend_figures`' now (`app`), and the pack store's own times.
CLOCK_MODULES: tuple[str, ...] = ("services.api.app", "tests.glass_trees.page_goldens.pack_routes", "services.api.packs")

CASE = packs_world.CASE
QUIET_CASE = packs_world.QUIET_CASE
OTHER_CASE = packs_world.OTHER_CASE
PACK = "pack-trends-target"
MISSING = "trend-that-is-not-there"

READERS: dict[str, packs_world.Reader] = {
    "trend-official": packs_world._reader("trend-reader-official", "OFFICIAL", "editor"),
    "trend-secret": packs_world._reader("trend-reader-secret", "SECRET", "editor"),
    # One editor for each world that writes or holds other packs, so no two files of one reader answer the same request differently.
    "trend-adder": packs_world._reader("trend-reader-adder", "OFFICIAL", "editor"),
    "trend-nopack": packs_world._reader("trend-reader-nopack", "OFFICIAL", "editor"),
    "trend-deleter": packs_world._reader("trend-reader-deleter", "OFFICIAL", "editor"),
    # FC7: one editor citing a trend in a dossier, and one in a case with no dossier.
    "trend-citer": packs_world._reader("trend-reader-citer", "OFFICIAL", "editor"),
    "trend-nodossier": packs_world._reader("trend-reader-nodossier", "OFFICIAL", "editor"),
    # GR4d2: one builder for each write, so each file holds one: a preview, a refused preview, a preview past the bound, a save, and a
    # Viewer's save.
    "trend-builder": packs_world._reader("trend-reader-builder", "OFFICIAL", "editor"),
    "trend-refuser": packs_world._reader("trend-reader-refuser", "OFFICIAL", "editor"),
    "trend-limiter": packs_world._reader("trend-reader-limiter", "OFFICIAL", "editor"),
    "trend-saver": packs_world._reader("trend-reader-saver", "OFFICIAL", "editor"),
    "trend-viewer-2": packs_world._reader("trend-reader-viewer-2", "OFFICIAL", "viewer"),
    "trend-viewer": packs_world._reader("trend-reader-viewer", "OFFICIAL", "viewer"),
    "trend-reports-reader": packs_world._reader("trend-reports-reader", "OFFICIAL", "viewer", roles=("reports_viewer",)),
    "trend-outsider": packs_world._reader("trend-outsider", "OFFICIAL", None),
}

_SAVED = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
#: Each saved trend: its title, the event types it counts, and its split.
TRENDS: dict[str, tuple[str, list[str], str | None]] = {
    "trend-ferry": ("Ferry crossings", ["MET"], None),
    "trend-tolls": ("Toll payments", ["PAID_TOLL"], None),
    "trend-busy": ("Calls by caller", ["CALLED"], "caller"),
}


def _trends(case: str = CASE) -> Ask:
    return Ask(path=f"/v1/investigations/{case}/trends")


def _figures(trend: str, case: str = CASE) -> Ask:
    return Ask(path=f"/v1/investigations/{case}/trends/{trend}/figures")


def _delete(trend: str) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/trends/{trend}", method="DELETE")


PACKS = Ask(path=f"/v1/investigations/{CASE}/packs")
#: FC7: the case's dossiers, for Cite in a dossier, read where a trend's page read the packs.
DOSSIERS = Ask(path=f"/v1/investigations/{CASE}/dossiers")
DOSSIER = "dossier-harbour"
RESULT = "result-cite-1"
SAVE_RESULT = Ask(path=f"/v1/investigations/{CASE}/results", method="POST", json={"kind": "trend", "trend_id": "trend-ferry"})
CITE = Ask(path=f"/v1/investigations/{CASE}/dossiers/{DOSSIER}/results", method="POST",
           json={"result_id": RESULT, "side": "against", "comment": ""})  # fmt: skip
RIGHTS = Ask(path="/v1/me/rights")


def _add(trend: str) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/packs/{PACK}/items", method="POST", json={"kind": "trend", "trend_id": trend})


OPTIONS = Ask(path=f"/v1/investigations/{CASE}/trends/options")


def _definition(title: str, types: list[str], group_by: str | None = None) -> dict[str, Any]:
    """A `TrendDefinitionInput` exactly as the page sends one: every field, in the schema's own names."""
    return {"title": title, "source": "events", "event_types": types, "measure": "count", "measure_field": None, "interval": "week",
            "weeks": 8, "group_by": group_by, "filters": []}  # fmt: skip


#: GR4d2's definitions: meetings and calls split by event type; a link type outside the case's domain models, posted by hand (the
#: route's 422); calls split by their thirteen callers (the port's 409); and meetings by week, saved.
PREVIEW = _definition("Meetings and calls", ["MET", "CALLED"], "event_type")
REFUSED = _definition("Tolls", ["PAID_TOLL"])
LIMITED = _definition("Calls by caller", ["CALLED"], "caller")
SAVED = _definition("Meetings by week", ["MET"])
MADE = "trend-made-1"


def _preview(body: dict[str, Any]) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/trends/preview", method="POST", json=body)


def _save(body: dict[str, Any]) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/trends", method="POST", json=body)


def goldens() -> list[Golden]:
    one = [_figures(t) for t in TRENDS]
    return [
        *(Golden("me", reader, [RIGHTS]) for reader in READERS),
        Golden("trends", "trend-official", [_trends(), *one, DOSSIERS, _figures(MISSING), _trends(OTHER_CASE), _figures("trend-ferry", OTHER_CASE)]),
        Golden("trends", "trend-secret", [_trends(), _figures("trend-ferry"), DOSSIERS, OPTIONS, _preview(PREVIEW)]),
        Golden("trends-cite", "trend-citer", [_trends(), _figures("trend-ferry"), DOSSIERS, SAVE_RESULT, CITE]),
        Golden("trends-nodossier", "trend-nodossier", [_trends(), _figures("trend-ferry"), DOSSIERS]),
        Golden("trends-add", "trend-adder", [_trends(), _figures("trend-ferry"), PACKS, _add("trend-ferry")]),
        Golden("trends-nopack", "trend-nopack", [_trends(), _figures("trend-ferry"), PACKS]),
        Golden("trends-delete", "trend-deleter", [_trends(), _figures("trend-ferry"), DOSSIERS, _delete("trend-ferry"), _trends()]),
        Golden("trends-viewer", "trend-viewer", [_trends(), _figures("trend-ferry"), DOSSIERS, _delete("trend-ferry"), SAVE_RESULT, CITE]),
        Golden("trends", "trend-reports-reader", [_trends(), _figures("trend-ferry"), OPTIONS]),
        Golden("trends", "trend-outsider", [_trends(), _figures("trend-ferry"), OPTIONS]),
        Golden("build", "trend-builder", [_trends(), OPTIONS, _preview(PREVIEW)]),
        Golden("build", "trend-refuser", [OPTIONS, _preview(REFUSED)]),
        Golden("build", "trend-limiter", [OPTIONS, _preview(LIMITED)]),
        Golden("build", "trend-saver", [OPTIONS, _save(SAVED), _trends(), _figures(MADE), DOSSIERS]),
        Golden("build", "trend-viewer-2", [OPTIONS, _save(SAVED)]),
        Golden("quiet", "trend-official", [_trends(QUIET_CASE)]),
    ]  # fmt: skip


# ------------------------------------------------------------------------------------------------ the world


def _ontology() -> Any:
    """Three temporal link types: meetings and calls are core, tolls a domain pack's that the case does not read."""
    from schemas.domain import EdgeTypeDef, OntologySchema, PropertyDef

    def event(name: str, label: str, *properties: PropertyDef) -> EdgeTypeDef:
        return EdgeTypeDef(name=name, label=label, **{"from": ["Person"], "to": ["Person"]}, temporal=True, basis="direct",
                           properties=list(properties))  # fmt: skip

    return OntologySchema(
        version=1,
        entity_types=[],
        edge_types=[
            event("MET", "Met", PropertyDef(name="place", type="string"), PropertyDef(name="duration", type="float")),
            event("PAID_TOLL", "Paid a toll"),
            event("CALLED", "Called", PropertyDef(name="caller", type="string"), PropertyDef(name="duration", type="float")),
        ],
        type_packs={"PAID_TOLL": "fibo"},
    )


class MemoryTrends:
    """The trend store's storage: the world's saved trends, as the real store's SQL answers `list_for_case`, `get` and `delete`."""

    def __init__(self, world: str) -> None:
        from schemas.trends import TrendDefinition

        self.saved: dict[str, Any] = {}
        if world != "quiet":
            for trend_id, (title, types, group_by) in TRENDS.items():
                self.saved[trend_id] = TrendDefinition(id=trend_id, investigation_id=CASE, title=title, event_types=types, weeks=8,
                                                       group_by=group_by, created_by="someone-synthetic", created_at=_SAVED,
                                                       updated_at=_SAVED)  # fmt: skip

    async def list_for_case(self, case_id: str) -> list[Any]:
        return [t for t in self.saved.values() if t.investigation_id == case_id]

    async def get(self, case_id: str, trend_id: str) -> Any:
        found = self.saved.get(trend_id)
        return found if found is not None and found.investigation_id == case_id else None

    async def create(self, case_id: str, defn: Any, by: Any) -> Any:
        """The real store's insert: a new id (fixed for the goldens) and the reader as its maker."""
        from schemas.trends import TrendDefinition

        made = TrendDefinition(**defn.model_dump(), id=MADE, investigation_id=case_id, created_by=by.id, created_at=_SAVED, updated_at=_SAVED)
        self.saved[MADE] = made
        return made

    async def delete(self, case_id: str, trend_id: str) -> bool:
        if await self.get(case_id, trend_id) is None:
            return False
        del self.saved[trend_id]
        return True


#: The world's events: (link type, when, classification, the caller field). Meetings in four weeks, one only a SECRET reader may count;
#: a toll; and calls from thirteen callers.
EVENTS: list[tuple[str, datetime, str, str | None]] = [
    ("MET", datetime(2026, 10, 12, 10, 0, tzinfo=UTC), "OFFICIAL", None),
    ("MET", datetime(2026, 10, 19, 10, 0, tzinfo=UTC), "OFFICIAL", None),
    ("MET", datetime(2026, 10, 20, 10, 0, tzinfo=UTC), "OFFICIAL", None),
    ("MET", datetime(2026, 10, 21, 10, 0, tzinfo=UTC), "SECRET", None),
    ("MET", datetime(2026, 11, 2, 10, 0, tzinfo=UTC), "OFFICIAL", None),
    ("PAID_TOLL", datetime(2026, 10, 26, 10, 0, tzinfo=UTC), "OFFICIAL", None),
    *[("CALLED", datetime(2026, 11, 9, 10, n, tzinfo=UTC), "OFFICIAL", f"caller-{n}") for n in range(1, 14)],
]
_RANK = {"OFFICIAL": 0, "SECRET": 1}


class Events:
    """The analytics port's `trend`, counted as the reader: an event above their clearance is not counted (the real adapter's predicate),
    the bounds checked on what they can see before anything is aggregated, and a refusal never a partial answer (rule 2)."""

    async def trend(self, req: Any, principal: Any) -> Any:
        from ports.analytics import TrendLimitExceeded
        from schemas.analytics import CountedHandling, TrendPoint, TrendResult

        window = req.filter.window
        seen = [e for e in EVENTS if e[0] in req.filter.edge_types and window.valid_from <= e[1] < window.valid_to
                and _RANK[e[2]] <= _RANK[principal.clearance] and req.filter.investigation_scope == CASE]  # fmt: skip

        def week(when: datetime) -> datetime:
            day = when - timedelta(days=when.weekday())
            return datetime(day.year, day.month, day.day, tzinfo=UTC)

        def series(e: tuple[str, datetime, str, str | None]) -> str | None:
            return None if req.group_by is None else (e[0] if req.group_by == "edge_type" else e[3])

        periods = {week(e[1]) for e in seen}
        groups = {series(e) for e in seen} if req.group_by is not None else set()
        if len(periods) > req.max_periods:
            raise TrendLimitExceeded("periods", req.max_periods, len(periods))
        if len(groups) > req.max_series:
            raise TrendLimitExceeded("series", req.max_series, len(groups))
        counted: dict[tuple[datetime, str | None], int] = {}
        for e in seen:
            counted[(week(e[1]), series(e))] = counted.get((week(e[1]), series(e)), 0) + 1
        classifications = sorted({e[2] for e in seen}, key=lambda c: _RANK[c])
        return TrendResult(
            interval=req.interval, measure=req.measure, total=len(seen), events=len(seen),
            points=[TrendPoint(period_start=p, series=s, value=v) for (p, s), v in sorted(counted.items(), key=lambda kv: (kv[0][0], kv[0][1] or ""))],
            series=sorted(s for s in groups if s is not None),
            classifications=classifications,
            handlings=[CountedHandling(**packs_world._handling(c).model_dump()) for c in classifications],
        )  # fmt: skip


class NoRules:
    """The case's typology rules as the reader may read them: none in these worlds (an alert trend's rule values are then the hotlists'
    and monitors' groups alone, as `alert_fields` gives them)."""

    async def list_for_case(self, case_id: str, principal: Any) -> list[Any]:
        return []


# ------------------------------------------------------------------------------------------------ the run


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from fastapi.testclient import TestClient
    from services.api import packs
    from services.api.app import (
        app,
        get_alerts_store,
        get_analytics,
        get_audit,
        get_graph,
        get_handling_scheme,
        get_investigations,
        get_judgements_store,
        get_ontology,
        get_pack_store,
        get_principal,
        get_principal_names,
        get_trend_store,
        get_dossiers,
        get_saved_results,
        get_typology_rules,
        get_working_set,
    )
    from services.api.dossier_service import DossierService
    from services.api.dossiers import Conclusion, InMemoryDossiers, started
    from services.api.saved_result_service import SavedResultService
    from services.api.saved_results import InMemorySavedResults

    from ontology.yardstick import load_phia_yardstick

    scheme = packs_world._scheme()
    out: dict[str, Any] = {}
    for golden in chosen:
        reader = READERS[golden.reader]
        pack_store = packs_world.MemoryPacks({} if golden.world in ("trends-nopack", "quiet") else
                                             {PACK: packs_world.Pack(PACK, "Harbour review", [])})  # fmt: skip
        made = iter(f"item-{golden.world}-made-{n}" for n in range(1, 100))
        monkeypatch.setattr(packs, "new_id", lambda made=made: next(made))
        give = packs_world._giving
        # FC7: the dossiers and saved results, the real services over in-memory stores, ids and times fixed.
        graph = packs_world.NothingCited()
        results = SavedResultService(InMemorySavedResults(), graph, scheme, now=lambda: _SAVED, new_id=lambda: RESULT)
        dossier_store = InMemoryDossiers()
        if golden.world not in ("trends-nodossier", "quiet"):
            asyncio.run(dossier_store.create(CASE, DOSSIER, "trend-reader-official", _SAVED, started("Ferries carry the parcels")))
            closed = started("Callum throws them himself").model_copy(update={
                "status": "not_supported", "conclusion": Conclusion(text="The phone places him elsewhere.", confidence="unlikely")})
            asyncio.run(dossier_store.create(CASE, "dossier-closed", "trend-reader-official", _SAVED, closed))

        async def no_questions(_case: str) -> set[str]:
            return set()

        entries = iter(f"entry-{golden.world}-{n}" for n in range(1, 100))
        dossiers = DossierService(dossier_store, graph, scheme, load_phia_yardstick().labels(), questions=no_questions,
                                  results=results.readable, now=lambda: _SAVED, new_id=lambda entries=entries: next(entries))  # fmt: skip
        app.dependency_overrides.update({
            get_saved_results: give(results),
            get_dossiers: give(dossiers),
            get_principal: give(reader.principal),
            get_investigations: give(packs_world.Cases(reader)),
            get_pack_store: give(pack_store),
            get_graph: give(packs_world.NothingCited()),
            get_analytics: give(Events()),
            get_handling_scheme: give(scheme),
            get_audit: give(packs_world.Audit()),
            get_principal_names: packs_world.Names,
            get_trend_store: give(MemoryTrends(golden.world)),
            get_ontology: give(_ontology()),
            get_working_set: give(None),
            get_typology_rules: give(NoRules()),
            get_alerts_store: packs_world.WorldAlerts,
            get_judgements_store: packs_world.WorldJudgements,
        })  # fmt: skip
        client = TestClient(app)
        answers = [packs_world._answer(ask, client.request(ask.method, ask.path, params=ask.query, json=ask.json,
                                                           headers={"Authorization": "Bearer golden"}))
                   for ask in golden.asks]  # fmt: skip
        out[golden.name] = {
            "route": ROUTE_ID,
            "world": golden.world,
            "reader": golden.reader,
            "clearance": reader.principal.clearance,
            "level": reader.level,
            "written_by": f"python -m scripts.page_goldens --write {ROUTE_ID}",
            "answers": answers,
        }
    return out
