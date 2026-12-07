"""The source governance edit judges the marking it is asked to set (SE2, C187; ADR-140 Amendment 19).

The default-marking route refuses a marking above the editor's clearance, above the deployment's
highest marking, or below the source's own; the governance edit wrote `handling` as given. What a
mistake would do, and the case that catches it, through the real app and the request body the
route receives (`SourceGovernanceInput`):

- an editor marking a source above what they may read
  (`test_a_marking_the_governance_edit_may_not_set_is_refused_in_words_and_nothing_is_written`,
  "above-the-editor");
- a source marked above what the deployment may hold (the same case, "above-the-ceiling");
- a source's marking lowered by an edit ("below-the-source");
- the check refusing what it should accept: a raise within clearance and ceiling, an edit that
  changes no marking (even where the source's marking is now above the ceiling), no ceiling set,
  a marking outside the scheme (refused, failing closed) — each its own case below;
- the default-marking route changing with the shared check
  (`test_the_default_marking_route_refuses_and_accepts_as_before`);
- ADR-140 Amendment 28 (as corrected by the conductor's C-2237: a code is judged as reading judges
  it): a restricted code the editor may not receive
  (`test_a_restricted_code_the_editor_may_not_receive_is_refused_in_words_and_nothing_is_written`),
  one they receive but for another unit's rows
  (`test_a_restricted_code_for_another_units_rows_is_refused`), a code the scheme does not hold
  (`test_a_code_the_scheme_does_not_hold_is_refused`); and the check refusing what it should
  accept: a restricted code the editor receives, in their own unit
  (`test_a_restricted_code_the_editor_may_receive_is_accepted`), an open code from an editor who
  receives none (`test_an_open_code_is_accepted_from_an_editor_who_receives_no_code`), an edit
  that keeps the source's code (`test_an_edit_that_keeps_the_handling_code_is_not_newly_refused`),
  a registration with an open code by a registrant who receives none
  (`test_a_registrant_who_receives_no_code_registers_a_p_source`).

Refused means 422 `governance_marking_refused` with the `problems` in words, and the store, the
flags, the following drafts and the audit trail untouched.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import app
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.sources import InMemorySourceStore

from ontology.handling import load_uk_le_scheme
from schemas.domain import Principal

HANDLING = {
    "classification": "OFFICIAL",
    "handling_code": "P",
    "originator": "unit-1",
    "owning_unit": "unit-1",
}
PEOPLE = {
    "engineer": Principal(id="eng-1", clearance="SECRET", org_unit="unit-1", roles=["data_engineer"]),
    # Below the SECRET a source may be marked: they may not mark one above their own clearance.
    "junior": Principal(id="jun-1", clearance="OFFICIAL", org_unit="unit-1", roles=["data_engineer"]),
    # ADR-140 Amendment 28: an engineer who may receive the restricted code R. The engineer and the
    # junior receive no code at all, and may still read, and so declare, the open codes P and C.
    "coded": Principal(
        id="cod-1", clearance="SECRET", org_unit="unit-1", roles=["data_engineer"],
        receivable_handling_codes=["R"],
    ),
}
CASES = {"eng-1": {"case-a": ["ds-a"]}, "jun-1": {"case-j": ["ds-a"]}, "cod-1": {"case-c": ["ds-a"]}}
CEILING_ENV = "OSPREY_HIGHEST_MARKING"


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]


class _Cases:
    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return [(SimpleNamespace(id=c), "editor") for c in CASES[principal.id]]


class _Recipes:
    """Records what a governance edit does to the pipelines reading the source."""

    def __init__(self) -> None:
        self.flagged: list[tuple[str, str, str]] = []
        self.followed: list[tuple[str, str, str]] = []

    async def flag_for_source(self, dataset_id: str, location: str, reason: str) -> list[str]:
        self.flagged.append((dataset_id, location, reason))
        return ["PIN calls"]

    async def using_source(self, dataset_id: str, location: str) -> list[Any]:
        return []

    async def follow_source(
        self, dataset_id: str, location: str, handling: dict[str, Any], legal_basis: str | None
    ) -> list[str]:
        self.followed.append((dataset_id, location, handling.get("classification")))
        return ["Draft reading it"]


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.entries.append(kwargs)


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[SimpleNamespace]:
    root = tmp_path / "ingest"
    (root / "uploaded" / "ds-a").mkdir(parents=True)
    (root / "uploaded" / "ds-a" / "cells.csv").write_text("prisoner,cell\nSYN-1,A1\n")
    monkeypatch.setenv("OSPREY_INGEST_ROOT", str(root))
    monkeypatch.delenv(CEILING_ENV, raising=False)
    datasets = InMemoryDatasetStore()
    datasets.add(
        Dataset(
            id="ds-a",
            name="ds-a",
            owning_unit="unit-1",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
            created_by="s",
        )
    )
    for person in CASES.values():
        for case, reads in person.items():
            datasets.cases[case] = reads
    recipes, audit, sources = _Recipes(), _Audit(), InMemorySourceStore()
    state = {
        "principal_resolver": _Resolver(), "investigations": _Cases(), "datasets": datasets,
        "sources": sources, "studio_recipes": recipes, "audit": audit,
        "handling_scheme": load_uk_le_scheme(),
    }  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    yield SimpleNamespace(
        client=TestClient(app), root=root, recipes=recipes, audit=audit, sources=sources
    )


def _as(person: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {person}"}


def _register(
    world: SimpleNamespace, marking: str | None = "OFFICIAL", file: str = "cells.csv"
) -> dict[str, Any]:
    """Register a source; `marking` None registers it unmarked (no classification in its handling)."""
    (world.root / "uploaded" / "ds-a" / file).write_text("a\n1\n")
    response = world.client.post(
        "/v1/datasets/ds-a/sources",
        json={
            "connection_id": "files",
            "name": "Cell stays",
            "location": str(world.root / "uploaded" / "ds-a" / file),
            "handling": (
                {k: v for k, v in HANDLING.items() if k != "classification"}
                if marking is None
                else HANDLING | {"classification": marking}
            ),
            "legal_basis": "Synthetic demonstration",
        },
        headers=_as("engineer"),
    )
    assert response.status_code == 201, response.text
    return response.json()


def _edit(world: SimpleNamespace, source_id: str, handling: dict[str, Any], who: str = "engineer") -> Any:
    """The request body the route receives: a `SourceGovernanceInput`, through the app."""
    return world.client.patch(
        f"/v1/datasets/ds-a/sources/{source_id}/governance",
        json={"handling": handling, "legal_basis": "Synthetic demonstration"},
        headers=_as(who),
    )


def _nothing_else_happened(world: SimpleNamespace) -> None:
    assert world.recipes.flagged == [] and world.recipes.followed == []
    assert [e for e in world.audit.entries if e["action"] == "edit_dataset_source_governance"] == []


@pytest.mark.parametrize(
    ("who", "source_marking", "new_marking", "ceiling", "words"),
    [
        (
            "junior", "OFFICIAL", "SECRET", None,
            "the marking is above your clearance: a source's rows are never marked higher than "
            "the person declaring it may read",
        ),
        (
            "engineer", "OFFICIAL", "SECRET", "OFFICIAL",
            "the marking is above this deployment's highest marking, OFFICIAL",
        ),
        (
            "engineer", "SECRET", "OFFICIAL", None,
            "the marking is below the source's current marking, SECRET: an edit never lowers a "
            "marking",
        ),
    ],
    ids=["above-the-editor", "above-the-ceiling", "below-the-source"],
)  # fmt: skip
def test_a_marking_the_governance_edit_may_not_set_is_refused_in_words_and_nothing_is_written(
    world: SimpleNamespace,
    monkeypatch: pytest.MonkeyPatch,
    who: str,
    source_marking: str,
    new_marking: str,
    ceiling: str | None,
    words: str,
) -> None:
    if ceiling is not None:
        monkeypatch.setenv(CEILING_ENV, ceiling)
    made = _register(world, source_marking)
    before = world.sources._sources[made["id"]]
    response = _edit(world, made["id"], HANDLING | {"classification": new_marking}, who=who)
    assert response.status_code == 422, response.text
    assert response.json()["error"] == "governance_marking_refused"
    problems = response.json()["problems"]
    # The whole sentence, so the wording the brief names ("never lowers") is pinned, not a part of it.
    assert problems == [words], problems
    assert world.sources._sources[made["id"]] == before
    _nothing_else_happened(world)
    # The words name no data: not the source, its location or the marking asked for beyond the scheme.
    assert made["location"] not in response.text and "Cell stays" not in response.text


@pytest.mark.parametrize(
    "without", [None, "absent"], ids=["null", "left-out"]
)
def test_an_edit_that_carries_no_marking_does_not_erase_the_sources(
    world: SimpleNamespace, without: str | None
) -> None:
    """The handling an edit sends replaces the source's whole handling, so one with no
    classification would leave a SECRET source unmarked: a lowering, refused as one."""
    made = _register(world, "SECRET")
    before = world.sources._sources[made["id"]]
    handling = {k: v for k, v in HANDLING.items() if k != "classification"}
    if without is None:
        handling["classification"] = None  # type: ignore[assignment]
    response = _edit(world, made["id"], handling)
    assert response.status_code == 422, response.text
    assert response.json()["error"] == "governance_marking_refused"
    assert response.json()["problems"] == [
        "the marking is left out, which is below the source's current marking, SECRET: an edit "
        "never lowers a marking"
    ]
    assert world.sources._sources[made["id"]] == before
    assert world.sources._sources[made["id"]].handling["classification"] == "SECRET"
    _nothing_else_happened(world)


def test_every_problem_is_told_at_once(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    """Above both the editor's clearance and the ceiling: two sentences, not the first alone."""
    monkeypatch.setenv(CEILING_ENV, "OFFICIAL")
    made = _register(world)
    response = _edit(world, made["id"], HANDLING | {"classification": "SECRET"}, who="junior")
    assert response.status_code == 422, response.text
    problems = response.json()["problems"]
    assert any("above your clearance" in p for p in problems)
    assert any("highest marking, OFFICIAL" in p for p in problems)
    assert world.sources._sources[made["id"]].version == 1


