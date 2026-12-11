"""Which cases' rules judge a load into a dataset, and where their alerts go (ADR-140 Amendment 26,
draft; B-gate, 11 December 2026).

Since ADR-140 Amendment 25 (WP-DS item 3, `bd8641a0d`) a Studio run has no case: the scheduler, *Run
now* and an external run all pass the pipeline's dataset where a case id was. The rule gate still
looked its rules up by case (`list_active_for_case(<dataset>)`), so no case rule ever judged a
watched or scheduled load: on `sweep` the PIN first-contacts load ran with P1 live, and no
`rule_evaluated` was written and no alert raised (UX `reports/2026-12-11_0952_B-s1-diagnosis.md`).
`test_recipe_run_path.py` patched the gate away and passed a case id, so nothing caught it.

These cases drive the scheduler's own executor (`app._schedule_executor`): its real `check_dataset`
and its real `run`, so `run_recipe_as`, `_execute_recipe_run`, `_rule_gate` and the rule store's
lookup are all the Conduit's own, unpatched, over real ArcadeDB (the stamping graph, as the Conduit
builds it) and the real case, dataset, rule, alert, ledger and quarantine stores in a Postgres
database of this module's own. What stands in, so the claim is no wider than the test: the audit
writer records in memory; the rule's drawn pattern is served by `_Patterns`, which refuses anyone
but the rule's author as `PatternStore.get_authorized` does; the identity provider (`_People`)
answers for the people it was told of and refuses anyone else, as `resolve_for_owner` does; the
source file's marking (`resolve_source_handling`) is the recipe's own; the analytics store is
DuckDB in memory, wrapped as the Conduit wraps it (`with_case_datasets`).

What each case would catch:

- **a watched load and a Run now not judged by the case's rule** (the defect) —
  `test_a_watched_load_is_judged_by_the_rule_of_a_case_reading_its_dataset`,
  `test_a_run_now_is_judged_by_the_rule_of_a_case_reading_its_dataset`: one `rule_evaluated` for
  the rule, one alert, in the rule's own case and its queue, nowhere else;
- **a rule judging a load into a dataset its case does not read** —
  `test_a_rule_of_a_case_not_reading_the_dataset_is_not_judged`;
- **a composite left out** — `test_a_rule_of_a_case_reading_a_composite_of_the_dataset_is_judged`;
- **access (rules 3 and 4)**: a rule raising on, or its run telling, what its author may not see —
  `test_a_rule_raises_nothing_on_an_element_its_author_may_not_see`; and the loader told a rule's
  name or alerts from a case they may not open —
  `test_the_loader_is_told_nothing_of_a_rule_of_a_case_they_may_not_open`;
- **a held row naming its rule to a reviewer who may not open the rule's case** (the owner's ruling
  (c), 11 December 2026), through the list and reject routes and the real rule and case stores —
  `test_a_held_rows_reviewer_who_may_not_open_its_rules_case_is_not_told_the_rule`; and the
  reviewer who may open it is told —
  `test_a_held_rows_reviewer_who_may_open_its_rules_case_is_told_the_rule`.
"""

from __future__ import annotations

import dataclasses
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import asyncpg
import duckdb
import pytest
import services.api.app as app_module
import services.api.recipe_run as run_module
from services.api import alert_queue
from services.api.alerts import AlertStore
from services.api.config import PostgresConfig, ValkeyConfig
from services.api.dataset_scope import stamping
from services.api.datasets import COMPOSITE, Dataset, PostgresDatasetStore
from services.api.event_scope import with_case_datasets
from services.api.folder_watch import WatchedFile
from services.api.held_rows import WITHHELD_RULE_REASON, HeldRowStore
from services.api.hotlists import HotlistStore
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    InvestigationNotFoundError,
    InvestigationStore,
)
from services.api.monitors import MonitorStore
from services.api.pattern_store import PatternNotFoundError
from services.api.recipe_runs import RecipeRunStore
from services.api.rule_evaluation import held_because
from services.api.rule_sentences import compile_pattern
from services.api.studio_publish import serialise_recipe
from services.api.typology_rules import TypologyRuleStore
from services.ingest.recipe_loader import load_recipe
from valkey.asyncio import Valkey

