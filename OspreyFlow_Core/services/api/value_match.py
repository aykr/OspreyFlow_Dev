r"""How a hotlist value is matched (R53, the owner's ruling of 3 December 2026; ADR-038 Amendment 1,
drafted for the owner).

A hotlist entry holds a value and how to match it: **exactly**, **starts with**, **contains**, or
**a pattern** (a regular expression). `value_matcher(value, kind)` turns an entry into a predicate
on one stored value; the evaluator (`evaluation.evaluate_hotlists_for_entry`) runs it on every
identifier value of a load's touched items, and the check route (`hotlist_check.py`) on every
identifier value of the case the person may see.

**Normalised where the case normalises.** The case stores identifiers canonical (ADR-127 decision
7(b)): a phone number as `+447700900418`. So:
- *exactly* compares the entry's canonical form (`hotlists.canonical_identifier`), as hotlists
  always have; a text no adapter accepts is compared as written;
- *starts with* turns a number-shaped value into the start of its canonical form the way the
  `msisdn` adapter would (a national `0` is `+44`, an international `00` is `+`; separators
  dropped), so "07700 900 4" starts "+447700900418"; any other value is compared with case, spaces
  and dashes ignored;
- *contains* ignores case, spaces and dashes on both sides;
- *a pattern* runs on the value as the case stores it, case-sensitively unless it says `(?i)`.

**A pattern runs on RE2** (R53: "no pattern can stall a load"; the owner, through the conductor, 3
December 2026, about 17:05 UTC: Google's RE2, the `google-re2` package, BSD licence, register row
P2). Python's `re` backtracks, so a pattern such as `(a+)+$` takes exponential time on a value of
`a`s; RE2 never takes longer than the value is long. A pattern is at most `PATTERN_MAX_LENGTH`
characters, and is compiled within `MAX_MEM`. Whatever RE2 will not compile (a back-reference,
look-around, possessive and atomic repeats, counts past its 1000, a pattern over the memory budget,
a syntax error) is refused in words (`ValueRefused`, the routes' 422 `hotlist_value_refused`), never
a 500 and never a silent non-match. What it takes it answers as `re.search` does
(`test_value_match.py::test_the_engine_agrees_with_re`); RE2's `\d`, `\w` and `\b` are ASCII, where
`re`'s are Unicode.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Literal, get_args

import re2

MatchKind = Literal["exact", "starts_with", "contains", "pattern"]
MATCH_KINDS: tuple[str, ...] = get_args(MatchKind)

#: The longest pattern taken, in characters (R53: "with a length limit").
PATTERN_MAX_LENGTH = 200
#: RE2's memory budget for one compiled pattern, in bytes: a pattern that would need more is refused
#: in words.
MAX_MEM = 2 << 20


class ValueRefused(ValueError):
    """A hotlist value the service will not take, with the words for the person (`words`, one
    sentence or two)."""

    def __init__(self, words: str) -> None:
        super().__init__(words)
        self.words = words


# --- A pattern, on RE2
# -------------------------------------------------------------------------------------------------


def _options() -> re2.Options:
    options = re2.Options()
    options.max_mem = MAX_MEM
    options.log_errors = (
        False  # a refusal is said to the person, never written to the service's error stream
    )
    return options


_ADVICE = "Patterns here run on RE2, an engine that never takes longer than the value is long."


def _refusal(pattern: str, reason: str) -> ValueRefused:
    """RE2's reason for refusing `pattern`, in words for the person."""
    if reason.startswith("pattern too large"):
        return ValueRefused(
            "The pattern is too large for the engine's memory budget "
            f"({MAX_MEM // (1 << 20)} MiB). "
            "Use fewer or smaller counts, or a narrower class than \\p{…}."
        )
    if reason.startswith("invalid repetition size"):
        size = reason.split(": ", 1)[-1]
        return ValueRefused(
            f"The pattern's count “{size}” is too large: counts, multiplied together "
            "where one repeat holds another, "
            "may come to at most 1000."
        )
    if reason.startswith("invalid escape sequence"):
        escape = reason.split(": ", 1)[-1]
        if escape[1:].isdigit():
            return ValueRefused(
                f"The pattern uses a back-reference (“{escape}”), which this service "
                f"does not run. {_ADVICE}"
            )
        return ValueRefused(f"The pattern uses “{escape}”, which this service does not understand.")
    if reason.startswith("invalid perl operator"):
        operator = reason.split(": ", 1)[-1]
        named = {
            "(?=": "look-ahead (“(?=”)",
            "(?!": "look-ahead (“(?!”)",
            "(?<=": "look-behind (“(?<=”)",
            "(?<!": "look-behind (“(?<!”)", "(?>": "an atomic group (“(?>”)",
        }  # fmt: skip
        if operator == "(?P" and "(?P=" in pattern:
            what = "a back-reference to a named group (“(?P=”)"
        else:
            what = named.get(operator, f"“{operator}”")
        return ValueRefused(f"The pattern uses {what}, which this service does not run. {_ADVICE}")
    if reason.startswith("bad repetition operator"):
        operator = reason.split(": ", 1)[-1]
        if operator.endswith("+") and len(operator) == 2:
            return ValueRefused(
                f"The pattern uses a possessive repeat (“{operator}”), which this service "
                f"does not run. {_ADVICE}"
            )
        return ValueRefused(
            f"The pattern repeats a repeat (“{operator}”); put the first in brackets."
        )
    if reason.startswith("missing ]"):
        return ValueRefused("The pattern has an opening square bracket “[” with no closing one.")
    if reason.startswith("missing )"):
        return ValueRefused("The pattern has an opening bracket “(” with no closing one.")
    if reason.startswith("unexpected )"):
        return ValueRefused("The pattern has a closing bracket “)” with no opening one.")
    if reason.startswith("no argument for repetition operator"):
        operator = reason.split(": ", 1)[-1]
        return ValueRefused(f"The pattern has “{operator}” with nothing to repeat before it.")
    return ValueRefused(f"The pattern cannot be run here: {reason}.")


