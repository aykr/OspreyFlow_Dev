"""The licence register for what the code gate does not see: model weights, map data, font files and
base images (PL11; the owner's rulings of 21 November 2026).

`tools/licence_check.py` reads the licences packages declare. A model weight, a map dataset, a font
file and an image's contents are not packages, so nothing read them. `spec/LICENCE_REGISTER.yaml`
has a row for each the code names, and this module **re-derives that list from the code** and
holds the two to each other. It is the register's companion: its logic, and `HELD_FOR_OWNER`.

**The definition a row is judged by** (the owner, 21 November 2026; `spec/00_ARCHITECTURE.md` §7's
stricter allowlist stays as it is, for code): software and base images are open source when their
licence is approved by the Open Source Initiative (which includes GPL-2.0 with the Classpath
exception); model weights, by the same test on the weights' own licence; data, by a recognised
open-data licence, which covers ODbL and OGL. Each row says which of the four tests it passed:
`osi-software`, `osi-weights`, `open-data` or `restricted` (the name of failing: nothing passes it).

**What the gate fails on** (`find_register_violations`; each is shown red in
`tests/licence_check/test_register.py`, planted at the shape the code reads): a weight, map dataset,
font family or image the code names that has no row; a pin (revision, digest, tag or hash) that
differs between the code and the row; a row nothing in the code names; a licence that does not pass
the row's stated test, or a test that is not one of the four, or a test the row's kind may not
claim (`TESTS_BY_KIND`: a weight passes by `osi-weights`, an image or a font by `osi-software`,
map data by `open-data`, the map build's planetiler by `osi-software`; `restricted` for any); a
file that names a row's thing in the code but is missing from its `named_in`; a `confirmed` row with
no "where read";
a `conditional` row with no owner ruling; a `restricted` row that is not conditional; an
`unconfirmed` row that states a licence or does not say what must be read; a name that is both held
for the owner and registered.

**A `package` row** (slice GR2a) is a code package that the package halves of the gate already read for its licence, and
whose use carries a condition worth writing down. The code names nothing the way it names an image or a weight, so the
row is held to the manifest instead: each file of its `named_in` must hold `"<name>": "<version>"` (a JSON manifest) or
`"<name>==<version>"` (a TOML one, `pyproject.toml`: R53's `google-re2`), the version being the last word of the row's `pin`, so a version the manifest moves to and the row does not follow is a violation. A `package`
row is exempt from "names something no code names", and only from that.

**What it does not fail on, and the release refuses** (`release_refusal`): an `unconfirmed` row, and
a name in `HELD_FOR_OWNER`. The gate allows them so that `make ci` stays green while the owner
decides; a release is refused while any is left, as it is while a live test is owed.

**What it reads** (`read_sources`, under `OspreyFlow_Core`; the folders a scan row is written from):
`Dockerfile*` found by one `rglob` over the whole of `OspreyFlow_Core/` (so `cli/`, `scripts/`, `docs/`
and any other folder count, `node_modules` and `.venv` left out); `harness/**/*.py` (the `ServiceImage`
list, every `*_IMAGE` constant); `harness/`, `cli/**` and `scripts/*.py` for each `docker run` list
that names an image literal (the disk probe's `alpine`); `providers/*.yaml`; and the named files
(`NAMED_FILES`). Also read: the Ollama pull script in `harness/render.py`, the model catalogue
`packages/schemas/model_catalogue.yaml` (ADR-095 Amendment 3), CI's pipeline model in
`packages/adapters/model_litellm/__init__.py`, the recogniser adapters' default models, the Stanza
models' pin file, `packages/design/fonts.json`, the basemap build's regions and pinned planetiler,
`osprey.yaml`'s map providers and `providers/*.yaml`. **Not read**, said here so it is not mistaken
for covered: `deploy/compose/dev.yaml` (the developer stack), the Helm chart's values (it names no
third-party image of its own), and anything the code fetches under a name that exists only at run
time inside a third-party tool (planetiler's list lives in its jar: the register records it, and
`tests/licence_check/test_register_pins.py` holds the record to the register, not to the jar).
"""

from __future__ import annotations

import ast
import hashlib
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

from tools.layout import BUILD, CORE

REGISTER_PATH = BUILD / "spec" / "LICENCE_REGISTER.yaml"

#: The four tests a row can have passed (the owner's ruling 1, 21 November 2026).
TESTS = ("osi-software", "osi-weights", "open-data", "restricted")
STATUSES = ("confirmed", "unconfirmed", "conditional")
KINDS = ("weight", "map-data", "font", "image", "package", "browser")
#: Columns every row carries (an `unconfirmed` row carries `licence` and `where_read` as null).
#: Optional: `note`, `owner_ruling`, `must_read`, `os_packages` (required of an image).
COLUMNS = (
    "id",
    "kind",
    "name",
    "pin",
    "ships",
    "named_in",
    "licence",
    "where_read",
    "test",
    "status",
)
OS_SCANS = ("yes", "no", "partly")

