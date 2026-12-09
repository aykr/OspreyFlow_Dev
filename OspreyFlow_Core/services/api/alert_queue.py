"""The one alert queue and an alert's explanation (`06_DECISIONS.md` ADR-109 phase B; ADR-133
decision 5 and stage (a)).

**One queue for every kind (ADR-133 stage (a)).** The queue a case's Monitoring place shows holds
its typology alerts (the case team's) and the hotlist and monitor alerts the reader owns or that are
shared with their team (`alerts.queue_scope`, decided in the query, rule 3). Each carries its kind,
its severity and who may see it. `queue` below stays the typology alerts alone: it is what the
Reports view and neighbourhood risk count (ADR-111), which ADR-134 widens, not this stage.

**One queue per case (ruling 3).** Every member of the case reads the rule-raised alerts of the
case; the rule still evaluated as its deployer (ADR-036), only readership widens. **What a reader
cannot see, they are not shown (rule 3, ADR-039's all-or-nothing):** an alert any of whose entities,
links or transactions the reader cannot read is left out of the queue and its count, and opening
it answers as if it did not exist — its words name what it concerns, so a partial alert would
disclose the hidden part. Visibility is always the adapters' own answer, read as the reader
(`alerts.read_evidence`; until ADR-146 decision 10, gap map G2, the list checked nodes alone).

**Triage.** An open alert is claimed by one member (or released again), and closed with a
disposition and its reason. A *true positive* is the human confirmation rule 5 waits for: the
alert's `Alert` node is confirmed (asserted, `confirmed_by` the member). A *false positive* closes
the alert and leaves the node `inferred` — a suggestion nobody confirmed, which is what it was.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Collection, Mapping, Sequence
from datetime import UTC, date, datetime, timedelta
from typing import TYPE_CHECKING

from services.extract.writer import confirm_edge, confirm_node

from ontology.handling import sources_in_full
from ports.analytics import AnalyticsPort
from ports.graph import GraphPort
from schemas.analytics import EventFilter, EventListRequest, EventRecord
from schemas.domain import (
    SUPPRESS_DAYS_MAX,
    Alert,
    AlertExplanation,
    AlertGraphWithheld,
    AlertMode,
    Edge,
    ExplainedTransaction,
    Node,
    Principal,
    ProvenanceState,
    QueuedAlert,
)

from .alerts import (
    EVENT_CHUNK,
    AlertNotFoundError,
    AlertStore,
    AlertTriageConflict,
    QueueRow,
    QueueShow,
    as_read,
    evidence_node_ids,
    purge_copies,
    raiser_reads_admitting,
    read_evidence,
    settle_repoints,
)
from .dataset_scope import refuse_unless_in_the_layer

if TYPE_CHECKING:
    from .working_set.service import WorkingSetService

#: The properties that name an entity, most telling first.
_NAME_PROPERTIES = (
    "name",
    "account_number",
    "value_normalised",
    "family_name",
    "title",
    "rule_id",
)


def node_name(node: Node) -> str:
    for key in _NAME_PROPERTIES:
        value = node.properties.get(key)
        if isinstance(value, str) and value.strip():
            if key == "family_name" and node.properties.get("given_names"):
                return f"{node.properties['given_names']} {value}"
            return value
    return f"{node.type} {node.id[-6:]}"


def summary_of(alert: Alert, nodes: dict[str, Node]) -> str:
    """The finding in words, each entity named as the reader sees it, not by its id. A hotlist or
    monitor alert has no words of its own; it is said from what it found."""
    if alert.rule_id.startswith("analyst:"):
        named = ", ".join(node_name(nodes[i]) for i in alert.referent_node_ids if i in nodes)
        return f"{alert.words or 'Raised by an analyst'}: {named}" if named else (alert.words or "")
    if alert.words is None and alert.typology is None:
        named = ", ".join(node_name(nodes[i]) for i in alert.referent_node_ids if i in nodes)
        if alert.rule_id.startswith("hotlist:"):
            if alert.mode is AlertMode.NOTIFY_STUB:
                return "A hotlisted identifier matched data you cannot see."
            return f"A hotlisted identifier appeared: {named}"
        if alert.rule_id.startswith("monitor:"):
            return f"A watched pattern matched: {named}"
    words = alert.words or alert.typology or "Alert"
    for node_id, node in nodes.items():
        words = words.replace(node_id, node_name(node))
    return words


def suppressed_today(alert: Alert, today: date | None = None) -> bool:
    """ADR-146 Amendment 1: suppressed through its last day, and never after, with no action."""
    until = alert.suppressed_until
    return until is not None and until >= (today or datetime.now(UTC).date())


def _queued(row: QueueRow, summary: str, *, lead_of: Collection[str] = ()) -> QueuedAlert:
    routed = row.alert.routed_team
    return QueuedAlert(
        alert=row.alert,
        summary=summary,
        kind=row.kind,
        severity=row.severity,
        audience=row.audience,
        team=routed if routed is not None else (row.alert.team if row.audience == "team" else None),
        suppressed=suppressed_today(row.alert),
        lead=routed is not None and routed in lead_of,
    )


async def monitoring_queue(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    reader: Principal,
    *,
    kinds: Sequence[str] | None = None,
    severities: Sequence[str] | None = None,
    statuses: Sequence[str] | None = None,
    show: QueueShow | None = None,
    older_than_days: int | None = None,
    lead_of: Collection[str] = (),
) -> list[QueuedAlert]:
    """The one queue, as `reader` may see it: `monitoring_queue_and_left_out` without its flag."""
    shown, _ = await monitoring_queue_and_left_out(
        store, graph, analytics, investigation_id, reader, kinds=kinds, severities=severities,
        statuses=statuses, show=show, older_than_days=older_than_days, lead_of=lead_of,
    )  # fmt: skip
    return shown


async def monitoring_queue_and_left_out(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    reader: Principal,
    *,
    kinds: Sequence[str] | None = None,
    severities: Sequence[str] | None = None,
    statuses: Sequence[str] | None = None,
    show: QueueShow | None = None,
    older_than_days: int | None = None,
    lead_of: Collection[str] = (),
) -> tuple[list[QueuedAlert], bool]:
    """ADR-133 decision 5: the one queue, as `reader` may see it. Which rows is the query's answer
    (`AlertStore.list_queue`, rule 3); everything they cite (nodes, links and transactions, ADR-146
    decision 10) is then read **once per kind, in one batch**, as the reader, through each
    adapter's own access step (`alerts.read_evidence`). An alert any of whose evidence is missing
    from those answers is left out whole (ADR-039's all-or-nothing): it is neither listed nor
    counted, the order of the rest is unchanged, and the reads are the same calls with the same ids
    whether it is hidden or not — so no count, order or timing says a hidden alert is there. Its
    explanation refuses it the same way (`explain_with_evidence`), so the list and the explanation
    agree.

    **And whether it left any out (SE8b).** The second answer is a yes or no, never a count: whether
    any alert the query returned was left out whole because the reader cannot read what it cites
    (or the raiser's reads do not admit it). It is what a report's ledger row says as `withheld`
    (the figures were lowered by what the reader may not see), and it is read from this loop's own
    decision, so it cannot disagree with the list. An alert left out by the queue's own filters
    (status, *Mine*) is not withheld from the reader and does not set it."""
    await settle_repoints(store, graph)
    rows = await store.list_queue(
        investigation_id, reader, kinds=kinds, severities=severities, statuses=statuses,
        show=show, older_than_days=older_than_days,
    )  # fmt: skip
    readable = await read_evidence(
        [row.alert for row in rows], reader, graph, analytics, scope=lambda _: investigation_id
    )
    admitted = await raiser_reads_admitting(store, [row.alert for row in rows], reader)
    shown: list[QueuedAlert] = []
    left_out = False
    for row in rows:
        if not readable.whole(row.alert) or row.alert.id not in admitted:
            left_out = True
            continue
        # ADR-146 Amendment 7: served with only the citations the reader may read whole.
        row.alert = as_read(row.alert, readable.citations_read(row.alert))
        # The owner's ruling of 12 November 2026: an alert with citations stands for each reader as
        # their citations do (`served_triage`), so its status and assignee filters are applied to
        # what they are shown (the store lets such an alert through both; `list_queue`).
        if not _as_filtered(row.alert, reader, statuses=statuses, show=show):
            continue
        ids = evidence_node_ids(row.alert)
        named = {i: readable.nodes[i] for i in ids}
        shown.append(_queued(row, summary_of(row.alert, named), lead_of=lead_of))
    return shown, left_out


def _as_filtered(
    alert: Alert, reader: Principal, *, statuses: Sequence[str] | None, show: QueueShow | None
) -> bool:
    """The queue's status and *Mine*/*Unassigned* filters over the alert as the reader is shown it;
    for an alert without citations the store's query has already applied them, the same way."""
    if statuses is not None and alert.status not in statuses:
        return False
    if show == "mine" and alert.assignee != reader.id:
        return False
    return not (show == "unassigned" and alert.assignee is not None)


def _cited_words(alert: Alert) -> set[str]:
    """The citations a member was shown (`as_read`), by their words, which a repoint never changes:
    all a per-citation triage may decide (the owner's ruling of 12 November 2026)."""
    return {c.words for c in alert.citations}


async def queue(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    reader: Principal,
    *,
    statuses: Sequence[str] | None = None,
) -> list[QueuedAlert]:
    """The case's typology alerts the reader may see whole, newest first: what the Reports figures
    and neighbourhood risk count. Through `monitoring_queue`, so which rows is the query's answer
    and what they name is one batched read as the reader (ADR-134 decision 4: this read each
    alert's nodes in turn, stopping at a hidden one, so its work grew with the alerts the reader
    may not see; `test_case_queue_reads.py`)."""
    shown = await monitoring_queue(
        store, graph, analytics, investigation_id, reader, kinds=["typology"], statuses=statuses
    )
    return sorted(shown, key=lambda q: (q.alert.created_at, q.alert.id), reverse=True)


async def _visible_row(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    alert_id: str,
    investigation_id: str,
    reader: Principal,
) -> tuple[QueueRow, dict[str, Node]]:
    """One alert of the reader's queue, and every node it names as they read it — or not found, the
    same answer as for an alert that does not exist, when any node, link or transaction it cites is
    hidden from them (ADR-146 decision 10: the queue's own check, `alerts.read_evidence`, so every
    path that acts on or draws an alert refuses exactly what the queue withholds; until it, this
    read nodes alone, and a triage path acted on, and returned the words of, an alert the reader
    could not wholly see)."""
    await settle_repoints(store, graph)
    row = await store.get_queue_alert(alert_id, investigation_id, reader)
    readable = await read_evidence(
        [row.alert], reader, graph, analytics, scope=lambda _: investigation_id
    )
    if not readable.whole(row.alert) or not await raiser_reads_admitting(
        store, [row.alert], reader
    ):
        raise AlertNotFoundError(alert_id)
    # ADR-146 Amendment 7: everything downstream (the explanation, the canvas, a close's confirms,
    # what a triage returns) reads the alert as served, with only the citations the reader may
    # read whole; a close confirms only the matches the closer could read (rules 3 and 5).
    row.alert = as_read(row.alert, readable.citations_read(row.alert))
    return row, {i: readable.nodes[i] for i in evidence_node_ids(row.alert)}


def _as_shown(updated: Alert, shown: Alert) -> Alert:
    """A triage's stored result, as the reader was shown the alert (ADR-146 Amendment 7): only the
    citations they were shown, matched by their words, which a repoint never changes. An alert
    shown without citations has none stored (one with any is shown only with one), and is returned
    as stored."""
    if not shown.citations:
        return updated
    seen = {c.words for c in shown.citations}
    return as_read(updated, [n for n, c in enumerate(updated.citations) if c.words in seen])


async def _visible_alert(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    alert_id: str,
    investigation_id: str,
    reader: Principal,
) -> tuple[Alert, dict[str, Node]]:
    row, nodes = await _visible_row(store, graph, analytics, alert_id, investigation_id, reader)
    return row.alert, nodes


async def explain(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    reader: Principal,
) -> AlertExplanation:
    explanation, _ = await explain_with_evidence(
        store, graph, analytics, investigation_id, alert_id, reader
    )
    return explanation


async def explain_with_evidence(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    reader: Principal,
) -> tuple[AlertExplanation, list[EventRecord]]:
    """`explain`, and the cited transactions as the analytics store holds them — with their
    handlings, which a report pack's alert item rests on (ADR-134 decision 1)."""
    row, nodes = await _visible_row(store, graph, analytics, alert_id, investigation_id, reader)
    alert = row.alert
    # Read as the queue reads them (`read_evidence`): the cited links by their ids, whatever their
    # ends, and every cited transaction, in chunks cut from the ids, in the alert's own case.
    # Anything gone since the check (a revert in between) refuses the whole alert, as it would.
    edges = await _cited_edges(alert, graph, reader, list(nodes))
    if len({e.id for e in edges} & set(alert.edge_ids)) < len(set(alert.edge_ids)):
        raise AlertNotFoundError(alert_id)
    transactions: list[ExplainedTransaction] = []
    cited_events: list[EventRecord] = []
    if alert.event_ids:
        where = investigation_id  # the reader's own case, as the queue's check reads them (R1)
        ids = sorted(set(alert.event_ids))
        for start in range(0, len(ids), EVENT_CHUNK):
            chunk = ids[start : start + EVENT_CHUNK]
            page = await analytics.list_events(
                EventListRequest(
                    filter=EventFilter(investigation_scope=where, event_ids=chunk),
                    limit=EVENT_CHUNK,
                ),
                reader,
            )
            cited_events.extend(e for e in page.events if e.event_id in chunk)
        if len({e.event_id for e in cited_events}) < len(ids):
            # A cited transaction the reader cannot read: the alert is not theirs to see.
            raise AlertNotFoundError(alert_id)
        if any(end not in nodes for e in cited_events for end in (e.source_id, e.target_id)):
            # ADR-010 Amendment 3 decision 9 (SE9m row 10): an end no longer among the alert's
            # current nodes (a referent corrected to a new revision since the transaction was
            # stored) would be named by its superseded id: refused whole, as a missing alert.
            raise AlertNotFoundError(alert_id)
        transactions = sorted(
            (
                ExplainedTransaction(
                    event_id=e.event_id,
                    edge_id=e.edge_id,
                    source_id=e.source_id,
                    target_id=e.target_id,
                    occurred_at=e.occurred_at,
                    amount=_number(e.properties.get("amount")),
                )
                for e in cited_events
            ),
            key=lambda t: t.occurred_at,
        )
    explanation = AlertExplanation(
        alert=alert,
        summary=summary_of(alert, nodes),
        nodes=list(nodes.values()),
        edges=edges,
        transactions=transactions,
        kind=row.kind,
        severity=row.severity,
        audience=row.audience,
        # A routed alert's team is the one it was routed to (ADR-146 decision 8), not the unit
        # its owner shares a watch with (the L2.10 review's item 9).
        team=(alert.routed_team or alert.team) if row.audience == "team" else None,
    )
    return explanation, cited_events


def summary_without_graph(alert: Alert) -> str:
    """The finding in words that name no entity: from its rule alone (a typology's name, or what
    kind of watch matched), never from its stored words, which carry the entities' ids."""
    if alert.rule_id.startswith("analyst:"):
        return "Raised by an analyst"
    if alert.rule_id.startswith("hotlist:"):
        if alert.mode is AlertMode.NOTIFY_STUB:
            return "A hotlisted identifier matched data you cannot see."
        return "A hotlisted identifier appeared"
    if alert.rule_id.startswith("monitor:"):
        return "A watched pattern matched"
    return alert.typology or "Alert"


#: The owner's R183 item 6: what a reader without `investigate` is shown in place of a free-text
#: reason's words (a close's, a proposed close's, a suppression's): that a reason was given, never
#: what it says, which may name the entities they are not given. Only where there are words.
REASON_WITHHELD = "A reason was given. You need the right to investigate to read it."


def _withheld(reason: str | None) -> str | None:
    return None if reason is None else REASON_WITHHELD


def alert_without_graph(alert: Alert) -> Alert:
    """The owner's R183 items 5 and 6: an alert as stored, as a reader without `investigate` is
    given it by every alert route: none of its references to the graph (its referents, links,
    events and own node), its words (which carry entities' ids) or its citations (which name them),
    no span its transactions cover, and in place of each free-text reason's words `REASON_WITHHELD`.
    Its rule, typology, state, severity, team, who holds it and the dates stay."""
    return alert.model_copy(
        update={
            "referent_node_ids": [], "edge_ids": [], "event_ids": [], "alert_node_id": None,
            "words": None, "citations": [], "window": None,
            "disposition_reason": _withheld(alert.disposition_reason),
            "suppress_reason": _withheld(alert.suppress_reason),
        }  # fmt: skip
    )


def queued_without_graph(row: QueuedAlert) -> QueuedAlert:
    """A queue's row for a reader without `investigate` (R183 item 5): the alert as
    `alert_without_graph` gives it, and its summary from its rule alone. No count is added."""
    return row.model_copy(
        update={
            "alert": alert_without_graph(row.alert),
            "summary": summary_without_graph(row.alert),
        }
    )


def without_its_graph(explanation: AlertExplanation) -> AlertExplanation:
    """The owner's ruling of 9 December 2026: a reader without `investigate` (a Rule author, or a
    custom role holding the queue's rights and not it) is given the alert, its rule and its counts,
    never the graph: no entity, link or transaction, by id, label or property. So the lists go, and
    with them the alert's own references (its referents, links, events and node), its words and its
    citations' (which name entities and listed parties), the span its transactions cover, and a
    watch alert's *what fired it* and hotlist entry. The counts are the lengths of the lists given
    to a holder, read as this reader (`AlertGraphWithheld`, rule 3)."""
    alert = explanation.alert
    counts = AlertGraphWithheld(
        entities=sum(1 for n in explanation.nodes if n.id != alert.alert_node_id),
        links=len(explanation.edges),
        transactions=len(explanation.transactions),
    )
    shown = alert_without_graph(alert)
    return explanation.model_copy(
        update={
            "alert": shown, "summary": summary_without_graph(alert), "nodes": [], "edges": [],
            "transactions": [], "fired_on": None, "hotlist": None, "graph_withheld": counts,
        }  # fmt: skip
    )


def _number(value: object) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value))
    except ValueError:
        return None


