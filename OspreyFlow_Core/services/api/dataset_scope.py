"""What a request may read, and what it writes into (`06_DECISIONS.md` ADR-099 decisions 4 to 6).

**Reads.** `app.get_principal` scopes every request's principal: to the datasets of the case its
path names (`/v1/investigations/{investigation_id}/...`), and to none for any other path, so a read
outside a case sees nothing (default-deny). A route that names its case elsewhere (an analytics
body, an alert's own case) scopes explicitly with `scope_to_case`. Only the Conduit's own
background work reads unlimited (`Principal.datasets is None`); no request handler is given that
principal. The limit itself is applied in the graph adapter (`AccessFilter`) and, for bodies the
working set already holds, by `ontology.handling.principal_may_read`.

**Writes.** Everything the Conduit writes for a case (a marked entity, an accepted finding, a file
added, a Studio load run from the case) must belong to one of the case's datasets, or it would
vanish from the case as it is written. Rather than ask every write path to remember, the request's
case is held in a context variable when its principal is scoped, and `DatasetStampingGraph`, the
graph the Conduit's services are given, stamps any write that names no dataset with the case's
first, its source. A write that names its datasets keeps them. Outside a request (a background
job, a script) nothing is stamped, and those writers name their own.

**A composite is read-only for now** (ADR-099 Amendments 14 and 15; the owner, 7 November 2026).
A case reading a composite reads its members and keeps its own analyst layer; every other write in
it, and every write into a composite's id, is refused in words (`CompositeReadOnlyError`): by each
writing service after its own read of what it would change (so what the reader cannot see answers
as not found), by a route dependency for the case's and the Studio's loading routes, and by
`DatasetStampingGraph` as the last word.

**The analyst's own writes** (ADR-143 Amendment 1): an entity marked by hand and a manual `SAME_AS`
or `NOT_SAME_AS` name the case's analyst layer, held beside the read set (`analyst_layer`). A case
with no layer yet is given one by the writer, after the route's level check, so they never fall
back to the source; outside a case they are refused (`NoAnalystLayerError`). A case made from
another since L3.1, until the upgrade turns it into a view, holds no layer of its own: it reads its
original case's, read-only, and only for a reader holding a level on the original; every write into
it is refused (`ReadOnlyLayerError`, ADR-144 Amendment 1 decision 2).
A case opened from an alert keeps an empty layer of its own. An alert resting on a case's layer is
written into that layer (`rule_evaluation._alert_datasets`).
Accepted question proposals, accepted extractions and loads name nothing, and so land in the
source as before.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Sequence
from contextvars import ContextVar
from datetime import datetime
from typing import Any, Protocol

from services.ingest.ceiling import refuse_writes_above_the_ceiling

from ports.graph import BulkGraphLoader, GraphPort, LinkCloned
from schemas.domain import (
    Edge,
    EdgeWrite,
    Node,
    NodeId,
    NodeWrite,
    Principal,
    TxId,
)
from schemas.ingest import LinkPriorState

from .datasets import (
    COMPOSITE,
    Dataset,
    DatasetStore,
    ReadOnlyLayerError,
    TouchesTheOriginalsWorkError,
    reads_dataset_names,
)
from .investigations import AccessLevel, InsufficientAccessError, InvestigationNotFoundError

_CASE_DATASETS: ContextVar[tuple[str, ...] | None] = ContextVar("case_datasets", default=None)
_CASE_LAYER: ContextVar[str | None] = ContextVar("case_layer", default=None)
#: The original case's layer an unconverted case reads and never writes (ADR-144 Amendment 1
#: decision 2): set by `scope_to_case`, judged by the stamping graph's last word.
_READ_ONLY_LAYER: ContextVar[str | None] = ContextVar("read_only_layer", default=None)
#: The case view this request was let into (ADR-144; the owner's ruling of 8 November 2026 on
#: L3.2's Q2): set by a route only after the view store let the reader see the view, so a
#: record kept with a view (a proposal from its conversation) is read only through it.
_READABLE_VIEW: ContextVar[str | None] = ContextVar("readable_view", default=None)
#: The request's case, its dataset store and the principal scoped to it: so a writer may make the
#: case's layer when it has none, inside the route after its level check (`analyst_writes_into`),
#: and a write may be refused in a case reading a composite (`refuse_in_a_composite_case`).
_CASE_SCOPE: ContextVar[tuple[str, DatasetStore, Principal] | None] = ContextVar(
    "case_scope", default=None
)


class CompositeReadOnlyError(Exception):
    """ADR-099 Amendments 14 and 15 (the owner, 7 November 2026): a write, other than into the
    case's own analyst layer, in a case reading a composite, or any write into a composite's id.
    Refused before anything is written; a composite is read-only for now."""

    def __init__(self, composite: str | None = None, *, in_a_case: bool = True) -> None:
        #: `composite`: its name, where the asker may be told dataset names (ADR-099 Amendment 11,
        #: `reads_dataset_names`); otherwise none is named. `in_a_case`: false for a write into a
        #: composite's id with no case (the Studio's routes of a dataset, a schedule's).
        named = f"the composite “{composite}”" if composite else "a composite"
        said = f"This case reads {named}" if in_a_case else f"This is {named}"
        super().__init__(
            f"{said}, which is read-only for now: do this in a case that reads that dataset."
        )


class NoAnalystLayerError(Exception):
    """An analyst's own write with no case's layer to write into: outside a case, or in a case
    that reads nothing. Refused, never written into a source (ADR-143 Amendment 1 item 3)."""


def set_case_datasets(
    datasets: Sequence[str] | None,
    *,
    layer: str | None = None,
    scope: tuple[str, DatasetStore, Principal] | None = None,
) -> None:
    """Called once per request, by `app.get_principal`: the datasets of the request's case, or
    `None` outside a case; the case's analyst layer when it has one in that read set; and the case
    (its id, its store, who asks) for `analyst_writes_into`."""
    _CASE_DATASETS.set(tuple(datasets) if datasets is not None else None)
    _CASE_LAYER.set(layer if datasets is not None and layer in datasets else None)
    _CASE_SCOPE.set(scope if datasets is not None else None)
    _READ_ONLY_LAYER.set(None)
    _READABLE_VIEW.set(None)


def case_datasets() -> tuple[str, ...] | None:
    return _CASE_DATASETS.get()


def analyst_layer() -> str | None:
    """The request's case's analyst layer, where the analyst's own writes go (ADR-143 Amendment 1);
    `None` outside a case, or for a case whose layer is not made yet."""
    return _CASE_LAYER.get()


def read_only_layer() -> str | None:
    """The original case's layer an unconverted case reads, read-only (ADR-144 Amendment 1); `None`
    in any other case. Set for every reader of such a case, so a write into it is refused for each,
    though only a reader holding a level on the original reads it (`scope_to_case`)."""
    return _READ_ONLY_LAYER.get()


async def analyst_writes_into() -> list[str]:
    """The `datasets` an analyst's own write names (a mark made by hand, a manual link or split):
    the case's layer, never a source (ADR-143 Amendment 1 item 3). A case the migration has not
    reached has none yet; it is made here, by the writer, so only after the route's level check
    has let the caller in, never by `scope_to_case`. Refused with `NoAnalystLayerError` outside a
    case, or in a case that reads nothing: nothing is written then."""
    layer = analyst_layer()
    if layer is not None:
        return [layer]
    scope = _CASE_SCOPE.get()
    held = case_datasets()
    if scope is None or not held:
        raise NoAnalystLayerError("there is no case's analyst layer to write into")
    investigation_id, store, asker = scope
    if _READ_ONLY_LAYER.get() is not None:
        raise ReadOnlyLayerError  # an unconverted case writes into no layer (ADR-144 Amendment 1)
    chosen = await store.chosen_of_case(investigation_id)
    if not chosen:
        raise NoAnalystLayerError("the case reads no dataset")
    # Of the unit of the dataset it reads, as every layer is of its case's unit.
    layer = await store.ensure_layer(
        investigation_id, unit=chosen[0].owning_unit, created_by=asker.id
    )
    # Not `set_case_datasets`, which would forget the case's scope.
    _CASE_DATASETS.set((*held, layer))
    _CASE_LAYER.set(layer)
    return [layer]


def with_the_layer(principal: Principal) -> Principal:
    """`principal` reading its case's read set as it now stands: after `analyst_writes_into` has
    made the case's layer mid-request, so the rest of the request reads what it has just written."""
    held = case_datasets()
    if held is None or principal.datasets is None or list(held) == list(principal.datasets):
        return principal
    return principal.model_copy(update={"datasets": list(held)})


