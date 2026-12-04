"""Every image of ours reaches Debian over HTTPS and fails on a fetch it cannot make (0.7.5, lane APT,
4 December 2026), as the Superset image already does (release gate B3b, its own test).

`apt-get update` only warns when it cannot fetch an index, and goes on with the image's old lists. The
build server refuses outbound HTTP (port 80), so on it every image's distribution fixes (`apt-get
update && apt-get upgrade`) upgraded nothing, in silence: the release rehearsal found trivy refusing
six images for fixable Debian HIGHs the skipped upgrade would have brought up. So in every stage that
runs `apt-get update`, Debian is switched to `https://deb.debian.org` in
`/etc/apt/sources.list.d/debian.sources` before the first one (every base we build on, bookworm and
trixie alike, has that file and no `/etc/apt/sources.list`), and every `apt-get update` makes a failed
fetch an error (`--error-on=any`: apt 2.6 in node:22-slim, 3.0 in python:3.12-slim and 3.13-slim).

node:22-slim carries no CA bundle, so the pages image's update reads one from a Debian stage through
a bind mount, which leaves nothing behind in the image.

The Dockerfiles are `test_dockerfiles_numeric_user.py`'s `OURS`, read with `make licence-check`'s own
parser (continued lines joined, comments left out), stage by stage, since each `FROM` starts afresh.
The model gateway is Wolfi (`apk`) and runs no `apt-get`; Superset is held by its own test."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from tools.licence_check import _instructions

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
OURS = sorted(  # `test_dockerfiles_numeric_user.py`'s own list
    p
    for p in CORE.rglob("Dockerfile*")
    if p.is_file() and not {"node_modules", ".venv"} & set(p.parts)
)
SOURCES = "/etc/apt/sources.list.d/debian.sources"
SWITCH = f"sed -i 's|http://deb.debian.org|https://deb.debian.org|g' {SOURCES}"
SUPERSET = CORE / "deploy" / "superset" / "Dockerfile"
PAGES = CORE / "apps" / "pages" / "Dockerfile"
CA_MOUNT = "--mount=type=bind,from=debian-trust,source=/etc/ssl/certs/ca-certificates.crt,target=/etc/ssl/certs/ca-certificates.crt"  # fmt: skip


def _text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _stages(text: str) -> list[list[str]]:
    """Each stage's `RUN` arguments, in order."""
    stages: list[list[str]] = []
    for instruction in _instructions(text):
        word, _, rest = instruction.partition(" ")
        if word.upper() == "FROM":
            stages.append([])
        elif word.upper() == "RUN" and stages:
            stages[-1].append(rest)
    return stages


# An update of apt's lists in any form (review R43, item 1): `apt-get` or apt's own front end `apt`,
# with options before the command (`-qq`, `-o Key=value`) or after it, up to the shell's next `&&`,
# `||`, `;` or `|`.
UPDATE = re.compile(
    r"\bapt(?:-get)?(?P<pre>(?:\s+(?:-o\s+\S+|-\S+))*)\s+update\b(?P<post>[^;&|]*)"
)


def _fails_on_any_error(update: re.Match[str]) -> bool:
    return "--error-on=any" in (update["pre"] + update["post"]).split()


def apt_problems(text: str) -> list[str]:
    """What is wrong: an update that only warns, or a stage whose first update comes before Debian is
    switched to HTTPS (in an earlier `RUN` of the stage, or earlier in the same one)."""
    problems: list[str] = []
    for runs in _stages(text):
        first = next((i for i, run in enumerate(runs) if UPDATE.search(run)), None)
        if first is None:
            continue
        joined = " ".join(runs[: first + 1])
        update = UPDATE.search(joined)
        assert update is not None
        if SWITCH not in joined[: update.start()]:
            problems.append(f"Debian is not reached over HTTPS before: {runs[first]}")
        for run in runs:
            if not all(_fails_on_any_error(u) for u in UPDATE.finditer(run)):
                problems.append(f"an apt update that only warns: {run}")
    return problems


def runs_an_update(text: str) -> bool:
    """Whether any stage's `RUN` updates apt's lists, read from the instructions (comments left out)."""
    return any(UPDATE.search(run) for runs in _stages(text) for run in runs)


APT = [p for p in OURS if p != SUPERSET and runs_an_update(_text(p))]
WORKER = CORE / "services" / "worker" / "Dockerfile"


def test_every_debian_image_is_found() -> None:
    names = {str(p.relative_to(CORE)) for p in APT}
    assert {
        "services/api/Dockerfile", "services/ingest/Dockerfile", "services/ner/Dockerfile",
        "services/worker/Dockerfile", "services/report_sync/Dockerfile", "services/laurium/Dockerfile",
        "apps/pages/Dockerfile", "harness/Dockerfile",
    } <= names  # fmt: skip


def test_the_model_gateway_runs_no_apt() -> None:
    litellm = _text(CORE / "deploy" / "litellm" / "Dockerfile")
    assert not runs_an_update(litellm)
    assert not re.search(r"\bapt(-get)?\b", "\n".join(_instructions(litellm)))


@pytest.mark.parametrize("dockerfile", APT, ids=lambda p: str(p.relative_to(CORE)))
def test_debian_is_reached_over_https_and_a_failed_fetch_is_an_error(
    dockerfile: Path,
) -> None:
    assert apt_problems(_text(dockerfile)) == []


