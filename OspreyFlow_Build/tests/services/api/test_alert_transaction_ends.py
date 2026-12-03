"""SE9m rows 9 and 10 (ADR-010 Amendment 3 decision 9, proposed in `process/lanes/v062/SE9m_ADR.diff`): an alert's
transactions never name an end the reader may not see, or one that is no longer the node's current revision.

An alert explanation's transactions cannot name a hidden end today only because every end is a referent and a hidden
referent refuses the whole alert (`alerts.py`, `ReadableEvidence.whole`; ADR-039). That rests on an invariant held by
construction and checked by nothing: an event alert's events' ends are among its `referent_node_ids`
(`rule_evaluation.Finding.from_hit`, `aml_rules._finding`, both computing `node_ids` from the events). Row 9 makes it
a refusal where a finding is made, so a finding built any other way cannot break it silently.

Row 10: when a correction supersedes a referent, the alert moves to the node's new revision (ADR-109 Amendment 12,
`AlertStore`'s settle), but the analytics store's events keep the old id, which the explanation serves as each
transaction's `source_id` or `target_id` (`alert_queue.explain_with_evidence`), and a report pack shows it as a name.

Hermetic: the graph, the store and the analytics store are `test_alert_evidence_withheld.py`'s doubles, each of which
refuses what the real one refuses. The analytics double answers each cited transaction with ends `n-a` and `n-b`, as
the store holds an event written before `n-b` was corrected.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime

import pytest
from services.api import alert_queue
from services.api.alerts import AlertNotFoundError
from services.api.rule_evaluation import Finding

from schemas.analytics import EventRecord
from schemas.domain import Principal
from tests.services.api.test_alert_evidence_withheld import (
    _HANDLING,
    CASE,
    READER,
    Analytics,
    Graph,
    Recorder,
    TriageStore,
    _alert,
)

DEPLOYER = Principal(id="deployer", clearance="SECRET", org_unit="unit-1")
WHEN = datetime(2026, 4, 2, 9, tzinfo=UTC)


def _paid(event_id: str, source: str, target: str) -> EventRecord:
    return EventRecord(event_id=event_id, edge_id=f"e-{event_id}", edge_type="TRANSACTED", source_id=source,
                       target_id=target, occurred_at=WHEN, properties={"amount": 950}, investigation_scope=CASE,
                       handling=_HANDLING)  # type: ignore[arg-type]  # fmt: skip


def _finding(node_ids: list[str], events: tuple[EventRecord, ...]) -> Finding:
    return Finding(rule=None, deployer=DEPLOYER, typology="structuring", subject="acct-a", refs=("acct-a",),  # type: ignore[arg-type]
                   words="Supplier A paid Supplier B in amounts under the threshold", node_ids=node_ids,
                   edge_ids=sorted({e.edge_id for e in events}), events=events)  # fmt: skip


# --- Row 9 -------------------------------------------------------------------------------------------------------


EVENTS = (_paid("t-1", "acct-a", "acct-b"), _paid("t-2", "acct-a", "acct-hidden"))


@pytest.mark.parametrize(
    "made",
    ["built with an end left out", "narrowed by replace, its events kept"],
)
def test_a_finding_whose_events_have_an_end_outside_its_nodes_is_refused(made: str) -> None:
    """`acct-hidden` is the far end of a cited transaction but not among the finding's nodes, so the alert would be
    read as whole by a reader who cannot see `acct-hidden`, and its explanation would name it. Red on main: such a
    finding is made without complaint. The second shape is how a finding's parts are made today (`dataclasses.replace`
    in `rule_evaluation`'s citation marking), which keeps the events only when it is told to."""
    with pytest.raises(ValueError, match="acct-hidden"):
        if made == "built with an end left out":
            _finding(["acct-a", "acct-b"], EVENTS)
        else:
            replace(_finding(["acct-a", "acct-b", "acct-hidden"], EVENTS), node_ids=["acct-a", "acct-b"])


def test_a_finding_whose_nodes_hold_every_end_is_made_as_before() -> None:
    """The legal shapes, so the refusal above cannot be met by refusing everything: every end among the nodes; a
    part with no events, as the citation marking makes (`replace(..., events=())`)."""
    whole = _finding(["acct-a", "acct-b", "acct-hidden"], EVENTS)
    assert whole.node_ids == ["acct-a", "acct-b", "acct-hidden"]
    assert replace(whole, node_ids=["acct-a"], events=()).node_ids == ["acct-a"]


# --- Row 10 ------------------------------------------------------------------------------------------------------


async def test_a_corrected_end_is_never_named_by_its_superseded_id() -> None:
    """The alert cited `n-a` and `n-b`; a correction superseded `n-b` with its new revision `n-b@2`, and the settle
    moved the alert to it (`referent_node_ids` now `n-a`, `n-b@2`). The cited transaction is still stored with
    `target_id` `n-b`. The explanation names only the current revision of each end, or refuses the alert as one that
    does not exist; never the superseded id. Red on main: its transaction's `target_id` is `n-b`."""
    moved = _alert("moved", nodes=["n-a", "n-b@2"], events=["t-1"])
    recorder = Recorder()
    graph, analytics = Graph(recorder), Analytics(recorder)
    try:
        explained, _ = await alert_queue.explain_with_evidence(
            TriageStore([moved]), graph, analytics, CASE, "moved", READER  # type: ignore[arg-type]
        )
    except AlertNotFoundError:
        return  # refused whole: allowed
    current = {n.id for n in explained.nodes}
    assert current == {"n-a", "n-b@2"}
    ends = {i for t in explained.transactions for i in (t.source_id, t.target_id)}
    assert "n-b" not in ends, explained.transactions
    assert ends <= current  # what a report pack's alert item shows as each end's name (`packs.alert_item`)
