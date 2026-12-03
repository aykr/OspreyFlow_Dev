"""The page service's run-time image ships no npm (0.7.5; CI run 46920687213, `trivy-image-pages`).

The image is `FROM node:22-slim`, whose Node carries npm (`/usr/local/lib/node_modules/npm`, with
`npm` and `npx` beside `node`) and corepack. The service runs `node apps/pages/dist/server/main.js` and
its health check runs `node`; nothing at run time calls npm. The first scan of the image (the job the
foundation added) found 28 HIGH and CRITICAL advisories, every one in a package of npm's own
(`tar`, `pacote`, `sigstore`, `cross-spawn`, `ip-address`, `picomatch`, `brace-expansion`); none is in
the service's own run-time packages. So the last stage removes npm, npx and corepack.

Rule 12, the test that fails if the image carries npm again: `test_the_real_image_removes_npm`, and
`test_the_removal_taken_out_is_refused` plants that loss in the real Dockerfile's own text (rule 15:
the shape the check really reads). The scan itself (`trivy`, in CI) is the proof on the built image;
this check reads `apps/pages/Dockerfile` by name and walks no folder.
"""

from __future__ import annotations

from pathlib import Path

from tools.licence_check import _instructions

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
DOCKERFILE = (CORE / "apps" / "pages" / "Dockerfile").read_text(encoding="utf-8")

#: What the base image's Node brings that the service never runs.
REMOVED = (
    "/usr/local/lib/node_modules/npm",
    "/usr/local/lib/node_modules/corepack",
    "/usr/local/bin/npm",
    "/usr/local/bin/npx",
    "/usr/local/bin/corepack",
)


def _last_stage(dockerfile: str) -> list[str]:
    """The instructions of the image's last stage (from its `FROM` on), comments left out and
    continued lines joined, as `make licence-check` reads a Dockerfile."""
    stage: list[str] = []
    for instruction in _instructions(dockerfile):
        if instruction.split(" ", 1)[0].upper() == "FROM":
            stage = []
        stage.append(instruction)
    return stage


def npm_problems(dockerfile: str) -> list[str]:
    """What is wrong: a path of npm's (or corepack's) the last stage does not remove with `rm -rf`, or
    an npm, npx or corepack call in that stage after it is removed."""
    stage = _last_stage(dockerfile)
    problems = []
    removing = [i for i in stage if i.upper().startswith("RUN ") and "rm -rf" in i]
    for path in REMOVED:
        if not any(path in i for i in removing):
            problems.append(f"the run-time stage does not remove {path}")
    if removing:
        first = stage.index(removing[0])
        for instruction in stage[first + 1:]:
            words = instruction.replace(";", " ").replace("&&", " ").split()
            if any(w in ("npm", "npx", "corepack") for w in words):
                problems.append(f"the run-time stage calls npm after removing it: {instruction}")
    return problems


def test_the_real_image_removes_npm() -> None:
    assert npm_problems(DOCKERFILE) == []


def test_the_removal_taken_out_is_refused() -> None:
    lines = DOCKERFILE.splitlines()
    kept = [line for line in lines if "node_modules/npm" not in line]
    assert len(kept) < len(lines), "the plant changed nothing: the removal is not on a line of its own"
    planted = "\n".join(kept) + "\n"
    assert "the run-time stage does not remove /usr/local/lib/node_modules/npm" in npm_problems(planted)


def test_the_removal_in_an_earlier_stage_only_is_refused() -> None:
    """Removing npm in a build stage does nothing for the image that ships."""
    earlier = "FROM node:22-slim AS builder\nRUN rm -rf " + " ".join(REMOVED) + "\nFROM node:22-slim\nCMD [\"node\"]\n"
    assert len(npm_problems(earlier)) == len(REMOVED)


def test_an_npm_call_after_the_removal_is_refused() -> None:
    late = DOCKERFILE + "\nRUN npm --version\n"
    assert any("calls npm after removing it" in p for p in npm_problems(late))
