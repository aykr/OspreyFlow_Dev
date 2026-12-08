"""The one way a working set is opened for writing (Q4's wiring; spec 03 §4): Valkey the cache,
PostgreSQL the record, and the rebuild's closure over the Conduit's graph, scheme, audit and the
deployment's declared units (`OrgUnitStore.names()`, read when a case is rebuilt, so a unit declared
since start is tried too: C-1010).

The Conduit's start (`app.py`'s lifespan) and every operational script that writes a case's set
(`seed_pid`, `revert_load`, `revert_promotion`, `remark_alert_nodes`) build their store here, so
none writes the cache without the record. `test_working_set_wiring.py` holds that no other module
constructs `ValkeyWorkingSetStore` for writing.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from typing import Any

import asyncpg
from valkey.asyncio import Valkey
from valkey.exceptions import ValkeyError

from ontology.handling import HandlingScheme
from ports.graph import GraphPort

from .rebuild import RebuildBook, rebuild_case
from .record import PostgresWorkingSetRecord, WorkingSetRecord
from .recorded import RecordedWorkingSetStore, migrate_from_cache
from .store import ValkeyWorkingSetStore, WorkingSetStorage

_log = logging.getLogger(__name__)

#: The deployment's declared units, asked when a case is rebuilt.
UnitNames = Callable[[], Awaitable[Sequence[str]]]


def recorded_working_store(
    cache: WorkingSetStorage,
    record: WorkingSetRecord,
    *,
    graph: GraphPort,
    scheme: HandlingScheme,
    units: UnitNames,
    audit: Any,
    book: RebuildBook | None = None,
) -> RecordedWorkingSetStore:
    """The record before the cache, and a cold cache rebuilt from the record, unit by unit."""

    async def rebuild(case_id: str, token: str) -> None:
        await rebuild_case(
            case_id,
            record=record,
            cache=cache,
            graph=graph,
            scheme=scheme,
            units=await units(),
            audit=audit,
            book=book,
            token=token,
        )

    return RecordedWorkingSetStore(cache, record, rebuild)


def valkey_recorded_store(
    valkey: Valkey,
    record: WorkingSetRecord,
    *,
    graph: GraphPort,
    scheme: HandlingScheme,
    units: UnitNames,
    audit: Any,
) -> RecordedWorkingSetStore:
    """`recorded_working_store` over the deployment's Valkey: the only place the Valkey store is
    made for writing."""
    return recorded_working_store(
        ValkeyWorkingSetStore(valkey), record, graph=graph, scheme=scheme, units=units, audit=audit
    )


@dataclass
class OpenedRecord:
    """The record and the unit list, opened for a script, which closes both when done."""

    record: PostgresWorkingSetRecord
    unit_names: UnitNames
    _close_units: Callable[[], Awaitable[None]]

    def store(
        self, valkey: Valkey, *, graph: GraphPort, scheme: HandlingScheme, audit: Any
    ) -> RecordedWorkingSetStore:
        return valkey_recorded_store(
            valkey, self.record, graph=graph, scheme=scheme, units=self.unit_names, audit=audit
        )

    async def close(self) -> None:
        await self.record.close()
        await self._close_units()


async def open_working_set_record(dsn: str) -> OpenedRecord:
    """For a script outside the Conduit: the record, and the declared units as the Conduit reads
    them (`OrgUnitStore`, which declares the units in use as the Conduit's start does, and gives no
    starting units: that is the installer's alone)."""
    from services.api.org_units import OrgUnitStore  # the Conduit's module; imported when used

    record = await PostgresWorkingSetRecord.connect(dsn)
    try:
        units = await OrgUnitStore.connect(dsn)
    except BaseException:
        await record.close()
        raise
    return OpenedRecord(record=record, unit_names=units.names, _close_units=units.close)


async def start_up_in_background(
    store: RecordedWorkingSetStore, record: WorkingSetRecord, retry_seconds: float = 30.0
) -> int:
    """The Conduit's start's background work on the working sets: the old expiries cleared
    (`keep_every_case_in_background`), then the record filled once from what the cache already
    holds (`migrate_from_cache`, idempotent). Each failed try is logged and tried again; the start
    never waits on Valkey or on this. Returns how many cases the cache held."""
    cache = store.cache
    keeper = getattr(cache, "keep_every_case_in_background", None)
    if keeper is not None:
        await keeper(retry_seconds)
    while True:
        try:
            cases = await migrate_from_cache(cache, record)
        except (ValkeyError, OSError, asyncpg.PostgresError) as error:
            _log.warning(
                "start-up could not fill the working sets' record from the cache (%s); "
                "trying again in %.0f s",
                error,
                retry_seconds,
            )
            await asyncio.sleep(retry_seconds)
            continue
        _log.info("start-up filled the working sets' record from %d case(s) in the cache", cases)
        return cases


__all__ = [
    "OpenedRecord",
    "UnitNames",
    "open_working_set_record",
    "recorded_working_store",
    "start_up_in_background",
    "valkey_recorded_store",
]
