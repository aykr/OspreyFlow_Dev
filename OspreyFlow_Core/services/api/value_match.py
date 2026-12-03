"""How a hotlist value is matched (R53, the owner's ruling of 3 December 2026; ADR-038 Amendment 1, drafted for the owner).

A hotlist entry holds a value and how to match it: **exactly**, **starts with**, **contains**, or **a pattern** (a regular
expression). `value_matcher(value, kind)` turns an entry into a predicate on one stored value; the evaluator
(`evaluation.evaluate_hotlists_for_entry`) runs it on every identifier value of a load's touched items, and the check route
(`hotlist_check.py`) on every identifier value of the case the person may see.

**Normalised where the case normalises.** The case stores identifiers canonical (ADR-127 decision 7(b)): a phone number as
`+447700900418`. So:
- *exactly* compares the entry's canonical form (`hotlists.canonical_identifier`), as hotlists always have; a text no adapter
  accepts is compared as written;
- *starts with* turns a number-shaped value into the start of its canonical form the way the `msisdn` adapter would (a
  national `0` is `+44`, an international `00` is `+`; separators dropped), so "07700 900 4" starts "+447700900418"; any
  other value is compared with case, spaces and dashes ignored;
- *contains* ignores case, spaces and dashes on both sides;
- *a pattern* runs on the value as the case stores it, case-sensitively.

**A pattern runs on a linear-time engine** (R53: "no pattern can stall a load"). Python's `re` backtracks, so a pattern such
as `(a+)+$` takes exponential time on a value of `a`s; no linear-time engine (RE2) is a dependency here, and adding one is a
licence and supply-chain change for the owner. This module holds its own: the pattern is parsed into a small program and run
as a Thompson NFA (every live state advanced together, one character at a time; the Pike VM without captures), so a search
costs at most (value length + 1) × the program's size steps, whatever the pattern. It answers match or no match, which is all
a hotlist asks; it never needs groups' contents. A construct no such engine can run (a back-reference, look-around, a flag
group, possessive and atomic repeats) is refused in words, as are a pattern over `PATTERN_MAX_LENGTH` characters and one whose
counted repeats would build a program over `STATE_LIMIT` instructions. What it accepts it answers exactly as `re.search` does
(`test_value_match.py::test_the_engine_agrees_with_re`).
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal, get_args

MatchKind = Literal["exact", "starts_with", "contains", "pattern"]
MATCH_KINDS: tuple[str, ...] = get_args(MatchKind)

#: The longest pattern taken, in characters (R53: "with a length limit").
PATTERN_MAX_LENGTH = 200
#: The largest program a pattern may build, in instructions: bounds a search's cost per character of the value.
STATE_LIMIT = 2_000
#: The largest count a `{m,n}` repeat may give.
REPEAT_MAX = 100


class ValueRefused(ValueError):
    """A hotlist value the service will not take, with the words for the person (`words`, one sentence or two)."""

    def __init__(self, words: str) -> None:
        super().__init__(words)
        self.words = words


# --- The parser: pattern text to a tree -------------------------------------------------------------------------------

CharTest = Callable[[str], bool]


@dataclass(frozen=True)
class _Char:
    test: CharTest


@dataclass(frozen=True)
class _Seq:
    items: tuple[object, ...]


@dataclass(frozen=True)
class _Alt:
    options: tuple[object, ...]


@dataclass(frozen=True)
class _Repeat:
    item: object
    least: int
    most: int | None  # None: no upper bound


@dataclass(frozen=True)
class _Assert:
    kind: Literal["start", "end", "word", "not_word"]


def _is_word(ch: str) -> bool:
    return ch.isalnum() or ch == "_"


_CLASS_ESCAPES: dict[str, CharTest] = {
    "d": str.isdecimal,
    "D": lambda ch: not ch.isdecimal(),
    "w": _is_word,
    "W": lambda ch: not _is_word(ch),
    "s": str.isspace,
    "S": lambda ch: not ch.isspace(),
}
_CONTROL_ESCAPES = {"n": "\n", "t": "\t", "r": "\r", "f": "\f", "v": "\v", "a": "\a", "0": "\0"}


def _refuse_construct(words: str) -> ValueRefused:
    return ValueRefused(f"{words} Patterns here run on an engine that never takes longer than the value is long.")


class _Parser:
    def __init__(self, text: str) -> None:
        self.text = text
        self.at = 0

    def peek(self, ahead: int = 0) -> str | None:
        i = self.at + ahead
        return self.text[i] if i < len(self.text) else None

    def take(self) -> str:
        ch = self.text[self.at]
        self.at += 1
        return ch

    def parse(self) -> object:
        tree = self.alternation()
        if self.at < len(self.text):  # only a stray ")" stops an alternation early
            raise ValueRefused(f"The pattern has a closing bracket “)” with no opening one, at character {self.at + 1}.")
        return tree

    def alternation(self) -> object:
        options = [self.sequence()]
        while self.peek() == "|":
            self.take()
            options.append(self.sequence())
        return options[0] if len(options) == 1 else _Alt(tuple(options))

    def sequence(self) -> object:
        items: list[object] = []
        while (ch := self.peek()) is not None and ch not in "|)":
            items.append(self.repeat())
        return _Seq(tuple(items))

    def repeat(self) -> object:
        start = self.at
        if self.peek() in ("*", "+", "?"):
            raise ValueRefused(f"The pattern has “{self.peek()}” with nothing to repeat before it, at character {start + 1}.")
        item = self.atom()
        while True:
            bounds = self.quantifier()
            if bounds is None:
                return item
            if isinstance(item, _Assert):
                raise ValueRefused("The pattern repeats an anchor (“^”, “$” or “\\b”), which has nothing to repeat.")
            least, most = bounds
            if self.peek() == "+":
                raise _refuse_construct("The pattern uses a possessive repeat (such as “a*+”), which this service does not run.")
            if self.peek() == "?":
                self.take()  # a lazy repeat matches the same values: only which part is found differs
            item = _Repeat(item, least, most)
            if self.peek() in ("*", "+", "?"):
                raise ValueRefused(f"The pattern repeats a repeat (“{self.text[start:self.at + 1]}”); put the first in brackets.")

    def quantifier(self) -> tuple[int, int | None] | None:
        ch = self.peek()
        if ch == "*":
            self.take()
            return 0, None
        if ch == "+":
            self.take()
            return 1, None
        if ch == "?":
            self.take()
            return 0, 1
        if ch == "{":
            found = re.match(r"\{(\d*)(,?)(\d*)\}", self.text[self.at :])
            if found is None or (found.group(1) == "" and found.group(3) == ""):
                return None  # as Python's `re`: a "{" that is not a count is the character itself
            least = int(found.group(1) or 0)
            most = int(found.group(3)) if found.group(3) else (None if found.group(2) else least)
            if most is not None and most < least:
                raise ValueRefused(f"The pattern's count “{found.group(0)}” asks for more than at most.")
            if least > REPEAT_MAX or (most is not None and most > REPEAT_MAX):
                raise ValueRefused(f"The pattern's count “{found.group(0)}” is over {REPEAT_MAX}, the most a count may be.")
            self.at += len(found.group(0))
            return least, most
        return None

    def atom(self) -> object:
        ch = self.take()
        if ch == "(":
            return self.group()
        if ch == "[":
            return _Char(self.char_class())
        if ch == ".":
            return _Char(lambda c: c != "\n")
        if ch == "^":
            return _Assert("start")
        if ch == "$":
            return _Assert("end")
        if ch == "\\":
            return self.escape(in_class=False)
        return _Char(_equals(ch))

    def group(self) -> object:
        if self.peek() == "?":
            self.take()
            kind = self.peek()
            if kind == ":":
                self.take()
            elif kind == "P" and self.peek(1) == "<":
                end = self.text.find(">", self.at)
                if end < 0:
                    raise ValueRefused("The pattern names a group with no closing “>”.")
                self.at = end + 1
            elif kind == "P" and self.peek(1) == "=":
                raise _refuse_construct("The pattern uses a back-reference to a named group, which this service does not run.")
            elif kind in ("=", "!"):
                raise _refuse_construct("The pattern uses look-ahead (“(?=” or “(?!”), which this service does not run.")
            elif kind == "<" and self.peek(1) in ("=", "!"):
                raise _refuse_construct("The pattern uses look-behind (“(?<=” or “(?<!”), which this service does not run.")
            elif kind == ">":
                raise _refuse_construct("The pattern uses an atomic group (“(?>”), which this service does not run.")
            elif kind == "#":
                raise ValueRefused("The pattern holds a comment group (“(?#”); take it out.")
            else:
                raise ValueRefused(
                    "The pattern sets a flag (such as “(?i)”), which this service does not take. A pattern is "
                    "matched case-sensitively; use “Contains this value” to ignore case."
                )
        inner = self.alternation()
        if self.peek() != ")":
            raise ValueRefused("The pattern has an opening bracket “(” with no closing one.")
        self.take()
        return inner

    def escape(self, *, in_class: bool) -> object:
        if self.peek() is None:
            raise ValueRefused("The pattern ends with a lone backslash “\\”.")
        ch = self.take()
        if ch in _CLASS_ESCAPES:
            return _Char(_CLASS_ESCAPES[ch])
        if ch.isdigit() and ch != "0":
            raise _refuse_construct(f"The pattern uses a back-reference (“\\{ch}”), which this service does not run.")
        if ch in _CONTROL_ESCAPES:
            return _Char(_equals(_CONTROL_ESCAPES[ch]))
        if not in_class and ch in "AZbB":
            return _Assert({"A": "start", "Z": "end", "b": "word", "B": "not_word"}[ch])  # type: ignore[arg-type]
        if ch in "xu":
            return _Char(_equals(self.hex_char(ch)))
        if ch.isascii() and ch.isalnum():
            raise ValueRefused(f"The pattern uses “\\{ch}”, which this service does not understand.")
        return _Char(_equals(ch))

    def hex_char(self, kind: str) -> str:
        """The character a `\\xhh` or `\\uhhhh` names; the backslash and the letter are already taken."""
        width = 2 if kind == "x" else 4
        digits = self.text[self.at : self.at + width]
        if len(digits) != width or not all(c in "0123456789abcdefABCDEF" for c in digits):
            raise ValueRefused(f"The pattern's “\\{kind}” needs {width} hexadecimal digits after it.")
        self.at += width
        return chr(int(digits, 16))

    def char_class(self) -> CharTest:
        negate = self.peek() == "^"
        if negate:
            self.take()
        tests: list[CharTest] = []
        first = True
        while True:
            ch = self.peek()
            if ch is None:
                raise ValueRefused("The pattern has an opening square bracket “[” with no closing one.")
            if ch == "]" and not first:
                self.take()
                break
            first = False
            low = self.class_item()
            if self.peek() == "-" and self.peek(1) not in (None, "]") and isinstance(low, str):
                self.take()
                high = self.class_item()
                if not isinstance(high, str):
                    raise ValueRefused("The pattern has a range in square brackets that ends in a class such as “\\d”.")
                if high < low:
                    raise ValueRefused(f"The pattern's range “{low}-{high}” runs backwards.")
                tests.append(lambda c, lo=low, hi=high: lo <= c <= hi)
            elif isinstance(low, str):
                tests.append(_equals(low))
            else:
                tests.append(low)

        def test(c: str) -> bool:
            return any(t(c) for t in tests) != negate

        return test

    def class_item(self) -> str | CharTest:
        ch = self.take()
        if ch != "\\":
            return ch
        if self.peek() is None:
            raise ValueRefused("The pattern ends with a lone backslash “\\”.")
        escaped = self.peek()
        if escaped in _CLASS_ESCAPES:
            self.take()
            return _CLASS_ESCAPES[escaped]
        self.take()
        if escaped in _CONTROL_ESCAPES:
            return _CONTROL_ESCAPES[escaped]
        if escaped in "xu":
            return self.hex_char(escaped)
        if escaped.isdigit():
            raise _refuse_construct(f"The pattern uses a back-reference (“\\{escaped}”), which this service does not run.")
        if escaped.isascii() and escaped.isalnum():
            raise ValueRefused(f"The pattern uses “\\{escaped}”, which this service does not understand.")
        return escaped


def _equals(ch: str) -> CharTest:
    return lambda c: c == ch


# --- The program: a tree to instructions, and the run ---------------------------------------------------------------

# An instruction: ("char", test, next) | ("split", a, b) | ("jump", a) | ("assert", kind, next) | ("match",)


class _Program:
    def __init__(self) -> None:
        self.code: list[list[object]] = []

    def emit(self, *ins: object) -> int:
        if len(self.code) >= STATE_LIMIT:
            raise ValueRefused(
                f"The pattern is too large to run: its repeats would build more than {STATE_LIMIT} steps. "
                "Use fewer or smaller counts."
            )
        self.code.append(list(ins))
        return len(self.code) - 1

    def compile(self, node: object) -> None:
        """Emits `node`'s instructions; each falls through to the next instruction emitted after it."""
        if isinstance(node, _Char):
            at = self.emit("char", node.test, None)
            self.code[at][2] = at + 1
        elif isinstance(node, _Assert):
            at = self.emit("assert", node.kind, None)
            self.code[at][2] = at + 1
        elif isinstance(node, _Seq):
            for item in node.items:
                self.compile(item)
        elif isinstance(node, _Alt):
            jumps: list[int] = []
            for i, option in enumerate(node.options):
                if i < len(node.options) - 1:
                    split = self.emit("split", None, None)
                    self.code[split][1] = split + 1
                    self.compile(option)
                    jumps.append(self.emit("jump", None))
                    self.code[split][2] = len(self.code)
                else:
                    self.compile(option)
            for jump in jumps:
                self.code[jump][1] = len(self.code)
        elif isinstance(node, _Repeat):
            for _ in range(node.least):
                self.compile(node.item)
            if node.most is None:
                split = self.emit("split", None, None)
                self.code[split][1] = split + 1
                self.compile(node.item)
                self.emit("jump", split)
                self.code[split][2] = len(self.code)
            else:
                splits: list[int] = []
                for _ in range(node.most - node.least):
                    split = self.emit("split", None, None)
                    self.code[split][1] = split + 1
                    splits.append(split)
                    self.compile(node.item)
                for split in splits:
                    self.code[split][2] = len(self.code)
        else:  # pragma: no cover - the parser makes no other node
            raise TypeError(node)