async def _cited_edges(
    alert: Alert, graph: GraphPort, reader: Principal, node_ids: list[str]
) -> list[Edge]:
    """The links the alert cites, read by their ids whatever their ends, as the queue's check reads
    them (`read_evidence`; L2.8b item 8), and its own `ALERTED_ON` links among its nodes, as the
    reader reads them."""
    cited = sorted(set(alert.edge_ids))
    links = await graph.get_edges(cited, reader) if cited else []
    alerted = [
        e
        for e in await graph.edges_among(node_ids, reader)
        if e.type == "ALERTED_ON" and e.source == alert.alert_node_id and e.id not in cited
    ]
    return [*links, *alerted]


async def canvas_elements(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    reader: Principal,
) -> tuple[Alert, list[Node], list[Edge]]:
    """What "open on the canvas" puts there: the alert's node, its entities and the links among
    them it cites — all of it visible to the reader, or the alert is not found."""
    alert, nodes = await _visible_alert(store, graph, analytics, alert_id, investigation_id, reader)
    return alert, list(nodes.values()), await _cited_edges(alert, graph, reader, list(nodes))


async def claim(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    member: Principal,
) -> Alert:
    shown, _ = await _visible_alert(store, graph, analytics, alert_id, investigation_id, member)
    if shown.status != "open":  # as shown: a cited alert closed for them is not theirs to take
        raise AlertTriageConflict(alert_id)
    return _as_shown(await store.set_queue_triage(
        alert_id, investigation_id, member, expect_status=["open"], status="claimed",
        assignee=member.id,
    ), shown)  # fmt: skip


