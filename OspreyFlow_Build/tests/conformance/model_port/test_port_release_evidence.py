"""The model port's release evidence (`port_release_evidence.py`; the owner's R172), shown able to
fail (rule 15), and where Laurium's strict expected failure goes in each run (R172 item 4).

**The suite is run as the command runs it**: `test_suite.py` in a pytest of its own, against a
gateway stand-in over HTTP that refuses what the real gateway refuses here: a key not its own
(401), and a model `deploy/compose/litellm_config.yaml` has no route for (400, "Invalid model name
passed in"), on each route the suite asks (`/chat/completions`, `/embeddings`,
`/audio/transcriptions`). It records each model asked. Ollama is stood in by its three read routes.
No live model and no store.

What a mistake would do, and the case that catches it:
- the suite run on CI's small model because the setting leaked in from the environment
  (`test_a_passing_suite_is_recorded_on_the_conformance_model`, run with the setting `ci` set);
- a failed suite recorded as passed (`test_a_failed_suite_is_recorded_as_failed`: the conformance
  model unrouted, and a key the gateway refuses);
- a record written though the run cannot be tied to the pin
  (`test_no_record_when_the_ollama_named_cannot_show_the_pin`);
- a record written over, or into the checkout measured
  (`test_no_record_over_another_or_inside_the_checkout`);
- the command saying passed for a failed record (`test_the_command_exits_one_for_a_failed_record`).
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import Any

import httpx
import pytest
import yaml
from tools.layout import BUILD, CORE

from adapters.model_litellm import CI_PIPELINE_MODEL, CONFORMANCE_MODEL
from tests.conformance.model_port import port_release_evidence as evidence
from tests.golden.release_evidence import EvidenceRefused
from tests.port_guard import outside_reserved

KEY = "sk-ospreyflow-dev"
SETTING = "OSPREY_CONFORMANCE_SETTING"
EXTRACT = "test_extract_returns_data_conforming_to_the_requested_schema"
LAURIUM_EXTRACT = f"{EXTRACT}[extract_laurium]"
ROUTED = {
    e["model_name"]
    for e in yaml.safe_load(
        (CORE / "deploy" / "compose" / "litellm_config.yaml").read_text(encoding="utf-8")
    )["model_list"]
}


@dataclass
class Gateway:
    port: int = 0
    asked: list[str] = field(default_factory=list)
    refused: list[str] = field(default_factory=list)
    #: Routes the gateway lacks (a planted fault: the runner's gateway not routing a model).
    unrouted: set[str] = field(default_factory=set)
    key: str = KEY


def _model_of(path: str, headers: Any, raw: bytes) -> str:
    if path == "/audio/transcriptions":
        found = re.search(rb'name="model"\r\n\r\n([^\r]*)\r\n', raw)
        return found.group(1).decode() if found else ""
    return str(json.loads(raw).get("model", ""))


@pytest.fixture
def gateway() -> Iterator[Gateway]:
    seen = Gateway()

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
            raw = self.rfile.read(int(self.headers["Content-Length"]))
            if self.headers.get("Authorization") != f"Bearer {seen.key}":
                self._answer(401, {"error": {"message": "Invalid proxy server token passed."}})
                return
            model = _model_of(self.path, self.headers, raw)
            if model not in ROUTED or model in seen.unrouted:
                seen.refused.append(model)
                words = f"Invalid model name passed in model={model}"
                self._answer(400, {"error": {"message": words}})
                return
            seen.asked.append(model)
            if self.path == "/chat/completions":
                content = json.dumps({"name": "Owen Wilson"})
                self._answer(200, {"choices": [{"message": {"content": content}}]})
            elif self.path == "/embeddings":
                texts = json.loads(raw)["input"]
                rows = [{"index": i, "embedding": [0.1, 0.2, 0.3]} for i in range(len(texts))]
                self._answer(200, {"data": rows})
            elif self.path == "/audio/transcriptions":
                word = {"start": 0.0, "end": 0.4, "word": " hello"}
                segment = {"start": 0.0, "end": 1.0, "text": "hello", "words": [word]}
                self._answer(200, {"text": "hello", "language": "en", "segments": [segment]})
            else:
                self._answer(404, {"error": {"message": "Not Found"}})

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


@dataclass
class OllamaSays:
    digest: str
    loaded: bool = True


def _ollama(says: OllamaSays) -> httpx.MockTransport:
    def handle(request: httpx.Request) -> httpx.Response:
        held = {"name": CONFORMANCE_MODEL, "digest": says.digest, "size": 9, "size_vram": 9}
        if request.url.path == "/api/version":
            return httpx.Response(200, json={"version": "0.18.2"})
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [held]})
        if request.url.path == "/api/ps":
            return httpx.Response(200, json={"models": [held] if says.loaded else []})
        return httpx.Response(404)

    return httpx.MockTransport(handle)


def _pin() -> str:
    return evidence.pinned_manifest() + "0" * 52


@pytest.fixture
def at_the_gateway(monkeypatch: pytest.MonkeyPatch, gateway: Gateway) -> Gateway:
    """The command's environment, as the runner gives it: the gateway's address and key; CO3g's
    setting set as CI's job sets it, so the command must take it out; no store."""
    for name, value in {
        "LITELLM_HOST": "127.0.0.1",
        "LITELLM_PORT": str(gateway.port),
        "LITELLM_API_KEY": KEY,
        "NO_PROXY": "127.0.0.1",
        "ARCADEDB_HTTP_PORT": "9",
        "POSTGRES_PORT": "9",
        SETTING: "ci",
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("PYTEST_ADDOPTS", raising=False)
    return gateway


async def _record(out: Path, says: OllamaSays, **kwargs: Any) -> dict[str, Any]:
    return await evidence.record(
        ollama_url="http://ollama.invalid:11434", out=out, ollama_transport=_ollama(says), **kwargs
    )


async def test_a_passing_suite_is_recorded_on_the_conformance_model(
    at_the_gateway: Gateway, tmp_path: Path
) -> None:
    out = tmp_path / "evidence" / "model-port.json"
    document = await _record(out, OllamaSays(digest=_pin()))
    assert json.loads(out.read_text(encoding="utf-8")) == document
    assert set(document) == {
        "record", "schema", "measured_at", "commit", "tree_clean", "model", "manifest",
        "engine", "suite", "outcome", "cases",
    }  # fmt: skip
    assert (document["record"], document["schema"]) == ("model-port-conformance-model", 1)
    assert (document["model"], document["manifest"]) == (CONFORMANCE_MODEL, "26e4cb132798")
    assert re.fullmatch(r"[0-9a-f]{40}", document["commit"])
    assert document["outcome"] == "passed", document["cases"]
    assert document["cases"][f"{EXTRACT}[model_litellm]"] == "passed"
    # The setting CI's job sets was taken out: every extraction asked the conformance model.
    assert CI_PIPELINE_MODEL not in at_the_gateway.asked
    assert CONFORMANCE_MODEL in at_the_gateway.asked
    assert at_the_gateway.refused == []


@pytest.mark.parametrize("fault", ["unrouted", "wrong-key"])
async def test_a_failed_suite_is_recorded_as_failed(
    at_the_gateway: Gateway, tmp_path: Path, fault: str
) -> None:
    """Planted where the real gateway refuses: no route for the conformance model, or a key that is
    not the gateway's. The record says failed, case by case; never passed."""
    if fault == "unrouted":
        at_the_gateway.unrouted.add(CONFORMANCE_MODEL)
    else:
        at_the_gateway.key = "sk-another-gateway"
    out = tmp_path / "model-port.json"
    document = await _record(out, OllamaSays(digest=_pin()))
    assert document["outcome"] == "failed"
    assert document["cases"][f"{EXTRACT}[model_litellm]"] == "failed"
    assert json.loads(out.read_text(encoding="utf-8"))["outcome"] == "failed"


@pytest.mark.parametrize(
    ("says", "words"),
    [
        (OllamaSays(digest="e" * 64), "manifest"),
        (OllamaSays(digest="right", loaded=False), "not loaded"),
    ],
    ids=["another-manifest", "not-loaded-after"],
)
async def test_no_record_when_the_ollama_named_cannot_show_the_pin(
    tmp_path: Path, says: OllamaSays, words: str
) -> None:
    ran: list[Path] = []

    def run(report: Path, environment: Any) -> int:
        ran.append(report)
        return 0

    if says.digest == "right":
        says.digest = _pin()
    out = tmp_path / "model-port.json"
    with pytest.raises(EvidenceRefused, match=words):
        await _record(out, says, run=run)
    assert not out.exists()
    # Refused before the suite when the pin is not served; after it when it is not loaded.
    assert len(ran) == (0 if words == "manifest" else 1)


async def test_no_record_over_another_or_inside_the_checkout(tmp_path: Path) -> None:
    def run(report: Path, environment: Any) -> int:
        raise AssertionError("the suite ran")

    there = tmp_path / "model-port.json"
    there.write_text("an earlier record\n", encoding="utf-8")
    with pytest.raises(EvidenceRefused, match="already"):
        await _record(there, OllamaSays(digest=_pin()), run=run)
    assert there.read_text(encoding="utf-8") == "an earlier record\n"
    inside = BUILD / "model-port-planted.json"
    with pytest.raises(EvidenceRefused, match="inside the checkout"):
        await _record(inside, OllamaSays(digest=_pin()), run=run)
    assert not inside.exists()


@pytest.mark.parametrize(("outcome", "code"), [("passed", 0), ("failed", 1)])
def test_the_command_exits_one_for_a_failed_record(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, outcome: str, code: int
) -> None:
    async def recorded(**kwargs: Any) -> dict[str, Any]:
        return {"model": CONFORMANCE_MODEL, "manifest": "26e4cb132798", "outcome": outcome}

    monkeypatch.setattr(evidence, "record", recorded)
    argv = ["--ollama-url", "http://ollama.invalid:11434", "--out", str(tmp_path / "r.json")]
    assert evidence.main(argv) == code


def test_the_release_command_is_wired_where_the_release_evidence_is_listed() -> None:
    """R172: RL2's release evidence section gives this command beside the golden set's, and the spec
    says where the conformance model is proven (rule 11)."""
    rl2 = (BUILD / "process" / "lanes" / "v062" / "slices" / "RL2.md").read_text(encoding="utf-8")
    section = rl2.split("\n## Release evidence", 1)[1].split("\n## ", 1)[0]
    assert "python -m tests.conformance.model_port.port_release_evidence" in section
    assert "--ollama-url" in section and "--out" in section and evidence.RECORD in section
    decisions = (BUILD / "spec" / "06_DECISIONS.md").read_text(encoding="utf-8")
    assert "tests/conformance/model_port/port_release_evidence.py" in decisions


# --- R172 item 4: Laurium's strict expected failure, in each run that reaches it -----------------


def _laurium_case(gateway: Gateway, tmp_path: Path, setting: str | None) -> tuple[str, str]:
    """`test_suite.py`'s Laurium extract case, run as CI's `conformance-model` job runs it (the
    setting `ci`) or as the release command runs it (no setting): its outcome and message."""
    report = tmp_path / f"laurium-{setting}.xml"
    environment = {k: v for k, v in os.environ.items() if k not in (SETTING, "PYTEST_ADDOPTS")}
    environment.update(
        LITELLM_HOST="127.0.0.1",
        LITELLM_PORT=str(gateway.port),
        LITELLM_API_KEY=KEY,
        NO_PROXY="127.0.0.1",
        ARCADEDB_HTTP_PORT="9",
        POSTGRES_PORT="9",
    )
    if setting is not None:
        environment[SETTING] = setting
    subprocess.run(  # noqa: S603
        [sys.executable, "-m", "pytest", "-c", str(BUILD / "pytest.ini"), "-p", "no:cacheprovider",
         f"--junitxml={report}", str(BUILD / evidence.SUITE), "-k", EXTRACT],
        cwd=CORE, env=environment, capture_output=True, text=True, check=False, timeout=300,
    )  # fmt: skip
    for case in ET.parse(report).getroot().iter("testcase"):  # noqa: S314 - our own report
        if case.get("name") == LAURIUM_EXTRACT:
            for child in case:
                if child.tag in ("skipped", "failure", "error"):
                    return child.tag, child.get("message", "")
            return "passed", ""
    raise AssertionError(f"{LAURIUM_EXTRACT} did not run")


@pytest.mark.parametrize("setting", ["ci", None], ids=["ci-job", "release-command"])
def test_laurium_s_strict_expected_failure_is_never_reached_in_this_environment(
    gateway: Gateway, tmp_path: Path, setting: str | None
) -> None:
    """The mark is applied after `factory.require("extract")`, which skips Laurium's case wherever
    Laurium's service is not installed: CI's `conformance-model` job and the release command both
    run in the Conduit's environment. So the case skips, saying so, and cannot pass unexpectedly in
    either; the mark is reached only in Laurium's own environment, against a live gateway."""
    import importlib.util

    assert importlib.util.find_spec("laurium") is None, "the premise: Laurium is not installed here"
    outcome, message = _laurium_case(gateway, tmp_path, setting)
    assert outcome == "skipped" and "needs laurium" in message, (outcome, message)
    assert gateway.refused == []
