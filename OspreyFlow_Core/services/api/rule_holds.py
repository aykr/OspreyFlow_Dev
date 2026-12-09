"""Reading a case's rule audit, and deciding on held rows (`06_DECISIONS.md` ADR-109 ruling 1).

**The audit read (rule 3).** An entry naming a node the reader cannot see is withheld whole — not
redacted, since an entry that says "rule X fired on [hidden]" tells the reader something fired on
something they may not know exists — and withheld before paging, so neither the page nor its total
counts it. Visibility is the adapter's own answer (`GraphPort.get_node` as the reader), never a
check made here.

**A release.** The held rows of one load are loaded together under a new load id, through the same
`load_with_rules` path as any run, provenance unchanged (each keeps its original row number). The
case's pre-commit rules judge them again, but a failure no longer holds them: the reviewer's
release is the human judgement fail-closed was waiting for (`RuleGate(fail_closed=False)`).
"""

from __future__ import annotations

from collections.abc import Sequence

from ontology.handling import HandlingScheme
from ports.analytics import AnalyticsPort
from ports.graph import GraphPort
from ports.media import MediaStore
from schemas.domain import (
    Alert,
    HeldRow,
    OntologySchema,
    Principal,
    RuleAuditEntry,
    RuleAuditPage,
    TypologyRule,
)
from schemas.ingest import LoadReport, Recipe

from .alerts import (
    AlertStore,
    citation_ids,
    evidence_node_ids,
    raiser_reads_admitting,
    read_evidence_ids,
    reader_teams,
    settle_repoints,
)
from .audit import AuditWriter
from .kyc_sweep import FAILED_WORDS_WITHOUT_COUNTS
from .rule_evaluation import RULE_AUDIT_ACTIONS, RuleGate
from .screening import ListClearance, ScreeningListStore
from .sentence_rules import is_just_me, routed_team_of
from .studio_publish import LoadSink, load_with_rules, post_commit_notes


def _ids(entry: RuleAuditEntry, key: str) -> list[str]:
    raw = entry.detail.get(key) or []
    return [str(n) for n in raw] if isinstance(raw, list) else []


def _about_a_list(entry: RuleAuditEntry) -> bool:
    """A screening rule's re-screening as a list refreshed (`screening_refresh.Rescreener`)."""
    return entry.action == "rule_evaluated" and entry.detail.get("trigger") == "list_update"


def _old_firing(entry: RuleAuditEntry) -> bool:
    """A `rule_fired` entry written before L2.8b names its alert and its nodes but not the links and
    transactions it cites, so whether the reader may see them cannot be known from it."""
    return (
        entry.action == "rule_fired"
        and "alert_id" in entry.detail
        and ("edge_ids" not in entry.detail or "event_ids" not in entry.detail)
    )


#: The entries about one alert: checked by what that alert cites now, not what it cited when the
#: entry was written, since a repoint (ADR-109 Amendment 10) moves an alert onto a link's successor.
_ABOUT_AN_ALERT = ("rule_fired", "alert_node_withheld")
# The entries that count what a rule found, and the fields that hold those counts.
_COUNTS_A_RULES_FINDINGS = ("rule_evaluated", "rule_evaluation_failed")
_UNJUDGED = ("documents_not_judged", "words_without_counts")


def _owners_alone(alert: Alert) -> bool:
    """A watch alert its owner alone reads: a just-me rule's (`monitor:sentence:<rule>`) or any
    other of no typology and no team, as the queue's own query reads it (`alerts.py`). A copy of
    that query's `'owner'` audience, tied to it on the real store for every alert a rule's firing
    makes (`test_rule_audit_owners_alone_store.py`, landing R's review S1)."""
    return (
        alert.typology is None
        and alert.team is None
        and not alert.rule_id.startswith(("analyst:", "drawn_watch:"))
    )


