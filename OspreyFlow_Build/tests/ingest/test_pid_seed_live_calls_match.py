"""CO3l: the PID seed's live test calls `seed_pid`'s coroutines as their signatures are.

**Why.** `tests/ingest/test_pid_seed_live.py` needs the stack, so no gate runs it. `f304955`
(3 November 2026) made `source_location` a required keyword-only argument of
`scripts/seed_pid.py::publish_reports_fallback`; the live test's second call to it was never
updated, and the owed live run `ab01b9cef8e064d2` found it as
`TypeError: publish_reports_fallback() missing 1 required keyword-only argument: 'source_location'`.
A stale call in a test nothing runs is invisible until the live run.

**What this proves, without the stack.** It reads `test_pid_seed_live.py` as syntax (`ast`; it
imports and runs nothing of it), finds every call to a `seed_pid` coroutine, with or without keywords, and
checks each against `inspect.signature` of the real function: every required keyword-only argument
is given, and no keyword is unknown to it.

**Files read:** exactly one, `tests/ingest/test_pid_seed_live.py`, by its sibling path. No folder is
walked. (The real signatures come from importing the seed module, which opens nothing.)

**Shown red** (CLAUDE.md rule 15): on main the real-file case named `:416` and `source_location`.
The plants below take the real call's shape: the first call's own `source_location=` line removed
from the file's real text, `, run=run` removed from a real `run_stages` call (leaving it no keyword
at all), and an unknown keyword added to a real call.
"""

from __future__ import annotations

import ast
import inspect
from pathlib import Path
from types import ModuleType

from scripts import seed_pid

LIVE_TEST = Path(__file__).with_name("test_pid_seed_live.py")
#: The coroutine the stale call was to, and the keyword it lacked.
PUBLISH = "publish_reports_fallback"
REQUIRED = "source_location"


def _seed_pid_calls(tree: ast.AST) -> list[tuple[ast.Call, str]]:
    """Every call written `seed_pid.<name>(...)`, with its name, in source order."""
    found = [
        (node, node.func.attr)
        for node in ast.walk(tree)
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Attribute)
        and isinstance(node.func.value, ast.Name)
        and node.func.value.id == "seed_pid"
    ]
    return sorted(found, key=lambda pair: (pair[0].lineno, pair[0].col_offset))


def find_mismatches(source: str, module: ModuleType = seed_pid) -> list[str]:
    """One message per call that does not fit the real signature: `:<line>`, the function, and the
    missing or unknown keyword. Every call to a coroutine function of `module` is judged, a call with
    no keyword at all included (that is the call that lacks every required one); a call with a `**`
    splat is judged for unknown keywords only, since what the splat carries cannot be read."""
    problems: list[str] = []
    for call, name in _seed_pid_calls(ast.parse(source)):
        function = getattr(module, name, None)
        if function is None or not inspect.iscoroutinefunction(function):
            continue
        parameters = inspect.signature(function).parameters
        takes_any = any(p.kind is inspect.Parameter.VAR_KEYWORD for p in parameters.values())
        given = {k.arg for k in call.keywords if k.arg is not None}
        splatted = any(k.arg is None for k in call.keywords)
        required = [
            p.name
            for p in parameters.values()
            if p.kind is inspect.Parameter.KEYWORD_ONLY and p.default is inspect.Parameter.empty
        ]
        problems += [
            f":{call.lineno}: seed_pid.{name}() is missing the required keyword-only argument "
            f"{missing!r}"
            for missing in required
            if missing not in given and not splatted
        ]
        known = {
            p.name
            for p in parameters.values()
            if p.kind in (inspect.Parameter.KEYWORD_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD)
        }
        problems += [
            f":{call.lineno}: seed_pid.{name}() was given the unknown keyword {extra!r}"
            for extra in sorted(given - known)
            if not takes_any
        ]
    return problems


def _live_source() -> str:
    return LIVE_TEST.read_text(encoding="utf-8")


def _without_keyword_of_first_publish(source: str) -> tuple[str, int]:
    """The real file's text with the first `publish_reports_fallback` call's own `source_location=`
    line removed (the keyword sits alone on its line there), and that call's line."""
    first = next(c for c, name in _seed_pid_calls(ast.parse(source)) if name == PUBLISH)
    keyword = next(k for k in first.keywords if k.arg == REQUIRED)
    assert keyword.lineno == keyword.end_lineno, "the planted keyword is on one line"
    lines = source.splitlines(keepends=True)
    assert lines[keyword.lineno - 1].strip().startswith(f"{REQUIRED}="), "and on a line of its own"
    del lines[keyword.lineno - 1]
    return "".join(lines), first.lineno