async def release(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    member: Principal,
) -> Alert:
    alert, _ = await _visible_alert(store, graph, analytics, alert_id, investigation_id, member)
    if alert.status != "claimed" or alert.assignee not in (None, member.id):
        raise AlertTriageConflict(alert_id)
    return _as_shown(await store.set_queue_triage(
        alert_id, investigation_id, member, expect_status=["claimed"], status="open",
        assignee=None,
    ), alert)  # fmt: skip


class CloseRefused(Exception):
    """ADR-133 decision 7: the person who proposed closing a high-severity alert cannot approve
    it. ADR-146 decision 7: a dataset alert is closed by its home case's Authors alone."""


#: Whether the closer is an Author of the alert's own case (a dataset alert's home case).
CloserCheck = Callable[[Alert], Awaitable[bool]]


class NotTheHomeCasesAuthor(CloseRefused):
    """ADR-146 decision 7: a dataset alert is closed by its home case's Authors alone; refused as
    `not_the_home_cases_author` wherever a close is decided (dispose and approve alike)."""


async def _refuse_a_dataset_alert_closer(alert: Alert, closer: CloserCheck | None) -> None:
    if alert.rule_id.startswith("analyst:dataset:") and (closer is None or not await closer(alert)):
        raise NotTheHomeCasesAuthor(
            "Only the Authors of the dataset's home case close a dataset alert."
        )


