"""`TypologyRuleStore` — the deployed typology rules of each case (`06_DECISIONS.md` ADR-109
phase A). Same shape as every other control-plane store: Postgres, small, bootstrapped with
`CREATE TABLE IF NOT EXISTS` and `ADD COLUMN IF NOT EXISTS`.

**Maker–checker (ADR-133 decision 7, stage (d)).** A whole-deployment rule is deployed `pending`,
and a change to or the retirement of one waits beside it as a pending version; it takes effect only
when a second person approves it (`approve`), never the person who proposed it (`OwnChangeRefused`).
Every change to every rule is kept in `typology_rule_versions`, with who proposed it and who decided
it; a change to a case rule is applied at once and kept the same way. A changed rule runs as the
person who wrote its new version: it is their pattern and their judgement now (ADR-036).

**The scheduled trigger's record (stage (d)).** Each slot of a scheduled rule is kept in
`rule_runs`, in words (`record_rule_run`, `rule_runs`).

**Checks on load (stage (d), decision 6).** A pipeline's chosen rules and what a hit does there are
kept in `recipe_load_checks`, keyed by the recipe; `None` means nobody has chosen, and every case
rule judges the pipeline's loads, as before the step existed.

**Case-scoped, like the case's questions (`questions.py`).** A rule belongs to its case (ruling 3:
its alerts are the case team's queue), so reads take the case id; whether the caller may open the
case is the route's own level check (Author to deploy and retire, ruling 4). Within the case, the
dataset reach applies (`reach_clause`, ADR-099 Amendment 3). `list_active_for_case` is the
evaluator's system read, never exposed through a route.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol

import asyncpg
from pydantic import TypeAdapter

from conduit_common.identity import new_id
from schemas.domain import (
    Principal,
    TypologyParams,
    TypologyRule,
    TypologyRuleInput,
)
from schemas.monitoring import LoadCheck, RuleRun, RuleVersion
from schemas.sentences import SentenceRuleParams

from .dataset_scope import made_in, reach_clause


class CasesReading(Protocol):
    """What `list_active_for_dataset` asks of the dataset store (`DatasetStore.cases_reading`)."""

    async def cases_reading(self, dataset_id: str) -> list[str]: ...


_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS typology_rules (
    id TEXT PRIMARY KEY,
    investigation_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    params JSONB NOT NULL,
    trigger TEXT NOT NULL,
    budget_ms INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL,
    retired_at TIMESTAMPTZ,
    dataset_id TEXT
);
CREATE INDEX IF NOT EXISTS typology_rules_investigation_idx ON typology_rules (investigation_id);
-- ADR-133 stage (d): a rule's current version.
ALTER TABLE typology_rules ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
-- ADR-146 Amendment 6 decision 12: a pattern or template rule just for its author.
ALTER TABLE typology_rules ADD COLUMN IF NOT EXISTS just_me BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS typology_rule_versions (
    rule_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    action TEXT NOT NULL,
    name TEXT NOT NULL,
    params JSONB NOT NULL,
    trigger TEXT NOT NULL,
    budget_ms INTEGER NOT NULL,
    proposed_by TEXT NOT NULL,
    proposed_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL,
    decided_by TEXT,
    decided_at TIMESTAMPTZ,
    words TEXT,
    PRIMARY KEY (rule_id, version)
);
CREATE UNIQUE INDEX IF NOT EXISTS typology_rule_versions_one_pending
    ON typology_rule_versions (rule_id) WHERE status = 'pending';
-- Every rule from before stage (d) gets its first version, as it was deployed. A whole-deployment
-- rule went live then on one person's say (ADR-133 Amendment 2, item 7): it is made pending now,
-- its first version waiting for a second person.
INSERT INTO typology_rule_versions (rule_id, version, action, name, params, trigger, budget_ms,
    proposed_by, proposed_at, status, words)
SELECT id, 1, 'deploy', name, params, trigger, budget_ms, owner_id, created_at,
    CASE WHEN params->'sentence'->>'scope' = 'deployment' AND status = 'active' THEN 'pending'
         ELSE 'applied' END,
    CASE WHEN params->'sentence'->>'scope' = 'deployment' AND status = 'active'
         THEN 'deployed before a second person''s approval was needed; it waits for one now'
         ELSE NULL END
FROM typology_rules r
WHERE NOT EXISTS (SELECT 1 FROM typology_rule_versions v WHERE v.rule_id = r.id);
UPDATE typology_rules SET status = 'pending'
WHERE status = 'active' AND params->'sentence'->>'scope' = 'deployment'
  AND EXISTS (SELECT 1 FROM typology_rule_versions v WHERE v.rule_id = typology_rules.id
              AND v.version = 1 AND v.action = 'deploy' AND v.status = 'pending');
-- ADR-146 decision 3 (L2.11): a rule's draft (at most one), its *Test* over the dataset's last
-- days, who asked for it to go live, and the `.bpmn` and `.dmn` saved beside each version from the
-- editor (Amendment 5: Export returns what was stored).
ALTER TABLE typology_rule_versions ADD COLUMN IF NOT EXISTS tested_at TIMESTAMPTZ;
ALTER TABLE typology_rule_versions ADD COLUMN IF NOT EXISTS tested_by TEXT;
ALTER TABLE typology_rule_versions ADD COLUMN IF NOT EXISTS tested_days INTEGER;
ALTER TABLE typology_rule_versions ADD COLUMN IF NOT EXISTS would_raise INTEGER;
ALTER TABLE typology_rule_versions ADD COLUMN IF NOT EXISTS asked_by TEXT;
-- ADR-146 Amendment 9 (the review's S6): a tested draft's make-live left waiting by the flow before
-- R113 goes back to its draft, its test kept, for another holder of Deploy alert rules to deploy.
-- It runs at every start, and moves nothing else: no route makes a tested draft wait any more, and
-- an untested pending change (a whole-deployment rule's) carries no `tested_at`.
UPDATE typology_rule_versions SET status = 'draft', asked_by = NULL
    WHERE status = 'pending' AND tested_at IS NOT NULL;
ALTER TABLE typology_rule_versions ADD COLUMN IF NOT EXISTS bpmn BYTEA;
ALTER TABLE typology_rule_versions ADD COLUMN IF NOT EXISTS dmn BYTEA;
CREATE UNIQUE INDEX IF NOT EXISTS typology_rule_versions_one_draft
    ON typology_rule_versions (rule_id) WHERE status = 'draft';
-- ADR-146 Amendment 9 (the S4 re-check's M-R1; the conductor's decision (a)): a rule resting on a
-- drawn pattern runs the version its draft pinned. A rule, or a draft or pending change, saved
-- before pinning takes its pattern's current version, once, at the start that first finds it,
-- and each such pin is recorded. Nothing is pinned again: a pinned rule is never matched here.
CREATE TABLE IF NOT EXISTS rule_pattern_pins (
    rule_id TEXT NOT NULL,
    pattern_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    pinned_at TIMESTAMPTZ NOT NULL,
    of_draft BOOLEAN NOT NULL DEFAULT false
);
DO $pin$
BEGIN
    IF to_regclass('saved_patterns') IS NOT NULL THEN
        WITH latest AS (
            SELECT pattern_id, max(version) AS v FROM saved_patterns GROUP BY pattern_id
        ),
        pinned AS (
            UPDATE typology_rules r
            SET params = jsonb_set(r.params, '{pattern_version}', to_jsonb(l.v))
            FROM latest l
            WHERE r.params->>'pattern_id' = l.pattern_id
              AND r.params->>'typology' IN ('pattern', 'sentence')
              AND COALESCE(r.params->'pattern_version', 'null'::jsonb) = 'null'::jsonb
            RETURNING r.id, l.pattern_id, l.v
        )
        INSERT INTO rule_pattern_pins (rule_id, pattern_id, version, pinned_at)
            SELECT id, pattern_id, v, now() FROM pinned;
        WITH latest AS (
            SELECT pattern_id, max(version) AS v FROM saved_patterns GROUP BY pattern_id
        ),
        pinned AS (
            UPDATE typology_rule_versions t
            SET params = jsonb_set(t.params, '{pattern_version}', to_jsonb(l.v))
            FROM latest l
            WHERE t.status IN ('draft', 'pending')
              AND t.params->>'pattern_id' = l.pattern_id
              AND t.params->>'typology' IN ('pattern', 'sentence')
              AND COALESCE(t.params->'pattern_version', 'null'::jsonb) = 'null'::jsonb
            RETURNING t.rule_id, l.pattern_id, l.v
        )
        INSERT INTO rule_pattern_pins (rule_id, pattern_id, version, pinned_at, of_draft)
            SELECT rule_id, pattern_id, v, now(), true FROM pinned;
    END IF;
END
$pin$;
CREATE TABLE IF NOT EXISTS rule_runs (
    id TEXT PRIMARY KEY,
    rule_id TEXT NOT NULL,
    rule_version INTEGER NOT NULL,
    slot TIMESTAMPTZ NOT NULL,
    ran_at TIMESTAMPTZ NOT NULL,
    run_as TEXT NOT NULL,
    outcome TEXT NOT NULL,
    alerts INTEGER NOT NULL DEFAULT 0,
    words TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rule_runs_rule_idx ON rule_runs (rule_id, slot DESC);
CREATE TABLE IF NOT EXISTS recipe_load_checks (
    recipe_id TEXT PRIMARY KEY,
    checks JSONB NOT NULL,
    set_by TEXT NOT NULL,
    set_at TIMESTAMPTZ NOT NULL
);
"""