async def _composite_read() -> Dataset | None:
    """The composite the request's case reads, if it reads one (ADR-099 Amendment 12)."""
    scope = _CASE_SCOPE.get()
    if scope is None:
        return None
    chosen = await scope[1].chosen_of_case(scope[0])
    return chosen[0] if len(chosen) == 1 and chosen[0].kind == COMPOSITE else None


async def reads_a_composite() -> bool:
    """Whether the request's case reads a composite (ADR-099 Amendment 12)."""
    return await _composite_read() is not None


def _refusal(composite: Dataset) -> CompositeReadOnlyError:
    """The refusal, naming the composite to an asker who may be told dataset names."""
    scope = _CASE_SCOPE.get()
    named = scope is not None and reads_dataset_names(scope[2])
    return CompositeReadOnlyError(composite.name if named else None)


async def refuse_in_a_composite_case() -> None:
    """ADR-099 Amendment 15: every write in a case reading a composite, other than into the case's
    own analyst layer, is refused. A writing service calls this after its own read of what it would
    change, so what the reader cannot see still answers as not found, and before it writes or
    stores anything."""
    composite = await _composite_read()
    if composite is not None:
        raise _refusal(composite)


async def refuse_unless_in_the_layer(elements: Sequence[Node | Edge]) -> None:
    """`refuse_in_a_composite_case` for a write that changes elements already read: it goes ahead
    in a composite case only when each is wholly the case's layer's (an alert's own node and its
    `SAME_AS`, written there, ADR-099 Amendment 15 item 2), as the stamping graph's last word
    would judge it; any other is refused before anything is written."""
    composite = await _composite_read()
    if composite is None:
        return
    layer = analyst_layer()
    if layer is None or any(set(e.datasets) != {layer} for e in elements):
        raise _refusal(composite)