def needs_second_person(row: QueueRow) -> bool:
    """ADR-133 decision 7, stage (d): closing a high-severity alert needs a second person with the
    right — where a second person may read it. An alert its owner alone may read (their "only me"
    hotlist's, their own monitor's) has no second reader to ask: asking would show it to someone it
    is not shared with, so its owner closes it."""
    return row.severity == "high" and row.audience != "owner"


async def dispose(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    member: Principal,
    *,
    disposition: str,
    reason: str,
    working_set: WorkingSetService | None = None,
    closer: CloserCheck | None = None,
) -> Alert:
    """Closes the alert with its disposition and reason — or, for a high-severity alert a second
    person may read, proposes the close: the alert waits as `closing`, its disposition and reason
    kept, until another member approves it (`approve_close`)."""
    row, nodes = await _visible_row(store, graph, analytics, alert_id, investigation_id, member)
    alert = row.alert
    await _refuse_a_dataset_alert_closer(alert, closer)
    # An alert with citations is decided citation by citation (the owner's ruling of 12 November
    # 2026): refused only where none the member was shown is open, so a proposal on one list's
    # match never stops another's team deciding theirs.
    open_to_them = (
        any(c.status == "open" for c in alert.citations)
        if alert.citations
        else alert.status not in ("closed", "closing")
    )
    if not open_to_them:
        raise AlertTriageConflict(alert_id)
    if needs_second_person(row) and alert.citations:
        # The owner's ruling: the proposal is of the citations the member was shown, each.
        return _as_shown(await store.triage_citations(
            alert_id, investigation_id, member, words=_cited_words(alert), action="propose",
            disposition=disposition, disposition_reason=reason,
        ), alert)  # fmt: skip
    if needs_second_person(row):
        return _as_shown(await store.set_queue_triage(
            alert_id, investigation_id, member, expect_status=["open", "claimed"],
            status="closing", assignee=alert.assignee or member.id, disposition=disposition,
            disposition_reason=reason, close_proposed_by=member.id,
        ), alert)  # fmt: skip
    return await _close(
        store, graph, investigation_id, alert, nodes, member, disposition=disposition,
        reason=reason, expect=["open", "claimed"], working_set=working_set,
    )  # fmt: skip


