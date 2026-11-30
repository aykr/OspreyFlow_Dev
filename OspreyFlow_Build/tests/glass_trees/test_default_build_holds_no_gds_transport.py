"""Slice PL7c, item 3 and item 5: a default build of the workspace holds no GDS Transport file, and the register's
claim that it ships "only when appearance.govuk_identity is on" holds (ADR-152 decision 14, invariant I9; the owner's
ruling of 21 November 2026: the face's files leave the default build and are added only for a deployment with the
GOV.UK identity switched on; not a sovereignty gap).

**What is read, and why it is not a full `vite build`.** The workspace's `dev` and `build` scripts run
`scripts/sync_govuk_assets.mjs` first; it writes the GOV.UK Frontend fonts, images and stylesheet into
`apps/workspace/public/assets/govuk/`, and Vite copies everything under `public/` into `dist/` byte for byte, keeping the
path (`scripts/dist_compare.mjs` says the same about `assets/govuk/`). Nothing else in the workspace's build writes a file
under that folder (`test_nothing_else_in_the_build_writes_govuk_files` reads `vite.config.ts` and the manifest for it). So
the build's declared output for this face is exactly what the sync step leaves in `public/`: this test runs that step, with
`node`, in a scratch copy of the workspace folder, once with the switch off (nothing set: the default) and once with it
on, and reads every file it wrote. That is the same bytes a `dist/` would hold, in seconds and with no browser bundle in
the way. (A real `vite build` was run by hand for the report's before-and-after lists.)

**What fails a default build.** Any file whose content hash is one of the four faces in the installed `govuk-frontend`
(so a renamed copy is found), any file under `assets/govuk/fonts/`, any font-file name in the package's `<stem>-<hash>-v2`
shape, any text file that names the family `GDS Transport`, declares an `@font-face`, or refers to `govuk-crest` (the
crown image). With the switch on the same reading must find all four faces, the `@font-face` rules and the crest, so the
check cannot pass by the build producing nothing; and the default's stylesheet must still hold the GOV.UK Frontend rules
(`.govuk-header`), balanced, so a default build is a working fallback and not an empty file.

**Rule 15, the planted faults, at the shape the build writes.** `test_sync_made_unconditional_is_red`: the real
`sync_govuk_assets.mjs` with its `identityOn` made to return `true` (the script as it was before this slice, in effect:
it ran for every build), run with the switch off: the faces appear and the check names them. `test_a_renamed_face_is_found_by_its_hash`,
`test_the_build_script_forcing_the_switch_is_refused`, `test_a_dockerfile_defaulting_the_switch_on_is_refused` and
`test_a_renderer_passing_the_argument_when_the_switch_is_off_is_refused` plant the other ways it could come back, each in the
real file's own text or the renderer's own output.

**The folders this test walks** (the conductor's scan-map row, kept): under `OspreyFlow_Core`, `apps/workspace/`
(`package.json`, `Dockerfile`, `vite.config.ts` and `scripts/sync_govuk_assets.mjs` by name; the scratch copy it makes
holds only the script), `packages/design/fonts.json`, `harness/render.py` (called, not walked) and the installed
`node_modules/govuk-frontend` faces. It never writes into the repository. Under `OspreyFlow_Build`: `spec/LICENCE_REGISTER.yaml`.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
from schemas.deployment import OspreyConfig
from tools.layout import CORE
from tools.licence_check import _instructions

from harness.render import (
    GOVUK_IDENTITY_SERVICES,
    GOVUK_IMAGE_TAG_SUFFIX,
    GovukIdentityNeedsABuild,
    compose_services,
    render,
    service_images,
)

APP = CORE / "apps" / "workspace"
SCRIPT = APP / "scripts" / "sync_govuk_assets.mjs"
PACKAGE_JSON = APP / "package.json"
DOCKERFILE = APP / "Dockerfile"
VITE_CONFIG = APP / "vite.config.ts"
FONTS_LIST = CORE / "packages" / "design" / "fonts.json"
GOVUK_FRONTEND = CORE / "node_modules" / "govuk-frontend" / "dist" / "govuk" / "assets"
NODE = shutil.which("node")
SWITCH = "OSPREY_GOVUK_IDENTITY"

#: The package's own file names for the faces: `bold-b542beb274-v2.woff2`, `light-94a07e06a1-v2.woff`.
FACE_NAME = re.compile(r"^(bold|light)-[0-9a-f]{10}-v\d+\.(woff2?|ttf|otf|eot)$")
TEXT_SUFFIXES = {".css", ".js", ".mjs", ".html", ".json", ".svg", ".txt", ".map"}


# ------------------------------------------------------------------------------------- the reference: the real faces


def real_faces() -> dict[str, str]:
    """`{file name: sha256}` for the faces in the installed `govuk-frontend` (the content the check matches by)."""
    folder = GOVUK_FRONTEND / "fonts"
    assert folder.is_dir(), "govuk-frontend is not installed: run `npm ci`"
    found = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(folder.iterdir()) if p.is_file()}
    assert len(found) == 4, found  # bold and light, each woff and woff2 (6.6.0)
    return found


# --------------------------------------------------------------- the check a default build's output must pass


def default_build_problems(files: dict[str, bytes], faces: dict[str, str]) -> list[str]:
    """What is wrong with the output of a default build: `files` is `{path under public/: bytes}`. Empty when it holds no
    GDS Transport face, no rule that declares or names it, and no crown image."""
    hashes = set(faces.values())
    out: list[str] = []
    for rel, data in sorted(files.items()):
        base = rel.rsplit("/", 1)[-1]
        if hashlib.sha256(data).hexdigest() in hashes:
            out.append(f"{rel}: its content is a GDS Transport face (by hash)")
        elif FACE_NAME.match(base) or "govuk/fonts/" in "/" + rel:
            out.append(f"{rel}: a GDS Transport face file (by name or folder)")
        if Path(rel).suffix in TEXT_SUFFIXES:
            text = data.decode("utf-8", "replace")
            if "GDS Transport" in text:
                out.append(f"{rel}: names the family GDS Transport")
            if "@font-face" in text:
                out.append(f"{rel}: declares an @font-face")
            if "govuk-crest" in text or base == "govuk-crest.svg":
                out.append(f"{rel}: names the crown image")
        elif base == "govuk-crest.svg":
            out.append(f"{rel}: the crown image")
    return out


# --------------------------------------------------------------------------------- running the build's sync step


def run_sync(
    scratch: Path, *, switch: str | None = None, script: str | None = None, stale: bool = False
) -> dict[str, bytes]:
    """Runs the workspace's sync step in a scratch copy of its folder (only the script, and `node_modules` linked so the
    package resolves as it does in the checkout) with the switch as given (`None`: not set, the default), and returns every
    file it wrote under `public/`, `{path relative to public/: bytes}`."""
    assert NODE, "node is needed to run the sync step"
    app = scratch / "apps" / "workspace"
    (app / "scripts").mkdir(parents=True)
    (app / "scripts" / SCRIPT.name).write_text(script if script is not None else SCRIPT.read_text("utf-8"), "utf-8")
    (scratch / "node_modules").symlink_to(CORE / "node_modules")
    if stale:  # what an earlier build with the switch on would have left behind
        old = app / "public" / "assets" / "govuk" / "fonts"
        old.mkdir(parents=True)
        (old / "bold-b542beb274-v2.woff2").write_bytes(b"wOF2 an earlier build")
    env = {k: v for k, v in os.environ.items() if k != SWITCH}
    if switch is not None:
        env[SWITCH] = switch
    done = subprocess.run(  # noqa: S603
        [NODE, str(Path("scripts") / SCRIPT.name)], cwd=app, env=env, capture_output=True, text=True, timeout=120, check=False
    )
    assert done.returncode == 0, done.stdout + done.stderr
    public = app / "public"
    return {p.relative_to(public).as_posix(): p.read_bytes() for p in sorted(public.rglob("*")) if p.is_file()}


@pytest.fixture(scope="module")
def faces() -> dict[str, str]:
    return real_faces()


@pytest.fixture(scope="module")
def default_output(tmp_path_factory: pytest.TempPathFactory) -> dict[str, bytes]:
    return run_sync(tmp_path_factory.mktemp("default"))


@pytest.fixture(scope="module")
def identity_output(tmp_path_factory: pytest.TempPathFactory) -> dict[str, bytes]:
    return run_sync(tmp_path_factory.mktemp("identity"), switch="1")


# --------------------------------------------------------------------------------------- item 3: the default build


def test_a_default_build_holds_no_gds_transport_file(default_output: dict[str, bytes], faces: dict[str, str]) -> None:
    assert default_build_problems(default_output, faces) == []


def test_a_default_build_still_holds_the_fallback_stylesheet(default_output: dict[str, bytes]) -> None:
    """The GOV.UK look with the switch off is a fallback, not a broken request: the stylesheet is there, whole, with the
    face's rules taken out (the page then draws in the fallback stack: ADR-152 decision 14)."""
    css = default_output["assets/govuk/govuk-frontend.css"].decode("utf-8")
    assert ".govuk-header" in css and ".govuk-footer" in css and ".govuk-phase-banner" in css
    assert css.count("{") == css.count("}")
    # No request for a file the build does not hold: every url() the stylesheet carries points at a file in the output.
    for ref in re.findall(r"url\(([^)]+)\)", css):
        assert ref.strip("\"'").lstrip("/") in default_output, ref


