"""Adapter registry for the port conformance suites.

Each port's `test_suite.py` is parametrised over its list here. `GraphPort`
is real from Phase 1: `GRAPH_PORT_ADAPTERS` holds one `GraphAdapterFactory`
per (adapter, dialect) pair the suite must prove — a live ArcadeDB
connection can't sit in a module-level list the way an empty Phase 0 entry
could, so each factory opens a fresh adapter instance per test rather than
being the adapter itself. `AnalyticsPort` is real from Phase 2:
`ANALYTICS_PORT_ADAPTERS` holds one `AnalyticsAdapterFactory` per adapter —
its `context()` additionally takes the test's own `EventRecord` fixtures,
since (unlike the graph store) each test seeds its own event population
rather than sharing one ontology-applied schema.

`ComputePort` is real from Phase 7 Stage 3: `COMPUTE_PORT_ADAPTERS` holds a
`ComputeAdapterFactory` for `adapters/compute_rustworkx` (Tier 2) and one for
`adapters/compute_graphology_tier1` (Tier 1, a subprocess-driven `node` script
per `06_DECISIONS.md` ADR-028 — no browser or `Worker` involved, since the
claim this suite owes is algorithmic agreement, not a threading one) — the
cross-tier agreement case in `compute_port/test_suite.py` now actually runs
against both. Tier 3 (deferred to Phase 8a's `cluster` profile, ADR-028)
is still not registered here. `ModelPort` is real
from Phase 6 Stage 1: `MODEL_PORT_ADAPTERS` holds one `ModelAdapterFactory`
for `adapters/model_litellm`, calling the pinned conformance model
(`adapters.model_litellm.CONFORMANCE_MODEL`, `06_DECISIONS.md` ADR-020)
over a live LiteLLM proxy — the same "prove it against the real backend"
discipline `GraphPort`/`AnalyticsPort` already established, not a fake.
"""

from __future__ import annotations

import importlib.util
from collections.abc import Callable, Mapping, Sequence
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ports.analytics import AnalyticsPort
    from ports.compute import ComputePort
    from ports.graph import GraphPort
    from ports.media import MediaStore
    from ports.model import ModelPort
    from ports.recognise import RecognisePort
    from schemas.analytics import EventRecord
    from schemas.domain import Handling


@dataclass(frozen=True)
class GraphAdapterFactory:
    """One conformance-testable (adapter, dialect) pair."""

    label: str
    dialect: str
    context: Callable[[], AbstractAsyncContextManager[GraphPort]]

    def __str__(self) -> str:  # pytest parametrize id
        return f"{self.label}[{self.dialect}]"


def _graph_arcadedb_factories() -> list[GraphAdapterFactory]:
    from adapters.graph_arcadedb.testing import arcadedb_adapter
    from ontology.handling import load_uk_le_scheme
    from ontology.loader import load_default_ontology

    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()

    def _context() -> AbstractAsyncContextManager[GraphPort]:
        return arcadedb_adapter(ontology, scheme)

    return [GraphAdapterFactory(label="graph_arcadedb", dialect="gremlin", context=_context)]


#: SE9m (ADR-010 Amendment 3, proposed in `process/lanes/v062/SE9m_ADR.diff`): what the Vault is told of the
#: handling of an event's ends, by node id. A node a case names maps to its `Handling`, or to `None` for an end
#: whose handling is not known. An end a case does not name takes the event's own handling, so every older case
#: reads exactly as it did.
EndHandlings = Mapping[str, "Handling | None"]


def with_ends(events: Sequence[EventRecord], ends: EndHandlings | None) -> list[EventRecord]:
    """The one place the suite's declared end handlings reach a store, for both adapters and for the Conduit's
    own cases (`tests/services/api/test_analytics_hidden_end_routes.py`), so the hidden-end cases hold whichever
    way an adapter stores what it is told.

    Sets `source_handling` and `target_handling` (ADR-010 Amendment 3 decision 1; lane a1, R51) from `ends`: a
    node named maps to its handling, or to `None` (not known); an end not named takes the event's own handling,
    so every older case reads exactly as it did. An end the event already carries (a case that sets it on the
    record itself) is kept."""
    named = ends or {}

    def end(node_id: str, carried: Handling | None, own: Handling) -> Handling | None:
        if node_id in named:
            return named[node_id]
        return carried if carried is not None else own

    return [
        e.model_copy(
            update={
                "source_handling": end(e.source_id, e.source_handling, e.handling),
                "target_handling": end(e.target_id, e.target_handling, e.handling),
            }
        )
        for e in events
    ]