async def approve_close(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    member: Principal,
    *,
    working_set: WorkingSetService | None = None,
    closer: CloserCheck | None = None,
) -> Alert:
    """The second person approves a proposed close: the alert closes with the proposer's
    disposition and reason, decided by `member`, the proposer kept beside it."""
    alert, nodes = await _visible_alert(store, graph, analytics, alert_id, investigation_id, member)
    await _refuse_a_dataset_alert_closer(alert, closer)
    if alert.status != "closing" or alert.disposition is None or alert.close_proposed_by is None:
        raise AlertTriageConflict(alert_id)
    # ADR-133 decision 7, for an alert with citations: refused where every proposal the member
    # was shown is their own (`decide_citations` approves none of their own beside another's).
    own = [c.close_proposed_by == member.id for c in alert.citations if c.status == "closing"]
    if (alert.close_proposed_by == member.id and not alert.citations) or (own and all(own)):
        raise CloseRefused(
            "You proposed closing this alert; a second person with the right must approve it."
        )
    return await _close(
        store, graph, investigation_id, alert, nodes, member, disposition=alert.disposition,
        reason=alert.disposition_reason or "", expect=["closing"],
        proposed_by=alert.close_proposed_by, working_set=working_set,
    )  # fmt: skip


async def send_back(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    member: Principal,
) -> Alert:
    """A proposed close turned down (or withdrawn by its proposer): the alert goes back to the
    person who proposed it, claimed, its proposed disposition cleared."""
    alert, _ = await _visible_alert(store, graph, analytics, alert_id, investigation_id, member)
    if alert.status != "closing":
        raise AlertTriageConflict(alert_id)
    if alert.citations:
        return _as_shown(await store.triage_citations(
            alert_id, investigation_id, member, words=_cited_words(alert), action="send_back",
        ), alert)  # fmt: skip
    return _as_shown(await store.set_queue_triage(
        alert_id, investigation_id, member, expect_status=["closing"], status="claimed",
        assignee=alert.close_proposed_by or alert.assignee, close_proposed_by=None,
    ), alert)  # fmt: skip