def test_the_switch_on_holds_the_faces_so_the_check_cannot_pass_by_producing_nothing(
    identity_output: dict[str, bytes], faces: dict[str, str]
) -> None:
    held = {Path(rel).name: hashlib.sha256(data).hexdigest() for rel, data in identity_output.items() if "fonts/" in rel}
    assert held == faces
    problems = default_build_problems(identity_output, faces)
    assert len([p for p in problems if "(by hash)" in p]) == 4
    assert any("declares an @font-face" in p for p in problems)
    assert any("names the family GDS Transport" in p for p in problems)
    assert any("govuk-crest" in p or "crown image" in p for p in problems)
    # And with it on the stylesheet's own urls all resolve, the crest included.
    css = identity_output["assets/govuk/govuk-frontend.css"].decode("utf-8")
    for ref in re.findall(r"url\(([^)]+)\)", css):
        assert ref.strip("\"'").lstrip("/") in identity_output, ref


@pytest.mark.parametrize("value", ["", "0", "false", "no", "off", " "])
def test_only_a_yes_turns_the_switch_on(tmp_path: Path, faces: dict[str, str], value: str) -> None:
    assert default_build_problems(run_sync(tmp_path, switch=value), faces) == []


@pytest.mark.parametrize("value", ["1", "true", "TRUE"])
def test_the_switch_on_spellings(tmp_path: Path, faces: dict[str, str], value: str) -> None:
    assert default_build_problems(run_sync(tmp_path, switch=value), faces) != []


