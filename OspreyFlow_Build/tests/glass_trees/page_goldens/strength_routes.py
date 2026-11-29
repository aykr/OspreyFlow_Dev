"""Connection strength's goldens (slices RM4a onward): the case's influencers in force and its override,
`GET` and `PUT /v1/investigations/{id}/strength-influencers` (`services/api/app.py`, `case_strength_influencers_route`,
`set_case_strength_influencers_route`), run in process for the GOV.UK connection strength page (`apps/pages/server/strength.ts`;
`apps/pages/test/govuk/connection-strength.test.ts`).

**What runs for real:** the app and both routes, their right (`investigate`), the case's Viewer and Author checks, **the whole of
`case_legend` and `legend_of`** (the shipped, installation and case layers resolved by `resolve_influencers`, what the case switched off,
the composition and rarity measure by `resolve_settings`, the case override's setter by name), `can_override` from the case's own level
check, the override's added influencers told to a non-Author only by the datasets they read (`as_the_reader_sees`), **`check_influencers`**
(an influencer naming a link type the ontology does not declare refused in words, `InfluencerRefused` → 422 `influencer_refused`), the
override's new version, and the audit row.

**What stands in, at the narrowest seam:** the alert queue's stand-ins for the cases, names and audit (`alert_queue_route.py`), with this
page's cases and readers; the weights file's defaults (one shipped influencer); the ontology (a small synthetic one); and **the influencer
store's storage alone** (`MemoryInfluencers`, a subclass of the real `InfluencerStore` whose `active_for_case` and `settings_for_case` run
as they are, over its `in_force` and `case_override`, held in memory per golden).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import pytest

from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "strength-routes"
CLOCK_MODULES: tuple[str, ...] = (*queue.CLOCK_MODULES, "services.api.strength_influencers")

CASE = "case-strength"
REFUSED_CASE = "case-strength-old"
AUTHOR = "analyst-strength-author"
MANAGER = "analyst-set-manager"
SENT_BACK_WORDS = "Too strong a boost for cash in every case"

_READERS: dict[str, tuple[str, list[str], dict[str, str]]] = {
    "strength-author": (AUTHOR, ["analyst"], {CASE: "author"}),
    "strength-author-2": ("analyst-strength-author-2", ["analyst"], {REFUSED_CASE: "author"}),
    "strength-fresh": ("analyst-strength-fresh", ["analyst"], {CASE: "author"}),
    "strength-viewer": ("analyst-strength-viewer", ["analyst"], {CASE: "viewer"}),
    # A Rule author: no `investigate`.
    "strength-no-right": ("writer-strength", ["rule_author"], {CASE: "author"}),
    "strength-outsider": ("analyst-strength-outsider", ["analyst"], {}),
    # RM4b1: the waiting version's proposer, and others who may decide it; a data engineer, who reads the case and holds no right to the set.
    "set-manager": (MANAGER, ["analyst"], {CASE: "viewer"}),
    "set-checker": ("analyst-set-checker", ["analyst"], {CASE: "viewer"}),
    "set-checker-2": ("analyst-set-checker-2", ["analyst"], {CASE: "viewer"}),
    "set-checker-3": ("analyst-set-checker-3", ["analyst"], {CASE: "viewer"}),
    "strength-engineer": ("engineer-strength", ["data_engineer"], {CASE: "author"}),
    # RM4b2: holders who propose a new version (the second where one is already waiting); one whose ontology lacks a type; the case's
    # Authors who add one to the case (the second to the case whose override names a link type no longer declared).
    "set-proposer": ("analyst-set-proposer", ["analyst"], {CASE: "viewer"}),
    "set-proposer-2": ("analyst-set-proposer-2", ["analyst"], {CASE: "viewer"}),
    "set-proposer-3": ("analyst-set-proposer-3", ["analyst"], {CASE: "viewer"}),
    "set-narrow": ("analyst-set-narrow", ["analyst"], {CASE: "viewer"}),
    "strength-adder": ("analyst-strength-adder", ["analyst"], {CASE: "author"}),
    "strength-adder-old": ("analyst-strength-adder-old", ["analyst"], {REFUSED_CASE: "author"}),
}
_PEOPLE = {AUTHOR: "Avery Author", MANAGER: "Morgan Manager", "analyst-set-approver": "Quinn Approver"}


def _path(case: str = CASE) -> str:
    return f"/v1/investigations/{case}/strength-influencers"


READ = Ask(path=_path())
#: RM4b1: the page's other reads: the person's rights (to draw the installation set's section for a holder of
#: `manage_strength_influencers` alone), who they are (to draw no decision for a version's own proposer), and the set's history.
RIGHTS = Ask(path="/v1/me/rights")
ME = Ask(path="/v1/me")
HISTORY = Ask(path="/v1/strength-influencers")
#: RM4b2: the form's reads: the ontology's closed choices (`get_ontology_route`), and the reader's own cases with the datasets each reads
#: (`list_investigations`), for a dataset trigger's choices.
ONTOLOGY = Ask(path="/v1/ontology")
LISTING = Ask(path="/v1/investigations")


def page(case: str = CASE, manages: bool = True) -> list[Ask]:
    first = Ask(path=_path(case))
    return [first, RIGHTS, ME, HISTORY] if manages else [first, RIGHTS]


def decide(version: int, what: str, words: str | None = None) -> Ask:
    return Ask(path=f"/v1/strength-influencers/{version}/{what}", method="POST", json=None if words is None else {"words": words})


def _influencer(id_: str, label: str, link_types: list[str], change: str, size: float, **more: Any) -> dict[str, Any]:
    return {"id": id_, "label": label, "link_types": link_types, "change": change, "size": size, **more}


CASE_FLOOR = _influencer("case-floor", "Known associates", ["KNOWS"], "floor", 0.6)
OLD = _influencer("case-old", "A link type since removed", ["OLD_LINK"], "add", 0.2)


def save(body: dict[str, Any], case: str = CASE) -> Ask:
    return Ask(path=_path(case), method="PUT", json=body)


def propose(influencers: list[dict[str, Any]], words: str = "") -> Ask:
    return Ask(path="/v1/strength-influencers", method="POST", json={"influencers": influencers, "composition": None, "rarity_measure": None,
                                                                      "words": words})  # fmt: skip


def _as_read(influencer: dict[str, Any]) -> dict[str, Any]:
    """An influencer as a read sends it back: every field, the defaults included."""
    return {"trigger": None, "enabled": True, "note": None, **influencer}


#: RM4b2: the influencers the page test writes by form, exactly as the page sends them.
CARD = {"id": "paid-in-cash-or-by-card", "label": "Paid in cash or by card",
        "trigger": {"kind": "record", "entity_type": "Payment", "property": "method", "values": ["cash", "card"]},
        "link_types": ["PAID", "KNOWS"], "change": "add", "size": 0.4, "enabled": True}  # fmt: skip
EXCLUDE = {"id": "calls-in-the-harbour-extract", "label": "Calls in the harbour extract",
           "trigger": {"kind": "dataset", "datasets": ["harbour-extract"]}, "link_types": ["CALLED"], "change": "exclude", "size": 0,
           "enabled": True}  # fmt: skip
CASH = _influencer("inst-cash", "Paid in cash", ["PAID"], "multiply", 1.5)
ADDER_OFF = {"switched_off": ["shipped-calls"], "composition": "client_parity", "words": "Calls mislead here"}


#: The override the page test saves: the installation's cash influencer switched off, the case's own added influencer sent back as read.
SWITCHED = {"added": [{**CASE_FLOOR, "trigger": None, "enabled": True, "note": None}], "switched_off": ["inst-cash"], "composition": None,
            "words": "Cash payments mislead in this case"}  # fmt: skip


def goldens() -> list[Golden]:
    return [
        Golden("strength", "strength-author", [*page(), save(SWITCHED), *page()]),
        Golden("strength", "strength-viewer", [*page(), save(SWITCHED)]),
        # The case whose override names a link type the ontology no longer declares: sent back as read, refused naming it.
        Golden("refused", "strength-author-2", [*page(REFUSED_CASE),
                                                save({"added": [{**OLD, "trigger": None, "enabled": True, "note": None}], "switched_off": [],
                                                      "composition": None, "words": ""}, REFUSED_CASE), *page(REFUSED_CASE)]),
        # No installation version approved yet: the shipped defaults in force.
        Golden("fresh", "strength-fresh", page()),
        # RM4b1: the waiting version approved by another; sent back by another; its proposer's approval refused; a version no longer waiting.
        Golden("set", "set-checker", [*page(), decide(3, "approve"), *page()]),
        Golden("set", "set-checker-2", [*page(), decide(3, "send-back", SENT_BACK_WORDS), *page()]),
        Golden("set", "set-manager", [*page(), decide(3, "approve"), *page()]),
        Golden("set", "set-checker-3", [*page(), decide(2, "approve"), *page()]),
        Golden("set", "strength-engineer", [*page(manages=False), HISTORY, decide(3, "approve")]),
        # RM4b2: an influencer written by form, proposed in a new version, or added to the case by its Author.
        Golden("propose", "set-proposer", [HISTORY, ONTOLOGY, LISTING, *page(),
                                           propose([_as_read(CASH), CARD], "Card payments weigh more"), *page()]),
        Golden("set", "set-proposer-2", [HISTORY, ONTOLOGY, propose([_as_read(CASH), CARD]), *page()]),
        Golden("propose", "set-proposer-3", [HISTORY, ONTOLOGY, LISTING, *page(), propose([_as_read(CASH), EXCLUDE]), *page()]),
        Golden("narrow", "set-narrow", [HISTORY, ONTOLOGY]),
        Golden("adder", "strength-adder", [*page(), ONTOLOGY, LISTING, save({"added": [_as_read(CASE_FLOOR), CARD], **ADDER_OFF}), *page()]),
        Golden("refused", "strength-adder-old", [*page(REFUSED_CASE), ONTOLOGY,
                                                 save({"added": [_as_read(OLD), CARD], "switched_off": [], "composition": None, "words": ""},
                                                      REFUSED_CASE), *page(REFUSED_CASE), ONTOLOGY]),
        Golden("refused", "strength-no-right", [READ]),
        Golden("refused", "strength-outsider", [READ, Ask(path=_path("no-such-case"))]),
    ]  # fmt: skip


# ------------------------------------------------------------------------------------------------ the world


def _ontology(world: str = "") -> Any:
    """A small synthetic ontology: three kinds of record (a Payment's method an enumeration) and three link types. In the world "narrow"
    it lacks Vehicle, as a deployment whose ontology does not declare it (RM4b2's access case for the ontology read)."""
    from schemas.domain import EdgeTypeDef, EntityTypeDef, OntologySchema, PropertyDef

    def kind(name: str, pole: str, *properties: PropertyDef) -> EntityTypeDef:
        return EntityTypeDef(name=name, pole_class=pole, channel="cat-1", shape="circle", properties=list(properties))

    kinds = [
        kind("Person", "person", PropertyDef(name="name", type="string")),
        kind("Payment", "event", PropertyDef(name="method", type="enum", values=["cash", "card", "transfer"]), PropertyDef(name="amount", type="float")),
        kind("Vehicle", "object", PropertyDef(name="colour", type="string")),
    ]
    return OntologySchema(version=1, entity_types=[k for k in kinds if not (world == "narrow" and k.name == "Vehicle")], edge_types=[
        EdgeTypeDef(name=n, **{"from": ["Person"], "to": ["Person"]}, basis="direct") for n in ("PAID", "KNOWS", "CALLED")
    ])  # fmt: skip


def _defaults() -> Any:
    from ontology.influencers import StrengthDefaults
    from schemas.strength import StrengthInfluencer

    shipped = StrengthInfluencer(id="shipped-calls", label="Calls between them", link_types=["CALLED"], change="add", size=0.135)
    return StrengthDefaults(influencers=(shipped,), rarity_exclude_types=())


def _ontology_of(world: str) -> Any:
    """The world's ontology as a dependency with no parameter (a parameter would be read as the request's query)."""

    def provide() -> Any:
        return _ontology(world)

    return provide


@dataclass
class _Held:
    installation: Any = None
    cases: dict[str, list[Any]] = field(default_factory=dict)


def _store(with_installation: bool, world: str = "") -> Any:
    from schemas.strength import CaseInfluencersInput, StrengthInfluencer
    from services.api.strength_influencers import CaseOverride, InfluencerStore, InstallationSet

    class MemoryInfluencers(InfluencerStore):
        """The real store with its storage in memory: its resolution (`active_for_case`, `settings_for_case`) runs as it is."""

        def __init__(self) -> None:
            self.held = _Held()
            self.versions: list[Any] = []
            if with_installation:
                from schemas.strength import InfluencerSetVersion

                cash = StrengthInfluencer(id="inst-cash", label="Paid in cash", link_types=["PAID"], change="multiply", size=1.5)
                more = StrengthInfluencer(id="inst-cash", label="Paid in cash", link_types=["PAID"], change="multiply", size=2.0)
                at = datetime(2026, 11, 15, 9, 0, tzinfo=UTC)
                self.versions = [
                    InfluencerSetVersion(version=1, influencers=[cash], status="sent_back", proposed_by=MANAGER, proposed_at=at,
                                         words="A first try", decided_by="analyst-set-approver", decided_at=at, decision_words="Not yet"),
                    InfluencerSetVersion(version=2, influencers=[cash], status="approved", proposed_by=MANAGER, proposed_at=at,
                                         words="Cash payments weigh more", decided_by="analyst-set-approver", decided_at=at),
                    InfluencerSetVersion(version=3, influencers=[more], status="pending", proposed_by=MANAGER, proposed_at=at,
                                         words="Cash payments weigh more still"),
                ]  # fmt: skip
                if world == "propose":
                    # RM4b2: no version waiting, so a new one may be proposed.
                    self.versions = self.versions[:2]
            made = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)
            own = CaseInfluencersInput(added=[StrengthInfluencer(**CASE_FLOOR)], **(ADDER_OFF if world == "adder" else {}))
            self.held.cases[CASE] = [CaseOverride(version=1, override=own, set_by=AUTHOR, set_at=made)]
            self.held.cases[REFUSED_CASE] = [CaseOverride(version=1, override=CaseInfluencersInput(added=[StrengthInfluencer(**OLD)]),
                                                          set_by=AUTHOR, set_at=made)]  # fmt: skip

        async def in_force(self) -> Any:
            approved = [v for v in self.versions if v.status == "approved"]
            if not approved:
                return None
            latest = max(approved, key=lambda v: v.version)
            return InstallationSet(version=latest.version, influencers=list(latest.influencers), composition=latest.composition,
                                   rarity_measure=latest.rarity_measure)  # fmt: skip

        def _marked(self) -> list[Any]:
            approved = [v.version for v in self.versions if v.status == "approved"]
            top = max(approved) if approved else None
            return [v.model_copy(update={"in_force": v.version == top}) for v in sorted(self.versions, key=lambda v: v.version, reverse=True)]

        async def history(self, defaults: Any, file_defaults: Any = None) -> Any:
            from schemas.strength import InfluencerSetHistory

            history = InfluencerSetHistory(versions=self._marked(), defaults=list(defaults))
            if file_defaults is not None:
                history.default_composition = file_defaults.composition
                history.default_rarity_measure = file_defaults.rarity_measure
            return history

        async def propose(self, influencers: Any, words: str, principal: Any, *, composition: Any = None, rarity_measure: Any = None) -> Any:
            """The real store's `propose`, refusal included: one version waiting at a time."""
            from schemas.strength import InfluencerSetVersion
            from services.api.strength_influencers import InfluencerChangeRefused

            waiting = next((v.version for v in self.versions if v.status == "pending"), None)
            if waiting is not None:
                raise InfluencerChangeRefused(
                    f"version {waiting} is already waiting for a second person's approval; approve it or send it back first"
                )
            made = InfluencerSetVersion(version=max((v.version for v in self.versions), default=0) + 1, influencers=list(influencers),
                                        composition=composition, rarity_measure=rarity_measure, status="pending", proposed_by=principal.id,
                                        proposed_at=datetime(2026, 11, 23, 9, 0, tzinfo=UTC), words=words)  # fmt: skip
            self.versions = [*self.versions, made]
            return made

        async def approve(self, version: int, principal: Any) -> Any:
            from services.api.strength_influencers import InfluencerChangeRefused, OwnInfluencerChangeRefused

            found = next((v for v in self.versions if v.version == version), None)
            if found is None or found.status != "pending":
                raise InfluencerChangeRefused(f"version {version} is not waiting for approval")
            if found.proposed_by == principal.id:
                raise OwnInfluencerChangeRefused("you proposed this version; a second person with the right must approve it")
            at = datetime(2026, 11, 23, 9, 0, tzinfo=UTC)
            self.versions = [v.model_copy(update={"status": "approved", "decided_by": principal.id, "decided_at": at}) if v.version == version
                             else v for v in self.versions]  # fmt: skip
            return next(v for v in self._marked() if v.version == version)

        async def send_back(self, version: int, words: str, principal: Any) -> Any:
            from services.api.strength_influencers import InfluencerChangeRefused

            found = next((v for v in self.versions if v.version == version), None)
            if found is None or found.status != "pending":
                raise InfluencerChangeRefused(f"version {version} is not waiting for approval")
            at = datetime(2026, 11, 23, 9, 0, tzinfo=UTC)
            self.versions = [v.model_copy(update={"status": "sent_back", "decided_by": principal.id, "decided_at": at, "decision_words": words})
                             if v.version == version else v for v in self.versions]  # fmt: skip
            return next(v for v in self._marked() if v.version == version)

        async def case_override(self, investigation_id: str) -> Any:
            versions = self.held.cases.get(investigation_id, [])
            return versions[-1] if versions else None

        async def set_case(self, investigation_id: str, override: Any, principal: Any) -> Any:
            versions = self.held.cases.setdefault(investigation_id, [])
            made = CaseOverride(version=len(versions) + 1, override=override, set_by=principal.id, set_at=datetime(2026, 11, 23, 9, 0, tzinfo=UTC))
            versions.append(made)
            return made

    return MemoryInfluencers()


class Datasets(queue.CaseDatasets):
    """The dataset store, each case reading its own: the older case a ledger extract, which a reader of the first case does not read."""

    async def of_case(self, investigation_id: str, principal: Any) -> list[Any]:
        from types import SimpleNamespace

        if investigation_id == REFUSED_CASE:
            return [SimpleNamespace(id="ledger-extract", name="Ledger extract (synthetic)")]
        return await super().of_case(investigation_id, principal)


class Names(queue.Names):
    async def display_names(self, ids: Any) -> dict[str, str]:
        ids = list(ids)
        return {**await super().display_names(ids), **{i: _PEOPLE[i] for i in ids if i in _PEOPLE}}


# ------------------------------------------------------------------------------------------------ the run


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from schemas.domain import Principal
    from services.api.app import get_datasets, get_ontology, get_principal_names, get_strength_defaults, get_strength_influencers

    monkeypatch.setitem(queue.CASES, "strength", (CASE, "Strength"))
    monkeypatch.setitem(queue.CASES, "strength-old", (REFUSED_CASE, "Strength, an older override"))
    for name, (id_, roles, levels) in _READERS.items():
        monkeypatch.setitem(queue.READERS, name, queue.Reader(Principal(id=id_, clearance="OFFICIAL", org_unit="unit-1", roles=roles), levels))
    out: dict[str, Any] = {}
    for golden in chosen:
        extra = {get_strength_influencers: queue._the(_store(golden.world != "fresh", golden.world)), get_strength_defaults: queue._the(_defaults()),
                 get_ontology: _ontology_of(golden.world), get_principal_names: Names, get_datasets: Datasets}  # fmt: skip
        out.update(queue.answer([golden], monkeypatch, ROUTE_ID, extra=extra))
    return out
