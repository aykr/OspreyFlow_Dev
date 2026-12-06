"""A watch whose match goes away and comes back alerts again (the owner's ruling R28, 3 December 2026; batch 4's finding,
`2026-12-02_2240_batch4-ready.md`, "a watch that does not fire again").

Each watch keeps one de-duplication signature in Valkey, `monitor:last_signature:{id}` (`services/api/evaluation.py`): a match
whose node and link ids hash as the stored one raises nothing. Until R28 nothing cleared it, so the same match returning (its
link withdrawn and restored, its load reverted and loaded again) stayed silent for good, and a match `record_match` dropped (a
hidden node) was silenced too, since the signature was written first. Now the signature is cleared on an empty match, when
`record_match` raises nothing, and on a revert (`forget_monitor_signatures`, called by the revert's one construction,
`scripts/revert_load.py`'s `build_revert_deps`).

Offline: `match_monitor` over fakes of what it calls. The Valkey fake does what Valkey does with `get`, `set`, `delete` and
`scan` (bytes back, `match` by glob, `delete` of absent keys counted as nothing); the graph's match is the list the test sets.
The live cases, against real Postgres, ArcadeDB and Valkey, are in `test_evaluation.py` (CI's conformance job).
"""

from __future__ import annotations

import fnmatch
from types import SimpleNamespace
from typing import Any

import pytest
from services.api import evaluation

pytestmark = pytest.mark.asyncio


class FakeValkey:
    """Valkey's `get`, `set`, `delete` and `scan`, as the real client answers them: values back as bytes."""

    def __init__(self) -> None:
        self.data: dict[str, bytes] = {}

    async def get(self, key: str) -> bytes | None:
        return self.data.get(key)

    async def set(self, key: str, value: str | bytes) -> bool:
        self.data[key] = value.encode() if isinstance(value, str) else value
        return True

    async def delete(self, *keys: str | bytes) -> int:
        """As Valkey: a key given as bytes (as `scan` returns them) or as text; an absent key counts nothing."""
        names = [k.decode() if isinstance(k, bytes) else k for k in keys]
        return sum(1 for key in names if self.data.pop(key, None) is not None)

    async def scan(self, cursor: int = 0, match: str | None = None, count: int | None = None) -> tuple[int, list[bytes]]:
        keys = [k for k in self.data if match is None or fnmatch.fnmatchcase(k, match)]
        return 0, [k.encode() for k in keys]


class World:
    """One watch over a pattern whose match the test sets; `record_match` raises an alert unless told the match is hidden."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.valkey = FakeValkey()
        self.match: tuple[list[str], list[str]] = ([], [])
        self.hidden = False
        self.raised = 0
        self.monitor = SimpleNamespace(id="mon-1", pattern_id="pat-1", dataset_id=None)
        world = self

        class Graph:
            async def match(self, definition: Any, recipient: Any) -> Any:
                nodes, edges = world.match
                return SimpleNamespace(nodes=[SimpleNamespace(id=n) for n in nodes],
                                       edges=[SimpleNamespace(id=e) for e in edges])  # fmt: skip

        class Patterns:
            async def get_authorized(self, pattern_id: str, principal: Any, *, version: int | None = None) -> Any:
                return SimpleNamespace(definition={}, name="watched")

        class Monitors:
            async def set_status(self, *args: Any, **kwargs: Any) -> None:
                return None

        async def record_match(**kwargs: Any) -> Any:
            if world.hidden:
                return None
            world.raised += 1
            return SimpleNamespace(id=f"alert-{world.raised}", rule_id=kwargs["rule_id"])

        monkeypatch.setattr(evaluation, "record_match", record_match)
        self.kwargs = dict(graph=Graph(), monitor_store=Monitors(), pattern_store=Patterns(), alert_store=None,
                           audit=None, valkey=self.valkey, investigation_id=None)  # fmt: skip

    async def run(self) -> int:
        alerts = await evaluation.match_monitor(self.monitor, SimpleNamespace(id="owner", org_unit="u"), **self.kwargs)
        return len(alerts)


async def test_an_unchanged_match_raises_once_as_before(monkeypatch: pytest.MonkeyPatch) -> None:
    world = World(monkeypatch)
    world.match = (["n1", "n2"], ["e1"])
    assert [await world.run(), await world.run()] == [1, 0]


async def test_a_watch_alerts_again_when_its_match_goes_away_and_comes_back(monkeypatch: pytest.MonkeyPatch) -> None:
    """The same ids return (a link withdrawn, then restored): one alert, nothing while it is gone, one alert again."""
    world = World(monkeypatch)
    world.match = (["n1", "n2"], ["e1"])
    assert await world.run() == 1
    world.match = ([], [])
    assert await world.run() == 0
    world.match = (["n1", "n2"], ["e1"])
    assert await world.run() == 1, "the returning match was silenced by the signature of the one before it went away"


async def test_a_match_dropped_as_hidden_does_not_silence_it_once_it_can_be_raised(monkeypatch: pytest.MonkeyPatch) -> None:
    """`record_match` raises nothing for a match with a node the owner may not see; once it can be raised, it is."""
    world = World(monkeypatch)
    world.match = (["n1", "n2"], ["e1"])
    world.hidden = True
    assert await world.run() == 0
    world.hidden = False
    assert await world.run() == 1, "the match dropped as hidden had already written its signature"


async def test_forgetting_the_signatures_clears_every_watch_s_and_nothing_else() -> None:
    valkey = FakeValkey()
    await valkey.set("monitor:last_signature:a", "x")
    await valkey.set("monitor:last_signature:b", "y")
    await valkey.set("monitor:running:a", "lock")
    await valkey.set("cache:graph:1", "kept")
    assert await evaluation.forget_monitor_signatures(valkey) == 2  # type: ignore[arg-type]
    assert sorted(valkey.data) == ["cache:graph:1", "monitor:running:a"]


async def test_a_revert_forgets_the_watches_signatures(monkeypatch: pytest.MonkeyPatch) -> None:
    """The revert's one construction (`build_revert_deps`) clears them with the kept results, so a watch whose match a
    reverted load took away alerts again when it is loaded again."""
    from scripts import revert_load

    cleared: list[str] = []

    async def caches(client: Any) -> None:
        cleared.append("caches")

    monkeypatch.setattr(revert_load, "invalidate_every_cache", caches)
    monkeypatch.setattr(revert_load, "WorkingSetReverter", lambda *a, **k: None)
    monkeypatch.setattr(revert_load, "WorkingSetService", lambda *a, **k: None)
    monkeypatch.setattr(revert_load, "ValkeyWorkingSetStore", lambda *a, **k: None)
    valkey = FakeValkey()
    await valkey.set("monitor:last_signature:mon-1", "sig")
    deps = revert_load.build_revert_deps(
        scheme=None, graph=None, analytics=None, ledger=None, held_rows=None, alerts=None, audit=None,
        history=None, valkey=valkey,
    )  # type: ignore[arg-type]  # fmt: skip
    await deps.invalidate_caches()
    assert cleared == ["caches"]
    assert valkey.data == {}, "the revert left the watch's signature, so the reloaded match would stay silent"