def test_a_switch_turned_off_clears_what_an_earlier_build_left(tmp_path: Path, faces: dict[str, str]) -> None:
    """A developer who built with the switch on and then without must not keep the faces in `public/`: the step removes
    the folder first, whichever way it runs."""
    assert default_build_problems(run_sync(tmp_path, stale=True), faces) == []


# ------------------------------------------------------------ rule 15: each way the face could come back, planted


def _unconditional(script: str) -> str:
    """The real script with `identityOn` made to answer yes whatever is set: the way it ran before this slice."""
    planted, n = re.subn(r"export function identityOn\([^)]*\) \{.*?\n\}\n", "export function identityOn() { return true; }\n", script, flags=re.S)
    assert n == 1, "the script has no `identityOn` function the plant can replace: update this test with the script"
    return planted


def test_sync_made_unconditional_is_red(tmp_path: Path, faces: dict[str, str]) -> None:
    files = run_sync(tmp_path, script=_unconditional(SCRIPT.read_text("utf-8")))  # the switch is NOT set
    problems = default_build_problems(files, faces)
    assert len([p for p in problems if "(by hash)" in p]) == 4, problems
    assert any("declares an @font-face" in p for p in problems)


def test_a_renamed_face_is_found_by_its_hash(faces: dict[str, str]) -> None:
    name, _ = next(iter(sorted(faces.items())))
    data = (GOVUK_FRONTEND / "fonts" / name).read_bytes()
    problems = default_build_problems({"assets/fonts/inter-latin-400-normal.woff2": data}, faces)
    assert problems == ["assets/fonts/inter-latin-400-normal.woff2: its content is a GDS Transport face (by hash)"]


def test_a_face_named_in_the_packages_shape_is_found_by_name_alone(faces: dict[str, str]) -> None:
    problems = default_build_problems({"assets/x/bold-b542beb274-v2.woff2": b"wOF2 not the face"}, faces)
    assert problems == ["assets/x/bold-b542beb274-v2.woff2: a GDS Transport face file (by name or folder)"]


