"""The release evidence: the golden set run on the deployment model, on a GPU, and its figure
recorded (slice CO3g; the owner, 27 November 2026). CI's job runs a smaller model that checks the
pipeline and skips `test_golden_set.py`; this is where the deployment model's recall comes from. The
command to run, and what its record holds, are in `process/lanes/v062/slices/RL2.md`.

**It records a figure and judges none.** `baseline.json` was measured on ADR-020's 0.5B pin, so it
is no floor for a deployment's model, and this command compares with nothing: the figure goes to
whoever decides the release.

**A record is written only when it can say what was measured.** The model is one a deployment may
choose (`EXTRACTION_MODELS`, each pinned to its Ollama manifest id). Before any call, the Ollama at
`--ollama-url` must serve that manifest under that name. After the run it must hold the model
loaded, the same manifest, and **wholly on the GPU** (`size_vram` equal to `size`): that is what
ties the run to that Ollama and to its GPU. Otherwise it is refused and nothing is written, and so
it is when the file is already there, or would be inside the checkout being measured: left there, it
would be an uncommitted file to the next model's run. The calls themselves go through the gateway
`LITELLM_HOST`, `LITELLM_PORT` and `LITELLM_API_KEY` name, as the golden set's own do; the gateway
must route the model to that Ollama. No address and no key is written to the record.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from schemas.deployment import EXTRACTION_MODELS
from tests.golden.cases import ALL_CASES
from tests.golden.harness import N_RUNS, run_golden_set, summarise

RECORD = "golden-set-deployment-model"
SCHEMA = 1
_HERE = Path(__file__).resolve().parent


class EvidenceRefused(Exception):
    """Why no record was written."""


def _git(*arguments: str) -> str:
    done = subprocess.run(  # noqa: S603
        ["git", "-C", str(_HERE), *arguments],  # noqa: S607
        capture_output=True,
        text=True,
    )
    if done.returncode != 0:
        raise EvidenceRefused(
            f"the commit being measured cannot be read: git said {done.stderr.strip()!r}"
        )
    return done.stdout.strip()


async def _read(ollama: httpx.AsyncClient, path: str) -> dict[str, Any]:
    response = await ollama.get(path)
    response.raise_for_status()
    body: dict[str, Any] = response.json()
    return body


def _named(body: dict[str, Any], model: str) -> dict[str, Any] | None:
    return next((m for m in body.get("models") or [] if m.get("name") == model), None)


def _is_pin(held: dict[str, Any], manifest: str) -> bool:
    return str(held.get("digest") or "").removeprefix("sha256:").startswith(manifest)


async def served_manifest(ollama: httpx.AsyncClient, model: str, manifest: str) -> None:
    held = _named(await _read(ollama, "/api/tags"), model)
    if held is None or not _is_pin(held, manifest):
        found = "does not have it" if held is None else f"has manifest {held.get('digest')!r}"
        raise EvidenceRefused(
            f"{model} is pinned to manifest {manifest}, and the Ollama named {found}"
        )


async def held_on_gpu(ollama: httpx.AsyncClient, model: str, manifest: str) -> tuple[int, int]:
    """`(size, size_vram)` of the loaded model: refused unless it is the pin, wholly on the GPU."""
    held = _named(await _read(ollama, "/api/ps"), model)
    if held is None or not _is_pin(held, manifest):
        raise EvidenceRefused(
            f"{model} (manifest {manifest}) is not loaded in the Ollama named after the run, so it "
            "cannot be shown that it served the run: check which Ollama the gateway routes to"
        )
    size, on_gpu = int(held.get("size") or 0), int(held.get("size_vram") or 0)
    if size <= 0 or on_gpu < size:
        raise EvidenceRefused(
            f"{model} was not held wholly on the GPU ({on_gpu} of {size} bytes), so this is not "
            "the measurement the release asks for"
        )
    return size, on_gpu


async def record(
    *,
    model: str,
    ollama_url: str,
    out: Path,
    n_runs: int = N_RUNS,
    ollama_transport: httpx.AsyncBaseTransport | None = None,
) -> dict[str, Any]:
    manifest = EXTRACTION_MODELS.get(model)
    if manifest is None:
        raise EvidenceRefused(
            f"{model!r} is not a model a deployment may choose ({', '.join(EXTRACTION_MODELS)})"
        )
    if out.exists():
        raise EvidenceRefused(f"{out} is already there: a record is never written over")
    checkout = Path(_git("rev-parse", "--show-toplevel")).resolve()
    if out.resolve().is_relative_to(checkout):
        raise EvidenceRefused(
            f"{out} is inside the checkout being measured ({checkout}), where the next model's "
            "record would count it as uncommitted: write it outside, and commit the records once "
            "every model is measured"
        )
    commit = _git("rev-parse", "HEAD")
    # Untracked files named, whatever the person's own git settings say.
    tree_clean = _git("status", "--porcelain", "--untracked-files=normal") == ""

    async with httpx.AsyncClient(
        base_url=ollama_url, transport=ollama_transport, timeout=30.0
    ) as ollama:
        await served_manifest(ollama, model, manifest)
        started = time.monotonic()
        results = await run_golden_set(ALL_CASES, model=model, n_runs=n_runs)
        seconds = time.monotonic() - started
        size, on_gpu = await held_on_gpu(ollama, model, manifest)
        version = str((await _read(ollama, "/api/version")).get("version"))

    cases = {
        case_id: {
            category: {"recall": scores["recall"], "precision": scores["precision"]}
            for category, scores in categories.items()
        }
        for case_id, categories in summarise(results).items()
    }
    document = {
        "record": RECORD,
        "schema": SCHEMA,
        "measured_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "commit": commit,
        "tree_clean": tree_clean,
        "model": model,
        "manifest": manifest,
        "engine": {"ollama_version": version, "size_bytes": size, "size_vram_bytes": on_gpu},
        "runs_per_case": n_runs,
        "seconds": round(seconds, 1),
        "cases": cases,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("x", encoding="utf-8") as handle:
        handle.write(json.dumps(document, indent=2) + "\n")
    return document


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n")[0])
    parser.add_argument("--model", required=True, choices=sorted(EXTRACTION_MODELS))
    parser.add_argument("--ollama-url", required=True, help="the Ollama that serves the run")
    parser.add_argument(
        "--out", required=True, type=Path, help="the record to write (new, outside the checkout)"
    )
    options = parser.parse_args(argv)
    try:
        document = asyncio.run(
            record(model=options.model, ollama_url=options.ollama_url, out=options.out)
        )
    except EvidenceRefused as refused:
        print(f"no record written: {refused}", file=sys.stderr)  # noqa: T201
        return 1
    for case_id, categories in document["cases"].items():
        for category, scores in categories.items():
            print(  # noqa: T201
                f"{case_id}/{category} on {document['model']} over {document['runs_per_case']} "
                f"runs: recall {scores['recall']:.4f}, precision {scores['precision']:.4f}"
            )
    print(f"recorded in {options.out}")  # noqa: T201
    return 0


if __name__ == "__main__":
    sys.exit(main())
