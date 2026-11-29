"""Slice CO3k: the functions-file test accepts the `scripts-off-live-working-set` class (replaces CO3j).

`test_functions_yaml.py` pinned the scripts-off lines of `PARITY_EXCEPTIONS.yaml` to three classes, so the line
the owner approved on 28 November 2026 (GG2e1, O3 (a)) turned that test red when it was applied. The owner's
rulings of 28 November, about 22:10 UTC: the check allows four classes, requires the earlier three, and is green
with the line applied or without it.

This file is the proof, kept apart from the file it proves (CO3j's case lived inside `test_functions_yaml.py`, so
the merge's "red before" step ran the new case beside its new check and saw it pass). It reads two files by name
and walks no folder:

  * `OspreyFlow_Core/apps/pages/PARITY_EXCEPTIONS.yaml`, the real lines;
  * `OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff`, from which the GG2e1
    line's own added text is taken (the `+` lines, not a hand-written copy: rule 15, the real shape).

Which test fails if the invariant is broken (rule 12):

* the fourth class refused (the equality that went red on 28 November)
      -> `test_the_real_lines_plus_the_gg2e1_line_have_no_problem`
* a scripts-off line of any other class let through
      -> `test_an_unknown_scripts_off_class_is_red`
* one of the owner's three earlier lines no longer required
      -> `test_one_of_the_three_earlier_lines_removed_is_red`
* the diff no longer says what this file assumes it says
      -> `test_the_diff_adds_one_scripts_off_line_of_the_fourth_class`

On main (before the change) this file is red: `check` refuses the fourth class, and `scripts_off_problems` does not
yet exist.
"""

from __future__ import annotations

import textwrap
from pathlib import Path
from typing import Any

import pytest
import yaml

from tests.glass_trees import test_functions_yaml as tfy

BUILD = Path(__file__).resolve().parents[2]
PARITY_LINE_DIFF = BUILD / "process" / "lanes" / "v062" / "slices" / "drafts_2026-11-28" / "GG2e1_PARITY_LINE.diff"

FOURTH = "scripts-off-live-working-set"
EARLIER_THREE = ("scripts-off-resize", "scripts-off-reorder", "scripts-off-drawn-canvas")


def gg2e1_line() -> dict[str, str]:
    """The line the diff adds to the exceptions list: its `+` lines, minus the `+`, minus the comment lines
    (the diff's other hunk edits a comment, which is not a line)."""
    added = [
        raw[1:]
        for raw in PARITY_LINE_DIFF.read_text(encoding="utf-8").splitlines()
        if raw.startswith("+") and not raw.startswith("+++") and not raw[1:].lstrip().startswith("#")
    ]
    (line,) = yaml.safe_load(textwrap.dedent("\n".join(added)))
    return line


def real_lines_plus_gg2e1() -> list[dict[str, str]]:
    """The real file's lines plus the GG2e1 line, once (the real file may already hold it)."""
    real = tfy.load(tfy.EXCEPTIONS)["exceptions"]
    return [*(line for line in real if line["id"] != FOURTH), gg2e1_line()]


def documents(lines: list[dict[str, str]]) -> tuple[dict[str, Any], dict[str, Any]]:
    functions_doc = tfy.load(tfy.FUNCTIONS)
    return functions_doc, {"exceptions": lines}


def test_the_diff_adds_one_scripts_off_line_of_the_fourth_class() -> None:
    line = gg2e1_line()
    assert line["id"] == FOURTH
    assert line["scope"] == tfy.SCRIPTS_OFF
    assert tuple(line) == tfy.EXCEPTION_COLUMNS


def test_the_real_lines_plus_the_gg2e1_line_have_no_problem() -> None:
    lines = real_lines_plus_gg2e1()
    assert FOURTH in {line["id"] for line in lines}
    # The whole check, as the real files go through it: on main this refuses the fourth class.
    assert tfy.check(*documents(lines)) == []
    # And the scripts-off check on its own.
    assert tfy.scripts_off_problems(lines) == []


def test_the_real_lines_without_the_gg2e1_line_have_no_problem() -> None:
    lines = [line for line in real_lines_plus_gg2e1() if line["id"] != FOURTH]
    assert tfy.scripts_off_problems(lines) == []
    assert tfy.check(*documents(lines)) == []


def test_an_unknown_scripts_off_class_is_red() -> None:
    lines = [*real_lines_plus_gg2e1(), {**gg2e1_line(), "id": "scripts-off-something-else"}]
    problems = tfy.scripts_off_problems(lines)
    assert any("scripts-off exception scripts-off-something-else is not in the class" in p for p in problems)
    assert not any(f"scripts-off exception {FOURTH}" in p for p in problems)
    assert any("scripts-off exception scripts-off-something-else is not in the class" in p for p in tfy.check(*documents(lines)))


@pytest.mark.parametrize("removed", EARLIER_THREE)
@pytest.mark.parametrize("with_fourth", [False, True])
def test_one_of_the_three_earlier_lines_removed_is_red(removed: str, with_fourth: bool) -> None:
    lines = real_lines_plus_gg2e1()
    if not with_fourth:
        lines = [line for line in lines if line["id"] != FOURTH]
    kept = [line for line in lines if line["id"] != removed]
    assert len(kept) == len(lines) - 1
    assert any(f"scripts-off exception {removed} is missing" in p for p in tfy.scripts_off_problems(kept))
    assert any(f"scripts-off exception {removed} is missing" in p for p in tfy.check(*documents(kept)))
