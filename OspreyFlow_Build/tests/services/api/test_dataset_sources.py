"""Registered sources on dataset routes (`06_DECISIONS.md` ADR-140 Amendment 4; redesign phase 3).

The real app and the real `get_principal` run, so the dataset scoping is what is tested, with only
the token resolver and the stores standing in. What a mistake would do, and the case that catches
it:

- the reach kept to a case, when it is the unit's (ADR-140 Amendment 25 draft, decision 1; R90, R102):
  a data engineer with no case, or whose case only reads the dataset, is refused their own unit's
  dataset (`test_a_person_reaches_every_dataset_of_their_unit_with_no_case`);
- a person reaching a dataset not of their unit, a case's analyst layer or a drawn dataset, or none
  at all — each told 404 in the same words (`test_another_units_dataset_and_a_missing_one_answer_alike`,
  `test_a_layer_and_a_drawn_dataset_answer_as_a_missing_one`);
- a source of one dataset read through another's route
  (`test_a_source_is_not_found_through_another_datasets_route`);
- a source registered on a file outside the dataset's files, which would read past the ingest root
  (`test_a_file_outside_the_datasets_files_is_refused_whether_or_not_it_exists`);
- one location registered twice (`test_a_location_is_registered_once_per_dataset`);
- a governance edit that leaves deployed pipelines loading under the old marking, or goes
  unaudited (`test_editing_governance_is_a_new_version_flags_the_pipelines_and_is_audited`);
- a profile stored and shown to another reader (`test_the_profile_is_computed_for_the_reader`), or
  one computed for a cleared reader shown unmasked to a reader below the source's marking
  (`test_the_profile_is_masked_for_a_reader_below_the_sources_marking`);
- the register wizard's file listing reached for another unit's dataset, or listing another
  dataset's files (`test_the_dataset_files_are_listed_only_for_a_reached_dataset_and_only_its_own`);
- a connection named, or the Admin list of connections read, by someone who is not an
  administrator (`test_only_an_administrator_names_a_connection`,
  `test_only_an_administrator_reads_the_admin_list_of_connections`).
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
from services.api.studio_recipes import SOURCE_GOVERNANCE_CHANGED

from ontology.handling import load_uk_le_scheme
from schemas.domain import Principal

HANDLING = {
    "classification": "OFFICIAL",
    "handling_code": "P",
    "originator": "unit-1",
    "owning_unit": "unit-1",
}
#: Each may receive the handling code P that every source here is registered with: ADR-140
#: Amendment 28 judges a registration's code as an edit's (the conductor's ruling Q2).
PEOPLE = {
    name: Principal(id=pid, clearance="SECRET", org_unit=unit, roles=[role], receivable_handling_codes=["P"])
    for name, pid, unit, role in (
        ("engineer", "eng-1", "unit-1", "data_engineer"),
        ("reader", "read-1", "unit-1", "data_engineer"),
        ("stranger", "str-1", "unit-2", "data_engineer"),
        ("admin", "adm-1", "unit-1", "osprey-admin"),
        ("author", "aut-1", "unit-1", "source_author"),
        ("caseless", "nc-1", "unit-1", "data_engineer"),
    )
} | {
    # Below the SECRET a source may be marked: the profile is masked for this reader alone.
    "junior": Principal(
        id="jun-1", clearance="OFFICIAL", org_unit="unit-1", roles=["data_engineer"], receivable_handling_codes=["P"]
    )
}
#: The cases each person holds a level in, by the datasets each reads (its first loads into it).
CASES = {
    "eng-1": {"case-a": ["ds-a"], "case-c": ["ds-c"]},
    "read-1": {"case-r": ["ds-x", "ds-a"]},
    "str-1": {"case-s": ["ds-s"]},
    "adm-1": {},
    "jun-1": {"case-j": ["ds-a"]},
    "aut-1": {"case-n": ["ds-a"]},
    "nc-1": {},
}


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return self.resolve(token)

    def resolve(self, token: str) -> Principal:
        return PEOPLE[token]


class _Cases:
    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return [(SimpleNamespace(id=c), "editor") for c in CASES[principal.id]]


class _Recipes:
    def __init__(self) -> None:
        self.flagged: list[tuple[str, str, str]] = []
        self.followed: list[tuple[str, str, str]] = []
        #: What `using_source` answers: as the real store, every status but a previous version.
        self.readers: list[Any] = []

    async def flag_for_source(self, dataset_id: str, location: str, reason: str) -> list[str]:
        self.flagged.append((dataset_id, location, reason))
        return ["PIN calls"]

    async def using_source(self, dataset_id: str, location: str) -> list[Any]:
        return list(self.readers)

    async def follow_source(
        self, dataset_id: str, location: str, handling: dict[str, Any], legal_basis: str | None
    ) -> list[str]:
        self.followed.append((dataset_id, location, handling["classification"]))
        return ["Draft reading it"]


class _Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.entries.append(kwargs)


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[SimpleNamespace]:
    root = tmp_path / "ingest"
    for dataset in ("ds-a", "ds-c"):
        (root / "uploaded" / dataset).mkdir(parents=True)
    (root / "uploaded" / "ds-a" / "cells.csv").write_text("prisoner,cell\nSYN-1,A1\nSYN-2,A2\n")
    (root / "uploaded" / "ds-c" / "other.csv").write_text("a\n1\n")
    monkeypatch.setenv("OSPREY_INGEST_ROOT", str(root))
    datasets = InMemoryDatasetStore()
    for d, unit, kind in (
        ("ds-a", "unit-1", "source"), ("ds-c", "unit-1", "source"), ("ds-x", "unit-1", "source"),
        ("ds-s", "unit-2", "source"),
        # Of the unit, but never Load data's: a case's own layer, and a drawn dataset.
        ("ds-layer", "unit-1", "analyst_layer"), ("ds-drawn", "unit-1", "drawn"),
    ):  # fmt: skip
        datasets.add(
            Dataset(
                id=d,
                name=d,
                owning_unit=unit,
                created_at=datetime(2026, 1, 1, tzinfo=UTC),
                created_by="s",
                kind=kind,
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


def _register(world: SimpleNamespace, dataset: str = "ds-a", **extra: Any) -> Any:
    body = {
        "connection_id": "files",
        "name": "Cell stays",
        "location": str(world.root / "uploaded" / dataset / "cells.csv"),
        "handling": HANDLING,
        "legal_basis": "Synthetic demonstration",
    } | extra
    return world.client.post(f"/v1/datasets/{dataset}/sources", json=body, headers=_as("engineer"))


def test_a_person_reaches_a_dataset_one_of_their_cases_loads_into(world: SimpleNamespace) -> None:
    response = world.client.get("/v1/datasets/ds-a/sources", headers=_as("engineer"))
    assert response.status_code == 200, response.text
    assert response.json() == []


def test_a_person_reaches_every_dataset_of_their_unit_with_no_case(world: SimpleNamespace) -> None:
    """Load data opens on a dataset of the unit, never through a case (R102; ADR-140 Amendment 25
    draft, decision 1): the caseless engineer holds no case at all, and the reader's one case only
    reads ds-a second. Both reach every dataset of unit-1 that Load data offers."""
    for person in ("caseless", "reader"):
        for dataset in ("ds-a", "ds-c", "ds-x"):
            response = world.client.get(f"/v1/datasets/{dataset}/sources", headers=_as(person))
            assert response.status_code == 200, (person, dataset, response.text)


def test_another_units_dataset_and_a_missing_one_answer_alike(world: SimpleNamespace) -> None:
    for person in ("engineer", "caseless"):
        other = world.client.get("/v1/datasets/ds-s/sources", headers=_as(person))
        missing = world.client.get("/v1/datasets/no-such/sources", headers=_as(person))
        assert other.status_code == missing.status_code == 404
        assert other.json() == missing.json()


def test_a_layer_and_a_drawn_dataset_answer_as_a_missing_one(world: SimpleNamespace) -> None:
    """A case's analyst layer and a drawn dataset are of the unit but loaded by no pipeline: Load
    data never opens them, in the same words as a dataset that does not exist (rule 3)."""
    missing = world.client.get("/v1/datasets/no-such/sources", headers=_as("caseless"))
    for dataset in ("ds-layer", "ds-drawn"):
        response = world.client.get(f"/v1/datasets/{dataset}/sources", headers=_as("caseless"))
        assert response.status_code == 404, dataset
        assert response.json() == missing.json()


def test_a_file_outside_the_datasets_files_is_refused_whether_or_not_it_exists(
    world: SimpleNamespace,
) -> None:
    there = _register(world, location=str(world.root / "uploaded" / "ds-c" / "other.csv"))
    nowhere = _register(world, location="/etc/no-such-file.csv")
    outside = _register(world, location="/etc/passwd")
    assert there.status_code == nowhere.status_code == outside.status_code == 422
    assert there.json() == nowhere.json() == outside.json()
    assert world.sources._sources == {}


def test_a_location_is_registered_once_per_dataset(world: SimpleNamespace) -> None:
    first = _register(world)
    assert first.status_code == 201, first.text
    again = _register(world, name="Cell stays again")
    assert again.status_code == 409
    listed = world.client.get("/v1/datasets/ds-a/sources", headers=_as("engineer")).json()
    assert [s["name"] for s in listed] == ["Cell stays"]
    assert any(e["action"] == "register_dataset_source" for e in world.audit.entries)


def test_a_source_is_not_found_through_another_datasets_route(world: SimpleNamespace) -> None:
    made = _register(world).json()
    own = world.client.get(f"/v1/datasets/ds-a/sources/{made['id']}", headers=_as("engineer"))
    other = world.client.get(f"/v1/datasets/ds-c/sources/{made['id']}", headers=_as("engineer"))
    assert own.status_code == 200
    assert other.status_code == 404
    for path in ("profile", "lineage"):
        assert (
            world.client.get(
                f"/v1/datasets/ds-c/sources/{made['id']}/{path}", headers=_as("engineer")
            ).status_code
            == 404
        )


def test_editing_governance_is_a_new_version_flags_the_pipelines_and_is_audited(
    world: SimpleNamespace,
) -> None:
    made = _register(world).json()
    raised = HANDLING | {"classification": "SECRET"}
    response = world.client.patch(
        f"/v1/datasets/ds-a/sources/{made['id']}/governance",
        json={"handling": raised, "legal_basis": "Synthetic demonstration"},
        headers=_as("engineer"),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"]["version"] == 2
    assert body["source"]["handling"]["classification"] == "SECRET"
    assert body["needs_attention"] == ["PIN calls"]
    assert world.recipes.flagged == [("ds-a", made["location"], SOURCE_GOVERNANCE_CHANGED)]
    assert world.recipes.followed == [("ds-a", made["location"], "SECRET")]
    (entry,) = [e for e in world.audit.entries if e["action"] == "edit_dataset_source_governance"]
    query = entry["resolved_query"]
    assert query["handling_before"]["classification"] == "OFFICIAL"
    assert query["handling_after"]["classification"] == "SECRET"


def test_governance_is_not_edited_through_another_datasets_route(world: SimpleNamespace) -> None:
    made = _register(world).json()
    response = world.client.patch(
        f"/v1/datasets/ds-c/sources/{made['id']}/governance",
        json={"handling": HANDLING},
        headers=_as("engineer"),
    )
    assert response.status_code == 404
    assert world.recipes.flagged == []


def test_the_profile_is_computed_for_the_reader(world: SimpleNamespace) -> None:
    made = _register(world).json()
    response = world.client.get(
        f"/v1/datasets/ds-a/sources/{made['id']}/profile", headers=_as("engineer")
    )
    assert response.status_code == 200, response.text
    assert [c["name"] for c in response.json()["columns"]] == ["prisoner", "cell"]
    assert (
        "profile"
        not in world.client.get(
            f"/v1/datasets/ds-a/sources/{made['id']}", headers=_as("engineer")
        ).json()
    )


def test_only_an_administrator_names_a_connection(world: SimpleNamespace) -> None:
    refused = world.client.post(
        "/v1/admin/connections", json={"name": "Second folder"}, headers=_as("engineer")
    )
    assert refused.status_code == 403
    made = world.client.post(
        "/v1/admin/connections", json={"name": "Second folder"}, headers=_as("admin")
    )
    assert made.status_code == 201, made.text
    listed = world.client.get("/v1/ingest/connections", headers=_as("engineer")).json()
    assert [c["id"] for c in listed][0] == "files"
    assert "Second folder" in [c["name"] for c in listed]
    assert any(e["action"] == "add_ingest_connection" for e in world.audit.entries)


def test_the_profile_is_masked_for_a_reader_below_the_sources_marking(
    world: SimpleNamespace,
) -> None:
    """The cleared engineer reads first, so a profile kept from that read would reach the junior
    reader unmasked. Both reach ds-a through a case of their own that loads into it."""
    made = _register(world, handling=HANDLING | {"classification": "SECRET"}).json()
    path = f"/v1/datasets/ds-a/sources/{made['id']}/profile"
    cleared = world.client.get(path, headers=_as("engineer"))
    junior = world.client.get(path, headers=_as("junior"))
    assert cleared.status_code == junior.status_code == 200, (cleared.text, junior.text)
    assert cleared.json()["values_masked"] is False
    assert junior.json()["values_masked"] is True
    samples = [v for c in junior.json()["columns"] for v in c.get("sample_values") or []]
    assert "SYN-1" not in samples


def test_the_dataset_files_are_listed_only_for_a_reached_dataset_and_only_its_own(
    world: SimpleNamespace,
) -> None:
    own = world.client.get("/v1/datasets/ds-a/source-files", headers=_as("engineer"))
    assert own.status_code == 200, own.text
    names = [f["source_location"].rsplit("/", 1)[-1] for f in own.json()["files"]]
    assert names == ["cells.csv"]
    other = world.client.get("/v1/datasets/ds-s/source-files", headers=_as("engineer"))
    missing = world.client.get("/v1/datasets/no-such/source-files", headers=_as("engineer"))
    layer = world.client.get("/v1/datasets/ds-layer/source-files", headers=_as("engineer"))
    assert other.status_code == missing.status_code == layer.status_code == 404
    assert other.json() == missing.json()


def test_only_an_administrator_reads_the_admin_list_of_connections(world: SimpleNamespace) -> None:
    assert world.client.get("/v1/admin/connections", headers=_as("engineer")).status_code == 403
    listed = world.client.get("/v1/admin/connections", headers=_as("admin"))
    assert listed.status_code == 200, listed.text
    assert [c["id"] for c in listed.json()][0] == "files"


# --- ADR-110 Amendment 6: the refresh policy ----------------------------------------------------

WATCH = {
    "trigger": "watch",
    "pattern": "cells-*.csv",
    "mode": "snapshot",
    "dropped_rows": "withdraw",
}


def _reader(label: str, status: str, keyed: bool) -> Any:
    from schemas.ingest import StudioRecipeStatus

    return SimpleNamespace(
        recipe_id=label,
        label=label,
        version=1,
        status=StudioRecipeStatus(status),
        deduplicate=SimpleNamespace(key=["prisoner"]) if keyed else None,
    )


def test_the_policys_owner_is_whoever_set_it_never_what_the_body_says(
    world: SimpleNamespace,
) -> None:
    claimed = WATCH | {"owner": "someone-else", "paused": True, "paused_reason": "planted"}
    made = _register(world, refresh=claimed)
    assert made.status_code == 201, made.text
    refresh = made.json()["refresh"]
    assert refresh["owner"] == "eng-1"
    assert refresh["paused"] is False
    assert refresh["paused_reason"] is None


def test_an_edit_that_changes_the_policy_takes_its_owner_and_keeps_its_pause(
    world: SimpleNamespace,
) -> None:
    made = _register(world, refresh=WATCH).json()
    stored = world.sources._sources[made["id"]]
    world.sources._sources[made["id"]] = stored.model_copy(
        update={"refresh": stored.refresh.model_copy(update={"paused": True, "paused_reason": "r"})}
    )
    path = f"/v1/datasets/ds-a/sources/{made['id']}/governance"
    edited = world.client.patch(
        path,
        json={"handling": HANDLING, "refresh": WATCH | {"pattern": "stays-*.csv"}},
        headers=_as("engineer"),
    )
    assert edited.status_code == 200, edited.text
    refresh = edited.json()["source"]["refresh"]
    assert refresh["owner"] == "eng-1"
    assert (refresh["paused"], refresh["paused_reason"]) == (True, "r")


def test_an_unchanged_policy_keeps_its_owner(world: SimpleNamespace) -> None:
    made = _register(world, refresh=WATCH).json()
    world.sources._sources[made["id"]] = world.sources._sources[made["id"]].model_copy(
        update={
            "refresh": world.sources._sources[made["id"]].refresh.model_copy(
                update={"owner": "first-owner"}
            )
        }
    )
    edited = world.client.patch(
        f"/v1/datasets/ds-a/sources/{made['id']}/governance",
        json={"handling": HANDLING | {"classification": "SECRET"}, "refresh": WATCH},
        headers=_as("engineer"),
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["source"]["refresh"]["owner"] == "first-owner"


@pytest.mark.parametrize(
    ("policy", "words"),
    [
        ({"trigger": "watch"}, "pattern"),
        ({"trigger": "watch", "pattern": "a-*.csv", "mode": "incremental"}, "watermark"),
    ],
)
def test_a_policy_missing_what_its_mode_needs_is_refused_in_words(
    world: SimpleNamespace, policy: dict[str, str], words: str
) -> None:
    response = _register(world, refresh=policy)
    assert response.status_code == 422
    assert words in response.text
    assert world.sources._sources == {}


def test_a_refreshing_policy_is_refused_where_a_deployed_keyless_pipeline_reads_the_source(
    world: SimpleNamespace,
) -> None:
    world.recipes.readers = [
        _reader("Keyless deployed", "published", keyed=False),
        _reader("Keyless draft", "draft", keyed=False),
        _reader("Keyed deployed", "published", keyed=True),
    ]
    refused = _register(world, refresh=WATCH)
    assert refused.status_code == 422, refused.text
    body = refused.json()["detail"]
    assert body["error"] == "refresh_needs_a_key"
    assert "Keyless deployed" in body["detail"]
    assert "Keyless draft" not in body["detail"] and "Keyed deployed" not in body["detail"]
    assert world.sources._sources == {}
    # By hand is not a refresh policy: it is registered.
    assert _register(world, refresh={"trigger": "manual"}).status_code == 201


def test_a_keyed_or_draft_reader_does_not_refuse_the_policy_nor_an_edit_to_one(
    world: SimpleNamespace,
) -> None:
    world.recipes.readers = [
        _reader("Keyless draft", "draft", keyed=False),
        _reader("Keyed needing attention", "flagged", keyed=True),
    ]
    made = _register(world, refresh={"trigger": "manual"})
    assert made.status_code == 201, made.text
    world.recipes.readers.append(_reader("Keyless needing attention", "flagged", keyed=False))
    edited = world.client.patch(
        f"/v1/datasets/ds-a/sources/{made.json()['id']}/governance",
        json={"handling": HANDLING, "refresh": WATCH},
        headers=_as("engineer"),
    )
    assert edited.status_code == 422
    assert "Keyless needing attention" in edited.json()["detail"]["detail"]


# --- ADR-110 Amendment 13: pausing and resuming a source's refresh ------------------------------


def test_a_refresh_is_paused_with_its_reason_and_resumed_neither_an_edit_and_both_audited(
    world: SimpleNamespace,
) -> None:
    made = _register(world, refresh=WATCH).json()
    path = f"/v1/datasets/ds-a/sources/{made['id']}/refresh"
    paused = world.client.post(
        f"{path}/pause", json={"reason": "waiting for the visits step"}, headers=_as("engineer")
    )
    assert paused.status_code == 200, paused.text
    refresh = paused.json()["refresh"]
    assert (refresh["paused"], refresh["paused_reason"]) == (True, "waiting for the visits step")
    assert (paused.json()["version"], refresh["owner"]) == (1, "eng-1"), "not an edit"
    resumed = world.client.post(f"{path}/resume", headers=_as("engineer"))
    assert resumed.status_code == 200, resumed.text
    assert (resumed.json()["refresh"]["paused"], resumed.json()["refresh"]["paused_reason"]) == (
        False, None,
    )
    actions = [e["action"] for e in world.audit.entries]
    assert actions[-2:] == ["pause_source_refresh", "resume_source_refresh"]
    assert world.recipes.flagged == [], "no pipeline needs attention"


def test_a_pause_without_a_reason_says_who_paused_it(world: SimpleNamespace) -> None:
    made = _register(world, refresh=WATCH).json()
    paused = world.client.post(
        f"/v1/datasets/ds-a/sources/{made['id']}/refresh/pause", headers=_as("engineer")
    )
    assert paused.json()["refresh"]["paused_reason"] == "paused by eng-1"


def test_a_refresh_is_not_paused_through_another_datasets_route_nor_by_one_without_the_right(
    world: SimpleNamespace,
) -> None:
    """Rules 3 and 4: another dataset's source answers as a missing one; a person who may not
    schedule pipelines is refused, and nothing is paused either way."""
    made = _register(world, refresh=WATCH).json()
    other = world.client.post(
        f"/v1/datasets/ds-c/sources/{made['id']}/refresh/pause", headers=_as("engineer")
    )
    assert other.status_code == 404
    refused = world.client.post(
        f"/v1/datasets/ds-a/sources/{made['id']}/refresh/pause", headers=_as("author")
    )
    assert refused.status_code == 403
    resumed = world.client.post(
        f"/v1/datasets/ds-a/sources/{made['id']}/refresh/resume", headers=_as("author")
    )
    assert resumed.status_code == 403
    missing = world.client.post(
        "/v1/datasets/ds-a/sources/no-such-source/refresh/resume", headers=_as("engineer")
    )
    assert missing.status_code == 404
    assert world.sources._sources[made["id"]].refresh.paused is False


# --- ADR-140 Amendment 19: a source's declared default marking ------------------------------------


def _default(world: SimpleNamespace, source_id: str, marking: str | None, *, who: str = "engineer",
             dataset: str = "ds-a") -> Any:  # fmt: skip
    return world.client.put(
        f"/v1/datasets/{dataset}/sources/{source_id}/default-marking",
        json={"default_marking": marking},
        headers=_as(who),
    )


def _set_defaults(world: SimpleNamespace) -> list[dict[str, Any]]:
    return [e for e in world.audit.entries if e["action"] == "set_dataset_source_default_marking"]


def test_a_source_approver_declares_changes_and_clears_a_default_marking_audited(
    world: SimpleNamespace,
) -> None:
    """Who, when, from and to, each time; a new version that flags the deployed pipelines."""
    made = _register(world).json()
    steps = [(None, "OFFICIAL", 2), ("OFFICIAL", "SECRET", 3), ("SECRET", None, 4)]
    for before, after, version in steps:
        response = _default(world, made["id"], after)
        assert response.status_code == 200, response.text
        source = response.json()["source"]
        assert source["default_marking"] == after and source["version"] == version
        assert source["default_marking_set_by"] == "eng-1"
        assert source["default_marking_set_at"] is not None
        assert response.json()["needs_attention"] == ["PIN calls"]
        entry = _set_defaults(world)[-1]
        assert entry["principal"].id == "eng-1"
        query = entry["resolved_query"]
        assert (query["default_marking_before"], query["default_marking_after"]) == (before, after)
        assert query["set_at"] == source["default_marking_set_at"].replace("Z", "+00:00")
    assert world.recipes.flagged == [("ds-a", made["location"], SOURCE_GOVERNANCE_CHANGED)] * 3
    # Each draft reading the source follows too, its Test no longer standing (the lane review,
    # item 7): a draft tested under one declaration is tested again before it is deployed.
    assert world.recipes.followed == [("ds-a", made["location"], "OFFICIAL")] * 3


def test_the_default_is_read_with_the_source_and_only_where_the_source_is_read(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 4 on the read: the list and the source page carry it for a person reaching the
    dataset; another dataset's route, another unit, a case's layer and a person without Add ingest
    files are each refused, so the setting is never read there."""
    made = _register(world).json()
    assert _default(world, made["id"], "OFFICIAL").status_code == 200
    listed = world.client.get("/v1/datasets/ds-a/sources", headers=_as("engineer")).json()
    assert [s["default_marking"] for s in listed] == ["OFFICIAL"]
    page = world.client.get(f"/v1/datasets/ds-a/sources/{made['id']}", headers=_as("engineer"))
    assert page.json()["default_marking"] == "OFFICIAL"
    viewer = Principal(id="vw-1", clearance="SECRET", org_unit="unit-1", roles=["viewer"])
    monkeypatch.setitem(PEOPLE, "viewer", viewer)
    monkeypatch.setitem(CASES, "vw-1", {"case-v": ["ds-a"]})
    for who, dataset, code in (
        ("engineer", "ds-c", 404), ("stranger", "ds-a", 404), ("engineer", "ds-layer", 404),
        ("viewer", "ds-a", 403),
    ):  # fmt: skip
        one = world.client.get(f"/v1/datasets/{dataset}/sources/{made['id']}", headers=_as(who))
        every = world.client.get(f"/v1/datasets/{dataset}/sources", headers=_as(who))
        assert (one.status_code, who) == (code, who)
        assert "OFFICIAL" not in one.text
        if dataset != "ds-c":
            assert (every.status_code, who) == (code, who)
            assert "default_marking" not in every.text


