"""How a hotlist value is matched (R53; ADR-038 Amendment 1, drafted): stub, built in the next commit."""

from __future__ import annotations

from collections.abc import Callable
from typing import Literal

MatchKind = Literal["exact", "starts_with", "contains", "pattern"]

PATTERN_MAX_LENGTH = 200
STATE_LIMIT = 2_000


class ValueRefused(ValueError):
    def __init__(self, words: str) -> None:
        super().__init__(words)
        self.words = words


class LinearPattern:
    size = 0
    last_steps = 0

    def search(self, value: str) -> bool:
        raise NotImplementedError


def compile_pattern(text: str) -> LinearPattern:
    return LinearPattern()


def value_matcher(value: str, kind: MatchKind) -> Callable[[str], bool]:
    return lambda stored: False