async def refuse_writing_a_node_in_a_composite_case(
    graph: GraphPort, node_id: NodeId, principal: Principal
) -> None:
    """`refuse_in_a_composite_case` for a route correcting a node by id: only once the node is read
    as `principal`; one it cannot read is left to the writer, which answers it as not found. Even a
    node wholly in the case's layer: a correction repoints every link incident to the node
    (`GraphPort.supersede_node`), and a link the case cannot read cannot be judged from here. The
    close of an alert raised in the case is the one correction allowed, its node's only links its
    own `ALERTED_ON` (`refuse_unless_in_the_layer`)."""
    if await graph.get_nodes([node_id], principal):
        await refuse_in_a_composite_case()


class DrawnOnItsBoard(Exception):
    """A drawn node or link (ADR-143 decision 5; C15): changed, withdrawn or given a picture only on
    its board, by the person who drew it; on the analysis canvas it is read-only."""


async def refuse_correcting_a_drawn_node(
    graph: GraphPort, node_id: NodeId, principal: Principal
) -> None:
    """A canvas correction (a retract) of a node drawn on a board is refused: one the caller cannot
    read is left to the writer, which answers it as not found."""
    found = await graph.get_nodes([node_id], principal)
    if found and found[0].provenance.drawn is not None:
        raise DrawnOnItsBoard


#: Whether a principal holds any level on a case (its Viewer check, answered as a yes or no).
HoldsALevel = Callable[[Principal, str], Awaitable[bool]]


def holds_a_level_in(investigations: Any) -> HoldsALevel:
    """Whether a principal holds any level on a case, by the case's own Viewer check: what a case
    made from another and not yet converted asks before its reader reads its original's layer
    (`scope_to_case`, and the drawn watches' `case_read_set`: one check, never a copy, L3.H2).
    Given as a store or a getter, the store is looked up only when such a case asks."""

    async def holds(principal: Principal, investigation_id: str) -> bool:
        store = investigations() if callable(investigations) else investigations
        try:
            await store.get_authorized(investigation_id, principal, need=AccessLevel.VIEWER)
        except (InvestigationNotFoundError, InsufficientAccessError):
            return False
        return True

    return holds


def readable_of_case(
    datasets: Sequence[str], borrowed: str | None, *, holds_the_original: bool
) -> list[str]:
    """The one read-set rule (rule 3), shared by `scope_to_case` and the drawn watches' run
    (`drawn_watches.case_read_set`), so the two cannot drift: a case's read set, less the
    original case's layer it borrows read-only unless the reader holds a level on the original."""
    if borrowed is not None and borrowed in datasets and not holds_the_original:
        return [d for d in datasets if d != borrowed]
    return list(datasets)


async def case_reads(
    store: DatasetStore,
    investigation_id: str,
    principal: Principal,
    holds_a_level: HoldsALevel | None,
) -> tuple[list[str], str | None, str | None]:
    """What a request under `investigation_id` reads for `principal`, the case's own layer, and the
    original case's layer it borrows read-only (if any): the whole read-set rule in one place, for
    `scope_to_case` and the drawn watches' run (`drawn_watches.case_read_set`), which runs inside
    another request and so sets no scope of its own. With no level check to ask, or no original
    case found, the borrowed layer is read by no one."""
    datasets = await store.ids_of_case(investigation_id)
    layer = await store.layer_of_case(investigation_id) if datasets else None
    borrowed = await store.read_only_layer_of(investigation_id) if datasets and not layer else None
    if borrowed is not None and borrowed in datasets:
        original = await store.case_of_layer(borrowed)
        holds = (
            holds_a_level is not None
            and original is not None
            and await holds_a_level(principal, original)
        )
        datasets = readable_of_case(datasets, borrowed, holds_the_original=holds)
    return datasets, layer, borrowed


