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
- the value refused repeated in the answer, the audit or the history, so a key pasted into the field is kept and
  shown for good (ruling 22; `test_a_refused_model_is_never_repeated_back`);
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
from adapters.model_litellm.stand_in import StandInGateway, StandInProvider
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
GOOD = "sk-good-provider-key-for-tests"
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
        # A stand-in OpenAI that takes GOOD for the hosted engine's models (`test_model_admin_routes.py`'s).
        self.gateway = StandInGateway(
            master_key=MASTER,
            salt_key="salt-one",
            providers={
                "openai": StandInProvider(GOOD, frozenset({"gpt-x", "gpt-ask"}))
            },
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
    "model",
    ["granite4:1b", "qwen2.5:7b-instruct", "llama3.1:8b", ""],
    ids=["the-conformance-model", "a-retired-name", "an-uncatalogued-tag", "empty"],
)
def test_a_model_not_installed_is_refused_with_nothing_changed(
    world: World, client: TestClient, model: str
) -> None:
    """review2's S2: each case's status and reason pinned: 409, not installed, nothing changed."""
    answer = client.put("/v1/admin/models/ask", json={"model": model})
    assert answer.status_code == 409, answer.text
    body = answer.json()["detail"]
    assert (
        body["error"] == "model_admin_refused" and "is not installed" in body["detail"]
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


#: Synthetic, shaped as a hosted engine's key pasted into the model field by mistake (the clearing
#: review's M1): it must be repeated in none of the answer, the audit or the history.
PASTED_KEY = "sk-proj-" + "Zq7vXw2Lm9Tn4Rb8Kc1Hd6Gf3Js5Yp0Ua"


@pytest.mark.parametrize(
    "typed",
    [PASTED_KEY, f"{PASTED_KEY}:latest", PASTED_KEY * 100],
    ids=["key", "tag-shaped", "long"],
)
def test_a_refused_model_is_never_repeated_back(
    world: World, client: TestClient, typed: str
) -> None:
    """Ruling 22 (`06_DECISIONS.md`: "a typed model name is never echoed"): the refusal names no
    value, so a key pasted into the field is kept in no audit row and shown to no administrator."""
    secret = PASTED_KEY
    answer = client.put("/v1/admin/models/ask", json={"model": typed})
    assert answer.status_code == 409, answer.text
    assert secret not in answer.text
    # The installed models, which are safe to name, are still listed.
    assert "That model is not installed" in answer.json()["detail"]["detail"]
    assert all(m in answer.json()["detail"]["detail"] for m in (TINY, MICRO, SMALL_H))
    entries = [e for e in world.audit.entries if e.action == "ask_model_changed"]
    assert len(entries) == 1 and entries[0].outcome.startswith("refused")
    assert all(secret not in e.model_dump_json() for e in world.audit.entries)
    history = client.get("/v1/admin/models/history")
    assert history.status_code == 200 and "not installed" in history.text
    assert secret not in history.text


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
    # Ask a shown role since Amendment 18: the view names the model it runs on now.
    assert world.admin.view().local_models["ask"] == SMALL_H


# --- review2's M1 of step 4: the engines' `ask` models and `defaults.ask`, through ModelAdmin ----------------
# The twin of the defect above: `ModelAdmin.routes()` kept the shown roles alone, so a running Conduit
# dropped `models.defaults.ask` and each engine's own `ask` model, and Ask followed extraction's hosted
# engine even where `defaults.ask` said `local`. That is case material leaving against the setting.

import json

from schemas.domain import Handling
from schemas.model import ExtractionRequest, ExtractionResult
from services.api.datasets import Dataset, InMemoryDatasetStore

EGRESS = InMemoryDatasetStore()
EGRESS.add(
    Dataset(id="open", name="open", owning_unit="u", created_by="seed", egress="any",  # type: ignore[arg-type]
            created_at="2026-11-01T00:00:00Z")
)  # fmt: skip


def _hosted(
    defaults: dict[str, str],
    *,
    keyless_gemini: bool = False,
    vision_gemini: bool = False,
) -> dict[str, str]:
    """An `openai` engine with its own `ask` model, its key present, extraction's default on it, the
    handling code `P` sendable: the render's own environment for `Installed.from_env`."""
    engines = [{"name": "openai", "label": "OpenAI",
                "roles": {"extraction": "gpt-x", "ask": "gpt-ask"}}]  # fmt: skip
    if keyless_gemini:
        engines.append(
            {"name": "gemini", "label": "Gemini", "roles": {"ask": "gemini-flash"}}
        )
    keyed = {}
    if vision_gemini:
        # A keyed engine with neither an Ask nor an extraction model (review2's S1 of 5c).
        engines.append(
            {"name": "gemini", "label": "Gemini", "roles": {"vision": "gemini-vision"}}
        )
        keyed["OSPREY_MODEL_KEY_PRESENT_GEMINI"] = "yes"
    return {
        **keyed,
        **ENVIRON,
        "OSPREY_MODEL_ENGINES": json.dumps(engines),
        "OSPREY_MODEL_KEY_PRESENT_OPENAI": "yes",
        "OSPREY_MODEL_DEFAULTS": json.dumps(defaults),
        "OSPREY_MODELS_LOCAL_ONLY": "false",
        "OSPREY_SENDABLE_HANDLING_CODES": "P",
    }


class _Inner:
    def __init__(self) -> None:
        self.models: list[str] = []

    async def extract(self, req: ExtractionRequest) -> ExtractionResult:
        self.models.append(req.model)
        return ExtractionResult(document_id=req.document_id, model=req.model, data={})


async def _reached(world: World, role: str) -> str:
    """The model a request for `role` reaches, through `RoutedModel` following `ModelAdmin`'s routes, as
    `app.py` wires it, with sendable material from a dataset whose egress is `any`."""
    inner = _Inner()
    routed = RoutedModel(
        inner,  # type: ignore[arg-type]
        egress=EGRESS,
        routes=routes_from_env(LOCAL_MODELS, world.environ),
    )
    routed.follow(world.admin.routes)
    await routed.extract(
        ExtractionRequest(
            document_id="d", text="t", json_schema={}, model="asked:1", role=role,  # type: ignore[arg-type]
            handling=Handling(classification="OFFICIAL", handling_code="P", owning_unit="u",
                              originator="u"),
            datasets=["open"],
        )
    )  # fmt: skip
    return inner.models[0]


async def test_defaults_ask_local_keeps_ask_local_with_extraction_on_a_provider(
    tmp_path: Path,
) -> None:
    """review2's probe: extraction's material goes to the provider; Ask's, set `local`, does not."""
    world = World(tmp_path, environ=_hosted({"extraction": "openai", "ask": "local"}))
    assert (await _reached(world, "extraction")).endswith("gpt-x")
    assert await _reached(world, "ask") == MICRO


async def test_an_engines_own_ask_model_serves_ask(tmp_path: Path) -> None:
    world = World(tmp_path, environ=_hosted({"extraction": "openai", "ask": "openai"}))
    reached = await _reached(world, "ask")
    assert reached.endswith("gpt-ask") and not reached.endswith("gpt-x"), reached


async def test_a_defaults_ask_naming_a_keyless_engine_falls_back_to_local(
    tmp_path: Path,
) -> None:
    """Never to another engine (Amendment 16 decision 2): extraction's `openai` is not Ask's."""
    world = World(
        tmp_path,
        environ=_hosted({"extraction": "openai", "ask": "gemini"}, keyless_gemini=True),
    )
    assert await _reached(world, "ask") == MICRO


def test_a_change_of_asks_default_engine_is_audited(tmp_path: Path) -> None:
    """With `ask` routed, a change of its default is an egress change: audited as every other role's."""
    world = World(tmp_path, environ=_hosted({"extraction": "openai", "ask": "local"}))
    app.state.model_admin = world.admin
    app.dependency_overrides[get_principal] = lambda: ADMIN
    try:
        answer = TestClient(app).put(
            "/v1/admin/models/defaults",
            json={"defaults": {"extraction": "openai", "ask": "openai"}},
        )
    finally:
        app.dependency_overrides.clear()
        app.state.model_admin = None
    assert answer.status_code == 200, answer.text
    changed = [e for e in world.audit.entries if e.action == "default_changed"]
    assert changed and changed[-1].changes == {
        "ask": {"from": "local", "to": "openai"}
    }, changed


async def test_the_choice_leaves_a_hosted_engine_as_it_was(tmp_path: Path) -> None:
    """review2's S1: Ask's default engine follows extraction's hosted one (no `defaults.ask`). Choosing
    Ask's local model changes neither that engine nor where sendable material goes."""
    from pydantic import SecretStr

    world = World(tmp_path, environ=_hosted({"extraction": "openai"}))
    # The key entered in Admin › Models, as a deployment's administrator enters it (Amendment 2): a key
    # only `deployment.env` declares is not recorded when the models file is first written, and reads
    # as none from then on, whatever the change (reported, 7 December; not this amendment's).
    await world.admin.set_key("admin-1", "openai", SecretStr(GOOD))
    before = (world.admin.routes().default_for("ask"), await _reached(world, "ask"))
    assert before[0] == "openai" and before[1].endswith("gpt-ask"), before
    await world.admin.set_ask_model("admin-1", SMALL_H)
    assert (
        world.admin.routes().default_for("ask"),
        await _reached(world, "ask"),
    ) == before
    assert (await _reached(world, "extraction")).endswith("gpt-x")


async def test_the_choice_refuses_an_installed_model_the_catalogue_does_not_give_ask(
    tmp_path: Path,
) -> None:
    """review2's S4: installed (the render's list names it) but not a model for Ask: refused, as the
    settings refuse it, with nothing changed."""
    from services.api.model_admin import ModelAdminRefused

    world = World(
        tmp_path,
        environ={"OSPREY_LOCAL_MODELS": f"{TINY},{MICRO},moondream:1.8b-v2-q4_K_M"},
    )
    with pytest.raises(ModelAdminRefused, match="cannot do ask") as refused:
        await world.admin.set_ask_model("admin-1", "moondream:1.8b-v2-q4_K_M")
    assert refused.value.status == 409
    assert world.ask_model() == MICRO


async def test_the_key_path_says_which_model_ask_was_chosen_in_admin(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """ADR-114 Amendment 51: `ospreyflow models remove` refuses the model Ask's choice names, read through
    `python -m services.api.model_keys status` (`ask:model <name>`); with none chosen, no such line."""
    from services.api import model_keys

    class _Audit(InMemoryModelAdminAudit):
        async def close(self) -> None:
            pass

    world = World(tmp_path)

    async def admin(*, reconcile: bool = True):  # type: ignore[no-untyped-def]
        return world.admin, httpx.AsyncClient(), _Audit()

    monkeypatch.setattr(model_keys, "_admin", admin)
    assert await model_keys._run(["status"]) == 0
    assert "ask:model" not in capsys.readouterr().out
    await world.admin.set_ask_model("admin-1", SMALL_H)
    assert await model_keys._run(["status"]) == 0
    assert f"ask:model {SMALL_H}" in capsys.readouterr().out.splitlines()
