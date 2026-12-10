"""A load whose commit did not apply is not recorded (owner ruling R245; `CLAUDE.md` rule 2).

PID R5 on `sweep` was recorded in the run ledger as loaded, with its row keys kept, while the store
held nothing of it: ArcadeDB 26.10.1 answered its commit 204 for a session it had already expired.
The client now proves each commit (`CommitNotApplied`) and refuses a commit on a session its
keep-alive lost (`SessionLost`); this holds the load path to what that is for: the error reaches the
caller, and the sink's `committed` (the ledger record and the kept row keys) never runs.

- `test_a_commit_that_did_not_apply_raises_and_records_nothing`: plant, catch the commit's error in
  `load_with_rules` and go on to record the load.
"""

from __future__ import annotations

import pytest
from services.api.studio_publish import load_with_rules

from adapters.graph_arcadedb.client import CommitNotApplied, CommitUnconfirmed, SessionLost
from adapters.media_objectstore.testing import InMemoryMediaStore
from tests.ingest.recipe_test_support import (
    MergingGraph,
    local_staging,  # noqa: F401 (the autouse fixture)
)
from tests.ingest.test_load_record_created_and_merged import (
    LOADER,
    ONTOLOGY,
    SCHEME,
    _recipe,
)
from tests.ingest.test_row_keys import KeyStore, Sink


class _UnappliedCommit(MergingGraph):
    """The stand-in graph, whose commit is answered as 26.10.1 answered R5's: the client's proof
    finds nothing stored (or the keep-alive lost the session first)."""

    def __init__(self, error: Exception) -> None:
        super().__init__(ONTOLOGY)
        self.error = error

    async def commit_transaction(self, tx: object) -> None:
        self.open_nodes.clear()
        self.open_edges.clear()
        raise self.error


@pytest.mark.parametrize(
    "error",
    [
        CommitNotApplied("marker not stored"),
        CommitUnconfirmed("outcome unknown"),
        SessionLost("keep-alive failed: 404"),
    ],
    ids=["not-applied", "unconfirmed", "session-lost"],
)
async def test_a_commit_that_did_not_apply_raises_and_records_nothing(
    error: Exception,
) -> None:
    sink = Sink(KeyStore(), "case-1")
    graph = _UnappliedCommit(error)
    rows = [
        {"payer": f"SYN-{i}", "payee": f"SYN-{i + 1000}", "paid_at": "2026-03-01T09:00:00+00:00",
         "memo": ""}
        for i in range(5)
    ]  # fmt: skip
    with pytest.raises(type(error)):
        await load_with_rules(
            _recipe(),
            rows,
            LOADER,
            graph=graph,  # type: ignore[arg-type]
            ontology=ONTOLOGY,
            load_id="load-1",
            investigation_scope="case-1",
            source="private_cash.csv",
            media=InMemoryMediaStore(),
            rules=None,
            scheme=SCHEME,
            sink=sink,
        )
    assert sink.records == [], "the load was recorded although its commit did not apply"
    assert graph.committed_nodes == []