def _shared_with(rule: TypologyRule, reader: Principal) -> bool:
    """Whether `rule`'s counts are `reader`'s to read (the review of landing R, M1, and the owner's
    ruling on team rules): a rule's owner always reads them (the owner's ruling after the review of
    968e8552f); a just-me rule is its owner's alone; a rule routed to a team is its owner's and that
    team's members' (`reader_teams`, the lookup the alert routes use, `_routed_sql`); any other is
    the case's. Decided from the rule, so whether it has fired is never told to anyone else."""
    if rule.owner_id == reader.id:
        return True
    if is_just_me(rule):
        return False
    team = routed_team_of(rule)
    return team is None or team in reader_teams(reader)


async def readable_rule_audit(
    audit: AuditWriter,
    graph: GraphPort,
    investigation_id: str,
    reader: Principal,
    *,
    analytics: AnalyticsPort,
    alerts: AlertStore,
    rules: Sequence[TypologyRule],
    lists: ScreeningListStore | None = None,
    offset: int = 0,
    limit: int = 100,
) -> RuleAuditPage:
    """The case's rule audit as `reader` may read it (ADR-109 ruling 1; ADR-146 decision 10). An
    entry about an alert (a firing, a withheld node) is checked by everything its alert cites now,
    its own node included; any other by the nodes, links and transactions it names. All are read in
    one batched read per kind as the reader (`read_evidence_ids`, the queue's check), transactions
    in the reader's case, and an entry naming any the reader cannot see is withheld whole, before
    paging, so the total never counts it; one about an alert the store no longer holds is withheld.
    A firing written before its links were recorded keeps its entry, its words withheld (fail
    closed, the orchestrator's call). An evaluation's count of findings is withheld from a reader
    from whom any of that rule's firings is withheld, and kept for one who may see them all.

    `rules` is the case's rules as `reader`'s own rules list reads them (`list_for_case`). The
    The audit store's read gives `reader` no entry of another person's private rule (S2). The
    review of landing R (M1, rule 3): a just-me rule's counts are withheld from every reader but its
    owner on every evaluation, decided from the rule, never from whether it has fired, so nobody
    else can tell whether it ever has; and from a reader whose list does not hold the rule at all
    (fail closed: a rule they cannot see may be just-me)."""
    await settle_repoints(alerts, graph)
    # S2 (the owner, 9 December 2026): another person's private rule's entries are withheld in the
    # store's own read, so nothing below sees, pages or counts them.
    entries = await audit.list_for_case(investigation_id, RULE_AUDIT_ACTIONS, reader=reader)
    about = sorted({str(e.detail["alert_id"]) for e in entries
                    if e.action in _ABOUT_AN_ALERT and "alert_id" in e.detail})  # fmt: skip
    current = await alerts.cited_by_ids(about)
    # An entry about an alert carries its words (a firing's): withheld, as the queue withholds
    # the alert, from a reader below what the raiser read where the alert has no node (ADR-109
    # Amendment 12 point 10, `raiser_read_admits`), so a correction lowering what it cites does
    # not let the audit tell the words the queue refuses.
    admitted = await raiser_reads_admitting(alerts, list(current.values()), reader)
    # ADR-146 decision 8 (L2.10, the lane-reviewer's finding): a firing's words are a routed alert's
    # words, read by its team's members and the home case's Authors alone, in the store's query.
    routed = await alerts.routed_readable(about, reader) if about else set()

    owned = {r.id for r in rules if r.owner_id == reader.id}
    # The owner's ruling after the review of 968e8552f: a rule's owner reads its counts even where
    # a firing goes to a team they are not in. Such a firing, withheld from them for its routing
    # alone, is kept aside with what it cites, read as the owner below like any other: its count is
    # told to them only if they may read all it cites (rule 3). Its entry and words stay withheld.
    routed_only: dict[int, tuple[list[str], list[str], list[str]]] = {}

    def cites(entry: RuleAuditEntry, at: int) -> tuple[list[str], list[str], list[str]] | None:
        if entry.action in _ABOUT_AN_ALERT and "alert_id" in entry.detail:
            alert = current.get(str(entry.detail["alert_id"]))
            if alert is None or alert.id not in admitted:
                return None
            if alert.id not in routed:
                if str(entry.detail.get("rule_id")) in owned and not _owners_alone(alert):
                    routed_only[at] = (
                        evidence_node_ids(alert),
                        list(alert.edge_ids),
                        list(alert.event_ids),
                    )
                return None
            # The owner's ruling (landing R, 9 December 2026): a "just me" rule's firing is read by
            # its rule's owner alone, as the queue gives its owner alone the watch alert it raised
            # (no typology, no team); withheld here, before paging, so no total or count tells
            # another reader it exists.
            if _owners_alone(alert) and alert.owner_id != reader.id:
                return None
            return evidence_node_ids(alert), list(alert.edge_ids), list(alert.event_ids)
        return _ids(entry, "node_ids"), _ids(entry, "edge_ids"), _ids(entry, "event_ids")

    named = [cites(e, at) for at, e in enumerate(entries)]
    asked = [*named, *routed_only.values()]
    readable = await read_evidence_ids(
        reader,
        graph,
        analytics,
        node_ids={n for c in asked if c for n in c[0]},
        edge_ids={n for c in asked if c for n in c[1]},
        event_ids_by_scope={investigation_id: {n for c in asked if c for n in c[2]}},
    )
    cleared = ListClearance.of(reader, alerts.scheme)
    # A list's marking as it stands now as well as when the entry was written (the lane review of
    # the second pass, defect 10): a list raised since is named to no reader below its new one.
    now_marked = (
        await lists.markings({str(e.detail.get("list_name")) for e in entries if _about_a_list(e)})
        if lists is not None
        else {}
    )

    def shown_to_reader(entry: RuleAuditEntry, cited: tuple[list[str], ...] | None) -> bool:
        if cited is None:
            return False
        if _about_a_list(entry):
            # The orchestrator's review, item 2: a list's re-screening is named only to a reader
            # cleared for the list; any other is given no entry about it, and no count.
            return cleared.admits(
                str(entry.detail.get("list_classification") or "OFFICIAL"),
                str(entry.detail.get("list_handling_code") or "P"),
            ) and cleared.admits(*now_marked.get(str(entry.detail.get("list_name")), (None, None)))
        alert = _alert_of(entry)
        if alert is not None and alert.citations:
            # ADR-146 Amendment 7 (the orchestrator's review, item 4): a firing on an alert with
            # citations is read as the queue reads its alert, its core whole and at least one
            # citation, so the audit says nothing the queue does not.
            return readable.whole(alert)
        return readable.covers(*cited)

    def _alert_of(entry: RuleAuditEntry) -> Alert | None:
        if entry.action in _ABOUT_AN_ALERT and "alert_id" in entry.detail:
            return current.get(str(entry.detail["alert_id"]))
        return None

    shown = [shown_to_reader(e, c) for e, c in zip(entries, named, strict=True)]
    # A firing withheld from its rule's owner for its routing alone, all of whose citations the
    # owner may read, hides no count from them; any other withheld firing hides its rule's count.
    owner_reads = {at for at, cited in routed_only.items() if shown_to_reader(entries[at], cited)}
    unseen_rules = {
        str(e.detail.get("rule_id"))
        for at, (e, ok) in enumerate(zip(entries, shown, strict=True))
        if not ok and e.action in _ABOUT_AN_ALERT and at not in owner_reads
    }
    # M1 and the owner's team ruling: counted only for a rule in the reader's own list that is
    # shared with them, decided from the rule, never from whether it has fired.
    counted_rules = {r.id for r in rules if _shared_with(r, reader)}
    # R208 (3): a rule's body (its name, sentence and params, kept by the deploy, change and draft
    # entries) is read by a reader whose own list holds the rule; another's private rule is not in
    # it (`owner_clause`), nor a rule outside their reach, so the body is withheld (fail closed).
    listed_rules = {r.id for r in rules}
    kept: list[RuleAuditEntry] = []
    for entry, ok in zip(entries, shown, strict=True):
        if not ok:
            continue
        if _old_firing(entry) and "words" in entry.detail:
            entry = entry.model_copy(
                update={"detail": {k: v for k, v in entry.detail.items() if k != "words"}}
            )
        alert = _alert_of(entry)
        if alert is not None and alert.citations:
            # A hidden citation's nodes and links left out of the entry, as the queue leaves them
            # out of the alert: no id or count of a list the reader may not see.
            hidden_nodes, hidden_edges = citation_ids(
                alert.model_copy(update={"citations": [
                    c for n, c in enumerate(alert.citations)
                    if n not in set(readable.citations_read(alert))
                ]})
            )  # fmt: skip
            entry = entry.model_copy(update={"detail": {
                **entry.detail,
                **{k: [i for i in _ids(entry, k) if i not in hidden_nodes]
                   for k in ("node_ids",) if k in entry.detail},
                **{k: [i for i in _ids(entry, k) if i not in hidden_edges]
                   for k in ("edge_ids",) if k in entry.detail},
            }})  # fmt: skip
        rule_id = str(entry.detail.get("rule_id"))
        if "rule" in entry.detail and rule_id not in listed_rules:
            entry = entry.model_copy(update={"detail": {
                **{k: v for k, v in entry.detail.items() if k != "rule"}, "rule_withheld": True,
            }})  # fmt: skip
        hidden = rule_id in unseen_rules or rule_id not in counted_rules
        if entry.action == "rule_evaluation_failed":
            # Rule 7: the documents a sweep could not judge are counted across every customer the
            # rule screens, not the reader's, so no reader is given that number, in a field or in
            # words, whichever firings they see (the orchestrator's re-review of L2.10).
            detail = {k: v for k, v in entry.detail.items() if k not in _UNJUDGED}
            detail["words"] = str(
                entry.detail.get("words_without_counts", FAILED_WORDS_WITHOUT_COUNTS)
            )
            entry = entry.model_copy(update={"detail": detail})
        if entry.action in _COUNTS_A_RULES_FINDINGS and hidden:
            # Rule 7: no count of what a hidden firing found, in a field or as cardinality.
            entry = entry.model_copy(update={
                "detail": {**{k: v for k, v in entry.detail.items() if k != "findings"},
                           "findings_withheld": True},
                "result_cardinality": 0,
            })  # fmt: skip
        kept.append(entry)
    return RuleAuditPage(entries=kept[offset : offset + limit], total=len(kept))