def test_a_near_miss_is_not_a_fault(faces: dict[str, str]) -> None:
    """A different face, a different crest-less file and the word `govuk` alone are not GDS Transport."""
    files = {
        "assets/fonts/atkinson-hyperlegible-next-latin-400-normal.woff2": b"wOF2 an OFL face",
        "assets/govuk/govuk-frontend.css": b".govuk-header{font-family:arial,sans-serif}",
    }
    assert default_build_problems(files, faces) == []


def _package_scripts() -> dict[str, str]:
    return json.loads(PACKAGE_JSON.read_text("utf-8"))["scripts"]


def build_script_problems(scripts: dict[str, str]) -> list[str]:
    """`dev` and `build` must run the sync step and must not set the switch themselves: it comes from the deployment."""
    out = []
    for name in ("dev", "build"):
        line = scripts.get(name, "")
        if "sync_govuk_assets.mjs" not in line:
            out.append(f"`{name}` does not run the sync step, so a deployment with the switch on would get no stylesheet")
        if SWITCH in line:
            out.append(f"`{name}` sets {SWITCH} itself: the switch would be on for every build")
    return out


def test_the_build_scripts_leave_the_switch_to_the_deployment() -> None:
    assert build_script_problems(_package_scripts()) == []


def test_the_build_script_forcing_the_switch_is_refused() -> None:
    scripts = dict(_package_scripts())
    scripts["build"] = scripts["build"].replace("node scripts/", f"{SWITCH}=1 node scripts/", 1)
    assert any("sets OSPREY_GOVUK_IDENTITY itself" in p for p in build_script_problems(scripts))


def dockerfile_problems(dockerfile: str) -> list[str]:
    """The builder stage takes the switch as an `ARG` whose default is empty, and passes it to the build as an `ENV`."""
    stage = ""
    arg = env = False
    out: list[str] = []
    for instruction in _instructions(dockerfile):
        word, _, rest = instruction.partition(" ")
        if word.upper() == "FROM":
            stage = rest.lower().split()[-1]
        elif stage == "builder" and word.upper() == "ARG" and rest.split("=")[0].strip() == SWITCH:
            arg = True
            default = rest.partition("=")[2].strip().strip("\"'")
            if default != "":
                out.append(f"`ARG {SWITCH}` defaults to {default!r}: the default image would be a switch-on build")
        elif stage == "builder" and word.upper() == "ENV" and re.search(rf"{SWITCH}[= ]\$\{{?{SWITCH}\}}?", rest):
            env = True
        elif stage == "builder" and word.upper() == "RUN" and "npm run build" in rest and not (arg and env):
            out.append("the build runs before the switch is passed to it (an ARG and an ENV from it)")
    if not arg:
        out.append(f"the builder stage has no `ARG {SWITCH}`")
    # Nothing of GOV.UK Frontend is copied into the image by name: the build step is the only way it gets there.
    for instruction in _instructions(dockerfile):
        if instruction.upper().startswith("COPY") and "govuk" in instruction.lower():
            out.append(f"a COPY names GOV.UK files directly: {instruction}")
    return out


def test_the_image_takes_the_switch_as_a_build_argument_defaulting_to_off() -> None:
    assert dockerfile_problems(DOCKERFILE.read_text("utf-8")) == []


def test_a_dockerfile_defaulting_the_switch_on_is_refused() -> None:
    real = DOCKERFILE.read_text("utf-8")
    planted = real.replace(f"ARG {SWITCH}=\n", f"ARG {SWITCH}=1\n")
    assert planted != real, "the Dockerfile has no `ARG OSPREY_GOVUK_IDENTITY=` line to plant in"
    assert any("defaults to '1'" in p for p in dockerfile_problems(planted))


def test_a_dockerfile_that_never_passes_the_switch_on_is_refused() -> None:
    real = DOCKERFILE.read_text("utf-8")
    planted = re.sub(rf"^ENV {SWITCH}=.*\n", "", real, flags=re.M)
    assert planted != real
    assert any("before the switch is passed" in p for p in dockerfile_problems(planted))


# ---------------------------------------------------------------------- the renderer passes the argument on, when on


def _workspace_build(appearance: dict[str, object]) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """The workspace's compose `build` stanza and every service's, as the renderer writes them for this appearance."""
    config = OspreyConfig.model_validate({"components": {"source_path": "."}, "appearance": appearance})
    services = compose_services(config, service_images(config, build_context="../../.."))
    return services["workspace"]["build"], {n: s.get("build", {}) for n, s in services.items()}


