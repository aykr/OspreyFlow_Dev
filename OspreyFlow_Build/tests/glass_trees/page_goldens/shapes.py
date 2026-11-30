"""The shapes a route module's registry is written in (imported by the machinery and by every route module)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class Ask:
    """One request a golden answers: the page tests' server matches method, path, query and (for a write) the JSON body
    exactly. `json` is the body sent (slice GR4b: the order route's `PUT` is answered by what it was sent, so a golden for
    one order is never the answer to another)."""

    path: str
    query: dict[str, str] = field(default_factory=dict)
    method: str = "GET"
    json: Any = None


@dataclass(frozen=True)
class Happen:
    """Something that happens in a world between two asks, and is not a request of the reader's (slice GR4b): another
    person's write landing between the page's read and its own write. The route module that registers it says what it
    does; the golden records nothing for it, and the next ask sees the world it left."""

    name: str


@dataclass(frozen=True)
class Golden:
    world: str
    reader: str
    asks: Sequence[Ask | Happen]

    @property
    def name(self) -> str:
        return f"{self.world}.{self.reader}.json"
