"""The app's lifespan takes the list rows it set off `app.state` at shutdown, as it does every other store it closes
(the conductor's C-3320, 11 December 2026; the cause of CI's 404 on `test_rule_editor_review.py`).

The startup sets `app.state.list_rows` (a run's and a schedule's rows) and `app.state.person_list_rows` (a person's) to
`ParquetListRows`; the shutdown cleared `list_store`, `target_models` and the rest but not these two. `app` is a module
global, so any test that ran the real lifespan left both on it for every later test in the process, and the rule
preview, which reads `person_list_rows` before `list_rows`, read that store instead of the test's own rows.

This is pure: the lifespan needs ArcadeDB, Postgres and an identity provider to enter, so the shutdown block is read as
source, the way `tests/conduit_common/test_s3_settings.py` reads `app.py`. What it reads is what the block does:
an assignment of `None` to `app.state.<name>` inside the lifespan's `finally`.
"""

from __future__ import annotations

import ast
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[4] / "OspreyFlow_Core" / "services" / "api" / "app.py"
SET_AT_STARTUP = ("list_rows", "person_list_rows")


def cleared_at_shutdown(source: str) -> set[str]:
    """The `app.state.<name>` the lifespan's `finally` sets to `None`."""
    tree = ast.parse(source)
    lifespan = next(
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.AsyncFunctionDef) and node.name == "lifespan"
    )
    cleared: set[str] = set()
    for node in ast.walk(lifespan):
        if not isinstance(node, ast.Try):
            continue
        for statement in node.finalbody:
            for inner in ast.walk(statement):
                if (
                    isinstance(inner, ast.Assign)
                    and isinstance(inner.value, ast.Constant)
                    and inner.value.value is None
                ):
                    for target in inner.targets:
                        if (
                            isinstance(target, ast.Attribute)
                            and isinstance(target.value, ast.Attribute)
                            and target.value.attr == "state"
                            and isinstance(target.value.value, ast.Name)
                            and target.value.value.id == "app"
                        ):
                            cleared.add(target.attr)
    return cleared


def set_at_startup(source: str) -> set[str]:
    """The `app.state.<name>` the lifespan assigns something other than `None` before its `yield`."""
    tree = ast.parse(source)
    lifespan = next(
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.AsyncFunctionDef) and node.name == "lifespan"
    )
    names: set[str] = set()
    for node in ast.walk(lifespan):
        if isinstance(node, ast.Assign) and not (
            isinstance(node.value, ast.Constant) and node.value.value is None
        ):
            for target in node.targets:
                if (
                    isinstance(target, ast.Attribute)
                    and isinstance(target.value, ast.Attribute)
                    and target.value.attr == "state"
                    and isinstance(target.value.value, ast.Name)
                    and target.value.value.id == "app"
                ):
                    names.add(target.attr)
    return names


def test_the_lifespan_sets_the_list_rows_at_startup() -> None:
    """The premise, so the case below is not about names nothing sets."""
    assert set(SET_AT_STARTUP) <= set_at_startup(APP.read_text(encoding="utf-8"))


@pytest.mark.parametrize("name", SET_AT_STARTUP)
def test_the_lifespan_takes_the_list_rows_off_the_app_at_shutdown(name: str) -> None:
    assert name in cleared_at_shutdown(APP.read_text(encoding="utf-8")), name


# --- the check can fail: the shape the real lifespan has, with the clears taken out ---------------

LIFESPAN = """
async def lifespan(app):
    app.state.list_store = make()
    app.state.list_rows = ParquetListRows(config)
    app.state.person_list_rows = ParquetListRows(other)
    try:
        yield
    finally:
        await store.close()
        app.state.list_store = None
{clears}
"""


def test_the_check_finds_the_two_clears_when_they_are_there() -> None:
    source = LIFESPAN.format(clears="        app.state.list_rows = None\n        app.state.person_list_rows = None")
    assert set(SET_AT_STARTUP) <= cleared_at_shutdown(source)


def test_the_check_is_red_when_the_two_clears_are_missing() -> None:
    assert set(SET_AT_STARTUP) & cleared_at_shutdown(LIFESPAN.format(clears="")) == set()


def test_a_clear_before_the_yield_is_not_a_clear_at_shutdown() -> None:
    """The same assignment in the startup half proves nothing about the shutdown."""
    source = LIFESPAN.format(clears="").replace(
        "    try:\n", "    app.state.list_rows = None\n    try:\n", 1
    )
    assert "list_rows" not in cleared_at_shutdown(source)
