"""Access control compiled into a SQL predicate — injected into the `WHERE`
clause before aggregation, never applied to a result after the fact
(`00_ARCHITECTURE.md` §2.2).

Mirrors `adapters/graph_arcadedb/access_filter.py`'s two axes exactly: both
adapters enforce the same `Handling` model against the same
`HandlingScheme` (`01_DOMAIN_MODEL.md` §2.2), so the same principal must see
the same records whichever store answers the query.
"""

from __future__ import annotations

import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import cast

from ontology.errors import HandlingSchemeError
from ontology.handling import HandlingScheme, merge_handling
from schemas.domain import Handling, Principal
from schemas.units import units_of


@dataclass(frozen=True)
class SqlPredicate:
    where: str
    params: list[object] = field(default_factory=list)


def _in_clause(column: str, values: list[str]) -> tuple[str, list[object]]:
    if not values:
        # An empty allowed/receivable set must exclude every row, not match
        # every row — the same default-deny an unrecognised clearance gets
        # in the graph adapter.
        return "FALSE", []
    placeholders = ",".join("?" for _ in values)
    return f"{column} IN ({placeholders})", list(values)


class AccessFilter:
    def __init__(self, scheme: HandlingScheme) -> None:
        self._scheme = scheme
        self._rank = {c: i for i, c in enumerate(scheme.classification)}
        self._restricted_codes = {
            code
            for code, defn in scheme.handling_codes.items()
            if defn.dissemination == "restricted"
        }
        self._non_restricted_codes = [
            code for code in scheme.handling_codes if code not in self._restricted_codes
        ]

    def allowed_classifications(self, principal: Principal) -> list[str]:
        principal_rank = self._rank.get(principal.clearance)
        if principal_rank is None:
            return []
        return [c for c, rank in self._rank.items() if rank <= principal_rank]

    def _receivable_restricted_codes(self, principal: Principal) -> list[str]:
        return [c for c in principal.receivable_handling_codes if c in self._restricted_codes]

    def predicate(self, principal: Principal, prefix: str = "") -> SqlPredicate:
        """The scheme's access rule over one handling's four columns,
        `{prefix}handling_classification`, `{prefix}handling_code`, `{prefix}owning_unit` and
        `{prefix}originator`. The prefix is one of
        this module's own constants, never a caller's text. A row whose columns are `NULL` (a
        handling not known) or hold a marking the scheme does not define passes for no principal
        (ADR-010 Amendment 3 decision 3). Each column is asked `IS NOT NULL` first, so every part
        after it compares known values and the whole is a plain true or false, never SQL's unknown,
        even under a `NOT`, in DuckDB and ClickHouse alike."""
        if prefix not in _END_PREFIXES:
            raise ValueError("not a handling's column prefix")
        classification_sql, classification_params = _in_clause(
            f"{prefix}handling_classification", self.allowed_classifications(principal)
        )
        non_restricted_sql, non_restricted_params = _in_clause(
            f"{prefix}handling_code", self._non_restricted_codes
        )
        receivable_sql, receivable_params = _in_clause(
            f"{prefix}handling_code", self._receivable_restricted_codes(principal)
        )
        known = " AND ".join(
            f"{prefix}{column} IS NOT NULL"
            for column in ("handling_classification", "handling_code", "owning_unit", "originator")
        )
        # R89: the record's unit among the person's units (`schemas.units`), never one unit by hand.
        owning_sql, owning_params = _in_clause(f"{prefix}owning_unit", units_of(principal))
        originator_sql, originator_params = _in_clause(f"{prefix}originator", units_of(principal))
        where = (
            f"{known} AND ({classification_sql})"
            f" AND (({non_restricted_sql}) OR (({receivable_sql}) AND"
            f" (({owning_sql}) OR ({originator_sql}))))"
        )
        params = [
            *classification_params,
            *non_restricted_params,
            *receivable_params,
            *owning_params,
            *originator_params,
        ]
        return SqlPredicate(where, params)

    def event_predicate(self, principal: Principal) -> SqlPredicate:
        """Who reads an event (ADR-010 Amendment 3 decision 2): a principal who may read its own
        handling (the link's) **and** its source's **and** its target's, the same rule asked three
        times. Every event read of both adapters takes this, joined by AND to the event filter in
        the one `WHERE`, before anything is counted, bucketed, grouped, ordered or limited; so an
        event with an end the reader cannot see is neither counted nor named, and a filter naming
        that end answers as one naming a node no store holds (decision 4)."""
        parts = [self.predicate(principal, prefix) for prefix in _END_PREFIXES]
        return SqlPredicate(
            " AND ".join(f"({p.where})" for p in parts),
            [param for p in parts for param in p.params],
        )