def _holds(kind: object, value: str, at: int) -> bool:
    if kind == "start":
        return at == 0
    if kind == "end":
        return at == len(value) or (at == len(value) - 1 and value[at] == "\n")
    before = at > 0 and _is_word(value[at - 1])
    after = at < len(value) and _is_word(value[at])
    return (before != after) if kind == "word" else (before == after)


class LinearPattern:
    """A compiled pattern: `search(value)` is whether it matches anywhere in `value`, as `re.search` would."""

    def __init__(self, code: list[list[object]]) -> None:
        self._code = code
        self.size = len(code)
        #: The steps the last search took (instructions visited): at most (value length + 1) × `size` × a small factor.
        self.last_steps = 0

    def search(self, value: str) -> bool:
        code = self._code
        steps = 0
        current: list[int] = []
        seen: set[int] = set()

        def add(pc: int, at: int, into: list[int], seen: set[int]) -> bool:
            """Follows splits, jumps and anchors from `pc` at position `at`; True if a match is reached."""
            nonlocal steps
            stack = [pc]
            while stack:
                pc = stack.pop()
                if pc in seen:
                    continue
                seen.add(pc)
                steps += 1
                ins = code[pc]
                op = ins[0]
                if op == "match":
                    return True
                if op == "jump":
                    stack.append(ins[1])  # type: ignore[arg-type]
                elif op == "split":
                    stack.append(ins[2])  # type: ignore[arg-type]
                    stack.append(ins[1])  # type: ignore[arg-type]
                elif op == "assert":
                    if _holds(ins[1], value, at):
                        stack.append(ins[2])  # type: ignore[arg-type]
                else:
                    into.append(pc)
            return False

        for at in range(len(value) + 1):
            # An unanchored search: a new attempt starts at every position, merged into the same set of states.
            if add(0, at, current, seen):
                self.last_steps = steps
                return True
            if at == len(value):
                break
            ch = value[at]
            following: list[int] = []
            next_seen: set[int] = set()
            for pc in current:
                ins = code[pc]
                steps += 1
                if ins[1](ch) and add(ins[2], at + 1, following, next_seen):  # type: ignore[operator, arg-type]
                    self.last_steps = steps
                    return True
            current, seen = following, next_seen
        self.last_steps = steps
        return False


