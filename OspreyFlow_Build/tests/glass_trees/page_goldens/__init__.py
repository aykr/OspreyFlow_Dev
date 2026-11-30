"""The page goldens' machinery (slice GR3b1; the owner's (B) of 25 November 2026): run a real Conduit route in process over
synthetic worlds, and write what it answers as golden JSON that a GOV.UK page's fixture Conduit serves.

One module per route, registered in `ROUTES` below. A route module gives:

* `ROUTE_ID`, the folder its goldens are written to under `GOLDENS`;
* `CLOCK_MODULES`, every module on the route's path that reads the clock, each given a `datetime` fixed at `FIXED_NOW`;
* `goldens()`, the worlds and readers it answers, each a `Golden` naming its file and the requests it makes;
* `run(goldens, monkeypatch)`, the route run for each, its stores stood in for at the narrowest seam, answering
  `{file name: document}`.

What this module adds to every route, so no route module can leave it out: the fixed clock, a refusal of every connection
while the route runs (`NoConnectionError`: no world may reach a live store), the app's dependency overrides put back after,
and one JSON form (`render`: sorted keys, two-space indent, a final newline), so the same answer is the same bytes.

`compute` answers what the route says now; `on_disk` what was written; `drift` every difference between the two, named by
route, world and field; `write` the only writer (`python -m scripts.page_goldens --write`), run on purpose and never by a test.
"""

from __future__ import annotations

import importlib
import json
import socket
from datetime import UTC, datetime
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from . import (
    admin_people_route,
    admin_roles_route,
    admin_sign_in_route,
    alert_address_route,
    alert_explain_route,
    alert_queue_route,
    alert_work_route,
    case_list_route,
    data_feeds_route,
    export_routes,
    figures_queue_route,
    held_routes,
    hotlists_routes,
    me_rights,
    me_route,
    pack_routes,
    report_feed,
    report_route,
    rule_draft_routes,
    rule_routes,
    rules_routes,
    strength_routes,
    trend_routes,
    watches_routes,
)
from .shapes import Ask, Golden, Happen

BUILD = Path(__file__).resolve().parents[3]
CORE = BUILD.parent / "OspreyFlow_Core"
#: Where the goldens are written: beside the page tests that read them.
GOLDENS = CORE / "apps" / "pages" / "test" / "goldens"
#: The one moment every golden is computed at: never the wall clock, so a run tomorrow writes today's bytes.
FIXED_NOW = datetime(2026, 11, 23, 9, 0, tzinfo=UTC)
WRITE_COMMAND = "python -m scripts.page_goldens --write"

__all__ = ["FIXED_NOW", "GOLDENS", "ROUTES", "Ask", "Golden", "Happen", "NoConnectionError", "compute", "documents", "drift",
           "names", "on_disk", "render", "unregistered", "write"]

ROUTES: dict[str, ModuleType] = {
    module.ROUTE_ID: module
    for module in (report_route, report_feed, me_rights, figures_queue_route, alert_queue_route, case_list_route, alert_address_route,
                   alert_explain_route, data_feeds_route, me_route, alert_work_route, pack_routes,
                   rules_routes, rule_routes, held_routes, rule_draft_routes,
                   watches_routes, hotlists_routes,
                   strength_routes,
                   trend_routes,
                   export_routes,
                   # Slice AD3b: the Admin › People list's three reads.
                   admin_people_route, admin_roles_route, admin_sign_in_route)
}


class NoConnectionError(RuntimeError):
    """A world asked for a connection while its route ran: a golden is never computed against a live store."""


def render(document: Any) -> str:
    """The one JSON form: the same answer is always the same bytes."""
    return json.dumps(document, sort_keys=True, indent=2, ensure_ascii=False) + "\n"


def names(route_id: str) -> list[str]:
    return sorted(g.name for g in ROUTES[route_id].goldens())


def _fixed(now: datetime) -> type[datetime]:
    class Fixed(datetime):
        @classmethod
        def now(cls, tz: Any = None) -> Any:
            return now if tz is None else now.astimezone(tz)

        @classmethod
        def utcnow(cls) -> Any:
            return now.replace(tzinfo=None)

    return Fixed


def _refusing(asked: list[str]) -> Any:
    def refuse(*args: Any, **kwargs: Any) -> Any:
        asked.append(repr(args[1:] or args))
        raise NoConnectionError(f"a world opened a connection ({asked[-1]}): goldens are computed from memory alone")

    return refuse