async def scope_to_case(
    principal: Principal,
    investigation_id: str,
    store: DatasetStore,
    *,
    holds_a_level: HoldsALevel | None = None,
) -> Principal:
    """`principal`, reading only the datasets of `investigation_id`. Says nothing about whether the
    principal may open the case: that is the route's own level check, which comes after this, so
    this writes nothing (a case with no layer yet is given one by `analyst_writes_into`).

    In a case made from another and not yet converted, the original case's layer is read only by
    a reader who holds a level on the original (`holds_a_level`; the orchestrator's call of 7
    November 2026, on rule 3, as for the alert jump): a member of that case alone reads no layer,
    and with no check to ask, no one does. Either way nothing is written into it
    (`ReadOnlyLayerError`)."""
    datasets, layer, borrowed = await case_reads(store, investigation_id, principal, holds_a_level)
    scoped = principal.model_copy(update={"datasets": datasets})
    set_case_datasets(datasets, layer=layer, scope=(investigation_id, store, scoped))
    if borrowed is not None:
        _READ_ONLY_LAYER.set(borrowed)  # refused as a write for every reader of the case
    return scoped


async def scope_a_monitor(
    deployer: Principal, investigation_id: str, rule_dataset: str | None, store: DatasetStore
) -> Principal:
    """A monitor's deployer for one run outside any request (a re-screening, the daily sweep),
    scoped to the rule's case as a request is, so what it writes is judged as a request's would be.
    Decided by what the case reads, never by the dataset the rule names: in a case reading a
    composite it reads the case and its alert goes into the case's layer (ADR-099 Amendment 15 item
    2), whichever dataset the rule was made naming (a member's, from before the case read a
    composite, or the composite's own id). In any other case, a rule naming a source of its own
    reads that source alone, as before."""
    scoped = await scope_to_case(deployer, investigation_id, store)
    if await reads_a_composite() or not rule_dataset:
        return scoped
    if await store.composites_among([rule_dataset]):
        return scoped
    set_case_datasets([rule_dataset])
    return deployer.model_copy(update={"datasets": [rule_dataset]})


async def unit_datasets(principal: Principal, store: DatasetStore) -> list[str]:
    """Load data's reach (ADR-140 Amendment 25 draft, decision 1; R90, R102): the ids of the
    datasets of the reader's unit that `GET /v1/datasets` lists for them (`DatasetStore.list_for`:
    holding any right, never a case's analyst layer or a drawn dataset). No case is asked."""
    return [d.id for d in await store.list_for(principal)]


class _CasesOf(Protocol):
    async def list_for(self, principal: Principal) -> Sequence[tuple[Any, Any]]: ...


#: The route families under `/v1/datasets/{dataset_id}/` that are a case's work on the dataset it
#: reads, not Load data's: a drawn dataset's promotions, merges and release, and a removed case's
#: layer (ADR-143 Amendment 2: a drawn dataset is reached by its home case alone). Only these are
#: also reached through a case (`scope_to_dataset`'s `through_cases`). Every other family, Load
#: data's included (its pipelines, sources, model, runs, loads and held rows), is reached by the
#: unit alone and asks no case (ADR-140 Amendment 25 decision 1; WP-DS item 1).
CASE_WORK_ON_A_DATASET = frozenset(
    {
        "promotions",
        "merges",
        "merge-targets",
        "merge-sheet",
        "layer-merges",
        "removed-cases",
        "release",
    }
)


def reached_through_cases(path: str, dataset_id: str) -> bool:
    """Whether a `/v1/datasets/{dataset_id}/…` request's route family is a case's work on the
    dataset (`CASE_WORK_ON_A_DATASET`), the one kind a case may reach it for."""
    rest = path.removeprefix(f"/v1/datasets/{dataset_id}/")
    return rest != path and rest.split("/", 1)[0] in CASE_WORK_ON_A_DATASET