from adapters.analytics_duckdb.adapter import AnalyticsDuckDBAdapter
from adapters.analytics_duckdb.schema import create_events_table
from adapters.graph_arcadedb.testing import arcadedb_adapter
from adapters.media_objectstore.testing import InMemoryMediaStore
from conduit_common.identity import new_id
from schemas.domain import (
    Handling,
    HeldRow,
    Principal,
    SavedPattern,
    TypologyRule,
    TypologyRuleInput,
)
from schemas.sentences import RuleSentence, SentenceRuleParams
from tests.ingest.recipe_test_support import local_staging  # noqa: F401 (the autouse fixture)
from tests.ingest.test_row_keys import ONTOLOGY, SCHEME, _published_draft, _row
from tests.services.api.test_snapshot_withdrawal_tells_nothing_live import _write

pytestmark = [pytest.mark.asyncio]

UNIT = "unit-1"


# --- the stores --------------------------------------------------------------------------------


@pytest.fixture
async def dsn() -> AsyncIterator[str]:
    """A Postgres database of this module's own: the rule lookup reads every whole-deployment rule
    in its database, and another module's must not judge these loads."""
    base = PostgresConfig.from_env()
    name = f"rule_gate_{new_id().replace('-', '')[:16].lower()}"
    try:
        admin = await asyncpg.connect(base.dsn)
    except OSError as unreachable:
        # A live file: until the Makefile's `test` target leaves it out (the owner's diff), a pure
        # run with no stack collects it, and is told why it did not run rather than failing.
        pytest.skip(
            f"no Postgres at {base.host}:{base.port}: this live file runs on a leased throwaway "
            f"stack (OspreyFlow_Build/scripts/stack_lease.sh), not in a pure run ({unreachable})"
        )
    try:
        await admin.execute(f'CREATE DATABASE "{name}"')
    finally:
        await admin.close()
    yield base.dsn.rsplit("/", 1)[0] + f"/{name}"
    admin = await asyncpg.connect(base.dsn)
    try:
        await admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
    finally:
        await admin.close()


@pytest.fixture
async def stores(dsn: str) -> AsyncIterator[SimpleNamespace]:
    config = ValkeyConfig.from_env()
    opened = SimpleNamespace(
        runs=await RecipeRunStore.connect(dsn),
        cases=await InvestigationStore.connect(dsn),
        datasets=await PostgresDatasetStore.connect(dsn),
        rules=await TypologyRuleStore.connect(dsn),
        alerts=await AlertStore.connect(dsn),
        held=await HeldRowStore.connect(dsn, SCHEME),
        hotlists=await HotlistStore.connect(dsn),
        monitors=await MonitorStore.connect(dsn),
        valkey=Valkey(host=config.host, port=config.port, db=config.db),
        dsn=dsn,
    )
    try:
        yield opened
    finally:
        for name in (
            "runs",
            "cases",
            "datasets",
            "rules",
            "alerts",
            "held",
            "hotlists",
            "monitors",
        ):
            await getattr(opened, name).close()
        await opened.valkey.aclose()


# --- the stand-ins at the edges ------------------------------------------------------------------


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **entry: Any) -> None:
        self.entries.append(entry)

    def of(self, action: str, rule: TypologyRule) -> list[dict[str, Any]]:
        return [
            e for e in self.entries
            if e["action"] == action and (e.get("resolved_query") or {}).get("rule_id") == rule.id
        ]  # fmt: skip


class _Patterns:
    """Each rule's drawn pattern, read as its author alone: anyone else is told it is not found,
    as `PatternStore.get_authorized` refuses them."""

    def __init__(self) -> None:
        self.saved: dict[str, tuple[str, Any]] = {}

    def add(self, rule: TypologyRule) -> None:
        assert isinstance(rule.params, SentenceRuleParams)
        self.saved[rule.params.pattern_id] = (
            rule.owner_id, compile_pattern(rule.params.sentence, ONTOLOGY),
        )  # fmt: skip

    async def get_authorized(
        self, pattern_id: str, principal: Principal, *, version: int | None = None
    ) -> SavedPattern:
        owner, definition = self.saved.get(pattern_id, (None, None))
        if owner is None or owner != principal.id:
            raise PatternNotFoundError(pattern_id)
        return SavedPattern(id=f"saved-{pattern_id}", pattern_id=pattern_id, version=1,
                            name="Rule pattern", owner_id=owner, created_at=datetime.now(UTC),
                            definition=definition)  # fmt: skip


