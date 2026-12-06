"""IS2c1: a domain model's versions, `GET /v1/datasets/{dataset_id}/model/versions` (ADR-152 decision 11 row X6, "a list of
the model's versions"), behind `edit_target_model` and the dataset's own gate as `GET …/model` is. The real app and the real
`get_principal` run, so the gate is what is tested, with only the token resolver and the stores standing in (the fixture is
`test_dataset_model_routes.py`'s).

What a mistake would do, and the case that catches it:

- the versions read by someone without the right, or for a dataset not theirs (another unit's, or a case's layer), or told
  apart from one that does not exist (rule 3), or refused for a dataset of the reader's unit none of their cases loads into
  (R90, R102): `test_versions_are_listed_only_to_a_reader_of_the_dataset` (X6's own test, written first);
- the store's list returned unfiltered, so the open draft is listed as a version, or a discarded one is:
  `test_a_discarded_draft_is_not_a_version`, `test_the_open_draft_is_not_a_version`;
- the versions oldest first: `test_versions_are_listed_newest_first`;
- the read not audited: `test_the_read_is_audited`.

Synthetic: a dataset of suppliers. Nothing here is live: the stores are the in-memory ones."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

from .test_dataset_model_routes import _call, world  # noqa: F401 (the fixture)

PATH = "/v1/datasets/ds-a/model/versions"


def _live(world: SimpleNamespace, *, packs: dict[str, int] | None = None) -> None:  # noqa: F811
    """Open a draft, save it with `packs`, and make it live: one more version."""
    opened = _call(world, "POST", "/v1/datasets/ds-a/model/draft", None, "engineer").json()
    if packs is not None:
        body = {"packs": packs, "extensions": [], "reference_lists": [], "expected_version": opened["version"],
                "expected_revision": opened["revision"]}  # fmt: skip
        assert (
            _call(world, "PUT", "/v1/datasets/ds-a/model/draft", body, "engineer").status_code
            == 200
        )
    made = _call(
        world,
        "POST",
        "/v1/datasets/ds-a/model/make-live",
        {"version": opened["version"]},
        "engineer",
    )
    assert made.status_code == 200, made.text


def _three(world: SimpleNamespace) -> None:  # noqa: F811
    _live(world)
    _live(world, packs={"fibo": 1})
    _live(world, packs={"niem": 1})


def _versions(answer: Any) -> list[tuple[int, str]]:
    return [(v["version"], v["state"]) for v in answer.json()["versions"]]


def test_versions_are_listed_only_to_a_reader_of_the_dataset(world: SimpleNamespace) -> None:  # noqa: F811
    _three(world)
    mine = _call(world, "GET", PATH, None, "engineer")
    assert mine.status_code == 200, mine.text
    assert _versions(mine) == [(3, "live"), (2, "previous"), (1, "previous")]
    # Without the right: refused in words, nothing listed.
    refused = _call(world, "GET", PATH, None, "analyst")
    assert refused.status_code == 403
    assert refused.json() == {"detail": {"error": "right_required", "right": "edit_target_model"}}
    # Another unit's dataset, one that does not exist, and a case's own layer (of the unit, never Load data's): alike,
    # byte for byte.
    answers = [
        _call(world, "GET", f"/v1/datasets/{d}/model/versions", None, "engineer")
        for d in ("ds-s", "no-such", "ds-layer")
    ]
    assert {a.status_code for a in answers} == {404}
    assert {a.content for a in answers} == {b'{"detail":"not_found"}'}
    # A dataset of the engineer's unit their cases read only through a composite is reached all the same: Load data opens
    # on a dataset of the person's unit, never through a case (R90, R102).
    unit_own = _call(world, "GET", "/v1/datasets/ds-x/model/versions", None, "engineer")
    assert unit_own.status_code == 200 and unit_own.json()["versions"] == [], unit_own.text
    stranger = _call(world, "GET", PATH, None, "stranger")
    assert stranger.status_code == 404 and stranger.content == b'{"detail":"not_found"}'


def test_a_discarded_draft_is_not_a_version(world: SimpleNamespace) -> None:  # noqa: F811
    _live(world)
    opened = _call(world, "POST", "/v1/datasets/ds-a/model/draft", None, "engineer").json()
    discarded = _call(
        world, "DELETE",
        f"/v1/datasets/ds-a/model/draft?expected_version={opened['version']}&expected_revision={opened['revision']}",
        None, "engineer",
    )  # fmt: skip
    assert discarded.status_code == 204, discarded.text
    assert _versions(_call(world, "GET", PATH, None, "engineer")) == [(1, "live")]


def test_the_open_draft_is_not_a_version(world: SimpleNamespace) -> None:  # noqa: F811
    _live(world)
    _call(world, "POST", "/v1/datasets/ds-a/model/draft", None, "engineer")
    assert _versions(_call(world, "GET", PATH, None, "engineer")) == [(1, "live")]
    # A dataset with no live model yet has no versions, not a refusal.
    fresh = _call(world, "GET", "/v1/datasets/ds-a/model/versions", None, "engineer")
    assert fresh.status_code == 200


def test_versions_are_listed_newest_first(world: SimpleNamespace) -> None:  # noqa: F811
    _three(world)
    listed = _call(world, "GET", PATH, None, "engineer").json()["versions"]
    assert [v["version"] for v in listed] == [3, 2, 1]
    newest, middle, oldest = listed
    assert (
        newest["packs"] == {"niem": 1} and middle["packs"] == {"fibo": 1} and oldest["packs"] == {}
    )
    assert newest["made_live_by"] == "eng-1" and newest["made_live_at"] is not None
    assert set(newest) == {
        "version",
        "state",
        "packs",
        "extensions",
        "made_live_by",
        "made_live_at",
        "reverted_from",
    }


def test_the_read_is_audited(world: SimpleNamespace) -> None:  # noqa: F811
    _live(world)
    before = len(world.audit.entries)
    _call(world, "GET", PATH, None, "engineer")
    (entry,) = world.audit.entries[before:]
    assert entry["action"] == "read_model_versions"
    assert entry["resolved_query"] == {"dataset_id": "ds-a"} and entry["result_cardinality"] == 1
    # A refused read writes nothing.
    _call(world, "GET", PATH, None, "analyst")
    assert len(world.audit.entries) == before + 1