#: Which tests a row of each kind may claim (the owner's ruling 1, 21 November 2026: software and
#: base images by OSI approval, weights by the same test on the weights' own licence, data by a
#: recognised open-data licence). A font is software. `restricted` is open to every kind: it is how
#: a row that fails the definition is registered, and only as a `conditional` row with an owner
#: ruling.
TESTS_BY_KIND = {
    "weight": ("osi-weights", "restricted"),
    "image": ("osi-software", "restricted"),
    "font": ("osi-software", "restricted"),
    "map-data": ("open-data", "restricted"),
    # A code package whose licence needs a condition written beside it (slice GR2a: `govuk-frontend`, MIT, whose crown,
    # logotype and GDS Transport are used only under the identity switch on gov.uk addresses). `make licence-check`'s
    # package halves already read the licence it declares; the row records the condition and is held to the manifest.
    "package": ("osi-software", "restricted"),
    # The owner's ruling R208 (b), 9 December 2026: what Playwright downloads for the pages' browser specs and the pack
    # walkthroughs (`npx playwright install --only-shell chromium`: the headless shell and its ffmpeg), software, a row per
    # platform CI runs on. Fetched in CI, never shipped.
    "browser": ("osi-software", "restricted"),
}

#: R208 (b): what `npx playwright install --only-shell chromium` fetches (its own dry run at playwright-core 1.64.1 names these
#: two), each held to the revision `browsers.json` gives at the installed playwright-core, on each platform CI runs on.
PLAYWRIGHT_DOWNLOADS = ("chromium-headless-shell", "ffmpeg")
BROWSER_PLATFORMS = ("linux/amd64", "linux/arm64")
#: Where the installed playwright-core says what it downloads and which version it is (read after `npm ci`), and the manifest
#: whose pin of `@playwright/test` (row P5) it must be.
BROWSERS_JSON = "node_modules/playwright-core/browsers.json"
PLAYWRIGHT_CORE_PACKAGE = "node_modules/playwright-core/package.json"
PLAYWRIGHT_MANIFEST = "apps/pages/package.json"
#: The one map-data row that is a tool, not data: the map build's own planetiler, which passes as
#: software. By name, so no dataset borrows the exception.
MAP_BUILD_TOOLS = frozenset({"planetiler"})


def tests_for(kind: str, name: str = "") -> tuple[str, ...]:
    """The tests a row of `kind` called `name` may claim."""
    if kind == "map-data" and name in MAP_BUILD_TOOLS:
        return ("osi-software", "restricted")
    return TESTS_BY_KIND.get(kind, ())


#: Names the register could not take because the licence read does not pass the definition, put to
#: the owner (the conductor takes each to him). A held name is **not** a row: the gate does not fail
#: on the code naming it, and the release check refuses while any is here. When the owner rules, the
#: name leaves this set and becomes a row (a name in both is a violation).
#:
#: Empty since slice PL13b (21 November 2026). The one name held until then, the publisher's
#: `ghcr.io/berriai/litellm`, carried `/app/enterprise` under the BerriAI Enterprise licence, which
#: is proprietary. The owner ruled that OspreyFlow builds its own gateway image from the MIT files
#: alone (`deploy/litellm/Dockerfile`, its rows B22 and B23), and the name left this set in the
#: commit that stopped the product naming that image anywhere
#: (`tests/harness/test_own_gateway_image.py` holds the two together).
HELD_FOR_OWNER: frozenset[str] = frozenset()

#: Licences the Open Source Initiative approves, by SPDX identifier in lower case
#: (opensource.org/licenses, as read for the owner's definition). A `WITH` exception is one term:
#: `gpl-2.0-only with classpath-exception-2.0` is listed whole because the owner named it.
#: Extended only by editing this set, with the OSI page that approves the licence.
OSI_APPROVED = frozenset(
    {
        "0bsd", "afl-3.0", "agpl-3.0-only", "agpl-3.0-or-later", "apache-2.0", "artistic-2.0",
        "bsd-2-clause", "bsd-3-clause", "bsl-1.0", "cddl-1.0", "cnri-python", "epl-1.0", "epl-2.0",
        "eupl-1.2", "gpl-2.0-only", "gpl-2.0-or-later", "gpl-3.0-only", "gpl-3.0-or-later", "isc",
        "lgpl-2.1-only", "lgpl-2.1-or-later", "lgpl-3.0-only", "lgpl-3.0-or-later", "mit",
        "mit-0", "mpl-2.0", "ncsa", "ofl-1.1", "postgresql", "psf-2.0", "python-2.0", "unlicense",
        "zlib",
        "gpl-2.0-only with classpath-exception-2.0",
        "gpl-2.0-with-classpath-exception",
    }
)  # fmt: skip