def test_every_seed_pid_call_in_the_live_test_matches_the_real_signature() -> None:
    assert find_mismatches(_live_source()) == []


def test_the_guard_reads_the_live_tests_calls_and_not_nothing() -> None:
    """Vacuity guard: a scan that found no call would be green for the wrong reason."""
    named = [name for _, name in _seed_pid_calls(ast.parse(_live_source()))]
    assert named.count(PUBLISH) >= 2, "both calls to the fallback publication are found"
    judged = [
        name
        for call, name in _seed_pid_calls(ast.parse(_live_source()))
        if inspect.iscoroutinefunction(getattr(seed_pid, name, None))
    ]
    assert PUBLISH in judged and "run_stages" in judged, "the keyword-taking coroutines are judged"
    assert REQUIRED in inspect.signature(seed_pid.publish_reports_fallback).parameters
    assert (
        inspect.signature(seed_pid.publish_reports_fallback).parameters[REQUIRED].default
        is inspect.Parameter.empty
    ), "the premise: source_location is required, with no default"


def test_the_guard_names_the_first_call_when_its_keyword_is_removed() -> None:
    """The plant at the real shape: the real file, the first call's own keyword line removed."""
    planted, line = _without_keyword_of_first_publish(_live_source())
    problems = find_mismatches(planted)
    assert any(
        p.startswith(f":{line}:") and PUBLISH in p and repr(REQUIRED) in p for p in problems
    ), problems


def test_the_guard_names_an_unknown_keyword_on_a_real_call() -> None:
    source = _live_source()
    first = next(c for c, name in _seed_pid_calls(ast.parse(source)) if name == PUBLISH)
    keyword = next(k for k in first.keywords if k.arg == REQUIRED)
    lines = source.splitlines(keepends=True)
    lines[keyword.lineno - 1] = lines[keyword.lineno - 1].replace(f"{REQUIRED}=", "source_loc=", 1)
    problems = find_mismatches("".join(lines))
    assert any("'source_loc'" in p and f":{first.lineno}:" in p for p in problems), problems
    assert any(repr(REQUIRED) in p and f":{first.lineno}:" in p for p in problems), problems


def test_the_guard_names_a_run_stages_call_that_has_lost_its_only_keyword() -> None:
    """The plant at the real shape: the real file's third `run_stages` call, `, run=run` removed, so
    the call carries no keyword at all and `run`, required and keyword-only, is missing."""
    source = _live_source()
    calls = [c for c, name in _seed_pid_calls(ast.parse(source)) if name == "run_stages"]
    assert len(calls) >= 2 and all(len(c.keywords) == 1 for c in calls), "the real shape"
    target = calls[1]
    lines = source.splitlines(keepends=True)
    assert lines[target.lineno - 1].count(", run=run") == 1, "on one line, as a trailing keyword"
    lines[target.lineno - 1] = lines[target.lineno - 1].replace(", run=run", "", 1)
    planted = "".join(lines)
    assert not any(
        k.arg
        for c, n in _seed_pid_calls(ast.parse(planted))
        if n == "run_stages" and c.lineno == target.lineno
        for k in c.keywords
    ), "the plant has no keyword"
    problems = find_mismatches(planted)
    assert any(
        p.startswith(f":{target.lineno}:") and "run_stages" in p and repr("run") in p
        for p in problems
    ), problems
    assert find_mismatches(source) == [], "and only the plant is named"


def test_a_coroutine_other_than_the_fallback_is_judged_too() -> None:
    planted = "async def f():\n    await seed_pid.run_stages([], [], runner=None)\n"
    problems = find_mismatches(planted)
    assert any("run_stages" in p and "'run'" in p for p in problems), problems
    assert any("run_stages" in p and "'runner'" in p for p in problems), problems


def test_a_call_that_is_whole_and_a_non_coroutine_are_not_flagged() -> None:
    whole = (
        "async def f():\n"
        "    await seed_pid.publish_reports_fallback(\n"
        "        1, 2, ontology=3, scheme=4, repo_root=5, commit=6, audit=7, now=8,\n"
        "        source_location=9,\n"
        "    )\n"
        "    seed_pid.source_of(1, 2)\n"
    )
    assert find_mismatches(whole) == []
