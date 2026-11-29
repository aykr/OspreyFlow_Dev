"""IS4f: the held-rows routes for a row held because its "use it only" item was not found (ADR-152
X4; ADR-140 Amendment 22 item 6, answer 19). Release re-runs the row against the version it was
held under **as the held run's own principal** (the owner's O4 (a), 29 November 2026), never as the
releasing person.

The release route runs as the app runs it (`release_held_rows_route`), its load run for real
(`load_with_rules` over `HiddenGraph`, whose `find_node` filters by the principal as the store's
does: rule 15), with the held-rows store, the run ledger and the identity resolver stood in for.
The store's own filter is exercised live (`test_a_held_row_shows_nothing_its_reader_may_not_read`,
against Postgres).

What a mistake would do, and the case that catches it:

- a release that closes the hold without running the row:
  `test_a_release_after_the_item_was_loaded_writes_the_row_and_closes_the_hold`;
- the re-run made as the releaser, whose clearance finds an item the run's could not:
  `test_a_release_finding_an_item_only_the_releaser_may_see_holds_the_row_again`;
- a row still not found closed as released, or held twice:
  `test_a_release_with_the_item_still_missing_holds_the_row_again_in_words`;
- a release falling back to the releaser when the run's principal cannot be resolved, or is not
  on record: `test_a_release_whose_run_cannot_be_resolved_is_refused_and_loads_nothing`,
  `test_a_release_whose_run_is_not_on_record_is_refused`;
- rule holds and use-it-only holds released together, one of them by the other's path:
  `test_rule_holds_and_use_it_only_holds_are_released_separately`;
- release or reject without `decide_held_rows`, or release without the Loader role:
  `test_release_and_reject_need_the_right_and_release_the_loader_role`;
- the held-rows list filtered after the query, so a row above the reader is counted or shown
  (rule 3): `test_a_held_row_shows_nothing_its_reader_may_not_read` (live).

Synthetic suppliers and their contacts only."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException
from fastapi.routing import APIRoute
from services.api import app as app_module
from services.api.held_rows import HeldRowNotFoundError
from services.api.rule_holds import ReleaseRefused
from services.ingest.engine import USE_IT_ONLY_RULE_ID

from ontology.handling import principal_may_view
from schemas.domain import HeldRow, Principal
from schemas.ingest import StudioRecipeDraft, StudioRecipeStatus
from schemas.rights import Right
from tests.ingest.recipe_test_support import (  # noqa: F401 (the autouse fixture)
    local_staging,
)
from tests.ingest.test_use_it_only import (
    CASE,
    LOADER,
    OFFICIAL,
    ONTOLOGY,
    SCHEME,
    HeldStore,
    HiddenGraph,
    _load,
    _recipe,
    _row,
    _seed,
)

from .test_load_records import Ledger

REVIEWER = Principal(id="reviewer-1", clearance="OFFICIAL", org_unit="unit-1")
TALL_REVIEWER = Principal(id="reviewer-2", clearance="SECRET", org_unit="unit-1")


class Runs(Ledger):
    """The run ledger, with whom each load's run ran as."""

    def __init__(self, run_as: dict[str, str]) -> None:
        super().__init__()
        self.run_as = run_as

    async def run_as_of_load(self, load_id: str) -> str | None:
        return self.run_as.get(load_id)

    async def fail(self, run_id: str, **kwargs: Any) -> None:
        self.failed.append(run_id)


class Held:
    """The held-rows store's reads and decisions, filtered by marking as its query filters."""

    def __init__(self, rows: list[HeldRow]) -> None:
        self.rows = {r.id: r for r in rows}

    async def get_authorized(self, held_id: str, case: str, principal: Principal) -> HeldRow:
        row = self.rows.get(held_id)
        if (
            row is None
            or row.investigation_id != case
            or not principal_may_view(row.handling, principal, SCHEME)
        ):
            raise HeldRowNotFoundError(held_id)
        return row

    async def decide_for_reader(self, ids: Any, case: str, principal: Principal, *,
                                status: str, reason: str | None) -> list[HeldRow]:  # fmt: skip
        decided = []
        for held_id in ids:
            row = await self.get_authorized(held_id, case, principal)
            if row.status != "held":
                raise HeldRowNotFoundError(held_id)
            self.rows[held_id] = row.model_copy(
                update={"status": status, "decided_by": principal.id, "decision_reason": reason}
            )
            decided.append(self.rows[held_id])
        return decided