#: Recognised open-data licences (the owner: "which covers ODbL and OGL"), by identifier in lower
#: case. `public-domain` is a dedication, not a licence, and is named only for a source that says so
#: in its own terms (Natural Earth; a US federal work).
OPEN_DATA = frozenset(
    {
        "odbl-1.0", "ogl-uk-3.0", "cc0-1.0", "cc-by-3.0", "cc-by-4.0", "cc-by-sa-4.0", "odc-by-1.0",
        "pddl-1.0", "public-domain",
    }
)  # fmt: skip


@dataclass(frozen=True)
class Named:
    """One thing the code names: its kind, its name as the code writes it, its pin, and where."""

    kind: str
    name: str
    pin: str
    files: tuple[str, ...]


# --- the licence test ---------------------------------------------------------------------------


def _expression(text: str, term_ok: Any) -> bool:
    """`text` as an SPDX-style expression: OR needs one passing term, AND every one."""
    parts = [p.strip() for p in re.split(r"(\(|\)|\s+and\s+|\s+or\s+)", text.lower()) if p.strip()]
    parts = [p if p in ("(", ")") else p.strip() for p in parts]
    position = 0

    def peek() -> str | None:
        return parts[position] if position < len(parts) else None

    def take() -> str:
        nonlocal position
        position += 1
        return parts[position - 1]

    def either() -> bool:
        result = both()
        while peek() == "or":
            take()
            result = both() or result
        return result

    def both() -> bool:
        result = atom()
        while peek() == "and":
            take()
            result = atom() and result
        return result

    def atom() -> bool:
        token = peek()
        if token is None or token in ("and", "or", ")"):
            raise ValueError("expected a licence")
        take()
        if token == "(":
            result = either()
            if peek() != ")":
                raise ValueError("unbalanced parenthesis")
            take()
            return result
        return bool(term_ok(" ".join(token.split())))

    try:
        result = either()
    except ValueError:
        return False
    return result and position == len(parts)


def licence_passes(licence: str | None, test: str) -> bool:
    """Does `licence` pass `test`? `restricted` is the name of failing, so nothing passes it; a test
    that is not one of the four passes nothing."""
    if not licence or not licence.strip():
        return False
    if test in ("osi-software", "osi-weights"):
        return _expression(licence, lambda term: term in OSI_APPROVED)
    if test == "open-data":
        return _expression(licence, lambda term: term in OPEN_DATA)
    return False


# --- what the code names ------------------------------------------------------------------------

#: Named files, relative to the product folder. A missing one is an error, never an empty answer.
NAMED_FILES = (
    "osprey.yaml",
    "packages/schemas/model_catalogue.yaml",
    "packages/adapters/model_litellm/__init__.py",
    "packages/design/fonts.json",
    "apps/pages/package.json",
    "scripts/build_local_basemap.py",
    "scripts/map_sources.py",
    "scripts/fetch_basemap_glyphs.py",
    "services/ner/models.sha256",
    "services/laurium/requirements.txt",
    "packages/adapters/recognise_spacy/adapter.py",
    "packages/adapters/recognise_transformers/adapter.py",
)


def read_sources(core: Path = CORE) -> dict[str, str]:
    """The text of every file the derivation reads, by its path relative to `core`."""
    found: dict[str, str] = {}
    for name in NAMED_FILES:
        found[name] = (core / name).read_text(encoding="utf-8")
    for pattern in ("harness/**/*.py", "cli/**/*.py", "scripts/*.py", "providers/*.yaml"):
        for path in sorted(core.glob(pattern)):
            if {"node_modules", ".venv", "__pycache__"} & set(path.parts):
                continue
            found[path.relative_to(core).as_posix()] = path.read_text(encoding="utf-8")
    for path in sorted(core.rglob("Dockerfile*")):
        if {"node_modules", ".venv"} & set(path.parts):
            continue
        found[path.relative_to(core).as_posix()] = path.read_text(encoding="utf-8")
    # R208 (b): what the installed Playwright downloads. Absent before `npm ci`, which `_browsers` says.
    for name in (BROWSERS_JSON, PLAYWRIGHT_CORE_PACKAGE, PLAYWRIGHT_MANIFEST):
        if (core / name).is_file():
            found[name] = (core / name).read_text(encoding="utf-8")
    return found


def split_image(reference: str) -> tuple[str, str]:
    """`(name, pin)`: the pin is whatever follows the name, tag and digest together
    (`3.13-slim@sha256:…`, `sha256:…`, `8.0`); `latest` when there is none."""
    head, _, tail = reference.rpartition("/")
    match = re.match(r"^([^:@]+)(?:[:@](.*))?$", tail)
    if not match:
        return reference, "latest"
    name = f"{head}/{match.group(1)}" if head else match.group(1)
    return name, match.group(2) or "latest"


