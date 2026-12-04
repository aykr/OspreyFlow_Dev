"""Lane a1 (ADR-010 Amendment 3 decision 5): each event a Studio run writes carries the handling of each of its ends
as the graph store holds that node once the run's own node writes are made: the run's write for a node it created,
the stored node's own for one it matched. Never the link's handling put in for an end's, and never the row's
intended marking for a node the run only matched (the engine writes nothing onto a matched node).

What a mistake would do, and the case that catches it:

- the ends left unset, so every event of a real load is read by no one (decision 3), and the analytics pages go
  empty: `test_an_event_carries_its_created_ends_handlings`;
- the link's (or the row's) marking given to a matched end, so an event naming an OFFICIAL-SENSITIVE node is read
  by an OFFICIAL reader: `test_a_matched_end_carries_its_stored_handling_not_the_rows`;
- a matched end raised between the run's match and its events' load (decision 7), left at the old marking for good:
  `test_a_run_whose_matched_end_is_raised_before_its_events_load_reaches_the_raise_on_the_next_pass`.

Synthetic accounts only."""

from __future__ import annotations

from typing import Any

from services.api.studio_publish import load_with_rules

from adapters.analytics_duckdb.testing import duckdb_adapter
from adapters.media_objectstore.testing import InMemoryMediaStore
from schemas.analytics import EventFilter, EventListRequest, EventRecord, HistogramBucketing, HistogramRequest
from schemas.domain import Handling, Principal
from schemas.ingest import Recipe
from tests.ingest.recipe_test_support import (  # noqa: F401 (the autouse fixture)
    MergingGraph,
    local_staging,
)
from tests.ingest.test_load_record_created_and_merged import LOADER, ONTOLOGY, SCHEME, _recipe, _row


def _h(classification: str) -> Handling:
    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


def _marked(classification: str) -> Recipe:
    document = _recipe().model_dump(by_alias=True)
    document["defaults"]["handling"]["classification"] = classification
    return Recipe.model_validate(document)


async def _events(graph: Any, rows: list[dict[str, str]], load_id: str, recipe: Recipe) -> list[EventRecord]:
    report, events, _held = await load_with_rules(
        recipe, rows, LOADER, graph=graph, ontology=ONTOLOGY, load_id=load_id, investigation_scope="case-1",
        source="private_cash.csv", media=InMemoryMediaStore(), rules=None, scheme=SCHEME,
    )  # fmt: skip
    assert report.rejections == [], report.rejections
    return events


async def test_an_event_carries_its_created_ends_handlings() -> None:
    graph = MergingGraph(ONTOLOGY)
    (event,) = await _events(graph, [_row("SYN-1", "SYN-2", 1)], "load-1", _recipe())
    assert event.handling == _h("OFFICIAL")
    assert (event.source_handling, event.target_handling) == (_h("OFFICIAL"), _h("OFFICIAL"))


async def test_a_matched_end_carries_its_stored_handling_not_the_rows() -> None:
    """`SYN-9` is stored OFFICIAL-SENSITIVE by an earlier load; this OFFICIAL load matches it as its payee and writes
    nothing onto it. The event's target is the stored node's marking; its source, created here, is the row's."""
    graph = MergingGraph(ONTOLOGY)
    await _events(graph, [_row("SYN-8", "SYN-9", 1)], "load-1", _marked("OFFICIAL-SENSITIVE"))
    (event,) = await _events(graph, [_row("SYN-1", "SYN-9", 2)], "load-2", _recipe())
    assert event.handling == _h("OFFICIAL")
    assert event.source_handling == _h("OFFICIAL")
    assert event.target_handling == _h("OFFICIAL-SENSITIVE")


async def test_a_use_it_only_end_carries_its_stored_handling() -> None:
    """The same with the payee set to "use it only" (IS4f): found before the row is written, then met again from the
    run's index, never through `find_node` a second time; its stored marking still reaches the event."""
    graph = MergingGraph(ONTOLOGY)
    await _events(graph, [_row("SYN-8", "SYN-9", 1)], "load-1", _marked("OFFICIAL-SENSITIVE"))
    document = _recipe().model_dump(by_alias=True)
    document["row_template"]["entities"][1]["on_match"] = "reference_only"
    (event,) = await _events(graph, [_row("SYN-1", "SYN-9", 2)], "load-2", Recipe.model_validate(document))
    assert event.target_handling == _h("OFFICIAL-SENSITIVE")


async def test_a_run_whose_matched_end_is_raised_before_its_events_load_reaches_the_raise_on_the_next_pass() -> None:
    """The A1 review's M1, at the real call sites (`studio_publish`: `load_with_rules`, then `load_events` after the
    run's commit). The run meets the stored `SYN-9` at OFFICIAL and captures that marking. Before its events load,
    `SYN-9` is raised to OFFICIAL-SENSITIVE: the request is recorded and applied, and deleted, as the Conduit's loop
    does. Then the run's events arrive at the old marking. After the next pass, every event naming `SYN-9` carries the
    raise, and an OFFICIAL reader counts none of them (ADR-010 Amendment 3 decision 7, the reconciliation)."""
    graph = MergingGraph(ONTOLOGY)
    await _events(graph, [_row("SYN-8", "SYN-9", 1)], "load-1", _recipe())
    (event,) = await _events(graph, [_row("SYN-1", "SYN-9", 2)], "load-2", _recipe())
    assert event.target_handling == _h("OFFICIAL")
    official = Principal(id="reader-o", clearance="OFFICIAL", org_unit="unit-1")
    sensitive = Principal(id="reader-os", clearance="OFFICIAL-SENSITIVE", org_unit="unit-1")
    async with duckdb_adapter([], SCHEME) as analytics:
        await analytics.request_end_handling([(event.target_id, _h("OFFICIAL-SENSITIVE"))])
        await analytics.apply_end_handling_requests()
        await analytics.load_events([event])
        await analytics.apply_end_handling_requests()

        async def counted(reader: Principal) -> int:
            request = HistogramRequest(filter=EventFilter(investigation_scope="case-1"),
                                       bucketing=HistogramBucketing.CATEGORICAL, field="target_id")  # fmt: skip
            return int((await analytics.histogram(request, reader)).total)

        assert (await counted(official), await counted(sensitive)) == (0, 1)
        page = await analytics.list_events(EventListRequest(filter=EventFilter(investigation_scope="case-1")), sensitive)
        (stored,) = page.events
        assert stored.target_handling == _h("OFFICIAL-SENSITIVE")