@dataclass(frozen=True)
class AnalyticsAdapterFactory:
    """One conformance-testable `AnalyticsPort` adapter. `context()` takes
    the calling test's own `EventRecord` fixtures — there is no shared
    schema to apply once, the way `GraphAdapterFactory` applies an
    ontology, since every test's event population is its own fixture —
    and, for SE9m's cases, `ends=`: the handling of the events' ends
    (`EndHandlings`, through `with_ends`)."""

    label: str
    context: Callable[..., AbstractAsyncContextManager[AnalyticsPort]]

    def __str__(self) -> str:  # pytest parametrize id
        return self.label


def _analytics_duckdb_factories() -> list[AnalyticsAdapterFactory]:
    from adapters.analytics_duckdb.testing import duckdb_adapter
    from ontology.handling import load_uk_le_scheme

    scheme = load_uk_le_scheme()

    def _context(
        events: Sequence[EventRecord], ends: EndHandlings | None = None
    ) -> AbstractAsyncContextManager[AnalyticsPort]:
        return duckdb_adapter(with_ends(events, ends), scheme)

    return [AnalyticsAdapterFactory(label="analytics_duckdb", context=_context)]


def _analytics_clickhouse_factories() -> list[AnalyticsAdapterFactory]:
    """ADR-114 decision 9: the Enterprise profile's analytics store, held to the same suite
    unchanged, against a live ClickHouse (`CLICKHOUSE_HTTP_PORT`) as ArcadeDB is held live."""
    from adapters.analytics_clickhouse.testing import clickhouse_adapter
    from ontology.handling import load_uk_le_scheme

    scheme = load_uk_le_scheme()

    def _context(
        events: Sequence[EventRecord], ends: EndHandlings | None = None
    ) -> AbstractAsyncContextManager[AnalyticsPort]:
        return clickhouse_adapter(with_ends(events, ends), scheme)

    return [AnalyticsAdapterFactory(label="analytics_clickhouse", context=_context)]


@dataclass(frozen=True)
class ModelAdapterFactory:
    """One conformance-testable `ModelPort` adapter. Unlike `GraphAdapterFactory`/
    `AnalyticsAdapterFactory`, `context()` takes no fixtures — there is no schema or event
    population to apply first; a LiteLLM proxy is called directly, stateless from the adapter's
    own point of view."""

    label: str
    context: Callable[[], AbstractAsyncContextManager[ModelPort]]
    #: The `ModelPort` operations the adapter implements; a case for another is skipped, saying so.
    offers: frozenset[str] = frozenset({"extract", "embed", "transcribe", "describe_image"})
    #: A module the adapter's other side needs where this environment has it not: skipped, saying so.
    needs: str | None = None

    def __str__(self) -> str:  # pytest parametrize id
        return self.label

    def require(self, operation: str) -> None:
        """Skip the calling case, with the reason, if this adapter cannot be asked `operation` here."""
        import pytest

        if operation not in self.offers:
            pytest.skip(f"{self.label} implements {', '.join(sorted(self.offers))} only")
        if self.needs:
            pytest.skip(f"{self.label} needs {self.needs}, installed only in its own environment")


def _model_litellm_factories() -> list[ModelAdapterFactory]:
    from adapters.model_litellm.testing import model_litellm_adapter

    return [ModelAdapterFactory(label="model_litellm", context=model_litellm_adapter)]


def _model_laurium_factories() -> list[ModelAdapterFactory]:
    """ADR-135 Amendment 6: Laurium's adapter, `extract` only, over its real service in-process, every
    call to the stack's real LiteLLM and the pinned conformance model. Laurium runs only in its own
    3.13 environment (`make laurium-service`); in the Conduit's, its cases skip with that reason."""
    from adapters.model_litellm import CONFORMANCE_MODEL

    def _context() -> AbstractAsyncContextManager[ModelPort]:
        from tests.conformance.model_port.laurium_in_process import laurium_live_adapter

        return laurium_live_adapter(CONFORMANCE_MODEL)  # type: ignore[return-value]

    return [
        ModelAdapterFactory(
            label="extract_laurium",
            context=_context,
            offers=frozenset({"extract"}),
            needs=None if importlib.util.find_spec("laurium") else "laurium",
        )
    ]


@dataclass(frozen=True)
class RecogniseAdapterFactory:
    """One conformance-testable `RecognisePort` adapter (ADR-098 decision 2): a client of a live
    recogniser sidecar, as `ModelAdapterFactory` is of a live model proxy."""

    label: str
    context: Callable[[], AbstractAsyncContextManager[RecognisePort]]

    def __str__(self) -> str:  # pytest parametrize id
        return self.label


