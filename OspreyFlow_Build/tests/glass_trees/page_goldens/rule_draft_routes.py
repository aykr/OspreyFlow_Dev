"""A new rule's frame and its draft's goldens (slice RM2b1): the datasets a rule may be declared on, `GET …/rules/datasets`
(`services/api/app.py`, `list_rule_datasets`), the teams its alerts may go to, `GET …/alert-teams` (`read_alert_teams`), a new draft saved,
`POST …/rules/drafts` (`save_new_rule_draft`), and read and saved again, `GET` and `PUT …/rules/{id}/draft` (`read_rule_draft`,
`save_rule_draft`), with the rules list, run in process for the GOV.UK rules page (`apps/pages/server/ruleDraft.ts`;
`apps/pages/test/govuk/rule-draft.test.ts`).

**What runs for real:** the app and every route above, their rights (`author_rules`, `read_alert_queue`) and the place, the case's Author
and Viewer checks, the drawn case's refusal, **the whole of `_save_rule_draft`** (the dataset required, `rule_editor.declared_dataset` over
the case's chosen datasets, the store's checks before anything is written, the sentence normalised, the deployment scope refused, the
unknown team refused, the sentence compiled and checked against the dataset's ontology, the rule's files rendered by the real codec
(`rule_standards.rule_files`), the audit row), `rule_editor.offered_datasets` (a drawn dataset never offered), the teams read with each
team's member count (`_team_members_in_case`, over the case's grants), and FastAPI's validation of `SentenceRuleInput`.

**What stands in, at the narrowest seam:** the alert queue's stand-ins for the cases, people, teams and audit (`alert_queue_route.py`), with
this page's case and readers added only while it runs; the dataset store (the real `InMemoryDatasetStore`, given the case's datasets); the
ontology (a small synthetic one, so the offer's golden is readable); a target model store with no live model, and no list store or kept rows (the route's own "none":
every offer is the whole ontology, with no list); the pattern store's `save` (`test_rule_sentence_routes._Patterns`); and the rule store
(`rule_store.MemoryRules`, each golden its own, modelling the real store's refusals).
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import pytest

from . import alert_queue_route as queue
from . import rule_store
from .shapes import Ask, Golden

ROUTE_ID = "rule-draft-routes"
CLOCK_MODULES: tuple[str, ...] = queue.CLOCK_MODULES

CASE = "case-drafting"
OTHER_CASE = "case-drafting-elsewhere"
HARBOUR, HARBOUR_TWO, DRAWN, MOORLAND = "ds-harbour", "ds-harbour-two", "ds-drawn", "ds-moorland"
#: The ids the rule store gives new rules, in order.
NEW = "rule-drafted-1"
#: A draft already saved on the harbour dataset, and one of another case.
SEEDED = "rule-seeded"
ELSEWHERE = "rule-elsewhere"

_AUTHOR_ROLES = ["analyst", "rule_author"]
_READERS: dict[str, tuple[str, list[str], dict[str, str]]] = {
    "draft-author": ("analyst-draft-author", _AUTHOR_ROLES, {CASE: "author", OTHER_CASE: "author"}),
    # The same Author again, for the reads before any save (one reader per world, so no two files answer one read at one step).
    "draft-reader": ("analyst-draft-reader", _AUTHOR_ROLES, {CASE: "author", OTHER_CASE: "author"}),
    "draft-viewer": ("analyst-draft-viewer", _AUTHOR_ROLES, {CASE: "viewer"}),
    # An Author without `author_rules` (an analyst alone).
    "draft-no-right": ("analyst-draft-no-right", ["analyst"], {CASE: "author"}),
    # Two members of the wing team holding the case as Editors: the team's member count in this case is 2.
    "draft-wing-1": ("analyst-wing-drafter-1", ["analyst", f"role:{queue.TEAM}"], {CASE: "editor"}),
    "draft-wing-2": ("analyst-wing-drafter-2", ["analyst", f"role:{queue.TEAM}"], {CASE: "editor"}),
}


def _path(rest: str = "", case: str = CASE) -> str:
    return f"/v1/investigations/{case}/rules{rest}"


DATASETS = Ask(path=_path("/datasets"))
TEAMS = Ask(path=f"/v1/investigations/{CASE}/alert-teams")
RULES = Ask(path=_path())


def sentence(**more: Any) -> dict[str, Any]:
    """The sentence the page sends for a frame: every blank the frame form sets, and no condition (RM2b2 adds them)."""
    return {"subject": "Person", "conditions": [], "severity": "medium", "team": "case", "runs": "post_commit", "on_hit": "load",
            "scope": "this_case", **more}  # fmt: skip


#: The new rule the page test saves (a named team, on a schedule), and its severity changed when it is saved again.
FIRST = {"name": "Payments to new payees", "dataset_id": HARBOUR,
         "sentence": sentence(team="team", team_id=queue.TEAM, runs="schedule", schedule={"every": "daily", "hour": 7})}  # fmt: skip
SECOND = {**FIRST, "sentence": {**FIRST["sentence"], "severity": "high"}}


def save(body: dict[str, Any]) -> Ask:
    return Ask(path=_path("/drafts"), method="POST", json=body)


def save_again(rule_id: str, body: dict[str, Any]) -> Ask:
    return Ask(path=_path(f"/{rule_id}/draft"), method="PUT", json=body)


def draft(rule_id: str, case: str = CASE) -> Ask:
    return Ask(path=_path(f"/{rule_id}/draft", case))


def compiled(body: dict[str, Any]) -> Ask:
    """The draft page's sentence (the pages review's S4; ADR-146 Amendment 9): the saved draft's sentence, as the store
    keeps it (normalised, every blank), sent to the compile route for its words."""
    from schemas.sentences import RuleSentence

    from services.api.rule_sentences import normalised

    kept = normalised(RuleSentence.model_validate(body["sentence"])).model_dump(mode="json")
    return Ask(path=_path("/sentence/compile"), method="POST", json=kept)


#: Write a new rule's sentence before any save (the S4 review's S3, the prototype's step 2): the frame's choices as they
#: stand, sent as the page sends them (not normalised: nothing is saved yet).
NEW_SENTENCE = Ask(path=_path("/sentence/compile"), method="POST", json=sentence())


def goldens() -> list[Golden]:
    form = [DATASETS, TEAMS, NEW_SENTENCE]
    opened = [RULES, draft(NEW), DATASETS, TEAMS]
    return [
        # The form, the save, the draft opened (with its sentence's words), saved again with its severity changed, opened again.
        Golden("drafting", "draft-author", [*form, save(FIRST), *opened, compiled(FIRST), save_again(NEW, SECOND), *opened, compiled(SECOND)]),
        # The rules list and a draft read before anything is saved (the draft page's first reads), and each refusal the page matches,
        # each a world of its own (a refused save is a write, so each golden file's sequence is its own).
        Golden("reading", "draft-reader", [RULES, draft(SEEDED), draft(ELSEWHERE), draft("rule-none"), draft(ELSEWHERE, OTHER_CASE)]),
        Golden("refused-required", "draft-author", [save({**FIRST, "dataset_id": None})]),
        Golden("refused-scope", "draft-author", [save({**FIRST, "sentence": sentence(scope="deployment")})]),
        Golden("refused-team", "draft-author", [save({**FIRST, "sentence": sentence(team="team", team_id="team-gone")})]),
        Golden("refused-drawn", "draft-author", [save({**FIRST, "dataset_id": DRAWN})]),
        Golden("refused-fixed", "draft-author", [save_again(SEEDED, {**FIRST, "dataset_id": HARBOUR_TWO})]),
        Golden("refused", "draft-viewer", [DATASETS, TEAMS, NEW_SENTENCE, save(FIRST), draft(SEEDED)]),
        Golden("refused", "draft-no-right", [DATASETS, save(FIRST)]),
    ]  # fmt: skip


# ------------------------------------------------------------------------------------------------ the world


def _ontology() -> Any:
    from schemas.domain import EdgeTypeDef, EntityTypeDef, OntologySchema, PropertyDef

    def entity(name: str, pole: str, *properties: PropertyDef) -> EntityTypeDef:
        return EntityTypeDef(name=name, pole_class=pole, channel="core", shape="circle", properties=list(properties))

    return OntologySchema(version=1, entity_types=[
        entity("Person", "person", PropertyDef(name="family_name", type="string"), PropertyDef(name="age", type="integer")),
        entity("Organisation", "organisation", PropertyDef(name="name", type="string")),
        entity("Account", "object", PropertyDef(name="iban", type="string")),
    ], edge_types=[
        EdgeTypeDef(name="PAID", **{"from": ["Person", "Account"], "to": ["Organisation", "Account"]}, basis="direct", temporal=True,
                    properties=[PropertyDef(name="amount", type="float")]),
    ])  # fmt: skip


def _datasets() -> Any:
    from services.api.datasets import DRAWN as DRAWN_KIND
    from services.api.datasets import Dataset, InMemoryDatasetStore

    made = datetime(2026, 11, 1, tzinfo=UTC)
    store = InMemoryDatasetStore()
    for dataset in (
        Dataset(id=HARBOUR, name="Harbour payments (synthetic)", owning_unit="unit-1", created_at=made, created_by="eng"),
        Dataset(id=HARBOUR_TWO, name="Harbour payments, second extract (synthetic)", owning_unit="unit-1", created_at=made,
                created_by="eng", promotion_policy="second_person_reviews"),
        Dataset(id=DRAWN, name="A drawn board", owning_unit="unit-1", created_at=made, created_by="eng", kind=DRAWN_KIND),
        Dataset(id=MOORLAND, name="Moorland extract (synthetic)", owning_unit="unit-1", created_at=made, created_by="eng"),
    ):  # fmt: skip
        store.add(dataset)
    store.cases[CASE] = [HARBOUR, HARBOUR_TWO, DRAWN]
    store.cases[OTHER_CASE] = [MOORLAND]
    return store


def _seeded() -> list[Any]:
    from schemas.domain import RuleSentence, SentenceRuleParams, TypologyRule

    made = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)
    params = SentenceRuleParams(pattern_id="pat-seeded", sentence=RuleSentence.model_validate(sentence()))
    return [
        TypologyRule(id=SEEDED, name="A rule saved before", investigation_id=CASE, owner_id="robin-rules", created_at=made, status="draft",
                     dataset_id=HARBOUR, params=params),
        TypologyRule(id=ELSEWHERE, name="Another case's rule", investigation_id=OTHER_CASE, owner_id="robin-rules", created_at=made,
                     status="draft", dataset_id=MOORLAND, params=params),
    ]  # fmt: skip


class NoModels:
    """The target model store: no dataset has a live domain model yet, so each is read against the whole ontology (the route's own
    "none")."""

    async def live(self, dataset_id: str) -> None:
        return None


def store_for() -> Any:
    from schemas.monitoring import RuleVersion

    store = rule_store.MemoryRules([NEW], start=rule_store.START, rules=_seeded())
    for kept in store.kept.values():
        r = kept.rule
        kept.versions.append(RuleVersion(rule_id=r.id, version=1, action="deploy", name=r.name, params=r.params, trigger=r.trigger,
                                         budget_ms=r.budget_ms, proposed_by=r.owner_id, proposed_at=r.created_at, status="draft"))  # fmt: skip
    return store


# ------------------------------------------------------------------------------------------------ the run


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from schemas.domain import Principal
    from services.api.app import (
        app,
        get_list_rows,
        get_list_store,
        get_ontology,
        get_patterns_store,
        get_target_models,
        get_typology_rules,
    )

    from tests.services.api.test_rule_sentence_routes import _Patterns

    monkeypatch.setitem(queue.CASES, "drafting", (CASE, "Drafting rules"))
    monkeypatch.setitem(queue.CASES, "drafting-elsewhere", (OTHER_CASE, "Another case"))
    for name, (id_, roles, levels) in _READERS.items():
        monkeypatch.setitem(queue.READERS, name, queue.Reader(Principal(id=id_, clearance="OFFICIAL", org_unit="unit-1", roles=roles), levels))
    out: dict[str, Any] = {}
    for golden in chosen:
        app.dependency_overrides.update({
            get_typology_rules: queue._the(store_for()), get_patterns_store: _Patterns, get_ontology: _ontology,
            get_target_models: NoModels, get_list_store: lambda: None, get_list_rows: lambda: None,
        })  # fmt: skip
        datasets = _datasets()
        from services.api.app import get_datasets

        out.update(queue.answer([golden], monkeypatch, ROUTE_ID, extra={get_datasets: queue._the(datasets)}))
    return out
