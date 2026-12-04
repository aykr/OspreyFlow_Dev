"""The change-stream evaluator — `06_DECISIONS.md` ADR-037/038, Phase 7 Stage 6b. The bounds
Stage 6a deferred (concurrency limit, per-evaluation cost cap, overrun behaviour) land here,
because this is the first scheduled/event-driven consumer of the change stream Stage 6a built with
none — writing a lock with nothing yet acquiring it repeatedly would have been bounding a
mechanism that could not yet run unbounded (6a's own disclosed reasoning).

**Two evaluators, not one, because hotlists and monitors have genuinely different leak shapes —
`06_DECISIONS.md` ADR-036 and ADR-038 each already say so, not invented here.**

`evaluate_hotlists_for_entry` — a hotlist holds a bare identifier with no graph context at all
(ADR-038: "an analyst can hotlist a bare phone number... before it resolves to anything they can
see"), so *finding* a match needs a read unscoped to any one owner's own access — the same
`service_principal` `services/resolve/trigger.py` already uses for corpus-wide resolution, reused
here rather than inventing a second unrestricted identity — and *disclosing* it is a separate
decision, `06_DECISIONS.md` ADR-038's own `strict`/`notify` switch, applied via `alerts.py`'s
`record_match` using the hotlist owner's own principal.

`evaluate_monitors_for_entry` — a saved-pattern monitor evaluates as the saving analyst's own
principal, never a service principal (`06_DECISIONS.md` ADR-036, quoted directly: "no new
privileged code path, nothing the existing silent-truncation and access-control discipline does
not already require of every
other read"). `GraphPort.match` is already principal-filtered, so a monitor's own query can never
return a match its owner cannot see — there is no out-of-access case for `record_match`'s
`strict`/`notify` path to ever take for a monitor, and this module does not pretend one exists;
every monitor alert reaches `record_match` already proven visible by the match query itself.

**Deduplication, disclosed as coarse rather than assumed precise.** `GraphPort.match` returns one
`Subgraph` per pattern, not a list of discrete match instances — this build's own compiler
(`06_DECISIONS.md` ADR-030) has no concept of enumerating separate matches, only the union of
everything a pattern currently matches. A monitor's own "did this get a new match" question is
therefore answered at the whole-subgraph level: a hash of the current match's own sorted node/edge
ids, compared against the last hash this monitor alerted on (`Valkey`, one key per monitor). The
match set growing, shrinking to a different-but-nonempty set, or changing composition all count as
"new" and re-alert; an unchanged match set does not. This is coarser than per-instance dedup and
disclosed as such, not silently assumed to be the finer-grained thing a reader might expect from
"a new match."

**`status`, written on every evaluation attempt — Stage 6c, `06_DECISIONS.md` ADR-036's own
amendment.** A skipped evaluation (`principal_for_owner` returns `None`, or — for a monitor — its
own pattern no longer resolves) is not left as a silent in-memory `continue`: the hotlist/monitor
row's own `status` is written `"stopped"` before skipping, with why (ADR-044 Amendment 1),
`"active"` on every attempt that
genuinely resolves a principal and runs, so the owner (or another reader of the list/inbox) can see
it rather than believe a watch is live when 6c's own synchronous wiring (`app.py`'s
`run_studio_recipe`) never had a principal to evaluate it as. Not sticky — the next successful
attempt flips it back, so this reflects the most recent reach, not a one-way trip."""

from __future__ import annotations

import hashlib
import logging
from collections.abc import Awaitable, Callable, Iterator, Mapping
from dataclasses import dataclass
from typing import Any, Protocol

from services.resolve.trigger import service_principal
from valkey.asyncio import Valkey
from valkey.asyncio.lock import Lock
from valkey.exceptions import LockError

from knowledge_adapters import REGISTRY, NormalisationError
from ontology.handling import HandlingScheme
from ports.graph import GraphPort
from principal_auth import PrincipalExchangeError
from schemas.domain import (
    Alert,
    Hotlist,
    Monitor,
    OntologySchema,
    Principal,
    StoppedReason,
    Subgraph,
)

