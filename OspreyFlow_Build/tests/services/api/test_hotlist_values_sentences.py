"""A sentence rule's "on one of the author's hotlists" (ADR-038, R53): every kind of hotlist entry counts, as it does when a
load is checked, not only an exact one, and an entry's Look in is kept to. Pure, with `test_rule_sentences.py`'s fakes.

What a mistake would do, and the case that catches it: a starts-with or pattern entry read as an exact value (it would match
nothing, or a value that happens to equal the typed prefix): `test_on_a_hotlist_honours_every_kind_of_entry`; Look in
ignored: `test_on_a_hotlist_keeps_to_an_entrys_look_in`; the author's entries split wrongly between the exact set and the
tests: `test_the_authors_entries_are_split_by_kind`."""

from __future__ import annotations

from datetime import UTC, date, datetime

from schemas.domain import Hotlist
from schemas.sentences import RuleSentence
from services.api.hotlist_values import sentence_hotlists
from services.api.rule_sentences import preview_sentence
from tests.services.api.test_rule_sentences import AUTHOR, NOW, ONTOLOGY, _ctx, _Graph, _node


def _entry(value: str, match: str = "exact", look_in: str = "any") -> Hotlist:
    return Hotlist(id=f"h-{value}", identifier=value, owner_id=AUTHOR.id, review_date=date(2027, 1, 1),
                   created_at=datetime(2026, 12, 3, tzinfo=UTC), match=match, look_in=look_in)  # type: ignore[arg-type]  # fmt: skip


GRAPH = _Graph([_node("phone", "Endpoint", value_normalised="+447700900310"),
                _node("other", "Endpoint", value_normalised="+447700900999")], [])  # fmt: skip
ON_A_HOTLIST = RuleSentence(subject="Endpoint", relationship={"kind": "on_hotlist"})  # type: ignore[arg-type]


async def _raised(*entries: Hotlist) -> list[str]:
    hotlisted, tests = sentence_hotlists(list(entries), ONTOLOGY)
    ctx = _ctx(GRAPH, None, hotlisted=hotlisted, hotlist_tests=tests)
    return [e.node_id for e in (await preview_sentence(ON_A_HOTLIST, AUTHOR, ctx, now=NOW)).examples]


async def test_on_a_hotlist_honours_every_kind_of_entry() -> None:
    assert await _raised(_entry("+447700900310")) == ["phone"]
    assert await _raised(_entry("07700 900 3", "starts_with")) == ["phone"]
    assert await _raised(_entry("900 99", "contains")) == ["other"]
    assert await _raised(_entry(r"^\+4477009003\d\d$", "pattern")) == ["phone"]


async def test_on_a_hotlist_keeps_to_an_entrys_look_in() -> None:
    assert await _raised(_entry("+447700900310", look_in="Person")) == []
    assert await _raised(_entry("+447700900310", look_in="Endpoint")) == ["phone"]


def test_the_authors_entries_are_split_by_kind() -> None:
    stopped = _entry("+447700900999").model_copy(update={"status": "stopped"})
    refused = _entry(r"(a)\1", "pattern")
    hotlisted, tests = sentence_hotlists(
        [_entry("07700 900310"), _entry("+44", "starts_with"), stopped, refused], ONTOLOGY
    )
    assert hotlisted == frozenset({"07700 900310"})  # as kept: the store keeps an exact entry canonical
    assert len(tests) == 1  # the starts-with; a stopped entry and one the engine refuses are left out