async def scope_to_dataset(
    principal: Principal,
    dataset_id: str,
    cases: _CasesOf,
    store: DatasetStore,
    *,
    through_cases: bool = False,
) -> Principal | None:
    """`principal`, reading `dataset_id` alone, when it is one of the datasets of their unit
    (`unit_datasets`); otherwise `None`. Load data opens on a dataset, never through a case (R102,
    ADR-140 Amendment 25 decision 1): a data engineer holding no case reaches their unit's datasets,
    and another unit's, a case's layer and a missing one are not reached, alike (rule 3), whatever
    case the reader holds. `through_cases` (a case's own work on a dataset alone,
    `reached_through_cases`): also the dataset one of their cases loads into (its first, ADR-099
    decision 6: how a drawn dataset is reached, by its home case alone, ADR-143 Amendment 2).
    Writes made through it are stamped with the dataset, and refused when it is a composite
    (ADR-099 Amendment 15)."""
    reached = dataset_id in await unit_datasets(principal, store)
    if not reached and through_cases:
        for case, _level in await cases.list_for(principal):
            ids = await store.ids_of_case(case.id)
            if ids and ids[0] == dataset_id:
                reached = True
                break
    if not reached:
        return None
    set_case_datasets([dataset_id])
    return principal.model_copy(update={"datasets": [dataset_id]})


def reach_clause(principal: Principal, position: int) -> tuple[str, list[object]]:
    """ADR-099 Amendment 3, for a Postgres store of things made in a case (a saved pattern, a
    watch, an alert): the SQL that keeps a read to the case's datasets, as `AND (...)` with its
    parameter at `$position`. A record made before the amendment names no dataset and stays in
    reach until `scripts.stamp_datasets` places it; the Conduit's own unlimited work reads all."""
    if principal.datasets is None:
        return "", []
    return (
        f" AND (dataset_id = ANY(${position}::text[]) OR dataset_id IS NULL)",
        [list(principal.datasets)],
    )


def read_in_view(view_id: str) -> None:
    """A route lets this request read what is kept with `view_id`, after the view store let the
    reader see the view (`CaseViewStore.get`). Cleared with every request's scope."""
    _READABLE_VIEW.set(view_id)


def view_clause(position: int) -> tuple[str, list[object]]:
    """The SQL that keeps a read to records kept with no view, or with the view this request was
    let into (`read_in_view`), as `AND (...)` with its parameter at `$position`: a proposal from a
    private view's conversation is never read through the case's own routes (rule 3)."""
    return f" AND (view_id IS NULL OR view_id = ${position})", [_READABLE_VIEW.get()]


def readable_view() -> str | None:
    return _READABLE_VIEW.get()


def made_in(principal: Principal) -> str | None:
    """The dataset a record made by `principal` now belongs to: the first of its case's."""
    return principal.datasets[0] if principal.datasets else None


def outside_any_case(principal: Principal) -> Principal:
    set_case_datasets(None)
    return principal.model_copy(update={"datasets": []})


def _stamp_nodes(nodes: Sequence[NodeWrite], into: str | None) -> list[NodeWrite]:
    if into is None:
        return list(nodes)
    return [n if n.datasets else n.model_copy(update={"datasets": [into]}) for n in nodes]


def _stamp_edges(edges: Sequence[EdgeWrite], into: str | None) -> list[EdgeWrite]:
    if into is None:
        return list(edges)
    return [e if e.datasets else e.model_copy(update={"datasets": [into]}) for e in edges]


class UnknownDatasetError(Exception):
    """A write names a dataset the registry does not hold (ADR-099 Amendment 6). Nothing of that
    write reaches the store: an element in an unregistered dataset is in no case's world, ever."""

    def __init__(self, dataset_ids: Sequence[str]) -> None:
        self.dataset_ids = sorted(set(dataset_ids))
        super().__init__("no such dataset: " + ", ".join(self.dataset_ids))


class DatasetRegistry(Protocol):
    """What the stamping graph asks of the dataset store: which of these ids it holds, and which are
    composites (read-only for now, ADR-099 Amendment 15)."""

    async def known(self, dataset_ids: Sequence[str]) -> set[str]: ...
    async def composites_among(self, dataset_ids: Sequence[str]) -> set[str]: ...


def _named(writes: Sequence[NodeWrite] | Sequence[EdgeWrite]) -> set[str]:
    return {d for w in writes for d in w.datasets}


async def refuse_writing_in_an_unconverted_case() -> None:
    """L3.2 item 3, as the lane review's round 2 settled it: a case made from another before L3.2
    and not yet turned into a view by the upgrade writes nothing at all into the graph
    (`TouchesTheOriginalsWorkError`). It reads its original's dataset and, for a reader holding a
    level on the original, its layer; any write there would land in the source the original reads,
    and a merge into a node the writer cannot read would carry the original's work into it. One
    refusal for every write, every reader and every id, so it says nothing about the layer
    (rule 3). The stamping graph says it as its last word; the accept paths that write in two
    steps ask it first, so nothing is written at all."""
    if _READ_ONLY_LAYER.get() is not None:
        raise TouchesTheOriginalsWorkError