from .alerts import AlertStore, DisclosurePolicy, record_match
from .audit import AuditWriter
from .change_stream import ChangeStreamEntry
from .hotlist_values import EntryTest, entry_test, identifier_values
from .hotlists import HotlistStore
from .monitors import MonitorStore
from .pattern_store import PatternNotFoundError, PatternStore
from .value_match import ValueRefused
from .watch_reach import DatasetReach
from .watch_status import UNREACHABLE_STOPS_AT, reason_of

#: Bounds `services/resolve/trigger.py`'s own `LOCK_TTL_SECONDS`/`PAGE_SIZE` precedent —
#: conservative and disclosed as a guess, not a measurement, for the identical reason that
#: module's own docstring gives: no timing of a hotlist/monitor evaluation at corpus scale
#: exists anywhere in this repository.
LOCK_TTL_SECONDS = 5 * 60

#: The per-read cost cap (ADR-037, ADR-127 decision 7(a)): how many of a change-stream entry's
#: touched node ids one `GraphPort.get_nodes` read asks for. An entry's ids are read in chunks of
#: this size until all are read; it bounds one read, not how much of an entry is looked at. It is
#: not the number of hotlists themselves — a corpus-wide fan-out over many hotlists is
#: bounded by the overlap lock below (one evaluation in flight per hotlist at a time) and by the
#: caller's own population size, not by this constant.
MAX_TOUCHED_NODES_PER_EVALUATION = 200


def touched_chunks(node_ids: list[str]) -> Iterator[list[str]]:
    """An entry's node ids in chunks of `MAX_TOUCHED_NODES_PER_EVALUATION`, until all are given
    (ADR-127 decision 7(a): the cap is a cost bound per read, not a cut of the entry)."""
    for start in range(0, len(node_ids), MAX_TOUCHED_NODES_PER_EVALUATION):
        yield node_ids[start : start + MAX_TOUCHED_NODES_PER_EVALUATION]


_HOTLIST_LOCK_PREFIX = "hotlist:running:"
_MONITOR_LOCK_PREFIX = "monitor:running:"
_MONITOR_LAST_SIGNATURE_PREFIX = "monitor:last_signature:"


async def forget_monitor_signatures(valkey: Valkey) -> int:
    """Every watch's last match signature (`monitor:last_signature:*`), deleted; how many were.

    A revert calls it (`scripts/revert_load.py`'s `build_revert_deps`), so a match the reverted
    load took away alerts again when it is loaded again, though no evaluation saw it gone (R28,
    the owner, 3 December 2026). By `SCAN`, never `KEYS`."""
    deleted = 0
    cursor = 0
    while True:
        pattern = f"{_MONITOR_LAST_SIGNATURE_PREFIX}*"
        cursor, keys = await valkey.scan(cursor, match=pattern, count=500)
        if keys:
            deleted += await valkey.delete(*keys)
        if not cursor:
            return deleted


@dataclass(frozen=True)
class EvaluationResult:
    skipped: bool
    reason: str | None = None
    alerts: list[Alert] | None = None

    def alert_list(self) -> list[Alert]:
        return self.alerts or []


async def _with_overlap_guard(
    lock_key: str, valkey: Valkey, fn: Callable[[], Awaitable[list[Alert]]]
) -> EvaluationResult:
    lock: Lock = valkey.lock(lock_key, timeout=LOCK_TTL_SECONDS, blocking=False)
    acquired = await lock.acquire()
    if not acquired:
        # Overrun behaviour (ADR-037): skip the redundant trigger rather than queue or error it —
        # the identical choice `services/resolve/trigger.py`'s own overlap guard already makes,
        # relying on the lock to make the skip safe.
        return EvaluationResult(skipped=True, reason="an evaluation is already in progress")
    try:
        alerts = await fn()
        return EvaluationResult(skipped=False, alerts=alerts)
    finally:
        try:
            await lock.release()
        except LockError:
            pass


def watched_values(properties: Mapping[str, object]) -> set[str]:
    """The values a hotlist identifier is matched against on one node: its `value_normalised` (a
    number, an address, a handle), and — ADR-108 Amendment 5 — its `account_number` in the
    `account_ref` adapter's form, the form `hotlists.canonical_identifier` stores an account number
    in. A value an adapter refuses is not watched; nothing is guessed."""
    found: set[str] = set()
    value = properties.get("value_normalised")
    if isinstance(value, str) and value:
        found.add(value)
    number = properties.get("account_number")
    if isinstance(number, str) and number.strip():
        try:
            found.add(str(REGISTRY["account_ref"](number)))
        except NormalisationError:
            pass
    return found