class Owners:
    """Token Exchange as the resolver gives it: each identity resolved afresh, or refused."""

    def __init__(self, people: dict[str, Principal]) -> None:
        self.people = people
        self.asked: list[str] = []

    async def resolve_for_owner_detailed(self, owner_id: str) -> Principal:
        from principal_auth import PrincipalExchangeRefused

        self.asked.append(owner_id)
        if owner_id not in self.people:
            raise PrincipalExchangeRefused(f"{owner_id!r} is not known")
        return self.people[owner_id]


def _draft() -> StudioRecipeDraft:
    recipe = _recipe()
    return StudioRecipeDraft(
        recipe_id=recipe.id,
        version=recipe.version,
        status=StudioRecipeStatus.PUBLISHED,
        label="Supplier contacts",
        connector_profile="generic-csv",
        source_location="supplier_contacts.csv",
        handling=OFFICIAL,
        legal_basis="Test",
        owning_unit="unit-1",
        created_by="author-o",
        created_at=datetime(2026, 1, 1, tzinfo=UTC),
        row_template=recipe.row_template,
        git_path="recipes/supplier-contacts.yaml",
    )


async def _held_by_a_run(graph: HiddenGraph) -> list[HeldRow]:
    """LOADER's run over a supplier no node holds: one row held, as the engine holds it."""
    store = HeldStore()
    await _load(graph, [_row("SUP-0042")], held=store, load_id="load-1")
    return store.rows


async def _release(
    monkeypatch: pytest.MonkeyPatch,
    graph: HiddenGraph,
    held: Held,
    releaser: Principal,
    *,
    runs: Runs | None = None,
    owners: Owners | None = None,
) -> Any:
    async def no_rules(*args: Any, **kwargs: Any) -> None:
        return None

    async def no_watches(**kwargs: Any) -> int:
        return 0

    monkeypatch.setattr(app_module, "_rule_gate", no_rules)
    monkeypatch.setattr(app_module, "run_drawn_watches_best_effort", no_watches)
    monkeypatch.setattr(app_module, "load_published_recipe", lambda *a, **k: _recipe())
    return await app_module.release_held_rows_route(
        investigation=SimpleNamespace(id=CASE),  # type: ignore[arg-type]
        recipe=_draft(),
        principal=releaser,
        body=SimpleNamespace(ids=list(held.rows), reason="try again"),  # type: ignore[arg-type]
        graph=graph, ontology=ONTOLOGY, analytics=None, media=None,  # type: ignore[arg-type]
        repo_root=None, audit=_Audit(), valkey=None,  # type: ignore[arg-type]
        handling_scheme=SCHEME, alerts_store=None,  # type: ignore[arg-type]
        principal_resolver=owners or Owners({LOADER.id: LOADER}),  # type: ignore[arg-type]
        typology_rules=None, held_rows=held, screening_lists=None,  # type: ignore[arg-type]
        compute=None, kyc_expiries=None, patterns_store=None,  # type: ignore[arg-type]
        recipe_runs=runs or Runs({"load-1": LOADER.id}),  # type: ignore[arg-type]
        board_items=None, datasets=None, investigations=None,  # type: ignore[arg-type]
    )  # fmt: skip


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.entries.append(kwargs)


def _people(graph: HiddenGraph) -> list[str]:
    return [n.properties["family_name"] for n in graph.committed_nodes if n.type == "Person"]


