"""`GraphPort.reaching` for the stand-in graphs (R254), over what the reader sees: the subjects,
nodes and links a stand-in has already judged by the adapters' access predicate. It answers as
the adapter does (`tests/conformance/graph_port/test_suite.py`, the `reaching` cases): the node of
the type the fewest links away, then the smallest id; never the subject itself; a subject the reader
may not see is not answered. It refuses what the port refuses (`ports.graph.check_reach`, rule 15).
Not a test module."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from typing import Any, TypeVar

from ports.graph import check_reach

N = TypeVar("N")


def reach(
    node_ids: Sequence[str],
    steps: int,
    target_type: str,
    seen: Mapping[str, Any],
    links: Iterable[tuple[str, str]],
    *,
    as_node: Callable[[Any], N] = lambda n: n,
) -> dict[str, N]:
    """`seen`: each node the reader may see, by id (each with a `type`); `links`: the ends of each
    link the reader may see, both ends among `seen`."""
    check_reach(node_ids, steps)
    adjacent: dict[str, set[str]] = {}
    for a, b in links:
        adjacent.setdefault(a, set()).add(b)
        adjacent.setdefault(b, set()).add(a)
    found: dict[str, N] = {}
    for subject in dict.fromkeys(node_ids):
        if subject not in seen:
            continue
        frontier, walked = {subject}, {subject}
        for _ in range(steps):
            frontier = {b for a in frontier for b in adjacent.get(a, ()) if b not in walked}
            hits = sorted(i for i in frontier if seen[i].type == target_type)
            if hits:
                found[subject] = as_node(seen[hits[0]])
                break
            walked |= frontier
    return dict(sorted(found.items()))
