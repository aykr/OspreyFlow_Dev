"""A typology rule store held in memory, for the rule editor's goldens (slices RM2b1 onward): `TypologyRuleStore`
(`services/api/typology_rules.py`) as its SQL answers, its refusals included (rule 15: a stand-in models what the real store refuses, not
only what it grants), with no database. Each golden is given its own, so the reads after a write answer what the write left.

What it models, read from the real store's code:

* **the reach** (`reach_clause`): a reader scoped to datasets reads a rule of another dataset as missing; an unscoped one reads every
  dataset's; a rule that names none is read by everyone in its case;
* **the case**: a rule is reached only through its own case (`WHERE investigation_id`), the same missing rule otherwise;
* **`save_draft`**: a new rule is a `draft` at version 1 (`deploy`), owned by its author, never running; saving again replaces the one
  draft (its test cleared), or keeps a new one for a live rule (`change`, the next version), and a never-live rule's row follows its draft;
  a retired rule is refused (`RuleChangeRefused`), a changed dataset is refused (`RuleDatasetFixed`), and a rule waiting for a second
  person is refused (`RuleChangeRefused`), each in the real store's own words, checked in its order;
* **`draft`**, **`versions`**, **`list_for_case`** (newest first) and **`rule_files`** (the files kept beside each version).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any


def _in_reach(rule: Any, principal: Any) -> bool:
    return principal.datasets is None or rule.dataset_id is None or rule.dataset_id in principal.datasets


@dataclass
class Kept:
    rule: Any
    versions: list[Any] = field(default_factory=list)
    files: dict[int, Any] = field(default_factory=dict)


class MemoryRules:
    """`TypologyRuleStore`, in memory. `ids` are the ids its new rules take, in order (the real store's `new_id`, fixed so the same world
    is the same bytes); `clock` the moment each write happens at, one minute apart."""

    def __init__(self, ids: list[str], *, start: datetime, rules: list[Any] | None = None) -> None:
        self._ids = list(ids)
        self._at = start
        self.kept: dict[str, Kept] = {}
        for rule in rules or []:
            self.kept[rule.id] = Kept(rule)

    def _now(self) -> datetime:
        self._at = self._at + timedelta(minutes=1)
        return self._at

    # ------------------------------------------------------------------------------------------------ reads

    async def list_for_case(self, investigation_id: str, principal: Any) -> list[Any]:
        found = [k.rule for k in self.kept.values() if k.rule.investigation_id == investigation_id and _in_reach(k.rule, principal)]
        return sorted(found, key=lambda r: r.created_at, reverse=True)

    async def get_listed(self, rule_id: str, investigation_id: str, principal: Any) -> Any:
        from services.api.typology_rules import TypologyRuleNotFoundError

        kept = self.kept.get(rule_id)
        if kept is None or kept.rule.investigation_id != investigation_id or not _in_reach(kept.rule, principal):
            raise TypologyRuleNotFoundError(rule_id)
        return kept.rule

    async def get_to_write(self, rule_id: str, investigation_id: str, principal: Any) -> Any:
        """As the store's: a private (just-me) rule to its owner alone (R202 item 5), by the store's own test and refusal."""
        from services.api.typology_rules import NotTheRulesOwner, kept_just_for_its_owner

        rule = await self.get_listed(rule_id, investigation_id, principal)
        if kept_just_for_its_owner(rule) and rule.owner_id != principal.id:
            raise NotTheRulesOwner(rule_id)
        return rule

    async def versions(self, rule_id: str, investigation_id: str, principal: Any) -> list[Any]:
        await self.get_listed(rule_id, investigation_id, principal)
        return sorted(self.kept[rule_id].versions, key=lambda v: v.version)

    async def draft(self, rule_id: str, investigation_id: str, principal: Any) -> Any:
        await self.get_listed(rule_id, investigation_id, principal)
        return next((v for v in self.kept[rule_id].versions if v.status == "draft"), None)

    async def rule_files(self, rule_id: str, version: int) -> Any:
        kept = self.kept.get(rule_id)
        return None if kept is None else kept.files.get(version)

    # ------------------------------------------------------------------------------------------------ writes

    async def save_draft(self, principal: Any, investigation_id: str, spec: Any, *, dataset_id: str, files: Any,
                         rule_id: str | None = None) -> Any:  # fmt: skip
        from schemas.domain import TypologyRule
        from schemas.monitoring import RuleVersion
        from services.api.typology_rules import RuleChangeRefused, RuleDatasetFixed

        now = self._now()
        if rule_id is None:
            rule = TypologyRule(**spec.model_dump(), id=self._ids.pop(0), investigation_id=investigation_id, owner_id=principal.id,
                                created_at=now, dataset_id=dataset_id, status="draft", version=1)  # fmt: skip
            self.kept[rule.id] = Kept(rule, [self._version(rule.id, 1, "deploy", spec, principal.id, now)], {1: files})
            return rule
        rule = await self.get_to_write(rule_id, investigation_id, principal)
        if rule.status == "retired":
            raise RuleChangeRefused("a retired rule cannot be changed")
        if rule.dataset_id != dataset_id:
            raise RuleDatasetFixed("a rule's dataset is chosen first and never changed")
        kept = self.kept[rule.id]
        if rule.pending_action is not None or any(v.status == "pending" for v in kept.versions):
            raise RuleChangeRefused("this rule is waiting for a second person's approval; send it back to change it")
        draft = next((v for v in kept.versions if v.status == "draft"), None)
        if draft is None:
            version = max(v.version for v in kept.versions) + 1
            kept.versions.append(self._version(rule.id, version, "deploy" if rule.status == "draft" else "change", spec, principal.id, now))
        else:
            version = draft.version
            kept.versions = [v for v in kept.versions if v.version != version]
            kept.versions.append(self._version(rule.id, version, draft.action, spec, principal.id, now))
        kept.files[version] = files
        if rule.status == "draft":
            # Never live: the rule is its draft (`_apply`), so the list shows what was last saved.
            kept.rule = rule.model_copy(update={"name": spec.name, "params": spec.params, "trigger": spec.trigger,
                                                "budget_ms": spec.budget_ms, "version": version})  # fmt: skip
        return kept.rule

    @staticmethod
    def _version(rule_id: str, version: int, action: str, spec: Any, by: str, at: datetime) -> Any:
        from schemas.monitoring import RuleVersion

        return RuleVersion(rule_id=rule_id, version=version, action=action, name=spec.name, params=spec.params, trigger=spec.trigger,
                           budget_ms=spec.budget_ms, proposed_by=by, proposed_at=at, status="draft")  # fmt: skip


START = datetime(2026, 11, 23, 8, 0, tzinfo=UTC)
