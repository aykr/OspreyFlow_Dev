"""The model port's release evidence: `ModelPort`'s conformance suite (`test_suite.py`) run on the
catalogue's conformance model, `granite4:1b`, on the models runner, before each release, and its
outcome recorded (the owner's R172, 8 December 2026; `06_DECISIONS.md` ADR-020's release evidence
addendum).

**Why here and not in CI.** CI's `conformance-model` job checks the pipeline on a small model of its
own (CO3g: `OSPREY_CONFORMANCE_SETTING=ci`, `smollm2:360m`), so no CI job asks the conformance model
anything. This is where it is proven. It is a release check, run on the owner's word before a
release, and never in `make ci`. The command, and where its record goes, are in
`process/lanes/v062/slices/RL2.md` ("Release evidence").

**What it runs.** The suite exactly as pytest runs it, in a process of its own, with CO3g's setting
taken out of that process's environment, so `pipeline_model()` is the conformance model and nothing
else. Every call goes through the gateway that `LITELLM_HOST`, `LITELLM_PORT` and `LITELLM_API_KEY`
name, which must route the conformance model, the embed model and the transcription model to the
runner's engines. Laurium's cases skip here, saying so: Laurium runs only in its own environment.

**A record is written only when it can say what was measured**, as
`tests/golden/release_evidence.py` holds the golden set's (and with its checks): before the run the
Ollama at `--ollama-url` must serve
the conformance model's pinned manifest under its name; after it, that Ollama must hold the model
loaded at that manifest, which ties the run's calls to that Ollama. The file must be new and outside
the checkout measured. Otherwise nothing is written and it exits 1, saying why.

**A failed suite is evidence too.** When the suite fails, the record is written with `outcome`
`failed` and each case's outcome, and the command exits 1: a release waits for a record whose
`outcome` is `passed` and whose `tree_clean` is true. It judges nothing else.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from adapters.model_litellm import CONFORMANCE_MODEL
from schemas.model_catalogue import load_catalogue
from tests.conformance.model_port.model_setting import SETTING
from tests.golden import release_evidence as golden
from tests.golden.release_evidence import EvidenceRefused, served_manifest

RECORD = "model-port-conformance-model"
SCHEMA = 1
_BUILD = Path(__file__).resolve().parents[3]
SUITE = "tests/conformance/model_port/test_suite.py"

#: Runs the suite: given the JUnit report's path and the environment, returns pytest's exit code.
SuiteRunner = Callable[[Path, Mapping[str, str]], int]


def pinned_manifest() -> str:
    """The conformance model's pin, the catalogue's (ADR-095 Amendment 3)."""
    pins = {m.name: m.digest for m in load_catalogue().models}
    return pins[CONFORMANCE_MODEL]


def run_suite(report: Path, environment: Mapping[str, str]) -> int:
    """`test_suite.py` in a pytest of its own, from `OspreyFlow_Core`, as CI's job runs it."""
    done = subprocess.run(  # noqa: S603
        [
            sys.executable,
            "-m",
            "pytest",
            "-c",
            str(_BUILD / "pytest.ini"),
            "-p",
            "no:cacheprovider",
            f"--junitxml={report}",
            str(_BUILD / SUITE),
        ],
        cwd=_BUILD.parent / "OspreyFlow_Core",
        env=dict(environment),
        check=False,
    )
    return done.returncode


def _cases(report: Path) -> dict[str, str]:
    """Each case's outcome from the run's JUnit report: passed, failed, error or skipped."""
    if not report.exists():
        return {}
    cases: dict[str, str] = {}
    for case in ET.parse(report).getroot().iter("testcase"):  # noqa: S314 - the run's own report
        outcome = "passed"
        for child in case:
            if child.tag in ("skipped", "failure", "error"):
                outcome = {"failure": "failed"}.get(child.tag, child.tag)
        cases[case.get("name", "")] = outcome
    return cases


async def _held(ollama: httpx.AsyncClient, model: str, manifest: str) -> tuple[int, int]:
    """`(size, size_vram)` of the loaded model: refused unless it is the pin, loaded."""
    held = golden._named(await golden._read(ollama, "/api/ps"), model)
    if held is None or not golden._is_pin(held, manifest):
        raise EvidenceRefused(
            f"{model} (manifest {manifest}) is not loaded in the Ollama named after the run, so it "
            "cannot be shown that it served the run: check which Ollama the gateway routes to"
        )
    return int(held.get("size") or 0), int(held.get("size_vram") or 0)


async def record(
    *,
    ollama_url: str,
    out: Path,
    ollama_transport: httpx.AsyncBaseTransport | None = None,
    run: SuiteRunner = run_suite,
) -> dict[str, Any]:
    model, manifest = CONFORMANCE_MODEL, pinned_manifest()
    if out.exists():
        raise EvidenceRefused(f"{out} is already there: a record is never written over")
    checkout = Path(golden._git("rev-parse", "--show-toplevel")).resolve()
    if out.resolve().is_relative_to(checkout):
        raise EvidenceRefused(
            f"{out} is inside the checkout being measured ({checkout}): write it outside, and "
            "commit the records once every one is made"
        )
    commit = golden._git("rev-parse", "HEAD")
    tree_clean = golden._git("status", "--porcelain", "--untracked-files=normal") == ""
    # CO3g's setting is CI's job's alone: here the suite calls the conformance model.
    environment = {k: v for k, v in os.environ.items() if k != SETTING}

    async with httpx.AsyncClient(
        base_url=ollama_url, transport=ollama_transport, timeout=30.0
    ) as ollama:
        await served_manifest(ollama, model, manifest)
        with tempfile.TemporaryDirectory() as folder:
            report = Path(folder) / "report.xml"
            code = run(report, environment)
            cases = _cases(report)
        size, on_gpu = await _held(ollama, model, manifest)
        version = str((await golden._read(ollama, "/api/version")).get("version"))

    ran = [o for o in cases.values() if o != "skipped"]
    passed = code == 0 and bool(ran) and all(o == "passed" for o in ran)
    document = {
        "record": RECORD,
        "schema": SCHEMA,
        "measured_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "commit": commit,
        "tree_clean": tree_clean,
        "model": model,
        "manifest": manifest,
        "engine": {"ollama_version": version, "size_bytes": size, "size_vram_bytes": on_gpu},
        "suite": SUITE,
        "outcome": "passed" if passed else "failed",
        "cases": cases,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("x", encoding="utf-8") as handle:
        handle.write(json.dumps(document, indent=2) + "\n")
    return document


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n")[0])
    parser.add_argument("--ollama-url", required=True, help="the Ollama that serves the run")
    parser.add_argument(
        "--out", required=True, type=Path, help="the record to write (new, outside the checkout)"
    )
    options = parser.parse_args(argv)
    try:
        document = asyncio.run(record(ollama_url=options.ollama_url, out=options.out))
    except EvidenceRefused as refused:
        print(f"no record written: {refused}", file=sys.stderr)  # noqa: T201
        return 1
    print(  # noqa: T201
        f"the model port's suite on {document['model']} ({document['manifest']}): "
        f"{document['outcome']}; recorded in {options.out}"
    )
    return 0 if document["outcome"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