class LinearPattern:
    """A compiled pattern: `search(value)` is whether it matches anywhere in `value`, as `re.search`
    would."""

    def __init__(self, compiled: object) -> None:
        self._compiled = compiled

    def search(self, value: str) -> bool:
        return self._compiled.search(value) is not None  # type: ignore[attr-defined]


def compile_pattern(text: str) -> LinearPattern:
    """`text` as a pattern on RE2, or `ValueRefused` in words: empty, over `PATTERN_MAX_LENGTH`
    characters, or anything RE2 will not compile within `MAX_MEM`."""
    if text == "":
        raise ValueRefused("The pattern is empty; type what to look for.")
    if len(text) > PATTERN_MAX_LENGTH:
        raise ValueRefused(
            f"The pattern is {len(text)} characters long; the most this service takes is "
            f"{PATTERN_MAX_LENGTH}."
        )
    try:
        return LinearPattern(re2.compile(text, options=_options()))
    except re2.error as error:
        reason = error.args[0] if error.args else ""
        reason = reason.decode("utf-8", "replace") if isinstance(reason, bytes) else str(reason)
        raise _refusal(text, reason) from None


# --- The four kinds
# -------------------------------------------------------------------------------------------------

_SEPARATORS = re.compile(r"[\s\-]+")
_NUMBER_SHAPED = re.compile(r"\+?[\d\s\-().]+")


def _fold(text: str) -> str:
    """Case, spaces and dashes ignored."""
    return _SEPARATORS.sub("", text).casefold()


def _number_start(typed: str) -> str | None:
    """The start of a number's canonical form (E.164, as the `msisdn` adapter writes it with its
    default region GB), for a value that is all digits and separators; `None` for any other value.
    "07700 900 4" is "+4477009004"."""
    text = typed.strip()
    if not _NUMBER_SHAPED.fullmatch(text) or not any(c.isdigit() for c in text):
        return None
    digits = "".join(c for c in text.replace("(0)", "") if c.isdigit())
    if text.startswith("+"):
        return f"+{digits}"
    if digits.startswith("00"):
        return f"+{digits[2:]}"
    if digits.startswith("0"):
        return f"+44{digits[1:]}"
    return digits


def value_matcher(value: str, kind: MatchKind) -> Callable[[str], bool]:
    """The predicate for a hotlist entry `value` matched as `kind`, on one stored value;
    `ValueRefused` in words for a value the service will not take (empty, or a pattern it cannot
    run)."""
    if kind not in MATCH_KINDS:
        raise ValueRefused(
            "Choose how to match the value: exactly, starts with, contains, or a pattern."
        )
    if not value.strip():
        raise ValueRefused("The value is empty; type the value to watch for.")
    if kind == "pattern":
        return compile_pattern(value).search
    if kind == "exact":
        from .hotlists import canonical_identifier

        canonical, _ = canonical_identifier(value)
        return lambda stored: stored == canonical
    if kind == "starts_with":
        number = _number_start(value)
        if number is not None:
            return lambda stored: (
                stored.startswith(number) or _fold(stored).startswith(_fold(value))
            )
        folded = _fold(value)
        if not folded:
            raise ValueRefused(
                "The value is empty once spaces and dashes are left out; "
                "type the value to watch for."
            )
        return lambda stored: _fold(stored).startswith(folded)
    folded = _fold(value)
    if not folded:
        raise ValueRefused(
            "The value is empty once spaces and dashes are left out; type the value to watch for."
        )
    return lambda stored: folded in _fold(stored)


__all__ = [
    "MATCH_KINDS",
    "MAX_MEM",
    "PATTERN_MAX_LENGTH",
    "LinearPattern",
    "MatchKind",
    "ValueRefused",
    "compile_pattern",
    "value_matcher",
]
