"""*Held rows*' goldens (slice RM6; WP-DS item 3 and Q1, ADR-140 Amendment 25: held rows are the dataset's): the dataset's held
rows, `GET /v1/datasets/{dataset_id}/held-rows` (`services/api/app.py`, `list_held_rows`), a release of one load's rows,
`POST …/ingest/recipes/{recipe_id}/held-rows/release` (`release_held_rows_route`), and a rejection, `POST …/held-rows/reject`
(`reject_held_rows`), with the reader's rights, run in process for the GOV.UK Load data page (`apps/pages/server/heldRows.ts`;
`apps/pages/test/govuk/held-rows.test.ts`).

**What runs for real:** the app and the three routes, their rights (`read_held_rows`, `decide_held_rows`), the dataset's own gate
(`require_studio_dataset`: a reader it does not reach is answered 404, as for a dataset that does not exist), the composite and drawn
dataset refusal (`refuse_loading_a_composite`), the recipe read and its loader role and source clearance (`get_runnable_studio_recipe`,
`require_studio_role(LOADER)`), the release's own steps (the rows named read one by one as the reader, refused if any was already
decided, `released_from_of`, the run ledger started and finished, the decision written for the reader, the audit row), the rejection's
reason check, and **`report_view`**, which withholds every count from a releaser who may not view every marking the load wrote (rule 3).

**What stands in, at the narrowest seam:** `get_principal`, as the reader scoped to the dataset where Load data's reach finds it (their
unit's) and to nothing otherwise; the alert queue's stand-ins for the people and audit (`alert_queue_route.py`); **the held row store**
(`list_authorized` and `get_authorized` filtered by the row's dataset and marking against the reader, as the real store's `WHERE` is;
`decide_for_reader` refusing the whole decision when any row is not there for the reader, and otherwise writing it, so a read after it
answers what it left); the dataset store's composite and kind reads (none is a composite or drawn here); the studio recipe store's
`get_authorized` (each load's published recipe, by the reader's unit); the load itself (`release_held_rows`, the engine: a report of the
rows it was given, its markings the recipe's source marking), the rule gate (`_rule_gate`) and the published recipe's file
(`load_published_recipe`), none of which this page reaches; the drawn watches run after a release (`run_drawn_watches_best_effort`, best
effort and its own concern: none raised); and the run ledger (`test_load_records.Ledger`). Every other dependency the release asks for and
never uses here is answered by an object that fails on any use, so a golden cannot be computed over a stand-in it reaches without saying
so.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "held-routes"
CLOCK_MODULES: tuple[str, ...] = queue.CLOCK_MODULES

#: The dataset the rows were held in, and another of the same unit whose row is never this dataset's.
DATASET = "harbour-extract"
ELSEWHERE = "moorland-extract"
ELSEWHERE_ROW = "held-elsewhere-1"
#: The loads that held rows, each by its recipe: two of the harbour extract's, and one whose recipe writes at SECRET.
LOAD_A, LOAD_B, LOAD_C, LOAD_D = "load-held-a", "load-held-b", "load-held-c", "load-held-d"
RECIPE_A, RECIPE_B, RECIPE_C, RECIPE_D = "recipe-held-a", "recipe-held-b", "recipe-held-c", "recipe-held-d"
#: The held row only the SECRET Author may read: its marking is SECRET.
SECRET_ROW = "held-b-secret"
A_IDS = ["held-a-1", "held-a-2"]
B_IDS = ["held-b-1"]
C_IDS = ["held-c-1"]
D_IDS = ["held-d-1"]
REASON = "Checked with the bank: the payments are a payroll run"

_ENGINEER = ["data_engineer"]
#: This page's readers: id, clearance, roles, and whether Load data's reach finds the dataset for them (their unit's).
_READERS: dict[str, tuple[str, str, list[str], bool]] = {
    # A data engineer: reads, releases (the loader's role) and rejects.
    "held-engineer": ("engineer-held", "OFFICIAL", _ENGINEER, True),
    # The same again, for the withheld world (one reader per world that writes, so each golden file's sequence is its own).
    "held-engineer-2": ("engineer-held-2", "OFFICIAL", _ENGINEER, True),
    # The same, cleared for SECRET: reads the SECRET row too.
    "held-engineer-secret": ("engineer-held-secret", "SECRET", _ENGINEER, True),
    # An analyst given the two held-rows grants (R128: the Analyst role holds neither now): reads and rejects
    # (`decide_held_rows`), and may not release (no loader's role), so the release is the loader role's own refusal.
    "held-no-loader": (
        "analyst-held-no-loader", "OFFICIAL", ["analyst", "right:read_held_rows", "right:decide_held_rows"], True,
    ),
    # A data engineer of another unit: the dataset's gate does not reach them, so every route is a dataset that does not exist.
    "held-other-unit": ("engineer-held-other-unit", "OFFICIAL", _ENGINEER, False),
    # A Rule author, of the unit: no `read_held_rows`.
    "held-no-right": ("writer-held", "OFFICIAL", ["rule_author"], True),
}

ME = Ask(path="/v1/me/rights")
HELD = Ask(path=f"/v1/datasets/{DATASET}/held-rows")


def release(recipe: str, ids: list[str], reason: str | None = None) -> Ask:
    return Ask(path=f"/v1/datasets/{DATASET}/ingest/recipes/{recipe}/held-rows/release", method="POST",
               json={"ids": ids, "reason": reason})  # fmt: skip


def reject(ids: list[str], reason: str | None) -> Ask:
    return Ask(path=f"/v1/datasets/{DATASET}/held-rows/reject", method="POST", json={"ids": ids, "reason": reason})


def goldens() -> list[Golden]:
    page = [ME, HELD]
    return [
        # The page, a release of load A, the page, a rejection of load B, the page: each read after a write answers what the write left.
        Golden("held", "held-engineer", [*page, release(RECIPE_A, A_IDS), *page, reject(B_IDS, REASON), *page]),
        Golden("held", "held-engineer-secret", page),
        # A release whose load wrote at SECRET, by an OFFICIAL engineer: the counts are withheld; then one whose source is SECRET: refused.
        Golden("withheld", "held-engineer-2", [*page, release(RECIPE_C, C_IDS), *page, release(RECIPE_D, D_IDS), *page]),
        # A rejection with no reason: the route's own refusal (the page never sends one; this golden proves the route refuses it too).
        Golden("noreason", "held-engineer", [reject(B_IDS, None), reject(B_IDS, "  ")]),
        # Another dataset's row, through this one: answered as a row that does not exist, nothing decided, with the row beside it too.
        Golden("elsewhere", "held-engineer", [reject([ELSEWHERE_ROW], REASON), reject([*B_IDS, ELSEWHERE_ROW], REASON), *page]),
        Golden("held", "held-no-loader", [*page, release(RECIPE_A, A_IDS), *page, reject(B_IDS, REASON), *page]),
        Golden("refused", "held-other-unit", [*page, release(RECIPE_A, A_IDS), reject(B_IDS, REASON)]),
        Golden("refused", "held-no-right", [*page, release(RECIPE_A, A_IDS), reject(B_IDS, REASON)]),
    ]


# ------------------------------------------------------------------------------------------------ the world

_HELD_AT = datetime(2026, 11, 22, 7, 30, tzinfo=UTC)
#: Each load's file, by the name the person knows it (the store keeps the server's path), and how long after the first it was held.
_LOAD_SOURCES = {LOAD_A: ("harbour-payments.csv", 0), LOAD_B: ("harbour-payments-week-2.csv", 45), LOAD_C: ("moorland-cash.csv", 90),
                 LOAD_D: ("restricted-payments.csv", 120)}  # fmt: skip


def _handling(classification: str) -> Any:
    from schemas.domain import Handling

    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


def _rows() -> list[Any]:
    from schemas.domain import HeldRow

    def held(id_: str, load: str, recipe: str, index: int, row: dict[str, str], marking: str = "OFFICIAL", **more: Any) -> Any:
        source, minutes = _LOAD_SOURCES[load]
        return HeldRow(id=id_, recipe_id=recipe, recipe_version=3, load_id=load,
                       source=f"/var/lib/osprey/ingest/uploaded/{source}", row_index=index, row=row,
                       rule_id="rule-held-structuring", handling=_handling(marking), held_at=_HELD_AT + timedelta(minutes=minutes),
                       **{"reason": "the rule overran its budget", "dataset_id": DATASET, **more})  # fmt: skip

    return [
        held("held-a-1", LOAD_A, RECIPE_A, 11, {"payer": "Jordan Reed", "amount": "9500"}),
        held("held-a-2", LOAD_A, RECIPE_A, 12, {"payer": "Jordan Reed", "amount": "9400"}),
        held("held-b-1", LOAD_B, RECIPE_B, 3, {"payer": "Avery Lane", "amount": "9900"}, reason="the rule could not read the amount"),
        held(SECRET_ROW, LOAD_B, RECIPE_B, 4, {"payer": "A restricted payer", "amount": "9800"}, marking="SECRET",
             reason="the rule could not read the amount"),
        held("held-c-1", LOAD_C, RECIPE_C, 7, {"payer": "Avery Lane", "amount": "9000"}),
        held("held-d-1", LOAD_D, RECIPE_D, 2, {"payer": "Jordan Reed", "amount": "9100"}),
        held(ELSEWHERE_ROW, LOAD_A, RECIPE_A, 13, {"payer": "Another dataset's payer", "amount": "9700"}, dataset_id=ELSEWHERE),
    ]  # fmt: skip


def _may_read(row: Any, principal: Any) -> bool:
    """The real store's marking check, in Python: the row's classification at or below the reader's clearance."""
    return queue._RANK[row.handling.classification] <= queue._RANK[principal.clearance]


