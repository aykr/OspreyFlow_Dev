"""ADR-095 Amendment 3 (landing M step 1; the owner's R112 and R129): one model catalogue, shipped with the release
(`packages/schemas/model_catalogue.yaml`), holds every model a deployment may use, and each job's shipped default. Changing a model
afterwards is a catalogue entry and a setting; nothing else names one.

Which test fails if it is broken (rule 12):
- an entry without its pin, its size, its publisher, origin or licence, or with a key nobody reads   -> test_the_reader_refuses_*
- a job with no model, or a default naming a model that is not catalogued or cannot do that job       -> test_the_reader_refuses_*
- the catalogue's pins drifting from the licence register's                                          -> test_every_model_is_in_the_register_at_its_pin
- the shipped defaults not the catalogue's (Ask on its own job, step 1 the extraction model's)         -> test_the_shipped_defaults_are_the_catalogues
- a setting naming a model outside the catalogue, or one for a job it cannot do                       -> test_a_setting_off_the_catalogue_is_refused,
                                                                                                         test_a_model_for_a_job_it_cannot_do_is_refused
- the old tables (`EXTRACTION_MODELS` and its kind) kept as a second list instead of read from here    -> test_the_old_tables_are_the_catalogues
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml
from pydantic import ValidationError
from schemas.deployment import (
    EMBEDDING_MODELS,
    EXTRACTION_MODELS,
    GPU_EXTRACTION_MODEL,
    TRANSCRIPTION_MODEL_REVISIONS,
    VISION_MODELS,
    ModelsConfig,
)
from schemas.model_catalogue import CATALOGUE_PATH, ModelCatalogue, load_catalogue

from tools.layout import BUILD

JOBS = {
    "ask",
    "extraction",
    "vision",
    "embedding",
    "transcription",
    "conformance",
    "ci_pipeline",
}


def _shipped() -> dict:
    return yaml.safe_load(CATALOGUE_PATH.read_text(encoding="utf-8"))


def _read(document: dict) -> ModelCatalogue:
    return ModelCatalogue.model_validate(document)


def test_the_shipped_catalogue_reads_and_names_every_job() -> None:
    catalogue = load_catalogue()
    assert catalogue.models, "the catalogue holds no model"
    assert {job for model in catalogue.models for job in model.jobs} == JOBS
    # One file, beside its reader, inside the package every image copies whole.
    assert CATALOGUE_PATH.name == "model_catalogue.yaml"
    assert (
        CATALOGUE_PATH.parent
        == Path(__file__).resolve().parents[3]
        / "OspreyFlow_Core"
        / "packages"
        / "schemas"
    )


@pytest.mark.parametrize(
    "missing", ["digest", "download_bytes", "publisher", "origin", "licence", "jobs"]
)
def test_the_reader_refuses_an_entry_without_a_field(missing: str) -> None:
    document = _shipped()
    del document["models"][0][missing]
    with pytest.raises(ValidationError):
        _read(document)


@pytest.mark.parametrize(
    "party",
    [
        "IBM",  # the string Amendment 3 held, before ADR-154
        {"name": "IBM", "country": "USA"},
        {"name": "IBM", "country": "us"},
        {"name": "", "country": "US"},
        {"name": "IBM"},
        {
            "name": "IBM",
            "country": "US",
            "read": "a page",
        },  # the register's, not the catalogue's
    ],
)
def test_a_party_is_a_name_and_a_two_letter_country(party: object) -> None:
    """ADR-154 decision 3: a model's publisher and origin are each `{name, country}`, the country an ISO
    3166-1 alpha-2 code or null (not yet read)."""
    for role in ("publisher", "origin"):
        document = _shipped()
        document["models"][0][role] = party
        with pytest.raises(ValidationError):
            _read(document)
    document = _shipped()
    document["models"][0]["origin"] = {"name": "Someone", "country": None}
    _read(document)


def test_the_reader_refuses_a_key_nobody_reads() -> None:
    document = _shipped()
    document["models"][0]["offered_to_analysts"] = True
    with pytest.raises(ValidationError):
        _read(document)


def test_the_reader_refuses_a_model_named_twice() -> None:
    document = _shipped()
    document["models"].append(dict(document["models"][0]))
    with pytest.raises(ValidationError, match="names .* twice"):
        _read(document)


def test_the_reader_refuses_a_job_with_no_model() -> None:
    document = _shipped()
    document["models"] = [m for m in document["models"] if "vision" not in m["jobs"]]
    with pytest.raises(ValidationError, match="vision"):
        _read(document)


@pytest.mark.parametrize(
    ("job", "model", "says"),
    [
        ("ask", "not-a-model:1b", "not in the model catalogue"),
        ("extraction", "moondream:1.8b-v2-q4_K_M", "cannot do extraction"),
    ],
)
def test_the_reader_refuses_a_default_it_cannot_honour(
    job: str, model: str, says: str
) -> None:
    document = _shipped()
    document["defaults"][job] = model
    with pytest.raises(ValidationError, match=says):
        _read(document)


def test_the_reader_refuses_a_gpu_default_that_cannot_extract() -> None:
    document = _shipped()
    document["gpu_defaults"]["extraction"] = "all-minilm:22m-l6-v2-fp16"
    with pytest.raises(ValidationError, match="cannot do extraction"):
        _read(document)


def test_every_model_is_in_the_register_at_its_pin() -> None:
    """The licence register (`spec/LICENCE_REGISTER.yaml`, the owner's) and the catalogue name each model once, at one pin."""
    register = yaml.safe_load(
        (BUILD / "spec" / "LICENCE_REGISTER.yaml").read_text(encoding="utf-8")
    )
    pins = {
        row["name"]: (row["pin"], row["licence"])
        for row in register["rows"]
        if row.get("kind") == "weight"
    }
    for model in load_catalogue().models:
        assert model.name in pins, f"{model.name} has no row in the licence register"
        assert pins[model.name] == (model.digest, model.licence), model.name


def test_the_shipped_defaults_are_the_catalogues() -> None:
    catalogue = load_catalogue()
    models = ModelsConfig()
    # R129 (step 2): Ask has a model of its own, and the settings take each job's from the catalogue.
    assert models.ask == catalogue.defaults["ask"]
    assert models.extraction == catalogue.defaults["extraction"]
    assert models.vision == catalogue.defaults["vision"]
    assert models.embedding == catalogue.defaults["embedding"]
    assert models.transcription == catalogue.defaults["transcription"]
    assert GPU_EXTRACTION_MODEL == catalogue.gpu_defaults["extraction"]


@pytest.mark.parametrize(
    "field", ["extraction", "vision", "embedding", "transcription"]
)
def test_a_setting_off_the_catalogue_is_refused(field: str) -> None:
    with pytest.raises(ValidationError, match="not in the model catalogue"):
        ModelsConfig(**{field: "llama3.1:8b"})


@pytest.mark.parametrize(
    ("field", "model"),
    [
        ("embedding", "granite4:micro"),
        ("transcription", "moondream:1.8b-v2-q4_K_M"),
        ("extraction", "moondream:1.8b-v2-q4_K_M"),
        ("vision", "granite4:tiny-h"),
        ("extraction", "granite4:1b"),
        ("extraction", "smollm2:360m"),
    ],
)
def test_a_model_for_a_job_it_cannot_do_is_refused(field: str, model: str) -> None:
    with pytest.raises(ValidationError, match=f"cannot do {field}"):
        ModelsConfig(**{field: model})


def test_the_old_tables_are_the_catalogues() -> None:
    catalogue = load_catalogue()

    def pins(job: str) -> dict[str, str]:
        return {m.name: m.digest for m in catalogue.models if job in m.jobs}

    assert EXTRACTION_MODELS == pins("extraction")
    assert VISION_MODELS == pins("vision")
    assert EMBEDDING_MODELS == pins("embedding")
    assert TRANSCRIPTION_MODEL_REVISIONS == pins("transcription")


def test_doctor_reads_the_gpu_model_its_memory_and_the_smaller_model_from_the_catalogue() -> (
    None
):
    """The host CLI imports no `schemas` (ADR-114 decision 3): doctor reads the same file with
    PyYAML, beside its own editable checkout, and names no model of its own."""
    import ast

    from ospreyflow import doctor

    catalogue = load_catalogue()
    gpu = catalogue.gpu_defaults["extraction"]
    assert doctor.CATALOGUE_FILE.resolve() == CATALOGUE_PATH
    assert doctor.GPU_EXTRACTION_MODEL == gpu
    assert doctor.SMALLER_EXTRACTION_MODEL == catalogue.defaults["extraction"]
    entry = catalogue.get(gpu)
    assert entry is not None and doctor.MIN_GPU_MEMORY_GB == entry.needs_gpu_gb
    source = Path(doctor.__file__).read_text(encoding="utf-8")
    literals = {
        n.value
        for n in ast.walk(ast.parse(source))
        if isinstance(n, ast.Constant) and isinstance(n.value, str)
    }
    assert not literals & {m.name for m in catalogue.models}, (
        "doctor names a model of its own"
    )


def _string_literals(path: str) -> set[str]:
    import ast

    tree = ast.parse(Path(path).read_text(encoding="utf-8"))
    return {
        n.value
        for n in ast.walk(tree)
        if isinstance(n, ast.Constant) and isinstance(n.value, str)
    }


def test_an_install_says_each_extraction_models_size_from_the_catalogue() -> None:
    """What an install says while it waits (build order step 25 (a)): the size is the catalogue's
    download, in GB to one place, for every model the catalogue gives extraction; the module names
    no model of its own."""
    from harness import model_downloads

    catalogue = load_catalogue()
    for model in catalogue.for_job("extraction"):
        size = f"({model.download_bytes / 1e9:.1f} GB)"
        assert f"{model.name} {size}" in model_downloads.downloading_models_words(
            [model.name]
        ), model.name
    assert not _string_literals(model_downloads.__file__) & {
        m.name for m in catalogue.models
    }


def test_the_developer_stack_is_the_catalogues() -> None:
    """The developer stack's two hand-written files, which `tools.model_names_check` leaves to this
    test: every model `dev.yaml` pulls, at the catalogue's pin; whisper's commit, the catalogue's;
    every model the dev gateway routes, the catalogue's (ADR-095 Amendment 3)."""
    import re

    from tools.layout import CORE

    catalogue = load_catalogue()
    pins = {m.name: m.digest for m in catalogue.models}
    dev = (CORE / "deploy/compose/dev.yaml").read_text(encoding="utf-8")
    pulled = re.findall(r"pull_and_verify ([\w.:/-]+) ([0-9a-f]{12})\b", dev)
    assert pulled, "dev.yaml pulls nothing: the pattern no longer reads it"
    assert all(pins.get(name) == pin for name, pin in pulled), pulled
    whisper = catalogue.defaults["transcription"]
    assert f'expected="{pins[whisper]}"' in dev
    gateway = yaml.safe_load(
        (CORE / "deploy/compose/litellm_config.yaml").read_text(encoding="utf-8")
    )
    routed = [entry["model_name"] for entry in gateway["model_list"]]
    assert routed and set(routed) <= set(pins), routed


def _ci_model_problems(workflow: str, gateway_routes: list[str]) -> list[str]:
    """What is wrong with CI's model step, read from the `conformance-model` job alone: each model it
    pulls is catalogued at its pin; it pulls the model its suite calls and the embed model; and CI's
    gateway routes that model. Which model the suite calls follows CO3g's setting on that job
    (`tests/conformance/model_port/model_setting.py`; R172): with `OSPREY_CONFORMANCE_SETTING: ci`
    the catalogue's CI pipeline model, without it the catalogue's conformance model."""
    import re

    catalogue = load_catalogue()
    pins = {m.name: m.digest for m in catalogue.models}
    job = (yaml.safe_load(workflow).get("jobs") or {}).get("conformance-model")
    if not isinstance(job, dict):
        return ["CI has no conformance-model job"]
    setting = str((job.get("env") or {}).get("OSPREY_CONFORMANCE_SETTING", ""))
    runs = "\n".join(str(step.get("run", "")) for step in job.get("steps") or [])
    pulled = re.findall(
        r"^\s*pull_and_verify ([\w.:/-]+) ([0-9a-f]{12})\s*$", runs, re.MULTILINE
    )
    found = [] if pulled else ["CI pulls no model: the pattern no longer reads it"]
    found += [
        f"CI pulls {name} at {pin}, not a catalogued model at its pin"
        for name, pin in pulled
        if pins.get(name) != pin
    ]
    if setting == "ci":
        wanted, words = catalogue.defaults["ci_pipeline"], "the CI pipeline model"
    elif setting == "":
        wanted, words = catalogue.defaults["conformance"], "the conformance model"
    else:
        return [*found, f"OSPREY_CONFORMANCE_SETTING={setting!r} is not a setting"]
    names = {name for name, _ in pulled}
    if wanted not in names:
        found.append(f"CI does not pull {words} {wanted}, which its suite calls")
    embed = catalogue.defaults["embedding"]
    if embed not in names:
        found.append(f"CI does not pull the embed model {embed}")
    if wanted not in gateway_routes:
        found.append(f"CI's gateway does not route {words} {wanted}")
    return found


def _ci_inputs() -> tuple[str, list[str]]:
    from tools.layout import CORE

    workflow = (BUILD.parent / ".github" / "workflows" / "ci.yml").read_text(
        encoding="utf-8"
    )
    gateway = yaml.safe_load(
        (CORE / "deploy/compose/litellm_config.yaml").read_text(encoding="utf-8")
    )
    return workflow, [entry["model_name"] for entry in gateway["model_list"]]


def test_ci_pulls_and_routes_the_catalogues_conformance_model_at_its_pin() -> None:
    """FIX_M_PROBE cause 8: CI's model step still pulled qwen2.5:0.5b-instruct after the catalogue
    moved the conformance model to granite4:1b, so the gateway answered 404 for it, and nothing
    tested the workflow against the catalogue (rule 12). Red until the owner's combined CI diff
    (landing C2+RE+M) is applied; it follows CO3g's setting once that is applied too (R172)."""
    assert _ci_model_problems(*_ci_inputs()) == []


GRANITE_1B = "pull_and_verify granite4:1b 26e4cb132798"
SMOLLM = "pull_and_verify smollm2:360m 297281b699fc"
MINILM = "pull_and_verify all-minilm:22m-l6-v2-fp16 1b226e2802db"
ROUTES = ["granite4:1b", "smollm2:360m", "all-minilm:22m-l6-v2-fp16"]


def _workflow(
    setting: str | None, pulls: list[str], *, elsewhere: list[str] = ()
) -> str:
    """A workflow in `ci.yml`'s own shape: the `conformance-model` job, its `env` (with CO3g's
    setting when given) and its pulls in a step's `run: |` block; and another job's pulls."""
    env = "      VALKEY_HOST: localhost\n" + (
        f"      OSPREY_CONFORMANCE_SETTING: {setting}\n" if setting is not None else ""
    )
    run = "".join(f"          {line}\n" for line in pulls)
    other = "".join(f"          {line}\n" for line in elsewhere)
    return (
        "name: ci\njobs:\n"
        "  conformance-model:\n    runs-on: [self-hosted]\n    env:\n"
        + env
        + "    steps:\n"
        "      - name: Start Ollama and pull this job's pinned models\n        run: |\n"
        + run
        + "  another-job:\n    runs-on: [self-hosted]\n    steps:\n"
        "      - name: something else\n        run: |\n          true\n" + other
    )


@pytest.mark.parametrize(
    ("setting", "pulls"),
    [(None, [GRANITE_1B, MINILM]), ("ci", [SMOLLM, MINILM])],
    ids=["no-setting-conformance-model", "ci-setting-ci-pipeline-model"],
)
def test_the_ci_model_check_passes_each_settings_own_shape(
    setting: str | None, pulls: list[str]
) -> None:
    """R172: without CO3g's setting the job pulls the conformance model and the embed model; with
    `OSPREY_CONFORMANCE_SETTING: ci` it pulls the CI pipeline model and the embed model."""
    assert _ci_model_problems(_workflow(setting, pulls), ROUTES) == []


@pytest.mark.parametrize(
    ("setting", "pulls", "expected"),
    [
        # The wrong model for each setting (R172 item 2).
        (None, [SMOLLM, MINILM], "does not pull the conformance model granite4:1b"),
        (
            "ci",
            [GRANITE_1B, MINILM],
            "does not pull the CI pipeline model smollm2:360m",
        ),
        # The embed model missing, under each.
        (None, [GRANITE_1B], "does not pull the embed model"),
        ("ci", [SMOLLM], "does not pull the embed model"),
        # Off the catalogue, or off its pin.
        (
            None,
            ["pull_and_verify qwen2.5:0.5b-instruct a8b0c5157701", MINILM],
            "not a catalogued",
        ),
        ("ci", ["pull_and_verify smollm2:360m 000000000000", MINILM], "at its pin"),
        # A setting CO3g never gives.
        ("small", [SMOLLM, MINILM], "is not a setting"),
    ],
    ids=[
        "no-setting-ci-model",
        "ci-setting-conformance-model",
        "no-setting-no-embed",
        "ci-setting-no-embed",
        "the-old-model",
        "a-moved-pin",
        "an-unknown-setting",
    ],
)
def test_the_ci_model_check_fails_for_each_planted_fault(
    setting: str | None, pulls: list[str], expected: str
) -> None:
    """Each fault in the workflow's own shape, beside the clean shape for the same setting (the test
    above), so each red is the plant's (rule 15)."""
    found = _ci_model_problems(_workflow(setting, pulls), ROUTES)
    assert any(expected in p for p in found), found


@pytest.mark.parametrize(
    ("setting", "pulls", "model"),
    [
        (None, [GRANITE_1B, MINILM], "granite4:1b"),
        ("ci", [SMOLLM, MINILM], "smollm2:360m"),
    ],
    ids=["no-setting", "ci-setting"],
)
def test_the_ci_model_check_wants_the_job_s_model_routed_and_pulled_in_that_job(
    setting: str | None, pulls: list[str], model: str
) -> None:
    unrouted = _ci_model_problems(
        _workflow(setting, pulls), [r for r in ROUTES if r != model]
    )
    assert any("does not route" in p and model in p for p in unrouted), unrouted
    # Pulled by another job only: the job that runs the suite does not have it.
    moved = _ci_model_problems(
        _workflow(setting, pulls[1:], elsewhere=pulls[:1]), ROUTES
    )
    assert any(model in p and "does not pull" in p for p in moved), moved


def test_the_catalogue_is_r129s() -> None:
    """The owner's R129 (landing M step 2): Ask and Ask to search default to granite4:micro,
    extraction to granite4:tiny-h, on the CPU and on an NVIDIA GPU alike; the small slot (the model
    port's proof) is granite4:1b; granite4:small-h is catalogued as needing a GPU of 24 GB or more and
    is never a default; Qwen is gone, and 350m was never catalogued."""
    catalogue = load_catalogue()
    assert catalogue.defaults["ask"] == "granite4:micro"
    assert catalogue.defaults["extraction"] == "granite4:tiny-h"
    assert catalogue.gpu_defaults["extraction"] == "granite4:tiny-h"
    assert (
        catalogue.gpu_defaults.get("ask", catalogue.defaults["ask"]) == "granite4:micro"
    )
    assert catalogue.defaults["conformance"] == "granite4:1b"
    small = catalogue.get("granite4:small-h")
    assert small is not None and small.needs_gpu_gb == 24
    defaults = {*catalogue.defaults.values(), *catalogue.gpu_defaults.values()}
    assert "granite4:small-h" not in defaults
    names = {m.name for m in catalogue.models}
    assert not any(n.startswith("qwen") for n in names), names
    assert "granite4:350m" not in names
    pins = {m.name: m.digest for m in catalogue.models}
    assert pins["granite4:micro"] == "89962fcc7523"
    assert pins["granite4:tiny-h"] == "566b725534ea"
    assert pins["granite4:1b"] == "26e4cb132798"
    assert pins["granite4:small-h"] == "2f8a7367d441"


# --- ADR-095 Amendment 4 (C-0320): retired models -------------------------------------------------


def test_each_retired_model_names_a_catalogued_successor_and_is_never_a_model() -> None:
    catalogue = load_catalogue()
    names = {m.name for m in catalogue.models}
    assert catalogue.retired == {
        "qwen2.5:7b-instruct": "granite4:tiny-h",
        "qwen2.5:14b-instruct": "granite4:tiny-h",
        "qwen2.5:0.5b-instruct": "granite4:1b",
    }
    assert not set(catalogue.retired) & names
    assert set(catalogue.retired.values()) <= names


def test_a_retired_name_still_a_model_or_with_an_uncatalogued_successor_is_refused() -> (
    None
):
    document = _shipped()
    document["retired"] = {"granite4:micro": "granite4:tiny-h"}
    with pytest.raises(ValidationError, match="retired"):
        _read(document)
    document["retired"] = {"qwen2.5:7b-instruct": "nowhere:1b"}
    with pytest.raises(ValidationError, match="not in the model catalogue"):
        _read(document)


def test_a_retired_name_reads_as_not_named_and_says_so() -> None:
    catalogue = load_catalogue()
    models = ModelsConfig(extraction="qwen2.5:7b-instruct")
    assert models.extraction == catalogue.defaults["extraction"]
    assert "extraction" not in models.model_fields_set
    (notice,) = models.retired_notices
    assert notice == (
        "models.extraction names qwen2.5:7b-instruct, which this release no longer ships; it runs "
        "granite4:tiny-h. Remove the line from osprey.yaml to stop this notice."
    )
    assert ModelsConfig().retired_notices == []


def test_an_old_v0_4_12_file_reaches_micro_for_ask() -> None:
    """The v0.4.12 install's own `osprey.yaml` (every model named, the 7b for extraction): read
    today, extraction runs tiny-h and Ask micro, as R129 means, and one notice is said."""
    from schemas.deployment import OspreyConfig

    from tools.layout import BUILD

    raw = yaml.safe_load(
        (BUILD / "tests/fixtures/deployment_v0_4_12/osprey.yaml").read_text(
            encoding="utf-8"
        )
    )
    config = OspreyConfig.model_validate(raw)
    assert config.extraction_model == "granite4:tiny-h"
    assert config.ask_model == "granite4:micro"
    assert [n.split(",")[0] for n in config.models.retired_notices] == [
        "models.extraction names qwen2.5:7b-instruct"
    ]


def test_a_name_never_catalogued_is_still_refused() -> None:
    with pytest.raises(ValidationError, match="not in the model catalogue"):
        ModelsConfig(extraction="llama3.1:8b")
