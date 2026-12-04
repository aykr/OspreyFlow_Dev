"""Hotlists that take any value (R53, the owner's ruling of 3 December 2026; ADR-038 Amendment 1, drafted for the owner):
`services/api/value_match.py`, the four ways a hotlist value is matched, and the engine a pattern runs on (RE2, the owner's ruling of 3 December 2026).

Pure: no store, no graph. What a mistake would do, and the case that catches it:

- a pattern that stalls a load (catastrophic backtracking): `test_a_pattern_that_stalls_a_backtracking_engine_runs_in_time`
  and `test_the_work_grows_with_the_value_not_exponentially`;
- the engine answering differently from Python's own `re` on a pattern both accept: `test_the_engine_agrees_with_re`;
- a construct with no linear-time run accepted, or refused with no words: `test_a_construct_the_engine_cannot_run_is_refused_in_words`;
- a pattern longer than the limit, or one that grows past the state limit, accepted: the two `_limit_` cases;
- exact and starts-with not comparing normalised values ("07700 900 418" and "+44 7700 900418" are one number):
  `test_exact_compares_the_canonical_form` and `test_starts_with_a_typed_national_number_matches_the_stored_form`;
- contains or starts-with matching what it should not: the `_does_not_` cases.
"""

from __future__ import annotations

import random
import re
import time

import pytest

from services.api.value_match import (
    PATTERN_MAX_LENGTH,
    ValueRefused,
    compile_pattern,
    value_matcher,
)

AGREED = [
    (r"07700", ["+447700900418", "07700 900418", "nothing"]),
    (r"^\+4477009004\d\d$", ["+447700900418", "+4477009004189", "+447700900518"]),
    (r"ZZ\d\d [A-Z]{3}", ["ZZ26 QXA", "zz26 qxa", "AB26 QXA", "plate ZZ26 QXAB"]),
    (r"a|b|cd", ["xxcd", "xxc", "b", ""]),
    (r"(ab)+c", ["ababc", "abc", "ac", "aabc"]),
    (r"colou?r", ["color", "colour", "colouur"]),
    (r"[^0-9]+$", ["abc", "ab1", "1a"]),
    (r"\w+@\w+\.test", ["fred@example.test", "@example.test", "a@b.test"]),
    (r"x{2,3}y", ["xy", "xxy", "xxxxy"]),
    (r"x{2}", ["x", "xx"]),
    (r"x{2,}", ["x", "xxxxx"]),
    (r"\bcat\b", ["a cat sat", "concatenate", "cat"]),
    (r"(?:a|b)*c", ["ababac", "abab", "c"]),
    (r"(?P<n>\d+)-\d+", ["12-34", "12-", "-34"]),
    (r"a.c", ["abc", "a\nc", "ac"]),
    (r"\s\S\d\D", [" x1y", "  1y", "\tz9!"]),
    (r"[a-c\d.]+", ["b.2", "zzz", "."]),
    (r"a*?b", ["aaab", "b", "aaa"]),
    (r"\.", ["a.b", "ab"]),
    (r"(a*)*b", ["aaab", "aaa"]),
]


@pytest.mark.parametrize(("pattern", "values"), AGREED)
def test_the_engine_agrees_with_re(pattern: str, values: list[str]) -> None:
    compiled = compile_pattern(pattern)
    for value in values:
        assert compiled.search(value) == (re.search(pattern, value) is not None), (pattern, value)


def test_a_pattern_that_stalls_a_backtracking_engine_runs_in_time() -> None:
    """`(a+)+$` on thirty thousand `a`s and a `b`: exponential for a backtracking engine, linear here."""
    compiled = compile_pattern(r"(a+)+$")
    value = "a" * 30_000 + "b"
    started = time.monotonic()
    assert compiled.search(value) is False
    assert time.monotonic() - started < 10


def test_the_work_grows_with_the_value_not_exponentially() -> None:
    """`(x+x+)+y` on a hundred thousand `x`s: exponential for a backtracking engine, a moment on RE2. (Until RE2, this case
    read the in-tree engine's own step counter, which went with it.)"""
    compiled = compile_pattern(r"(x+x+)+y")
    started = time.monotonic()
    assert compiled.search("x" * 100_000) is False
    assert time.monotonic() - started < 10


@pytest.mark.parametrize(
    ("pattern", "words"),
    [
        (r"(a)\1", "back-reference"),
        (r"(?P<x>a)(?P=x)", "back-reference"),
        (r"a(?=b)", "look"),
        (r"a(?!b)", "look"),
        (r"(?<=a)b", "look"),
        (r"(?<!a)b", "look"),
        (r"a*+", "possessive"),
        (r"(?>a)", "atomic"),
        (r"(abc", "bracket"),
        (r"abc)", "bracket"),
        (r"[abc", "bracket"),
        (r"*a", "nothing to repeat"),
        (r"\q", r"\q"),
        (r"a{5,2}", "{5,2}"),
        ("", "empty"),
    ],
)
def test_a_construct_the_engine_cannot_run_is_refused_in_words(pattern: str, words: str) -> None:
    with pytest.raises(ValueRefused) as refused:
        compile_pattern(pattern)
    assert words in refused.value.words
    assert refused.value.words.endswith(".")
    assert "Traceback" not in refused.value.words


