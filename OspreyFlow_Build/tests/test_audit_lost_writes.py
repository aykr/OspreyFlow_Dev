"""The lost-write audit (`scripts/audit_lost_writes.py`, owner ruling R245, 10 December 2026): does
the graph store hold what each unreverted load's ledger record says it created?

Pure: the ledger and the store are fakes. The store fake answers as the real adapter's
`stored_writes` and `stored_link_states` do: an id it does not hold is simply absent from the
answer (no error, no `None` entry), and an id it holds is present whatever its flags (reverted,
superseded).
That absence is the shape a lost transaction leaves behind, so the fake models it rather than an
error the real store never raises. What a mistake would do, and the case that catches it:

- taking the ledger's count as the store's, so a load that stored nothing reads as whole
  (`test_a_load_whose_transaction_was_lost_shows_every_reported_element_missing`);
- one node missing from an otherwise whole load going unreported
  (`test_one_missing_node_is_reported_and_the_other_loads_stay_whole`);
- a reverted or superseded node counted as missing, so every reverted-then-rewritten load reads as
  a loss (`test_a_reverted_or_superseded_element_is_found_not_missing`);
- the exit status saying "whole" while a load is short
  (`test_the_exit_status_is_1_when_any_load_is_short_and_0_when_none_is`);
- an id printed, so the table says which elements exist
  (`test_the_table_gives_counts_per_load_and_never_an_id`);
- the script reaching ArcadeDB's default port on the host
  (`test_without_store_settings_it_refuses_before_opening_anything`);
- the ledger opened able to write (`test_the_ledger_is_opened_read_only_by_the_server`).

What only a live run shows, and is not proved here: that the ledger's SQL leaves out reverted
records, and that Postgres refuses a write on the read-only connection. The one run on `sweep`
(B-lw's report of 10 December 2026) is the live reading.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime

import pytest
from scripts import audit_lost_writes as audit_mod
from scripts.audit_lost_writes import LedgerLoad, LoadAudit, audit, exit_status, table

from ports.graph import StoredLink, StoredNode

STARTED = datetime(2026, 12, 9, 22, 0, tzinfo=UTC)


def _load(
    load_id: str, nodes: Sequence[str], links: Sequence[str] = (), *, recipe: str = "r"
) -> LedgerLoad:
    return LedgerLoad(
        run_id=f"run-{load_id}",
        case="case-1",
        recipe_id=recipe,
        load_id=load_id,
        started_at=STARTED,
        nodes_created=len(nodes),
    )


class FakeLedger:
    """The unreverted loads and, by load id, the ids each record lists."""

    def __init__(self, loads: dict[str, tuple[list[str], list[str]]]) -> None:
        self._loads = loads
        self.asked: list[str] = []

    async def unreverted_loads(self) -> list[LedgerLoad]:
        return [_load(load_id, nodes, links) for load_id, (nodes, links) in self._loads.items()]

    async def created_ids(self, load_id: str) -> tuple[list[str], list[str]]:
        self.asked.append(load_id)
        nodes, links = self._loads[load_id]
        return list(nodes), list(links)


class FakeStore:
    """As the adapter's `stored_writes` / `stored_link_states`: an id not held is absent."""

    def __init__(
        self,
        nodes: dict[str, StoredNode] | None = None,
        links: dict[str, StoredLink] | None = None,
    ) -> None:
        self._nodes = nodes or {}
        self._links = links or {}

    async def stored_writes(self, node_ids: Sequence[str]) -> dict[str, StoredNode]:
        return {n: self._nodes[n] for n in node_ids if n in self._nodes}

    async def stored_link_states(
        self, edge_ids: Sequence[str], *, edge_type: str | None = None
    ) -> dict[str, StoredLink]:
        return {e: self._links[e] for e in edge_ids if e in self._links}


def _live(load_id: str) -> StoredNode:
    return StoredNode(load_id=load_id, reverted=False)


LINK = StoredLink(reverted=False, superseded=False)


async def test_a_load_whose_transaction_was_lost_shows_every_reported_element_missing() -> None:
    """R5's shape on `sweep`: the ledger lists the load's nodes and links, the store holds none."""
    ledger = FakeLedger({"L5": (["n1", "n2", "n3"], ["e1", "e2"])})
    [row] = await audit(ledger, FakeStore())
    assert (row.nodes_reported, row.nodes_found, row.nodes_missing) == (3, 0, 3)
    assert (row.links_reported, row.links_found, row.links_missing) == (2, 0, 2)
    assert row.short


