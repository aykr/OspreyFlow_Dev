"""Captures what CI's model gateway sends its engine for CI's route (slice CO3g): the evidence that
the route's `max_tokens` reaches Ollama as `num_predict`. `test_ci_model_setting.py` holds the
capture to the gateway CI runs, the routes it mounts and the request the product's client sends, so
it is made again when any of them moves. Not collected by pytest. From `OspreyFlow_Core`:

    PYTHONPATH=.:packages:../OspreyFlow_Build uv run --frozen python -m \\
      tests.conformance.model_port.measure_gateway_cap --image <the gateway image CI runs> \\
      --out ../OspreyFlow_Build/tests/conformance/model_port/gateway_cap_capture.json

**No container is started.** The image, which must be on this machine already, is read with
`docker save`: the LiteLLM version it holds and the digests of the source files that carry a route's
parameter to Ollama. PyPI's release of that version is then fetched with `uvx` (the network is
used for that alone), and the capture is refused unless those files are byte for byte the image's.
That release runs as a proxy here, on the config CI's job mounts with one change: `api_base` names a
stand-in engine of this script's own, which records each request. The product's client asks it.

**What this does not show:** the image's own interpreter and other packages were not run; only the
files of the platform `docker save` gives here were read; and no Ollama ran, so what Ollama does
with `num_predict` is not shown here (the slice's measurement, `CO3G_MEASUREMENT.md`, has that).
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import platform
import signal
import subprocess
import tarfile
import tempfile
import time
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import Any

import httpx
import yaml
from tools.layout import CORE

from adapters.model_litellm import CI_PIPELINE_MODEL, CONFORMANCE_MODEL
from adapters.model_litellm.client import LiteLLMClient, LiteLLMConfig
from adapters.model_litellm.errors import ExtractionFailedError
from tests.port_guard import outside_reserved

#: The files, under `litellm/`, that carry a route's `max_tokens` into the request Ollama gets: the
#: router merges the route's parameters into the call, and the Ollama transformation names them.
SOURCES = (
    "llms/ollama/chat/transformation.py",
    "llms/ollama/common_utils.py",
    "router.py",
    "main.py",
    "utils.py",
)
SCHEMA = {
    "type": "object",
    "properties": {"persons_mentioned": {"type": "array", "items": {"type": "string"}}},
    "required": ["persons_mentioned"],
}
TEXT = "Dana MERCER met Callum PRICE."
#: A request whose text holds this is answered as Ollama answers one cut at its bound.
CUT = "[the stand-in cuts this answer]"
_HASH = """
import hashlib, importlib.metadata, json, pathlib, sys
dist = importlib.metadata.distribution("litellm")
root = pathlib.Path(dist.locate_file("litellm"))
digests = {n: hashlib.sha256((root / n).read_bytes()).hexdigest() for n in sys.argv[1:]}
print(json.dumps({"version": dist.version, "digests": digests}))
"""


def image_sources(image: str) -> tuple[str, dict[str, str]]:
    """The LiteLLM version `image` holds and the digest of each of `SOURCES`, read from its layers
    as `docker save` streams them. Nothing is unpacked to disk and nothing is run."""
    versions: set[str] = set()
    digests: dict[str, set[str]] = {name: set() for name in SOURCES}
    with subprocess.Popen(["docker", "save", image], stdout=subprocess.PIPE) as saved:  # noqa: S603, S607
        with tarfile.open(fileobj=saved.stdout, mode="r|") as outer:
            for blob in outer:
                handle = outer.extractfile(blob) if blob.name.startswith("blobs/") else None
                if handle is None:
                    continue
                try:
                    with tarfile.open(fileobj=handle, mode="r|*") as layer:
                        for member in layer:
                            _, found, inside = member.name.partition("site-packages/")
                            if not found or not member.isfile():
                                continue
                            head, _, tail = inside.partition("/")
                            if head.startswith("litellm-") and tail == "METADATA":
                                versions.add(head.removeprefix("litellm-").split(".dist")[0])
                            elif head == "litellm" and tail in digests:
                                data = layer.extractfile(member)
                                assert data is not None
                                digests[tail].add(hashlib.sha256(data.read()).hexdigest())
                except tarfile.ReadError:
                    continue  # a blob that is not a layer: a manifest or a config
    if saved.returncode != 0:
        raise SystemExit(f"docker save {image} failed: is the image on this machine?")
    unclear = [n for n, found_ in digests.items() if len(found_) != 1]
    if len(versions) != 1 or unclear:
        raise SystemExit(f"the image does not hold one LiteLLM: {versions}, unclear {unclear}")
    return versions.pop(), {name: found_.pop() for name, found_ in digests.items()}


def _quiet_environment() -> dict[str, str]:
    """What the gateway is given: no key or setting of the person running this reaches it."""
    return {
        "HOME": os.environ["HOME"],
        "PATH": os.environ["PATH"],
        "LITELLM_LOCAL_MODEL_COST_MAP": "True",
        "NO_PROXY": "127.0.0.1",
    }


def _uvx(version: str) -> list[str]:
    return ["uvx", "--python", "3.13", "--from", f"litellm[proxy]=={version}"]


def release_sources(version: str, folder: Path) -> tuple[str, dict[str, str]]:
    done = subprocess.run(  # noqa: S603
        [*_uvx(version), "python", "-I", "-c", _HASH, *SOURCES],
        cwd=folder,
        env=_quiet_environment(),
        capture_output=True,
        text=True,
        check=True,
    )
    found = json.loads(done.stdout)
    return found["version"], found["digests"]


def _engine(received: list[dict[str, Any]]) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args: Any) -> None:
            pass

        def do_POST(self) -> None:  # noqa: N802
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if self.path != "/api/chat":
                self.send_error(404)
                return
            received.append(body)
            cut = CUT in json.dumps(body["messages"])
            content = '{"persons_mentioned": ["Dana MER' if cut else None
            data = json.dumps(
                {
                    "model": body["model"],
                    "created_at": datetime.now(UTC).isoformat(),
                    "message": {
                        "role": "assistant",
                        "content": content or json.dumps({"persons_mentioned": ["Dana MERCER"]}),
                    },
                    "done": True,
                    "done_reason": "length" if cut else "stop",
                    "prompt_eval_count": 1,
                    "eval_count": 1,
                }
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    return outside_reserved(lambda: ThreadingHTTPServer(("127.0.0.1", 0), Handler))


def _free_port() -> int:
    held = outside_reserved(lambda: ThreadingHTTPServer(("127.0.0.1", 0), BaseHTTPRequestHandler))
    held.server_close()
    return int(held.server_address[1])


class _Recording(httpx.AsyncHTTPTransport):
    def __init__(self) -> None:
        super().__init__()
        self.bodies: list[dict[str, Any]] = []

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        self.bodies.append(json.loads(request.content))
        return await super().handle_async_request(request)


async def _ask(port: int, received: list[dict[str, Any]]) -> dict[str, Any]:
    transport = _Recording()
    client = LiteLLMClient(
        LiteLLMConfig(host="127.0.0.1", port=port, timeout_seconds=60), transport=transport
    )
    try:
        calls = {}
        for model in (CI_PIPELINE_MODEL, CONFORMANCE_MODEL):
            before = len(received)
            await client.extract_json(model=model, text=TEXT, response_schema=SCHEMA)
            if len(received) != before + 1:
                raise SystemExit(f"{model}: the engine was asked {len(received) - before} times")
            calls[model] = {"client_sent": transport.bodies[-1], "engine_received": received[-1]}
        before, error = len(received), None
        try:
            await client.extract_json(
                model=CI_PIPELINE_MODEL, text=f"{TEXT} {CUT}", response_schema=SCHEMA
            )
        except ExtractionFailedError as refused:
            error = type(refused).__name__
        cut = {
            "model": CI_PIPELINE_MODEL,
            "engine_requests": len(received) - before,
            "client_error": error,
        }
    finally:
        await client.aclose()
    return {"calls": calls, "cut_answer": cut}


def _wait_for(port: int, gateway: subprocess.Popen[bytes], log: Path) -> None:
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline and gateway.poll() is None:
        try:
            url = f"http://127.0.0.1:{port}/health/liveliness"
            if httpx.get(url, timeout=2, trust_env=False).status_code == 200:
                return
        except httpx.HTTPError:
            pass
        time.sleep(1)
    raise SystemExit(f"the gateway did not start:\n{log.read_text(errors='replace')[-3000:]}")


def capture(image: str) -> dict[str, Any]:
    version, in_image = image_sources(image)
    config_path = CORE / "deploy" / "compose" / "litellm_config.yaml"
    config = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    routes = {
        entry["model_name"]: dict(entry["litellm_params"])
        for entry in config["model_list"]
        if entry["model_name"] in (CI_PIPELINE_MODEL, CONFORMANCE_MODEL)
    }
    received: list[dict[str, Any]] = []
    engine = _engine(received)
    Thread(target=engine.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory() as made:
        folder = Path(made)
        release, in_release = release_sources(version, folder)
        if (release, in_release) != (version, in_image):
            raise SystemExit("PyPI's release is not the image's, file for file: nothing captured")
        for entry in config["model_list"]:
            if entry["litellm_params"].get("api_base") == "http://ollama:11434":
                entry["litellm_params"]["api_base"] = f"http://127.0.0.1:{engine.server_port}"
        (folder / "config.yaml").write_text(yaml.safe_dump(config), encoding="utf-8")
        port, log = _free_port(), folder / "gateway.log"
        with log.open("wb") as sink:
            gateway = subprocess.Popen(  # noqa: S603
                [*_uvx(version), "litellm", "--config", "config.yaml"]
                + ["--host", "127.0.0.1", "--port", str(port)],
                cwd=folder,
                env=_quiet_environment(),
                stdout=sink,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
            try:
                _wait_for(port, gateway, log)
                asked = asyncio.run(_ask(port, received))
            finally:
                os.killpg(gateway.pid, signal.SIGTERM)
                gateway.wait(timeout=60)
                engine.shutdown()
                engine.server_close()
    return {
        "_captured": (
            f"{datetime.now(UTC):%Y-%m-%d}, tests/conformance/model_port/measure_gateway_cap.py "
            f"on {platform.system()} {platform.machine()}: PyPI's litellm {version}, its source "
            "files byte for byte the image's, run as a proxy on CI's config (api_base alone "
            "changed to a stand-in engine) and asked by the product's client. No container, no "
            "Ollama."
        ),
        "gateway_image": image,
        "litellm_version": version,
        "source_sha256": in_image,
        "routes": routes,
        **asked,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="capture what CI's gateway sends its engine")
    parser.add_argument("--image", required=True, help="the gateway image, name@sha256:digest")
    parser.add_argument("--out", required=True, type=Path)
    given = parser.parse_args()
    document = capture(given.image)
    given.out.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(document["calls"][CI_PIPELINE_MODEL]["engine_received"], indent=2))
    print(f"written: {given.out}")


if __name__ == "__main__":
    main()
