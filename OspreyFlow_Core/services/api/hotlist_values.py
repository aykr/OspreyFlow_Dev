"""What a hotlist entry looks at, and its test on one item (R53, the owner's ruling of 3 December
2026; ADR-038 Amendment 1, drafted for the owner).

An entry is a value, how to match it (`value_match.value_matcher`) and where to look: **any
identifier** (`LOOK_IN_ANY`) or **one kind** of item, named as the domain model names it. Both the
evaluator (`evaluation.evaluate_hotlists_for_entry`, as a load is checked) and the check
(`hotlist_check.check_values`, before saving) read an item's values through `identifier_values` and
judge them with `EntryTest`, so what the check counts is what a load would raise.

**An item's identifier values** are what a hotlist has always watched (`evaluation.watched_values`:
`value_normalised`, an account's number in the `account_ref` form) and every property its type
declares as an identifier (`EntityTypeDef.identifiers`), as a sentence rule's "on a hotlist" reads
them (`rule_sentences._identifiers`). **The kinds one may look in** are the types that hold any:
those declaring an identifier, or a property a hotlist has always watched.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping

from schemas.domain import Hotlist, OntologySchema

from .value_match import MATCH_KINDS, MatchKind, ValueRefused, value_matcher

LOOK_IN_ANY = "any"
_ALWAYS_WATCHED = ("value_normalised", "account_number")


def hotlist_kinds(ontology: OntologySchema) -> list[str]:
    """The kinds of item a hotlist may look in, by the domain model's names, sorted."""
    return sorted(
        t.name
        for t in ontology.entity_types
        if t.identifiers or any(p.name in _ALWAYS_WATCHED for p in t.properties)
    )


def identifier_values(
    node_type: str | None, properties: Mapping[str, object], ontology: OntologySchema | None
) -> set[str]:
    """An item's identifier values: what a hotlist has always watched, and its type's declared
    identifiers."""
    from .evaluation import watched_values

    found = watched_values(properties)
    if ontology is not None and node_type is not None:
        declared = ontology.entity_type(node_type)
        if declared is not None:
            for name in declared.identifiers:
                value = properties.get(name)
                if isinstance(value, str) and value.strip():
                    found.add(value)
    return found


class EntryTest:
    """One entry's test: `matches(kind, value)`, for a value of an item of `kind`. Built by
    `entry_test`."""

    def __init__(self, look_in: str, predicate: Callable[[str], bool]) -> None:
        self.look_in = look_in
        self._predicate = predicate

    def looks_at(self, kind: str | None) -> bool:
        return self.look_in == LOOK_IN_ANY or kind == self.look_in

    def matches(self, kind: str | None, value: str) -> bool:
        return self.looks_at(kind) and self._predicate(value)


def entry_test(value: str, match: str, look_in: str, ontology: OntologySchema | None) -> EntryTest:
    """The test for an entry; `ValueRefused` in words for one the service will not take: an empty
    value, a pattern the engine cannot run, an unknown way to match, or a kind with nothing to look
    in. With no domain model to hand (`None`, an evaluator given none), the kind is not checked: the
    entry was checked when it was kept."""
    if match not in MATCH_KINDS:
        raise ValueRefused(
            "Choose how to match the value: exactly, starts with, contains, or a pattern."
        )
    if look_in != LOOK_IN_ANY and ontology is not None and look_in not in hotlist_kinds(ontology):
        raise ValueRefused(
            f"“{look_in}” is not a kind of item a hotlist can look in here. Choose any "
            "identifier, or one of the kinds offered."
        )
    predicate = value_matcher(value, match)  # type: ignore[arg-type]
    return EntryTest(look_in, predicate)


def sentence_hotlists(
    hotlists: list[Hotlist], ontology: OntologySchema | None
) -> tuple[frozenset[str], tuple[EntryTest, ...]]:
    """A sentence rule's "on one of the author's hotlists" (`rule_sentences`), from the author's
    hotlists: the active exact entries on any identifier as a set of values, looked up as they
    always were, and every other active entry as its test (R53). An entry the engine no longer
    takes is left out, as the evaluator leaves it out of a load."""
    exact: set[str] = set()
    tests: list[EntryTest] = []
    for hotlist in hotlists:
        if hotlist.status != "active":
            continue
        if hotlist.match == "exact" and hotlist.look_in == LOOK_IN_ANY:
            exact.add(hotlist.identifier)
            continue
        try:
            tests.append(entry_test(hotlist.identifier, hotlist.match, hotlist.look_in, ontology))
        except ValueRefused:
            continue
    return frozenset(exact), tuple(tests)


__all__ = [
    "LOOK_IN_ANY",
    "EntryTest",
    "MatchKind",
    "entry_test",
    "hotlist_kinds",
    "identifier_values",
    "sentence_hotlists",
]