class DatasetStampingGraph:
    """The Conduit's `GraphPort`: the adapter itself, with the request's case stamped on every
    write that names no dataset. Every other call goes to the adapter unchanged, and a capability
    the adapter lacks (`BulkGraphLoader`) is lacking here too.

    `dataset`, when given, is stamped instead of the request's case: a seed or a script, which runs
    outside any request, names the one dataset everything it writes belongs to."""

    def __init__(
        self,
        inner: GraphPort,
        *,
        dataset: str | None = None,
        registry: DatasetRegistry | None = None,
    ) -> None:
        self._inner = inner
        self._dataset = dataset
        self._registry = registry
        #: Ids the registry has confirmed. A dataset is never deleted, so a confirmation holds.
        self._confirmed: set[str] = set()
        #: Called after every write the store accepted (ADR-100 Amendment 3: kept figures cleared).
        self._after_write: list[Callable[[], Awaitable[None]]] = []

    def after_write(self, hook: Callable[[], Awaitable[None]]) -> None:
        self._after_write.append(hook)

    async def _written(self) -> None:
        for hook in self._after_write:
            await hook()

    def check_against(self, registry: DatasetRegistry) -> None:
        """Every later write is checked against `registry` (the Conduit's dataset store, which
        exists only after the graph is built)."""
        self._registry = registry

    async def _checked(self, writes: Sequence[Any]) -> None:
        if self._registry is None:
            return
        wanted = _named(writes) - self._confirmed
        if not wanted:
            return
        held = await self._registry.known(sorted(wanted))
        self._confirmed |= held
        if missing := wanted - held:
            raise UnknownDatasetError(sorted(missing))

    def _into(self) -> str | None:
        if self._dataset is not None:
            return self._dataset
        held = case_datasets()
        return held[0] if held else None

    async def _refuse_loading_here(self) -> None:
        """A load's revert, withdrawal or restore in a case reading a composite, or in a composite
        the Studio reached, is a write into it: refused (ADR-099 Amendment 15)."""
        into = self._into()
        await self._refuse_into_a_composite({into} if into else set())

    @property
    def inner(self) -> GraphPort:
        return self._inner

    def __getattr__(self, name: str) -> Any:
        if name == "bulk_load_edges":  # only `BulkDatasetStampingGraph` has it: see `stamping`
            raise AttributeError(name)
        if name == "restore_link_state":  # a write: declared above, with its guard, or absent
            raise AttributeError(name)
        if name == "regrade_drawn":  # ADR-143 Amendment 6: the operator's command alone, never
            raise AttributeError(name)  # the Conduit's graph, so no route can reach it
        return getattr(self._inner, name)

    async def _refuse_into_a_read_only_layer(self, datasets: set[str]) -> None:
        """The last word on ADR-144 Amendment 1 decision 2: an unconverted case reads its original
        case's layer and writes nothing into it, a correction of what is in it included."""
        read_only = _READ_ONLY_LAYER.get()
        if read_only is not None and read_only in datasets:
            raise ReadOnlyLayerError

    async def _refuse_into_a_composite(self, datasets: set[str]) -> None:
        """The last word on ADR-099 Amendment 15: in a case reading a composite, only a write wholly
        into the case's own analyst layer goes ahead; and no write names a composite's id, under a
        case or not (the Studio reaches a dataset with no case). Before anything is written."""
        if self._dataset is not None:
            return
        await refuse_writing_in_an_unconverted_case()  # L3.2 item 3: every write, before the rest
        await self._refuse_into_a_read_only_layer(datasets)
        layer = analyst_layer()
        composite = await _composite_read()
        if composite is not None and (not datasets or datasets != {layer}):
            raise _refusal(composite)
        if self._registry is not None and datasets:
            if await self._registry.composites_among(sorted(datasets)):
                raise CompositeReadOnlyError(in_a_case=False)

    async def upsert_nodes(self, nodes: Sequence[NodeWrite], tx: Any) -> list[NodeId]:
        stamped = _stamp_nodes(nodes, self._into())
        await self._refuse_into_a_composite(_named(stamped))
        await self._checked(stamped)
        refuse_writes_above_the_ceiling(stamped)  # ADR-148 decision 10, the backstop
        ids = await self._inner.upsert_nodes(stamped, tx)
        await self._written()
        return ids

    async def insert_nodes(self, nodes: Sequence[NodeWrite], tx: Any) -> list[NodeId]:
        """`upsert_nodes`'s stamping and refusals, then the adapter's create-only write."""
        stamped = _stamp_nodes(nodes, self._into())
        await self._refuse_into_a_composite(_named(stamped))
        await self._checked(stamped)
        refuse_writes_above_the_ceiling(stamped)  # ADR-148 decision 10, the backstop
        ids = await self._inner.insert_nodes(stamped, tx)
        await self._written()
        return ids

    async def upsert_edges(self, edges: Sequence[EdgeWrite], tx: Any) -> list[str]:
        stamped = _stamp_edges(edges, self._into())
        await self._refuse_into_a_composite(_named(stamped))
        await self._checked(stamped)
        refuse_writes_above_the_ceiling(stamped)  # ADR-148 decision 10, the backstop
        ids = await self._inner.upsert_edges(stamped, tx)
        await self._written()
        return ids

    async def _refuse_correcting(
        self, held: Sequence[Node] | Sequence[Edge], replacement: Sequence[str]
    ) -> None:
        """A correction keeps the old element's datasets (Amendment 2 decision 2), so it is judged
        by them and by what the replacement names. In a case reading a composite it goes ahead only
        for an old element the case can see and that is wholly the case's layer's; one it cannot
        see is refused in the same words, which says nothing, since every other correction there is
        refused too. Under no case's scope (the Studio's, `scope_to_dataset`), the dataset it is
        made in and what the replacement names are still asked of the registry: no composite's."""
        if self._dataset is not None:
            return
        named = set(replacement)
        if await reads_a_composite():
            if not held:
                await refuse_in_a_composite_case()
            for old in held:
                await self._refuse_into_a_composite(set(old.datasets) | named)
            return
        into = self._into()
        await self._refuse_into_a_composite(
            named | ({into} if into else set()) | {d for old in held for d in old.datasets}
        )

    async def _held_for(self, read: Callable[[Principal], Awaitable[Any]]) -> list[Any]:
        """The old element, as the request's case reads it; nothing outside a case."""
        scope = _CASE_SCOPE.get()
        if scope is None or self._dataset is not None:
            return []
        return list(await read(scope[2]))

    # A correction or a revert changes what is counted too; each clears what was kept after it.
    async def supersede_node(
        self,
        node_id: NodeId,
        replacement: NodeWrite,
        tx: Any,
        *,
        on_link_cloned: LinkCloned | None = None,
    ) -> NodeId:
        held = await self._held_for(lambda reader: self._inner.get_nodes([node_id], reader))
        await self._refuse_correcting(held, replacement.datasets)
        refuse_writes_above_the_ceiling([replacement])  # ADR-148 decision 10, the backstop
        # Each cloned link reported on, so the alerts' repoint journal records it (ADR-109 Am. 11).
        new_id = await self._inner.supersede_node(
            node_id, replacement, tx, on_link_cloned=on_link_cloned
        )
        await self._written()
        return new_id

    async def supersede_edge(
        self, edge_id: str, replacement: EdgeWrite, tx: Any, *, old_type: str
    ) -> str:
        held = await self._held_for(lambda reader: self._inner.get_edges([edge_id], reader))
        await self._refuse_correcting(held, replacement.datasets)
        refuse_writes_above_the_ceiling([replacement])  # ADR-148 decision 10, the backstop
        new_id = await self._inner.supersede_edge(edge_id, replacement, tx, old_type=old_type)
        await self._written()
        return new_id

    async def revert_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[str],
        tx: Any,
        *,
        by: str | None = None,
        at: datetime | None = None,
    ) -> None:
        await self._refuse_loading_here()
        await self._inner.revert_elements(node_ids, edge_ids, tx, by=by, at=at)
        await self._written()

    async def withdraw_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[str],
        load_id: str,
        tx: Any,
        *,
        by: str | None = None,
        at: datetime | None = None,
    ) -> None:
        await self._refuse_loading_here()
        await self._inner.withdraw_elements(node_ids, edge_ids, load_id, tx, by=by, at=at)
        await self._written()

    async def withdraw_drawn(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[str],
        withdrawal: str,
        tx: Any,
        *,
        by: str | None = None,
    ) -> None:
        """A drawn item's withdrawal from a board (ADR-143 decision 5): its elements, each wholly
        the case's layer's or drawn dataset's (the board service checks that first), reverted for
        every reader under `withdrawal`. Unlike a load's withdrawal it is a write into the layer, so
        it goes ahead in a case reading a composite (ADR-099 Amendment 15 item 2); it is refused in
        a case not yet converted, as every write there is; and the kept figures are cleared."""
        if self._dataset is None:
            await refuse_writing_in_an_unconverted_case()
        await self._inner.withdraw_elements(node_ids, edge_ids, withdrawal, tx, by=by)
        await self._written()

    async def promote_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[str],
        dataset_id: str,
        load_id: str,
        tx: Any,
    ) -> None:
        """A promotion's one load (ADR-143 decision 8): a write into `dataset_id`, so refused into
        a composite or in a case reading one (ADR-099 Amendment 15), and in a case not converted;
        the kept figures are cleared after it."""
        await self._refuse_into_a_composite({dataset_id})
        await self._checked_ids([dataset_id])
        await self._inner.promote_elements(node_ids, edge_ids, dataset_id, load_id, tx)
        await self._written()

    async def revert_promotion(self, load_id: str, dataset_id: str, tx: Any) -> Any:
        await self._refuse_into_a_composite({dataset_id})
        taken = await self._inner.revert_promotion(load_id, dataset_id, tx)
        await self._written()
        return taken

    async def withdraw_layer(
        self,
        dataset_id: str,
        withdrawal: str,
        tx: Any,
        *,
        by: str | None = None,
        at: datetime | None = None,
    ) -> Any:
        """A removed case's layer deleted (ADR-143 Amendment 2 decision 1). Run outside any case's
        scope (Admin's or the Studio's route), so only the unconverted-case refusal applies."""
        if self._dataset is None:
            await refuse_writing_in_an_unconverted_case()
        gone = await self._inner.withdraw_layer(dataset_id, withdrawal, tx, by=by, at=at)
        await self._written()
        return gone

    async def _checked_ids(self, dataset_ids: Sequence[str]) -> None:
        if self._registry is None:
            return
        wanted = set(dataset_ids) - self._confirmed
        if not wanted:
            return
        held = await self._registry.known(sorted(wanted))
        self._confirmed |= held
        if missing := wanted - held:
            raise UnknownDatasetError(sorted(missing))

    async def restore_withdrawn(self, load_id: str, tx: Any) -> Any:
        await self._refuse_loading_here()
        restored = await self._inner.restore_withdrawn(load_id, tx)
        await self._written()
        return restored

    async def strip_provenance_references(self, prefix: str) -> int:
        changed: int = await self._inner.strip_provenance_references(prefix)
        await self._written()
        return changed

    async def restore_link_state(self, state: LinkPriorState, tx: TxId) -> bool:
        """ADR-110 Amendment 16: a load's revert writing, so refused in a case reading a composite
        (ADR-099 Amendment 15), as the revert's other writes are; and the kept figures are cleared
        after it. It names no dataset of its own: the link keeps the datasets its prior state
        holds. Declared here, never passed on by `__getattr__`, which refuses the name."""
        await self._refuse_loading_here()
        restored = await self._inner.restore_link_state(state, tx)
        await self._written()
        return restored