def _recognise_stanza_factories() -> list[RecogniseAdapterFactory]:
    from adapters.recognise_stanza.testing import recognise_stanza_adapter

    return [RecogniseAdapterFactory(label="recognise_stanza", context=recognise_stanza_adapter)]


def _recognise_in_process_factories() -> list[RecogniseAdapterFactory]:
    """ADR-108 phase D: the in-process recognisers, offered only where their libraries are
    installed — the CI image deliberately carries neither, so their conformance runs on a machine
    that holds the weights (the friction log records where each last ran green)."""
    found: list[RecogniseAdapterFactory] = []
    # The adapters import their libraries lazily, so it is the library that is looked for.
    if importlib.util.find_spec("spacy") is not None:
        from adapters.recognise_spacy.testing import recognise_spacy_adapter

        found.append(
            RecogniseAdapterFactory(label="recognise_spacy", context=recognise_spacy_adapter)
        )
    if importlib.util.find_spec("transformers") is not None:
        from adapters.recognise_transformers.testing import recognise_transformers_adapter

        found.append(
            RecogniseAdapterFactory(
                label="recognise_transformers", context=recognise_transformers_adapter
            )
        )
    return found


RECOGNISE_PORT_ADAPTERS: list[RecogniseAdapterFactory] = (
    _recognise_stanza_factories() + _recognise_in_process_factories()
)


@dataclass(frozen=True)
class ComputeAdapterFactory:
    """One conformance-testable `ComputePort` adapter. `context()` takes no fixtures, the same
    shape as `ModelAdapterFactory` — every method's own input is the request's `Subgraph`
    (`01_DOMAIN_MODEL.md` §10), so there is no schema or store connection to establish first."""

    label: str
    context: Callable[[], AbstractAsyncContextManager[ComputePort]]

    def __str__(self) -> str:  # pytest parametrize id
        return self.label


def _compute_rustworkx_factories() -> list[ComputeAdapterFactory]:
    from adapters.compute_rustworkx.testing import compute_rustworkx_adapter

    return [ComputeAdapterFactory(label="compute_rustworkx", context=compute_rustworkx_adapter)]


def _compute_graphology_tier1_factories() -> list[ComputeAdapterFactory]:
    from adapters.compute_graphology_tier1.testing import compute_graphology_tier1_adapter

    return [
        ComputeAdapterFactory(
            label="compute_graphology_tier1", context=compute_graphology_tier1_adapter
        )
    ]


GRAPH_PORT_ADAPTERS: list[GraphAdapterFactory] = _graph_arcadedb_factories()
@dataclass(frozen=True)
class MediaStoreFactory:
    """One conformance-testable `MediaStore` adapter (ADR-094): an empty store per test."""

    label: str
    context: Callable[[], AbstractAsyncContextManager[MediaStore]]

    def __str__(self) -> str:  # pytest parametrize id
        return self.label


def _media_store_factories() -> list[MediaStoreFactory]:
    from adapters.media_objectstore.testing import in_memory_media_store, object_store_media_store

    return [
        MediaStoreFactory(label="media_in_memory", context=in_memory_media_store),
        MediaStoreFactory(label="media_objectstore", context=object_store_media_store),
        *_media_blob_factories(),
    ]


def _media_blob_factories() -> list[MediaStoreFactory]:
    """ADR-114 decision 8: Azure Blob, against the Blob service at `AZURE_BLOB_ENDPOINT` (Azurite,
    which checks the Shared Key signature as Azure does). Offered only where one is configured —
    the in-process `test` job has none — and `tests/test_media_blob.py`, which runs only where one
    is, fails if it is missing from this list, so it cannot drop out unseen."""
    import os

    if not os.environ.get("AZURE_BLOB_ENDPOINT"):
        return []
    from adapters.media_blob.testing import blob_media_store

    return [MediaStoreFactory(label="media_blob", context=blob_media_store)]


ANALYTICS_PORT_ADAPTERS: list[AnalyticsAdapterFactory] = [
    *_analytics_duckdb_factories(),
    *_analytics_clickhouse_factories(),
]
COMPUTE_PORT_ADAPTERS: list[ComputeAdapterFactory] = [
    *_compute_rustworkx_factories(),
    *_compute_graphology_tier1_factories(),
]
MODEL_PORT_ADAPTERS: list[ModelAdapterFactory] = [
    *_model_litellm_factories(),
    *_model_laurium_factories(),
]
MEDIA_STORE_ADAPTERS: list[MediaStoreFactory] = _media_store_factories()
