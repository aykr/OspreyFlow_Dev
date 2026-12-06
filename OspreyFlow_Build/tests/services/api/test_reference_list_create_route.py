"""IS2c2: a dataset's reference list created without a *Make live* (ADR-152 decision 11 row X6, "a reference list created
without a Make live (S20)"; ADR-140 Amendment 22 item 4): `POST /v1/datasets/{dataset_id}/reference-lists`, behind
`edit_target_model`, the dataset's own gate and the composite refusal, and its read, `GET /v1/datasets/{dataset_id}/reference-lists`,
behind the same right and gate. A list so created is one of the dataset's own: its import's `named` check and a Lookup read it as
they read a list the live domain model names. Its rows come from one of the dataset's own files in the ingest folder, never an
upload (the owner's O9 (a), 29 November 2026).

The real app and the real `get_principal` run; the token resolver, the cases and the stores stand in (the fixture is
`test_list_connector_routes.py`'s). What a mistake would do, and the case that catches it:

- a list created by someone without `edit_target_model`, or the right checked after the write:
  `test_a_reference_list_is_created_only_by_a_holder_of_edit_target_model` (X6's own test, written first);
- the import's `named` left as the live model's alone, so a list created without Make live cannot be given rows:
  `test_a_list_created_without_make_live_can_be_imported_into`;
- a Lookup reading only the live model's lists: `test_a_lookup_reads_a_list_created_without_make_live`;
- a list created, read or given rows through another dataset's id, or another unit's dataset, told apart from a dataset
  that does not exist, or refused to a person of the dataset's unit none of whose cases loads into it (R90, R102):
  `test_another_datasets_list_is_never_readable`;
- a name the dataset already has made twice: `test_a_name_the_dataset_already_has_is_refused_in_words`;
- the creation or the read unaudited: every case reads the audit.

Synthetic: a list "Depots", keyed by `depot_code`, from `depots.csv` in the dataset's own folder."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from services.api import studio_staging
from services.api.list_connector import InMemoryListStore
from services.api.studio_staging import dataset_reference_lists
from services.ingest.staging import ObjectStorageConfig

from .test_list_connector_routes import _as, world  # noqa: F401 (the fixture)

LISTS = "/v1/datasets/ds-a/reference-lists"
DEPOTS = {"name": "Depots", "key_column": "depot_code"}


def _depots(world: SimpleNamespace) -> str:  # noqa: F811
    path = world.root / "uploaded" / "ds-a" / "depots.csv"
    path.write_text("depot_code,depot_name\nD1,North depot\nD2,South depot\n")
    return str(path)


def _create(world: SimpleNamespace, person: str = "engineer", dataset: str = "ds-a", body: dict[str, str] = DEPOTS):  # noqa: F811, ANN202
    return world.client.post(f"/v1/datasets/{dataset}/reference-lists", json=body, headers=_as(person))


def test_a_reference_list_is_created_only_by_a_holder_of_edit_target_model(world: SimpleNamespace) -> None:  # noqa: F811
    for person in ("analyst", "author"):
        refused = _create(world, person)
        assert refused.status_code == 403, (person, refused.text)
        assert refused.json() == {"detail": {"error": "right_required", "right": "edit_target_model"}}
    assert world.client.get(LISTS, headers=_as("engineer")).json() == []
    assert "create_reference_list" not in world.audit.actions()
    made = _create(world)
    assert made.status_code == 201, made.text
    record = made.json()
    assert (record["name"], record["key_column"], record["dataset_id"]) == ("Depots", "depot_code", "ds-a")
    assert world.audit.actions().count("create_reference_list") == 1
    # No new model version: the live model is untouched.
    assert world.models.named["ds-a"] == ["rl-est"]
    listed = world.client.get(LISTS, headers=_as("engineer"))
    assert listed.status_code == 200
    assert [(r["name"], r["key_column"], r["version"]) for r in listed.json()] == [("Depots", "depot_code", None)]
    assert "read_reference_lists" in world.audit.actions()
    # The read is behind the same right.
    assert world.client.get(LISTS, headers=_as("analyst")).status_code == 403


def test_a_list_created_without_make_live_can_be_imported_into(world: SimpleNamespace) -> None:  # noqa: F811
    list_id = _create(world).json()["id"]
    url = f"{LISTS}/{list_id}/import"
    # The first import takes its name and key column from the list's own record when they are not sent.
    done = world.client.post(url, json={"location": _depots(world)}, headers=_as("author"))
    assert done.status_code == 200, done.text
    assert (done.json()["version"], done.json()["outcome"]) == (1, "updated")
    listed = world.client.get(LISTS, headers=_as("engineer")).json()
    assert [(r["name"], r["version"]) for r in listed] == [("Depots", 1)]
    offered = world.client.get(f"{LISTS}/offered", headers=_as("author")).json()
    assert ("Depots", False) in [(o["name"], o["deployment_wide"]) for o in offered]
    again = world.client.post(url, json={"location": _depots(world)}, headers=_as("author"))
    assert again.json()["outcome"] == "unchanged" and again.json()["version"] == 1


async def test_a_lookup_reads_a_list_created_without_make_live(
    world: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    list_id = _create(world).json()["id"]
    world.client.post(f"{LISTS}/{list_id}/import", json={"location": _depots(world)}, headers=_as("author"))
    monkeypatch.setattr(studio_staging, "kept_lists", lambda dataset_id, storage: world.rows.kept(dataset_id))
    storage = ObjectStorageConfig(endpoint="unused", access_key="unused", secret_key="unused", bucket="unused")
    read = await dataset_reference_lists(world.models, "ds-a", storage, lists=world.lists)
    assert [(r.id, r.name, r.version) for r in read] == [(list_id, "Depots", 1)]
    # A list the dataset did not create and its model does not name is not read, though its rows are kept.
    other = InMemoryListStore()
    assert await dataset_reference_lists(world.models, "ds-a", storage, lists=other) == []


def test_another_datasets_list_is_never_readable(world: SimpleNamespace) -> None:  # noqa: F811
    list_id = _create(world).json()["id"]
    # Through another dataset's id the list is not there: refused as a list its model does not name.
    numbers = str(world.root / "uploaded" / "ds-c" / "numbers.csv")
    through_c = world.client.post(f"/v1/datasets/ds-c/reference-lists/{list_id}/import", json={"location": numbers},
                                  headers=_as("engineer"))  # fmt: skip
    assert through_c.status_code == 422 and "names no list" in through_c.text
    assert world.client.get("/v1/datasets/ds-c/reference-lists", headers=_as("engineer")).json() == []
    # A dataset not theirs, and one that does not exist: alike, and nothing created.
    for person, dataset in (("stranger", "ds-a"), ("engineer", "no-such")):
        for answer in (_create(world, person, dataset), world.client.get(f"/v1/datasets/{dataset}/reference-lists", headers=_as(person))):
            assert answer.status_code == 404, (person, dataset, answer.text)
            assert answer.content == b'{"detail":"not_found"}'
    assert [r["name"] for r in world.client.get(LISTS, headers=_as("engineer")).json()] == ["Depots"]
    # The reader is of ds-a's unit, with no case loading into it: theirs all the same (R90, R102), so the list is read.
    theirs_too = world.client.get(LISTS, headers=_as("reader"))
    assert theirs_too.status_code == 200 and [r["name"] for r in theirs_too.json()] == ["Depots"], theirs_too.text


def test_a_name_the_dataset_already_has_is_refused_in_words(world: SimpleNamespace) -> None:  # noqa: F811
    assert _create(world).status_code == 201
    again = _create(world, body={"name": "depots", "key_column": "code"})
    assert again.status_code == 422
    assert again.json()["detail"]["error"] == "list_refused"
    assert "already has a list named" in again.json()["detail"]["detail"]
    # A name one of its kept lists has (the live model's), too.
    world.client.post(f"{LISTS}/rl-est/import",
                      json={"location": str(world.root / "uploaded" / "ds-a" / "estabs.csv"), "name": "establishments",
                            "key_column": "estab_id"}, headers=_as("engineer"))  # fmt: skip
    kept = _create(world, body={"name": "Establishments", "key_column": "estab_id"})
    assert kept.status_code == 422 and "already has a list named" in kept.text
    assert world.audit.actions().count("create_reference_list") == 1