_log = logging.getLogger(__name__)


async def _within_its_dataset(
    owner: Principal, dataset_id: str, reaches_dataset: DatasetReach | None, watch: str
) -> Principal | None:
    """The owner narrowed to a watch's dataset, or `None` (the watch is not matched) where the owner
    no longer reaches it, where no check was given (fail closed) or where the check failed. Each
    is logged: a watch that stops matching never does so silently (L2.10's review, item 4)."""
    if reaches_dataset is None:
        _log.warning("watch %s not matched: no dataset reach check was given", watch)
        return None
    try:
        reaches = await reaches_dataset(owner, dataset_id)
    except Exception:  # noqa: BLE001 - one watch's check never stops the others; it fails closed
        _log.warning("watch %s not matched: its owner's reach was not read", watch, exc_info=True)
        return None
    if not reaches:
        _log.info("watch %s not matched: its owner no longer reaches its dataset", watch)
        return None
    return owner.model_copy(update={"datasets": [dataset_id]})


async def _owner_or_why(
    principal_for_owner: Callable[[str], Awaitable[Principal | None]], owner_id: str
) -> tuple[Principal | None, StoppedReason | None]:
    """The owner as `principal_for_owner` resolves them, or why not (ADR-044 Amendment 1): a
    refusal it raises (`resolve_for_owner_detailed`'s) is its reason; `None` from a resolver that
    collapses them is `unresolved`. Any other fault is not a refusal, and is raised."""
    try:
        recipient = await principal_for_owner(owner_id)
    except PrincipalExchangeError as error:
        return None, reason_of(error)
    return (recipient, None) if recipient is not None else (None, "unresolved")


class _CountsUnreachable(Protocol):
    async def count_unreachable(self, watch_id: str) -> int: ...


async def _still_counting(
    store: _CountsUnreachable, watch_id: str, why: StoppedReason | None, watch: str
) -> bool:
    """ADR-044 Amendment 2: whether a load whose owner's sign-in could not be checked leaves the
    watch as it is (active, matching nothing) rather than stopping it: true for the first and
    second such load in a row, counted by the store so the count is the watch's own and outlives
    a restart; false from the third, and for any other reason, which stops it at once.
    `set_status`, any status, puts the count back to 0."""
    if why != "unreachable":
        return False
    in_a_row = await store.count_unreachable(watch_id)
    if in_a_row < UNREACHABLE_STOPS_AT:
        _log.info(
            "%s not matched: its owner's sign-in could not be checked (%d in a row)",
            watch,
            in_a_row,
        )
        return True
    return False