#: The event's own handling (no prefix: the link's, also the geometries' and alerts' columns) and
#: its two ends' (ADR-010 Amendment 3 decision 1). The only prefixes `predicate` takes.
_END_PREFIXES = ("", "source_", "target_")

#: An end's handling columns, per end, in the order `EVENT_COLUMNS` lists them in both stores.
END_HANDLING_COLUMNS = tuple(
    f"{end}_{column}"
    for end in ("source", "target")
    for column in ("handling_classification", "handling_code", "owning_unit", "originator")
)


def end_handling_values(handling: object) -> list[object]:
    """An end's `Handling | None` as its four column values; `None` (not known) is four `NULL`s."""
    if handling is None:
        return [None, None, None, None]
    h = cast(Handling, handling)
    return [h.classification, h.handling_code, h.owning_unit, h.originator]


_last_seq = 0


def next_request_seq() -> int:
    """An increasing order for end-handling requests (ADR-010 Amendment 3 decision 7): the clock in
    nanoseconds, never repeated or going back within a process, so a later request for a node is
    always applied over an earlier one written by the same Conduit."""
    global _last_seq
    _last_seq = max(time.time_ns(), _last_seq + 1)
    return _last_seq


def end_handling_of(values: Sequence[object]) -> Handling | None:
    """Four column values back as an end's `Handling`; any `NULL` among them is not known."""
    if any(v is None for v in values):
        return None
    c, code, unit, originator = (str(v) for v in values)
    return Handling(classification=c, handling_code=code, owning_unit=unit, originator=originator)


#: ADR-010 Amendment 3 decision 7 (the review's must-fix 2, fail closed): an event naming a node
#: whose re-mark is waiting is read by no one until the request is applied, never at the looser
#: marking. Asked in every event read's own `WHERE`, beside the access predicate, in both dialects
#: (a plain `NOT IN` over the requests table).
NOT_WAITING = (
    "source_id NOT IN (SELECT node_id FROM end_handling_requests) "
    "AND target_id NOT IN (SELECT node_id FROM end_handling_requests)"
)

#: The four columns of an end, unprefixed (the requests' and the recorded markings' own).
MARKING_COLUMNS = ("handling_classification", "handling_code", "owning_unit", "originator")


def end_columns(end: str) -> list[str]:
    """The four columns of `end` (`"source"` or `"target"`) on an event."""
    return [f"{end}_{column}" for column in MARKING_COLUMNS]


def matching(columns: Sequence[str], values: Sequence[object]) -> tuple[str, list[object]]:
    """A clause matching rows whose `columns` hold exactly `values`, a `NULL` matched as `IS
    NULL`."""
    clauses: list[str] = []
    params: list[object] = []
    for column, value in zip(columns, values, strict=True):
        if value is None:
            clauses.append(f"{column} IS NULL")
        else:
            clauses.append(f"{column} = ?")
            params.append(value)
    return " AND ".join(clauses), params


def differs(left: Sequence[str], right: Sequence[str]) -> str:
    """A clause true where the columns `left` and `right` differ in any value, a `NULL` counted as a
    value of its own (an empty string is no marking either way, and reads as not known)."""
    pairs = zip(left, right, strict=True)
    return " OR ".join(f"coalesce({a}, '') <> coalesce({b}, '')" for a, b in pairs)


def reconciled_end(
    recorded: Sequence[object], written: Sequence[object], scheme: HandlingScheme
) -> list[object] | None:
    """ADR-010 Amendment 3 decision 7, the reconciliation (the review's must-fix 1): the end an
    event takes when it was written with `written` after its node's marking `recorded` was applied
    (a Studio run that matched the node before the re-mark and loaded after it). The join of the
    two, never lower than either; `None` when that is already what is written, so a pass finding
    nothing to change writes nothing. A recorded end not known makes the end not known; an end
    written not known takes the recorded marking (the node's own); a pair the scheme cannot join is
    not known (fail closed)."""
    node, event = end_handling_of(recorded), end_handling_of(written)
    if node is None:
        target = end_handling_values(None)
    elif event is None:
        target = end_handling_values(node)
    else:
        try:
            target = end_handling_values(merge_handling(node, event, scheme))
        except HandlingSchemeError:
            target = end_handling_values(None)
    return None if list(target) == list(written) else target
