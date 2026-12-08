"""Working-set storage — `spec/03_CONDUIT_MIDDLEWARE.md` §4: "One Valkey
hash per investigation holding the node and edge set in a compact binary
encoding, plus a capped stream of deltas for reconnect." A case's items stay
until removed (R96; §4 as amended on 6 December 2026: the 24-hour idle TTL it
had emptied the Preview's demo graph); memory is bounded by the caps, not by
time (`models.py` `MAX_NODES` 50,000 and `MAX_EDGES` 250,000; `working_set/test_service.py`
`test_expand_past_the_node_cap_raises_limit_exceeded_with_all_three_options` and
`test_expand_past_the_edge_cap_raises_limit_exceeded`).

`WorkingSetStorage` is a `Protocol` so `WorkingSetService`'s own logic —
the cap check, the projection, the reconnect gap detection — can be
exercised in tests against a fast in-memory fake
(`tests/services/api/working_set/fakes.py`) without a live Valkey, the
same reasoning `GraphPort` is a `Protocol` rather than a concrete class.
`ValkeyWorkingSetStore` is the one real implementation this phase ships.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from typing import Any, Protocol

import msgpack
from valkey.asyncio import Valkey
from valkey.exceptions import ResponseError, ValkeyError, WatchError

from conduit_common.valkey_compat import reply as _reply
from schemas.domain import Edge, EdgeId, Node, NodeId

from .access_index import (
    ABSENT,
    AccessCounts,
    AccessEntries,
    CountedIndex,
    adjacency_member,
    adjacency_prefix,
    build_counted_index,
    decode_edge_entry,
    decode_signature,
    encode_edge_entry,
    encode_signature,
    signature_id,
    signature_of,
    split_adjacency_member,
    split_triple_key,
    triple_key,
)
from .access_scripts import (
    ADD_EDGES,
    ADD_NODES,
    REMOVE_EDGES,
    REMOVE_NODES,
    REPLACE_EDGE_BODIES_IF_UNCHANGED,
)
from .models import WorkingSetDelta, decode_delta, lacks_record

_log = logging.getLogger(__name__)

#: How many times a rebuild of the access index starts over when a write lands while it is reading
#: (`ValkeyWorkingSetStore._rebuild_access_index`).
_REBUILD_ATTEMPTS = 5

#: Where the write scripts' first argument once carried the 24-hour idle TTL (`access_scripts.py`):
#: a placeholder since spec 03 §4's amendment of 6 December 2026 (R96: a case's items stay until
#: removed), kept so the scripts' other arguments keep their places. Nothing expires a working set.
_NO_TTL = 0

#: Approximate cap on the capped delta stream (`~` trim, not exact — Valkey
#: trims to *approximately* this many entries for O(1) trimming rather than
#: an exact count that would need a full scan). A client that has missed
#: more than this many deltas gets a gap and resnapshots regardless, so the
#: approximation costs nothing the protocol doesn't already handle.
DELTA_STREAM_MAXLEN = 2000


@dataclass(frozen=True)
class EdgeRewrite:
    """What `rewrite_edges_if_unchanged` did: how many links it replaced, and how many it left
    because the stored body was no longer the one it had read."""

    rewritten: int
    skipped: int


class WorkingSetStorage(Protocol):
    async def source_fidelity_nodes(self, investigation_id: str) -> dict[NodeId, Node]: ...
    async def source_fidelity_edges(self, investigation_id: str) -> dict[EdgeId, Edge]: ...

    async def access_counts(self, investigation_id: str) -> AccessCounts:
        """What a reader's figures are computed from, without reading a body or an element (ADR-124
        Amendment 4): the signatures by key, how many nodes carry each, and how many links carry
        each (link, source end, target end) triple, with the epoch and versions they were read at.
        Kept by every method that writes bodies, in the same transaction, so it equals what the
        bodies say; `build_counted_index` is the oracle. Small whatever the case holds, and never
        sent anywhere: it is the service's own input."""
        ...

    async def access_entries(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> AccessEntries:
        """The entries of the named ids only: each stored node's signature key, each stored link's
        (signature key, source, target), and the signature key of those links' stored ends. What the
        membership of a request's ids is judged by, and what says which of them are stored. The
        result carries the epoch the entries were read at: a request compares it with the epoch of
        the counts it judges them by, since a rebuild that renumbers the signatures replaces it."""
        ...

    async def adjacent_edge_ids(
        self, investigation_id: str, node_ids: Sequence[NodeId]
    ) -> dict[NodeId, list[EdgeId]]:
        """The stored links at each of these nodes, whether or not the node is stored: what a node
        that is about to arrive would complete."""
        ...

    async def stored_node_signatures(self, investigation_id: str) -> dict[NodeId, str]:
        """Every stored node's signature key. For a case whose reader's view is known to be small
        and whose nodes must be named (`expand`'s links among); not for a count."""
        ...

    async def node_ids(self, investigation_id: str) -> set[NodeId]:
        """Ids only, not the full node payload — the cheap check `expand`
        and `seed` need to tell a genuinely new node from one already in
        the working set, without paying for every stored property on
        every call."""
        ...

    async def edge_ids(self, investigation_id: str) -> set[EdgeId]: ...

    async def get_edge(self, investigation_id: str, edge_id: EdgeId) -> Edge | None:
        """One link by id, source fidelity, or `None` when this investigation's working set does
        not hold it. A single hash lookup — link notes ask this on every read and write, and
        loading the whole edge set to answer it would grow with the case."""
        ...

    async def get_node(self, investigation_id: str, node_id: NodeId) -> Node | None:
        """One node by id, source fidelity, or `None` — the other half of `get_edge`'s question
        (does each end of the link stand in the working set?)."""
        ...

    async def get_members(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[dict[NodeId, Node], dict[EdgeId, Edge]]:
        """The named nodes and links, source fidelity, in one read; an id this investigation's
        working set does not hold is absent from the result. At least one id of each kind. The read
        asked is the same whatever is stored, so a caller that judges the result in memory takes the
        same trips for an element the reader may not see as for one that is not there."""
        ...

    async def case_ids(self) -> list[str]:
        """Every case that has a working set stored, whoever opened it: for the one caller that
        must reach them all, a revert removing a load's elements from every canvas."""
        ...

    async def held_among(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[set[NodeId], set[EdgeId]]:
        """Which of these nodes and links this case's working set stores, by id and nothing else
        (no reader, no clearance): one hash lookup each, in chunks, never a read of the whole
        set."""
        ...

    async def drop_deltas(self, investigation_id: str) -> None:
        """Drops the case's stored delta stream and keeps its sequence counter. What it held (the
        bodies of what was added, and every removal's record) can name an element a revert has
        since taken back, so the next catch-up of any client behind the revert finds a gap and is
        sent a full snapshot, which is projected from the stored set. A client up to date is not
        affected: the next delta appended is the next number."""
        ...

    async def add_nodes(self, investigation_id: str, nodes: Sequence[Node]) -> None: ...
    async def add_edges(self, investigation_id: str, edges: Sequence[Edge]) -> None: ...
    async def remove_nodes(self, investigation_id: str, node_ids: Sequence[NodeId]) -> None: ...

    async def remove_edges(self, investigation_id: str, edge_ids: Sequence[EdgeId]) -> None:
        """`remove_nodes` alone lets an edge outlive the node it once
        needed — harmless for ordinary `DELETE /nodes` (`_project`'s
        endpoint check already excludes an edge whose endpoint is gone
        from every *projected* read), but `WorkingSetService.restore`
        needs the store's edge set to exactly match a target step's, not
        merely a superset of it: an edge added *after* a step was
        recorded, between two nodes both still present at that step,
        would otherwise survive a restore to it. This is that direct
        removal path."""
        ...

    async def rewrite_edges_if_unchanged(
        self, investigation_id: str, rewrite: Callable[[Edge], Edge | None]
    ) -> EdgeRewrite:
        """Reads every stored link, asks `rewrite` for each one's replacement (`None`: leave it),
        and replaces each link **only if its stored body is still the one read**: a link a running
        Conduit removed or replaced in between is skipped, never brought back or overwritten, and
        is counted in `skipped`. A replacement must keep the link's id, ends, handling and datasets
        (`ValueError` otherwise, before anything is written): the access index is not touched, so
        it must not need to be. Used by `scripts/strip_change_provenance.py`, which changes only a
        reference in the provenance."""
        ...

    async def node_count(self, investigation_id: str) -> int: ...
    async def edge_count(self, investigation_id: str) -> int: ...
    async def next_seq(self, investigation_id: str) -> int: ...
    async def current_seq(self, investigation_id: str) -> int: ...
    async def append_delta(self, investigation_id: str, delta: WorkingSetDelta) -> None: ...

    async def deltas_after(
        self, investigation_id: str, since_seq: int
    ) -> list[WorkingSetDelta] | None:
        """`None` means `since_seq` has fallen off the capped stream (or
        nothing has ever been recorded for this investigation) — the
        caller's signal to resnapshot rather than patch
        (`03_CONDUIT_MIDDLEWARE.md` §3.2). It is also `None` when any delta after `since_seq` is a
        removal or a replacement stored without the record of what it removed (`lacks_record`,
        written before ADR-124 decision 4): none can be projected for a reader, so the reader is
        sent a full snapshot."""
        ...

    async def clear(self, investigation_id: str) -> None:
        """Test support — drops every key for `investigation_id`.
        Never called from the ordinary read/expand path."""
        ...

    async def get_threshold(self, investigation_id: str) -> float | None:
        """`None` means no `PUT /v1/resolution/threshold` has ever run for this investigation —
        the caller's signal to use `services/resolve/projection.py`'s `DEFAULT_THRESHOLD`
        (Balanced, 0.95) rather than a stored value (`01_DOMAIN_MODEL.md` §4's three detents)."""
        ...

    async def set_threshold(self, investigation_id: str, tau: float) -> None: ...

    async def is_ready(self, investigation_id: str) -> bool:
        """Whether the case was checked against the durable record since this cache last lost
        its data (Q4; the C2 clearing review's M1): the mark is a key beside the case's own, so
        whatever empties the cache takes it too, and it holds the server run it was made in, so a
        Valkey started from an older dump (an unclean stop, a restore, a failover) does not trust
        the mark the dump held (the owner's R161)."""
        ...

    async def drop_checked(
        self,
        investigation_id: str,
        token: str,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId],
    ) -> None:
        """A check's removal of what the cache holds and the record does not (a dump's items, R161),
        each step made only while the pending mark is the check's own (`CheckSuperseded` else)."""
        ...

    async def begin_ready(self, investigation_id: str) -> str | None:
        """A check against the record begins: the pending mark taken, with a token of this check's
        own, only if no check holds it (`None` when one does: the caller waits for that check's
        mark, never takes the case from it; the C2 re-check's M3, round 2). The mark expires unless
        kept (`keep_ready`), so a check whose Conduit stopped does not hold the case for ever."""
        ...

    async def keep_ready(self, investigation_id: str, token: str) -> bool:
        """The pending mark's expiry renewed while its check runs, if still the check's own."""
        ...

    async def give_up_ready(self, investigation_id: str, token: str) -> None:
        """A check that failed gives its pending mark back, if still its own, so the next call
        need not wait for the mark to expire."""
        ...

    async def finish_ready(self, investigation_id: str, token: str) -> bool:
        """The check ends: its pending mark becomes the case's ready mark, only if the mark is
        still this check's own; `False` when the cache lost it meanwhile (the check runs again)."""
        ...

    async def write_checked(
        self,
        investigation_id: str,
        token: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        tau: float | None,
    ) -> None:
        """A rebuild's write (the items, then the links, then the threshold), each step made only
        while the case's pending mark is still the check's own `token`: raises `CheckSuperseded`,
        having written nothing more, once another check, a clear or a loss has taken it (the C2
        re-check's M2), so a check superseded mid-rebuild never writes what it read before."""
        ...


def _node_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:nodes"


def _edge_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:edges"


def _seq_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:seq"


def _deltas_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:deltas"


def _threshold_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:threshold"


def _access_nodes_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:access_nodes"


def _access_edges_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:access_edges"


def _access_signatures_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:access_signatures"


def _meta_key(investigation_id: str) -> str:
    """The scalars of the access index as fields of one hash (`sig_counter`, `sigs_version`,
    `version`, `epoch`, `self_links`), so that they are lost together and a reader's check sees
    it."""
    return f"ws:{investigation_id}:access_meta"


def _sig_numbers_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:sig_numbers"


def _node_counts_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:node_counts"


def _edge_counts_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:edge_counts"


def _adjacency_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:adjacency"


def _ready_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:ready"


def _ready_pending_key(investigation_id: str) -> str:
    return f"ws:{investigation_id}:ready_pending"


#: The pending mark becomes the ready mark only if it is still this check's own, in one step, and
#: the ready mark holds the server run it was made in (`INFO server`'s `run_id`, read in the same
#: step; empty when the server gives none, so never trusted), with no expiry (the owner's R161).
_FINISH_READY = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
  local info = redis.pcall('INFO', 'server')
  local run = ''
  if type(info) == 'string' then run = string.match(info, 'run_id:(%x+)') or '' end
  redis.call('SET', KEYS[2], run)
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
"""

#: Where a connection pool keeps the server run its newest connection found (R161).
_RUN_ATTRIBUTE = "_ospreyflow_valkey_run_id"
_RUN_ID = re.compile(r"run_id:([0-9a-f]+)")


def _run_of(info: Any) -> str:
    text = info.decode() if isinstance(info, bytes) else str(info)
    found = _RUN_ID.search(text)
    return found.group(1) if found else ""


def _watch_the_server_run(client: Any) -> None:
    """Each new connection of this client's pool reads the server's run once (`INFO server`),
    before its first command, and keeps it on the pool: a restart, a restore or a failover is a new
    run, met on the first new connection after it, with no `INFO` on any call (R161)."""
    pool = getattr(client, "connection_pool", None)
    if pool is None:
        return
    if pool.connection_kwargs.get("valkey_connect_func") is not None:
        # Another hook is there already (the client sets the key to None by default): the run is
        # then not watched, and `_server_run` gives none, so no mark is trusted (checked, never
        # served from a dump).
        setattr(pool, _RUN_ATTRIBUTE, "")
        return

    async def connected(connection: Any) -> None:
        await connection.on_connect()
        try:
            await connection.send_command("INFO", "server")
            run = _run_of(await connection.read_response())
        except ResponseError:
            run = ""  # a server that answers no INFO: no mark is trusted
        setattr(pool, _RUN_ATTRIBUTE, run)

    pool.connection_kwargs["valkey_connect_func"] = connected
    # A connection the pool made before this store keeps the hook it was made with when it
    # reconnects, so each is given this one too.
    for held in (
        *getattr(pool, "_available_connections", ()),
        *getattr(pool, "_in_use_connections", ()),
    ):
        held.valkey_connect_func = connected


#: The pending mark given back, only if it is still this check's own.
_GIVE_UP_READY = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('DEL', KEYS[1])
end
return 1
"""

#: The pending mark's expiry renewed, only while it is still this check's own.
_KEEP_READY = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
  return 1
end
return 0
"""

#: A rebuild's threshold, set only while the pending mark is still its check's own (one step).
_SET_THRESHOLD_IF_CHECKING = """
if redis.call('GET', KEYS[1]) ~= ARGV[1] then
  return 0
end
redis.call('SET', KEYS[2], ARGV[2])
return 1
"""

_SUPERSEDED = "working set check superseded"


class CheckSuperseded(Exception):  # noqa: N818 - says what happened, as `EdgeRewrite` does
    """A check's write refused: the case's pending mark is no longer the check's own."""


def _script_keys(investigation_id: str) -> list[str]:
    """The fourteen keys every script takes, in the order `access_scripts.py` documents."""
    return [
        _node_key(investigation_id),
        _edge_key(investigation_id),
        _access_nodes_key(investigation_id),
        _access_edges_key(investigation_id),
        _access_signatures_key(investigation_id),
        _sig_numbers_key(investigation_id),
        _meta_key(investigation_id),
        _node_counts_key(investigation_id),
        _edge_counts_key(investigation_id),
        _adjacency_key(investigation_id),
        _seq_key(investigation_id),
        _deltas_key(investigation_id),
        _threshold_key(investigation_id),
        _ready_pending_key(investigation_id),
    ]


def _derived_keys(investigation_id: str) -> list[str]:
    """What the index derives from the bodies: a rebuild replaces these and keeps the signature
    tables and the scalars (it only appends to them)."""
    return [
        _access_nodes_key(investigation_id),
        _access_edges_key(investigation_id),
        _node_counts_key(investigation_id),
        _edge_counts_key(investigation_id),
        _adjacency_key(investigation_id),
    ]


def _index_keys(investigation_id: str) -> list[str]:
    """Every key of the access index, for `clear` and the TTL."""
    return [
        *_derived_keys(investigation_id),
        _access_signatures_key(investigation_id),
        _sig_numbers_key(investigation_id),
        _meta_key(investigation_id),
    ]


#: The most elements one script takes. A restore writes tens of thousands; each chunk is
#: its own script and leaves the bodies and the index consistent, so none holds Valkey for the
#: length of the whole.
_SCRIPT_CHUNK = 1_000


def _epoch_text(raw: bytes | None) -> str:
    return raw.decode() if raw else ""


def _refuse_a_move(old: Edge, new: Edge) -> None:
    """A conditional replacement leaves the access entry, the counts and the adjacency alone, so it
    may not change what they are made from: the id, the ends, the handling or the datasets."""
    if (new.id, new.source, new.target) != (old.id, old.source, old.target) or signature_of(
        new.handling, new.datasets
    ) != signature_of(old.handling, old.datasets):
        raise ValueError(f"a rewrite of {old.id} would change its id, ends, handling or datasets")


def _chunks(items: Sequence[Any]) -> list[Sequence[Any]]:
    return [items[i : i + _SCRIPT_CHUNK] for i in range(0, len(items), _SCRIPT_CHUNK)]


class ValkeyWorkingSetStore:
    """`spec/03_CONDUIT_MIDDLEWARE.md` §4/§7 — the `ws:{investigation_id}`
    layer. Nodes and edges live in a hash, msgpack-encoded per
    `Node`/`Edge`'s own JSON-mode shape (`model_dump(mode="json")`,
    `model_validate`) — binary, but still the exact model, not a bespoke
    wire format to keep in sync by hand. The delta stream is a genuine
    Valkey Stream, `XADD`ed with an *explicit* ID of `f"{seq}-0"` rather
    than an autogenerated timestamp-based one: `seq` is already the
    protocol's own monotonic sequence number
    (`03_CONDUIT_MIDDLEWARE.md` §3.2), and reusing it as the stream ID is
    what makes `XRANGE (since_seq-0 +` — everything strictly after what
    the client last acknowledged — a single, cheap lookup instead of a
    scan-and-filter."""

    def __init__(self, client: Valkey) -> None:
        self._client = client
        #: How many times the access index was found not to cover its bodies and was rebuilt: a
        #: case written before the index existed, or an index that lost something. Never expected
        #: to move on a deployment that has run for a day; each is also logged.
        self.access_index_rebuilds = 0
        #: Called between the rebuild's read of the bodies and its write, with the case id. Only a
        #: test sets it, to land a write in that gap.
        self._between_rebuild_read_and_write: Callable[[str], Awaitable[None]] | None = None
        #: Called after each write script, with its name and how many elements it took. Only a
        #: test sets it, to look at the store between chunks.
        self._after_script: Callable[[str, int], Awaitable[None]] | None = None
        #: Called by `rewrite_edges_if_unchanged` between its read and its write, with the case id.
        #: Only a test sets it, to land a write of a running Conduit in that gap.
        self._between_read_and_write: Callable[[str], Awaitable[None]] | None = None
        #: Every write script run: (name, elements, seconds). What the benchmark reads the longest
        #: single script from, and what a test reads the chunk sizes from.
        self.script_runs: list[tuple[str, int, float]] = []
        self._scripts: dict[str, Any] = {}
        #: How long a check's pending mark holds the case unless kept (`keep_ready`): a check whose
        #: Conduit stopped mid-check releases it after this long (the C2 re-check's M3, round 2).
        self.pending_ms = 15_000
        _watch_the_server_run(client)

    async def _run_once(
        self,
        name: str,
        source: str,
        investigation_id: str,
        args: list[Any],
        elements: int,
        token: str | None = None,
    ) -> Any:
        script = self._scripts.get(name)
        if script is None:
            script = self._scripts[name] = self._client.register_script(source)
        started = time.monotonic()
        reply = await _reply(
            script(
                keys=_script_keys(investigation_id),
                args=[_NO_TTL if token is None else token, uuid.uuid4().hex, *args],
            )
        )
        self.script_runs.append((name, elements, time.monotonic() - started))
        if self._after_script is not None:
            await self._after_script(name, elements)
        return reply

    async def _run(
        self,
        name: str,
        source: str,
        investigation_id: str,
        args: list[Any],
        elements: int,
        token: str | None = None,
    ) -> Any:
        """One write script (`access_scripts.py`): the bodies, the counts, the entries and the
        adjacency in one atomic step, the version counted up, every key kept (no expiry), so that
        nothing follows it. A script that finds the index damaged stops and says so: the index is
        rebuilt from the bodies, and the chunk runs again (once: a second refusal is raised).
        With a check's `token`, a script whose check was superseded writes nothing and
        `CheckSuperseded` is raised."""
        try:
            return await self._run_once(name, source, investigation_id, args, elements, token)
        except ResponseError as error:
            if _SUPERSEDED in str(error):
                raise CheckSuperseded(investigation_id) from error
            if "access index damaged" not in str(error):
                raise
            _log.warning(
                "a write to %s found the access index damaged (%s)", investigation_id, error
            )
            await self._rebuild_access_index(investigation_id)
            try:
                return await self._run_once(name, source, investigation_id, args, elements, token)
            except ResponseError as again:
                if _SUPERSEDED in str(again):
                    raise CheckSuperseded(investigation_id) from again
                raise

    async def _touch_ttl(self, investigation_id: str) -> None:
        """Every key of the case's set kept: any expiry removed (one an older Conduit set). A case's
        items stay until removed (R96; spec 03 §4 as amended on 6 December 2026)."""
        pipe = self._client.pipeline()
        for key in (
            _node_key(investigation_id),
            _edge_key(investigation_id),
            _seq_key(investigation_id),
            _deltas_key(investigation_id),
            _threshold_key(investigation_id),
            *_index_keys(investigation_id),
        ):
            pipe.persist(key)
        await _reply(pipe.execute())

    async def keep_every_case(self) -> int:
        """The Conduit's start: every working-set key (`ws:*`) an older Conduit gave the 24-hour
        idle TTL loses it, so a case nobody writes to after the upgrade keeps its set (the
        Preview's demo graph, 6 December 2026). Touches no other key. Returns how many keys it
        looked at."""
        seen = 0
        pipe = self._client.pipeline()
        async for raw in self._client.scan_iter(match="ws:*", count=500):
            pipe.persist(raw)
            seen += 1
            if seen % 500 == 0:
                await _reply(pipe.execute())
                pipe = self._client.pipeline()
        await _reply(pipe.execute())
        return seen

    async def keep_every_case_in_background(self, retry_seconds: float = 30.0) -> int:
        """`keep_every_case`, run as the Conduit's start's background task (round 2, cause 2): the
        start never waits on Valkey, so a Conduit comes up while Valkey is unreachable, as it did
        before R96. Each failed sweep is logged and tried again after `retry_seconds`, until one
        succeeds; the task is cancelled at shutdown. Persisting is idempotent, so a sweep cut short
        and run again leaves the same keys. Returns how many keys the successful sweep looked at."""
        while True:
            try:
                seen = await self.keep_every_case()
            except (ValkeyError, OSError) as error:
                _log.warning(
                    "start-up could not clear old working-set expiries (Valkey: %s); "
                    "trying again in %.0f s",
                    error,
                    retry_seconds,
                )
                await asyncio.sleep(retry_seconds)
                continue
            _log.info("start-up cleared old working-set expiries over %d key(s)", seen)
            return seen

    async def source_fidelity_nodes(self, investigation_id: str) -> dict[NodeId, Node]:
        raw = await _reply(self._client.hgetall(_node_key(investigation_id)))
        return {
            node_id.decode(): Node.model_validate(msgpack.unpackb(blob, raw=False))
            for node_id, blob in raw.items()
        }

    async def source_fidelity_edges(self, investigation_id: str) -> dict[EdgeId, Edge]:
        raw = await _reply(self._client.hgetall(_edge_key(investigation_id)))
        return {
            edge_id.decode(): Edge.model_validate(msgpack.unpackb(blob, raw=False))
            for edge_id, blob in raw.items()
        }

    async def access_counts(self, investigation_id: str) -> AccessCounts:
        """The counts as stored, read in one transaction with what they should cover. Every way the
        index can lose something is noticed here by a check that reads no element, and the index is
        then rebuilt from the bodies (`_rebuild_access_index`), once, logged and counted:

        - the entries and the counts of nodes (and of links) add up to the bodies;
        - every signature a count names has a definition, and the definitions, the numbers and
          the counters agree (`sig_counter == sigs_version == HLEN(sig_defs) == HLEN(sig_numbers)`);
        - the adjacency holds two members for every link and one for a link at a single node
          (`ZCARD == 2 * links - self_links`);
        - a case that holds anything has an epoch.

        A case written before the index existed (a deployment upgraded under a live case, its
        24-hour keys not yet expired) has bodies and no counts, so the first check fails. What keeps
        the counts equal to the bodies is that every write is one script with its entries
        (`access_scripts.py`); `build_counted_index` is what the consistency tests hold them to.
        None of this is a defence against eviction: that is the deployment's `noeviction`."""
        pipe = self._client.pipeline(transaction=True)
        pipe.hlen(_node_key(investigation_id))
        pipe.hlen(_edge_key(investigation_id))
        pipe.hlen(_access_nodes_key(investigation_id))
        pipe.hlen(_access_edges_key(investigation_id))
        pipe.hgetall(_access_signatures_key(investigation_id))
        pipe.hlen(_sig_numbers_key(investigation_id))
        pipe.hgetall(_node_counts_key(investigation_id))
        pipe.hgetall(_edge_counts_key(investigation_id))
        pipe.hgetall(_meta_key(investigation_id))
        pipe.zcard(_adjacency_key(investigation_id))
        (
            node_bodies,
            edge_bodies,
            node_entries,
            edge_entries,
            raw_signatures,
            number_count,
            raw_node_counts,
            raw_edge_counts,
            raw_meta,
            adjacency_size,
        ) = await _reply(pipe.execute())
        signatures = {k.decode(): decode_signature(v) for k, v in raw_signatures.items()}
        node_counts = {k.decode(): int(v) for k, v in raw_node_counts.items()}
        edge_counts = {split_triple_key(k.decode()): int(v) for k, v in raw_edge_counts.items()}
        meta = {k.decode(): v.decode() for k, v in raw_meta.items()}
        counter = int(meta.get("sig_counter", 0))
        named = set(node_counts) | {
            key for triple in edge_counts for key in triple if key != ABSENT
        }
        holds_something = node_bodies + edge_bodies + len(signatures) > 0
        if (
            not node_bodies == node_entries == sum(node_counts.values())
            or not edge_bodies == edge_entries == sum(edge_counts.values())
            or not named <= set(signatures)
            or not len(signatures) == number_count == counter == int(meta.get("sigs_version", 0))
            or adjacency_size != 2 * edge_entries - int(meta.get("self_links", 0))
            or (holds_something and not meta.get("epoch"))
        ):
            return await self._rebuild_access_index(investigation_id)
        return AccessCounts(
            epoch=meta.get("epoch", ""),
            version=int(meta.get("version", 0)),
            sigs_version=int(meta.get("sigs_version", 0)),
            signatures=signatures,
            node_counts=node_counts,
            edge_counts=edge_counts,
        )

    async def _rebuild_access_index(self, investigation_id: str) -> AccessCounts:
        """The index from the bodies, written in place of whatever was there, and safe against a
        write landing meanwhile: the body hashes, the signature tables and the scalars are
        `WATCH`ed, so a write between the read and the write of the index makes the transaction
        fail and the rebuild start over (`_REBUILD_ATTEMPTS` times, then it raises: an index
        nothing can settle is not served).

        **Signature numbers are never changed.** A reader may hold a number (a readable set kept for
        it, a script running alongside), and another signature given it would be judged as the
        first. When the tables are whole (the definitions, the numbers and the counters agree) the
        rebuild keeps every number and only appends the signatures the bodies have and the tables
        lack, and keeps the epoch. When they are not, nothing that was kept about their numbers
        can be trusted: they are numbered afresh and the epoch is replaced, which is a new key for
        everything keyed by it."""
        keys = (
            _node_key(investigation_id),
            _edge_key(investigation_id),
            _access_signatures_key(investigation_id),
            _sig_numbers_key(investigation_id),
            _meta_key(investigation_id),
        )
        for attempt in range(_REBUILD_ATTEMPTS):
            async with self._client.pipeline(transaction=True) as pipe:
                try:
                    await _reply(pipe.watch(*keys))
                    raw_nodes = await _reply(pipe.hgetall(keys[0]))
                    raw_edges = await _reply(pipe.hgetall(keys[1]))
                    defs = await _reply(pipe.hgetall(keys[2]))
                    kept = {
                        k.decode(): v.decode()
                        for k, v in (await _reply(pipe.hgetall(keys[3]))).items()
                    }
                    meta = {
                        k.decode(): v.decode()
                        for k, v in (await _reply(pipe.hgetall(keys[4]))).items()
                    }
                    index = build_counted_index(
                        {
                            nid.decode(): Node.model_validate(msgpack.unpackb(blob, raw=False))
                            for nid, blob in raw_nodes.items()
                        },
                        {
                            eid.decode(): Edge.model_validate(msgpack.unpackb(blob, raw=False))
                            for eid, blob in raw_edges.items()
                        },
                    )
                    if self._between_rebuild_read_and_write is not None:
                        await self._between_rebuild_read_and_write(investigation_id)
                    counter = int(meta.get("sig_counter", 0))
                    whole = (
                        len(defs) == len(kept) == counter == int(meta.get("sigs_version", 0))
                        and sorted(kept.values(), key=int)
                        == [str(n) for n in range(1, counter + 1)]
                        and {k.decode() for k in defs} == set(kept.values())
                    )
                    numbers = dict(kept) if whole else {}
                    appended = 0
                    for sid in sorted(index.signatures):
                        if sid not in numbers:
                            counter = len(numbers) + 1 if not whole else counter + 1
                            numbers[sid] = str(counter)
                            appended += 1
                    pipe.multi()  # type: ignore[no-untyped-call]
                    pipe.delete(*_derived_keys(investigation_id))
                    if not whole:
                        pipe.delete(*keys[2:5])
                    if numbers:
                        pipe.hset(_sig_numbers_key(investigation_id), mapping=numbers)
                        pipe.hset(
                            _access_signatures_key(investigation_id),
                            mapping={
                                numbers[sid]: encode_signature(sig)
                                for sid, sig in index.signatures.items()
                            },
                        )
                    meta_key = _meta_key(investigation_id)
                    if whole:
                        pipe.hset(meta_key, "sig_counter", str(counter))
                        pipe.hincrby(meta_key, "sigs_version", appended)
                        pipe.hsetnx(meta_key, "epoch", uuid.uuid4().hex)
                    else:
                        pipe.hset(
                            meta_key,
                            mapping={
                                "sig_counter": counter,
                                "sigs_version": counter,
                                "epoch": uuid.uuid4().hex,
                            },
                        )
                    pipe.hset(meta_key, "self_links", str(index.self_links))
                    pipe.hincrby(meta_key, "version", 1)
                    if index.nodes:
                        pipe.hset(
                            _access_nodes_key(investigation_id),
                            mapping={nid: numbers[sid] for nid, sid in index.nodes.items()},
                        )
                    if index.edges:
                        pipe.hset(
                            _access_edges_key(investigation_id),
                            mapping={
                                eid: encode_edge_entry(numbers[sid], source, target)
                                for eid, (sid, source, target) in index.edges.items()
                            },
                        )
                    if index.node_counts:
                        pipe.hset(
                            _node_counts_key(investigation_id),
                            mapping={numbers[sid]: n for sid, n in index.node_counts.items()},
                        )
                    if index.edge_counts:
                        pipe.hset(
                            _edge_counts_key(investigation_id),
                            mapping={
                                triple_key(
                                    numbers[e],
                                    numbers.get(a, ABSENT),
                                    numbers.get(b, ABSENT),
                                ): n
                                for (e, a, b), n in index.edge_counts.items()
                            },
                        )
                    if index.adjacency:
                        pipe.zadd(
                            _adjacency_key(investigation_id),
                            {adjacency_member(n, e): 0 for n, e in index.adjacency},
                        )
                    await _reply(pipe.execute())
                except WatchError:
                    _log.info(
                        "access index rebuild for %s interrupted by a write (attempt %d)",
                        investigation_id,
                        attempt + 1,
                    )
                    continue
            self.access_index_rebuilds += 1
            _log.warning(
                "the access index of %s did not cover its bodies and was rebuilt "
                "(%d nodes, %d links; rebuild number %d in this process)",
                investigation_id,
                len(index.nodes),
                len(index.edges),
                self.access_index_rebuilds,
            )
            await self._touch_ttl(investigation_id)
            return await self.access_counts(investigation_id)
        raise RuntimeError(
            f"the access index of {investigation_id} could not be rebuilt: writes kept landing"
        )

    async def access_entries(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> AccessEntries:
        """The entries of the named ids, with the epoch they were read at. The epoch is read in the
        same transaction as the entries (and again with the ends of the links, which are a second
        read), so that a caller can tell that a rebuild which renumbered the signatures landed
        between its read of the counts and this one: a number in these entries then names
        another signature than the table it holds does. Epochs that differ between the two reads
        are returned as one that matches nothing."""
        meta = _meta_key(investigation_id)
        pipe = self._client.pipeline(transaction=True)
        pipe.hget(meta, "epoch")
        if node_ids:
            pipe.hmget(_access_nodes_key(investigation_id), list(node_ids))
        if edge_ids:
            pipe.hmget(_access_edges_key(investigation_id), list(edge_ids))
        read = await _reply(pipe.execute())
        epoch = _epoch_text(read[0])
        found = iter(read[1:])
        nodes: dict[NodeId, str] = {}
        edges: dict[EdgeId, tuple[str, NodeId, NodeId]] = {}
        if node_ids:
            nodes = {
                i: v.decode() for i, v in zip(node_ids, next(found), strict=True) if v is not None
            }
        if edge_ids:
            edges = {
                i: decode_edge_entry(v)
                for i, v in zip(edge_ids, next(found), strict=True)
                if v is not None
            }
        wanted = sorted({n for _, source, target in edges.values() for n in (source, target)})
        ends = dict(nodes)
        missing = [n for n in wanted if n not in ends]
        if missing:
            again = self._client.pipeline(transaction=True)
            again.hget(meta, "epoch")
            again.hmget(_access_nodes_key(investigation_id), missing)
            second_epoch, found_ends = await _reply(again.execute())
            if _epoch_text(second_epoch) != epoch:
                epoch = f"{epoch}->{_epoch_text(second_epoch)}"
            ends.update(
                {i: v.decode() for i, v in zip(missing, found_ends, strict=True) if v is not None}
            )
        return AccessEntries(nodes, edges, {n: ends[n] for n in wanted if n in ends}, epoch)

    async def adjacent_edge_ids(
        self, investigation_id: str, node_ids: Sequence[NodeId]
    ) -> dict[NodeId, list[EdgeId]]:
        """The stored links at each of these nodes, whether or not the node is stored (the
        adjacency is kept for both): one range per node, sent together."""
        if not node_ids:
            return {}
        pipe = self._client.pipeline(transaction=False)
        for node_id in node_ids:
            prefix = adjacency_prefix(node_id)
            pipe.zrangebylex(
                _adjacency_key(investigation_id), b"[" + prefix, b"[" + prefix + b"\xff"
            )
        found = await _reply(pipe.execute())
        return {
            node_id: [member[len(adjacency_prefix(node_id)) :].decode() for member in members]
            for node_id, members in zip(node_ids, found, strict=True)
        }

    async def stored_node_signatures(self, investigation_id: str) -> dict[NodeId, str]:
        raw = await _reply(self._client.hgetall(_access_nodes_key(investigation_id)))
        return {k.decode(): v.decode() for k, v in raw.items()}

    async def read_counted_index(self, investigation_id: str) -> CountedIndex:
        """Everything the index holds as the keys hold it, read directly and keyed by full
        signature id: for the consistency tests, which compare it with `build_counted_index`.
        Reads whatever is stored, without rebuilding."""
        client = self._client
        nodes = await _reply(client.hgetall(_access_nodes_key(investigation_id)))
        edges = await _reply(client.hgetall(_access_edges_key(investigation_id)))
        defs = await _reply(client.hgetall(_access_signatures_key(investigation_id)))
        node_counts = await _reply(client.hgetall(_node_counts_key(investigation_id)))
        edge_counts = await _reply(client.hgetall(_edge_counts_key(investigation_id)))
        members = await _reply(client.zrange(_adjacency_key(investigation_id), 0, -1))
        meta = await _reply(client.hgetall(_meta_key(investigation_id)))
        signatures = {k.decode(): decode_signature(v) for k, v in defs.items()}
        ids = {key: signature_id(sig) for key, sig in signatures.items()}

        def sid(key: str) -> str:
            return ABSENT if key == ABSENT else ids[key]

        index = CountedIndex(signatures={ids[k]: sig for k, sig in signatures.items()})
        index.nodes = {k.decode(): sid(v.decode()) for k, v in nodes.items()}
        for k, v in edges.items():
            key, source, target = decode_edge_entry(v)
            index.edges[k.decode()] = (sid(key), source, target)
        index.node_counts = {sid(k.decode()): int(v) for k, v in node_counts.items()}
        for k, v in edge_counts.items():
            e, a, b = split_triple_key(k.decode())
            index.edge_counts[(sid(e), sid(a), sid(b))] = int(v)
        for member in members:
            index.adjacency.add(split_adjacency_member(member))
        index.self_links = int(meta.get(b"self_links", 0))
        return index

    async def node_ids(self, investigation_id: str) -> set[NodeId]:
        raw = await _reply(self._client.hkeys(_node_key(investigation_id)))
        return {key.decode() for key in raw}

    async def case_ids(self) -> list[str]:
        cases: set[str] = set()
        for suffix in ("nodes", "edges"):
            async for raw in self._client.scan_iter(match=f"ws:*:{suffix}", count=500):
                key = raw.decode() if isinstance(raw, bytes) else str(raw)
                cases.add(key[len("ws:") : -len(f":{suffix}")])
        return sorted(cases)

    async def held_among(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[set[NodeId], set[EdgeId]]:
        held: tuple[set[str], set[str]] = (set(), set())
        for ids, key, found in (
            (node_ids, _node_key(investigation_id), held[0]),
            (edge_ids, _edge_key(investigation_id), held[1]),
        ):
            unique = list(dict.fromkeys(ids))
            for chunk in _chunks(unique):
                blobs = await _reply(self._client.hmget(key, list(chunk)))
                found.update(i for i, blob in zip(chunk, blobs, strict=True) if blob is not None)
        return held

    async def drop_deltas(self, investigation_id: str) -> None:
        await _reply(self._client.delete(_deltas_key(investigation_id)))

    async def edge_ids(self, investigation_id: str) -> set[EdgeId]:
        raw = await _reply(self._client.hkeys(_edge_key(investigation_id)))
        return {key.decode() for key in raw}

    async def get_edge(self, investigation_id: str, edge_id: EdgeId) -> Edge | None:
        blob = await _reply(self._client.hget(_edge_key(investigation_id), edge_id))
        if blob is None:
            return None
        return Edge.model_validate(msgpack.unpackb(blob, raw=False))

    async def get_node(self, investigation_id: str, node_id: NodeId) -> Node | None:
        blob = await _reply(self._client.hget(_node_key(investigation_id), node_id))
        if blob is None:
            return None
        return Node.model_validate(msgpack.unpackb(blob, raw=False))

    async def get_members(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[dict[NodeId, Node], dict[EdgeId, Edge]]:
        """Both hashes in one transaction: one trip, and one moment's bodies."""
        pipe = self._client.pipeline(transaction=True)
        pipe.hmget(_node_key(investigation_id), list(node_ids))
        pipe.hmget(_edge_key(investigation_id), list(edge_ids))
        node_blobs, edge_blobs = await _reply(pipe.execute())
        return (
            {
                node_id: Node.model_validate(msgpack.unpackb(blob, raw=False))
                for node_id, blob in zip(node_ids, node_blobs, strict=True)
                if blob is not None
            },
            {
                edge_id: Edge.model_validate(msgpack.unpackb(blob, raw=False))
                for edge_id, blob in zip(edge_ids, edge_blobs, strict=True)
                if blob is not None
            },
        )

    async def add_nodes(self, investigation_id: str, nodes: Sequence[Node]) -> None:
        await self._add_nodes(investigation_id, nodes, None)

    async def add_edges(self, investigation_id: str, edges: Sequence[Edge]) -> None:
        await self._add_edges(investigation_id, edges, None)

    async def write_checked(
        self,
        investigation_id: str,
        token: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        tau: float | None,
    ) -> None:
        """Each chunk's script asks the pending mark in the same step as its write
        (`access_scripts.py`), and so does the threshold's: a chunk written before another check
        took the mark was written before that check read the cache, so it is that check's to see."""
        await self._add_nodes(investigation_id, nodes, token)
        await self._add_edges(investigation_id, edges, token)
        if tau is None:
            return
        script = self._scripts.get("set_threshold_if_checking")
        if script is None:
            script = self._scripts["set_threshold_if_checking"] = self._client.register_script(
                _SET_THRESHOLD_IF_CHECKING
            )
        done = await _reply(
            script(
                keys=[_ready_pending_key(investigation_id), _threshold_key(investigation_id)],
                args=[token, str(tau)],
            )
        )
        if not done:
            raise CheckSuperseded(investigation_id)
        await self._touch_ttl(investigation_id)

    async def _add_nodes(
        self, investigation_id: str, nodes: Sequence[Node], token: str | None
    ) -> None:
        for chunk in _chunks(nodes):
            args: list[Any] = []
            for node in chunk:
                signature = signature_of(node.handling, node.datasets)
                args += [
                    node.id,
                    msgpack.packb(node.model_dump(mode="json"), use_bin_type=True),
                    signature_id(signature),
                    encode_signature(signature),
                ]
            await self._run("add_nodes", ADD_NODES, investigation_id, args, len(chunk), token)

    async def _add_edges(
        self, investigation_id: str, edges: Sequence[Edge], token: str | None
    ) -> None:
        for chunk in _chunks(edges):
            args: list[Any] = []
            for edge in chunk:
                signature = signature_of(edge.handling, edge.datasets)
                args += [
                    edge.id,
                    msgpack.packb(edge.model_dump(mode="json"), use_bin_type=True),
                    signature_id(signature),
                    encode_signature(signature),
                    edge.source,
                    edge.target,
                ]
            await self._run("add_edges", ADD_EDGES, investigation_id, args, len(chunk), token)

    async def remove_nodes(self, investigation_id: str, node_ids: Sequence[NodeId]) -> None:
        for chunk in _chunks(node_ids):
            await self._run("remove_nodes", REMOVE_NODES, investigation_id, list(chunk), len(chunk))

    async def remove_edges(self, investigation_id: str, edge_ids: Sequence[EdgeId]) -> None:
        for chunk in _chunks(edge_ids):
            await self._run("remove_edges", REMOVE_EDGES, investigation_id, list(chunk), len(chunk))

    async def rewrite_edges_if_unchanged(
        self, investigation_id: str, rewrite: Callable[[Edge], Edge | None]
    ) -> EdgeRewrite:
        """The conditional rewrite (`WorkingSetStorage`): the bodies are read as stored (raw), and
        each replacement goes in by a script that compares the stored body with the one read, in
        the same step as the write, so nothing a running Conduit does in between is undone."""
        raw = await _reply(self._client.hgetall(_edge_key(investigation_id)))
        changes: list[tuple[bytes, bytes, bytes]] = []
        for edge_id, blob in raw.items():
            old = Edge.model_validate(msgpack.unpackb(blob, raw=False))
            new = rewrite(old)
            if new is None:
                continue
            _refuse_a_move(old, new)
            packed = msgpack.packb(new.model_dump(mode="json"), use_bin_type=True)
            changes.append((edge_id, blob, packed))
        if self._between_read_and_write is not None:
            await self._between_read_and_write(investigation_id)
        replaced = 0
        for chunk in _chunks(changes):
            args = [part for change in chunk for part in change]
            replaced += int(
                await self._run(
                    "rewrite_edges",
                    REPLACE_EDGE_BODIES_IF_UNCHANGED,
                    investigation_id,
                    args,
                    len(chunk),
                )
            )
        return EdgeRewrite(rewritten=replaced, skipped=len(changes) - replaced)

    async def node_count(self, investigation_id: str) -> int:
        return int(await _reply(self._client.hlen(_node_key(investigation_id))))

    async def edge_count(self, investigation_id: str) -> int:
        return int(await _reply(self._client.hlen(_edge_key(investigation_id))))

    async def next_seq(self, investigation_id: str) -> int:
        seq = int(await _reply(self._client.incr(_seq_key(investigation_id))))
        await self._touch_ttl(investigation_id)
        return seq

    async def current_seq(self, investigation_id: str) -> int:
        value = await _reply(self._client.get(_seq_key(investigation_id)))
        return int(value) if value is not None else 0

    async def append_delta(self, investigation_id: str, delta: WorkingSetDelta) -> None:
        stream_id = f"{delta.seq}-0"
        await _reply(
            self._client.xadd(
                _deltas_key(investigation_id),
                {"json": delta.model_dump_json()},
                id=stream_id,
                maxlen=DELTA_STREAM_MAXLEN,
                approximate=True,
            )
        )
        await self._touch_ttl(investigation_id)

    async def deltas_after(
        self, investigation_id: str, since_seq: int
    ) -> list[WorkingSetDelta] | None:
        current = await self.current_seq(investigation_id)
        if since_seq >= current:
            return []
        entries = await _reply(
            self._client.xrange(_deltas_key(investigation_id), min=f"({since_seq}-0", max="+")
        )
        if not entries:
            return None  # everything since `since_seq` has been trimmed
        oldest_seq = int(entries[0][0].decode().split("-", 1)[0])
        if oldest_seq != since_seq + 1:
            return None  # a gap: something between since_seq+1 and oldest_seq-1 was trimmed
        deltas: list[WorkingSetDelta] = []
        for _stream_id, fields in entries:
            payload = fields[b"json"].decode()
            deltas.append(decode_delta(json.loads(payload)))
        if any(lacks_record(d) for d in deltas):
            return None  # a removal stored before it carried its record: a full snapshot instead
        return deltas

    async def clear(self, investigation_id: str) -> None:
        await _reply(
            self._client.delete(
                _node_key(investigation_id),
                _edge_key(investigation_id),
                _seq_key(investigation_id),
                _deltas_key(investigation_id),
                _threshold_key(investigation_id),
                *_index_keys(investigation_id),
                _ready_key(investigation_id),
                _ready_pending_key(investigation_id),
            )
        )

    async def _server_run(self) -> str:
        """The server run this client's connections found (R161), read once if none has yet."""
        pool = getattr(self._client, "connection_pool", None)
        run = getattr(pool, _RUN_ATTRIBUTE, None)
        if run is None:
            try:
                info = await _reply(self._client.info("server"))
                run = str(info.get("run_id") or "") if isinstance(info, dict) else _run_of(info)
            except ResponseError:
                run = ""
            if pool is not None:
                setattr(pool, _RUN_ATTRIBUTE, run)
        return str(run)

    async def is_ready(self, investigation_id: str) -> bool:
        """One `GET` (where an `EXISTS` was): the mark counts only if it holds the server's run."""
        held = await _reply(self._client.get(_ready_key(investigation_id)))
        run = await self._server_run()
        if held is None or not run:
            return False
        return (held.decode() if isinstance(held, bytes) else str(held)) == run

    async def drop_checked(
        self,
        investigation_id: str,
        token: str,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId],
    ) -> None:
        for chunk in _chunks(list(edge_ids)):
            await self._run(
                "remove_edges", REMOVE_EDGES, investigation_id, list(chunk), len(chunk), token
            )
        for chunk in _chunks(list(node_ids)):
            await self._run(
                "remove_nodes", REMOVE_NODES, investigation_id, list(chunk), len(chunk), token
            )

    async def begin_ready(self, investigation_id: str) -> str | None:
        token = uuid.uuid4().hex
        taken = await _reply(
            self._client.set(
                _ready_pending_key(investigation_id), token, nx=True, px=self.pending_ms
            )
        )
        return token if taken else None

    async def keep_ready(self, investigation_id: str, token: str) -> bool:
        script = self._scripts.get("keep_ready")
        if script is None:
            script = self._scripts["keep_ready"] = self._client.register_script(_KEEP_READY)
        kept = await _reply(
            script(keys=[_ready_pending_key(investigation_id)], args=[token, self.pending_ms])
        )
        return bool(kept)

    async def give_up_ready(self, investigation_id: str, token: str) -> None:
        script = self._scripts.get("give_up_ready")
        if script is None:
            script = self._scripts["give_up_ready"] = self._client.register_script(_GIVE_UP_READY)
        await _reply(script(keys=[_ready_pending_key(investigation_id)], args=[token]))

    async def finish_ready(self, investigation_id: str, token: str) -> bool:
        script = self._scripts.get("finish_ready")
        if script is None:
            script = self._scripts["finish_ready"] = self._client.register_script(_FINISH_READY)
        done = await _reply(
            script(
                keys=[_ready_pending_key(investigation_id), _ready_key(investigation_id)],
                args=[token],
            )
        )
        return bool(done)

    async def get_threshold(self, investigation_id: str) -> float | None:
        value = await _reply(self._client.get(_threshold_key(investigation_id)))
        return float(value) if value is not None else None

    async def set_threshold(self, investigation_id: str, tau: float) -> None:
        await _reply(self._client.set(_threshold_key(investigation_id), str(tau)))
        await self._touch_ttl(investigation_id)