async def evaluate_hotlists_for_entry(
    entry: ChangeStreamEntry,
    *,
    graph: GraphPort,
    scheme: HandlingScheme,
    hotlist_store: HotlistStore,
    alert_store: AlertStore,
    audit: AuditWriter,
    valkey: Valkey,
    principal_for_owner: Callable[[str], Awaitable[Principal | None]],
    policy: DisclosurePolicy,
    reaches_dataset: DatasetReach | None = None,
    ontology: OntologySchema | None = None,
) -> list[Alert]:
    """One overlap-guarded evaluation per active hotlist. `principal_for_owner` is supplied by the
    caller, never resolved here — `06_DECISIONS.md` ADR-036's own "resolved fresh, never cached"
    requirement means a live, current `Principal` for the owner. **Async since `06_DECISIONS.md`
    ADR-043 (Phase 8 Stage 1):** a real caller's own implementation is a live OAuth2 Token Exchange
    call, not a synchronous lookup — `app.py`'s own `_evaluate_watches_best_effort` is the real
    implementation; this module still makes no assumption about what the callable does beyond
    awaiting it once per owner. A principal that cannot be resolved (`None`, or a refusal the
    detailed resolver raises) stops the hotlist with why (ADR-044 Amendment 1, `_owner_or_why`):
    this evaluation is skipped for that owner, never run against a stale or invented one.

    `matcher` below is deliberately unscoped — `06_DECISIONS.md` ADR-038's own addendum records
    why this is a justified exemption rather than an oversight `authorized-query-check` missed
    (it cannot see this shape at all: a module function, not a `*_authorized` store method), what
    the only barrier to disclosure is (`record_match`'s own `policy` path, called below with
    `recipient` — the owner's principal — never with `matcher`), and names the test that pins it."""
    if not entry.node_ids:
        return []
    matcher = service_principal(scheme)
    all_alerts: list[Alert] = []
    #: The entry's nodes by identifier value (`hotlist_values.identifier_values`: what hotlists
    #: have always watched, and each type's declared identifiers), read **once** however many
    #: hotlists are active (H hotlists over N nodes cost ceil(N / 200) reads, not H times that), and
    #: only when a hotlist needs them. Each holds only a node's id, datasets and type: the match is
    #: on the value, and R53's Look in on the type.
    index: dict[str, list[tuple[str, list[str], str | None]]] | None = None

    async def nodes_by_value() -> dict[str, list[tuple[str, list[str], str | None]]]:
        nonlocal index
        if index is None:
            built: dict[str, list[tuple[str, list[str], str | None]]] = {}
            # Every node of the entry is read (rule 2), a chunk at a time: the cap bounds the
            # cost of one read, never how much of the entry is looked at. A hidden or absent id
            # is left out of a chunk's answer alike.
            for chunk in touched_chunks(entry.node_ids):
                for node in await graph.get_nodes(chunk, matcher):
                    kind = getattr(node, "type", None)
                    for value in sorted(identifier_values(kind, node.properties, ontology)):
                        built.setdefault(value, []).append((node.id, list(node.datasets), kind))
            index = built  # only once whole: a failed read leaves nothing half-read behind
        return index

    async def matching(test: EntryTest, hotlist: Hotlist) -> list[tuple[str, list[str]]]:
        """The touched nodes the entry matches, each once. An exact entry looks its value up, as
        every hotlist always has; any other kind (R53) is tried on each value of the load, on the
        linear-time engine for a pattern (`value_match`)."""
        by_value = await nodes_by_value()
        if hotlist.match == "exact":
            candidates = by_value.get(hotlist.identifier, [])
            hits = [(i, d) for i, d, kind in candidates if test.looks_at(kind)]
        else:
            hits = [
                (i, d)
                for value, nodes in by_value.items()
                for i, d, kind in nodes
                if test.matches(kind, value)
            ]
        once: dict[str, list[str]] = {}
        for node_id, datasets in hits:
            once.setdefault(node_id, datasets)
        return list(once.items())

    for hotlist in await hotlist_store.list_all_active():
        recipient, why = await _owner_or_why(principal_for_owner, hotlist.owner_id)
        if recipient is None:
            if await _still_counting(hotlist_store, hotlist.id, why, f"hotlist:{hotlist.id}"):
                continue
            await hotlist_store.set_status(hotlist.id, "stopped", why)
            continue

        # R53: the entry's test. One kept before a limit was lowered or RE2 was upgraded is not
        # taken any more: never a silent non-match (the owner's RE2 ruling, 3 December 2026), so
        # the hotlist is stopped with its reason, shown to its owner beside it (ADR-044 Amendment
        # 1), and the load's other hotlists still run. A later load that takes it again resumes it.
        try:
            test = entry_test(hotlist.identifier, hotlist.match, hotlist.look_in, None)
        except ValueRefused as refused:
            _log.warning(
                "hotlist:%s stopped: its value is not taken (%s)", hotlist.id, refused.words
            )
            await hotlist_store.set_status(hotlist.id, "stopped", "value_refused")
            continue
        await hotlist_store.set_status(hotlist.id, "active")

        # ADR-099 Amendment 3: a hotlist made in a case watches that case's dataset, and its owner
        # is shown what it finds as that dataset's reader, only while they still reach it.
        if hotlist.dataset_id is not None:
            narrowed = await _within_its_dataset(
                recipient, hotlist.dataset_id, reaches_dataset, f"hotlist:{hotlist.id}"
            )
            if narrowed is None:
                continue
            recipient = narrowed

        # The owner's ruling of 4 December 2026 (the batch 9 review's M3, option (a)): under
        # `notify`, only an exact entry writes a stub for a match its owner may not see. A
        # starts-with, contains or pattern entry would let its owner narrow a hidden value load by
        # load (`^\+4477009007`, then one digit more), so its hidden match is suppressed and
        # audited exactly as under `strict`. A match its owner may see raises in full either way.
        disclosure: DisclosurePolicy = policy if hotlist.match == "exact" else "strict"

        async def _run(
            hotlist: Hotlist = hotlist,
            recipient: Principal = recipient,
            test: EntryTest = test,
            disclosure: DisclosurePolicy = disclosure,
        ) -> list[Alert]:
            found: list[Alert] = []
            for node_id, datasets in await matching(test, hotlist):
                # Another dataset's node is not in the hotlist's world: not even a `notify` stub,
                # which would say that something matched there.
                if hotlist.dataset_id is not None and hotlist.dataset_id not in datasets:
                    continue
                alert = await record_match(
                    graph=graph,
                    alert_store=alert_store,
                    audit=audit,
                    recipient=recipient,
                    rule_id=f"hotlist:{hotlist.id}",
                    matched_identifier=hotlist.identifier,
                    triggering_node_ids=[node_id],
                    policy=disclosure,
                    investigation_id=entry.investigation_id,
                    dataset_id=hotlist.dataset_id,
                    # ADR-133: the owner's team, which sees it while the hotlist's audience is
                    # `team` (read at the queue, so a later change of audience applies at once).
                    team=recipient.org_unit,
                )
                if alert is not None:
                    found.append(alert)
            return found

        result = await _with_overlap_guard(f"{_HOTLIST_LOCK_PREFIX}{hotlist.id}", valkey, _run)
        all_alerts.extend(result.alert_list())

    return all_alerts