class _People:
    """The identity provider: the people it was told of, as Token Exchange describes them outside
    any case (every dataset; the gate narrows a rule's author to the rule's own); anyone else is
    not known (`None`), as `resolve_for_owner` answers for an account it cannot act as."""

    def __init__(self) -> None:
        self.known: dict[str, Principal] = {}

    async def resolve_for_owner(self, owner_id: str) -> Principal | None:
        found = self.known.get(owner_id)
        return found.model_copy(update={"datasets": None}) if found is not None else None

    async def resolve_for_owner_detailed(self, owner_id: str) -> Principal | None:
        return await self.resolve_for_owner(owner_id)


class _NoExpiries:
    async def record(self, investigation_id: str, pairs: Any) -> int:
        return 0


# --- the world -----------------------------------------------------------------------------------


@dataclasses.dataclass
class World:
    stores: SimpleNamespace
    graph: Any
    analytics: Any
    repo: Path
    draft: Any
    audit: _Audit
    patterns: _Patterns
    people: _People

    def executor(self) -> Any:
        """The scheduler's own executor (`app._schedule_executor`) over this world's stores: its
        `check_dataset` is the real one, and its `run` the real `run_recipe_as`, gate and all."""
        names = {f.name for f in dataclasses.fields(run_module.RecipeRunDeps)}
        state = SimpleNamespace(
            **{run_module._RUN_DEP_STATE_NAMES.get(n, n): None for n in names},
        )
        s = self.stores
        state.graph, state.ontology, state.analytics = self.graph, ONTOLOGY, self.analytics
        state.media, state.recipes_repo_root, state.audit = (
            InMemoryMediaStore(),
            self.repo,
            self.audit,
        )
        state.jobs, state.valkey, state.handling_scheme = object(), s.valkey, SCHEME
        state.config = SimpleNamespace(post_ingest_resolution=False, hotlist_alert_policy="strict")
        state.hotlists_store, state.monitors_store = s.hotlists, s.monitors
        state.patterns_store, state.alerts_store = self.patterns, s.alerts
        state.principal_resolver = self.people
        state.extraction_candidates, state.pipeline_recogniser_for = object(), object()
        state.typology_rules, state.held_rows = s.rules, s.held
        state.screening_lists, state.compute, state.kyc_expiries = object(), object(), _NoExpiries()
        state.recipe_runs, state.datasets, state.investigations = s.runs, s.datasets, s.cases
        state.studio_recipes, state.sources = object(), None
        return app_module._schedule_executor(SimpleNamespace(state=state))  # type: ignore[arg-type]

    async def load(self, loader: Principal, dataset: str, rows: list[dict[str, str]], *,
                   watched: bool) -> tuple[Principal, Any]:  # fmt: skip
        """One run of the pipeline into `dataset`, as the scheduler makes it: the owner scoped by
        `check_dataset`, then `run`, a folder watch's file or a Run now."""
        draft = self.draft.model_copy(update={"dataset_id": dataset})
        _write(Path(draft.source_location), rows)
        executor = self.executor()
        owner = await executor.check_dataset(loader, dataset)
        assert owner is not None, "the loader reaches the dataset as a Data Engineer of its unit"
        if watched:
            file = WatchedFile(name=Path(draft.source_location).name,
                               location=draft.source_location, identity=f"file-{new_id()}",
                               arrived_at=datetime.now(UTC))  # fmt: skip
            report = await executor.run(owner, draft, dataset, None, source_file=file)
        else:
            report = await executor.run(owner, draft, dataset, None, trigger="manual")
        return owner, report