class HeldRows:
    """`HeldRowStore`'s reads and its decision, each as the reader: a row of another dataset, or whose marking they may not read, is not
    there for them; a decision naming any such row is refused whole, nothing decided, as the store's one `UPDATE … RETURNING` is."""

    def __init__(self) -> None:
        self.rows = {r.id: r for r in _rows()}

    def _there(self, row: Any, dataset_ids: Sequence[str], principal: Any) -> bool:
        return row is not None and row.dataset_id in dataset_ids and _may_read(row, principal)

    async def list_authorized(self, dataset_ids: Sequence[str], principal: Any, *, status: str = "held") -> list[Any]:
        return [r for r in self.rows.values() if r.status == status and self._there(r, dataset_ids, principal)]

    async def get_authorized(self, held_id: str, dataset_id: str, principal: Any) -> Any:
        from services.api.held_rows import HeldRowNotFoundError

        row = self.rows.get(held_id)
        if not self._there(row, [dataset_id], principal):
            raise HeldRowNotFoundError(held_id)
        return row

    async def decide_for_reader(self, ids: Sequence[str], dataset_id: str, principal: Any, *, status: str, reason: Any) -> list[Any]:
        from services.api.held_rows import HeldRowNotFoundError

        named = list(dict.fromkeys(ids))
        rows = [self.rows.get(i) for i in named]
        if any(not self._there(r, [dataset_id], principal) or r.status != "held" for r in rows):
            raise HeldRowNotFoundError(", ".join(named))
        decided = []
        for row in rows:
            row = row.model_copy(update={"status": status, "decided_by": principal.id, "decided_at": _HELD_AT, "decision_reason": reason})
            self.rows[row.id] = row
            decided.append(row)
        return decided


