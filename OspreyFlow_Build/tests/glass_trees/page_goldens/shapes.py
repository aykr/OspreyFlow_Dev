"""The shapes a route module's registry is written in (imported by the machinery and by every route module)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Ask:
    """One request a golden answers: the page tests' server matches method, path and query exactly."""

    path: str
    query: dict[str, str] = field(default_factory=dict)
    method: str = "GET"


@dataclass(frozen=True)
class Golden:
    world: str
    reader: str
    asks: Sequence[Ask]

    @property
    def name(self) -> str:
        return f"{self.world}.{self.reader}.json"
