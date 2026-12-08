"""CO3g's acceptance: CI's `conformance-model` job checks the pipeline with a small pinned model,
and the deployment model's golden-set recall is release evidence (the owner, 27 November 2026,
option (a)).

**The setting.** `OSPREY_CONFORMANCE_SETTING=ci` (`model_setting.py`) chooses CI's model for the
pipeline tests and skips `test_golden_set_recall_has_not_regressed`, saying why. Unset (or empty) is
every other run: ADR-020's pinned model, and the recall test runs. Any other value is refused, so a
mistyped setting neither skips the recall test nor quietly runs another model. The runner's own
variables (`CI`, `GITHUB_ACTIONS`, …) choose nothing.

**Each claim is read at its real call site** (rule 15). The pipeline tests and the recall test are
run as pytest runs them, in a process of their own, against a gateway stand-in over HTTP that
records the model each request names. The stand-in refuses what the real gateway refuses here: a key
that is not its own, and a model `deploy/compose/litellm_config.yaml` (the file CI's job mounts) has
no route for. The end-to-end exit criterion needs ArcadeDB, so it is called with its stores stood in
and stopped at its extraction call.

**The bound on CI's route is only a bound if the gateway sends it on.** The stand-in does not read
it, and cannot show that. `gateway_cap_capture.json` is what the LiteLLM release CI runs sent a
stand-in engine (`measure_gateway_cap.py`), and a case here holds it to the gateway CI names.

**No live model, no store.** The release command's cases run it against stand-ins for the gateway
and for Ollama, which answers with another manifest, a model held partly on the CPU, or no loaded
model, and each is refused with nothing written. What a record says of the checkout it measured is
read from real git, in a checkout of the test's own.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections.abc import Callable, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import Any

import pytest
import yaml
from tools import licence_register as reg
from tools.layout import BUILD, CORE

from adapters.model_litellm import CONFORMANCE_EMBED_MODEL, CONFORMANCE_MODEL
from schemas.deployment import EXTRACTION_MODELS
from tests.port_guard import outside_reserved

SETTING = "OSPREY_CONFORMANCE_SETTING"
REASON = (
    "recall is measured on the deployment model as release evidence (the owner, 27 November)"
)
GOLDEN = "tests/golden/test_golden_set.py"
RECALL_TEST = "test_golden_set_recall_has_not_regressed"
PIPELINE = (
    ("tests/scenarios/test_witness_statement_extraction.py", None),
    (
        "tests/conformance/model_port/test_suite.py",
        "test_extract_returns_data_conforming_to_the_requested_schema",
    ),
)
#: What a GitHub runner sets. None of them is the setting, so none of them may choose anything.
RUNNER = {
    "CI": "true",
    "GITHUB_ACTIONS": "true",
    "GITHUB_JOB": "conformance-model",
    "GITHUB_WORKFLOW": "ci",
    "RUNNER_NAME": "GitHub Actions 4",
    "RUNNER_ENVIRONMENT": "github-hosted",
}
#: Values near `ci` that are not it.
NOT_THE_SETTING = ("CI", "1", "true", " ci", "ci ", "ci-small", "off")
KEY = "sk-ospreyflow-dev"
PEOPLE = ["Dana MERCER", "Callum PRICE", "Susan OKAFOR"]
DIFF = BUILD / "process" / "lanes" / "v062" / "CO3G_CI_MODEL.diff"
CI_YML = CORE.parent / ".github" / "workflows" / "ci.yml"
LITELLM_CONFIG = CORE / "deploy" / "compose" / "litellm_config.yaml"
RL2 = BUILD / "process" / "lanes" / "v062" / "slices" / "RL2.md"
CAPTURE = Path(__file__).with_name("gateway_cap_capture.json")


def _ci_model() -> tuple[str, str]:
    from adapters.model_litellm import CI_PIPELINE_MODEL, CI_PIPELINE_MODEL_MANIFEST

    return CI_PIPELINE_MODEL, CI_PIPELINE_MODEL_MANIFEST


def _routes() -> dict[str, dict[str, Any]]:
    document = yaml.safe_load(LITELLM_CONFIG.read_text(encoding="utf-8"))
    return {entry["model_name"]: entry["litellm_params"] for entry in document["model_list"]}


# --- the gateway stand-in ------------------------------------------------------------------------


@dataclass
class Gateway:
    port: int = 0
    asked: list[str] = field(default_factory=list)
    refused: list[str] = field(default_factory=list)


@pytest.fixture
def gateway() -> Iterator[Gateway]:
    seen = Gateway()
    routed = set(_routes())

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args: Any) -> None:
            pass

        def _answer(self, status: int, body: dict[str, Any]) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self) -> None:  # noqa: N802
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if self.headers.get("Authorization") != f"Bearer {KEY}":
                self._answer(401, {"error": {"message": "invalid key"}})
                return
            if self.path != "/chat/completions" or body["model"] not in routed:
                seen.refused.append(str(body.get("model")))
                self._answer(400, {"error": {"message": "Invalid model name passed in"}})
                return
            seen.asked.append(body["model"])
            properties = body["response_format"]["json_schema"]["schema"]["properties"]
            content: dict[str, Any] = (
                {"persons_mentioned": PEOPLE}
                if "persons_mentioned" in properties
                else {"name": "Owen Wilson"}
            )
            self._answer(200, {"choices": [{"message": {"content": json.dumps(content)}}]})

    server = outside_reserved(lambda: ThreadingHTTPServer(("127.0.0.1", 0), Handler))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    seen.port = server.server_address[1]
    try:
        yield seen
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


# --- running a test as pytest runs it ------------------------------------------------------------


def _run(
    tmp_path: Path,
    gateway: Gateway,
    target: str,
    *,
    extra: dict[str, str],
    only: str | None = None,
) -> tuple[subprocess.CompletedProcess[str], list[tuple[str, str, str]]]:
    """`target` in a pytest of its own, with the setting and the runner's variables exactly as
    `extra` gives them (CI's job sets the setting for this file too, so neither is inherited), and
    each case's `(name, outcome, message)` from its JUnit report."""
    left_out = {SETTING, "PYTEST_ADDOPTS", "PYTEST_CURRENT_TEST", *RUNNER}
    environment = {k: v for k, v in os.environ.items() if k not in left_out}
    environment.update(
        LITELLM_HOST="127.0.0.1",
        LITELLM_PORT=str(gateway.port),
        LITELLM_API_KEY=KEY,
        NO_PROXY="127.0.0.1",
        ARCADEDB_HTTP_PORT="9",
        POSTGRES_PORT="9",
    )
    environment.update(extra)
    report = tmp_path / "report.xml"
    report.unlink(missing_ok=True)
    command = [
        sys.executable,
        "-m",
        "pytest",
        "-c",
        str(BUILD / "pytest.ini"),
        "-p",
        "no:cacheprovider",
        f"--junitxml={report}",
        str(BUILD / target),
    ]
    if only:
        command += ["-k", only]
    done = subprocess.run(  # noqa: S603
        command, cwd=CORE, env=environment, capture_output=True, text=True, timeout=300
    )
    cases: list[tuple[str, str, str]] = []
    if report.exists():
        for case in ET.parse(report).getroot().iter("testcase"):  # noqa: S314 - our own report
            outcome, message = "passed", ""
            for child in case:
                if child.tag in ("skipped", "failure", "error"):
                    outcome, message = child.tag, child.get("message", "")
            cases.append((case.get("name", ""), outcome, message))
    return done, cases


# --- the setting chooses the model ---------------------------------------------------------------


@pytest.mark.parametrize("environment", [{}, {SETTING: ""}, RUNNER], ids=["unset", "empty", "ci"])
def test_without_the_setting_the_pipeline_model_is_adr_020s_pin(
    environment: dict[str, str],
) -> None:
    from tests.conformance.model_port.model_setting import pipeline_model, under_ci_setting

    assert under_ci_setting(environment) is False
    assert pipeline_model(environment) == CONFORMANCE_MODEL


def test_under_the_setting_the_pipeline_model_is_cis_small_one() -> None:
    from tests.conformance.model_port.model_setting import pipeline_model, under_ci_setting

    name, _ = _ci_model()
    assert under_ci_setting({SETTING: "ci"}) is True
    assert pipeline_model({SETTING: "ci"}) == name
    assert name != CONFORMANCE_MODEL
    assert name not in EXTRACTION_MODELS, "CI's model is never a model a deployment may choose"


@pytest.mark.parametrize("value", NOT_THE_SETTING)
def test_any_other_value_is_refused_by_name(value: str) -> None:
    from tests.conformance.model_port.model_setting import pipeline_model, under_ci_setting

    for read in (under_ci_setting, pipeline_model):
        with pytest.raises(ValueError, match=SETTING):
            read({SETTING: value})


@pytest.mark.parametrize(("target", "only"), PIPELINE, ids=["witness-statement", "suite-extract"])
@pytest.mark.parametrize("under_ci", [True, False], ids=["ci-setting", "no-setting"])
def test_each_pipeline_test_asks_the_model_the_setting_chooses(
    tmp_path: Path, gateway: Gateway, target: str, only: str | None, under_ci: bool
) -> None:
    expected = _ci_model()[0] if under_ci else CONFORMANCE_MODEL
    done, cases = _run(
        tmp_path, gateway, target, only=only, extra={SETTING: "ci"} if under_ci else RUNNER
    )
    assert done.returncode == 0, done.stdout + done.stderr
    assert any(outcome == "passed" for _, outcome, _ in cases), cases
    assert set(gateway.asked) == {expected}, (gateway.asked, gateway.refused)
    assert gateway.refused == []


@pytest.mark.parametrize("under_ci", [True, False], ids=["ci-setting", "no-setting"])
async def test_the_end_to_end_exit_criterion_extracts_with_the_model_the_setting_chooses(
    monkeypatch: pytest.MonkeyPatch, under_ci: bool
) -> None:
    from tests.scenarios import test_phase6_extraction_and_resolution as exit_criterion

    if under_ci:
        monkeypatch.setenv(SETTING, "ci")
    else:
        monkeypatch.delenv(SETTING, raising=False)
    asked: list[str] = []

    class _Asked(Exception):
        pass

    @asynccontextmanager
    async def stood_in(*args: Any, **kwargs: Any) -> Any:
        yield object()

    class _NoCache:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def aclose(self) -> None:
            pass

    async def recording(*args: Any, **kwargs: Any) -> Any:
        asked.append(kwargs["extraction_model"])
        raise _Asked

    for name, value in (
        ("arcadedb_adapter", stood_in),
        ("model_litellm_adapter", stood_in),
        ("Valkey", _NoCache),
        ("ValkeyWorkingSetStore", lambda client: object()),
        ("WorkingSetService", lambda *args: object()),
        ("run_extraction", recording),
    ):
        monkeypatch.setattr(exit_criterion, name, value)

    with pytest.raises(_Asked):
        await exit_criterion.test_phase6_exit_criterion_end_to_end()
    assert asked == [_ci_model()[0] if under_ci else CONFORMANCE_MODEL]


# --- the recall test is skipped under CI's setting, and nowhere else ------------------------------


def test_under_the_setting_the_recall_test_is_skipped_in_words_and_asks_no_model(
    tmp_path: Path, gateway: Gateway
) -> None:
    done, cases = _run(tmp_path, gateway, GOLDEN, extra={SETTING: "ci", **RUNNER})
    assert done.returncode == 0, done.stdout + done.stderr
    assert cases == [(RECALL_TEST, "skipped", REASON)]
    assert gateway.asked == [] and gateway.refused == []


@pytest.mark.parametrize(
    "extra",
    [{}, {SETTING: ""}, RUNNER, {SETTING: "", **RUNNER}],
    ids=["unset", "empty", "on-a-runner", "empty-on-a-runner"],
)
def test_without_the_setting_the_recall_test_runs_on_adr_020s_pin(
    tmp_path: Path, gateway: Gateway, extra: dict[str, str]
) -> None:
    from tests.golden.harness import N_RUNS

    done, cases = _run(tmp_path, gateway, GOLDEN, extra=extra)
    assert done.returncode == 0, done.stdout + done.stderr
    assert cases == [(RECALL_TEST, "passed", "")]
    assert gateway.asked == [CONFORMANCE_MODEL] * N_RUNS


@pytest.mark.parametrize("value", NOT_THE_SETTING)
def test_a_value_that_is_not_the_setting_never_skips_the_recall_test(
    tmp_path: Path, gateway: Gateway, value: str
) -> None:
    """It stops the run, naming the setting: red, never a skip."""
    done, cases = _run(tmp_path, gateway, GOLDEN, extra={SETTING: value})
    assert done.returncode != 0, done.stdout
    assert "skipped" not in [outcome for _, outcome, _ in cases], cases
    assert SETTING in done.stdout + done.stderr
    assert gateway.asked == []


# --- the pin, its licence and its route ----------------------------------------------------------


def _model_row() -> dict[str, Any]:
    name, _ = _ci_model()
    rows = [r for r in reg.load_register() if r["kind"] == "weight" and r["name"] == name]
    assert len(rows) == 1, f"the register has {len(rows)} weight rows for {name!r}"
    return rows[0]


def test_the_ci_model_is_pinned_and_its_licence_passes_the_registers_weight_test() -> None:
    name, manifest = _ci_model()
    assert re.fullmatch(r"[0-9a-f]{12}", manifest)
    row = _model_row()
    assert (row["pin"], row["status"], row["test"]) == (manifest, "confirmed", "osi-weights")
    assert reg.licence_passes(row["licence"], "osi-weights")
    named = [n for n in reg.named_by_code(reg.read_sources()) if n.name == name]
    assert [(n.kind, n.pin) for n in named] == [("weight", manifest)]


def test_the_model_weights_leg_flags_a_moved_pin_and_a_missing_row_for_the_ci_model() -> None:
    name, manifest = _ci_model()
    sources = dict(reg.read_sources())
    # ADR-095 Amendment 3: the CI model's pin is the model catalogue's.
    path = "packages/schemas/model_catalogue.yaml"
    moved = sources[path].replace(f"digest: {manifest}", "digest: " + "f" * 12)
    assert moved != sources[path]
    found = reg.find_register_violations(
        reg.load_register(), reg.named_by_code({**sources, path: moved})
    )
    assert any(name in v and "pin differs" in v and "f" * 12 in v for v in found), found
    without = [r for r in reg.load_register() if r["name"] != name]
    found = reg.find_register_violations(without, reg.named_by_code(sources))
    assert any(name in v and "is not in the register" in v for v in found), found


def test_the_gateway_routes_cis_model_and_bounds_its_answer() -> None:
    """No cap was why the job timed out: an answer that does not end (measured; the slice's report).
    The bound is on CI's route alone, and ADR-020's route is as it was."""
    name, _ = _ci_model()
    routes = _routes()
    assert routes[name]["model"] == f"ollama_chat/{name}"
    assert routes[name]["api_base"] == "http://ollama:11434"
    assert 256 <= routes[name]["max_tokens"] <= 1024
    assert routes[CONFORMANCE_MODEL] == {
        "model": f"ollama_chat/{CONFORMANCE_MODEL}",
        "api_base": "http://ollama:11434",
    }


# --- the bound reaches the engine through the gateway CI runs -------------------------------------


def _gateway_release(workflow: dict[str, Any]) -> tuple[str, str]:
    """What CI's job runs as its gateway, as the capture names it: the publisher's image by digest;
    or, where the job builds OspreyFlow's own image from `deploy/litellm` (PL13b's CI patch), the
    LiteLLM release that Dockerfile installs."""
    steps = workflow["jobs"]["conformance-model"]["steps"]
    runs = "\n".join(str(step.get("run", "")) for step in steps)
    images = set(re.findall(r"ghcr\.io/berriai/litellm@sha256:[0-9a-f]{64}", runs))
    if images:
        assert len(images) == 1, images
        return "gateway_image", images.pop()
    assert "OspreyFlow_Core/deploy/litellm" in runs, "the job runs no gateway this test knows"
    dockerfile = (CORE / "deploy" / "litellm" / "Dockerfile").read_text(encoding="utf-8")
    versions = set(re.findall(r'"litellm\[[^\]]*\]==([0-9.]+)"', dockerfile))
    assert len(versions) == 1, versions
    return "litellm_version", versions.pop()


def _capture() -> dict[str, Any]:
    assert CAPTURE.is_file(), (
        "nothing shows what CI's gateway sends its engine: capture it from that gateway's own "
        "release with tests.conformance.model_port.measure_gateway_cap"
    )
    return json.loads(CAPTURE.read_text(encoding="utf-8"))


def _cap_faults(
    capture: dict[str, Any], release: tuple[str, str], routes: dict[str, dict[str, Any]]
) -> list[str]:
    """Why `capture` does not show that the bound on CI's route reaches the engine, through the
    gateway CI runs today, from the config it mounts today. Empty when it does."""
    name, _ = _ci_model()
    faults = []
    kind, value = release
    if capture[kind] != value:
        faults.append(f"CI runs another gateway than the one captured: {value}")
    for model in (name, CONFORMANCE_MODEL):
        if capture["routes"][model] != routes[model]:
            faults.append(f"{model}: the route is not the one captured")
        call = capture["calls"][model]
        sent, received = call["client_sent"], call["engine_received"]
        if {"max_tokens", "max_completion_tokens"} & set(sent):
            faults.append(f"{model}: the client bounded the answer, so the route's bound is unseen")
        if received["model"] != model:
            faults.append(f"{model}: the engine was asked for {received['model']}")
        if received.get("format") != sent["response_format"]["json_schema"]["schema"]:
            faults.append(f"{model}: the engine did not receive the client's schema")
    bound = routes[name].get("max_tokens")
    if capture["calls"][name]["engine_received"]["options"].get("num_predict") != bound:
        faults.append(f"{name}: the engine did not receive num_predict {bound}")
    # The control: the same gateway, a route with no bound. A capture that showed a bound here too
    # would not show that CI's comes from its route.
    if "num_predict" in capture["calls"][CONFORMANCE_MODEL]["engine_received"]["options"]:
        faults.append(f"{CONFORMANCE_MODEL}: a route with no bound sent the engine one")
    if capture["cut_answer"] != {
        "model": name,
        "engine_requests": 3,
        "client_error": "ExtractionFailedError",
    }:
        faults.append(f"{name}: a cut answer was not asked for again and then refused")
    return faults


async def test_the_bound_reaches_the_engine_through_the_gateway_release_ci_runs(
    tmp_path: Path,
) -> None:
    """The route's `max_tokens` bounds nothing unless the gateway CI runs sends it on. The capture
    is of that gateway's own release, run with the config CI mounts and asked by the product's
    client, with a stand-in engine recording what arrived (`measure_gateway_cap.py`). It is held to
    what CI runs, to the routes and to what the client sends today: move any of them and it is
    captured again."""
    import httpx

    from adapters.model_litellm.client import LiteLLMClient, LiteLLMConfig

    changed, _ = _workflows(tmp_path)
    capture = _capture()
    assert _cap_faults(capture, _gateway_release(changed), _routes()) == []

    sent: list[dict[str, Any]] = []

    def answer(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        content = json.dumps({"persons_mentioned": PEOPLE})
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    client = LiteLLMClient(LiteLLMConfig(), transport=httpx.MockTransport(answer))
    try:
        for model, call in capture["calls"].items():
            recorded = call["client_sent"]
            await client.extract_json(
                model=model,
                text=recorded["messages"][0]["content"],
                response_schema=recorded["response_format"]["json_schema"]["schema"],
            )
            assert sent[-1] == recorded, "the client sends something other than what was captured"
    finally:
        await client.aclose()


def _planted(
    capture: dict[str, Any], path: tuple[str, ...], value: Any = None, *, remove: bool = False
) -> dict[str, Any]:
    document = json.loads(json.dumps(capture))
    holder = document
    for key in path[:-1]:
        holder = holder[key]
    if remove:
        del holder[path[-1]]
    else:
        holder[path[-1]] = value
    return document


def test_a_capture_that_does_not_show_the_bound_is_flagged(tmp_path: Path) -> None:
    name, _ = _ci_model()
    changed, _unused = _workflows(tmp_path)
    capture, release, routes = _capture(), _gateway_release(changed), _routes()
    engine = ("calls", name, "engine_received")
    control = ("calls", CONFORMANCE_MODEL, "engine_received", "options", "num_predict")
    plants = {
        "did not receive num_predict": _planted(
            capture, (*engine, "options", "num_predict"), remove=True
        ),
        "a route with no bound sent": _planted(capture, control, 128),
        "the client bounded": _planted(capture, ("calls", name, "client_sent", "max_tokens"), 9),
        "did not receive the client's schema": _planted(capture, (*engine, "format"), "json"),
        "not asked for again": _planted(capture, ("cut_answer", "engine_requests"), 1),
    }
    for words, planted in plants.items():
        found = _cap_faults(planted, release, routes)
        assert any(words in fault for fault in found), (words, found)

    moved = {**routes, name: {**routes[name], "max_tokens": 512}}
    found = _cap_faults(capture, release, moved)
    assert any("not the one captured" in fault for fault in found), found

    # A moved gateway pin, planted where CI names it: in the job's own `docker run` line.
    moved_workflow = json.loads(json.dumps(changed, default=str))
    for step in moved_workflow["jobs"]["conformance-model"]["steps"]:
        if "run" in step:
            step["run"] = re.sub(r"(litellm@sha256:)[0-9a-f]{64}", r"\g<1>" + "f" * 64, step["run"])
    if release[0] == "gateway_image":
        found = _cap_faults(capture, _gateway_release(moved_workflow), routes)
        assert any("another gateway" in fault for fault in found), found
    found = _cap_faults(capture, ("litellm_version", "0.0.0"), routes)
    assert any("another gateway" in fault for fault in found), found


def test_where_the_job_builds_our_own_gateway_the_capture_is_held_to_its_litellm_release(
    tmp_path: Path,
) -> None:
    """PL13b's CI patch, which waits for the owner, builds the job's gateway from `deploy/litellm`
    and runs it under a name of the job's own. The capture then holds by the LiteLLM release that
    Dockerfile installs, so applying that patch asks for no new capture while the release is the
    same, and asks for one, by name, when it is not (since 2 December 2026 the Dockerfile installs
    1.101.3 for CVE-2026-114612 while CI's job still runs the publisher's 1.101.0 image, which the
    capture measured). The job is changed here as the patch changes it, in memory."""
    changed, _ = _workflows(tmp_path)
    ours = json.loads(json.dumps(changed, default=str))
    started = 0
    for step in ours["jobs"]["conformance-model"]["steps"]:
        run, found = re.subn(
            r"ghcr\.io/berriai/litellm@sha256:[0-9a-f]{64}", "litellm-ci", step.get("run", "")
        )
        if found:
            started += found
            build = 'docker build -t litellm-ci "${{ github.workspace }}/OspreyFlow_Core/'
            step["run"] = f'{build}deploy/litellm"\n{run}'
    if not started:  # the owner has applied it: the workflow already is the shape under test
        assert _gateway_release(changed)[0] == "litellm_version"
    release = _gateway_release(ours)
    assert release[0] == "litellm_version"
    faults = _cap_faults(_capture(), release, _routes())
    if _capture()["litellm_version"] == release[1]:
        assert faults == []
    else:
        assert faults == [f"CI runs another gateway than the one captured: {release[1]}"], faults


# --- the owner's diff ----------------------------------------------------------------------------


def _workflows(tmp_path: Path) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """The workflow with the diff, and without it while the owner has not applied it (`None` once he
    has: then `ci.yml` itself is what is held).

    The diff is anchored on the workflow as the owner's combined CI diff of landing C2+RE+M leaves it
    (R172): its model step pulls the catalogue's conformance model, `granite4:1b` (M's cause 8), and
    CO3g replaces that line. On a workflow from before that diff these cases are red, saying so, as
    `test_ci_pulls_and_routes_the_catalogues_conformance_model_at_its_pin` is."""
    text = CI_YML.read_text(encoding="utf-8")
    if SETTING in text:
        return yaml.safe_load(text), None
    assert f"pull_and_verify {CONFORMANCE_MODEL} " in text, (
        f"ci.yml's model step does not pull {CONFORMANCE_MODEL}: the owner's combined CI diff "
        "(landing C2+RE+M, M's cause 8) is not applied, and CO3G_CI_MODEL.diff is anchored on it"
    )
    # The diff changes the CI workflow and nothing else. It is applied to a copy under a neutral
    # name: the workflow is the owner's, and nothing here writes a file at its path.
    headers = ("diff --git ", "--- ", "+++ ")
    lines = DIFF.read_text(encoding="utf-8").splitlines(keepends=True)
    workflow = ".github/workflows/ci.yml"
    assert [line.rstrip("\n") for line in lines if line.startswith(headers)] == [
        f"diff --git a/{workflow} b/{workflow}",
        f"--- a/{workflow}",
        f"+++ b/{workflow}",
    ]
    patch = tmp_path / "copy.diff"
    patch.write_text(
        "".join(
            line.replace(workflow, "copy.yml") if line.startswith(headers) else line
            for line in lines
        ),
        encoding="utf-8",
    )
    copy = tmp_path / "copy.yml"
    copy.write_text(text, encoding="utf-8")
    environment = {**os.environ, "GIT_CEILING_DIRECTORIES": str(tmp_path.parent)}
    done = subprocess.run(  # noqa: S603
        ["git", "apply", "--verbose", str(patch)],  # noqa: S607
        cwd=tmp_path,
        env=environment,
        capture_output=True,
        text=True,
    )
    assert done.returncode == 0, done.stderr
    assert copy.read_text(encoding="utf-8") != text, "git apply said yes and changed nothing"
    return yaml.safe_load(copy.read_text(encoding="utf-8")), yaml.safe_load(text)


def test_the_diff_gives_the_setting_and_the_small_model_to_conformance_model_alone(
    tmp_path: Path,
) -> None:
    name, manifest = _ci_model()
    changed, before = _workflows(tmp_path)
    job = changed["jobs"]["conformance-model"]
    assert job["env"][SETTING] == "ci"
    elsewhere = {**changed, "jobs": {k: v for k, v in changed["jobs"].items() if v is not job}}
    assert SETTING not in json.dumps(elsewhere, default=str)

    pulls = [
        line.split()[1:]
        for step in job["steps"]
        for line in str(step.get("run", "")).splitlines()
        if line.strip().startswith("pull_and_verify ")
    ]
    row = next(r for r in reg.load_register() if r["name"] == CONFORMANCE_EMBED_MODEL)
    assert pulls == [[name, manifest], [CONFORMANCE_EMBED_MODEL, row["pin"]]]

    runs = " ".join(str(step.get("run", "")) for step in job["steps"])
    for target in ("tests/conformance/model_port", "tests/golden", *(p for p, _ in PIPELINE[:1])):
        assert target in runs
    assert "test_phase6_extraction_and_resolution.py" in runs

    if before is not None:
        assert set(changed["jobs"]) == set(before["jobs"])
        for other in set(before["jobs"]) - {"conformance-model"}:
            assert changed["jobs"][other] == before["jobs"][other], other


# --- the release evidence command ----------------------------------------------------------------


@dataclass
class OllamaSays:
    digest: str
    size: int = 9_000_000_000
    size_vram: int = 9_000_000_000
    loaded: bool = True


def _ollama(says: OllamaSays, model: str) -> Any:
    """Ollama's three read routes as it shapes them, answered from `says`."""
    import httpx

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/version":
            return httpx.Response(200, json={"version": "0.18.2"})
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": model, "digest": says.digest}]})
        if request.url.path == "/api/ps":
            held = {"name": model, "size": says.size, "size_vram": says.size_vram}
            held["digest"] = says.digest
            return httpx.Response(200, json={"models": [held] if says.loaded else []})
        return httpx.Response(404)

    return httpx.MockTransport(handle)


RELEASE_MODEL = "granite4:tiny-h"


def _full(manifest: str) -> str:
    return manifest + "0" * (64 - len(manifest))


async def _record(
    monkeypatch: pytest.MonkeyPatch,
    gateway: Gateway,
    out: Path,
    says: OllamaSays,
    model: str = RELEASE_MODEL,
) -> None:
    from tests.golden import release_evidence

    monkeypatch.setenv("LITELLM_HOST", "127.0.0.1")
    monkeypatch.setenv("LITELLM_PORT", str(gateway.port))
    monkeypatch.setenv("LITELLM_API_KEY", KEY)
    await release_evidence.record(
        model=model,
        ollama_url="http://ollama.invalid:11434",
        out=out,
        n_runs=2,
        ollama_transport=_ollama(says, model),
    )


@pytest.fixture
def routed_release_model(monkeypatch: pytest.MonkeyPatch) -> None:
    """The deployment's gateway routes its own model; the developer file the stand-in reads does
    not, so this adds each model a deployment may choose to the routes the stand-in serves."""
    routes = _routes()
    for model in EXTRACTION_MODELS:
        routes.setdefault(model, {})
    monkeypatch.setattr(sys.modules[__name__], "_routes", lambda: routes)


async def test_the_release_record_holds_the_deployment_models_figure_and_what_served_it(
    monkeypatch: pytest.MonkeyPatch, routed_release_model: None, gateway: Gateway, tmp_path: Path
) -> None:
    out = tmp_path / "golden.json"
    manifest = EXTRACTION_MODELS[RELEASE_MODEL]
    await _record(monkeypatch, gateway, out, OllamaSays(digest=_full(manifest)))

    record = json.loads(out.read_text(encoding="utf-8"))
    assert set(record) == {
        "record", "schema", "measured_at", "commit", "tree_clean", "model", "manifest",
        "engine", "runs_per_case", "seconds", "cases",
    }  # fmt: skip
    assert (record["record"], record["schema"]) == ("golden-set-deployment-model", 1)
    assert (record["model"], record["manifest"]) == (RELEASE_MODEL, manifest)
    assert record["engine"] == {
        "ollama_version": "0.18.2",
        "size_bytes": 9_000_000_000,
        "size_vram_bytes": 9_000_000_000,
    }
    assert record["runs_per_case"] == 2
    assert re.fullmatch(r"[0-9a-f]{40}", record["commit"])
    assert isinstance(record["tree_clean"], bool)
    assert record["cases"] == {
        "witness-statement-1": {"persons_mentioned": {"recall": 1.0, "precision": 1.0}}
    }
    assert gateway.asked == [RELEASE_MODEL] * 2


@pytest.mark.parametrize(
    ("says", "words", "asked"),
    [
        (OllamaSays(digest="e" * 64), "manifest", 0),
        (OllamaSays(digest="", size_vram=0), "manifest", 0),
        (OllamaSays(digest="right", size_vram=0), "GPU", 2),
        (OllamaSays(digest="right", size_vram=4_000_000_000), "GPU", 2),
        (OllamaSays(digest="right", loaded=False), "not loaded", 2),
    ],
    ids=["another-manifest", "no-manifest", "cpu-only", "part-on-cpu", "not-loaded"],
)
async def test_the_release_record_is_refused_and_nothing_is_written(
    monkeypatch: pytest.MonkeyPatch,
    routed_release_model: None,
    gateway: Gateway,
    tmp_path: Path,
    says: OllamaSays,
    words: str,
    asked: int,
) -> None:
    from tests.golden import release_evidence

    if says.digest == "right":
        says.digest = _full(EXTRACTION_MODELS[RELEASE_MODEL])
    out = tmp_path / "golden.json"
    with pytest.raises(release_evidence.EvidenceRefused, match=words):
        await _record(monkeypatch, gateway, out, says)
    assert not out.exists()
    assert len(gateway.asked) == asked


async def test_the_release_record_is_refused_for_a_model_no_deployment_may_choose(
    monkeypatch: pytest.MonkeyPatch, gateway: Gateway, tmp_path: Path
) -> None:
    from tests.golden import release_evidence

    out = tmp_path / "golden.json"
    with pytest.raises(release_evidence.EvidenceRefused, match="a deployment may choose"):
        await _record(
            monkeypatch, gateway, out, OllamaSays(digest="a" * 64), model=CONFORMANCE_MODEL
        )
    assert not out.exists() and gateway.asked == []


async def test_a_release_record_already_there_is_never_written_over(
    monkeypatch: pytest.MonkeyPatch, routed_release_model: None, gateway: Gateway, tmp_path: Path
) -> None:
    from tests.golden import release_evidence

    out = tmp_path / "golden.json"
    out.write_text("an earlier measurement\n", encoding="utf-8")
    says = OllamaSays(digest=_full(EXTRACTION_MODELS[RELEASE_MODEL]))
    with pytest.raises(release_evidence.EvidenceRefused, match="already"):
        await _record(monkeypatch, gateway, out, says)
    assert out.read_text(encoding="utf-8") == "an earlier measurement\n"
    assert gateway.asked == []


def test_rl2s_brief_notes_give_the_release_command() -> None:
    text = RL2.read_text(encoding="utf-8")
    assert "python -m tests.golden.release_evidence" in text
    assert "--model" in text and "--ollama-url" in text and "--out" in text
    assert "golden-set-deployment-model" in text


# --- what the record says of the checkout it measured --------------------------------------------

#: The paths, in the stand-in checkout, of the two files its commits hold.
TRACKED = ("OspreyFlow_Core/tracked.txt", "OspreyFlow_Build/tests/golden/tracked.txt")


def _git_in(folder: Path, *arguments: str) -> str:
    identity = ("-c", "user.name=stand-in", "-c", "user.email=stand-in@example.invalid")
    done = subprocess.run(  # noqa: S603
        ["git", "-C", str(folder), *identity, *arguments],  # noqa: S607
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout.strip()


@pytest.fixture
def checkout(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    """A checkout of the shape the command measures: a repository of its own with `OspreyFlow_Core`
    and the command's folder, two commits, nothing uncommitted. The command asks git from its own
    folder, so that folder is pointed here, and the git it runs is real. No setting of the person
    running the test reaches it."""
    from tests.golden import release_evidence

    for name in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", os.devnull)
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")
    root = tmp_path / "checkout"
    for name in TRACKED:
        (root / name).parent.mkdir(parents=True, exist_ok=True)
    _git_in(root, "init", "--quiet")
    for version in ("first", "second"):
        for name in TRACKED:
            (root / name).write_text(f"{version}\n", encoding="utf-8")
        _git_in(root, "add", "--all")
        _git_in(root, "commit", "--quiet", "-m", version)
    monkeypatch.setattr(release_evidence, "_HERE", root / "OspreyFlow_Build" / "tests" / "golden")
    return root


def _untracked(root: Path) -> None:
    (root / "OspreyFlow_Core" / "new.py").write_text("new\n", encoding="utf-8")


def _modified(root: Path) -> None:
    (root / TRACKED[0]).write_text("edited\n", encoding="utf-8")


def _staged(root: Path) -> None:
    _modified(root)
    _git_in(root, "add", TRACKED[0])


def _deleted(root: Path) -> None:
    (root / TRACKED[1]).unlink()


def _untracked_and_told_not_to_list_it(root: Path) -> None:
    _git_in(root, "config", "status.showUntrackedFiles", "no")
    _untracked(root)


@pytest.mark.parametrize(
    ("change", "clean"),
    [
        (None, True),
        (_untracked, False),
        (_modified, False),
        (_staged, False),
        (_deleted, False),
        (_untracked_and_told_not_to_list_it, False),
    ],
    ids=["clean", "untracked", "modified", "staged", "deleted", "untracked-hidden-by-config"],
)
async def test_the_release_record_names_the_commit_and_says_whether_the_tree_was_clean(
    monkeypatch: pytest.MonkeyPatch,
    routed_release_model: None,
    gateway: Gateway,
    tmp_path: Path,
    checkout: Path,
    change: Callable[[Path], None] | None,
    clean: bool,
) -> None:
    if change is not None:
        change(checkout)
    out = tmp_path / "records" / "golden.json"
    says = OllamaSays(digest=_full(EXTRACTION_MODELS[RELEASE_MODEL]))
    await _record(monkeypatch, gateway, out, says)

    record = json.loads(out.read_text(encoding="utf-8"))
    assert record["commit"] == _git_in(checkout, "rev-parse", "HEAD")
    assert record["tree_clean"] is clean


def _documented_out(model: str, *, home: Path, run_from: Path) -> Path:
    """The `--out` RL2's command gives for `model`, read from its notes and taken as a shell would
    take it: `~` is the home folder, and anything relative is relative to the folder the notes run
    the command from."""
    section = RL2.read_text(encoding="utf-8").split("\n## Release evidence", 1)[1]
    section = section.split("\n## ", 1)[0]
    assert "**The command**, from `OspreyFlow_Core`:" in section
    given = re.findall(r'^ +--out (\S+)<model, ":" as "-">\.json$', section, re.MULTILINE)
    assert len(given) == 1, given
    path = f"{given[0]}{model.replace(':', '-')}.json"
    return home / path[2:] if path.startswith("~/") else run_from / path


async def test_the_documented_command_gives_a_record_that_counts_for_each_deployment_model(
    monkeypatch: pytest.MonkeyPatch,
    routed_release_model: None,
    gateway: Gateway,
    tmp_path: Path,
    checkout: Path,
) -> None:
    """One run after another in one checkout, with nothing committed or moved between them: no
    record may leave the tree such that the next one's `tree_clean` is false."""
    assert len(EXTRACTION_MODELS) > 1
    run_from = checkout / "OspreyFlow_Core"
    monkeypatch.chdir(run_from)
    clean: dict[str, bool] = {}
    for model, manifest in EXTRACTION_MODELS.items():
        out = _documented_out(model, home=tmp_path / "home", run_from=run_from)
        await _record(monkeypatch, gateway, out, OllamaSays(digest=_full(manifest)), model)
        clean[model] = json.loads(out.read_text(encoding="utf-8"))["tree_clean"]
    assert clean == dict.fromkeys(EXTRACTION_MODELS, True)


@pytest.mark.parametrize(
    "given",
    [
        "../OspreyFlow_Build/process/lanes/v062/release_evidence/golden.json",
        "golden.json",
        "{checkout}/golden.json",
    ],
    ids=["relative-records-folder", "relative", "absolute"],
)
async def test_a_record_inside_the_checkout_it_measures_is_refused(
    monkeypatch: pytest.MonkeyPatch,
    routed_release_model: None,
    gateway: Gateway,
    checkout: Path,
    given: str,
) -> None:
    """Written there, it would be an uncommitted file to the next model's run. The path is given
    as the command line gives it: relative to the folder it is run from, or absolute."""
    from tests.golden import release_evidence

    monkeypatch.chdir(checkout / "OspreyFlow_Core")
    out = Path(given.format(checkout=checkout))
    says = OllamaSays(digest=_full(EXTRACTION_MODELS[RELEASE_MODEL]))
    with pytest.raises(release_evidence.EvidenceRefused, match="inside the checkout"):
        await _record(monkeypatch, gateway, out, says)
    assert not out.exists() and gateway.asked == []
    assert _git_in(checkout, "status", "--porcelain", "--untracked-files=all") == ""