def test_a_marking_outside_the_scheme_is_refused_and_nothing_is_written(
    world: SimpleNamespace,
) -> None:
    made = _register(world)
    response = _edit(world, made["id"], HANDLING | {"classification": "TOP-SECRET-ISH"})
    assert response.status_code == 422, response.text
    assert response.json()["error"] == "governance_marking_refused"
    assert any("is not a classification of the" in p for p in response.json()["problems"])
    assert world.sources._sources[made["id"]].version == 1
    _nothing_else_happened(world)


# --- Controls (rule 15): what the check must still accept --------------------------------------


@pytest.mark.parametrize("new_marking", ["SECRET", "OFFICIAL-SENSITIVE"], ids=["secret", "between"])
def test_a_raise_within_the_clearance_and_the_ceiling_is_accepted(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, new_marking: str
) -> None:
    monkeypatch.setenv(CEILING_ENV, "SECRET")
    made = _register(world)
    response = _edit(world, made["id"], HANDLING | {"classification": new_marking})
    assert response.status_code == 200, response.text
    assert response.json()["source"]["handling"]["classification"] == new_marking
    assert world.sources._sources[made["id"]].version == 2
    assert world.recipes.followed == [("ds-a", made["location"], new_marking)]


def test_the_same_marking_is_accepted_and_other_declarations_change(world: SimpleNamespace) -> None:
    made = _register(world)
    response = _edit(world, made["id"], HANDLING | {"handling_code": "C"})
    assert response.status_code == 200, response.text
    assert world.sources._sources[made["id"]].handling["handling_code"] == "C"


