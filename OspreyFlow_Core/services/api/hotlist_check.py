"""`POST /v1/investigations/{id}/hotlists/check` (R53, the owner's ruling of 3 December 2026): how
many values in the case a hotlist entry would match today, before it is kept, so a value too broad
is seen at once.

**Read as the person** (R53; rules 3 and 4). Every item is read with `GraphPort.list_nodes` as the
reader, scoped to the case's datasets (`get_principal`), so the store's own access filter decides
what is looked at: a value held only by items the reader may not see is never counted, never shown,
and the answer is byte for byte the one for a value nobody holds (`test_hotlist_values_route.py`; on
the real store, `test_hotlist_values_route_store.py`). Nothing here filters after reading.

**Never a silent cut** (rule 2). `list_nodes` is paged until each kind's `next_cursor` is `None` (a
wholly hidden page does not end it). Past `CHECK_LIMIT` items read, the check stops and says so
(`complete: false`, with the limit): the page says "at least" and suggests looking in one kind.
`shown` is the first `SHOWN` matching values in order, and says how many there are in `values`.
"""

from __future__ import annotations

from ports.graph import GraphPort
from schemas.domain import OntologySchema, Principal

from .hotlist_values import LOOK_IN_ANY, entry_test, hotlist_kinds, identifier_values
from .watch_routes import HotlistCheck, HotlistCheckShown

#: The most items one check reads, over every kind it looks in.
CHECK_LIMIT = 100_000
#: Items per `list_nodes` page.
PAGE_SIZE = 500
#: How many matching values the answer names.
SHOWN = 20


async def check_values(
    graph: GraphPort,
    reader: Principal,
    ontology: OntologySchema,
    *,
    value: str,
    match: str,
    look_in: str,
) -> HotlistCheck:
    """The check for one entry, as `reader`; `ValueRefused` (in words) for an entry the service will
    not take."""
    test = entry_test(value, match, look_in, ontology)
    kinds = hotlist_kinds(ontology) if look_in == LOOK_IN_ANY else [look_in]
    found: dict[str, str] = {}
    read = 0
    complete = True
    for kind in kinds:
        cursor: str | None = None
        while complete:
            page = await graph.list_nodes(kind, reader, cursor=cursor, limit=PAGE_SIZE)
            for node in page.nodes:
                read += 1
                if read > CHECK_LIMIT:
                    complete = False
                    break
                for stored in identifier_values(node.type, node.properties, ontology):
                    if stored not in found and test.matches(node.type, stored):
                        found[stored] = node.type
            if page.next_cursor is None:
                break
            cursor = page.next_cursor
        if not complete:
            break
    shown = [HotlistCheckShown(value=v, kind=found[v]) for v in sorted(found)[:SHOWN]]
    return HotlistCheck(values=len(found), complete=complete, limit=CHECK_LIMIT, shown=shown)


__all__ = ["CHECK_LIMIT", "PAGE_SIZE", "SHOWN", "check_values"]
