"""The Studio's database commands view (ADR-003 Amendment 2; the owner's rulings R6 and R22, 1 and 2
December 2026): the one place the Glass is shown the commands the graph store is sent, read-only,
folded away, for holders of `read_store_commands`.

- `describe_load_of` finds the adapter's own description of a pipeline's writes through the wrappers
  the Conduit puts round it (the stamping graph, the dataset types: each keeps it as `_inner`), or
  `None` where the adapter cannot describe them (point 6). The Conduit adds nothing to the text.
- `routes_taking_a_command` is point 2's check: no route's body carries a field by which a command
  could reach the store (`test_no_route_accepts_a_store_command`).
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.routing import APIRoute
from pydantic import BaseModel

from ports.graph import DescribesLoads
from schemas.ingest import RowTemplate, StoreCommands

#: A body field by any of these names would carry a command to send to the store: none may exist.
COMMAND_FIELDS = frozenset(
    {"gremlin", "command", "commands", "store_command", "store_commands", "cypher", "gql"}
)
_MAX_WRAPS = 8


def describe_load_of(graph: object, template: RowTemplate) -> StoreCommands | None:
    """The adapter's own commands for one row of `template`, or `None` when no adapter under the
    wrappers can describe its writes."""
    seen: object | None = graph
    for _ in range(_MAX_WRAPS):
        if seen is None:
            return None
        if isinstance(seen, DescribesLoads) and not hasattr(seen, "_inner"):
            return seen.describe_load(template)
        seen = getattr(seen, "_inner", None)
    return None


def _fields(model: type[BaseModel], depth: int = 0) -> list[str]:
    found: list[str] = []
    if depth > 6:
        return found
    for name, info in model.model_fields.items():
        if name in COMMAND_FIELDS or (info.alias or "") in COMMAND_FIELDS:
            found.append(name)
        for inner in _models_in(info.annotation):
            found.extend(_fields(inner, depth + 1))
    return found


def _models_in(annotation: Any) -> list[type[BaseModel]]:
    if isinstance(annotation, type) and issubclass(annotation, BaseModel):
        return [annotation]
    return [m for arg in getattr(annotation, "__args__", ()) for m in _models_in(arg)]


def routes_taking_a_command(app: FastAPI) -> list[str]:
    """Every `POST`, `PUT` or `PATCH` route whose body has a field by which a command could reach
    the store, as `METHOD path: field`; none is allowed (ADR-003 Amendment 2 point 2)."""
    found: list[str] = []
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        writes = sorted((route.methods or set()) & {"POST", "PUT", "PATCH"})
        if not writes:
            continue
        body = route.body_field
        models = _models_in(body.field_info.annotation) if body is not None else []
        for model in models:
            for name in _fields(model):
                found.extend(f"{m} {route.path}: {name}" for m in writes)
    return sorted(set(found))