_COLUMNS = (
    "id, investigation_id, owner_id, name, params, trigger, budget_ms, status, created_at, "
    "retired_at, dataset_id"
)
#: What a read returns: the stored columns, the current version, and the change waiting, if any.
_READ = (
    "id, investigation_id, owner_id, name, params, trigger, budget_ms, status, created_at, "
    "retired_at, dataset_id, version, just_me, "
    "(SELECT row_to_json(p) FROM (SELECT action, proposed_by, version, asked_by, "
    "tested_at IS NOT NULL AS make_live "
    "FROM typology_rule_versions v "
    "WHERE v.rule_id = typology_rules.id AND v.status = 'pending') p) AS pending"
)
_VERSION_COLUMNS = (
    "rule_id, version, action, name, params, trigger, budget_ms, proposed_by, proposed_at, status, "
    "decided_by, decided_at, words"
)
#: A version as read: the columns written at every save, its test and who asked for it to go live.
_VERSION_READ = _VERSION_COLUMNS + ", tested_at, tested_by, tested_days, would_raise, asked_by"

_PARAMS: TypeAdapter[Any] = TypeAdapter(TypologyParams)

#: ADR-133 decision 1: a sentence deployed for the whole deployment watches every case's loads.
#: Read from the stored parameters, so no column is added and no stored row changes.
_DEPLOYMENT_WIDE = "params->'sentence'->>'scope' = 'deployment'"


def _deployment_wide(spec: TypologyRuleInput) -> bool:
    params = spec.params
    return isinstance(params, SentenceRuleParams) and params.sentence.scope == "deployment"


class TypologyRuleNotFoundError(Exception):
    """No such rule in this case, within the caller's reach — or already retired, for a retire."""


class RuleChangeRefused(Exception):
    """A change, approval or rejection that may not be made, in words."""


class NotTheRulesOwner(Exception):
    """The owner's ruling R202 (item 5): a private (just-me) rule is changed, drafted, tested or
    retired by its owner alone. Says nothing of the rule: its name, sentence and params stay out of
    the refusal."""


class PrivateRuleNotShared(Exception):
    """S1 (the owner, 9 December 2026): a private rule's draft that would share it (with the case,
    or a team) is refused when it is saved, before anything is written. Says nothing of the rule."""


def private_rule_sql(alias: str = "") -> str:
    """R208 (3) and (4): a private rule, in SQL, on the row (`kept_just_for_its_owner`'s test): the
    just_me column, or a sentence scoped just_me. COALESCE, so a rule with no sentence is not
    private by a NULL. The one place it is written (the review's S3): the owner clause here, the
    handover (`admin_people`, as `r`) and held rows' names (`held_rows`) all read it."""
    prefix = f"{alias}." if alias else ""
    return f"({prefix}just_me OR COALESCE({prefix}params->'sentence'->>'scope', '') = 'just_me')"