def _dockerfile_images(text: str) -> list[str]:
    """Each image a Dockerfile's `FROM` lines name: not an earlier stage, not `scratch`, not an
    argument the build fills in."""
    joined = re.sub(r"\\\r?\n", " ", text)
    stages: set[str] = set()
    images: list[str] = []
    for line in joined.splitlines():
        line = line.strip()
        match = re.match(r"^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?", line, re.I)
        if not match:
            continue
        reference, alias = match.group(1), match.group(2)
        if alias:
            stages.add(alias.lower())
        if reference.lower() in stages or reference.lower() == "scratch" or "$" in reference:
            continue
        images.append(reference)
    return images


def _module_constants(tree: ast.AST) -> dict[str, ast.expr]:
    found: dict[str, ast.expr] = {}
    for node in getattr(tree, "body", []):
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target, value = node.targets[0], node.value
        elif isinstance(node, ast.AnnAssign) and node.value is not None:
            target, value = node.target, node.value
        else:
            continue
        if isinstance(target, ast.Name):
            found[target.id] = value
    return found


def _string(node: ast.expr | None) -> str | None:
    return node.value if isinstance(node, ast.Constant) and isinstance(node.value, str) else None


#: `docker run` options that take a value in the next argument, so the image is not mistaken for it.
_RUN_VALUE_FLAGS = frozenset(
    {
        "--user", "-u", "--network", "--net", "--entrypoint", "-v", "--volume", "-e", "--env",
        "--name", "--platform", "-w", "--workdir", "--mount", "--memory", "-m", "--cpus", "--pid",
        "--group-add", "--hostname", "-h", "--label", "-l", "--cap-add", "--cap-drop",
        "--security-opt", "--env-file", "--pull", "--restart", "--tmpfs", "--add-host",
    }
)  # fmt: skip
#: Options only `docker compose run` has: a list holding one is a compose service, not an image.
_COMPOSE_ONLY = frozenset({"--no-deps", "-T", "--service-ports", "--use-aliases", "--build"})


def _docker_run_images(tree: ast.AST) -> list[str]:
    """The image literal of each `docker run` argument list in `tree`: a list that starts with
    `"docker"`, `"podman"` or the container runtime (a name containing `runtime`) and has `"run"`
    next, then options (a value-taking option skips its value), then the image as a string. A list
    that goes to a variable or a `*unpacked` argument before the image names nothing here (the
    image is chosen at run time and is a constant elsewhere), and `docker compose run` is not one."""
    found: list[str] = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.List) or len(node.elts) < 3:
            continue
        head, verb = node.elts[0], node.elts[1]
        runtime = (isinstance(head, ast.Constant) and head.value in ("docker", "podman")) or (
            isinstance(head, ast.Name) and "runtime" in head.id.lower()
        )
        if not (runtime and isinstance(verb, ast.Constant) and verb.value == "run"):
            continue
        words = [_string(e) for e in node.elts[2:]]
        if any(w in _COMPOSE_ONLY for w in words if w):
            continue
        index = 0
        while index < len(words):
            word = words[index]
            if word is None:
                break
            if word.startswith("-"):
                index += 2 if word in _RUN_VALUE_FLAGS else 1
                continue
            found.append(word)
            break
    return found


def _harness_images(sources: dict[str, str]) -> list[tuple[str, str]]:
    """`(reference, file)` for each `ServiceImage(service, "<literal>")` and each module-level
    `*_IMAGE = "<literal>"` in `harness/**/*.py`, and each `docker run` argument list that names an
    image literal in `harness/`, `cli/` and `scripts/`. An owned image (an f-string) and a parameter
    are not a third-party reference and are left out."""
    constants: dict[str, str] = {}
    trees: dict[str, ast.AST] = {}
    for path, text in sources.items():
        if path.startswith("harness/") and path.endswith(".py"):
            trees[path] = ast.parse(text)
            for name, value in _module_constants(trees[path]).items():
                literal = _string(value)
                if literal is not None:
                    constants[name] = literal
    found: list[tuple[str, str]] = []
    for path, tree in trees.items():
        for name, value in _module_constants(tree).items():
            literal = _string(value)
            if name.endswith("_IMAGE") and literal is not None:
                found.append((literal, path))
        for node in ast.walk(tree):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Name)
                and node.func.id == "ServiceImage"
                and len(node.args) >= 2
            ):
                arg = node.args[1]
                literal = _string(arg)
                if literal is None and isinstance(arg, ast.Name):
                    literal = constants.get(arg.id)
                if literal is not None:
                    found.append((literal, path))
    for path, text in sources.items():
        if path.endswith(".py") and path.split("/")[0] in ("harness", "cli", "scripts"):
            found += [(literal, path) for literal in _docker_run_images(ast.parse(text))]
    return found


def _dict_of_strings(tree: ast.AST, name: str) -> dict[str, str]:
    node = _module_constants(tree).get(name)
    if isinstance(node, ast.Dict):
        return {
            k: v
            for k, v in (
                (_string(a), _string(b)) for a, b in zip(node.keys, node.values, strict=True)
            )
            if k is not None and v is not None
        }
    return {}