def compile_pattern(text: str) -> LinearPattern:
    """`text` as a linear-time pattern, or `ValueRefused` in words."""
    if text == "":
        raise ValueRefused("The pattern is empty; type what to look for.")
    if len(text) > PATTERN_MAX_LENGTH:
        raise ValueRefused(f"The pattern is {len(text)} characters long; the most this service takes is {PATTERN_MAX_LENGTH}.")
    tree = _Parser(text).parse()
    program = _Program()
    program.compile(tree)
    program.emit("match")
    return LinearPattern(program.code)


# --- The four kinds ---------------------------------------------------------------------------------------------------

_SEPARATORS = re.compile(r"[\s\-]+")
_NUMBER_SHAPED = re.compile(r"\+?[\d\s\-().]+")


def _fold(text: str) -> str:
    """Case, spaces and dashes ignored."""
    return _SEPARATORS.sub("", text).casefold()


def _number_start(typed: str) -> str | None:
    """The start of a number's canonical form (E.164, as the `msisdn` adapter writes it with its default region GB), for a
    value that is all digits and separators; `None` for any other value. "07700 900 4" is "+4477009004"."""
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
    """The predicate for a hotlist entry `value` matched as `kind`, on one stored value; `ValueRefused` in words for a value
    the service will not take (empty, or a pattern it cannot run)."""
    if kind not in MATCH_KINDS:
        raise ValueRefused("Choose how to match the value: exactly, starts with, contains, or a pattern.")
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
            return lambda stored: stored.startswith(number) or _fold(stored).startswith(_fold(value))
        folded = _fold(value)
        if not folded:
            raise ValueRefused("The value is empty once spaces and dashes are left out; type the value to watch for.")
        return lambda stored: _fold(stored).startswith(folded)
    folded = _fold(value)
    if not folded:
        raise ValueRefused("The value is empty once spaces and dashes are left out; type the value to watch for.")
    return lambda stored: folded in _fold(stored)


__all__ = [
    "MATCH_KINDS",
    "PATTERN_MAX_LENGTH",
    "STATE_LIMIT",
    "LinearPattern",
    "MatchKind",
    "ValueRefused",
    "compile_pattern",
    "value_matcher",
]
