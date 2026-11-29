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
        Golden("set", "strength-engineer", [*page(manages=False), decide(3, "approve")]),
        Golden("refused", "strength-no-right", [READ]),
        Golden("refused", "strength-outsider", [READ, Ask(path=_path("no-such-case"))]),
    ]  # fmt: skip


# ------------------------------------------------------------------------------------------------ the world


def _ontology() -> Any:
    from schemas.domain import EdgeTypeDef, OntologySchema

    return OntologySchema(version=1, entity_types=[], edge_types=[
        EdgeTypeDef(name=n, **{"from": ["Person"], "to": ["Person"]}, basis="direct") for n in ("PAID", "KNOWS", "CALLED")
    ])  # fmt: skip


def _defaults() -> Any:
    from ontology.influencers import StrengthDefaults
    from schemas.strength import StrengthInfluencer

    shipped = StrengthInfluencer(id="shipped-calls", label="Calls between them", link_types=["CALLED"], change="add", size=0.135)
    return StrengthDefaults(influencers=(shipped,), rarity_exclude_types=())


@dataclass
class _Held:
    installation: Any = None
    cases: dict[str, list[Any]] = field(default_factory=dict)


def _store(with_installation: bool) -> Any:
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
            made = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)
            self.held.cases[CASE] = [CaseOverride(version=1, override=CaseInfluencersInput(added=[StrengthInfluencer(**CASE_FLOOR)]),
                                                  set_by=AUTHOR, set_at=made)]  # fmt: skip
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


class Names(queue.Names):
    async def display_names(self, ids: Any) -> dict[str, str]:
        ids = list(ids)
        return {**await super().display_names(ids), **{i: _PEOPLE[i] for i in ids if i in _PEOPLE}}


# ------------------------------------------------------------------------------------------------ the run


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from schemas.domain import Principal
    from services.api.app import get_ontology, get_principal_names, get_strength_defaults, get_strength_influencers

    monkeypatch.setitem(queue.CASES, "strength", (CASE, "Strength"))
    monkeypatch.setitem(queue.CASES, "strength-old", (REFUSED_CASE, "Strength, an older override"))
    for name, (id_, roles, levels) in _READERS.items():
        monkeypatch.setitem(queue.READERS, name, queue.Reader(Principal(id=id_, clearance="OFFICIAL", org_unit="unit-1", roles=roles), levels))
    out: dict[str, Any] = {}
    for golden in chosen:
        extra = {get_strength_influencers: queue._the(_store(golden.world != "fresh")), get_strength_defaults: queue._the(_defaults()),
                 get_ontology: _ontology, get_principal_names: Names}  # fmt: skip
        out.update(queue.answer([golden], monkeypatch, ROUTE_ID, extra=extra))
    return out