def _strings_of(tree: ast.AST, name: str) -> list[str]:
    node = _module_constants(tree).get(name)
    if isinstance(node, ast.Tuple | ast.List):
        return [s for s in (_string(e) for e in node.elts) if s is not None]
    return []


def _weights(sources: dict[str, str]) -> list[tuple[str, str, str]]:
    """`(name, pin, file)` for each model weight."""
    found: list[tuple[str, str, str]] = []
    # CI's own pipeline model (slice CO3g) is the catalogue's `ci_pipeline` job's, read with the
    # catalogue below (ADR-095 Amendment 3): no deployment pulls it, and CI's job does.
    render = sources["harness/render.py"]
    for model, manifest in re.findall(
        r"pull_and_verify ([A-Za-z0-9_.:/-]+) ([0-9a-f]{12})\b", render
    ):
        found.append((model, manifest, "harness/render.py"))
    # ADR-095 Amendment 3: every model a deployment may use, and the conformance and CI models, at
    # its pin, from the one catalogue; read as plain YAML, so a malformed entry still names what it
    # can (the schema's own reader refuses it elsewhere).
    catalogue = "packages/schemas/model_catalogue.yaml"
    document = yaml.safe_load(sources[catalogue]) or {}
    for entry in document.get("models") or []:
        name = entry.get("name") if isinstance(entry, dict) else None
        if isinstance(name, str):
            pin = entry.get("digest")
            found.append((name, pin if isinstance(pin, str) else "none", catalogue))
    # Stanza: the language the image's build downloads, pinned by the hash file it checks against.
    ner = sources["services/ner/Dockerfile"]
    for language in re.findall(r"stanza\.download\(\s*'(\w+)'", ner):
        digest = hashlib.sha256(sources["services/ner/models.sha256"].encode()).hexdigest()
        found.append((f"stanza:{language}", f"sha256:{digest}", "services/ner/Dockerfile"))
    # spaCy: the default pipeline, pinned by the hash Laurium's requirements install it under.
    spacy = sources["packages/adapters/recognise_spacy/adapter.py"]
    named = re.search(r'pipeline_name: str = "([^"]+)"', spacy)
    if named:
        wheel = re.search(
            re.escape(named.group(1).replace("_", "-"))
            + r" @ \S+ \\\s*--hash=sha256:([0-9a-f]{64})",
            sources["services/laurium/requirements.txt"],
        )
        pin = f"sha256:{wheel.group(1)}" if wheel else "none"
        found.append((named.group(1), pin, "packages/adapters/recognise_spacy/adapter.py"))
    # The transformers recogniser's default model: pinned by the revision it loads.
    adapter = "packages/adapters/recognise_transformers/adapter.py"
    transformers = sources[adapter]
    named = re.search(r'model_name: str = "([^"]+)"', transformers)
    if named:
        revision = re.search(re.escape(f'"{named.group(1)}": ') + r'"([0-9a-f]{40})"', transformers)
        found.append((named.group(1), revision.group(1) if revision else "none", adapter))
    return found


def _fonts(sources: dict[str, str]) -> list[tuple[str, str, str]]:
    found: list[tuple[str, str, str]] = []
    package = json.loads(sources["apps/pages/package.json"])  # the fonts' packages, pinned by the page service (the React workspace's until 0.7.5 slice D3)
    versions = {**package.get("devDependencies", {}), **package.get("dependencies", {})}
    for font in json.loads(sources["packages/design/fonts.json"])["fonts"]:
        if font.get("role") == "map-glyphs":
            # The map's label glyphs (ADR-152 Amendment 2 item 6) are pinned by the script that fetches them, read below: one
            # row, F4, held to the release and its SHA-256, not to a package version fonts.json cannot carry.
            continue
        source = font["source"]
        found.append(
            (
                font["family"],
                f"{source} {versions.get(source, 'unpinned')}",
                "packages/design/fonts.json",
            )
        )
    # The basemap's label glyphs, fetched by an operator, pinned by release and SHA-256.
    glyphs = sources["scripts/fetch_basemap_glyphs.py"]
    tree = ast.parse(glyphs)
    constants = _module_constants(tree)
    url = _string(constants.get("RELEASE_URL")) or ""
    release = re.search(r"/download/([^/]+)/", url)
    sha = _string(constants.get("RELEASE_SHA256")) or "none"
    for family in _strings_of(tree, "STYLE_FONTS"):
        found.append(
            (
                family,
                f"{release.group(1) if release else 'unpinned'} sha256:{sha}",
                "scripts/fetch_basemap_glyphs.py",
            )
        )
    return found


#: What the code pins for a map source it checks by its shape and size (`"check": "shape"`, M12: republished upstream every
#: few days, so no hash is fixed) and what the register's pin for it says first. The register's pin is prose, the code's is
#: this word: `_as_the_code_pins` reads the one as the other, so a register row that fixes a hash, or a code that does,
#: is still a pin that differs.
SHAPE_CHECKED_PIN = "no fixed hash: checked by its shape and size"
NO_FIXED_HASH = "No fixed hash"