async def evaluate_monitors_for_entry(
    entry: ChangeStreamEntry,
    *,
    graph: GraphPort,
    monitor_store: MonitorStore,
    pattern_store: PatternStore,
    alert_store: AlertStore,
    audit: AuditWriter,
    valkey: Valkey,
    principal_for_owner: Callable[[str], Awaitable[Principal | None]],
    reaches_dataset: DatasetReach | None = None,
) -> list[Alert]:
    """One overlap-guarded evaluation per active monitor. A watch with a dataset is matched only
    while its owner still reaches that dataset (`reaches_dataset`: a level on a case reading it,
    asked of the owner's own principal); without the check, such a watch is not matched at all
    (fail closed, rule 3). Async since `06_DECISIONS.md` ADR-043
    (Phase 8 Stage 1) — see `evaluate_hotlists_for_entry`'s own docstring above for the full
    reasoning, identical here. `policy` is not a parameter here — a
    monitor's own match is always principal-filtered by construction (this module's own docstring
    has the full reasoning), so `record_match` always takes its "visible" path and the
    `strict`/`notify` switch is never reached for a monitor alert, not merely defaulted to one
    side of it."""
    # The change stream entry gates *when* an evaluation runs and carries `investigation_id`
    # through to a fired alert; it does not otherwise shape *what* is checked — the pattern's own
    # query is re-run in full against the owner's current access each time, the same "re-verify
    # from the authoritative source" discipline `change_stream.py`'s own docstring already commits
    # this codebase to, rather than trying to infer from touched ids alone whether a pattern with
    # joins across them could newly match.
    all_alerts: list[Alert] = []

    for monitor in await monitor_store.list_all_active():
        recipient, why = await _owner_or_why(principal_for_owner, monitor.owner_id)
        if recipient is None:
            if await _still_counting(monitor_store, monitor.id, why, f"watch:{monitor.id}"):
                continue
            await monitor_store.set_status(monitor.id, "stopped", why)
            continue
        # Its owner can be acted as: not stopped, as a hotlist is set active here too, so a reason
        # left from an earlier stop is never shown once untrue (ADR-044 Amendment 1). A watch whose
        # owner no longer reaches its dataset is skipped below, not stopped (monitor_schedule's).
        await monitor_store.set_status(monitor.id, "active")
        # ADR-099 Amendment 3: the pattern is read, and matched, within the monitor's dataset, and
        # only while its owner still reaches it (L2.10 review item 4): narrowing the owner to the
        # dataset must never give back one they have lost.
        if monitor.dataset_id is not None:
            narrowed = await _within_its_dataset(
                recipient, monitor.dataset_id, reaches_dataset, f"monitor:{monitor.id}"
            )
            if narrowed is None:
                continue
            recipient = narrowed

        async def _run(monitor: Monitor = monitor, recipient: Principal = recipient) -> list[Alert]:
            return await match_monitor(
                monitor, recipient, graph=graph, monitor_store=monitor_store,
                pattern_store=pattern_store, alert_store=alert_store, audit=audit, valkey=valkey,
                investigation_id=entry.investigation_id,
            )  # fmt: skip

        result = await _with_overlap_guard(f"{_MONITOR_LOCK_PREFIX}{monitor.id}", valkey, _run)
        all_alerts.extend(result.alert_list())

    return all_alerts