async def _close(
    store: AlertStore,
    graph: GraphPort,
    investigation_id: str,
    alert: Alert,
    nodes: dict[str, Node],
    member: Principal,
    *,
    disposition: str,
    reason: str,
    expect: list[str],
    proposed_by: str | None = None,
    working_set: WorkingSetService | None = None,
) -> Alert:
    alert_id = alert.id
    confirmed_node: str | None = None
    # The owner's ruling of 12 November 2026: for an alert with citations, the matches this close
    # decides, those of the citations the member was shown that are open (or, approving, proposed by
    # someone else), and of those only the ones decided a true match, each by its own disposition
    # (the lane review of the second pass, defect 4: a true match proposed beside a false positive
    # was closed with its match left inferred).
    deciding = {
        i for c in alert.citations
        if (c.status == "open" and proposed_by is None and disposition == "true_positive")
        or (c.status == "closing" and proposed_by is not None and c.disposition == "true_positive"
            and c.close_proposed_by != member.id)
        for i in c.edge_ids
    }  # fmt: skip
    if (disposition == "true_positive" and not alert.citations) or deciding:
        node = nodes.get(alert.alert_node_id) if alert.alert_node_id is not None else None
        # ADR-109 Amendment 7 (owner ruling, 11 October 2026): a true positive on a screening alert
        # is the analyst's confirmation of the match it found — its inferred `SAME_AS` becomes
        # asserted, and the alert cites the new revision so it still opens.
        # Read in full: `confirm_edge` writes each of these back with its own provenance (ADR-130
        # Amendment 2, "a read that is written back"); they are not sent to the Glass.
        with sources_in_full():
            cited_edges = await _cited_edges(alert, graph, member, list(nodes))
        matches = [
            e for e in cited_edges
            if alert.typology == "kyc_screening" and e.type == "SAME_AS"
            and e.provenance.state is not ProvenanceState.ASSERTED
            and (not alert.citations or e.id in deciding)
        ]  # fmt: skip
        if (node is not None and node.provenance.state is not ProvenanceState.ASSERTED) or matches:
            # ADR-099 Amendment 15: a close that confirms writes, and a composite is read-only:
            # in a composite case it goes ahead only for what is wholly the case's layer's (an
            # alert raised there, item 2), else is refused here, before any write, so the close is
            # never left half done.
            confirming: list[Node | Edge] = (
                [node]
                if node is not None and node.provenance.state is not ProvenanceState.ASSERTED
                else []
            )
            await refuse_unless_in_the_layer([*confirming, *matches])
            # ADR-109 Amendments 9 and 10: each confirmed link's repoint is recorded before the
            # graph's commit and applied after it, whatever the triage write below then does, so a
            # refused triage (another member's at the same moment) or any failure between the two
            # stores leaves no alert citing the superseded link.
            async with store.repointing(graph) as repoint:
                tx = await graph.begin_transaction()
                try:
                    if node is not None and node.provenance.state is not ProvenanceState.ASSERTED:
                        # Each link the confirm clones is recorded too (ADR-109 Amendment 11).
                        confirmed_node = await confirm_node(
                            graph, node.id, member, tx=tx, on_link_cloned=repoint.cloned
                        )
                        # The alert's own node is renamed in the same record, so a triage refused
                        # after the commit cannot leave it naming a superseded node (B6).
                        await repoint.record_node(node.id, confirmed_node)
                    for e in matches:
                        await repoint.record(
                            e.id, await confirm_edge(graph, e, member, tx=tx), old_type=e.type
                        )
                except Exception:
                    # Its commit never sent, nothing recorded can land: the record goes with it,
                    # so a close the graph refused before its commit leaves no record.
                    repoint.never_committed()
                    await graph.rollback_transaction(tx)
                    raise
                await graph.commit_transaction(tx)
            # The moved alerts' re-marked nodes leave every working set that stored a copy at the
            # old marking (ADR-109 Amendment 10).
            if working_set is not None and repoint.remarked_nodes:
                await purge_copies(working_set, repoint.remarked_nodes)
                await repoint.purged()
    if alert.citations:
        # The owner's ruling: the close decides each citation the member was shown, never another.
        return _as_shown(await store.triage_citations(
            alert_id, investigation_id, member, words=_cited_words(alert),
            action="approve" if proposed_by is not None else "close",
            disposition=disposition, disposition_reason=reason,
        ), alert)  # fmt: skip
    return _as_shown(
        await store.set_queue_triage(
            alert_id,
            investigation_id,
            member,
            expect_status=expect,
            status="closed",
            assignee=alert.assignee or member.id,
            disposition=disposition,
            disposition_reason=reason,
            decided_by=member.id,
            # No node here: the close's record owns the node's rename (to the newest revision the
            # graph holds, after any re-mark), and writing the confirmed node back would undo it.
            close_proposed_by=proposed_by,
        ),
        alert,
    )