def render_problems(workspace_build: dict[str, Any], every_build: dict[str, dict[str, Any]], *, on: bool) -> list[str]:
    out = []
    args = workspace_build.get("args")
    if on and args != {SWITCH: "1"}:
        out.append(f"the switch is on and the workspace's build arguments are {args!r}, not {{{SWITCH!r}: '1'}}")
    if not on and "args" in workspace_build:
        out.append(f"the switch is off and the workspace's build still carries arguments: {args!r}")
    for name, build in every_build.items():
        if name not in GOVUK_IDENTITY_SERVICES and SWITCH in build.get("args", {}):
            out.append(f"{name} is given the switch")
    return out


def test_the_renderer_passes_the_argument_only_when_the_switch_is_on() -> None:
    off, off_all = _workspace_build({"brand": "govuk"})
    assert render_problems(off, off_all, on=False) == []
    on, on_all = _workspace_build({"brand": "govuk", "govuk_identity": True})
    assert render_problems(on, on_all, on=True) == []


def test_a_renderer_passing_the_argument_when_the_switch_is_off_is_refused() -> None:
    off, off_all = _workspace_build({"brand": "govuk"})
    planted = {**off, "args": {SWITCH: "1"}}
    assert any("still carries arguments" in p for p in render_problems(planted, off_all, on=False))


def test_a_renderer_leaving_the_argument_out_when_the_switch_is_on_is_refused() -> None:
    on, on_all = _workspace_build({"brand": "govuk", "govuk_identity": True})
    planted = {k: v for k, v in on.items() if k != "args"}
    assert any("build arguments are None" in p for p in render_problems(planted, on_all, on=True))


# ------------------------------------------------------------------------------ nothing else writes the face's files


def test_nothing_else_in_the_build_writes_govuk_files() -> None:
    """The sync step is the one writer of `public/assets/govuk/`: the Vite config names no `publicDir` of its own and no
    copy plugin, and no other script in the workspace's `scripts/` writes under that folder."""
    config = VITE_CONFIG.read_text("utf-8")
    assert "publicDir" not in config and "govuk" not in config.lower()
    writers = [
        p.name for p in sorted((APP / "scripts").glob("*")) if p.is_file() and p != SCRIPT and "assets/govuk" in p.read_text("utf-8", "replace")
    ]
    assert writers == []


# ------------------------------------------------------------------------------- item 5: the register's claim holds


def _register() -> list[dict[str, object]]:
    import importlib

    return importlib.import_module("tools.licence_register").load_register()


def conditional_files(rows: list[dict[str, object]], fonts: dict) -> list[tuple[str, str, list[str]]]:
    """`(row id, folder, stems)` for each `conditional` font row: where its fonts.json entry says it is self-hosted, and the
    file-name stems it owns there. The folder also holds the fallback stylesheet, which is not the face."""
    by_family = {e["family"]: e for e in fonts["fonts"]}
    found = []
    for row in rows:
        if row["kind"] == "font" and row["status"] == "conditional":
            entry = by_family[row["name"]]
            found.append((str(row["id"]), str(entry["self_hosted_under"]), list(entry["file_stems"])))
    return found


def register_problems(rows: list[dict[str, object]], fonts: dict, files: dict[str, bytes]) -> list[str]:
    out = []
    for row_id, folder, stems in conditional_files(rows, fonts):
        for rel in sorted(files):
            base = rel.rsplit("/", 1)[-1]
            under = ("/" + rel).startswith(folder.rstrip("/") + "/")
            if under and any(base.startswith(stem + "-") for stem in stems):
                out.append(f"{row_id} is conditional and its file {rel} is in the default build")
    return out


def test_the_register_marks_gds_transport_conditional_and_says_the_build_no_longer_holds_it() -> None:
    rows = _register()
    row = next(r for r in rows if r["name"] == "GDS Transport")
    assert row["status"] == "conditional" and str(row["ships"]).startswith("only when appearance.govuk_identity is on")
    note = " ".join(str(row["note"]).split())
    assert "no longer" in note and "unconditionally" not in note.replace("no longer", ""), note
    assert "Today's build still holds" not in note


def test_no_file_the_register_marks_conditional_is_in_a_default_build(default_output: dict[str, bytes]) -> None:
    fonts = json.loads(FONTS_LIST.read_text("utf-8"))
    rows = _register()
    assert conditional_files(rows, fonts), "the register marks no font conditional: the check would pass on nothing"
    assert register_problems(rows, fonts, default_output) == []


