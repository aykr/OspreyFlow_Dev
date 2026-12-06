"""ADR-112 Amendment 15 (FC4; the review of the route, S1): three store reads take no reader.

- `WorkingSetService.canvas_stores_item(case, id)` says whether any case's canvas stores any item;
- `InvestigationHistoryStore.steps_holding(case, id)` says, step by step, whether any case's
  snapshots held any item;
- `RecipeRunStore.run_of_load(load)` names the pipeline and times of any load's run.

Each is safe only behind `services/api/item_provenance.py`'s narrowing: the item already read
through the graph adapter as the caller, `canvas_stores_item` asked only of `list_for(principal)`'s
cases, the pipeline named only where `list_all(principal)` holds it. A route that called one
directly would be a rule 3 leak with no other test to say so, so that module is the one that may
name them, and `test_the_provenance_module_names_each_of_them` holds that it does (a confinement to
a module that never uses the read would confine nothing).

The scan is `test_seed_recipe_methods_confined.names_of`: an attribute, a bare or imported name, or
a string equal to it; a definition is not a use. It is shown red on a planted second caller of each
(`test_a_planted_second_caller_of_each_is_flagged`)."""

from __future__ import annotations

from pathlib import Path

from tests.test_seed_recipe_methods_confined import CORE, ROOTS, names_of

PROVENANCE_MODULE = "services/api/item_provenance.py"
CONFINED = ("canvas_stores_item", "steps_holding", "run_of_load")
DEFINED_IN = {
    "canvas_stores_item": "services/api/working_set/service.py",
    "steps_holding": "services/api/history.py",
    "run_of_load": "services/api/recipe_runs.py",
}


def users(name: str, core: Path = CORE) -> set[str]:
    return {
        f for root in ROOTS if (core / root).is_dir() for f in names_of(core / root, core, name)
    }


def test_only_the_provenance_module_names_the_three_reads() -> None:
    for name in CONFINED:
        offenders = users(name) - {PROVENANCE_MODULE}
        assert offenders == set(), f"these name {name}, a read with no reader: {sorted(offenders)}"


def test_the_provenance_module_names_each_of_them() -> None:
    for name in CONFINED:
        assert users(name) == {PROVENANCE_MODULE}, name


def test_each_is_defined_where_the_store_is_and_the_definition_is_not_a_use() -> None:
    for name, module in DEFINED_IN.items():
        assert f"async def {name}(" in (CORE / module).read_text(encoding="utf-8"), name
        assert module not in users(name), name


def test_no_route_in_the_app_names_them() -> None:
    text = (CORE / "services/api/app.py").read_text(encoding="utf-8")
    for name in CONFINED:
        assert name not in text, name


def test_a_planted_second_caller_of_each_is_flagged(tmp_path: Path) -> None:
    """The shapes a later route would take: the store reached off the app's state, the method
    imported or reached by name as a string. Each beside the allowed module, which is not
    flagged."""
    api = tmp_path / "services" / "api"
    api.mkdir(parents=True)
    (api / "item_provenance.py").write_text(
        "async def f(ws, h, r):\n"
        "    return (await ws.canvas_stores_item('c', 'n'), await h.steps_holding('c', 'n'),\n"
        "            await r.run_of_load('l'))\n"
    )
    shapes = {
        "app.py": "async def route(request, case, node):\n"
        "    return await request.app.state.{store}.{n}(case, node)\n",
        "by_string.py": "def f(store):\n    return getattr(store, '{n}')\n",
        "imported.py": "from services.api.somewhere import {n}\n",
    }
    stores = {"canvas_stores_item": "working_set", "steps_holding": "history",
              "run_of_load": "recipe_runs"}  # fmt: skip
    for name in CONFINED:
        for filename, text in shapes.items():
            (api / filename).write_text(text.format(n=name, store=stores[name]))
        flagged = users(name, tmp_path) - {PROVENANCE_MODULE}
        assert flagged == {f"services/api/{f}" for f in shapes}, name