async def match_monitor(
    monitor: Monitor,
    recipient: Principal,
    *,
    graph: GraphPort,
    monitor_store: MonitorStore,
    pattern_store: PatternStore,
    alert_store: AlertStore,
    audit: AuditWriter,
    valkey: Valkey,
    investigation_id: str | None,
) -> list[Alert]:
    """One watched pattern matched as its owner (`recipient`, resolved afresh and confined to the
    monitor's dataset by the caller), raising an alert for a match unlike the last it raised: what
    every load's change-stream entry runs, and what its own schedule runs (ADR-146 decision 4,
    G16; `monitor_schedule.py`)."""
    try:
        saved = await pattern_store.get_authorized(monitor.pattern_id, recipient)
    except PatternNotFoundError:
        # The pattern was deleted, or its owner changed — `PatternStore` has no delete
        # today, so in practice this is "the owning principal this monitor's own row
        # names no longer owns the pattern it was created against," ADR-036's own
        # "the monitor stops" case, extended from principal validity to pattern validity.
        await monitor_store.set_status(monitor.id, "stopped", "pattern_gone")
        return []
    await monitor_store.set_status(monitor.id, "active")
    subgraph = await graph.match(saved.definition, recipient)
    sig_key = f"{_MONITOR_LAST_SIGNATURE_PREFIX}{monitor.id}"
    if not subgraph.nodes and not subgraph.edges:
        # R28 (the owner, 3 December 2026): the match is gone, so when it comes back, even with
        # the same ids (a link withdrawn and restored), it is a new match and alerts again.
        await valkey.delete(sig_key)
        return []
    signature = _match_signature(subgraph)
    last = await valkey.get(sig_key)
    last_str = last.decode() if isinstance(last, bytes) else last
    if last_str == signature:
        return []
    await valkey.set(sig_key, signature)
    triggering_ids = [n.id for n in subgraph.nodes]
    alert = await record_match(
        graph=graph,
        alert_store=alert_store,
        audit=audit,
        recipient=recipient,
        rule_id=f"monitor:{monitor.id}",
        matched_identifier=saved.name,
        triggering_node_ids=triggering_ids,
        policy="strict",  # irrelevant here — see this function's own docstring
        investigation_id=investigation_id,
        dataset_id=monitor.dataset_id,
        # ADR-133 stage (a): a monitor's alert goes to its owner's team in the one queue.
        team=recipient.org_unit,
    )
    if alert is None:
        # R28: nothing was raised (a match with an element the owner may not see), so nothing
        # was told: the signature written above must not silence it once it can be raised.
        await valkey.delete(sig_key)
        return []
    return [alert]


async def match_monitor_guarded(
    monitor: Monitor, recipient: Principal, **kwargs: Any
) -> list[Alert]:
    """`match_monitor` under the monitor's own overlap guard, as each load's evaluation takes it, so
    a scheduled run and a load's never judge one watch at once."""
    valkey: Valkey = kwargs["valkey"]

    async def _run() -> list[Alert]:
        return await match_monitor(monitor, recipient, **kwargs)

    result = await _with_overlap_guard(f"{_MONITOR_LOCK_PREFIX}{monitor.id}", valkey, _run)
    return result.alert_list()


def _match_signature(subgraph: Subgraph) -> str:
    node_ids = sorted(n.id for n in subgraph.nodes)
    edge_ids = sorted(e.id for e in subgraph.edges)
    raw = "|".join(node_ids) + "::" + "|".join(edge_ids)
    return hashlib.sha256(raw.encode()).hexdigest()


__all__ = [
    "LOCK_TTL_SECONDS",
    "DatasetReach",
    "MAX_TOUCHED_NODES_PER_EVALUATION",
    "EvaluationResult",
    "evaluate_hotlists_for_entry",
    "evaluate_monitors_for_entry",
    "match_monitor",
    "match_monitor_guarded",
]
