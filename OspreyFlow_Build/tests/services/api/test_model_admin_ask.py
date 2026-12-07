"""Ask's local model through *Admin › Models*, the path a running Conduit takes (`06_DECISIONS.md` ADR-135
Amendment 17; the owner's landing M step 4; C-0433).

Every deployment builds `ModelAdmin` at start, and its routes are the ones requests follow (`RoutedModel.follow`).
So each case here builds `Installed` with `Installed.from_env`, as `app.py` does, and asks the routing through
`RoutedModel.choose`, the code the model call runs: never `routes_from_env`, which a running Conduit stops using
once *Admin › Models* starts, and which hid the defect the first case shows (rule 12).

What a mistake would do, and the case that catches it:
- Ask run on the extraction model in every deployment, its own model never reached
  (`test_a_running_conduit_routes_ask_to_its_own_model`);
- an administrator's choice of Ask's model not routed, not kept, or kept by one replica only
  (`test_the_chosen_model_routes_ask_with_no_restart_and_is_kept`);
- a model that is not installed chosen, so Ask asks the model server for weights it never pulled
  (`test_a_model_not_installed_is_refused_with_nothing_changed`);
- a choice left standing after its model was removed (`test_a_choice_no_longer_installed_reads_as_not_chosen`);
- the change unaudited, or audited without who or what (`test_the_choice_is_audited_from_and_to`);
- the route open to a principal without `manage_models` (rule 4: `test_the_route_needs_manage_models`);
- the choice moving Ask to another engine, or the extraction model with it
  (`test_the_choice_changes_neither_the_engine_nor_extraction`).
"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
from adapters.model_litellm.stand_in import StandInGateway
from fastapi.testclient import TestClient
from schemas.domain import Principal
from services.api.app import app, get_principal
from services.api.config import DeploymentModels
from services.api.model_admin import (
    GatewayAdmin,
    InMemoryModelAdminAudit,
    Installed,
    ModelAdmin,
    ModelSettingsFile,
)
from services.api.model_routing import RoutedModel, routes_from_env

MASTER = "sk-stand-in-master"
ADMIN = Principal(
    id="admin-1", clearance="OFFICIAL", org_unit="u", roles=["osprey-admin"]
)
ANALYST = Principal(
    id="analyst-1", clearance="OFFICIAL", org_unit="u", roles=["analyst"]
)

TINY, MICRO, SMALL_H = "granite4:tiny-h", "granite4:micro", "granite4:small-h"
LOCAL_MODELS = models = DeploymentModels(
    extraction=TINY,
    vision="moondream:1.8b-v2-q4_K_M",
    transcription="Systran/faster-whisper-tiny.en",
    embedding="all-minilm:22m-l6-v2-fp16",
    ask=MICRO,
)
#: As the render tells the Conduit (Amendment 17 decision 2): small-h installed beside the two defaults.
ENVIRON = {"OSPREY_LOCAL_MODELS": f"{TINY},{MICRO},{SMALL_H}"}


class World:
    def __init__(self, tmp_path: Path, environ: dict[str, str] | None = None) -> None:
        self.folder = tmp_path / "model-settings"
        self.audit = InMemoryModelAdminAudit()
        self.environ = ENVIRON if environ is None else environ
        self.gateway = StandInGateway(
            master_key=MASTER, salt_key="salt-one", providers={}
        )
        self.admin = self.make_admin()

    def make_admin(self) -> ModelAdmin:
        http = httpx.AsyncClient(
            base_url="http://litellm:4000",
            transport=self.gateway.transport(),
            headers={"Authorization": f"Bearer {MASTER}"},
        )
        return ModelAdmin(
            installed=Installed.from_env(LOCAL_MODELS, self.environ),
            settings_file=ModelSettingsFile(self.folder),
            gateway=GatewayAdmin(http),
            audit=self.audit,
        )

    def ask_model(self, admin: ModelAdmin | None = None) -> str:
        """The model `RoutedModel.choose` reaches for Ask, as the model call runs it."""
        routed = RoutedModel(
            object(), routes=routes_from_env(LOCAL_MODELS, self.environ)
        )  # type: ignore[arg-type]
        routed.follow((admin or self.admin).routes)
        return routed.choose("ask", asked="what the caller names", handling=None).model


@pytest.fixture
def world(tmp_path: Path) -> Iterator[World]:
    w = World(tmp_path)
    app.state.model_admin = w.admin
    app.dependency_overrides[get_principal] = lambda: ADMIN
    yield w
    app.dependency_overrides.clear()
    app.state.model_admin = None


@pytest.fixture
def client(world: World) -> TestClient:
    return TestClient(app)


def test_a_running_conduit_routes_ask_to_its_own_model(tmp_path: Path) -> None:
    """The defect Amendment 17 found: `Installed.from_env` named no Ask model, so Ask ran on tiny-h."""
    world = World(tmp_path)
    assert world.ask_model() == MICRO
    assert world.admin.routes().locals["ask"] == MICRO


def test_the_installed_models_are_read_from_the_render(tmp_path: Path) -> None:
    world = World(tmp_path)
    assert world.admin.installed_models() == [TINY, MICRO, SMALL_H]
    # Absent (a render before Amendment 17): the extraction and Ask models, which are always installed.
    assert World(tmp_path / "b", environ={}).admin.installed_models() == [TINY, MICRO]


def test_the_chosen_model_routes_ask_with_no_restart_and_is_kept(
    world: World, client: TestClient
) -> None:
    answer = client.put("/v1/admin/models/ask", json={"model": SMALL_H})
    assert answer.status_code == 200, answer.text
    assert answer.json()["ask"] == {
        "installed": [TINY, MICRO, SMALL_H],
        "chosen": SMALL_H,
        "runs_on": SMALL_H,
        "default": MICRO,
    }
    assert world.ask_model() == SMALL_H
    # Another replica (a second Conduit on the same models file) reads it too.
    assert world.ask_model(world.make_admin()) == SMALL_H
    # None goes back to osprey.yaml's.
    assert client.put("/v1/admin/models/ask", json={"model": None}).status_code == 200
    assert world.ask_model() == MICRO


@pytest.mark.parametrize(
    "model", ["granite4:1b", "qwen2.5:7b-instruct", "llama3.1:8b", ""]
)
def test_a_model_not_installed_is_refused_with_nothing_changed(
    world: World, client: TestClient, model: str
) -> None:
    answer = client.put("/v1/admin/models/ask", json={"model": model})
    assert answer.status_code in (409, 422), answer.text
    if answer.status_code == 409:
        body = answer.json()["detail"]
        assert (
            body["error"] == "model_admin_refused" and "not installed" in body["detail"]
        ), body
    assert world.ask_model() == MICRO
    assert client.get("/v1/admin/models").json()["ask"]["chosen"] is None


def test_a_choice_no_longer_installed_reads_as_not_chosen(
    world: World, client: TestClient
) -> None:
    """C-0320's rule: removed with the server command (its line gone from `OSPREY_LOCAL_MODELS`), the stored
    choice stays in the file but is not used, and the view says which model Ask runs on."""
    assert (
        client.put("/v1/admin/models/ask", json={"model": SMALL_H}).status_code == 200
    )
    removed = World(
        world.folder.parent, environ={"OSPREY_LOCAL_MODELS": f"{TINY},{MICRO}"}
    )
    assert removed.ask_model() == MICRO
    assert removed.admin.view().ask.model_dump() == {
        "installed": [TINY, MICRO],
        "chosen": SMALL_H,
        "runs_on": MICRO,
        "default": MICRO,
    }


def test_the_choice_is_audited_from_and_to(world: World, client: TestClient) -> None:
    client.put("/v1/admin/models/ask", json={"model": SMALL_H})
    client.put("/v1/admin/models/ask", json={"model": "granite4:1b"})
    entries = [e for e in world.audit.entries if e.action == "ask_model_changed"]
    assert len(entries) == 2, world.audit.entries
    done, refused = entries
    assert done.by == ADMIN.id and done.outcome == "done"
    assert done.changes == {"ask": {"from": MICRO, "to": SMALL_H}}
    assert refused.outcome.startswith("refused"), refused


def test_the_route_needs_manage_models(world: World, client: TestClient) -> None:
    app.dependency_overrides[get_principal] = lambda: ANALYST
    answer = client.put("/v1/admin/models/ask", json={"model": SMALL_H})
    assert (
        answer.status_code == 403
        and answer.json()["detail"]["right"] == "manage_models"
    ), answer.text
    assert world.ask_model() == MICRO
    assert not world.audit.entries


def test_the_choice_changes_neither_the_engine_nor_extraction(
    world: World, client: TestClient
) -> None:
    client.put("/v1/admin/models/ask", json={"model": SMALL_H})
    routes = world.admin.routes()
    assert routes.default_for("ask") == "local"
    assert routes.locals["extraction"] == TINY
    # The view's local models stay the four shown roles until Admin › Models shows Ask (step 5).
    assert "ask" not in world.admin.view().local_models