class AssignmentRefused(Exception):
    """An alert may not be given to that person; the message says why, in words."""


async def assign(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    member: Principal,
    *,
    assignee: str,
    allowed: set[str],
    lead_of: Collection[str] = (),
    team_members: Mapping[str, set[str]] | None = None,
) -> Alert:
    """ADR-133 stage (a): give an open or claimed alert to one member of the case. `allowed` is the
    route's answer to who may be given work in this case (its Editors and Authors). Only a case
    alert (a typology alert, which every member of the case may read) is given to someone else: an
    alert shared with a team, or its owner's alone, may be read by people the case's member list
    does not show, so it is claimed by a person who can see it, never handed to one who may not."""
    row, _ = await _visible_row(store, graph, analytics, alert_id, investigation_id, member)
    if row.alert.status not in ("open", "claimed"):  # as the member is shown it
        raise AlertTriageConflict(alert_id)
    routed = row.alert.routed_team
    if routed is not None and assignee != member.id:
        # ADR-146 decision 8 and Amendment 1: the team's lead (or cover) gives one of the team's
        # alerts to a named member of the team who holds the case, and no one else gives it.
        if routed not in lead_of:
            raise AssignmentRefused(
                "Only the team's lead, or its cover, gives one of the team's alerts to a member."
            )
        if assignee not in (team_members or {}).get(routed, set()):
            raise AssignmentRefused(
                "That person is not a member of the team who can work on this case's alerts."
            )
        return _as_shown(await store.set_queue_triage(
            alert_id, investigation_id, member, expect_status=["open", "claimed"],
            status="claimed", assignee=assignee,
        ), row.alert)  # fmt: skip
    if routed is not None:
        return _as_shown(await store.set_queue_triage(
            alert_id, investigation_id, member, expect_status=["open", "claimed"],
            status="claimed", assignee=member.id,
        ), row.alert)  # fmt: skip
    if assignee not in allowed:
        raise AssignmentRefused("That person is not a member of this case who can work on alerts.")
    if row.audience != "case" and assignee != member.id:
        raise AssignmentRefused(
            "An alert shared with a team, or its owner's alone, is claimed by someone who can see "
            "it; it cannot be given to another person."
        )
    return _as_shown(await store.set_queue_triage(
        alert_id, investigation_id, member, expect_status=["open", "claimed"], status="claimed",
        assignee=assignee,
    ), row.alert)  # fmt: skip