async def test_one_missing_node_is_reported_and_the_other_loads_stay_whole() -> None:
    ledger = FakeLedger({"A": (["a1", "a2"], ["ea"]), "B": (["b1", "b2", "b3"], ["eb"])})
    store = FakeStore(
        nodes={"a1": _live("A"), "a2": _live("A"), "b1": _live("B"), "b3": _live("B")},
        links={"ea": LINK, "eb": LINK},
    )
    by_load = {r.load.load_id: r for r in await audit(ledger, store)}
    assert (by_load["A"].nodes_missing, by_load["A"].links_missing) == (0, 0)
    assert not by_load["A"].short
    assert (by_load["B"].nodes_reported, by_load["B"].nodes_found) == (3, 2)
    assert by_load["B"].nodes_missing == 1
    assert by_load["B"].short


async def test_a_reverted_or_superseded_element_is_found_not_missing() -> None:
    """A later revert or correction flags an element; it does not take it out of the store."""
    ledger = FakeLedger({"A": (["a1", "a2"], ["ea"])})
    store = FakeStore(
        nodes={
            "a1": StoredNode(load_id="A", reverted=True),
            "a2": StoredNode(load_id="later", reverted=False, superseded=True, superseded_by="x"),
        },
        links={"ea": StoredLink(reverted=True, superseded=True)},
    )
    [row] = await audit(ledger, store)
    assert (row.nodes_found, row.nodes_missing, row.links_missing) == (2, 0, 0)


async def test_an_id_listed_twice_in_a_record_counts_once() -> None:
    ledger = FakeLedger({"A": (["a1", "a1"], [])})
    [row] = await audit(ledger, FakeStore(nodes={"a1": _live("A")}))
    assert (row.nodes_reported, row.nodes_found, row.nodes_missing) == (1, 1, 0)


async def test_the_exit_status_is_1_when_any_load_is_short_and_0_when_none_is() -> None:
    whole = await audit(FakeLedger({"A": (["a1"], [])}), FakeStore(nodes={"a1": _live("A")}))
    assert exit_status(whole) == 0
    short = await audit(
        FakeLedger({"A": (["a1"], []), "B": (["b1"], [])}), FakeStore(nodes={"a1": _live("A")})
    )
    assert exit_status(short) == 1


async def test_the_table_gives_counts_per_load_and_never_an_id() -> None:
    ledger = FakeLedger(
        {"LOAD-A": (["node-secret-1"], ["edge-secret-1"]), "LOAD-B": (["node-secret-2"], [])}
    )
    rows = await audit(
        ledger,
        FakeStore(nodes={"node-secret-1": _live("LOAD-A")}, links={"edge-secret-1": LINK}),
    )
    text = "\n".join(table(rows))
    assert "node-secret" not in text and "edge-secret" not in text
    assert "LOAD-A" in text and "LOAD-B" in text
    [b_line] = [line for line in text.splitlines() if "LOAD-B" in line]
    # reported, found, missing for the nodes, in that order, then the links
    assert b_line.split()[-6:] == ["1", "0", "1", "0", "0", "0"]
    assert "1 of 2 load(s) short" in text


async def test_without_store_settings_it_refuses_before_opening_anything(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    for name in audit_mod.STORE_SETTINGS:
        monkeypatch.delenv(name, raising=False)

    async def _never(*_a: object, **_k: object) -> None:
        raise AssertionError("a store was opened")

    monkeypatch.setattr(audit_mod, "open_ledger", _never)
    assert await audit_mod._main() == 64
    assert "No store settings" in capsys.readouterr().out


def test_the_ledger_is_opened_read_only_by_the_server() -> None:
    """The server, not this script's good manners, refuses a write: every transaction on the
    connection starts read only."""
    settings = audit_mod.READ_ONLY_SERVER_SETTINGS
    assert settings["default_transaction_read_only"] == "on"


def test_a_load_audit_is_short_only_when_something_is_missing() -> None:
    load = _load("A", ["a"])
    assert not LoadAudit(load, 1, 1, 0, 0).short
    assert LoadAudit(load, 1, 0, 0, 0).short
    assert LoadAudit(load, 0, 0, 1, 0).short