def trust_problems(text: str) -> list[str]:
    """What is wrong with the pages image's `debian-trust` stage: an update that does not mount its
    CA bundle, or anything of it that ships (review R43, item 2): no instruction names the stage but
    its own declaration and the update `RUN`s that mount it, and it is not the image's last stage."""
    problems: list[str] = []
    runs = [run for stage in _stages(text) for run in stage if UPDATE.search(run)]
    if not runs or not all(run.startswith(CA_MOUNT) for run in runs):
        problems.append("an update does not mount debian-trust's CA bundle")
    instructions = _instructions(text)
    declared = re.compile(r"FROM\s+\S+\s+AS\s+debian-trust", re.IGNORECASE)
    for instruction in instructions:
        if "debian-trust" not in instruction:
            continue
        word, _, rest = instruction.partition(" ")
        mounting = (
            word.upper() == "RUN" and rest.startswith(CA_MOUNT) and UPDATE.search(rest)
        )
        if not (declared.fullmatch(instruction) or mounting):
            problems.append(f"something of debian-trust ships: {instruction}")
    froms = [i for i in instructions if i.partition(" ")[0].upper() == "FROM"]
    if froms and declared.fullmatch(froms[-1]):
        problems.append("debian-trust ships: it is the image's last stage")
    return problems


def test_the_pages_update_reads_a_ca_bundle_it_does_not_ship() -> None:
    assert trust_problems(_text(PAGES)) == []


# --- each refusal planted in a real Dockerfile's own text (rule 15) -----------------------------------


@pytest.mark.parametrize("dockerfile", APT, ids=lambda p: str(p.relative_to(CORE)))
def test_the_check_fails_for_an_update_that_only_warns(dockerfile: Path) -> None:
    planted = _text(dockerfile).replace(
        "apt-get update --error-on=any", "apt-get update", 1
    )
    assert any("only warns" in p for p in apt_problems(planted))


@pytest.mark.parametrize(
    ("old", "new"),
    [
        # B: the update given apt's options before its command, and no `--error-on=any`.
        ("apt-get update --error-on=any", "apt-get -qq update"),
        # C: apt's own front end, `apt`, for the update and the upgrade.
        (
            "apt-get update --error-on=any && apt-get upgrade -y",
            "apt update && apt upgrade -y",
        ),
    ],
    ids=["apt-get -qq update", "apt update"],
)
def test_the_check_fails_for_another_form_of_the_update(old: str, new: str) -> None:
    """The review's plants B and C (R43), in the worker's real text: a new image written this way
    must be found, and its update must be held to `--error-on=any`."""
    planted = _text(WORKER).replace(old, new, 1)
    assert planted != _text(WORKER)
    assert runs_an_update(planted)
    assert any("only warns" in p for p in apt_problems(planted))


@pytest.mark.parametrize(
    "form",
    ["apt-get -qq update --error-on=any", "apt-get update -qq --error-on=any"],
)
def test_an_update_with_other_options_and_the_error_flag_passes(form: str) -> None:
    planted = _text(WORKER).replace("apt-get update --error-on=any", form, 1)
    assert planted != _text(WORKER)
    assert apt_problems(planted) == []


@pytest.mark.parametrize("dockerfile", APT, ids=lambda p: str(p.relative_to(CORE)))
def test_the_check_fails_for_debian_over_http(dockerfile: Path) -> None:
    planted = _text(dockerfile).replace(f"    && {SWITCH} \\\n", "", 1)
    assert planted != _text(dockerfile)
    assert any("over HTTPS" in p for p in apt_problems(planted))


def test_the_check_fails_for_a_switch_after_the_update() -> None:
    planted = _text(PAGES).replace(
        f"    && {SWITCH} \\\n    && apt-get update --error-on=any",
        f"    && apt-get update --error-on=any && {SWITCH}",
        1,
    )
    assert planted != _text(PAGES)
    assert any("over HTTPS" in p for p in apt_problems(planted))


def test_the_check_fails_for_a_switch_in_another_stage() -> None:
    """The builder stage's switch does nothing for the stage that ships."""
    planted = f"FROM python:3.12-slim AS builder\nRUN {SWITCH}\nFROM python:3.12-slim\nRUN apt-get update --error-on=any\n"  # fmt: skip
    assert any("over HTTPS" in p for p in apt_problems(planted))


@pytest.mark.parametrize(
    "shipped",
    [
        # E (review R43, item 2): the bundle copied into the image that ships.
        "COPY --from=debian-trust /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt\n",
        # The trust stage as a later stage's base.
        "FROM debian-trust AS shipped\n",
    ],
    ids=["COPY --from", "FROM"],
)
def test_the_check_fails_for_debian_trust_shipped(shipped: str) -> None:
    """Nothing of `debian-trust` ships (B13a's `ships`, and the pages Dockerfile's own comment)."""
    planted = _text(PAGES).replace(
        "USER 10001:10001\n", shipped + "USER 10001:10001\n", 1
    )
    assert planted != _text(PAGES)
    assert any("ships" in p for p in trust_problems(planted))


def test_the_check_fails_for_a_pages_update_without_the_ca_bundle() -> None:
    planted = _text(PAGES).replace(f"RUN {CA_MOUNT} \\\n", "RUN ", 1)
    assert planted != _text(PAGES)
    runs = [run for stage in _stages(planted) for run in stage if UPDATE.search(run)]
    assert not all(run.startswith(CA_MOUNT) for run in runs)


def test_the_check_fails_for_debian_trust_as_the_last_stage() -> None:
    planted = _text(PAGES) + "FROM python:3.12-slim AS debian-trust\n"
    assert any("last stage" in p for p in trust_problems(planted))