def test_the_register_check_is_red_when_a_conditional_file_is_in_the_output(
    identity_output: dict[str, bytes],
) -> None:
    fonts = json.loads(FONTS_LIST.read_text("utf-8"))
    problems = register_problems(_register(), fonts, identity_output)
    assert len(problems) >= 4 and all(p.startswith("F3 is conditional") for p in problems), problems



# ------------------------------------------------------------------ slice GF2: the page service's build (O-F2 (a))
#
# The same rule for the second image: the page service's real build (`apps/pages/scripts/build.mjs`, with its `--out` flag, into a
# scratch folder) holds no GDS Transport face, no crown and no rule naming the family by default, and holds all four faces and the
# crown with the switch on. Its run-time `node_modules` is read from the two things that decide it, since no image is built here
# (D246: no container from a test run): the lockfile's closure of the service's run-time dependencies, and the Dockerfile's prune.
# The folders this part reads: `apps/pages/` (`Dockerfile`, `package.json`, the build's own output in a scratch folder) and the
# root `package-lock.json`, by name; it walks only the scratch output.

PAGES_APP = CORE / "apps" / "pages"
PAGES_DOCKERFILE = PAGES_APP / "Dockerfile"
LOCKFILE = CORE / "package-lock.json"
CROWN_MARK = re.compile(r'class="govuk-crown"|class="govuk-footer__crown"|govuk-crest')


def run_pages_build(scratch: Path, *, switch: str | None = None) -> dict[str, bytes]:
    """The page service's real build into `scratch`, with the switch as given; every file it wrote, `{path: bytes}`."""
    assert NODE, "node is needed to run the build"
    env = {k: v for k, v in os.environ.items() if k != SWITCH}
    if switch is not None:
        env[SWITCH] = switch
    done = subprocess.run(  # noqa: S603
        [NODE, "scripts/build.mjs", "--out", str(scratch)], cwd=PAGES_APP, env=env, capture_output=True, text=True, timeout=600, check=False
    )
    assert done.returncode == 0, done.stdout[-2000:] + done.stderr[-2000:]
    return {p.relative_to(scratch).as_posix(): p.read_bytes() for p in sorted(scratch.rglob("*")) if p.is_file()}


def pages_build_problems(files: dict[str, bytes], faces: dict[str, str]) -> list[str]:
    """The workspace's check, and the crown by its own markup (the page service draws it inline, not as an image). The page
    service's own stylesheet declares its OFL faces (`packages/design/fonts.json`), so an `@font-face` alone is not a fault
    here: one naming GDS Transport is, by "names the family"."""
    out = [p for p in default_build_problems(files, faces) if not p.endswith(": declares an @font-face")]
    # The font list itself (`packages/design/fonts.json`, which the build copies for the glyph route, GG5b1) names every family
    # by its name, GDS Transport's among them: a name in the list, not the face. Only that one file and that one finding.
    out = [p for p in out if p != "fonts.json: names the family GDS Transport"]
    for rel, data in sorted(files.items()):
        if Path(rel).suffix in TEXT_SUFFIXES | {".njk"} and CROWN_MARK.search(data.decode("utf-8", "replace")):
            out.append(f"{rel}: draws the crown")
        if rel.startswith("govuk-identity/"):
            out.append(f"{rel}: the identity's folder")
    return out


@pytest.fixture(scope="module")
def pages_default(tmp_path_factory: pytest.TempPathFactory) -> dict[str, bytes]:
    return run_pages_build(tmp_path_factory.mktemp("pages-default") / "out")


@pytest.fixture(scope="module")
def pages_identity(tmp_path_factory: pytest.TempPathFactory) -> dict[str, bytes]:
    return run_pages_build(tmp_path_factory.mktemp("pages-identity") / "out", switch="1")


def runtime_closure(lock: dict[str, Any], workspace: str = "apps/pages") -> set[str]:
    """The packages `npm ci --omit=dev --workspace apps/pages` installs, by the lockfile: the service's and the root's run-time
    dependencies and theirs, never a dev dependency. A name is resolved as npm does, nested first, then hoisted."""
    packages = lock["packages"]
    seen: set[str] = set()
    todo: list[tuple[str, str]] = []
    for base in (workspace, ""):
        for name in packages[base].get("dependencies", {}):
            todo.append((base, name))
    while todo:
        base, name = todo.pop()
        candidates = [f"{base}/node_modules/{name}".lstrip("/"), f"node_modules/{name}"]
        key = next((c for c in candidates if c in packages), None)
        if key is None or key in seen:
            continue
        seen.add(key)
        entry = packages[key]
        if entry.get("link"):
            key = entry["resolved"]
            entry = packages[key]
        for dep in {**entry.get("dependencies", {}), **entry.get("optionalDependencies", {})}:
            todo.append((key, dep))
    return {key.rsplit("node_modules/", 1)[-1] for key in seen}