def _as_the_code_pins(row: dict[str, Any]) -> str:
    """The register row's pin, as the code would say it: a map-data row whose pin opens "No fixed hash" is the shape-checked one."""
    pin = str(row.get("pin"))
    if row.get("kind") == "map-data" and pin.startswith(NO_FIXED_HASH):
        return SHAPE_CHECKED_PIN
    return pin


def _maps(sources: dict[str, str]) -> list[tuple[str, str, str]]:
    found: list[tuple[str, str, str]] = []

    def declared(document: Any) -> str:
        licence = (document or {}).get("licence") or {}
        return str(licence.get("id")) if isinstance(licence, dict) else str(licence)

    document = yaml.safe_load(sources["osprey.yaml"]) or {}
    for provider in (document.get("map") or {}).get("providers") or []:
        found.append((str(provider["id"]), declared(provider), "osprey.yaml"))
    for path, text in sources.items():
        if path.startswith("providers/") and path.endswith(".yaml"):
            found.append((Path(path).stem, declared(yaml.safe_load(text)), path))
    # The regions' and the sources' tables live in `scripts/map_sources.py` (a standard-library module the
    # host's fetch imports; commit 6bed475cc), which `build_local_basemap.py` re-exports; the planetiler
    # release pin is still the build's own. Each is read from the file that defines it.
    basemap = "scripts/build_local_basemap.py"
    tables = "scripts/map_sources.py"
    for region, url in _dict_of_strings(ast.parse(sources[tables]), "GEOFABRIK_REGIONS").items():
        found.append((f"osm-local-{region}", url, tables))
    constants = _module_constants(ast.parse(sources[basemap]))
    if "PLANETILER_PIN" in constants:
        pinned = ast.literal_eval(constants["PLANETILER_PIN"])
        found.append(("planetiler", f"{pinned['version']} sha256:{pinned['sha256']}", basemap))
    table_constants = _module_constants(ast.parse(sources[tables]))
    if "PLANETILER_SOURCES" in table_constants:
        for key, entry in ast.literal_eval(table_constants["PLANETILER_SOURCES"]).items():
            pin = SHAPE_CHECKED_PIN if entry.get("check") == "shape" else f"sha256:{entry['sha256']}"
            found.append((f"planetiler:{key}", pin, tables))
    return found


def _browsers(sources: dict[str, str]) -> list[tuple[str, str, str]]:
    """R208 (b): each of `PLAYWRIGHT_DOWNLOADS` on each of `BROWSER_PLATFORMS`, pinned `<revision> <platform>` as the installed
    playwright-core's `browsers.json` gives it, named by the manifest that pins Playwright. Fails closed: with `node_modules`
    unread, or the installed playwright-core not the version the manifest pins, the pin says so, and no row matches it."""
    listing, package = sources.get(BROWSERS_JSON), sources.get(PLAYWRIGHT_CORE_PACKAGE)
    pinned = re.search(r'"@playwright/test"\s*:\s*"([^"]+)"', sources.get(PLAYWRIGHT_MANIFEST, ""))
    revisions: dict[str, str] = {}
    problem = ""
    if listing is None or package is None:
        problem = f"unread: {BROWSERS_JSON} (run npm ci)"
    else:
        installed = str(json.loads(package).get("version"))
        wanted = pinned.group(1) if pinned else None
        if installed != wanted:
            problem = f"playwright-core {installed} is installed; {PLAYWRIGHT_MANIFEST} pins {wanted}"
        revisions = {
            str(b.get("name")): str(b.get("revision")) for b in json.loads(listing).get("browsers", [])
        }
    found = []
    for name in PLAYWRIGHT_DOWNLOADS:
        for platform in BROWSER_PLATFORMS:
            revision = revisions.get(name)
            pin = problem or (f"{revision} {platform}" if revision else f"no {name} in {BROWSERS_JSON}")
            found.append((name, pin, PLAYWRIGHT_MANIFEST))
    return found


def named_by_code(sources: dict[str, str]) -> list[Named]:
    """Everything the code names: one entry per `(kind, name, pin)`, with the files naming it."""
    seen: dict[tuple[str, str, str], list[str]] = {}

    def add(kind: str, name: str, pin: str, path: str) -> None:
        files = seen.setdefault((kind, name, pin), [])
        if path not in files:
            files.append(path)

    for path, text in sources.items():
        if Path(path).name.startswith("Dockerfile"):
            for reference in _dockerfile_images(text):
                name, pin = split_image(reference)
                add("image", name, pin, path)
    for reference, path in _harness_images(sources):
        name, pin = split_image(reference)
        add("image", name, pin, path)
    for name, pin, path in _weights(sources):
        add("weight", name, pin, path)
    for name, pin, path in _fonts(sources):
        add("font", name, pin, path)
    for name, pin, path in _maps(sources):
        add("map-data", name, pin, path)
    for name, pin, path in _browsers(sources):
        add("browser", name, pin, path)
    return [Named(k, n, p, tuple(f)) for (k, n, p), f in sorted(seen.items())]