class Datasets(queue.CaseDatasets):
    """The dataset store's reads the loading refusal asks (`refuse_loading_a_composite`): no dataset here is a composite, and none is
    drawn."""

    async def composites_among(self, dataset_ids: Sequence[str]) -> set[str]:
        return set()

    async def egress_of(self, dataset_ids: Sequence[str]) -> dict[str, Any]:
        return {}


#: Each recipe's source marking: D's source is SECRET, so an OFFICIAL loader may not run it.
_RECIPE_MARKING = {RECIPE_A: "OFFICIAL", RECIPE_B: "OFFICIAL", RECIPE_C: "OFFICIAL", RECIPE_D: "SECRET"}
#: What each recipe's load writes: C's mapping writes one of its links at SECRET, so its counts are withheld from an OFFICIAL releaser.
_REPORT_MARKINGS = {RECIPE_A: ["OFFICIAL"], RECIPE_B: ["OFFICIAL"], RECIPE_C: ["OFFICIAL", "SECRET"], RECIPE_D: ["SECRET"]}


class Recipes:
    """`StudioRecipeStore.get_authorized`: each held load's published recipe, read in the reader's unit."""

    async def get_authorized(self, recipe_id: str, principal: Any) -> Any:
        from services.api.studio_recipes import StudioRecipeNotFoundError

        from tests.services.api.test_load_records import _published_recipe

        if recipe_id not in _RECIPE_MARKING:
            raise StudioRecipeNotFoundError(recipe_id)
        handling = _handling(_RECIPE_MARKING[recipe_id]).model_dump()
        return _published_recipe().model_copy(update={"recipe_id": recipe_id, "git_path": f"recipes/{recipe_id}.yaml",
                                                      "dataset_id": "harbour-extract", "handling": handling})  # fmt: skip


class Unused:
    """A dependency this page's routes ask for and never use here: any use is a stand-in reached without saying so."""

    def __init__(self, name: str) -> None:
        self._name = name

    def __getattr__(self, attribute: str) -> Any:
        raise AssertionError(f"held_routes: {self._name}.{attribute} was used; give it a stand-in that models it")


# ------------------------------------------------------------------------------------------------ the run


