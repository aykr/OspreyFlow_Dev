"""The shapes a route module's registry is written in (imported by the machinery and by every route module)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class Ask:
    """One request a golden answers: the page tests' server matches method, path and query exactly."""

    path: str
    query: dict[str, str] = field(default_factory=dict)
    method: str = "GET"
    #: The JSON body of a write (RM1d1), recorded in the golden so its server answers only that body; `None` for a read or no body.
    json: Any = None


@dataclass(frozen=True)
class Golden:
    world: str
    reader: str
    asks: Sequence[Ask]

    @property
    def name(self) -> str:
        return f"{self.world}.{self.reader}.json"