# --- the register -------------------------------------------------------------------------------


def load_register(path: Path = REGISTER_PATH) -> list[dict[str, Any]]:
    document = yaml.safe_load(path.read_text(encoding="utf-8"))
    return list(document["rows"])


def _row_violations(
    row: dict[str, Any], core: Path, code_files: dict[tuple[str, str, str], set[str]] | None = None
) -> list[str]:
    label = f"{row.get('id', '?')} {row.get('name', '?')!r}"
    out: list[str] = []
    test, status = row.get("test"), row.get("status")
    if test not in TESTS:
        out.append(f"{label}: the test {test!r} is not one of {', '.join(TESTS)}")
    if status not in STATUSES:
        out.append(f"{label}: the status {status!r} is not one of {', '.join(STATUSES)}")
    if row.get("kind") not in KINDS:
        out.append(f"{label}: the kind {row.get('kind')!r} is not one of {', '.join(KINDS)}")
    elif test in TESTS and test not in tests_for(row["kind"], str(row.get("name") or "")):
        allowed = " or ".join(tests_for(row["kind"], str(row.get("name") or "")))
        out.append(
            f"{label}: a {row['kind']} row cannot pass by the test {test} "
            f"(the owner's definition: {allowed})"
        )
    for column in COLUMNS:
        if column not in row:
            out.append(f"{label}: no {column} column")
    licence = row.get("licence")
    if status == "unconfirmed":
        if licence:
            out.append(f"{label}: unconfirmed, so no licence may be written (read it first)")
        if not str(row.get("must_read") or "").strip():
            out.append(f"{label}: unconfirmed, and must_read does not say what to read and where")
    elif status in ("confirmed", "conditional"):
        if status == "confirmed":
            if not str(row.get("where_read") or "").strip():
                out.append(f"{label}: confirmed, but says nothing of where it was read")
            if test == "restricted":
                out.append(
                    f"{label}: fails the definition (test restricted) and is not conditional with "
                    "an owner ruling"
                )
            elif test in TESTS and not licence_passes(licence, test):
                out.append(f"{label}: the licence {licence!r} does not pass the test {test}")
        else:
            if not str(row.get("owner_ruling") or "").strip():
                out.append(f"{label}: conditional, but cites no owner ruling")
            if not str(row.get("where_read") or "").strip():
                out.append(f"{label}: conditional, but says nothing of where it was read")
            if test in ("osi-software", "osi-weights", "open-data") and not licence_passes(
                licence, test
            ):
                out.append(f"{label}: the licence {licence!r} does not pass the test {test}")
    if row.get("kind") == "image":
        packages = row.get("os_packages")
        if not isinstance(packages, dict) or packages.get("scan") not in OS_SCANS:
            out.append(
                f"{label}: an image row needs os_packages with scan one of {', '.join(OS_SCANS)}"
            )
        elif not str(packages.get("covered_by") or "").strip():
            out.append(
                f"{label}: os_packages does not say how the operating-system packages are covered"
            )
    listed = row.get("named_in") or []
    for named_in in listed:
        if not (core / named_in).exists():
            out.append(f"{label}: named_in {named_in!r} is not a file")
    if row.get("kind") == "package":
        out += _package_violations(row, label, listed, core)
    key = (str(row.get("kind")), str(row.get("name")), _as_the_code_pins(row))
    for file in sorted((code_files or {}).get(key, set()) - set(listed)):
        out.append(f"{label}: named_in leaves out {file!r}, which names it in the code")
    return out


def _package_violations(
    row: dict[str, Any], label: str, listed: list[str], core: Path
) -> list[str]:
    """A `package` row is held to the manifests it names, each pinning it at the row's version."""
    name, pin = str(row.get("name") or ""), str(row.get("pin") or "")
    version = pin.rsplit(" ", 1)[-1] if " " in pin else ""
    if not name or not version:
        return [f"{label}: a package row's pin is the name and the version, as 'name 1.2.3'"]
    if not listed:
        return [f"{label}: a package row names no manifest in named_in to hold its pin to"]
    # A JSON manifest (`package.json`) pins as `"name": "version"`; a TOML one (`pyproject.toml`, R53's `google-re2`) as
    # `"name==version"` in its dependency list. A floor (`>=`) is not a pin.
    as_json = re.compile(rf'"{re.escape(name)}"\s*:\s*"{re.escape(version)}"')
    as_toml = re.compile(rf'"{re.escape(name)}\s*==\s*{re.escape(version)}"')
    out: list[str] = []
    for named_in in listed:
        path = core / named_in
        wanted = as_toml if named_in.endswith(".toml") else as_json
        if path.is_file() and not wanted.search(path.read_text(encoding="utf-8")):
            out.append(f"{label}: pin differs — {named_in} does not pin {name!r} at {version!r}")
    return out