def _draft_at(path: Path, classification: str) -> tuple[Path, Any]:
    """`_published_draft` under a recipe id of its own, its rows written at `classification`."""
    repo, draft = _published_draft(path)
    fresh = f"rule-gate-{new_id().lower()}"
    recipe = load_recipe(repo / draft.git_path)
    document = recipe.model_dump(by_alias=True)
    document["id"] = fresh
    document["defaults"]["handling"]["classification"] = classification
    git_path = f"recipes/{fresh}.yaml"
    (repo / git_path).write_text(serialise_recipe(type(recipe).model_validate(document)))
    return repo, draft.model_copy(update={"recipe_id": fresh, "git_path": git_path})


@pytest.fixture
async def opened(
    stores: SimpleNamespace, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[Any]:
    async def make(classification: str = "OFFICIAL") -> World:
        repo, draft = _draft_at(tmp_path / f"world-{new_id().lower()}", classification)
        marking = Handling(classification=classification, handling_code="P",
                           owning_unit=UNIT, originator=UNIT)  # fmt: skip
        monkeypatch.setattr(run_module, "resolve_source_handling", lambda _draft: marking)
        con = duckdb.connect(":memory:")
        create_events_table(con)
        analytics = with_case_datasets(AnalyticsDuckDBAdapter(con, SCHEME), stores.datasets)
        graph = stamping(raw)
        graph.check_against(stores.datasets)
        return World(stores, graph, analytics, repo, draft, _Audit(), _Patterns(), _People())

    async with arcadedb_adapter(ONTOLOGY, SCHEME) as raw:
        yield make


# --- the people, the datasets, the cases and the rules -------------------------------------------


def _loader() -> Principal:
    """A Data Engineer of the dataset's unit, who opens no case (Load data's reach, WP-DS)."""
    return Principal(id=f"loader-{new_id()}", clearance="SECRET", org_unit=UNIT,
                     roles=["data_engineer"])  # fmt: skip


def _analyst(clearance: str = "OFFICIAL") -> Principal:
    """A case's Author, who may write and deploy its rules (ADR-146 Amendment 6 decision 13)."""
    return Principal(id=f"analyst-{new_id()}", clearance=clearance, org_unit=UNIT,
                     roles=["analyst"])  # fmt: skip


async def _dataset(
    stores: SimpleNamespace, who: Principal, *, members: list[str] | None = None
) -> str:
    dataset = Dataset(
        id=new_id(), name=f"Gate data {new_id()}", owning_unit=UNIT, created_at=datetime.now(UTC),
        created_by=who.id, **({"kind": COMPOSITE, "members": members} if members else {}),
    )  # fmt: skip
    await stores.datasets.add(dataset)
    return dataset.id


async def _case(stores: SimpleNamespace, author: Principal, dataset: str) -> str:
    """A case `author` made, reading `dataset` (its one, ADR-099 Amendment 12)."""
    case = await stores.cases.create(author, name=f"Gate case {new_id()}")
    await stores.datasets.set_for_case(case.id, [dataset], author)
    return case.id


async def _rule(
    world: World, author: Principal, case: str, dataset: str, value: str
) -> TypologyRule:
    """A case rule as the editor makes it live: a sentence on the case's dataset, after commit,
    raising for the case — "When an Endpoint whose value is <value> loads"."""
    sentence = RuleSentence.model_validate({
        "subject": "Endpoint",
        "conditions": [{"op": "equals", "property": "value_normalised", "value": value}],
        "severity": "high", "team": "case", "runs": "post_commit", "scope": "this_case",
    })  # fmt: skip
    spec = TypologyRuleInput(
        name=f"Gate rule {new_id()}",
        params=SentenceRuleParams(pattern_id=f"pattern-{new_id()}", sentence=sentence),
        trigger="post_commit",
    )
    rule = await world.stores.rules.create(
        author.model_copy(update={"datasets": [dataset]}), case, spec
    )
    assert rule.status == "active" and rule.dataset_id == dataset
    world.patterns.add(rule)
    world.people.known[author.id] = author
    return rule


async def _where_alerted(stores: SimpleNamespace, rule: TypologyRule) -> list[str]:
    """Every case an alert of `rule` was raised into, read from the table itself."""
    conn = await asyncpg.connect(stores.dsn)
    try:
        rows = await conn.fetch(
            "SELECT investigation_id FROM alerts WHERE rule_id = $1 ORDER BY investigation_id",
            f"typology:{rule.id}",
        )
    finally:
        await conn.close()
    return [r["investigation_id"] for r in rows]


async def _queue(world: World, case: str, reader: Principal) -> list[Any]:
    return await alert_queue.monitoring_queue(
        world.stores.alerts, world.graph, world.analytics, case, reader
    )


def _reader(author: Principal, dataset: str) -> Principal:
    """The rule's author reading their case's queue, scoped to what the case reads."""
    return author.model_copy(update={"datasets": [dataset]})


async def _may_open(stores: SimpleNamespace, case: str, who: Principal) -> bool:
    try:
        await stores.cases.get_authorized(case, who, need=AccessLevel.VIEWER)
    except (InvestigationNotFoundError, InsufficientAccessError):
        return False
    return True


# --- the defect: a watched load and a Run now ----------------------------------------------------


async def _judged_once_into_its_own_case(opened: Any, *, watched: bool) -> None:
    world: World = await opened()
    stores = world.stores
    loader, author = _loader(), _analyst()
    dataset = await _dataset(stores, loader)
    case = await _case(stores, author, dataset)
    value = f"GATE-{new_id()}"
    rule = await _rule(world, author, case, dataset, value)

    _owner, report = await world.load(loader, dataset, [_row(value, f"OTHER-{new_id()}", 1)],
                                      watched=watched)  # fmt: skip

    assert report.nodes_created >= 1, "the load wrote its rows"
    evaluated = world.audit.of("rule_evaluated", rule)
    assert len(evaluated) == 1, "the case's rule judged the load, once"
    assert evaluated[0]["investigation_id"] == case, "judged in the rule's own case"
    assert evaluated[0]["resolved_query"]["findings"] == 1
    assert await _where_alerted(stores, rule) == [case], "one alert, into the rule's case alone"
    (queued,) = [q for q in await _queue(world, case, _reader(author, dataset))
                 if q.alert.rule_id == f"typology:{rule.id}"]  # fmt: skip
    assert queued.alert.investigation_id == case
    assert queued.alert.dataset_id == dataset
    # A Data Engineer works every case of their unit (R90), so the run names the rule to them.
    assert await _may_open(stores, case, loader)
    assert [n for n in report.rule_notes if rule.name in n] == [
        f"Rule “{rule.name}” raised 1 alert(s)."
    ]


async def test_a_watched_load_is_judged_by_the_rule_of_a_case_reading_its_dataset(
    opened: Any,
) -> None:
    await _judged_once_into_its_own_case(opened, watched=True)


async def test_a_run_now_is_judged_by_the_rule_of_a_case_reading_its_dataset(opened: Any) -> None:
    await _judged_once_into_its_own_case(opened, watched=False)


# --- which cases' rules judge it -----------------------------------------------------------------


async def test_a_rule_of_a_case_not_reading_the_dataset_is_not_judged(opened: Any) -> None:
    """Two cases, each on its own dataset, each with a rule matching the same value: a load into
    the first is judged by the first's rule alone; the second's is never run, and raises nothing."""
    world: World = await opened()
    stores = world.stores
    loader, ours_author, theirs_author = _loader(), _analyst(), _analyst()
    ours, theirs = await _dataset(stores, loader), await _dataset(stores, loader)
    our_case = await _case(stores, ours_author, ours)
    their_case = await _case(stores, theirs_author, theirs)
    value = f"GATE-{new_id()}"
    our_rule = await _rule(world, ours_author, our_case, ours, value)
    their_rule = await _rule(world, theirs_author, their_case, theirs, value)

    await world.load(loader, ours, [_row(value, f"OTHER-{new_id()}", 1)], watched=True)

    assert len(world.audit.of("rule_evaluated", our_rule)) == 1, "the reading case's rule ran"
    assert not [e for e in world.audit.entries
                if (e.get("resolved_query") or {}).get("rule_id") == their_rule.id], \
        "a case not reading the dataset: its rule never ran, failed or fired"  # fmt: skip
    assert await _where_alerted(stores, their_rule) == []
    assert await _where_alerted(stores, our_rule) == [our_case]


async def test_a_rule_of_a_case_reading_a_composite_of_the_dataset_is_judged(opened: Any) -> None:
    """A case reading a composite holding the dataset reads the dataset (`cases_reading`): its rule,
    declared on the composite, judges a load into the member and raises into that case."""
    world: World = await opened()
    stores = world.stores
    loader, author = _loader(), _analyst()
    member, other = await _dataset(stores, loader), await _dataset(stores, loader)
    composite = await _dataset(stores, loader, members=[member, other])
    case = await _case(stores, author, composite)
    value = f"GATE-{new_id()}"
    rule = await _rule(world, author, case, composite, value)

    await world.load(loader, member, [_row(value, f"OTHER-{new_id()}", 1)], watched=True)

    evaluated = world.audit.of("rule_evaluated", rule)
    assert len(evaluated) == 1 and evaluated[0]["investigation_id"] == case
    assert await _where_alerted(stores, rule) == [case]
    (queued,) = [q for q in await _queue(world, case, _reader(author, composite).model_copy(
        update={"datasets": [composite, member, other]}))
        if q.alert.rule_id == f"typology:{rule.id}"]  # fmt: skip
    assert queued.alert.investigation_id == case


# --- access (rules 3 and 4) ----------------------------------------------------------------------


async def test_a_rule_raises_nothing_on_an_element_its_author_may_not_see(opened: Any) -> None:
    """A rule judges as its author (ADR-036), however the load reached it: rows written at SECRET,
    a rule whose author is cleared to OFFICIAL. The lookup finds the rule and it runs (one
    `rule_evaluated`), and it raises nothing: the adapter's own access step leaves the SECRET node
    out of its match. Nothing names the node anywhere: no alert row, no `rule_fired`, and no note
    to the loader. Red with the gate judging as the loader (SECRET) in place of the author."""
    world: World = await opened("SECRET")
    stores = world.stores
    loader, author = _loader(), _analyst("OFFICIAL")
    dataset = await _dataset(stores, loader)
    case = await _case(stores, author, dataset)
    value = f"GATE-{new_id()}"
    rule = await _rule(world, author, case, dataset, value)

    _owner, report = await world.load(loader, dataset, [_row(value, f"OTHER-{new_id()}", 1)],
                                      watched=True)  # fmt: skip

    assert report.nodes_created >= 1, "the SECRET rows were written"
    evaluated = world.audit.of("rule_evaluated", rule)
    assert len(evaluated) == 1, "the lookup found the rule and it ran"
    assert evaluated[0]["resolved_query"]["findings"] == 0, "nothing its author may not see"
    assert world.audit.of("rule_fired", rule) == []
    assert await _where_alerted(stores, rule) == []
    assert not [n for n in report.rule_notes if rule.name in n]


async def test_the_loader_is_told_nothing_of_a_rule_of_a_case_they_may_not_open(
    opened: Any,
) -> None:
    """The run's report goes to its loader (Run now's answer, the run ledger). A load has no case
    now, so its loader need not hold the cases whose rules judge it: a rule of a case they may not
    open is not named to them, nor its alerts counted, though it ran and raised into its case.
    Before Amendment 25 the loader always held the one case whose rules judged the load."""
    world: World = await opened()
    stores = world.stores
    # Approves and schedules the unit's pipelines, and holds no right on its cases (R90).
    loader, author = _loader().model_copy(update={"roles": ["source_approver"]}), _analyst()
    dataset = await _dataset(stores, loader)
    case = await _case(stores, author, dataset)
    value = f"GATE-{new_id()}"
    rule = await _rule(world, author, case, dataset, value)
    assert not await _may_open(stores, case, loader), "the loader holds no level on the case"

    _owner, report = await world.load(loader, dataset, [_row(value, f"OTHER-{new_id()}", 1)],
                                      watched=False)  # fmt: skip

    assert await _where_alerted(stores, rule) == [case], "the rule ran and raised into its case"
    assert not [n for n in report.rule_notes if rule.name in n], report.rule_notes


# --- ruling (c): a held row's rule, to its reviewer ----------------------------------------------


async def _held_by(world: World, rule: TypologyRule, dataset: str) -> HeldRow:
    """A row `rule` held on a load into `dataset`, as `held_rows_for` writes it, in the real
    store."""
    row = HeldRow(
        id=new_id(), dataset_id=dataset, recipe_id=f"recipe-{new_id()}", recipe_version=1,
        load_id=f"load-{new_id()}", source="calls.csv", row_index=0, row={"caller": "07700 900001"},
        rule_id=rule.id, reason=held_because(rule),
        handling=Handling(classification="OFFICIAL", handling_code="P", owning_unit=UNIT,
                          originator=UNIT),
        held_at=datetime.now(UTC),
    )  # fmt: skip
    await world.stores.held.hold([row])
    return row


async def _listed(world: World, dataset: str, reviewer: Principal) -> list[HeldRow]:
    return await app_module.list_held_rows(
        dataset_id=dataset, principal=reviewer, held_rows=world.stores.held, audit=world.audit,
        typology_rules=world.stores.rules, investigations=world.stores.cases,
    )  # type: ignore[call-arg]  # fmt: skip


async def _rejected(
    world: World, dataset: str, reviewer: Principal, ids: list[str]
) -> list[HeldRow]:
    return await app_module.reject_held_rows(
        dataset_id=dataset, principal=reviewer,
        body=app_module.HeldRowDecision(ids=ids, reason="not ours"), held_rows=world.stores.held,
        audit=world.audit, typology_rules=world.stores.rules, investigations=world.stores.cases,
    )  # type: ignore[call-arg]  # fmt: skip


async def test_a_held_rows_reviewer_who_may_not_open_its_rules_case_is_not_told_the_rule(
    opened: Any,
) -> None:
    """A load is judged by every reading case's rules, so a row can be held by a rule of a case its
    reviewer may not open. They still see and decide the row, which is the dataset's, but neither
    its reason nor its rule id names the rule (rule 7), by the run's own test: Viewer on the
    case."""
    world: World = await opened()
    stores = world.stores
    # Reviews the dataset's held rows and holds no right on its cases (R90).
    reviewer = _loader().model_copy(update={"roles": ["source_approver"]})
    author = _analyst()
    dataset = await _dataset(stores, reviewer)
    case = await _case(stores, author, dataset)
    rule = await _rule(world, author, case, dataset, f"GATE-{new_id()}")
    held = await _held_by(world, rule, dataset)
    reviewer = reviewer.model_copy(update={"datasets": [dataset]})
    assert not await _may_open(stores, case, reviewer), "the reviewer holds no level on the case"

    (listed,) = await _listed(world, dataset, reviewer)
    assert listed.id == held.id and listed.row == held.row, "the row itself is still the reviewer's"
    assert rule.name not in listed.model_dump_json() and rule.id not in listed.model_dump_json()
    assert listed.reason == WITHHELD_RULE_REASON and listed.rule_id == ""

    (rejected,) = await _rejected(world, dataset, reviewer, [held.id])
    assert rejected.status == "rejected"
    assert rule.name not in rejected.model_dump_json() and rule.id not in rejected.model_dump_json()


async def test_a_held_rows_reviewer_who_may_open_its_rules_case_is_told_the_rule(
    opened: Any,
) -> None:
    """The same row to a reviewer who may open the rule's case (its author, an Editor of it) names
    the rule, as before."""
    world: World = await opened()
    stores = world.stores
    author = _analyst()
    dataset = await _dataset(stores, author)
    case = await _case(stores, author, dataset)
    rule = await _rule(world, author, case, dataset, f"GATE-{new_id()}")
    held = await _held_by(world, rule, dataset)
    reviewer = _reader(author, dataset)
    assert await _may_open(stores, case, reviewer)

    (listed,) = await _listed(world, dataset, reviewer)
    assert listed.id == held.id
    assert listed.reason == held_because(rule) and rule.name in listed.reason
    assert listed.rule_id == rule.id