class ReleaseRefused(Exception):
    """A release that cannot be honoured as asked, in words."""


async def release_held_rows(
    held: Sequence[HeldRow],
    recipe: Recipe,
    reviewer: Principal,
    *,
    graph: GraphPort,
    ontology: OntologySchema,
    analytics: AnalyticsPort | None,
    media: MediaStore | None,
    rules: RuleGate,
    load_id: str,
    sink: LoadSink | None = None,
) -> LoadReport:
    """Loads `held` — rows of one load, of this recipe at the version they were held under."""
    if not held:
        raise ReleaseRefused("no held rows were named")
    if len({(h.load_id, h.source) for h in held}) != 1:
        raise ReleaseRefused("held rows from different loads are released one load at a time")
    if any(h.recipe_id != recipe.id or h.recipe_version != recipe.version for h in held):
        raise ReleaseRefused(
            "the pipeline has been published again since these rows were held; run it again over "
            "the source instead, so the rows are read by the pipeline as it now stands"
        )
    ordered = sorted(held, key=lambda h: h.row_index)
    report, events, _ = await load_with_rules(
        recipe,
        [h.row for h in ordered],
        reviewer,
        graph=graph,
        ontology=ontology,
        load_id=load_id,
        investigation_scope=rules.investigation_id,
        source=ordered[0].source,
        media=media,
        rules=rules,
        row_numbers=[h.row_index for h in ordered],
        scheme=rules.scheme,
        sink=sink,
    )
    if analytics is not None and events:
        await analytics.load_events(events)
    report.rule_notes.extend(await post_commit_notes(rules, events, load_id=load_id, sink=sink))
    return report