class BulkDatasetStampingGraph(DatasetStampingGraph):
    """The same, over an adapter that is a `BulkGraphLoader`, and so one itself. The method is
    declared here, not passed on by `__getattr__`: Python's runtime protocol check looks attributes
    up statically, so a passed-on method does not make the wrapper a `BulkGraphLoader`, and the
    Enron seed, asking that question, refused to write after deleting its links (7 October 2026)."""

    async def bulk_load_edges(self, edges: Sequence[EdgeWrite], **kwargs: Any) -> Any:
        inner: Any = self.inner
        stamped = _stamp_edges(edges, self._into())
        await self._refuse_into_a_composite(_named(stamped))
        await self._checked(stamped)
        refuse_writes_above_the_ceiling(stamped)  # ADR-148 decision 10, the backstop
        result = await inner.bulk_load_edges(stamped, **kwargs)
        await self._written()
        return result


def stamping(
    inner: GraphPort,
    *,
    dataset: str | None = None,
    registry: DatasetRegistry | None = None,
) -> DatasetStampingGraph:
    """The stamping graph over `inner`: a `BulkGraphLoader` exactly when `inner` is one. With a
    `registry`, every write's datasets are checked against it first, a composite's refused."""
    if isinstance(inner, BulkGraphLoader):
        return BulkDatasetStampingGraph(inner, dataset=dataset, registry=registry)
    return DatasetStampingGraph(inner, dataset=dataset, registry=registry)


__all__: Sequence[str] = (
    "holds_a_level_in",
    "BulkDatasetStampingGraph",
    "DatasetRegistry",
    "UnknownDatasetError",
    "DatasetStampingGraph",
    "stamping",
    "case_datasets",
    "outside_any_case",
    "scope_to_case",
    "scope_a_monitor",
    "analyst_layer",
    "analyst_writes_into",
    "with_the_layer",
    "CompositeReadOnlyError",
    "reads_a_composite",
    "refuse_in_a_composite_case",
    "refuse_unless_in_the_layer",
    "refuse_writing_a_node_in_a_composite_case",
    "NoAnalystLayerError",
    "HoldsALevel",
    "read_only_layer",
    "set_case_datasets",
)