def test_a_pattern_over_the_length_limit_is_refused() -> None:
    compile_pattern("a" * PATTERN_MAX_LENGTH)
    with pytest.raises(ValueRefused) as refused:
        compile_pattern("a" * (PATTERN_MAX_LENGTH + 1))
    assert str(PATTERN_MAX_LENGTH) in refused.value.words


def test_a_pattern_whose_counts_multiply_past_re2s_limit_is_refused() -> None:
    """A short pattern whose counts multiply past RE2's 1000 (`(a{50}){50}`); one within it is taken."""
    with pytest.raises(ValueRefused) as refused:
        compile_pattern(r"(a{50}){50}")
    assert "too large" in refused.value.words
    assert compile_pattern(r"(a{10}){10}").search("a" * 100)


def test_a_pattern_over_the_memory_budget_is_refused() -> None:
    with pytest.raises(ValueRefused) as refused:
        compile_pattern(r"\pN{1000}")
    assert "memory" in refused.value.words


def test_exact_compares_the_canonical_form() -> None:
    matches = value_matcher("07700 900418", "exact")
    assert matches("+447700900418")
    assert not matches("+4477009004189")
    assert not matches("07700 900418")  # the case stores numbers canonical: the typed form is not what is compared


def test_exact_keeps_a_text_no_adapter_takes_as_written() -> None:
    matches = value_matcher("ZZ26 QXA", "exact")
    assert matches("ZZ26 QXA")
    assert not matches("ZZ26 QXB")


def test_starts_with_a_typed_national_number_matches_the_stored_form() -> None:
    for typed in ("07700 900 4", "+44 7700 900 4", "0044 7700-900-4", "07700 (900) 4"):
        matches = value_matcher(typed, "starts_with")
        assert matches("+447700900418"), typed
        assert not matches("+447700900518"), typed


def test_starts_with_a_text_ignores_case_spaces_and_dashes() -> None:
    matches = value_matcher("zz26 q", "starts_with")
    assert matches("ZZ26 QXA")
    assert matches("ZZ26-QXA")
    assert not matches("AZZ26 QXA")


def test_contains_ignores_case_spaces_and_dashes() -> None:
    matches = value_matcher("900 4", "contains")
    assert matches("+447700900418")
    assert not matches("+447700900518")
    assert value_matcher("EXAMPLE", "contains")("fred@example.test")


def test_contains_does_not_match_everything_for_a_value_of_separators() -> None:
    with pytest.raises(ValueRefused) as refused:
        value_matcher(" - ", "contains")
    assert "empty" in refused.value.words


def test_a_pattern_matches_the_stored_form_case_sensitively() -> None:
    matches = value_matcher(r"^\+4477009004", "pattern")
    assert matches("+447700900418")
    assert not matches("07700900418")
    assert not value_matcher("zz26", "pattern")("ZZ26 QXA")


@pytest.mark.parametrize("kind", ["exact", "starts_with", "contains", "pattern"])
def test_an_empty_value_is_refused_for_every_kind(kind: str) -> None:
    with pytest.raises(ValueRefused):
        value_matcher("   ", kind)  # type: ignore[arg-type]


def test_an_unknown_kind_is_refused() -> None:
    with pytest.raises(ValueRefused):
        value_matcher("a", "fuzzy")  # type: ignore[arg-type]


def _random_pattern(rng: random.Random, depth: int = 0) -> str:
    """A pattern both engines accept, built from the constructs a hotlist pattern uses."""
    choice = rng.randrange(9 if depth < 3 else 4)
    if choice == 0:
        return rng.choice("ab")
    if choice == 1:
        return rng.choice([".", r"\d", "[ab]", "[^a]", "[a-c]"])
    if choice == 2:
        return rng.choice(["^", "$", r"\b"]) + rng.choice("ab")
    if choice == 3:
        return rng.choice("ab1")
    if choice in (4, 5):
        return "".join(_random_pattern(rng, depth + 1) for _ in range(rng.randint(2, 3)))
    if choice == 6:
        return f"(?:{_random_pattern(rng, depth + 1)}|{_random_pattern(rng, depth + 1)})"
    item = f"(?:{_random_pattern(rng, depth + 1)})"
    return item + rng.choice(["*", "+", "?", "{1,2}", "{2}", "*?", "{0,}"])


def test_the_engine_agrees_with_re_on_random_patterns() -> None:
    rng = random.Random(53)
    for _ in range(1_500):
        pattern = _random_pattern(rng)
        if rng.random() < 0.5:
            pattern = f"^(?:{pattern})$"  # whole-value patterns: a count read wrongly changes their answer
        compiled = compile_pattern(pattern)
        for _ in range(8):
            value = "".join(rng.choice("ab1 ") for _ in range(rng.randint(0, 8)))
            assert compiled.search(value) == (re.search(pattern, value) is not None), (pattern, value)