class _Kept:
    """Holds nothing: what a re-run would hold again is kept here, so the held row it came from
    stays held, rather than a second copy of it being written."""

    def __init__(self) -> None:
        self.rows: list[HeldRow] = []

    async def hold(self, rows: Sequence[HeldRow]) -> None:
        self.rows.extend(rows)


async def release_use_it_only_rows(
    held: Sequence[HeldRow],
    recipe: Recipe,
    run_principal: Principal,
    *,
    graph: GraphPort,
    ontology: OntologySchema,
    analytics: AnalyticsPort | None,
    media: MediaStore | None,
    rules: RuleGate | None,
    scheme: HandlingScheme,
    load_id: str,
    sink: LoadSink | None = None,
) -> tuple[LoadReport, list[HeldRow]]:
    """IS4f (ADR-140 Amendment 22 item 6, answer 19; the owner's O4 (a), 29 November 2026): rows
    held because a "use it only" item was not found are run again, against the version they were
    held under, **as the held run's own principal** (`run_principal`), never as the person
    releasing them, so a release never finds an item the run could not see: the releaser decides
    only whether to try again. A row whose item is found now is written; one whose item is still not
    found, as that principal reads the graph, writes nothing and stays held. Returns the load's
    report, and the rows of `held` still held (the caller leaves them undecided). The case's rules
    judge the rows as they judge any load, failing closed (`rules` as the route built it)."""
    _same_load_and_version(held, recipe)
    ordered = sorted(held, key=lambda h: h.row_index)
    kept = _Kept()
    report, events, _ = await load_with_rules(
        recipe,
        [h.row for h in ordered],
        run_principal,
        graph=graph,
        ontology=ontology,
        load_id=load_id,
        investigation_scope=ordered[0].dataset_id,
        source=ordered[0].source,
        media=media,
        rules=rules,
        row_numbers=[h.row_index for h in ordered],
        scheme=scheme,
        sink=sink,
        held_store=kept,
    )
    if analytics is not None and events:
        await analytics.load_events(events)
    if rules is not None:
        report.rule_notes.extend(await post_commit_notes(rules, events, load_id=load_id, sink=sink))
    again = {r.row_index for r in kept.rows}
    still = [h for h in ordered if h.row_index in again]
    # Not counted as held by this load: they are the rows already held, left so.
    report.rows_held -= len(kept.rows)
    report.held_by_item = {}
    report.release_notes = [
        f"Row {h.row_index} is still held: {h.reason[:1].lower()}{h.reason[1:]} It was run "
        "again as the run that held it, and nothing was written."
        for h in still
    ]
    return report, still


def _same_load_and_version(held: Sequence[HeldRow], recipe: Recipe) -> None:
    if not held:
        raise ReleaseRefused("no held rows were named")
    if len({(h.load_id, h.source) for h in held}) != 1:
        raise ReleaseRefused("held rows from different loads are released one load at a time")
    if any(h.recipe_id != recipe.id or h.recipe_version != recipe.version for h in held):
        raise ReleaseRefused(
            "the pipeline has been published again since these rows were held; run it again over "
            "the source instead, so the rows are read by the pipeline as it now stands"
        )


__all__ = [
    "ReleaseRefused",
    "readable_rule_audit",
    "release_held_rows",
    "release_use_it_only_rows",
]