async def test_a_release_after_the_item_was_loaded_writes_the_row_and_closes_the_hold(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    graph = HiddenGraph(ONTOLOGY)
    held = Held(await _held_by_a_run(graph))
    supplier = await _seed(graph, "SUP-0042")
    runs = Runs({"load-1": LOADER.id})
    owners = Owners({LOADER.id: LOADER})

    answer = await _release(monkeypatch, graph, held, REVIEWER, runs=runs, owners=owners)

    assert _people(graph) == ["Ashdown"], "the row was run again and written"
    (edge,) = graph.committed_edges
    assert edge.target == supplier
    (row,) = held.rows.values()
    assert (row.status, row.decided_by) == ("released", REVIEWER.id)
    assert owners.asked == [LOADER.id], "run again as the held run's own principal"
    assert runs.started[-1]["run_as"] == LOADER.id and runs.started[-1]["trigger"] == "release"
    assert answer.release_notes == [] and answer.nodes_created == 1


async def test_a_release_with_the_item_still_missing_holds_the_row_again_in_words(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    graph = HiddenGraph(ONTOLOGY)
    held = Held(await _held_by_a_run(graph))

    answer = await _release(monkeypatch, graph, held, REVIEWER)

    assert _people(graph) == [] and graph.committed_edges == []
    (row,) = held.rows.values()
    assert row.status == "held", "still held, not closed and not held a second time"
    assert answer.release_notes == [
        "Row 0 is still held: no Organisation with org_ref AAA-#### was found; this pipeline "
        "uses it only. It was run again as the run that held it, and nothing was written."
    ]
    assert answer.rows_held == 0, "no new hold: the row already held stays so"


async def test_a_release_finding_an_item_only_the_releaser_may_see_holds_the_row_again(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """O4 (a): the SECRET releaser could find the SECRET supplier; the OFFICIAL run that held the
    row could not, and it is as that run that the row is run again. The words are a miss's."""
    graph = HiddenGraph(ONTOLOGY)
    held = Held(await _held_by_a_run(graph))
    await _seed(graph, "SUP-0042", marking="SECRET")

    answer = await _release(monkeypatch, graph, held, TALL_REVIEWER)

    assert _people(graph) == [], "a re-run as the releaser would have linked the hidden supplier"
    (row,) = held.rows.values()
    assert row.status == "held"
    missing_graph = HiddenGraph(ONTOLOGY)
    missing = await _release(
        monkeypatch, missing_graph, Held(await _held_by_a_run(missing_graph)), TALL_REVIEWER
    )
    assert answer.release_notes == missing.release_notes, "told apart from a miss by nothing"


async def test_the_releaser_who_ran_the_load_is_not_resolved_again(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    graph = HiddenGraph(ONTOLOGY)
    held = Held(await _held_by_a_run(graph))
    await _seed(graph, "SUP-0042")
    owners = Owners({})

    await _release(monkeypatch, graph, held, LOADER, owners=owners)

    assert owners.asked == [] and _people(graph) == ["Ashdown"]


async def test_a_release_whose_run_cannot_be_resolved_is_refused_and_loads_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    graph = HiddenGraph(ONTOLOGY)
    held = Held(await _held_by_a_run(graph))
    await _seed(graph, "SUP-0042")
    runs = Runs({"load-1": LOADER.id})

    with pytest.raises(ReleaseRefused, match="cannot be resolved now"):
        await _release(monkeypatch, graph, held, TALL_REVIEWER, runs=runs, owners=Owners({}))

    assert _people(graph) == [] and runs.started == []
    assert [r.status for r in held.rows.values()] == ["held"]


async def test_a_release_whose_run_is_not_on_record_is_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    graph = HiddenGraph(ONTOLOGY)
    held = Held(await _held_by_a_run(graph))
    with pytest.raises(ReleaseRefused, match="is not on record"):
        await _release(monkeypatch, graph, held, REVIEWER, runs=Runs({}))
    assert [r.status for r in held.rows.values()] == ["held"]


async def test_rule_holds_and_use_it_only_holds_are_released_separately(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    graph = HiddenGraph(ONTOLOGY)
    (row,) = await _held_by_a_run(graph)
    rule_hold = row.model_copy(update={"id": "held-rule", "rule_id": "rule-structuring"})
    held = Held([row, rule_hold])
    with pytest.raises(ReleaseRefused, match="released separately"):
        await _release(monkeypatch, graph, held, REVIEWER)
    assert row.rule_id == USE_IT_ONLY_RULE_ID


def _route(name: str) -> APIRoute:
    (route,) = [
        r for r in app_module.app.routes if isinstance(r, APIRoute) and r.endpoint.__name__ == name
    ]
    return route


def _rights(route: APIRoute) -> set[Right]:
    return {
        d.call.required_right  # type: ignore[union-attr]
        for d in route.dependant.dependencies
        if hasattr(d.call, "required_right")
    }


async def test_release_and_reject_need_the_right_and_release_the_loader_role() -> None:
    nobody = Principal(id="no-roles", clearance="SECRET", org_unit="unit-1", roles=[])
    for name in ("release_held_rows_route", "reject_held_rows"):
        route = _route(name)
        assert _rights(route) == {Right.DECIDE_HELD_ROWS}, name
        check = next(
            d.call for d in route.dependant.dependencies if hasattr(d.call, "required_right")
        )
        with pytest.raises(HTTPException) as refused:
            await check(nobody)  # type: ignore[misc]
        assert refused.value.status_code == 403
        assert refused.value.detail == {"error": "right_required", "right": "decide_held_rows"}
    loader = app_module.require_studio_role(app_module.StudioRole.LOADER)
    with pytest.raises(HTTPException) as refused:
        await loader(nobody)
    assert refused.value.status_code == 403
    assert "You may not" in str(refused.value.detail), "refused in words"


def test_a_held_row_shows_nothing_its_reader_may_not_read() -> None:
    """X4's first test, live against the store (Postgres): a use-it-only row held at SECRET is
    neither listed nor counted for an OFFICIAL reader, and a decision on it is refused as not
    found; a SECRET reader of the same case sees it with its reason."""
    from services.api.config import PostgresConfig
    from services.api.held_rows import HeldRowStore

    from conduit_common.identity import new_id
    from ontology.handling import load_uk_le_scheme

    async def run() -> None:
        store = await HeldRowStore.connect(PostgresConfig.from_env().dsn, load_uk_le_scheme())
        case = f"case-{new_id()}"
        try:
            graph = HiddenGraph(ONTOLOGY)
            (row,) = await _held_by_a_run(graph)
            secret = row.model_copy(update={
                "investigation_id": case,
                "handling": row.handling.model_copy(update={"classification": "SECRET"}),
            })  # fmt: skip
            await store.hold([secret])
            low = Principal(id="reader-low", clearance="OFFICIAL", org_unit="unit-1")
            high = Principal(id="reader-high", clearance="SECRET", org_unit="unit-1")
            assert await store.list_authorized(case, low) == []
            assert await store.left_out_for(case, low) is True, "a yes or no, never a count"
            with pytest.raises(HeldRowNotFoundError):
                await store.get_authorized(secret.id, case, low)
            with pytest.raises(HeldRowNotFoundError):
                await store.decide_for_reader([secret.id], case, low, status="rejected",
                                              reason="no")  # fmt: skip
            (seen,) = await store.list_authorized(case, high)
            assert (seen.rule_id, seen.reason) == (USE_IT_ONLY_RULE_ID, secret.reason)
        finally:
            await store.close()

    asyncio.run(run())


def test_a_release_says_which_rows_it_left_held_even_where_its_counts_are_withheld() -> None:
    from services.api.load_records import report_view

    from schemas.ingest import LoadReport

    reader = LOADER
    report = LoadReport(
        load_id="load-r", recipe_id="r", recipe_version=3, nodes_created=1,
        release_notes=["Row 0 is still held: …"],
        markings=[_marking("SECRET")],
    )  # fmt: skip
    shown = report_view(report, reader, SCHEME)
    assert shown.withheld and shown.nodes_created == 0
    assert shown.release_notes == ["Row 0 is still held: …"]


def _marking(classification: str) -> Any:
    from schemas.domain import Handling

    return Handling(**{**OFFICIAL, "classification": classification})


TALL_LOADER = Principal(id="loader-2", clearance="SECRET", org_unit="unit-1")


@pytest.mark.xfail(
    strict=True,
    reason="open, holds IS4f (catch-up 29 November 2026): a re-run as a more-cleared run's principal "
    "tells a less-cleared releaser that an item it may not see exists; the owner's question R1",
)
async def test_a_release_tells_its_releaser_nothing_of_an_item_only_the_run_may_see(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Catch-up review, 29 November 2026 (rule 3): the converse of the case above. The run that
    held the row ran as a SECRET identity; the person releasing it is OFFICIAL. A supplier loaded
    since at SECRET is found by the re-run (O4 (a)), so the row is written and its hold closed. The
    OFFICIAL releaser, who may not see that supplier, must not be able to tell this release from
    one where no such supplier exists: not by the hold's status, nor by the answer's words."""

    async def outcome(hidden: bool) -> tuple[str, list[str]]:
        graph = HiddenGraph(ONTOLOGY)
        held = Held(await _held_by_a_run(graph))
        if hidden:
            await _seed(graph, "SUP-0042", marking="SECRET")
        answer = await _release(
            monkeypatch, graph, held, REVIEWER,
            runs=Runs({"load-1": TALL_LOADER.id}), owners=Owners({TALL_LOADER.id: TALL_LOADER}),
        )  # fmt: skip
        (row,) = held.rows.values()
        return row.status, list(answer.release_notes)

    assert await outcome(hidden=True) == await outcome(hidden=False), (
        "the releaser learnt that an item it may not see exists"
    )