def runtime_problems(lock: dict[str, Any], dockerfile: str) -> list[str]:
    out = []
    if "govuk-frontend" in runtime_closure(lock):
        out.append("govuk-frontend is in the page service's run-time packages: its faces would ride in every image")
    prune = any(
        word.upper() == "RUN" and "rm -rf node_modules/govuk-frontend/dist/govuk/assets" in rest
        for word, _, rest in (i.partition(" ") for i in _instructions(dockerfile))
    )
    if not prune:
        out.append("the run-time stage does not prune govuk-frontend's fonts and images from node_modules")
    return out


def test_fr20_the_page_services_default_build_holds_no_identity_file(pages_default: dict[str, bytes], faces: dict[str, str]) -> None:
    """FR20: the default build's `dist` holds no face by hash, name or folder, no `@font-face` for it, no crown and no identity
    folder; and the run-time `node_modules` is kept free of it (the lockfile's closure and the Dockerfile's prune)."""
    assert "server/main.js" in pages_default and "tree-govuk/layout.njk" in pages_default  # a real build, not an empty folder
    assert pages_build_problems(pages_default, faces) == []
    assert runtime_problems(json.loads(LOCKFILE.read_text("utf-8")), PAGES_DOCKERFILE.read_text("utf-8")) == []


def test_fr20_the_prune_left_out_is_red() -> None:
    lock = json.loads(LOCKFILE.read_text("utf-8"))
    real = PAGES_DOCKERFILE.read_text("utf-8")
    planted = real.replace(" \\\n    && rm -rf node_modules/govuk-frontend/dist/govuk/assets", "")
    assert planted != real, "the Dockerfile has no prune line to plant in"
    assert runtime_problems(lock, planted) == ["the run-time stage does not prune govuk-frontend's fonts and images from node_modules"]
    # And the package moved to the service's run-time dependencies: the closure finds it (the shape `npm ci` reads).
    moved = json.loads(LOCKFILE.read_text("utf-8"))
    entry = moved["packages"]["apps/pages"]
    entry.setdefault("dependencies", {})["govuk-frontend"] = entry["devDependencies"].pop("govuk-frontend")
    assert any("run-time packages" in p for p in runtime_problems(moved, real))


def build_step_problems(script: str) -> list[str]:
    """`build.mjs` writes the identity's folder only behind the switch, and nowhere else."""
    calls = re.findall(r"^.*\bbuildIdentity\(.*$", script, re.M)
    calls = [c for c in calls if not c.lstrip().startswith(("import", "//"))]
    if calls != ["if (identityOn()) buildIdentity(out);"]:
        return [f"build.mjs builds the identity other than behind the switch: {calls!r}"]
    return []


def test_fr20_the_build_step_made_unconditional_is_red() -> None:
    """The real `build.mjs` with its guard taken away (the identity built for every build). Reading the text is enough here:
    FR21 shows what the step writes is found by `pages_build_problems`, so an unguarded step is a default build holding it."""
    script = (PAGES_APP / "scripts" / "build.mjs").read_text("utf-8")
    assert build_step_problems(script) == []
    planted = script.replace("if (identityOn()) buildIdentity(out);", "buildIdentity(out);")
    assert planted != script, "build.mjs has no guarded identity step to plant in"
    assert build_step_problems(planted) != []


