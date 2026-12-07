"""Ask a shown role, and *Admin › Models* told what runs here (`06_DECISIONS.md` ADR-135 Amendment 18; the owner's
landing M step 5; review2's S1 and S2 of step 4; the conductor's 09:08 ruling).

Every case goes through `Installed.from_env` and `ModelAdmin`, the path a running Conduit takes (Amendment 17's
lesson): the status (`model_status`) and the analyst's offer (`ModelRoutes.offered`) are read from
`ModelAdmin.routes()`, and the page's facts from `ModelAdmin.view()`.

What a mistake would do, and the case that catches it (rule 12):
- Ask's material leaving, unsaid on the status page (`test_the_status_discloses_where_asks_material_goes`);
- Ask's row missing, or an engine's Ask model unshown (`test_the_status_shows_asks_row_and_each_engines_ask_model`);
- the analyst's engine choice for Ask showing extraction's (`test_the_offer_lists_ask_as_its_own_role`);
- *Admin › Models* showing a model's facts that are not the catalogue's, or a model that does not run here
  (`test_on_this_service_is_each_model_that_runs_here_with_the_catalogues_facts`);
- a first change losing a key with no warning (`test_the_engines_whose_key_only_deployment_env_declares_are_named`).
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml
from services.api.model_routing import model_status

from tests.services.api.test_model_admin_ask import (
    ENVIRON,
    MICRO,
    SMALL_H,
    TINY,
    World,
    _hosted,
)
from tools.layout import CORE

CATALOGUE = yaml.safe_load(
    (CORE / "packages" / "schemas" / "model_catalogue.yaml").read_text(encoding="utf-8")
)
BY_NAME = {m["name"]: m for m in CATALOGUE["models"]}


def _status(world: World):  # type: ignore[no-untyped-def]
    return model_status(world.admin.routes())


@pytest.mark.parametrize(
    ("defaults", "sent", "may"),
    [
        # Ask on the provider, extraction here: only Ask's material is sent.
        (
            {"extraction": "local", "ask": "openai"},
            "to openai for ask",
            "for extraction",
        ),
        # Ask following extraction's provider: both are sent.
        ({"extraction": "openai"}, "to openai for extraction and ask", None),
        # Ask kept here, extraction sent: Ask's may be sent when an analyst chooses the engine.
        (
            {"extraction": "openai", "ask": "local"},
            "to openai for extraction",
            "to openai for ask",
        ),
    ],
    ids=["ask-only", "both", "ask-may"],
)
def test_the_status_discloses_where_asks_material_goes(
    tmp_path: Path, defaults: dict[str, str], sent: str, may: str | None
) -> None:
    _, _, notice = _status(World(tmp_path, environ=_hosted(defaults)))
    assert notice is not None and f"is sent {sent}" in notice, notice
    if may is not None:
        assert "may be sent" in notice and may in notice, notice


def test_the_status_shows_asks_row_and_each_engines_ask_model(tmp_path: Path) -> None:
    statuses, engines, _ = _status(
        World(tmp_path, environ=_hosted({"extraction": "openai", "ask": "openai"}))
    )
    ask = next(s for s in statuses if s.role == "ask")
    assert (
        ask.runs_at == "openai"
        and ask.model.endswith("gpt-ask")
        and ask.local_model == MICRO
    )
    by_name = {e.name: e for e in engines}
    assert by_name["openai"].models["ask"].endswith("gpt-ask")
    assert "ask" in by_name["openai"].default_for
    assert by_name["local"].models["ask"] == MICRO
    # Here, with no provider: Ask's row runs on this deployment, on its own model.
    statuses, _, notice = _status(World(tmp_path / "b"))
    ask = next(s for s in statuses if s.role == "ask")
    assert (ask.runs_at, ask.model, notice) == ("this deployment", MICRO, None)


def test_the_offer_lists_ask_as_its_own_role(tmp_path: Path) -> None:
    offered = {
        o.name: o
        for o in World(
            tmp_path, environ=_hosted({"extraction": "openai", "ask": "local"})
        )
        .admin.routes()
        .offered()
    }
    assert "ask" in offered["local"].roles and "ask" in offered["local"].default_for
    assert (
        "ask" in offered["openai"].roles and "ask" not in offered["openai"].default_for
    )
    assert "extraction" in offered["openai"].default_for
    # An engine with no `ask` model still serves Ask with its extraction model (Amendment 16 decision 2).
    extraction_only = World(tmp_path / "b", environ=_hosted({"extraction": "openai"}))
    roles = {o.name: o for o in extraction_only.admin.routes().offered()}["openai"]
    assert "ask" in roles.roles and "ask" in roles.default_for


def test_on_this_service_is_each_model_that_runs_here_with_the_catalogues_facts(
    tmp_path: Path,
) -> None:
    world = World(tmp_path)  # small-h installed beside the two defaults (`ENVIRON`)
    view = world.admin.view()
    entries = {e.name: e for e in view.on_this_service}
    expected = [TINY, MICRO, SMALL_H, "moondream:1.8b-v2-q4_K_M", "all-minilm:22m-l6-v2-fp16",
                "Systran/faster-whisper-tiny.en", "granite4:1b"]  # fmt: skip
    assert [e.name for e in view.on_this_service] == expected
    for name, entry in entries.items():
        held = BY_NAME[name]
        assert (
            entry.download_bytes == held["download_bytes"]
            and entry.digest == held["digest"]
        ), name
        assert entry.publisher.model_dump() == held["publisher"], name
        assert entry.origin.model_dump() == held["origin"], name
        assert entry.licence == held["licence"] and entry.context_tokens == held.get(
            "context_tokens"
        ), name
        assert entry.needs_gpu_gb == held.get("needs_gpu_gb"), name
        assert list(entry.jobs) == list(held["jobs"]), name
    assert entries[TINY].used_for == ["extraction"]
    assert entries[MICRO].used_for == ["ask"]
    assert entries[SMALL_H].used_for == []  # installed for Ask, not chosen
    assert entries["granite4:1b"].used_for == ["conformance"]
    assert [n for n, e in entries.items() if e.may_answer_ask] == [TINY, MICRO, SMALL_H]
    assert [n for n, e in entries.items() if e.ask_runs_on] == [MICRO]
    assert view.local_models["ask"] == MICRO and set(view.local_models) == {
        "extraction", "ask", "vision", "transcription", "embedding"
    }  # fmt: skip


async def test_choosing_asks_model_moves_its_job_on_this_service(
    tmp_path: Path,
) -> None:
    world = World(tmp_path)
    await world.admin.set_ask_model("admin-1", SMALL_H)
    entries = {e.name: e for e in world.admin.view().on_this_service}
    assert entries[SMALL_H].used_for == ["ask"] and entries[SMALL_H].ask_runs_on
    assert entries[MICRO].used_for == [] and not entries[MICRO].ask_runs_on


async def test_the_engines_whose_key_only_deployment_env_declares_are_named(
    tmp_path: Path,
) -> None:
    """The conductor's 09:08 ruling: before the first change, each such engine is named, so the page can say it
    will need its key entered again. Once the models file is written, there is nothing left to warn of."""
    world = World(tmp_path, environ=_hosted({"extraction": "openai"}))
    assert world.admin.view().keys_to_enter_again == ["openai"]
    assert World(tmp_path / "b", environ=ENVIRON).admin.view().keys_to_enter_again == []
    await world.admin.set_ask_model("admin-1", SMALL_H)
    assert world.admin.view().keys_to_enter_again == []


# --- review2's S1 and S2 of step 5b: the notice held to the router; the effective defaults beside the configured ones --------

from schemas.domain import Handling
from services.api.datasets import Dataset
from services.api.model_routing import (
    SHOWN_ROLES,
    EngineRefused,
    RoutedModel,
    what_leaves,
)

_HANDLING = Handling(
    classification="OFFICIAL", handling_code="P", owning_unit="u", originator="u"
)
_HELD = {"open": Dataset(id="open", name="open", owning_unit="u", created_by="seed", egress="any",  # type: ignore[arg-type]
                         created_at="2026-11-01T00:00:00Z")}  # fmt: skip


@pytest.mark.parametrize(
    ("defaults", "keyless"),
    [
        ({"extraction": "local", "ask": "openai"}, False),
        ({"extraction": "openai"}, False),
        ({"extraction": "openai", "ask": "local"}, False),
        (
            {"extraction": "openai", "ask": "gemini"},
            True,
        ),  # Ask's default keyless: it runs here
        # Review2's S1 of 5c: Ask's default keyed, with no model for Ask nor an extraction one: it runs here.
        ({"extraction": "openai", "ask": "gemini"}, "vision"),
    ],
    ids=["ask-only", "both", "ask-may", "keyless-default", "keyed-no-ask-model"],
)
def test_what_may_leave_is_what_the_router_sends(
    tmp_path: Path, defaults: dict[str, str], keyless: bool | str
) -> None:
    """The notice's "is sent" and "may be sent" are the router's own choices, role by role and engine by engine,
    so a later change to routing that the notice does not follow is caught. Two plants, each red in a case of its
    own: the configured default read for the router's (`[both]`: only where Ask follows extraction can the two
    readings differ for an engine that serves the role), and an engine with no key listed (`[keyless-default]`)."""
    environ = _hosted(
        defaults, keyless_gemini=keyless is True, vision_gemini=keyless == "vision"
    )
    world = World(tmp_path, environ=environ)
    routes = world.admin.routes()
    routed = RoutedModel(object(), routes=routes)  # type: ignore[arg-type]
    sent, may = what_leaves(routes)
    for role in SHOWN_ROLES:
        if role == "embedding":
            continue
        chosen = routed.choose(
            role, "asked", _HANDLING, datasets=["open"], held=_HELD
        ).engine
        for engine in routes.engines.values():
            by_default = chosen == engine.name
            assert (role in sent.get(engine.name, [])) == by_default, (
                role,
                engine.name,
                sent,
            )
            try:
                routed.choose(
                    role,
                    "asked",
                    _HANDLING,
                    engine=engine.name,
                    datasets=["open"],
                    held=_HELD,
                )
                reachable = True
            except EngineRefused:
                reachable = False
            listed = role in sent.get(engine.name, []) or role in may.get(
                engine.name, []
            )
            assert listed == reachable, (role, engine.name, sent, may)


def test_the_view_gives_the_effective_default_beside_the_configured_one(
    tmp_path: Path,
) -> None:
    """Review2's S2: a configured default whose engine has no key runs here; the view says both."""
    world = World(
        tmp_path,
        environ=_hosted({"extraction": "openai", "ask": "gemini"}, keyless_gemini=True),
    )
    view = world.admin.view()
    assert view.defaults.get("ask") == "gemini"
    assert view.effective_defaults["ask"] == "local"
    assert view.effective_defaults["extraction"] == "openai"
    assert set(view.effective_defaults) == set(SHOWN_ROLES)