def documents(route_id: str, *, now: datetime = FIXED_NOW, only: set[str] | None = None) -> dict[str, Any]:
    """What the route answers now, for each registered golden (or the named ones), as documents."""
    module = ROUTES[route_id]
    chosen = [g for g in module.goldens() if only is None or g.name in only]
    from services.api.app import app

    saved = dict(app.dependency_overrides)
    asked: list[str] = []
    try:
        with pytest.MonkeyPatch.context() as mp:
            for name in module.CLOCK_MODULES:
                mp.setattr(importlib.import_module(name), "datetime", _fixed(now))
            for owner, attribute in ((socket.socket, "connect"), (socket.socket, "connect_ex"), (socket, "create_connection")):
                mp.setattr(owner, attribute, _refusing(asked))
            answered = dict(module.run(chosen, mp))
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(saved)
    # The route answers a refused connection as its own 500, so the refusal is raised here too, whatever the route made of it.
    if asked:
        raise NoConnectionError(f"{route_id}: a world opened {len(asked)} connection(s), first {asked[0]}")
    failed = [f"{name} {a['query']}" for name, doc in answered.items() for a in doc["answers"] if a["status"] >= 500]
    if failed:
        raise RuntimeError(f"{route_id}: the route failed for {failed}: a golden is never a 500 (a world's stand-in is wrong)")
    return answered


def compute(route_id: str, *, now: datetime = FIXED_NOW, only: set[str] | None = None) -> dict[str, str]:
    """`documents`, as the bytes `write` would write."""
    return {name: render(doc) for name, doc in documents(route_id, now=now, only=only).items()}


def on_disk(route_id: str, root: Path = GOLDENS) -> dict[str, str]:
    folder = root / route_id
    return {p.name: p.read_text(encoding="utf-8") for p in sorted(folder.glob("*.json"))} if folder.is_dir() else {}


def unregistered(root: Path = GOLDENS) -> list[str]:
    """A folder of goldens no registered route writes: every file in it is an orphan."""
    return sorted(p.name for p in root.iterdir() if p.is_dir() and p.name not in ROUTES)


def _differences(at: str, was: Any, now: Any) -> list[str]:
    if isinstance(was, dict) and isinstance(now, dict):
        found = [f"{at}.{k} is on disk and not in the route's answer now" for k in sorted(set(was) - set(now))]
        found += [f"{at}.{k} is in the route's answer now and not on disk" for k in sorted(set(now) - set(was))]
        for k in sorted(set(was) & set(now)):
            found += _differences(f"{at}.{k}", was[k], now[k])
        return found
    if isinstance(was, list) and isinstance(now, list):
        if len(was) != len(now):
            return [f"{at} has {len(was)} items on disk and {len(now)} in the route's answer now"]
        return [d for i, (a, b) in enumerate(zip(was, now, strict=True)) for d in _differences(f"{at}[{i}]", a, b)]
    if type(was) is not type(now) or was != now:
        return [f"{at} is {was!r} on disk and {now!r} in the route's answer now"]
    return []


def drift(route_id: str, now: dict[str, str], disk: dict[str, str]) -> list[str]:
    """Every way the goldens on disk are not what the route answers now: named by route, world and field."""
    found: list[str] = []
    for name in sorted(set(now) - set(disk)):
        found.append(f"{route_id} {name}: a registered world with no golden; write it with `{WRITE_COMMAND} {route_id}`")
    for name in sorted(set(disk) - set(now)):
        found.append(f"{route_id} {name}: an orphan golden, of no registered world; `{WRITE_COMMAND} {route_id}` removes it")
    for name in sorted(set(now) & set(disk)):
        if now[name] == disk[name]:
            continue
        try:
            was = json.loads(disk[name])
        except json.JSONDecodeError:
            found.append(f"{route_id} {name}: the golden on disk is not JSON")
            continue
        differences = _differences("", was, json.loads(now[name]))
        if not differences:
            differences = ["the same document in other bytes (not the one JSON form)"]
        found += [f"{route_id} {name}: {d.lstrip('.')}" for d in differences]
    return found


def write(route_id: str, root: Path = GOLDENS) -> list[str]:
    """Write the route's goldens again under `root`: only files whose bytes change, and the route's own orphans removed.
    Answers the names written or removed. Touches no other route's folder."""
    answers = {name: render(doc) for name, doc in documents(route_id).items()}
    folder = root / route_id
    folder.mkdir(parents=True, exist_ok=True)
    changed: list[str] = []
    for name, text in sorted(answers.items()):
        target = folder / name
        if target.exists() and target.read_text(encoding="utf-8") == text:
            continue
        target.write_text(text, encoding="utf-8")
        changed.append(name)
    for target in sorted(folder.glob("*.json")):
        if target.name not in answers:
            target.unlink()
            changed.append(target.name)
    return changed
