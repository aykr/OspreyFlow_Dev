"""Rebuilds the search index from the graph (`spec/06_DECISIONS.md` ADR-150 decision 4). Run as
`python -m scripts.rebuild_search_index`, with the Conduit's environment. Every live node is
written into a new index named with its build time, the deployment's alias is moved onto it, and
the old index deleted, so readers never see a half-built index; running it twice is harmless.
`ospreyflow restore` runs it after a restore (ADR-114 Amendment 35 point 2). Its last line, on
success: `search index rebuilt: <documents> documents from <nodes> nodes, alias <alias> ->
<index>`.

**It waits for the graph store** (the owner's "sweep", 9 December 2026). Every path runs it just
after the stack comes up, and ArcadeDB can pass its health check while its first reads still time
out, or refuse connections for a while. A call ArcadeDB does not answer (any `httpx` transport
error: here only the graph store's client speaks `httpx`), and the schema's apply refused for want
of a connection (a `SchemaApplyError` from a `ConnectError` or `ConnectTimeout`, raised once
`apply_schema`'s own 15.5 seconds of re-sending are spent), is tried again: the whole rebuild
from the start, each try's connection closed (`feed_resources`), after a pause that grows from 2
to 30 seconds, for up to `GRAPH_WAIT_SECONDS`; a failed try leaves no index behind
(`services.search_index.rebuild`). After that it ends in words, exit 1. Any other failure is raised
at once, a schema script whose read timed out among them (it may still be running on the server,
`apply_schema`'s own rule): waiting would not mend it."""

from __future__ import annotations

import asyncio
import sys
import time

import httpx
from services.search_index.rebuild import rebuild
from services.search_index.resources import feed_resources

from adapters.graph_arcadedb.schema import SchemaApplyError

#: How long the rebuild waits for ArcadeDB to answer, from its first try.
GRAPH_WAIT_SECONDS = 300.0
_FIRST_PAUSE_SECONDS = 2.0
_LONGEST_PAUSE_SECONDS = 30.0
#: The clock and the pause, as module names so a test stands its own in.
_clock = time.monotonic
_sleep = asyncio.sleep


def _not_answered(error: BaseException) -> bool:
    """ArcadeDB did not answer: a transport error, or the schema's apply refused for want of a
    connection. Not a schema script whose read timed out (it may still be running on the server,
    `apply_schema`'s own rule), nor any refusal ArcadeDB answered with."""
    if isinstance(error, SchemaApplyError):
        return isinstance(error.__cause__, httpx.ConnectError | httpx.ConnectTimeout)
    return isinstance(error, httpx.TransportError)


async def _run() -> int:
    began = _clock()
    pause = _FIRST_PAUSE_SECONDS
    while True:
        try:
            async with feed_resources() as r:
                done = await rebuild(r.source, r.texts, r.client, r.alias, r.schema)
        except (httpx.TransportError, SchemaApplyError) as error:
            if not _not_answered(error):
                raise
            cause = error.__cause__ if isinstance(error, SchemaApplyError) else error
            if _clock() - began + pause > GRAPH_WAIT_SECONDS:
                print(
                    f"search index not rebuilt: ArcadeDB, the graph store, did not answer in the "
                    f"{GRAPH_WAIT_SECONDS / 60:.0f} minutes the rebuild waited for it "
                    f"({type(cause).__name__}). The search index is as it was. Check that ArcadeDB "
                    "is running and answers, then run this step again.",
                    file=sys.stderr,
                )
                return 1
            print(
                f"ArcadeDB, the graph store, did not answer yet ({type(cause).__name__}); it may "
                f"still be starting. Trying again in {pause:.0f} seconds.",
                file=sys.stderr,
                flush=True,
            )
            await _sleep(pause)
            pause = min(pause * 2, _LONGEST_PAUSE_SECONDS)
            continue
        print(
            f"search index rebuilt: {done.documents} documents from {done.nodes} nodes, "
            f"alias {r.alias} -> {done.index}"
        )
        return 0


def main(argv: list[str] | None = None) -> int:
    if argv if argv is not None else sys.argv[1:]:
        print(
            "usage: python -m scripts.rebuild_search_index (it takes no arguments)", file=sys.stderr
        )
        return 2
    return asyncio.run(_run())


if __name__ == "__main__":
    raise SystemExit(main())