class SuppressRefused(Exception):
    """*Suppress until…* refused, in words (ADR-146 Amendment 1)."""


async def suppress(
    store: AlertStore,
    graph: GraphPort,
    analytics: AnalyticsPort,
    investigation_id: str,
    alert_id: str,
    member: Principal,
    *,
    until: date,
    reason: str,
    lead_of: Collection[str],
    today: date | None = None,
) -> Alert:
    """ADR-146 Amendment 1: the team's lead, or its cover while the cover lasts, suppresses one of
    the team's alerts until a day at most 90 days ahead, with a reason. Refused for anyone else,
    a member of the team included, and for an alert routed to no team (it has no lead)."""
    row, _ = await _visible_row(store, graph, analytics, alert_id, investigation_id, member)
    routed = row.alert.routed_team
    if routed is None or routed not in lead_of:
        raise SuppressRefused("Only the team's lead, or its cover, suppresses one of its alerts.")
    now = today or datetime.now(UTC).date()
    if until < now:
        raise SuppressRefused("A suppression ends today or later.")
    if until > now + timedelta(days=SUPPRESS_DAYS_MAX):
        raise SuppressRefused(f"A suppression ends at most {SUPPRESS_DAYS_MAX} days ahead.")
    if row.alert.status == "closed":  # as the member is shown it
        raise AlertTriageConflict(alert_id)
    return _as_shown(
        await store.set_suppression(alert_id, investigation_id, member, until=until, reason=reason),
        row.alert,
    )


__all__ = [
    "SuppressRefused",
    "suppress",
    "suppressed_today",
    "AssignmentRefused",
    "CloseRefused",
    "approve_close",
    "assign",
    "canvas_elements",
    "claim",
    "dispose",
    "explain",
    "explain_with_evidence",
    "monitoring_queue",
    "monitoring_queue_and_left_out",
    "node_name",
    "queue",
    "release",
    "send_back",
]