def test_fr21_the_switch_on_build_holds_the_four_faces_and_the_crown(pages_identity: dict[str, bytes], faces: dict[str, str]) -> None:
    """FR21: so FR20 cannot pass by the build producing nothing."""
    held = {
        Path(rel).name: hashlib.sha256(data).hexdigest()
        for rel, data in pages_identity.items()
        if rel.startswith("govuk-identity/") and "/fonts/" in rel
    }
    assert held == faces
    problems = pages_build_problems(pages_identity, faces)
    # The identity's own four, and (slice SA1) the sign-in page's copy of the same four under `govuk-signin/`.
    assert len([p for p in problems if "(by hash)" in p and p.startswith("govuk-identity/")]) == 4
    assert len([p for p in problems if "(by hash)" in p and p.startswith("govuk-signin/fonts/")]) == 4
    assert any("names the family GDS Transport" in p for p in problems)
    assert any(p.startswith("govuk-identity/templates/identity-header.njk: draws the crown") for p in problems)
    manifest = json.loads(pages_identity["govuk-identity/manifest.json"])
    css = pages_identity[f"govuk-identity/public/{manifest['stylesheet']}"].decode("utf-8")
    folder = "govuk-identity/public/" + manifest["stylesheet"].rsplit("/", 1)[0]
    for ref in re.findall(r"url\(([^)]+)\)", css):
        assert f"{folder}/{ref}" in pages_identity, ref


def dockerfile_problems_pages(dockerfile: str) -> list[str]:
    """The page service's builder stage takes the switch as the workspace's does (an empty `ARG`, an `ENV` from it, before
    the build), by the same reading."""
    return [p for p in dockerfile_problems(dockerfile) if "COPY names GOV.UK" not in p]


def test_fr22_the_page_service_image_takes_the_switch_as_a_build_argument_defaulting_to_off() -> None:
    assert dockerfile_problems_pages(PAGES_DOCKERFILE.read_text("utf-8")) == []
    planted = PAGES_DOCKERFILE.read_text("utf-8").replace(f"ARG {SWITCH}=\n", f"ARG {SWITCH}=1\n")
    assert any("defaults to '1'" in p for p in dockerfile_problems_pages(planted))


def _pages_config(appearance: dict[str, object], *, building: bool = True) -> Any:
    """The reference's `small` shape (one the page service can be turned on in) with the page service on, as the harness's own
    page tests render it, built from a checkout or pulled."""
    from tools.reference_render import raw_config

    raw = raw_config("small")
    raw["appearance"] = appearance
    raw["pages"] = {"enabled": True}
    components = dict(raw.get("components", {}))
    if building:
        components["source_path"] = "."
    else:
        components.pop("source_path", None)
    raw["components"] = components
    return OspreyConfig.model_validate(raw)


def _pages_render(appearance: dict[str, object]) -> dict[str, Any]:
    config = _pages_config(appearance)
    return compose_services(config, service_images(config, build_context="../../.."))["pages"]


def pages_render_problems(pages: dict[str, Any], *, on: bool) -> list[str]:
    out = []
    args = pages.get("build", {}).get("args")
    tagged = str(pages["image"]).endswith(GOVUK_IMAGE_TAG_SUFFIX)
    variable = pages.get("environment", {}).get("OSPREY_PAGES_GOVUK_IDENTITY")
    if on and (args != {SWITCH: "1"} or not tagged or variable != "1"):
        out.append(f"the switch is on and the page service has args {args!r}, image {pages['image']!r}, variable {variable!r}")
    if not on and (args is not None or tagged or variable is not None):
        out.append(f"the switch is off and the page service has args {args!r}, image {pages['image']!r}, variable {variable!r}")
    return out


def test_fr22_the_render_passes_the_argument_the_tag_and_the_variable_only_with_the_switch_on() -> None:
    """FR22: on, the build argument, the `-govuk` tag and the service's variable; off (or under the other brand), none of them;
    and a render that pulls the release's images is refused with the switch on, as for the workspace."""
    assert pages_render_problems(_pages_render({"brand": "govuk", "govuk_identity": True}), on=True) == []
    assert pages_render_problems(_pages_render({"brand": "govuk"}), on=False) == []
    assert pages_render_problems(_pages_render({"brand": "ospreyflow", "govuk_identity": True}), on=False) == []
    pulled = _pages_config({"brand": "govuk", "govuk_identity": True}, building=False)
    with pytest.raises(GovukIdentityNeedsABuild, match="page service"):
        render(pulled, allow_unpinned=True)
    assert "pages" in GOVUK_IDENTITY_SERVICES


def test_fr22_the_argument_always_passed_is_red() -> None:
    off = _pages_render({"brand": "govuk"})
    planted = {**off, "build": {**off["build"], "args": {SWITCH: "1"}}}
    assert pages_render_problems(planted, on=False) != []
    on = _pages_render({"brand": "govuk", "govuk_identity": True})
    untagged = {**on, "image": str(on["image"]).removesuffix(GOVUK_IMAGE_TAG_SUFFIX)}
    assert pages_render_problems(untagged, on=True) != []