def test_an_approver_who_may_not_read_the_source_cannot_set_its_default(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 4 (the lane review, item 2): the setting's answer is the whole source, so the write
    needs what the read needs (Add ingest files, Edit pipelines) as well as Deploy pipelines. A
    person holding Deploy pipelines without Edit pipelines is refused, and is told nothing of it."""
    made = _register(world).json()
    # Reaches the dataset (an analyst's Add ingest files) and holds Deploy pipelines, but not the
    # source author's Edit pipelines that reading a source needs.
    approver = Principal(
        id="apr-1", clearance="SECRET", org_unit="unit-1", roles=["source_approver", "analyst"]
    )
    monkeypatch.setitem(PEOPLE, "approver", approver)
    monkeypatch.setitem(CASES, "apr-1", {"case-a": ["ds-a"]})
    read = world.client.get(f"/v1/datasets/ds-a/sources/{made['id']}", headers=_as("approver"))
    assert read.status_code == 403
    answer = _default(world, made["id"], "OFFICIAL", who="approver")
    # Refused as the read is refused, in the same way.
    assert answer.status_code == read.status_code, answer.text
    assert made["location"] not in answer.text and "Cell stays" not in answer.text
    assert world.sources._sources[made["id"]].default_marking is None


def test_the_default_is_set_only_by_a_source_approver_reaching_the_dataset(
    world: SimpleNamespace,
) -> None:
    """Rule 4 on the write: a source author (no Deploy pipelines) is 403; another dataset's
    route, another unit and a case's layer are 404 alike; nothing is set, audited or flagged."""
    made = _register(world).json()
    assert _default(world, made["id"], "OFFICIAL", who="author").status_code == 403
    for who, dataset in (("engineer", "ds-c"), ("stranger", "ds-a"), ("engineer", "ds-layer")):
        assert _default(world, made["id"], "OFFICIAL", who=who, dataset=dataset).status_code == 404
    assert world.sources._sources[made["id"]].default_marking is None
    assert world.sources._sources[made["id"]].version == 1
    assert not _set_defaults(world)
    assert world.recipes.flagged == []


@pytest.mark.parametrize(
    ("who", "source_marking", "default", "ceiling", "words"),
    [
        ("engineer", "OFFICIAL", "TOP-SECRET-ISH", None, "is not a classification of the"),
        ("junior", "OFFICIAL", "SECRET", None, "above your clearance"),
        ("engineer", "OFFICIAL", "SECRET", "OFFICIAL", "above this deployment's highest marking"),
        ("engineer", "SECRET", "OFFICIAL", None, "below the source's own marking, SECRET"),
    ],
    ids=["not-in-the-scheme", "above-the-approver", "above-the-ceiling", "below-the-source"],
)
def test_a_default_marking_is_refused_in_words_and_nothing_is_set(
    world: SimpleNamespace,
    monkeypatch: pytest.MonkeyPatch,
    who: str,
    source_marking: str,
    default: str,
    ceiling: str | None,
    words: str,
) -> None:
    if ceiling is not None:
        monkeypatch.setenv("OSPREY_HIGHEST_MARKING", ceiling)
    made = _register(world, handling=HANDLING | {"classification": source_marking}).json()
    response = _default(world, made["id"], default, who=who)
    assert response.status_code == 422, response.text
    assert response.json()["error"] == "default_marking_refused"
    assert any(words in p for p in response.json()["problems"])
    assert world.sources._sources[made["id"]].default_marking is None
    assert world.recipes.flagged == []


def test_a_governance_edit_is_refused_to_someone_the_source_read_refuses(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 4 (the orchestrator's review of the carries step, item 2): the governance edit answers
    the whole source, its default marking included, so it needs what reading the source needs. A
    custom role holding Edit pipelines without Add ingest files is refused the read, and the edit,
    alike; nothing is edited, flagged or followed."""
    made = _register(world).json()
    editor = Principal(id="edt-1", clearance="SECRET", org_unit="unit-1", roles=["right:edit_pipelines"])
    monkeypatch.setitem(PEOPLE, "editor", editor)
    monkeypatch.setitem(CASES, "edt-1", {"case-a": ["ds-a"]})
    read = world.client.get(f"/v1/datasets/ds-a/sources/{made['id']}", headers=_as("editor"))
    assert read.status_code == 403, read.text
    edit = world.client.patch(
        f"/v1/datasets/ds-a/sources/{made['id']}/governance",
        json={"handling": HANDLING | {"classification": "SECRET"}},
        headers=_as("editor"),
    )
    assert edit.status_code == 403, edit.text
    assert made["location"] not in edit.text
    assert world.sources._sources[made["id"]].version == 1
    assert world.recipes.flagged == [] and world.recipes.followed == []


@pytest.mark.parametrize("change", ["OFFICIAL", None], ids=["lowered", "cleared"])
def test_a_default_above_the_approver_is_neither_changed_nor_cleared_by_them(
    world: SimpleNamespace, change: str | None
) -> None:
    """The orchestrator's review, item 3 (the strict option): a default above the approver's own
    clearance is theirs neither to lower nor to clear, since either changes how rows they may not
    read are marked; refused in words naming the clearance needed, and nothing is written."""
    made = _register(world).json()
    assert _default(world, made["id"], "SECRET").status_code == 200
    before = world.sources._sources[made["id"]]
    answer = _default(world, made["id"], change, who="junior")
    assert answer.status_code == 422, answer.text
    assert any("needs SECRET clearance" in p for p in answer.json()["problems"])
    assert world.sources._sources[made["id"]] == before
    assert len(_set_defaults(world)) == 1


@pytest.mark.parametrize("same", ["OFFICIAL", None], ids=["the-same-level", "none-again"])
def test_a_default_set_to_what_it_already_is_writes_nothing(
    world: SimpleNamespace, same: str | None
) -> None:
    """The orchestrator's review, item 4: no change is no new version, no audit entry and no
    pipeline flagged or draft made to follow; the answer is the source as it is."""
    made = _register(world).json()
    if same is not None:
        assert _default(world, made["id"], same).status_code == 200
    before = world.sources._sources[made["id"]]
    audited, flagged = len(_set_defaults(world)), list(world.recipes.flagged)
    answer = _default(world, made["id"], same)
    assert answer.status_code == 200, answer.text
    assert answer.json()["source"]["version"] == before.version
    assert answer.json()["needs_attention"] == []
    assert world.sources._sources[made["id"]] == before
    assert len(_set_defaults(world)) == audited and world.recipes.flagged == flagged


# --- the marking a source is registered with (batch 1: the Sources page's known issue, "marking unchecked at registration") ---


def _register_as(world: SimpleNamespace, person: str, marking: str) -> Any:
    body = {
        "connection_id": "files",
        "name": "Cell stays",
        "location": str(world.root / "uploaded" / "ds-a" / "cells.csv"),
        "handling": HANDLING | {"classification": marking},
        "legal_basis": "Synthetic demonstration",
    }
    return world.client.post("/v1/datasets/ds-a/sources", json=body, headers=_as(person))


@pytest.mark.parametrize(
    ("who", "marking", "ceiling", "words"),
    [
        # Above the registrant's own clearance: they would mark rows they could not read.
        ("junior", "SECRET", None, "the marking is above your clearance"),
        # Above the deployment's highest marking (ADR-148 decision 10).
        ("engineer", "SECRET", "OFFICIAL-SENSITIVE", "above this deployment's highest marking"),
        # Not a classification of the scheme at all.
        ("engineer", "NOT-A-LEVEL", None, "is not a classification of the"),
    ],
)
def test_a_source_registered_with_a_marking_it_may_not_carry_is_refused_and_nothing_is_kept(
    world: SimpleNamespace,
    monkeypatch: pytest.MonkeyPatch,
    who: str,
    marking: str,
    ceiling: str | None,
    words: str,
) -> None:
    """ADR-140 Amendment 19's three checks, judged at registration as at a governance edit
    (`sources.marking_problems`): until batch 1 of 0.7.5 a source could be registered above the
    registrant's clearance or the deployment's highest marking, and only its later edits were
    judged."""
    if ceiling is not None:
        monkeypatch.setenv("OSPREY_HIGHEST_MARKING", ceiling)
    response = _register_as(world, who, marking)
    assert response.status_code == 422, response.text
    assert response.json()["error"] == "source_marking_refused"
    assert any(words in p for p in response.json()["problems"])
    assert world.sources._sources == {}


def test_a_source_registered_at_or_below_the_registrants_clearance_is_kept(
    world: SimpleNamespace,
) -> None:
    assert _register_as(world, "junior", "OFFICIAL").status_code == 201