def find_register_violations(
    rows: list[dict[str, Any]],
    named: list[Named],
    held: frozenset[str] = HELD_FOR_OWNER,
    core: Path = CORE,
) -> list[str]:
    """Every way the register and the code part; empty when they agree."""
    out: list[str] = []
    ids = [r.get("id") for r in rows]
    out += [f"the row id {i!r} is used twice" for i in sorted({i for i in ids if ids.count(i) > 1})]
    code_files: dict[tuple[str, str, str], set[str]] = {}
    for item in named:
        code_files.setdefault((item.kind, item.name, item.pin), set()).update(item.files)
    for row in rows:
        out += _row_violations(row, core, code_files)

    by_code: dict[tuple[str, str], list[Named]] = {}
    for item in named:
        by_code.setdefault((item.kind, item.name), []).append(item)
    by_register: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for row in rows:
        by_register.setdefault((row.get("kind") or "?", row.get("name") or "?"), []).append(row)

    for (kind, name), items in sorted(by_code.items()):
        listed = by_register.get((kind, name), [])
        if not listed:
            if name not in held:
                files = ", ".join(sorted({f for i in items for f in i.files}))
                out.append(f"{kind} {name!r} (named in {files}) is not in the register")
            continue
        code_pins = sorted({i.pin for i in items})
        register_pins = sorted({_as_the_code_pins(r) for r in listed})
        loose_code = [p for p in code_pins if p not in register_pins]
        loose_register = [p for p in register_pins if p not in code_pins]
        for code_pin, register_pin in zip(loose_code, loose_register, strict=False):
            out.append(
                f"{kind} {name!r}: pin differs — the code pins {code_pin!r}, "
                f"the register {register_pin!r}"
            )
        for code_pin in loose_code[len(loose_register) :]:
            # The code names this one thing at two places (the pull script and a closed list) and
            # they disagree, so the register's pin is still named and nothing pairs with this one.
            out.append(
                f"{kind} {name!r}: pin differs — the code pins {code_pin!r}, which is not in the "
                f"register (it holds {', '.join(repr(p) for p in register_pins)})"
            )
        for register_pin in loose_register[len(loose_code) :]:
            out.append(f"{kind} {name!r}: the register's pin {register_pin!r} is one no code names")

    for (kind, name), listed in sorted(by_register.items()):
        if (kind, name) not in by_code and kind != "package":
            out.append(
                f"the register row {listed[0].get('id')} {name!r} ({kind}) names something "
                "no code names"
            )

    registered = {r.get("name") for r in rows}
    for name in sorted(held & registered):
        out.append(
            f"{name!r} is held for the owner and registered: a held name is not a row until "
            "he rules, and then it leaves HELD_FOR_OWNER"
        )
    return out


def release_refusal(
    rows: list[dict[str, Any]] | None = None,
    held: frozenset[str] = HELD_FOR_OWNER,
    *,
    catalogue: Path | None = None,
) -> str | None:
    """Why a release must wait for the register, in words that name each row and each held name, or
    None when nothing is unconfirmed or held (the way a release waits for an owed live test)."""
    rows = load_register() if rows is None else rows
    lines: list[str] = []
    for row in rows:
        if row.get("status") == "unconfirmed":
            lines.append(
                f"  unconfirmed: {row.get('id')} {row.get('name')!r} — read: {row.get('must_read')}"
            )
    for name in sorted(held):
        lines.append(f"  held for the owner: {name!r} — its licence does not pass the definition")
    # ADR-154 decision 5 (review2's M1): the model allow list's whole check holds a release, a refused
    # line as well as an unread seat, whether or not CI's own allow-list job ran.
    from tools import model_allow_check

    allow = model_allow_check.release_lines(
        rows, model_allow_check.CATALOGUE if catalogue is None else catalogue
    )
    lines.extend(f"  model allow list, {line}" for line in allow)
    if not lines:
        return None
    return "the licence register (spec/LICENCE_REGISTER.yaml) is not settled:\n" + "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    """`python -m tools.licence_register release-check`: exit 1, saying why, while the register is
    not settled. It needs PyYAML, so it runs in Core's own environment, never a bare `python3`.
    `OspreyFlow_Build/scripts/publish_user_repo_update.sh` runs it there, as
    `tools/release_local.py` does the same through `release_refusal`: both release paths refuse the
    same way."""
    arguments = list(sys.argv[1:] if argv is None else argv)
    if arguments != ["release-check"]:
        print("usage: python -m tools.licence_register release-check", file=sys.stderr)
        return 2
    refusal = release_refusal(held=HELD_FOR_OWNER)
    if refusal:
        print(refusal, file=sys.stderr)
        return 1
    print("the licence register is settled: no row unconfirmed, no name held for the owner")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
