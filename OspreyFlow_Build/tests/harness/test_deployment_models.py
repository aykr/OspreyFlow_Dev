"""ADR-095: a deployment's models are its own, chosen on the Models screen, never the conformance
ones. What a mistake would do, and the case that catches it:

- an extraction model nobody pinned reaching a deployment (`test_a_model_off_the_list_is_refused`);
- the product shipping with the small test model again (`test_the_shipped_defaults_are_r129s`);
- the choice written to `osprey.yaml` but not pulled, routed or told to the Conduit
  (`test_the_render_pulls_routes_and_names_the_chosen_model`), or its context left at Ollama's
  small default, so a long email is cut inside the model where nobody sees it;
- the developer stack made to download the deployment's models
  (`..._is_the_developer_stacks_plus_the_deployments_own`);
- a service passing a conformance model to analysts' work again
  (`test_no_service_uses_a_conformance_model`).
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml
from harness.render import (
    _OLLAMA_PULL_SCRIPT,
    render,
    render_litellm_config,
    render_ollama_pull_script,
)
from pydantic import ValidationError

from schemas.deployment import EXTRACTION_MODELS, ModelsConfig, OspreyConfig
from tools.layout import CORE


def test_the_shipped_defaults_are_r129s() -> None:
    models = ModelsConfig()
    assert models.extraction == "granite4:tiny-h"
    assert models.ask == "granite4:micro"
    assert models.vision == "moondream:1.8b-v2-q4_K_M"
    assert models.transcription == "Systran/faster-whisper-tiny.en"
    assert EXTRACTION_MODELS["granite4:tiny-h"] == "566b725534ea"
    assert EXTRACTION_MODELS["granite4:small-h"] == "2f8a7367d441"


# granite4:1b is catalogued, for the conformance proof alone; granite4:350m never was (R129).
@pytest.mark.parametrize(
    "name", ["granite4:1b", "granite4:350m", "llama3.1:8b", "anything"]
)
def test_a_model_off_the_list_is_refused(name: str) -> None:
    with pytest.raises(ValidationError):
        ModelsConfig(extraction=name)  # type: ignore[arg-type]


def _chosen(name: str = "granite4:small-h") -> OspreyConfig:
    return OspreyConfig(models=ModelsConfig(extraction=name))  # type: ignore[arg-type]


def test_the_render_pulls_routes_and_names_the_chosen_model() -> None:
    config = _chosen()
    rendered = render(config, allow_unpinned=True).artefacts
    compose = yaml.safe_load(rendered["compose.yaml"])
    assert (
        "pull_and_verify granite4:small-h 2f8a7367d441\n"
        in compose["services"]["ollama-models"]["command"][0]
    )
    routes = {
        m["model_name"]: m["litellm_params"]
        for m in yaml.safe_load(render_litellm_config(config))["model_list"]
    }
    assert routes["granite4:small-h"]["model"] == "ollama_chat/granite4:small-h"
    assert routes["granite4:small-h"]["num_ctx"] == 32768
    env = rendered["deployment.env"]
    assert "OSPREY_EXTRACTION_MODEL=granite4:small-h" in env
    assert "OSPREY_VISION_MODEL=moondream:1.8b-v2-q4_K_M" in env
    assert "OSPREY_TRANSCRIPTION_MODEL=Systran/faster-whisper-tiny.en" in env
    assert "OSPREY_EMBEDDING_MODEL=all-minilm:22m-l6-v2-fp16" in env


def test_the_rendered_pull_is_the_developer_stacks_plus_the_deployments_own() -> None:
    """The developer stack and CI keep pulling the small pinned models only (ADR-020); a
    deployment adds exactly its own extraction and Ask models, verified the same way."""
    script = render_ollama_pull_script(OspreyConfig())
    own = (
        "pull_and_verify granite4:tiny-h 566b725534ea\n",
        "pull_and_verify granite4:micro 89962fcc7523\n",
    )
    assert script.replace(own[0], "").replace(own[1], "") == _OLLAMA_PULL_SCRIPT
    for line in own:
        assert script.index(line) < script.index("wait\n")


_CONFORMANCE_NAMES = re.compile(
    r"\bCONFORMANCE_(?:MODEL|VISION_MODEL|TRANSCRIBE_MODEL|EMBED_MODEL)\b"
)


def test_no_service_uses_a_conformance_model() -> None:
    """`adapters/model_litellm`'s own rule: a conformance name is never a caller's outside the
    conformance suite. Shown red against `services/api/app.py` before ADR-095."""
    offenders = [
        p.relative_to(CORE).as_posix()
        for p in sorted((CORE / "services").rglob("*.py"))
        if _CONFORMANCE_NAMES.search(p.read_text(encoding="utf-8"))
    ]
    assert offenders == []


def test_the_choices_and_their_pins_are_one_list() -> None:
    """A model offered on the Models screen without a pin could not be verified, and a pin with no
    choice is dead weight. Since ADR-095 Amendment 3 both are the model catalogue's: a setting is
    checked against the catalogue's models for its job (each with its pin), and the tables are read
    from it (`tests/schemas/test_model_catalogue.py`). Here: a pinned choice is accepted, an unpinned
    one refused, for every job."""
    from schemas.deployment import EMBEDDING_MODELS, TRANSCRIPTION_MODELS, VISION_MODELS

    for field, table in (
        ("extraction", EXTRACTION_MODELS),
        ("vision", VISION_MODELS),
        ("transcription", dict.fromkeys(TRANSCRIPTION_MODELS)),
        ("embedding", EMBEDDING_MODELS),
    ):
        for name in table:
            assert getattr(ModelsConfig(**{field: name}), field) == name
        with pytest.raises(ValidationError):
            ModelsConfig(**{field: "unpinned:1b"})


def test_the_model_server_never_prunes_a_download_in_progress() -> None:
    """A user's install failed with `Error: rename .../blobs/sha256-c5396e06...-partial ...: no such
    file or directory` (15 October 2026). `ollama` and `ollama-models` (ADR-114 Amendment 7) run
    two Ollama servers on one model volume, and a server prunes blobs no manifest names when it
    starts — a download's `-partial` file among them. So when `ollama` started, or restarted, while
    `ollama-models` was still pulling, the pull lost its file. Reproduced with the pinned image: a
    second server started mid-pull gives exactly that error; with `OLLAMA_NOPRUNE=1` the pull
    completes. The serving instance never pulls, so it never needs to prune."""
    compose = yaml.safe_load(
        render(OspreyConfig(), allow_unpinned=True).artefacts["compose.yaml"]
    )
    services = compose["services"]
    assert "ollama-models" in services, (
        "the premise: a separate step downloads the models"
    )
    assert services["ollama-models"]["volumes"] == services["ollama"]["volumes"]
    assert services["ollama"].get("environment", {}).get("OLLAMA_NOPRUNE") == "1"


# The review of M step 1 (23:22), S1: the render with the model catalogue (ADR-095 Amendment 3) was
# pinned here to the render before it, so step 2's swap would change these lines on purpose and
# nothing else would. Step 2 (R129) changed them: the conformance model is granite4:1b, extraction
# tiny-h and Ask micro by default; small-h named carries Ask with it (ADR-135 Amendment 16).
_BEFORE_PULLS = [
    "pull_and_verify granite4:1b 26e4cb132798",
    "pull_and_verify all-minilm:22m-l6-v2-fp16 1b226e2802db",
    "pull_and_verify moondream:1.8b-v2-q4_K_M c865c80afc38",
]
_BEFORE_ROUTES = [
    ("granite4:1b", "ollama_chat/granite4:1b", None),
    ("all-minilm:22m-l6-v2-fp16", "ollama/all-minilm:22m-l6-v2-fp16", None),
    ("moondream:1.8b-v2-q4_K_M", "ollama_chat/moondream:1.8b-v2-q4_K_M", None),
    ("Systran/faster-whisper-tiny.en", "openai/Systran/faster-whisper-tiny.en", None),
]


@pytest.mark.parametrize(
    ("extraction", "own"),
    [
        (
            None,
            [
                ("granite4:tiny-h", "566b725534ea", 32768),
                ("granite4:micro", "89962fcc7523", 32768),
            ],
        ),
        ("granite4:small-h", [("granite4:small-h", "2f8a7367d441", 32768)]),
    ],
    ids=["shipped", "small-h-named"],
)
def test_the_catalogues_render_is_r129s(
    extraction: str | None, own: list[tuple[str, str, int]]
) -> None:
    config = OspreyConfig() if extraction is None else _chosen(extraction)
    pulls = [
        line
        for line in render_ollama_pull_script(config).splitlines()
        if line.startswith("pull_and_verify ")
    ]
    assert pulls == [
        *_BEFORE_PULLS,
        *(f"pull_and_verify {name} {pin}" for name, pin, _ in own),
    ]
    routes = [
        (
            e["model_name"],
            e["litellm_params"]["model"],
            e["litellm_params"].get("num_ctx"),
        )
        for e in yaml.safe_load(render_litellm_config(config))["model_list"]
    ]
    assert routes == [
        *((name, f"ollama_chat/{name}", context) for name, _, context in own),
        *_BEFORE_ROUTES,
    ]
    from harness.render import _OLLAMA_HEALTHCHECK

    assert _OLLAMA_HEALTHCHECK == [
        "CMD-SHELL",
        "ollama list | grep -q granite4:1b && ollama list | grep -q all-minilm:22m-l6-v2-fp16",
    ]


def test_the_vision_and_embedding_settings_are_pulled_and_routed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The review of M step 1, S5: with a second model catalogued for vision and for embedding (as
    step 2 may add), choosing it in `osprey.yaml` pulls and routes it, as the Conduit is told it; the
    default it replaces is neither pulled nor routed."""
    from harness import render as rendering
    from schemas import deployment
    from schemas.model_catalogue import ModelCatalogue, load_catalogue

    document = load_catalogue().model_dump()
    common = {
        "source": "ollama",
        "download_bytes": 1,
        "publisher": {"name": "x", "country": "US"},
        "origin": {"name": "x", "country": "US"},
    }
    document["models"] = [
        *document["models"],
        {
            **common,
            "name": "vision-two:1b",
            "digest": "a" * 12,
            "licence": "MIT",
            "jobs": ["vision"],
        },
        {
            **common,
            "name": "embed-two:1b",
            "digest": "b" * 12,
            "licence": "MIT",
            "jobs": ["embedding"],
        },
    ]
    catalogue = ModelCatalogue.model_validate(document)
    monkeypatch.setattr(deployment, "_CATALOGUE", catalogue)
    monkeypatch.setattr(rendering, "_CATALOGUE", catalogue)
    config = OspreyConfig(
        models=ModelsConfig(vision="vision-two:1b", embedding="embed-two:1b")
    )
    pulls = [
        line
        for line in render_ollama_pull_script(config).splitlines()
        if line.startswith("pull_and_verify ")
    ]
    assert "pull_and_verify vision-two:1b aaaaaaaaaaaa" in pulls
    assert "pull_and_verify embed-two:1b bbbbbbbbbbbb" in pulls
    assert not any("moondream" in p or "all-minilm" in p for p in pulls), pulls
    routes = {
        e["model_name"]: e["litellm_params"]["model"]
        for e in yaml.safe_load(render_litellm_config(config))["model_list"]
    }
    assert routes["vision-two:1b"] == "ollama_chat/vision-two:1b"
    assert routes["embed-two:1b"] == "ollama/embed-two:1b"
    assert not {"moondream:1.8b-v2-q4_K_M", "all-minilm:22m-l6-v2-fp16"} & set(routes)


# --- Ask's own model (landing M step 2; R129), point 1: the setting, the render, the Conduit's config ---------


def _catalogue_with_an_ask_model(monkeypatch: pytest.MonkeyPatch) -> None:
    """A catalogue with a second model that may do `ask` alone, as R129's micro will be."""
    from harness import render as rendering
    from schemas import deployment
    from schemas.model_catalogue import ModelCatalogue, load_catalogue

    document = load_catalogue().model_dump()
    document["models"] = [
        *document["models"],
        {
            "name": "ask-two:1b",
            "source": "ollama",
            "digest": "c" * 12,
            "download_bytes": 1,
            "publisher": {"name": "x", "country": "US"},
            "origin": {"name": "x", "country": "US"},
            "licence": "MIT",
            "context_tokens": 8192,
            "jobs": ["ask"],
        },
    ]
    catalogue = ModelCatalogue.model_validate(document)
    monkeypatch.setattr(deployment, "_CATALOGUE", catalogue)
    monkeypatch.setattr(rendering, "_CATALOGUE", catalogue)


def test_ask_has_its_own_setting_and_its_own_gpu_default() -> None:
    from schemas.model_catalogue import load_catalogue

    catalogue = load_catalogue()
    assert ModelsConfig().ask == catalogue.defaults["ask"]
    assert OspreyConfig().ask_model == catalogue.defaults["ask"]
    gpu = OspreyConfig.model_validate({"resources": {"gpu": "nvidia"}})
    assert gpu.ask_model == catalogue.gpu_defaults["ask"]
    # Review2's S3: a GPU deployment naming its extraction model keeps Ask on it, as
    # `extraction_model` keeps extraction on it (`test_gpu_render.py`).
    tiny = OspreyConfig.model_validate(
        {"resources": {"gpu": "nvidia"}, "models": {"extraction": "granite4:tiny-h"}}
    )
    assert (tiny.extraction_model, tiny.ask_model) == ("granite4:tiny-h",) * 2
    named = OspreyConfig.model_validate(
        {"resources": {"gpu": "nvidia"}, "models": {"ask": catalogue.defaults["ask"]}}
    )
    assert named.ask_model == catalogue.defaults["ask"]
    # An `osprey.yaml` naming its extraction model and not Ask's routes Ask as before: on it.
    extraction = OspreyConfig(models=ModelsConfig(extraction="granite4:small-h"))
    assert extraction.ask_model == "granite4:small-h"
    with pytest.raises(ValidationError, match="cannot do ask"):
        ModelsConfig(ask="moondream:1.8b-v2-q4_K_M")


def test_the_conduit_is_told_the_ask_model() -> None:
    env = render(OspreyConfig(), allow_unpinned=True).artefacts["deployment.env"]
    assert f"OSPREY_ASK_MODEL={OspreyConfig().ask_model}" in env.splitlines()


def test_an_ask_model_of_its_own_is_pulled_and_routed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _catalogue_with_an_ask_model(monkeypatch)
    config = OspreyConfig(models=ModelsConfig(ask="ask-two:1b"))
    assert "pull_and_verify ask-two:1b cccccccccccc" in render_ollama_pull_script(
        config
    )
    routes = {
        e["model_name"]: e["litellm_params"]
        for e in yaml.safe_load(render_litellm_config(config))["model_list"]
    }
    assert routes["ask-two:1b"]["model"] == "ollama_chat/ask-two:1b"
    assert routes["ask-two:1b"]["num_ctx"] == 8192


def test_an_ask_model_that_is_the_extraction_model_is_pulled_and_routed_once() -> None:
    config = OspreyConfig(models=ModelsConfig(ask="granite4:tiny-h"))
    assert config.ask_model == config.extraction_model
    script = render_ollama_pull_script(config)
    assert script.count(f"pull_and_verify {config.ask_model} ") == 1
    names = [
        e["model_name"]
        for e in yaml.safe_load(render_litellm_config(config))["model_list"]
    ]
    assert names.count(config.ask_model) == 1


def test_the_conduit_reads_the_ask_model(monkeypatch: pytest.MonkeyPatch) -> None:
    from services.api.config import DeploymentModels

    monkeypatch.delenv("OSPREY_ASK_MODEL", raising=False)
    assert DeploymentModels.from_env().ask == ModelsConfig().ask
    monkeypatch.setenv("OSPREY_ASK_MODEL", "ask-two:1b")
    assert DeploymentModels.from_env().ask == "ask-two:1b"


def test_a_refresh_rewrites_the_ask_models_line() -> None:
    from scripts import refresh

    assert "OSPREY_ASK_MODEL" in refresh._MODEL_LINES


# --- Several local models (ADR-135 Amendment 17; landing M step 4; C-0433) ----------------------------------

TINY, MICRO, SMALL_H = "granite4:tiny-h", "granite4:micro", "granite4:small-h"


def test_models_local_lists_the_installed_models() -> None:
    """The extraction and Ask models are always installed, first, and each model once."""
    assert OspreyConfig().installed_models == [TINY, MICRO]
    assert OspreyConfig(models=ModelsConfig(local=[SMALL_H])).installed_models == [
        TINY,
        MICRO,
        SMALL_H,
    ]
    listed = OspreyConfig(models=ModelsConfig(local=[MICRO, SMALL_H, TINY, SMALL_H]))
    assert listed.installed_models == [TINY, MICRO, SMALL_H]


@pytest.mark.parametrize(
    ("name", "reason"),
    [
        ("moondream:1.8b-v2-q4_K_M", "cannot do ask or extraction"),
        ("granite4:1b", "cannot do ask or extraction"),
        ("llama3.1:8b", "is not in the model catalogue"),
        ("granite4:350m", "is not in the model catalogue"),
    ],
)
def test_a_local_model_off_the_catalogue_or_unfit_for_ask_is_refused(
    name: str, reason: str
) -> None:
    """A vision model, the conformance model, an uncatalogued tag: none may be a local model for Ask,
    each refused for its own reason (review2's S2; rule 15: the plant fails by the branch it claims)."""
    with pytest.raises(ValidationError, match=reason):
        ModelsConfig(local=[name])


def test_a_retired_local_model_is_dropped_and_said() -> None:
    """C-0320's rule, as for every other model setting (ADR-095 Amendment 4)."""
    models = ModelsConfig.model_validate({"local": ["qwen2.5:14b-instruct", SMALL_H]})
    assert models.local == [SMALL_H]
    assert any(
        "models.local names qwen2.5:14b-instruct" in n for n in models.retired_notices
    )


def test_every_installed_model_is_pulled_routed_and_told_to_the_conduit() -> None:
    config = OspreyConfig(models=ModelsConfig(local=[SMALL_H]))
    script = render_ollama_pull_script(config)
    for name in (TINY, MICRO, SMALL_H):
        assert (
            script.count(f"pull_and_verify {name} {EXTRACTION_MODELS[name]}\n") == 1
        ), name
    routes = {
        e["model_name"]: e["litellm_params"]
        for e in yaml.safe_load(render_litellm_config(config))["model_list"]
    }
    assert routes[SMALL_H] == {
        "model": f"ollama_chat/{SMALL_H}",
        "api_base": routes[TINY]["api_base"],
        "num_ctx": 32768,
    }
    env = render(config, allow_unpinned=True).artefacts["deployment.env"].splitlines()
    assert f"OSPREY_LOCAL_MODELS={TINY},{MICRO},{SMALL_H}" in env
    shipped = (
        render(OspreyConfig(), allow_unpinned=True)
        .artefacts["deployment.env"]
        .splitlines()
    )
    assert f"OSPREY_LOCAL_MODELS={TINY},{MICRO}" in shipped


def test_a_refresh_rewrites_the_local_models_line(tmp_path: Path) -> None:
    """`start --build` brings the line up to date from `osprey.yaml`, as the other model lines. Not
    merely that the refresh knows the key: a key it strips and never writes back drops the line from
    every refreshed deployment (found by `test_refresh_plain_lines.py`, 7 December; rule 12)."""
    from scripts import refresh

    rendered = render(OspreyConfig(), allow_unpinned=True).artefacts
    for name in ("compose.yaml", "deployment.env"):
        (tmp_path / name).write_text(rendered[name], encoding="utf-8")
    (tmp_path / "litellm.yaml").write_text(
        render_litellm_config(OspreyConfig()), encoding="utf-8"
    )
    (tmp_path / "osprey.yaml").write_text(
        f"models:\n  local: [{SMALL_H}]\n", encoding="utf-8"
    )
    refresh._models_up_to_date(tmp_path)
    env = (tmp_path / "deployment.env").read_text(encoding="utf-8").splitlines()
    assert f"OSPREY_LOCAL_MODELS={TINY},{MICRO},{SMALL_H}" in env, env


def test_the_conduit_reads_the_installed_models(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from services.api.config import DeploymentModels

    monkeypatch.setenv("OSPREY_LOCAL_MODELS", f"{TINY},{MICRO},{SMALL_H}")
    assert DeploymentModels.from_env().installed == (TINY, MICRO, SMALL_H)
    monkeypatch.delenv("OSPREY_LOCAL_MODELS")
    shipped = DeploymentModels.from_env()
    assert shipped.installed == (shipped.extraction, shipped.ask)


def test_the_install_names_every_model_it_downloads() -> None:
    """Until Amendment 17 the install named the extraction model alone, while Ask's came down beside it."""
    from harness import model_downloads

    config = OspreyConfig(models=ModelsConfig(local=[SMALL_H]))
    words = model_downloads.downloading_models_words(config.installed_models)
    for name in (TINY, MICRO, SMALL_H):
        assert f"{name} ({model_downloads._download_size(name)})" in words, words
