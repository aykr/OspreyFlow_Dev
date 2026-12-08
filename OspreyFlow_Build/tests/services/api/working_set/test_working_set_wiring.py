"""Q4's wiring (spec 03 §4): every writer of a case's working set goes through the record.

What a mistake here would do, and the case that catches it (rule 12):

- the Conduit, or a script that writes a case's set, building the Valkey store bare, so its writes
  reach the cache and not the record (lost at the next restart that loses Valkey's snapshot), red
  with the plant beside it: `test_no_writer_of_a_working_set_builds_the_valkey_store_bare`;
- the rebuild trying the units declared at start alone, so a unit declared since is never tried:
  `test_the_rebuild_asks_the_declared_units_when_it_runs`;
- the record never filled from an older Conduit's cache when the first try fails:
  `test_the_start_fills_the_record_and_tries_again_after_a_failure`;
- the record left open, or left on the state for a later app, at shutdown:
  `test_the_lifespan_builds_the_recorded_store_and_closes_the_record`.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path
from typing import Any

import pytest
from services.api.working_set import wiring
from services.api.working_set.record import InMemoryWorkingSetRecord
from services.api.working_set.recorded import RecordedWorkingSetStore
from services.api.working_set.wiring import (
    recorded_working_store,
    start_up_in_background,
)

from schemas.domain import Node, Subgraph

from .fakes import FakeGraphPort, FakeWorkingSetStore
from .test_visible_link import SCHEME, node

CORE = Path(__file__).resolve().parents[5] / "OspreyFlow_Core"
CASE = "c-wharf"

#: Modules that may build the Valkey store bare, and why none of them adds or removes an id.
READS_OR_REWRITES_IN_PLACE = {
    # The factory itself.
    "services/api/working_set/wiring.py",
    # A benchmark of the reader's view over a store of its own.
    "scripts/bench_reader_view_previews.py",
    # Reads a deployment's sets to move saved branches to views; writes no set.
    "scripts/migrate_branches_to_views.py",
    # Re-adds, with `add_nodes` and `add_edges`, exactly the ids it read from the case's cache
    # (`source_fidelity_nodes`/`_edges`), with their datasets stamped: no id added that the cache did
    # not hold, none removed, so the record already holds them all; a cold cache is rebuilt from the
    # graph's bodies, and a stamped copy of an element the graph no longer holds is counted there,
    # never read (ADR-007 Amendment 1, Cost).
    "scripts/stamp_datasets.py",
    # Rewrites stored links in place (`rewrite_edges_if_unchanged`): ids kept, so the record holds
    # the same; a cold cache is rebuilt from the graph, which holds the rewritten bodies.
    "scripts/strip_change_provenance.py",
}

_BUILT = re.compile(r"\bValkeyWorkingSetStore\(")


def _builders(root: Path) -> list[str]:
    return sorted(
        p.relative_to(root).as_posix()
        for top in ("services", "scripts")
        for p in (root / top).rglob("*.py")
        if _BUILT.search(p.read_text(encoding="utf-8"))
    )


def test_no_writer_of_a_working_set_builds_the_valkey_store_bare(
    tmp_path: Path,
) -> None:
    found = _builders(CORE)
    assert [p for p in found if p not in READS_OR_REWRITES_IN_PLACE] == []
    # Each named writer builds its store through the factory.
    for writer in (
        "services/api/app.py",
        "scripts/seed_pid.py",
        "scripts/revert_load.py",
        "scripts/revert_promotion.py",
        "scripts/remark_alert_nodes.py",
    ):
        text = (CORE / writer).read_text(encoding="utf-8")
        assert re.search(
            r"\b(valkey_recorded_store|open_working_set_record)\b", text
        ), writer
    # The plant (rule 15): a writer that builds it bare, in the shape the scripts did.
    planted = tmp_path / "scripts"
    planted.mkdir()
    (tmp_path / "services").mkdir()
    (planted / "revert_load.py").write_text(
        "WorkingSetService(graph, ValkeyWorkingSetStore(valkey), scheme, valkey=valkey)\n",
        encoding="utf-8",
    )
    assert _builders(tmp_path) == ["scripts/revert_load.py"]


_FACTORIES = {"valkey_recorded_store", "recorded_working_store"}
#: `OpenedRecord.store`'s own keywords: a `.store(` call given either is a build of the recorded
#: store, whatever its receiver is named (`recorded`, `opened`, `resources.working_set_record`).
_STORE_KEYWORDS = {"graph", "scheme"}


def _unaudited(root: Path) -> list[str]:
    """Each build of the recorded store (a factory, or an opened record's `.store` on any receiver)
    whose `audit` is not a writer named outright (a plain name or attribute): missing, `None`, or a
    value worked out at the call (`getattr(resources, "audit", None)`) that may be `None`, so a cold
    case it rebuilds would leave no `working_set_rebuilt` entry."""
    found: list[str] = []
    for top in ("services", "scripts"):
        for path in sorted((root / top).rglob("*.py")):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            for call in ast.walk(tree):
                if not isinstance(call, ast.Call):
                    continue
                f = call.func
                named = f.id if isinstance(f, ast.Name) else f.attr if isinstance(f, ast.Attribute) else ""
                keywords = {k.arg for k in call.keywords}
                if named not in _FACTORIES and not (
                    named == "store" and isinstance(f, ast.Attribute) and keywords & _STORE_KEYWORDS
                ):
                    continue
                audit = next((k.value for k in call.keywords if k.arg == "audit"), None)
                if not isinstance(audit, ast.Name | ast.Attribute):
                    found.append(f"{path.relative_to(root).as_posix()}:{call.lineno}")
    return found


@pytest.mark.parametrize(
    "shape",
    [
        # remark_alert_nodes.py before the C2 review's S2.
        "store = recorded.store(valkey, graph=graph, scheme=scheme, audit=None)\n",
        # seed_pid.py's `_working_store` before the C2 re-check's S6: any receiver, a worked-out value.
        "store = opened.store(\n    resources.valkey, graph=resources.graph, scheme=resources.handling_scheme,\n"
        '    audit=getattr(resources, "audit", None),\n)\n',
        # No audit given at all.
        "store = valkey_recorded_store(valkey, record, graph=graph, scheme=scheme, units=units)\n",
    ],
)
def test_every_build_of_the_recorded_store_is_given_an_audit(tmp_path: Path, shape: str) -> None:
    """The C2 clearing review's S2 and the re-check's S6: a script's rebuild of a cold case is
    audited as the Conduit's is."""
    assert _unaudited(CORE) == []
    # The plant (rule 15): each shape a script has had, or could have.
    planted = tmp_path / "scripts"
    planted.mkdir()
    (tmp_path / "services").mkdir()
    (planted / "a_script.py").write_text(shape, encoding="utf-8")
    assert _unaudited(tmp_path) == ["scripts/a_script.py:1"]


async def test_the_rebuild_asks_the_declared_units_when_it_runs() -> None:
    held = node("n-r2")
    restricted: Node = held.model_copy(
        update={
            "handling": held.handling.model_copy(
                update={
                    "handling_code": "R",
                    "owning_unit": "unit-2",
                    "originator": "unit-2",
                }
            )
        }
    )
    graph = FakeGraphPort(
        Subgraph(nodes=[restricted], edges=[]), graph_nodes=[restricted]
    )
    record = InMemoryWorkingSetRecord()
    await record.add(CASE, "node", ["n-r2"])
    declared: list[str] = ["unit-1"]

    async def units() -> list[str]:
        return list(declared)

    store = recorded_working_store(
        FakeWorkingSetStore(),
        record,
        graph=graph,
        scheme=SCHEME,
        units=units,
        audit=None,
    )
    assert isinstance(store, RecordedWorkingSetStore)
    declared.append(
        "unit-2"
    )  # declared after the store was built, before the case is asked for
    assert await store.node_ids(CASE) == {"n-r2"}


class _FailingOnce(InMemoryWorkingSetRecord):
    def __init__(self) -> None:
        super().__init__()
        self.tries = 0

    async def add(self, case_id: str, kind: Any, ids: Any) -> None:
        self.tries += 1
        if self.tries == 1:
            raise OSError("the record's database is not up yet")
        await super().add(case_id, kind, ids)


async def test_the_start_fills_the_record_and_tries_again_after_a_failure() -> None:
    cache = FakeWorkingSetStore()
    await cache.add_nodes(CASE, [node("n-open")])
    record = _FailingOnce()

    async def units() -> list[str]:
        return []

    store = recorded_working_store(
        cache, record, graph=FakeGraphPort(Subgraph(nodes=[], edges=[])), scheme=SCHEME,
        units=units, audit=None,
    )  # fmt: skip
    assert await start_up_in_background(store, record, retry_seconds=0) == 1
    assert await record.ids(CASE) == ({"n-open"}, set())
    assert record.tries >= 2


def test_the_lifespan_builds_the_recorded_store_and_closes_the_record() -> None:
    app = (CORE / "services/api/app.py").read_text(encoding="utf-8")
    assert "valkey_recorded_store(" in app
    assert "start_up_in_background(" in app
    assert (
        "keep_every_case_in_background()" not in app
    )  # now inside `start_up_in_background`
    shutdown = app[app.index("app.state.dataset_types = None") :]
    closed = shutdown.index("await working_set_record.close()")
    assert shutdown.index("app.state.working_set_record = None") < closed


@pytest.mark.parametrize("name", wiring.__all__)
def test_the_wiring_names_what_it_exports(name: str) -> None:
    assert hasattr(wiring, name)


async def test_a_case_not_ready_is_refused_typed_and_retryable() -> None:
    """The C2 re-check's M3, round 2 (rule 2): a case whose cache could not be checked in time is answered 503
    `working_set_not_ready` with `Retry-After`, naming no case, never an empty set."""
    from services.api.app import _working_set_not_ready_handler
    from services.api.working_set.recorded import WorkingSetNotReady

    answer = await _working_set_not_ready_handler(None, WorkingSetNotReady(CASE))  # type: ignore[arg-type]
    assert answer.status_code == 503
    assert answer.headers["Retry-After"] == "5"
    body = answer.body.decode()
    assert '"error":"working_set_not_ready"' in body and CASE not in body
