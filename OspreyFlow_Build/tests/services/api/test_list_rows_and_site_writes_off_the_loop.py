"""The object store's other synchronous calls a person's request reaches run off the event loop (the
owner's ruling R226, point 2; item 1 of the 0.7.5 UX phase).

B-izi's scan of every `async def` (the 14:50 report) found seven functions beyond the three routes
`test_site_and_tile_store_off_the_loop.py` holds, each calling the store synchronously where a
person's request reaches it. While the store does not answer, each stalls every request the Conduit
serves, not only the one waiting (about 10 s a call in the `interactive` profile). Each call is now
handed to a worker thread (`asyncio.to_thread`) where it stands:

- `create_site`: a plan's image, and a held PDF, written; the held PDF deleted when no site is made;
- `read_dataset_reference_lists`: the lists kept and each one's summary;
- `create_dataset_reference_list`: the lists kept, for the name check;
- `import_list` (a screening list's refresh, and a dataset's own list's import): the versions kept,
  the rows before, the rows written;
- `rule_editor.own_lists` and `rule_editor.list_entries` (a rule's lists, its preview and its test);
- `studio_verify.run_verify` (Studio Test): a Lookup's lists read.

`prefetch_area` is reached only by the prefetch job, so it is left for 0.7.6 (R226).

As `test_lookups_off_the_loop.py` does, a recorder stands in for each call where the code under test
finds it, wrapping the in-memory store the route's own tests use, and each case asserts both that
the call happened (so it cannot pass by never reaching it) and that it ran off the loop.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api import app as app_module
from services.api import rule_editor, studio_verify
from services.api.app import app
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.list_connector import InMemoryListRows, InMemoryListStore

from schemas.dataset_model import ReferenceList
from tests.services.api.test_list_connector_routes import _as, _imported, world  # noqa: F401
from tests.services.api.test_reference_list_create_route import DEPOTS, _create, _Recipes
from tests.services.api.test_site_marking import _World  # noqa: F401
from tests.services.api.test_site_marking import world as site_world  # noqa: F401
from tests.services.api.test_site_plan_upload import TWO_SHEETS, _send
from tests.services.api.test_subscribed_lookup_call_sites import (  # noqa: F401 (fixtures)
    RECIPE_URL,
    client,
    git_repo,
    graph_client,
    staged,
    store,
    subscribed,
)

ROW_CALLS = ("kept", "read", "write", "summary")


class Recorder:
    """Notes, for each call wrapped, whether it ran on the event loop."""

    def __init__(self) -> None:
        self.on_loop: list[str] = []
        self.off_loop: list[str] = []

    def wrap(self, name: str, call: Callable[..., Any]) -> Callable[..., Any]:
        def recorded(*args: Any, **kwargs: Any) -> Any:
            try:
                asyncio.get_running_loop()
            except RuntimeError:
                self.off_loop.append(name)
            else:
                self.on_loop.append(name)
            return call(*args, **kwargs)

        return recorded

    def rows(self, monkeypatch: pytest.MonkeyPatch, rows: Any) -> None:
        for name in ROW_CALLS:
            monkeypatch.setattr(rows, name, self.wrap(name, getattr(rows, name)))

    def held_off_the_loop(self, *expected: str) -> None:
        assert self.on_loop == [], f"called on the event loop: {self.on_loop}"
        for name in expected:
            assert name in self.off_loop, f"never called {name}, so this proves nothing"


@pytest.fixture
def calls() -> Recorder:
    return Recorder()


# --- create_site ---------------------------------------------------------------------------------


def _site_calls(monkeypatch: pytest.MonkeyPatch, calls: Recorder) -> None:
    for name in ("write_site_image", "delete_site_image"):
        monkeypatch.setattr(app_module, name, calls.wrap(name, getattr(app_module, name)))


def test_adding_a_site_writes_its_plan_off_the_loop(
    site_world: _World,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    calls: Recorder,
) -> None:
    _site_calls(monkeypatch, calls)
    from tests.services.api.test_site_marking import _png_bytes

    assert _send(site_world, _png_bytes(2000, 1500)).status_code == 201
    calls.held_off_the_loop("write_site_image")


def test_a_plan_s_held_pdf_is_written_and_deleted_off_the_loop(
    site_world: _World,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    calls: Recorder,
) -> None:
    """Held while its page is chosen, and deleted when the site's row cannot be written."""
    _site_calls(monkeypatch, calls)

    async def fails(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("the site's row was not written")

    monkeypatch.setattr(site_world.sites, "create", fails)
    with pytest.raises(RuntimeError):
        _send(site_world, TWO_SHEETS)
    calls.held_off_the_loop("write_site_image", "delete_site_image")


# --- a dataset's reference lists, and a screening list's import ---------------------------------


def _own_list(world: SimpleNamespace) -> None:  # noqa: F811
    body = {"location": str(world.root / "uploaded" / "ds-a" / "estabs.csv"),
            "name": "establishments", "key_column": "estab_id"}  # fmt: skip
    done = world.client.post("/v1/datasets/ds-a/reference-lists/rl-est/import", json=body,
                             headers=_as("engineer"))  # fmt: skip
    assert done.status_code == 200, done.text


def test_a_dataset_s_lists_are_read_off_the_loop(
    world: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    calls: Recorder,
) -> None:
    monkeypatch.setattr(app.state, "studio_recipes", _Recipes(), raising=False)
    _own_list(world)
    calls.rows(monkeypatch, world.rows)
    read = world.client.get("/v1/datasets/ds-a/reference-lists", headers=_as("engineer"))
    assert read.status_code == 200, read.text
    calls.held_off_the_loop("kept", "summary")


def test_a_list_s_name_is_checked_against_those_kept_off_the_loop(
    world: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    calls: Recorder,
) -> None:
    monkeypatch.setattr(app.state, "studio_recipes", _Recipes(), raising=False)
    calls.rows(monkeypatch, world.rows)
    made = _create(world, body=DEPOTS)
    assert made.status_code in (200, 201), made.text
    calls.held_off_the_loop("kept")


def test_a_screening_list_s_refresh_reads_and_writes_its_rows_off_the_loop(
    world: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    calls: Recorder,
) -> None:
    calls.rows(monkeypatch, world.rows)
    list_id = _imported(world)  # its first version: the versions kept, then its rows written
    calls.held_off_the_loop("kept", "write")
    calls.on_loop.clear()
    calls.off_loop.clear()
    # Its rows changed since: the rows before are read too, then the new version written.
    from services.api import list_connector

    monkeypatch.setattr(list_connector, "rows_digest", lambda rows: "changed since")
    again = world.client.post(f"/v1/studio/screening-lists/{list_id}/refresh",
                              headers=_as("engineer"))  # fmt: skip
    assert again.status_code == 200 and again.json()["outcome"] == "updated", again.text
    calls.held_off_the_loop("kept", "read", "write")


# --- a rule's lists ------------------------------------------------------------------------------


class _Models:
    async def live(self, dataset_id: str) -> Any:
        return SimpleNamespace(reference_lists=["rl-est"])


async def test_a_rule_s_lists_and_their_entries_are_read_off_the_loop(
    monkeypatch: pytest.MonkeyPatch, calls: Recorder
) -> None:
    from datetime import UTC, datetime

    rows = InMemoryListRows()
    reference = ReferenceList(id="rl-est", name="establishments", kind="reference",
                              key_column="estab_id", dataset_id="ds-a", version=1)  # fmt: skip
    rows.write(reference, [{"estab_id": "E1", "estab_name": "HMP Synthetic One"}])
    datasets = InMemoryDatasetStore()
    dataset = Dataset(id="ds-a", name="ds-a", owning_unit="unit-1", created_by="s",
                      created_at=datetime(2026, 1, 1, tzinfo=UTC))  # fmt: skip
    datasets.add(dataset)
    calls.rows(monkeypatch, rows)
    own = await rule_editor.own_lists("ds-a", _Models(), rows, InMemoryListStore())  # type: ignore[arg-type]
    assert [r.id for r in own] == ["rl-est"]
    calls.held_off_the_loop("kept")
    calls.off_loop.clear()
    entries = await rule_editor.list_entries(
        dataset, "rl-est", "Establishment", datasets=datasets, models=_Models(),  # type: ignore[arg-type]
        lists=InMemoryListStore(), rows_kept=rows,
    )  # fmt: skip
    assert entries == []  # an Establishment's list holds no entry of that type; read all the same
    calls.held_off_the_loop("kept", "read")


# --- Studio Test ---------------------------------------------------------------------------------


def test_studio_test_reads_a_lookup_s_lists_off_the_loop(
    subscribed: TestClient,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
    calls: Recorder,
) -> None:
    monkeypatch.setattr(studio_verify, "lists_for_run",
                        calls.wrap("lists_for_run", studio_verify.lists_for_run))  # fmt: skip
    response = subscribed.post(f"{RECIPE_URL}/verify")
    assert response.status_code == 200, response.text
    calls.held_off_the_loop("lists_for_run")