async def _release_held_rows(held: Sequence[Any], recipe: Any, principal: Any, **kwargs: Any) -> Any:
    """The engine's load of the released rows: a link per row, its markings the recipe's source marking."""
    from schemas.ingest import LoadReport

    return LoadReport(load_id=kwargs["load_id"], recipe_id=held[0].recipe_id, recipe_version=held[0].recipe_version,
                      rows_read=len(held), nodes_created=len(held), edges_created=len(held),
                      markings=[_handling(m) for m in _REPORT_MARKINGS[held[0].recipe_id]])  # fmt: skip


def _overrides(route: Any, provided: dict[Any, Any]) -> dict[Any, Any]:
    """Every `get_*` dependency under `route` that is not provided, answered by an `Unused` that fails on any use."""
    out: dict[Any, Any] = {}

    import inspect

    def walk(dependant: Any) -> None:
        for sub in dependant.dependencies:
            call = sub.call
            name = getattr(call, "__name__", "")
            # Only an app-state getter (`def get_x(request)`): a dependency with its own checks runs for real.
            reads_state = name.startswith("get_") and list(inspect.signature(call).parameters) == ["request"]
            if reads_state and call not in provided and call not in out:
                out[call] = (lambda n=name: lambda: Unused(n))()
            walk(sub)

    walk(route.dependant)
    return out


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from ontology.handling import load_uk_le_scheme
    from schemas.domain import Principal
    from services.api import app as app_module
    from services.api.app import (
        app,
        get_datasets,
        get_handling_scheme,
        get_held_rows,
        get_principal,
        get_recipe_runs,
        get_studio_recipes,
        get_typology_rules,
    )

    from tests.services.api.test_dataset_held_rows_routes import _WholeDeploymentRules
    from tests.services.api.test_load_records import Ledger

    for name, (id_, clearance, roles, reaches) in _READERS.items():
        # As `get_principal` leaves the reader on a dataset route: scoped to the dataset where Load data's reach finds it (their unit's),
        # and to nothing otherwise, which the dataset's gate answers as a dataset that does not exist.
        unit = "unit-1" if reaches else "unit-2"
        principal = Principal(id=id_, clearance=clearance, org_unit=unit, roles=roles, datasets=[DATASET] if reaches else None)
        monkeypatch.setitem(queue.READERS, name, queue.Reader(principal, {}))

    async def no_rule_gate(*args: Any, **kwargs: Any) -> Any:
        return object()

    async def no_drawn_watch(**kwargs: Any) -> int:
        return 0

    monkeypatch.setattr(app_module, "_rule_gate", no_rule_gate)
    monkeypatch.setattr(app_module, "load_published_recipe", lambda *a, **k: object())
    monkeypatch.setattr(app_module, "run_drawn_watches_best_effort", no_drawn_watch)
    monkeypatch.setattr(app_module, "release_held_rows", _release_held_rows)
    # The release's new load id: fixed, so the same world is the same bytes (it is not a count; the page never draws it).
    monkeypatch.setattr(app_module, "new_id", lambda: "load-released")
    release_route = next(r for r in app.routes if getattr(r, "path", "").endswith("/held-rows/release"))
    out: dict[str, Any] = {}
    for golden in chosen:
        held = HeldRows()
        provided = {get_held_rows: queue._the(held), get_studio_recipes: Recipes, get_recipe_runs: queue._the(Ledger()),
                    get_handling_scheme: load_uk_le_scheme, get_datasets: Datasets,
                    # ADR-140 Amendment 26 (draft), ruling (c): the held rows' rules are the whole deployment's.
                    get_typology_rules: _WholeDeploymentRules}  # fmt: skip
        unused = _overrides(release_route, {**provided, get_principal: None, **_QUEUE_PROVIDED()})
        app.dependency_overrides.update({**unused, **provided})
        # The dataset store last, over the queue's own (which reads a case's datasets and asks nothing of a composite).
        out.update(queue.answer([golden], monkeypatch, ROUTE_ID, extra={get_datasets: Datasets}))
    return out


def _QUEUE_PROVIDED() -> dict[Any, Any]:  # noqa: N802
    """The dependencies `alert_queue_route.answer` stands in for itself (so they are not answered as unused)."""
    from services.api.app import (
        get_alerts_store,
        get_analytics,
        get_audit,
        get_datasets,
        get_graph,
        get_hotlists_store,
        get_identity_admin,
        get_investigations,
        get_principal_names,
        get_working_set,
    )

    return dict.fromkeys((get_investigations, get_graph, get_analytics, get_alerts_store, get_audit, get_principal_names, get_datasets,
                          get_hotlists_store, get_identity_admin, get_working_set))  # fmt: skip
