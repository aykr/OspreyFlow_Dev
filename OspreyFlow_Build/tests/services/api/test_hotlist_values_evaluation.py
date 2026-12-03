"""Hotlists that take any value, as a load is checked (R53, the owner's ruling of 3 December 2026; ADR-038 Amendment 1,
drafted): `evaluate_hotlists_for_entry` matches every kind of entry (exact, starts with, contains, a pattern) on the load's
touched items, in the place it looks (any identifier, or one kind), as today's exact match runs.

Pure, with `test_evaluation_touched_nodes.py`'s fakes (each refuses what the real one refuses), the graph's items given a
type. What a mistake would do, and the case that catches it:

- a kind other than exact never raising: the three `_raises_` cases;
- Look in ignored: `test_look_in_one_kind_leaves_another_kinds_value_alone`;
- a type's declared identifier not looked in for "any": `test_any_identifier_looks_in_a_types_declared_identifiers`;
- a pattern stalling the load: `test_a_pattern_that_stalls_a_backtracking_engine_does_not_stall_the_load`;
- an entry kept before a limit was lowered stopping every other hotlist, or matching nothing in silence: `test_an_entry_the_engine_now_refuses_is_stopped_alone_with_its_reason`;
- the disclosure barrier moved (ADR-038's addendum): `test_the_owner_is_the_recipient_for_every_kind`;
- another dataset's item matched: `test_another_datasets_item_never_matches_a_pattern`.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, date, datetime
from types import SimpleNamespace
from typing import Any

import pytest

from ontology.loader import load_default_ontology
from schemas.domain import Hotlist, Principal
from services.api.evaluation import evaluate_hotlists_for_entry
from services.api.watch_status import stopped_why
from tests.services.api.test_evaluation_touched_nodes import (  # noqa: F401 - `recorded` is a fixture, taken by name
    OWNER,
    SCHEME,
    _entry,
    _Graph,
    _Hotlists,
    _reaches_all,
    _Valkey,
    recorded,
)

ONTOLOGY = load_default_ontology()


class _TypedGraph(_Graph):
    """`_Graph`, each item also carrying its `type` (default `Endpoint`), as a real `Node` does."""

    async def get_nodes(self, ids: Sequence[str], principal: Principal) -> list[Any]:
        found = await super().get_nodes(ids, principal)
        return [SimpleNamespace(**vars(n), type=self.nodes[n.id].get("type", "Endpoint")) for n in found]


def _entry_of(n: int, value: str, match: str, look_in: str = "any", dataset_id: str | None = None) -> Hotlist:
    return Hotlist(
        id=f"h{n}", identifier=value, owner_id=OWNER.id, review_date=date(2027, 1, 1),
        created_at=datetime(2026, 12, 3, tzinfo=UTC), match=match, look_in=look_in,  # type: ignore[arg-type]
        dataset_id=dataset_id,
    )  # fmt: skip


class _TellingHotlists(_Hotlists):
    """`_Hotlists`, also keeping each status it is told, with the hotlist and the reason."""

    def __init__(self, *hotlists: Hotlist) -> None:
        super().__init__(*hotlists)
        self.told: list[tuple[str, str, str | None]] = []

    async def set_status(self, hotlist_id: str, status: str, detail: str | None = None) -> None:
        await super().set_status(hotlist_id, status, detail)
        self.told.append((hotlist_id, status, detail))


async def _run(nodes: dict[str, dict[str, Any]], *hotlists: Hotlist, store: _Hotlists | None = None) -> list[Any]:
    async def owner(owner_id: str) -> Principal | None:
        return OWNER

    return await evaluate_hotlists_for_entry(
        _entry(list(nodes)), graph=_TypedGraph(nodes),  # type: ignore[arg-type]
        scheme=SCHEME, hotlist_store=store or _Hotlists(*hotlists),  # type: ignore[arg-type]
        alert_store=None, audit=None, valkey=_Valkey(),  # type: ignore[arg-type]
        principal_for_owner=owner, policy="strict", reaches_dataset=_reaches_all, ontology=ONTOLOGY,
    )  # fmt: skip


PHONES = {
    "n1": {"properties": {"value_normalised": "+447700900418"}},
    "n2": {"properties": {"value_normalised": "+447700900518"}},
}


async def test_starts_with_raises_on_the_stored_form(recorded: list[dict[str, Any]]) -> None:
    await _run(PHONES, _entry_of(1, "07700 900 4", "starts_with"))
    assert [c["triggering_node_ids"] for c in recorded] == [["n1"]]


async def test_contains_raises_ignoring_spaces(recorded: list[dict[str, Any]]) -> None:
    await _run(PHONES, _entry_of(1, "900 5", "contains"))
    assert [c["triggering_node_ids"] for c in recorded] == [["n2"]]


async def test_a_pattern_raises_on_the_stored_form(recorded: list[dict[str, Any]]) -> None:
    await _run(PHONES, _entry_of(1, r"^\+4477009004\d\d$", "pattern"))
    assert [c["triggering_node_ids"] for c in recorded] == [["n1"]]


async def test_an_exact_entry_matches_as_it_always_has(recorded: list[dict[str, Any]]) -> None:
    await _run(PHONES, _entry_of(1, "+447700900518", "exact"))
    assert [c["triggering_node_ids"] for c in recorded] == [["n2"]]


async def test_look_in_one_kind_leaves_another_kinds_value_alone(recorded: list[dict[str, Any]]) -> None:
    nodes = {
        "p1": {"type": "Person", "properties": {"prison_number": "A1234BC"}},
        "e1": {"type": "Endpoint", "properties": {"value_normalised": "A1234BC"}},
    }
    await _run(nodes, _entry_of(1, "A1234", "starts_with", look_in="Person"))
    assert [c["triggering_node_ids"] for c in recorded] == [["p1"]]


async def test_any_identifier_looks_in_a_types_declared_identifiers(recorded: list[dict[str, Any]]) -> None:
    nodes = {"p1": {"type": "Person", "properties": {"prison_number": "A1234BC", "family_name": "A1234BC"}}}
    await _run(nodes, _entry_of(1, "A1234BC", "exact"))
    assert [c["triggering_node_ids"] for c in recorded] == [["p1"]]
    recorded.clear()
    nodes = {"p1": {"type": "Person", "properties": {"family_name": "A1234BC"}}}  # a name is not an identifier
    await _run(nodes, _entry_of(1, "A1234BC", "exact"))
    assert recorded == []


async def test_a_pattern_that_stalls_a_backtracking_engine_does_not_stall_the_load(recorded: list[dict[str, Any]]) -> None:
    nodes = {"n1": {"properties": {"value_normalised": "a" * 20_000 + "b"}}}
    await _run(nodes, _entry_of(1, r"(a+)+$", "pattern"))
    assert recorded == []


async def test_an_entry_the_engine_now_refuses_is_stopped_alone_with_its_reason(
    recorded: list[dict[str, Any]], caplog: pytest.LogCaptureFixture
) -> None:
    """A pattern kept before (say) a limit was lowered or RE2 was upgraded: never a silent non-match (the owner's RE2 ruling,
    3 December 2026; the review's W2). That hotlist is stopped with its reason, which its owner is shown beside it, as an
    unreachable owner's is (ADR-044 Amendment 1); the load's other hotlists still run."""
    store = _TellingHotlists(_entry_of(1, r"(a)\1", "pattern"), _entry_of(2, "+447700900418", "exact"))
    await _run(PHONES, store=store)
    assert [c["rule_id"] for c in recorded] == ["hotlist:h2"]
    assert [t for t in store.told if t[0] == "h1"] == [("h1", "stopped", "value_refused")]
    assert [t for t in store.told if t[0] == "h2"] == [("h2", "active", None)]
    assert stopped_why("value_refused") == (
        "Its value is no longer one OspreyFlow can match, so it finds nothing. Keep it again in a form that is taken."
    )
    assert "hotlist:h1" in caplog.text


async def test_the_owner_is_the_recipient_for_every_kind(recorded: list[dict[str, Any]]) -> None:
    await _run(PHONES, _entry_of(1, "0770", "starts_with"), _entry_of(2, "900", "contains"), _entry_of(3, r"\d", "pattern"))
    assert recorded and all(c["recipient"].id == OWNER.id for c in recorded)
    assert {c["policy"] for c in recorded} == {"strict"}


async def test_another_datasets_item_never_matches_a_pattern(recorded: list[dict[str, Any]]) -> None:
    nodes = {"n1": {"properties": {"value_normalised": "+447700900418"}, "datasets": ["ds-other"]}}
    await _run(nodes, _entry_of(1, r"9004", "pattern", dataset_id="ds-1"))
    assert recorded == []
