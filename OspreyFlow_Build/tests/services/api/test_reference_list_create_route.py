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
- the creation or the read unaudited: every case reads the audit;
- R125's Reference lists as the prototype draws it (the leaves review's S2: Rows, Used by, Changed), rule 3 for each: a list's
  rows counted from the version kept, and when it was kept (`test_each_list_says_its_rows_when_it_changed_and_what_uses_it`);
  Used by naming only the pipelines the reader reads, as the recipe store's own listing reads them for the reader, never another
  unit's, another dataset's or an earlier version (`test_used_by_names_only_the_pipelines_the_reader_reads`), and withheld,
  never empty, from a reader who may not read pipelines at all (`test_used_by_is_withheld_from_a_reader_who_may_not_read_pipelines`).

Synthetic: a list "Depots", keyed by `depot_code`, from `depots.csv` in the dataset's own folder."""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from services.api.app import app
from services.api import studio_staging
from services.api.list_connector import InMemoryListStore
from services.api.studio_staging import dataset_reference_lists
from services.ingest.staging import ObjectStorageConfig

from schemas.domain import Principal
from schemas.ingest import (
    PipelineGraph,
    PipelineNode,
    PipelineNodeKind,
    StudioRecipeDraft,
    StudioRecipeStatus,
)

from . import test_list_connector_routes as routes
from .test_list_connector_routes import _as, world  # noqa: F401 (the fixture)

LISTS = "/v1/datasets/ds-a/reference-lists"
DEPOTS = {"name": "Depots", "key_column": "depot_code"}


AT = datetime(2026, 11, 1, tzinfo=UTC)


def _pipeline(
    recipe_id: str, label: str, *, looks_up: str | None = "Depots", unit: str = "unit-1", dataset: str = "ds-a",
    status: StudioRecipeStatus = StudioRecipeStatus.PUBLISHED, version: int = 1,
) -> StudioRecipeDraft:  # fmt: skip
    """A pipeline of the recipe store, its one step a Lookup of `looks_up` (none when `None`)."""
    nodes = [PipelineNode(id="src", kind=PipelineNodeKind.SOURCE, label="Source")]
    if looks_up is not None:
        nodes.append(PipelineNode(id="look", kind=PipelineNodeKind("lookup"), label="Lookup",
                                  config={"input": "src", "list": looks_up, "on": "depot", "add": [{"column": "depot_name"}]}))  # fmt: skip
    return StudioRecipeDraft(
        recipe_id=recipe_id, version=version, status=status, label=label, owning_unit=unit, created_by="x", created_at=AT,
        ready_for_profile=False, dataset_id=dataset, pipeline=PipelineGraph(nodes=nodes),
    )  # fmt: skip


#: What the recipe store holds: two of ds-a's pipelines look Depots up, one does not; another unit's, another dataset's and an
#: earlier version of one do too, and none of those is the reader's.
RECIPES = [
    _pipeline("p-names", "Depot names"),
    _pipeline("p-visits", "Visits by depot", version=2),
    _pipeline("p-visits", "Visits by depot (before)", status=StudioRecipeStatus.SUPERSEDED, version=1),
    _pipeline("p-calls", "Calls", looks_up=None),
    _pipeline("p-theirs", "Their depots", unit="unit-2"),
    _pipeline("p-elsewhere", "Elsewhere", dataset="ds-c"),
]


class _Recipes:
    """The recipe store's listing, as the real one answers it (`StudioRecipeStore.list_all`, its own `WHERE`): the reader's own
    unit's recipes, one row per recipe at its latest version, kept to the datasets the reader reaches."""

    async def list_all(self, principal: Principal) -> list[StudioRecipeDraft]:
        mine = [
            r for r in RECIPES
            if r.owning_unit == principal.org_unit
            and (principal.datasets is None or r.dataset_id in principal.datasets or r.dataset_id is None)
        ]  # fmt: skip
        latest: dict[str, StudioRecipeDraft] = {}
        for r in sorted(mine, key=lambda x: x.version):
            latest[r.recipe_id] = r
        return list(latest.values())


@pytest.fixture(autouse=True)
def _recipes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(app.state, "studio_recipes", _Recipes(), raising=False)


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


# --- R125's Reference lists, as the prototype draws it (the leaves review's S2) ----------------------------------------------------


def test_each_list_says_its_rows_when_it_changed_and_what_uses_it(world: SimpleNamespace) -> None:  # noqa: F811
    list_id = _create(world).json()["id"]
    before = world.client.get(LISTS, headers=_as("engineer")).json()
    # Before its first rows: no count and no time, and the pipelines that look it up all the same.
    assert [(r["rows"], r["changed_at"]) for r in before] == [(None, None)]
    done = world.client.post(f"{LISTS}/{list_id}/import", json={"location": _depots(world)}, headers=_as("author"))
    assert done.status_code == 200, done.text
    listed = world.client.get(LISTS, headers=_as("engineer"))
    assert listed.status_code == 200, listed.text
    (row,) = listed.json()
    assert (row["name"], row["version"], row["rows"]) == ("Depots", 1, 2)
    assert datetime.fromisoformat(row["changed_at"]).date() == datetime.now(UTC).date()
    assert row["used_by"] == ["Depot names", "Visits by depot"]


def test_used_by_names_only_the_pipelines_the_reader_reads(world: SimpleNamespace) -> None:  # noqa: F811
    """Rule 3: another unit's pipeline, another dataset's and an earlier version all look Depots up, and none is named or
    counted; the names are the listing's as the store reads it for the reader."""
    _create(world)
    (row,) = world.client.get(LISTS, headers=_as("engineer")).json()
    assert row["used_by"] == ["Depot names", "Visits by depot"]
    for hidden in ("Their depots", "Elsewhere", "Visits by depot (before)", "Calls"):
        assert hidden not in row["used_by"]


def test_used_by_is_withheld_from_a_reader_who_may_not_read_pipelines(
    world: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A reader given Edit domain model alone reads the lists but not the pipelines: Used by is withheld (`None`, said so by
    the page), never an empty list that would say no pipeline uses it."""
    _create(world)
    modeller = Principal(id="mod-1", clearance="SECRET", org_unit="unit-1", roles=["right:edit_target_model"])
    monkeypatch.setitem(routes.PEOPLE, "modeller", modeller)
    monkeypatch.setitem(routes.CASES, "mod-1", {"case-m": ["ds-a"]})
    listed = world.client.get(LISTS, headers=_as("modeller"))
    assert listed.status_code == 200, listed.text
    (row,) = listed.json()
    assert row["used_by"] is None