def test_an_edit_that_changes_no_marking_is_not_newly_refused(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A source marked SECRET, the deployment's ceiling later set to OFFICIAL, an editor below
    SECRET changing the handling code alone: the marking is not the edit's, so it is not judged."""
    made = _register(world, "SECRET")
    monkeypatch.setenv(CEILING_ENV, "OFFICIAL")
    response = _edit(
        world, made["id"], HANDLING | {"classification": "SECRET", "handling_code": "C"}, who="junior"
    )
    assert response.status_code == 200, response.text
    assert world.sources._sources[made["id"]].handling["handling_code"] == "C"
    assert world.sources._sources[made["id"]].handling["classification"] == "SECRET"


@pytest.mark.parametrize("without", [None, "absent"], ids=["null", "left-out"])
def test_an_edit_that_carries_no_marking_is_accepted_on_an_unmarked_source(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, without: str | None
) -> None:
    """An unmarked source (registering needs no classification) edited with no marking: the
    marking is unchanged (none to none), so it is not a lowering and is not newly refused, by
    anyone and under any ceiling. Without this, a swap of the two early returns in the check
    would refuse every edit of an unmarked source as "below ... None"."""
    monkeypatch.setenv(CEILING_ENV, "OFFICIAL")
    made = _register(world, None)
    assert world.sources._sources[made["id"]].handling.get("classification") is None
    handling = {k: v for k, v in HANDLING.items() if k != "classification"} | {"handling_code": "C"}
    if without is None:
        handling["classification"] = None  # type: ignore[assignment]
    for who in ("engineer", "junior"):
        response = _edit(world, made["id"], handling, who=who)
        assert response.status_code == 200, response.text
    assert world.sources._sources[made["id"]].handling["handling_code"] == "C"
    assert world.sources._sources[made["id"]].handling.get("classification") is None


def test_an_unmarked_source_may_be_given_a_marking_within_the_clearance_and_ceiling(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The other side of the same boundary: from no marking, a raise is judged as any raise is."""
    monkeypatch.setenv(CEILING_ENV, "OFFICIAL")
    made = _register(world, None)
    over_ceiling = _edit(world, made["id"], HANDLING | {"classification": "SECRET"})
    assert over_ceiling.status_code == 422, over_ceiling.text
    assert "highest marking, OFFICIAL" in over_ceiling.text
    above_editor = _edit(world, made["id"], HANDLING | {"classification": "OFFICIAL-SENSITIVE"}, who="junior")
    assert above_editor.status_code == 422 and "above your clearance" in above_editor.text
    assert world.sources._sources[made["id"]].version == 1
    ok = _edit(world, made["id"], HANDLING | {"classification": "OFFICIAL"})
    assert ok.status_code == 200, ok.text
    assert world.sources._sources[made["id"]].handling["classification"] == "OFFICIAL"


def test_with_no_ceiling_only_the_clearance_and_the_source_are_judged(
    world: SimpleNamespace,
) -> None:
    made = _register(world)
    assert _edit(world, made["id"], HANDLING | {"classification": "SECRET"}).status_code == 200
    # Still refused without a ceiling: below the source, and above the editor.
    low = _edit(world, made["id"], HANDLING | {"classification": "OFFICIAL"})
    assert low.status_code == 422 and "below the source's current marking" in low.text
    other = _register(world, file="more.csv")
    high = _edit(world, other["id"], HANDLING | {"classification": "SECRET"}, who="junior")
    assert high.status_code == 422 and "above your clearance" in high.text
    assert "highest marking" not in high.text


def test_the_default_marking_route_refuses_and_accepts_as_before(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The shared check keeps the default-marking route's words and its error code."""
    monkeypatch.setitem(
        PEOPLE, "approver",
        Principal(id="apr-1", clearance="SECRET", org_unit="unit-1",
                  roles=["data_engineer", "source_approver"]),
    )  # fmt: skip
    monkeypatch.setitem(CASES, "apr-1", {"case-a": ["ds-a"]})
    monkeypatch.setenv(CEILING_ENV, "OFFICIAL")
    made = _register(world)

    def put(marking: str) -> Any:
        return world.client.put(
            f"/v1/datasets/ds-a/sources/{made['id']}/default-marking",
            json={"default_marking": marking},
            headers=_as("approver"),
        )

    refused = put("SECRET")
    assert refused.status_code == 422, refused.text
    assert refused.json() == {
        "error": "default_marking_refused",
        "problems": ["the default marking is above this deployment's highest marking, OFFICIAL"],
    }
    assert put("OFFICIAL").status_code == 200
    assert world.sources._sources[made["id"]].default_marking == "OFFICIAL"


def test_the_default_marking_routes_other_sentences_are_word_for_word_as_before(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The shared check builds the default route's clearance and "never lowers" sentences from
    parameters; they are pinned whole, as the ceiling's is above, so a change to either shows."""
    monkeypatch.setitem(
        PEOPLE, "junior-approver",
        Principal(id="jap-1", clearance="OFFICIAL", org_unit="unit-1",
                  roles=["data_engineer", "source_approver"]),
    )  # fmt: skip
    monkeypatch.setitem(
        PEOPLE, "approver",
        Principal(id="apr-1", clearance="SECRET", org_unit="unit-1",
                  roles=["data_engineer", "source_approver"]),
    )  # fmt: skip
    monkeypatch.setitem(CASES, "jap-1", {"case-a": ["ds-a"]})
    monkeypatch.setitem(CASES, "apr-1", {"case-a": ["ds-a"]})
    official = _register(world)
    secret = _register(world, "SECRET", file="more.csv")

    def put(source: dict[str, Any], marking: str, who: str) -> Any:
        return world.client.put(
            f"/v1/datasets/ds-a/sources/{source['id']}/default-marking",
            json={"default_marking": marking},
            headers=_as(who),
        )

    above = put(official, "SECRET", "junior-approver")
    assert above.status_code == 422, above.text
    assert above.json() == {
        "error": "default_marking_refused",
        "problems": [
            "the default marking is above your clearance: a source's rows are never marked "
            "higher than the person declaring it may read"
        ],
    }
    below = put(secret, "OFFICIAL", "approver")
    assert below.status_code == 422, below.text
    assert below.json() == {
        "error": "default_marking_refused",
        "problems": [
            "the default marking is below the source's own marking, SECRET: a default never "
            "lowers a marking"
        ],
    }


# --- Two edits at once (round 4): the marking judged is the one the write replaces ---------------


class _Racing(InMemorySourceStore):
    """A source store in which another editor's edit lands between the route's read of the source
    and its write (the real call site: the route reads, judges, then writes; the Postgres store's
    UPDATE runs on a later connection). `races` is called with the source the route has just read,
    and returns the source as the other editor leaves it, once per route read, for as many reads
    as it answers; the route's own read is the one `get` makes on the route's behalf (the first
    `get` of each attempt), since `edit_governance` reads again inside."""

    def __init__(self, races: list[dict[str, Any]]) -> None:
        super().__init__()
        self.races = races
        self.reads = 0
        self.in_write = False

    async def get(self, dataset_id: str, source_id: str) -> Any:
        found = await super().get(dataset_id, source_id)
        if not self.in_write and self.races:
            self.reads += 1
            self._sources[source_id] = found.model_copy(
                update={"handling": self.races.pop(0), "version": found.version + 1}
            )
        return found

    async def edit_governance(self, *args: Any, **kwargs: Any) -> Any:
        self.in_write = True
        try:
            return await super().edit_governance(*args, **kwargs)
        finally:
            self.in_write = False


def _racing(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, races: list[dict[str, Any]]) -> _Racing:
    racing = _Racing(races)
    racing._connections = world.sources._connections
    monkeypatch.setattr(app.state, "sources", racing, raising=False)
    return racing


def test_an_edit_never_lowers_the_marking_another_edit_raised_at_the_same_time(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The source is OFFICIAL. Editor B changes the handling code and leaves the marking (not
    judged, by the check, against the OFFICIAL it read); editor A's raise to SECRET lands first.
    B's write would put OFFICIAL back, below the marking of a moment earlier. It is judged against
    the marking the write replaces: refused as a lowering, the source still SECRET."""
    made = _register(world)
    racing = _racing(world, monkeypatch, [HANDLING | {"classification": "SECRET"}])
    # `_racing` made a new store: register the source in it, as the route will read it.
    racing._sources[made["id"]] = world.sources._sources[made["id"]]
    response = _edit(world, made["id"], HANDLING | {"handling_code": "C"})
    assert racing.reads == 1
    assert response.status_code == 422, response.text
    assert response.json()["error"] == "governance_marking_refused"
    assert response.json()["problems"] == [
        "the marking is below the source's current marking, SECRET: an edit never lowers a marking"
    ]
    assert racing._sources[made["id"]].handling["classification"] == "SECRET"
    assert racing._sources[made["id"]].handling["handling_code"] == "P"
    _nothing_else_happened(world)


def test_an_edit_judged_against_the_marking_it_replaces_is_audited_from_that_marking(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Control: another editor raised the marking and B raises it too, to the same level: judged
    again against what is now stored it changes no marking, so it is accepted, and the trail's
    `handling_before` is what the write replaced, not the marking B first read."""
    made = _register(world)
    racing = _racing(world, monkeypatch, [HANDLING | {"classification": "OFFICIAL-SENSITIVE"}])
    racing._sources[made["id"]] = world.sources._sources[made["id"]]
    response = _edit(world, made["id"], HANDLING | {"classification": "OFFICIAL-SENSITIVE", "handling_code": "C"})
    assert response.status_code == 200, response.text
    assert racing._sources[made["id"]].handling["classification"] == "OFFICIAL-SENSITIVE"
    assert racing._sources[made["id"]].handling["handling_code"] == "C"
    (entry,) = [e for e in world.audit.entries if e["action"] == "edit_dataset_source_governance"]
    assert entry["resolved_query"]["handling_before"]["classification"] == "OFFICIAL-SENSITIVE"
    assert entry["resolved_query"]["handling_after"]["classification"] == "OFFICIAL-SENSITIVE"


def test_an_unrelated_change_at_the_same_time_does_not_stop_a_good_edit(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Control: another editor changed only the handling code. The marking is as read, so the
    write goes through once, with no refusal."""
    made = _register(world)
    racing = _racing(world, monkeypatch, [HANDLING | {"handling_code": "C"}])
    racing._sources[made["id"]] = world.sources._sources[made["id"]]
    response = _edit(world, made["id"], HANDLING | {"classification": "SECRET"})
    assert response.status_code == 200, response.text
    assert racing._sources[made["id"]].handling["classification"] == "SECRET"


def test_an_edit_that_keeps_losing_the_race_is_told_to_try_again_and_writes_nothing(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The marking moves under every attempt (two editors alternating): the edit is answered 409
    `source_changed`, in words, and nothing of it is written."""
    made = _register(world)
    swing = [HANDLING | {"classification": c} for c in ("OFFICIAL-SENSITIVE", "OFFICIAL") * 3]
    racing = _racing(world, monkeypatch, swing)
    racing._sources[made["id"]] = world.sources._sources[made["id"]]
    response = _edit(world, made["id"], HANDLING | {"classification": "SECRET"})
    assert response.status_code == 409, response.text
    assert response.json()["error"] == "source_changed"
    assert "try again" in response.json()["message"]
    assert racing._sources[made["id"]].handling["classification"] in {"OFFICIAL", "OFFICIAL-SENSITIVE"}
    assert racing._sources[made["id"]].handling["handling_code"] == "P"
    _nothing_else_happened(world)


# --- ADR-140 Amendment 28: a handling code judged as reading judges it --------------------------

RESTRICTED_WORDS = (
    "the handling code R is restricted to those who receive it, in the rows' own unit, and you "
    "may not read rows given it: a source's rows are never given a code the person declaring it "
    "could not read"
)


def test_a_restricted_code_the_editor_may_not_receive_is_refused_in_words_and_nothing_is_written(
    world: SimpleNamespace,
) -> None:
    made = _register(world)
    before = world.sources._sources[made["id"]]
    response = _edit(world, made["id"], HANDLING | {"handling_code": "R"})
    assert response.status_code == 422, response.text
    assert response.json()["error"] == "governance_marking_refused"
    assert response.json()["problems"] == [RESTRICTED_WORDS]
    assert world.sources._sources[made["id"]] == before
    _nothing_else_happened(world)


def test_a_restricted_code_for_another_units_rows_is_refused(world: SimpleNamespace) -> None:
    """The coded engineer receives R, but rows of unit-2 (their owning unit and originator) given R
    are readable only in unit-2: `principal_may_view`'s unit half."""
    made = _register(world)
    before = world.sources._sources[made["id"]]
    away = HANDLING | {"handling_code": "R", "owning_unit": "unit-2", "originator": "unit-2"}
    response = _edit(world, made["id"], away, who="coded")
    assert response.status_code == 422, response.text
    assert response.json()["problems"] == [RESTRICTED_WORDS]
    assert world.sources._sources[made["id"]] == before
    _nothing_else_happened(world)


def test_a_restricted_code_on_rows_a_column_may_put_in_another_unit_is_refused(
    world: SimpleNamespace,
) -> None:
    """The M1 re-check's S1: the static unit is unit-1, but an owning-unit column may put a row in
    any unit of `units`, here unit-2 as well, whose R rows the coded engineer could not read. Every
    unit a cell may name must be theirs; with `units` theirs alone, R is taken."""
    made = _register(world)
    before = world.sources._sources[made["id"]]
    columned = HANDLING | {
        "handling_code": "R",
        "units": ["unit-1", "unit-2"],
        "handling_columns": {"owning_unit": "unit_col"},
    }
    response = _edit(world, made["id"], columned, who="coded")
    assert response.status_code == 422, response.text
    assert response.json()["problems"] == [RESTRICTED_WORDS]
    assert world.sources._sources[made["id"]] == before
    _nothing_else_happened(world)
    own = _edit(world, made["id"], columned | {"units": ["unit-1"]}, who="coded")
    assert own.status_code == 200, own.text


def test_a_code_the_scheme_does_not_hold_is_refused(world: SimpleNamespace) -> None:
    made = _register(world)
    before = world.sources._sources[made["id"]]
    response = _edit(world, made["id"], HANDLING | {"handling_code": "X"})
    assert response.status_code == 422, response.text
    assert response.json()["problems"] == [
        "the handling code X is not one of the uk-le handling scheme's codes"
    ]
    assert world.sources._sources[made["id"]] == before
    _nothing_else_happened(world)


def test_a_restricted_code_the_editor_may_receive_is_accepted(world: SimpleNamespace) -> None:
    made = _register(world)
    response = _edit(world, made["id"], HANDLING | {"handling_code": "R"}, who="coded")
    assert response.status_code == 200, response.text
    assert world.sources._sources[made["id"]].handling["handling_code"] == "R"


@pytest.mark.parametrize("code", ["P", "C"])
def test_an_open_code_is_accepted_from_an_editor_who_receives_no_code(
    world: SimpleNamespace, code: str
) -> None:
    """C-2237: P and C rows are readable by anyone cleared, received or not, so an editor who
    receives no code may declare them."""
    made = _register(world)
    start = "C" if code == "P" else "P"
    world.sources._sources[made["id"]].handling["handling_code"] = start
    response = _edit(world, made["id"], HANDLING | {"handling_code": code}, who="junior")
    assert response.status_code == 200, response.text
    assert world.sources._sources[made["id"]].handling["handling_code"] == code


def test_an_edit_that_keeps_the_handling_code_is_not_newly_refused(world: SimpleNamespace) -> None:
    """The source keeps R, given it by the coded engineer; the engineer, who does not receive R,
    edits its legal basis alone, so the code is not judged again (as a marking left as it is is
    not)."""
    made = _register(world)
    coded = _edit(world, made["id"], HANDLING | {"handling_code": "R"}, who="coded")
    assert coded.status_code == 200
    response = _edit(world, made["id"], HANDLING | {"handling_code": "R"})
    assert response.status_code == 200, response.text


def test_a_kept_restricted_code_moved_to_another_units_rows_is_judged(
    world: SimpleNamespace,
) -> None:
    """The code is kept but its units change: the rows would be readable only in unit-2, so the
    code is judged again, and refused to the coded engineer of unit-1."""
    made = _register(world)
    coded = _edit(world, made["id"], HANDLING | {"handling_code": "R"}, who="coded")
    assert coded.status_code == 200
    before = world.sources._sources[made["id"]]
    away = HANDLING | {"handling_code": "R", "owning_unit": "unit-2", "originator": "unit-2"}
    response = _edit(world, made["id"], away, who="coded")
    assert response.status_code == 422, response.text
    assert response.json()["problems"] == [RESTRICTED_WORDS]
    assert world.sources._sources[made["id"]] == before


@pytest.mark.parametrize("without", [None, "", "absent"], ids=["null", "empty", "left-out"])
def test_an_edit_that_removes_the_handling_code_is_refused_as_a_loosening(
    world: SimpleNamespace, without: str | None
) -> None:
    """The conductor's ruling S-R1 (ADR-140 Amendment 28 decision 2): a source's handling code is
    never removed by an edit, as its marking is never lowered: refused in words, nothing written,
    whoever asks."""
    made = _register(world)
    before = world.sources._sources[made["id"]]
    handling = {k: v for k, v in HANDLING.items() if k != "handling_code"}
    if without != "absent":
        handling["handling_code"] = without  # type: ignore[assignment]
    response = _edit(world, made["id"], handling)
    assert response.status_code == 422, response.text
    assert response.json()["problems"] == [
        "the handling code is left out, which would remove the source's code P: an edit never "
        "removes a handling code"
    ]
    assert world.sources._sources[made["id"]] == before
    _nothing_else_happened(world)


def test_a_registration_with_a_code_the_registrant_may_not_receive_is_refused(
    world: SimpleNamespace,
) -> None:
    """The conductor's ruling Q2 (ADR-140 Amendment 28 decision 4): registering a source judges
    its handling code as an edit does, before anything is read or kept."""
    (world.root / "uploaded" / "ds-a" / "other.csv").write_text("a\n1\n")
    response = world.client.post(
        "/v1/datasets/ds-a/sources",
        json={
            "connection_id": "files",
            "name": "Coded stays",
            "location": str(world.root / "uploaded" / "ds-a" / "other.csv"),
            "handling": HANDLING | {"handling_code": "R"},
            "legal_basis": "Synthetic demonstration",
        },
        headers=_as("engineer"),
    )
    assert response.status_code == 422, response.text
    assert response.json() == {"error": "source_marking_refused", "problems": [RESTRICTED_WORDS]}


def test_a_registrant_who_receives_no_code_registers_a_p_source(world: SimpleNamespace) -> None:
    """C-2237's red: the engineer receives no code at all, and P rows are readable by anyone
    cleared, so registering a P source is accepted."""
    assert PEOPLE["engineer"].receivable_handling_codes == []
    (world.root / "uploaded" / "ds-a" / "open.csv").write_text("a\n1\n")
    response = world.client.post(
        "/v1/datasets/ds-a/sources",
        json={
            "connection_id": "files",
            "name": "Open stays",
            "location": str(world.root / "uploaded" / "ds-a" / "open.csv"),
            "handling": HANDLING,
            "legal_basis": "Synthetic demonstration",
        },
        headers=_as("engineer"),
    )
    assert response.status_code == 201, response.text
    assert response.json()["handling"]["handling_code"] == "P"