_PRIVATE = private_rule_sql()


def owner_clause(principal: Principal, position: int) -> tuple[str, list[object]]:
    """R208 (3): the SQL keeping a reader's read of the rules to the shared ones and their own
    private ones, as `AND (...)` with its parameter at `$position`: another person's private rule
    is read as one that does not exist (rule 3, in the store's query)."""
    return f" AND (NOT {_PRIVATE} OR owner_id = ${position})", [principal.id]


def kept_just_for_its_owner(rule: TypologyRule) -> bool:
    """A rule whose alerts are its author's alone (`sentence_rules.is_just_me`'s test, here so the
    store's write paths hold it without importing the rule engine): a pattern or template rule kept
    just for them, or a sentence scoped `just_me`."""
    if rule.just_me:
        return True
    return isinstance(rule.params, SentenceRuleParams) and rule.params.sentence.scope == "just_me"


def would_widen(rule: TypologyRule, scope: str | None) -> bool:
    """S1: whether a draft whose sentence is scoped `scope` (None for a draft that is no sentence, a
    drawn pattern's) would share `rule`, a private rule. Any sentence not scoped just_me shares it,
    in either shape: a sentence's alerts go by its scope, and the just_me column is read only for a
    rule that is no sentence (`sentence_rules.sentence_alert_fields`; the opus review of
    1474f2a0d, S1-1). A draft that is no sentence keeps a column-private rule private, and shares
    one private by its sentence alone."""
    if not kept_just_for_its_owner(rule):
        return False
    if scope is None:
        return not rule.just_me
    return scope != "just_me"


def _scope_of(params: TypologyParams) -> str | None:
    return params.sentence.scope if isinstance(params, SentenceRuleParams) else None


class OwnChangeRefused(RuleChangeRefused):
    """ADR-133 decision 7: the person who proposed a change cannot approve it."""


class RuleDatasetFixed(RuleChangeRefused):
    """ADR-146 decision 3: a rule's dataset is chosen first and never changed."""


class RuleUntested(RuleChangeRefused):
    """ADR-146 decision 3: a rule cannot go live untested, nor on a test of an older draft."""


class RuleWriterCannotDeploy(RuleChangeRefused):
    """R113 (ADR-146 Amendment 9): a rule is deployed by a holder of Deploy alert rules, never by
    the person who wrote the draft, whatever rights they hold."""


@dataclass(frozen=True)
class RuleFiles:
    """The `.bpmn` and `.dmn` saved beside one version (ADR-146 decision 3 and Amendment 5), the
    exact bytes *Export* serves."""

    bpmn: bytes
    dmn: bytes


@dataclass(frozen=True)
class LoadChecksRecord:
    """A pipeline's chosen checks on load, and who chose them."""

    checks: list[LoadCheck]
    set_by: str
    set_at: datetime


def _json(value: Any) -> Any:
    return json.loads(value) if isinstance(value, str) else value


def _row_to_rule(row: asyncpg.Record) -> TypologyRule:
    params = row["params"]
    keys = set(row.keys())
    pending = _json(row["pending"]) if "pending" in keys and row["pending"] is not None else None
    return TypologyRule(
        id=row["id"],
        investigation_id=row["investigation_id"],
        owner_id=row["owner_id"],
        name=row["name"],
        params=_PARAMS.validate_python(json.loads(params) if isinstance(params, str) else params),
        trigger=row["trigger"],
        budget_ms=row["budget_ms"],
        status=row["status"],
        created_at=row["created_at"],
        retired_at=row["retired_at"],
        dataset_id=row["dataset_id"],
        version=row["version"] if "version" in keys else 1,
        just_me=bool(row["just_me"]) if "just_me" in keys else False,
        pending_action=pending["action"] if pending else None,
        pending_by=pending["proposed_by"] if pending else None,
        pending_version=pending["version"] if pending else None,
        pending_make_live=bool(pending.get("make_live")) if pending else False,
        pending_asked_by=pending.get("asked_by") if pending else None,
    )


def _row_to_version(row: asyncpg.Record) -> RuleVersion:
    return RuleVersion(
        rule_id=row["rule_id"],
        version=row["version"],
        action=row["action"],
        name=row["name"],
        params=_PARAMS.validate_python(_json(row["params"])),
        trigger=row["trigger"],
        budget_ms=row["budget_ms"],
        proposed_by=row["proposed_by"],
        proposed_at=row["proposed_at"],
        status=row["status"],
        decided_by=row["decided_by"],
        decided_at=row["decided_at"],
        words=row["words"],
        **{k: row[k] for k in ("tested_at", "tested_by", "tested_days", "would_raise")
           if k in row.keys()},
    )  # fmt: skip


def _row_to_run(row: asyncpg.Record) -> RuleRun:
    return RuleRun(**dict(row))


class TypologyRuleStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> TypologyRuleStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def create(
        self, principal: Principal, investigation_id: str, spec: TypologyRuleInput
    ) -> TypologyRule:
        """A rule deployed, its first version kept. A whole-deployment rule is `pending` until a
        second person approves it (decision 7); any other is live at once."""
        wide = _deployment_wide(spec)
        rule = TypologyRule(
            **spec.model_dump(),
            id=new_id(),
            investigation_id=investigation_id,
            owner_id=principal.id,
            created_at=datetime.now(UTC),
            # A deployment-wide sentence belongs to no one case's dataset: it watches every case.
            dataset_id=None if wide else made_in(principal),
            status="pending" if wide else "active",
        )
        async with self._pool.acquire() as conn, conn.transaction():
            await conn.execute(
                f"INSERT INTO typology_rules ({_COLUMNS}, version) "
                "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 1)",
                rule.id,
                rule.investigation_id,
                rule.owner_id,
                rule.name,
                rule.params.model_dump_json(),
                rule.trigger,
                rule.budget_ms,
                rule.status,
                rule.created_at,
                rule.retired_at,
                rule.dataset_id,
            )
            if rule.just_me:
                await conn.execute(
                    "UPDATE typology_rules SET just_me = true WHERE id = $1", rule.id
                )
            await self._keep_version(
                conn, rule.id, 1, "deploy", spec, principal.id, rule.created_at,
                status="pending" if wide else "applied",
            )  # fmt: skip
        return await self._read(rule.id)

    @staticmethod
    async def _keep_version(
        conn: asyncpg.Connection,
        rule_id: str,
        version: int,
        action: str,
        spec: TypologyRuleInput,
        by: str,
        at: datetime,
        *,
        status: str,
        words: str | None = None,
    ) -> None:
        await conn.execute(
            f"INSERT INTO typology_rule_versions ({_VERSION_COLUMNS}) "
            "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)",
            rule_id, version, action, spec.name, spec.params.model_dump_json(), spec.trigger,
            spec.budget_ms, by, at, status,
            by if status == "applied" else None, at if status == "applied" else None, words,
        )  # fmt: skip

    @staticmethod
    async def _held_to_write(
        conn: asyncpg.Connection, rule_id: str, principal: Principal
    ) -> TypologyRule:
        """The rule read again under its row's lock, in the write's own transaction (the opus review
        of 1474f2a0d, S1-2): a make-live of a just-me draft between the first read and the lock may
        have made it private since. Another person's private rule is then a rule that does not
        exist, as their every read of it answers (the last round on c55b2b053, rule 3: never a
        refusal that says it is private). Save, change and Make live lock the rule's row here
        before its draft's (one order among them, so no deadlock between them). Approve and reject
        lock their pending version's row first, then write the rule's row; none of save, change or
        Make live waits on a pending version's row (save reads it unlocked), so no cycle. The
        caller checks its draft (`_refuse_sharing`)."""
        row = await conn.fetchrow(
            f"SELECT {_READ} FROM typology_rules WHERE id = $1 FOR UPDATE", rule_id
        )
        if row is None:
            raise TypologyRuleNotFoundError(rule_id)
        held = _row_to_rule(row)
        if kept_just_for_its_owner(held) and held.owner_id != principal.id:
            raise TypologyRuleNotFoundError(rule_id)
        return held

    @staticmethod
    def _refuse_sharing(held: TypologyRule, params: TypologyParams) -> None:
        """S1, under the lock: a draft (or change) that would share the rule as it stands now."""
        if would_widen(held, _scope_of(params)):
            raise PrivateRuleNotShared(held.id)

    async def _read(self, rule_id: str) -> TypologyRule:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(f"SELECT {_READ} FROM typology_rules WHERE id = $1", rule_id)
        if row is None:
            raise TypologyRuleNotFoundError(rule_id)
        return _row_to_rule(row)

    async def list_for_case(
        self, investigation_id: str, principal: Principal
    ) -> list[TypologyRule]:
        """Every rule of the case within the caller's dataset reach, newest first, retired ones
        included (the record of what ran stays readable) — and every deployment-wide sentence,
        which watches this case's loads too (ADR-133 decision 1)."""
        reach, extra = reach_clause(principal, 2)
        owned, mine = owner_clause(principal, 2 + len(extra))
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_READ} FROM typology_rules "
                f"WHERE (investigation_id = $1 OR {_DEPLOYMENT_WIDE}){reach}{owned} "
                "ORDER BY created_at DESC",
                investigation_id,
                *extra,
                *mine,
            )
        return [_row_to_rule(r) for r in rows]

    async def get_for_case(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> TypologyRule:
        reach, extra = reach_clause(principal, 3)
        owned, mine = owner_clause(principal, 3 + len(extra))
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_READ} FROM typology_rules "
                f"WHERE id = $1 AND investigation_id = $2{reach}{owned}",
                rule_id,
                investigation_id,
                *extra,
                *mine,
            )
        if row is None:
            raise TypologyRuleNotFoundError(rule_id)
        return _row_to_rule(row)

    async def get_listed(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> TypologyRule:
        """A rule as the case's rules list shows it: the case's own, or a whole-deployment one."""
        reach, extra = reach_clause(principal, 3)
        owned, mine = owner_clause(principal, 3 + len(extra))
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_READ} FROM typology_rules "
                f"WHERE id = $1 AND (investigation_id = $2 OR {_DEPLOYMENT_WIDE}){reach}{owned}",
                rule_id,
                investigation_id,
                *extra,
                *mine,
            )
        if row is None:
            raise TypologyRuleNotFoundError(rule_id)
        return _row_to_rule(row)

    async def get_to_write(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> TypologyRule:
        """A rule as `get_listed` reads it, for a write: a private (just-me) rule to its owner alone
        (R202 item 5), anyone else refused (`NotTheRulesOwner`) before anything is written or run.
        Every write path here reads its rule through this."""
        rule = await self.get_listed(rule_id, investigation_id, principal)
        if kept_just_for_its_owner(rule) and rule.owner_id != principal.id:
            raise NotTheRulesOwner(rule_id)
        return rule

    async def retire(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> TypologyRule:
        """Retired, never deleted: the audit names it and its alerts cite it. The retirement is
        kept as a version. A whole-deployment rule is retired through `propose_retire`."""
        await self.get_to_write(rule_id, investigation_id, principal)
        reach, extra = reach_clause(principal, 5)
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            # R208: numbered from the highest version kept, never the rule's own + 1, which is an
            # open draft's number when one waits (the two collided: a 500, so a live rule with a
            # draft could not be retired).
            version = await self._next_version(conn, rule_id)
            row = await conn.fetchrow(
                "UPDATE typology_rules SET status = 'retired', retired_at = $3, version = $4 "
                f"WHERE id = $1 AND investigation_id = $2 AND status IN ('active', 'draft'){reach} "
                f"RETURNING {_COLUMNS}, version",
                rule_id,
                investigation_id,
                now,
                version,
                *extra,
            )
            if row is None:
                raise TypologyRuleNotFoundError(rule_id)
            await self._keep_version(
                conn, rule_id, row["version"], "retire", _as_input(_row_to_rule(row)),
                principal.id, now, status="applied",
            )  # fmt: skip
        return await self._read(rule_id)

    # --- maker–checker (ADR-133 decision 7, stage (d)) ------------------------------------------

    async def propose_change(
        self,
        rule_id: str,
        investigation_id: str,
        principal: Principal,
        spec: TypologyRuleInput,
    ) -> TypologyRule:
        """A new version of the rule. Where the rule is, or would become, a whole-deployment rule,
        it waits for a second person and the rule runs as it stood meanwhile; otherwise it is
        applied at once. Either way it is kept, and the rule then runs as `principal`, who wrote
        it."""
        rule = await self.get_to_write(rule_id, investigation_id, principal)
        if would_widen(rule, _scope_of(spec.params)):
            raise PrivateRuleNotShared(rule.id)
        if rule.status == "retired":
            raise RuleChangeRefused("a retired rule cannot be changed")
        if rule.pending_action is not None:
            raise RuleChangeRefused(
                "a change to this rule is already waiting for a second person's approval"
            )
        now = datetime.now(UTC)
        wide = _deployment_wide(_as_input(rule)) or _deployment_wide(spec)
        async with self._pool.acquire() as conn, conn.transaction():
            self._refuse_sharing(await self._held_to_write(conn, rule.id, principal), spec.params)
            version = await self._next_version(conn, rule.id)
            await self._keep_version(
                conn, rule.id, version, "change", spec, principal.id, now,
                status="pending" if wide else "applied",
            )  # fmt: skip
            if not wide:
                await self._apply(conn, rule, spec, version, dataset=made_in(principal))
        return await self._read(rule.id)

    async def propose_retire(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> TypologyRule:
        """Retires a case rule at once; a whole-deployment rule's retirement waits for a second
        person, the rule running meanwhile."""
        rule = await self.get_to_write(rule_id, investigation_id, principal)
        if not _deployment_wide(_as_input(rule)):
            return await self.retire(rule_id, investigation_id, principal)
        if rule.status != "active":
            raise RuleChangeRefused("only a rule that is running can be retired")
        if rule.pending_action is not None:
            raise RuleChangeRefused(
                "a change to this rule is already waiting for a second person's approval"
            )
        async with self._pool.acquire() as conn, conn.transaction():
            version = await self._next_version(conn, rule.id)
            await self._keep_version(
                conn, rule.id, version, "retire", _as_input(rule), principal.id,
                datetime.now(UTC), status="pending",
            )  # fmt: skip
        return await self._read(rule.id)

    async def approve(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> TypologyRule:
        """The waiting change takes effect, decided by `principal` — never the person who proposed
        it. Read within the approver's reach, so a rule they cannot see is not found; a private
        rule is its owner's alone (R208 (2): none waits in practice, since only a whole-deployment
        rule's change does and a just-me rule never becomes one)."""
        rule = await self.get_to_write(rule_id, investigation_id, principal)
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            row = await conn.fetchrow(
                f"SELECT {_VERSION_READ} FROM typology_rule_versions "
                "WHERE rule_id = $1 AND status = 'pending' FOR UPDATE",
                rule.id,
            )
            if row is None:
                raise RuleChangeRefused("nothing waiting for approval on this rule")
            waiting = _row_to_version(row)
            # Never the change's proposer. (A tested draft never waits since ADR-146 Amendment 9:
            # its deployer is the second person; the bootstrap sends any left waiting to draft.)
            if principal.id == waiting.proposed_by:
                raise OwnChangeRefused(
                    "you proposed this change; a second person with the right must approve it"
                )
            await conn.execute(
                "UPDATE typology_rule_versions SET status = 'approved', decided_by = $3, "
                "decided_at = $4 WHERE rule_id = $1 AND version = $2",
                rule.id, waiting.version, principal.id, now,
            )  # fmt: skip
            spec = TypologyRuleInput(
                name=waiting.name, params=waiting.params, trigger=waiting.trigger,
                budget_ms=waiting.budget_ms,
            )  # fmt: skip
            if waiting.action == "deploy":
                await conn.execute(
                    "UPDATE typology_rules SET status = 'active' WHERE id = $1", rule.id
                )
            elif waiting.action == "retire":
                await conn.execute(
                    "UPDATE typology_rules SET status = 'retired', retired_at = $2, version = $3 "
                    "WHERE id = $1",
                    rule.id, now, waiting.version,
                )  # fmt: skip
            else:
                dataset = None if _deployment_wide(spec) else rule.dataset_id
                await self._apply(conn, rule, spec, waiting.version, dataset=dataset)
        return await self._read(rule.id)

    async def reject(
        self, rule_id: str, investigation_id: str, principal: Principal, reason: str
    ) -> TypologyRule:
        """The waiting change is turned down, with the reason, and the rule stays as it was. A
        rejected deployment never ran: it is retired. Its proposer may withdraw it this way. (A
        tested draft never waits since ADR-146 Amendment 9.) A private rule is its owner's alone
        (R208 (2))."""
        rule = await self.get_to_write(rule_id, investigation_id, principal)
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            row = await conn.fetchrow(
                "UPDATE typology_rule_versions SET status = 'rejected', decided_by = $2, "
                "decided_at = $3, words = $4 WHERE rule_id = $1 AND status = 'pending' "
                "RETURNING action",
                rule.id, principal.id, now, reason,
            )  # fmt: skip
            if row is None:
                raise RuleChangeRefused("nothing waiting for approval on this rule")
            if row["action"] == "deploy":
                await conn.execute(
                    "UPDATE typology_rules SET status = 'retired', retired_at = $2 WHERE id = $1",
                    rule.id, now,
                )  # fmt: skip
        return await self._read(rule.id)

    async def versions(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> list[RuleVersion]:
        """Every version of a rule the reader may see, oldest first."""
        rule = await self.get_listed(rule_id, investigation_id, principal)
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_VERSION_READ} FROM typology_rule_versions WHERE rule_id = $1 "
                "ORDER BY version",
                rule.id,
            )
        return [_row_to_version(r) for r in rows]

    # --- the rule editor: draft, Test, Make live (ADR-146 decision 3, L2.11) ---------------------

    async def save_draft(
        self,
        principal: Principal,
        investigation_id: str,
        spec: TypologyRuleInput,
        *,
        dataset_id: str,
        files: RuleFiles | None,
        rule_id: str | None = None,
    ) -> TypologyRule:
        """The rule's one draft, saved with its `.bpmn` and `.dmn`, in one transaction. A new rule
        is a `draft` that never runs; a live rule keeps running as it stands while its draft waits.
        Saving again replaces the draft and its test. The dataset is chosen at the first save and
        never changed; the caller has checked it is the case's own (`datasets.chosen_of_case`)."""
        now = datetime.now(UTC)
        if rule_id is None:
            rule = TypologyRule(
                **spec.model_dump(), id=new_id(), investigation_id=investigation_id,
                owner_id=principal.id, created_at=now, dataset_id=dataset_id, status="draft",
            )  # fmt: skip
            async with self._pool.acquire() as conn, conn.transaction():
                await conn.execute(
                    f"INSERT INTO typology_rules ({_COLUMNS}, version) "
                    "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 1)",
                    rule.id, rule.investigation_id, rule.owner_id, rule.name,
                    rule.params.model_dump_json(), rule.trigger, rule.budget_ms, rule.status,
                    rule.created_at, None, dataset_id,
                )  # fmt: skip
                await self._keep_version(
                    conn, rule.id, 1, "deploy", spec, principal.id, now, status="draft"
                )
                await self._keep_files(conn, rule.id, 1, files)
            return await self._read(rule.id)
        rule = await self.get_to_write(rule_id, investigation_id, principal)
        if would_widen(rule, _scope_of(spec.params)):
            raise PrivateRuleNotShared(rule.id)
        if rule.status == "retired":
            raise RuleChangeRefused("a retired rule cannot be changed")
        if rule.dataset_id != dataset_id:
            raise RuleDatasetFixed("a rule's dataset is chosen first and never changed")
        if rule.pending_action is not None:
            raise RuleChangeRefused(
                "this rule is waiting for a second person's approval; send it back to change it"
            )
        try:
            async with self._pool.acquire() as conn, conn.transaction():
                # The rule's row locked first, and what was checked above checked again under it, so
                # a Make live (or a second save) between the two cannot be passed over (the
                # lane-reviewer's L2.11 item 9).
                self._refuse_sharing(
                    await self._held_to_write(conn, rule.id, principal), spec.params
                )
                if await conn.fetchval(
                    "SELECT 1 FROM typology_rule_versions "
                    "WHERE rule_id = $1 AND status = 'pending'",
                    rule.id,
                ):
                    raise RuleChangeRefused(
                        "this rule is waiting for a second person's approval; send it back to "
                        "change it"
                    )
                version = await conn.fetchval(
                    "SELECT version FROM typology_rule_versions "
                    "WHERE rule_id = $1 AND status = 'draft' FOR UPDATE",
                    rule.id,
                )
                if version is not None and rule.version is not None and version < rule.version:
                    # R208's versioning: a draft written before the rule's latest change is saved
                    # again as the newest version, so it can go live over that change.
                    newest = await self._next_version(conn, rule.id)
                    await conn.execute(
                        "UPDATE typology_rule_versions SET version = $3 "
                        "WHERE rule_id = $1 AND version = $2",
                        rule.id, version, newest,
                    )  # fmt: skip
                    version = newest
                if version is None:
                    version = await self._next_version(conn, rule.id)
                    action = "deploy" if rule.status == "draft" else "change"
                    await self._keep_version(
                        conn, rule.id, version, action, spec, principal.id, now, status="draft"
                    )
                else:
                    await conn.execute(
                        "UPDATE typology_rule_versions SET name = $3, params = $4, trigger = $5, "
                        "budget_ms = $6, proposed_by = $7, proposed_at = $8, words = NULL, "
                        "tested_at = NULL, tested_by = NULL, tested_days = NULL, "
                        "would_raise = NULL "
                        "WHERE rule_id = $1 AND version = $2",
                        rule.id, version, spec.name, spec.params.model_dump_json(), spec.trigger,
                        spec.budget_ms, principal.id, now,
                    )  # fmt: skip
                await self._keep_files(conn, rule.id, version, files)
                if rule.status == "draft":
                    # Never live: the rule is its draft, so the list shows what was last saved.
                    await self._apply(conn, rule, spec, version, dataset=rule.dataset_id)
        except asyncpg.UniqueViolationError as raced:
            # Two first saves of one live rule's draft at once: the second is told, in words.
            raise RuleChangeRefused(
                "someone saved this rule's draft at the same moment; open it again"
            ) from raced
        return await self._read(rule.id)

    @staticmethod
    async def _keep_files(
        conn: asyncpg.Connection, rule_id: str, version: int, files: RuleFiles | None
    ) -> None:
        # ADR-146 Amendment 9 decision 4: a drawn pattern has no `.bpmn` or `.dmn` (Amendment 5's
        # codec writes a sentence); its versions keep none, and Export says so.
        if files is None:
            return
        await conn.execute(
            "UPDATE typology_rule_versions SET bpmn = $3, dmn = $4 "
            "WHERE rule_id = $1 AND version = $2",
            rule_id, version, files.bpmn, files.dmn,
        )  # fmt: skip

    async def draft(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> RuleVersion | None:
        """The rule's draft, if it has one, read within the reader's reach."""
        rule = await self.get_listed(rule_id, investigation_id, principal)
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_VERSION_READ} FROM typology_rule_versions "
                "WHERE rule_id = $1 AND status = 'draft'",
                rule.id,
            )
        return None if row is None else _row_to_version(row)

    async def record_test(
        self,
        rule_id: str,
        investigation_id: str,
        principal: Principal,
        *,
        version: int,
        saved_at: datetime,
        days: int | None,
        would_raise: int,
    ) -> RuleVersion:
        """*Test*'s result kept on the draft it ran on. Refused when the draft was saved again
        meanwhile (`saved_at` no longer its own): a test never vouches for what it did not run."""
        rule = await self.get_to_write(rule_id, investigation_id, principal)
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "UPDATE typology_rule_versions SET tested_at = $4, tested_by = $5, "
                "tested_days = $6, would_raise = $7 "
                "WHERE rule_id = $1 AND version = $2 AND status = 'draft' AND proposed_at = $3 "
                f"RETURNING {_VERSION_READ}",
                rule.id, version, saved_at, datetime.now(UTC), principal.id, days, would_raise,
            )  # fmt: skip
        if row is None:
            raise RuleChangeRefused("the draft was saved again while it was tested; test it again")
        return _row_to_version(row)

    async def make_live(
        self, rule_id: str, investigation_id: str, principal: Principal
    ) -> TypologyRule:
        """The tested draft goes live at once, deployed by someone who did not write it (ADR-146
        Amendment 9: the deployer is the second person), but for a private rule, which its owner
        makes live alone while the draft keeps it private (R208 (2)). The rule's owner never
        changes (R208 (2)), and a draft older than the rule's latest change never goes live over it
        (R208's versioning)."""
        rule = await self.get_to_write(rule_id, investigation_id, principal)
        if rule.status == "retired":
            raise RuleChangeRefused("a retired rule cannot be made live")
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            # The rule's row first, then its draft's, the order save_draft takes them in (the last
            # round on c55b2b053: the other order could deadlock with a save).
            rule = await self._held_to_write(conn, rule.id, principal)
            row = await conn.fetchrow(
                f"SELECT {_VERSION_READ} FROM typology_rule_versions "
                "WHERE rule_id = $1 AND status = 'draft' FOR UPDATE",
                rule.id,
            )
            if row is None:
                raise RuleChangeRefused("this rule has no draft to make live")
            draft = _row_to_version(row)
            # S1-2's backstop: a draft that would share the rule as it stands now, under its lock
            # (one saved before S1, or before the rule turned private), never goes live.
            self._refuse_sharing(rule, draft.params)
            if rule.version is not None and draft.version < rule.version:
                raise RuleChangeRefused(
                    "a newer change to this rule went live after this draft was written; save the "
                    "draft again and test it to make it live"
                )
            stays_private = kept_just_for_its_owner(rule) and kept_just_for_its_owner(
                rule.model_copy(update={"params": draft.params})
            )
            owner_alone = stays_private and principal.id == rule.owner_id
            if draft.proposed_by == principal.id and not owner_alone:
                # R113 (ADR-146 Amendment 9): read under the draft's lock, so a save racing a Deploy
                # cannot make the deployer the writer of what goes live.
                raise RuleWriterCannotDeploy(
                    "you wrote this draft, so you never deploy it: another holder of Deploy alert "
                    "rules deploys it"
                )
            if draft.tested_at is None:
                raise RuleUntested("a rule goes live only once its draft is tested")
            await conn.execute(
                "UPDATE typology_rule_versions SET status = 'applied', asked_by = $3, "
                "decided_by = $3, decided_at = $4 WHERE rule_id = $1 AND version = $2",
                rule.id, draft.version, principal.id, now,
            )  # fmt: skip
            spec = TypologyRuleInput(
                name=draft.name, params=draft.params, trigger=draft.trigger,
                budget_ms=draft.budget_ms,
            )  # fmt: skip
            await self._apply(conn, rule, spec, draft.version, dataset=rule.dataset_id)
            await conn.execute("UPDATE typology_rules SET status = 'active' WHERE id = $1", rule.id)
        return await self._read(rule.id)

    async def rule_files(self, rule_id: str, version: int) -> RuleFiles | None:
        """The files saved beside one version, for *Export*. The caller has read the rule within
        the reader's reach (`get_listed`) first; a version saved before the editor has none."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT bpmn, dmn FROM typology_rule_versions WHERE rule_id = $1 AND version = $2",
                rule_id,
                version,
            )
        if row is None or row["bpmn"] is None or row["dmn"] is None:
            return None
        return RuleFiles(bpmn=bytes(row["bpmn"]), dmn=bytes(row["dmn"]))

    @classmethod
    async def retire_on_leaving(
        cls, conn: asyncpg.Connection, rule_id: str, *, by: str, at: datetime
    ) -> None:
        """R208 (4): a leaver's private rule retired in the disable's own transaction, kept as a
        version by the administrator who disabled them; never handed to anyone (it is its owner's
        alone). The caller audits it."""
        version = await cls._next_version(conn, rule_id)
        row = await conn.fetchrow(
            "UPDATE typology_rules SET status = 'retired', retired_at = $2, version = $3 "
            "WHERE id = $1 AND status IN ('active', 'draft') "
            f"RETURNING {_COLUMNS}, version, just_me",
            rule_id, at, version,
        )  # fmt: skip
        if row is not None:
            await cls._keep_version(
                conn, rule_id, version, "retire", _as_input(_row_to_rule(row)), by, at,
                status="applied",
            )  # fmt: skip

    @staticmethod
    async def _next_version(conn: asyncpg.Connection, rule_id: str) -> int:
        await conn.execute("SELECT 1 FROM typology_rules WHERE id = $1 FOR UPDATE", rule_id)
        latest = await conn.fetchval(
            "SELECT max(version) FROM typology_rule_versions WHERE rule_id = $1", rule_id
        )
        return int(latest or 0) + 1

    @staticmethod
    async def _apply(
        conn: asyncpg.Connection,
        rule: TypologyRule,
        spec: TypologyRuleInput,
        version: int,
        *,
        dataset: str | None,
    ) -> None:
        # R208 (2): a change, an approval or a make-live never changes the rule's owner (it passed
        # to whoever wrote the change, so a third person's draft took a rule over).
        await conn.execute(
            "UPDATE typology_rules SET name = $2, params = $3, trigger = $4, budget_ms = $5, "
            "version = $6, dataset_id = $7 WHERE id = $1",
            rule.id, spec.name, spec.params.model_dump_json(), spec.trigger, spec.budget_ms,
            version, dataset,
        )  # fmt: skip

    # --- the evaluator's reads --------------------------------------------------------------------

    async def list_active_for_case(self, investigation_id: str) -> list[TypologyRule]:
        """The evaluator's population read — not principal-scoped (each rule then evaluates as its
        own deployer, ADR-036); never exposed through a route."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_READ} FROM typology_rules "
                f"WHERE (investigation_id = $1 OR {_DEPLOYMENT_WIDE}) AND status = 'active' "
                "ORDER BY created_at",
                investigation_id,
            )
        return [_row_to_rule(r) for r in rows]

    async def list_active_for_dataset(
        self, dataset_id: str, datasets: CasesReading
    ) -> list[TypologyRule]:
        """The rules that judge a load into `dataset_id` (ADR-140 Amendment 26, draft): every
        active rule of every case that reads it, directly or through a composite holding it, as
        `DatasetStore.cases_reading` answers (what a case reads is its `investigation_datasets`
        row, chosen by `DatasetStore.set_for_case`), and every whole-deployment rule. A load has
        no case since Amendment 25, so `list_active_for_case` of its dataset found no case rule
        at all. The evaluator's population read, as that one is: not principal-scoped (each rule
        then runs as its own deployer, ADR-036), never a route."""
        cases = await datasets.cases_reading(dataset_id)
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_READ} FROM typology_rules "
                f"WHERE (investigation_id = ANY($1::text[]) OR {_DEPLOYMENT_WIDE}) "
                "AND status = 'active' ORDER BY created_at, id",
                list(cases),
            )
        return [_row_to_rule(r) for r in rows]

    async def rule_cases(self, rule_ids: Sequence[str]) -> dict[str, str | None]:
        """Each rule's case, by id, for withholding a held row's rule from a reviewer who may not
        open it (ADR-140 Amendment 26, draft, ruling (c)): `None` for a whole-deployment rule. An id
        it cannot read is left out, and its caller then withholds (fail closed). Not
        principal-scoped; it answers no route on its own."""
        if not rule_ids:
            return {}
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT id, investigation_id, ({_DEPLOYMENT_WIDE}) AS whole "
                "FROM typology_rules WHERE id = ANY($1::text[])",
                sorted(set(rule_ids)),
            )
        return {r["id"]: None if r["whole"] else r["investigation_id"] for r in rows}

    async def list_active_of_typology(self, typology: str) -> list[TypologyRule]:
        """Every active rule of one typology, in every case — a screening list's re-screening
        reads each `kyc_screening` rule (ADR-133 decision 4). Not principal-scoped, like
        `list_active_for_case`: each rule then runs as its own deployer. Never a route."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_READ} FROM typology_rules "
                "WHERE params->>'typology' = $1 AND status = 'active' ORDER BY created_at, id",
                typology,
            )
        return [_row_to_rule(r) for r in rows]

    # --- the scheduled trigger (ADR-133 decision 1, stage (d)) ------------------------------------

    async def scheduled_rules(self) -> list[TypologyRule]:
        """Every rule that runs on a schedule, whatever its status: the executor runs the active
        ones, and the record says why another does not. The scheduler's read, never a route."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_READ} FROM typology_rules WHERE trigger = 'schedule' "
                "ORDER BY created_at, id"
            )
        return [_row_to_rule(r) for r in rows]

    async def list_refresh_rules(self, list_id: str) -> list[TypologyRule]:
        """ADR-146 decision 3: every running rule that runs when the screening list `list_id`
        refreshes, in every case. The refresh's read, never a route: each then runs as its
        author."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_READ} FROM typology_rules WHERE trigger = 'list_refresh' "
                "AND status = 'active' "
                "AND params->'sentence'->'relationship'->>'list_id' = $1 ORDER BY created_at, id",
                list_id,
            )
        return [_row_to_rule(r) for r in rows]

    async def record_rule_run(self, run: RuleRun) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO rule_runs (id, rule_id, rule_version, slot, ran_at, run_as, outcome, "
                "alerts, words) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
                run.id, run.rule_id, run.rule_version, run.slot, run.ran_at, run.run_as,
                run.outcome, run.alerts, run.words,
            )  # fmt: skip

    async def rule_runs(self, rule_id: str, *, limit: int = 20) -> list[RuleRun]:
        """A rule's latest runs, newest first. The route reads the rule within the reader's reach
        first; this is the record under it."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT id, rule_id, rule_version, slot, ran_at, run_as, outcome, alerts, words "
                "FROM rule_runs WHERE rule_id = $1 ORDER BY slot DESC, ran_at DESC LIMIT $2",
                rule_id,
                limit,
            )
        return [_row_to_run(r) for r in rows]

    async def last_rule_slot(self, rule_id: str) -> datetime | None:
        async with self._pool.acquire() as conn:
            value = await conn.fetchval(
                "SELECT max(slot) FROM rule_runs WHERE rule_id = $1", rule_id
            )
        return value  # type: ignore[no-any-return]

    # --- checks on load (ADR-133 decision 6, stage (d)) -------------------------------------------

    async def load_checks(self, recipe_id: str) -> LoadChecksRecord | None:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT checks, set_by, set_at FROM recipe_load_checks WHERE recipe_id = $1",
                recipe_id,
            )
        if row is None:
            return None
        return LoadChecksRecord(
            checks=[LoadCheck.model_validate(c) for c in _json(row["checks"])],
            set_by=row["set_by"],
            set_at=row["set_at"],
        )

    async def set_load_checks(
        self, recipe_id: str, checks: Sequence[LoadCheck], by: Principal
    ) -> LoadChecksRecord:
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO recipe_load_checks (recipe_id, checks, set_by, set_at) "
                "VALUES ($1, $2, $3, $4) ON CONFLICT (recipe_id) DO UPDATE SET "
                "checks = EXCLUDED.checks, set_by = EXCLUDED.set_by, set_at = EXCLUDED.set_at",
                recipe_id,
                json.dumps([c.model_dump() for c in checks]),
                by.id,
                now,
            )
        return LoadChecksRecord(checks=list(checks), set_by=by.id, set_at=now)


def _as_input(rule: TypologyRule) -> TypologyRuleInput:
    return TypologyRuleInput(
        name=rule.name, params=rule.params, trigger=rule.trigger, budget_ms=rule.budget_ms
    )


__all__ = [
    "LoadChecksRecord",
    "OwnChangeRefused",
    "RuleChangeRefused",
    "TypologyRuleNotFoundError",
    "TypologyRuleStore",
]
