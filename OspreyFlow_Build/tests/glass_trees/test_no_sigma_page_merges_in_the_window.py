"""ADR-152 invariant I20, its third test (ADR-002 Amendment 1, item 2: "no other page that draws with Sigma 4 merges
until WS4 is in, the Studio's graph preview included"): while `apps/pages/VERSION_WINDOW.yaml` lists anything, no route
in either tree mounts a Sigma module except R4's budget page (slice GG2a, which opens the window; WS4a question 5).

**R4's budget page is in neither tree.** It is `apps/pages/modules/graph/`, served only by the perf harness
(`apps/pages/test/perf/`; the owner's ruling 1(a) of 25 November 2026), so the exception needs no name here: nothing in
`tree-default/`, `tree-govuk/` or `server/` may mount a Sigma module, that one included. That the build the image runs
writes none of it is held by `apps/pages/test/server/budgetPageNotServed.test.ts`.

**What mounts a module.** A page's script is a file the build made, named in a template (or handed to one by the server)
by its key, `modules/<name>.ts`, through `asset(...)` or `assetIfBuilt(...)` (`server/app.ts`). So:

* **a Sigma module** is a page module (`modules/<name>.ts`) or a drawing module (`modules/<name>/index.ts`) whose bundle
  reaches `sigma` or `@sigma/*`, however far down. esbuild says so, as the build does: an import used only as a type
  is dropped and mounts nothing;
* **a finding** is a template of either tree, or a server file, that names one by its key; an `asset(...)` in a template
  whose name is not written there, or a name that no module has, is a finding too, since this check could not say what
  it mounts.

Which test fails if the invariant is broken (rule 12): `test_the_real_trees_hold_the_window`. Its red is
`test_the_studio_s_graph_preview_route_added_while_the_window_is_open_is_red` (ADR-152's own): the route, its template
and its module planted in a copy of the real page service, in the shape a page takes here (rule 15). The other cases
plant each other way in. The planted cases open the window in their copy themselves, so they still run once WS4b has
shut the checkout's own.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
TREES = ("tree-govuk", "views")  # the Default tree went in 0.7.5 (slice D4); `views/` is the pack-neutral pages
WINDOW = "VERSION_WINDOW.yaml"
#: A window opened in the file's one shape (one front end since 0.7.5 slice D3).
OPEN = "windows:\n  - package: sigma\n    apps/pages: 4.0.6\n    opened: 2026-11-28\n"
SHUT = "windows: []\n"
BUDGET_MODULE = "modules/graph/index.ts"

#: Each module's bundle, walked as esbuild walks it for the build, with Sigma left outside and noted where it is imported.
REACHES_SIGMA = """
import { build } from "esbuild";
const { root, nodePaths, modules } = JSON.parse(process.argv[1]);
const SIGMA = /^(sigma|@sigma\\/[^/]+)(\\/|$)/;
const reached = [];
for (const key of modules) {
  let found = false;
  await build({
    absWorkingDir: root, entryPoints: [key], bundle: true, write: false, format: "esm", platform: "browser",
    outdir: "unwritten", logLevel: "silent", nodePaths,
    loader: { ".woff2": "empty", ".woff": "empty" },
    plugins: [{ name: "note-sigma", setup(b) {
      b.onResolve({ filter: SIGMA }, (args) => { found = true; return { path: args.path, external: true }; });
    } }],
  });
  if (found) reached.push(key);
}
console.log(JSON.stringify(reached));
"""

NAMED = re.compile(r"""(["'`])(modules/[^"'`\n]*)\1""")
ASSET_CALL = re.compile(r"\basset(?:IfBuilt)?\s*\(([^)]*)\)")
WRITTEN_NAME = re.compile(r"""^\s*(["'])modules/[^"']*\1\s*$""")
NUNJUCKS_COMMENT = re.compile(r"\{#.*?#\}", re.DOTALL)


def window_is_open(pages: Path) -> bool:
    """Whether the window lists anything. A file that is not there, or not in its shape, is an error, never "shut"."""
    listed = yaml.safe_load((pages / WINDOW).read_text(encoding="utf-8"))["windows"]
    assert isinstance(listed, list), f"{WINDOW}: `windows` is not a list"
    return bool(listed)


def modules_of(pages: Path) -> list[str]:
    """Every module a build could make, by the key a template names it with: a page module, a drawing module's own `index.ts`,
    and a drawing module's page entries (`modules/<folder>/<page>.page.ts`, which `buildAssets` builds since slice GG2b)."""
    folder = pages / "modules"
    pages_modules = [p for p in folder.glob("*.ts") if not re.search(r"\.(d|test|spec)\.ts$", p.name)]
    drawing_modules = list(folder.glob("*/index.ts"))
    drawing_pages = list(folder.glob("*/*.page.ts"))
    return sorted(p.relative_to(pages).as_posix() for p in pages_modules + drawing_modules + drawing_pages)


def sigma_modules(pages: Path) -> set[str]:
    node = shutil.which("node")
    assert node, "node is needed"
    asked = {"root": str(pages), "nodePaths": [str(CORE / "node_modules"), str(PAGES / "node_modules")], "modules": modules_of(pages)}
    # Run from the checkout, so `esbuild` is the one installed here; the modules are read from `pages`, which may be a copy.
    done = subprocess.run(
        [node, "--input-type=module", "-e", REACHES_SIGMA, json.dumps(asked)], cwd=CORE, capture_output=True, text=True, timeout=120
    )
    assert done.returncode == 0, done.stdout + done.stderr
    return set(json.loads(done.stdout))


def templates_of(pages: Path, tree: str) -> list[Path]:
    found = sorted((pages / tree).rglob("*.njk"))
    assert found, f"no template in {tree}: nothing was checked"
    return found


def server_files(pages: Path) -> list[Path]:
    found = sorted((pages / "server").rglob("*.ts"))
    assert found, "no server file: nothing was checked"
    return found


def mounts(pages: Path) -> list[str]:
    """What mounts, or may mount, a Sigma module in the page service at `pages`, whatever the window says."""
    known = set(modules_of(pages))
    drawing = sigma_modules(pages)
    found: list[str] = []
    for tree in TREES:
        for template in templates_of(pages, tree):
            where = template.relative_to(pages).as_posix()
            text = NUNJUCKS_COMMENT.sub("", template.read_text(encoding="utf-8"))
            for call in ASSET_CALL.finditer(text):
                if not WRITTEN_NAME.match(call[1]):
                    found.append(f"{where}: asset({call[1].strip()}) does not write its module's name, so what it mounts cannot be read")
            for _, key in NAMED.findall(text):
                if key in drawing:
                    found.append(f"{where} mounts the Sigma module {key}")
                elif key not in known:
                    found.append(f"{where} names {key}, which no module here is, so what it mounts cannot be read")
    for source in server_files(pages):
        for _, key in NAMED.findall(source.read_text(encoding="utf-8")):
            if key in drawing:
                found.append(f"{source.relative_to(pages).as_posix()} names the Sigma module {key}")
    return found


def findings(pages: Path) -> list[str]:
    """I20's third test: nothing is held while the window is shut."""
    return mounts(pages) if window_is_open(pages) else []


# ------------------------------------------------------------------------------------------------------ the real tree


def test_the_real_trees_hold_the_window() -> None:
    assert findings(PAGES) == []


def test_the_check_reads_the_real_budget_module_as_sigma_and_a_real_page_module_as_not() -> None:
    """A check that finds no Sigma module anywhere would pass whatever a tree mounted. Both are the checkout's own."""
    drawing = sigma_modules(PAGES)
    assert BUDGET_MODULE in drawing, drawing
    assert "modules/studio-frame.ts" in modules_of(PAGES)
    assert "modules/studio-frame.ts" not in drawing
    # A drawing module's page entry is a module too, and read as Sigma's (slice GG2b's saved view page).
    assert "modules/graph/saved-view.page.ts" in drawing
    assert "studio-frame.ts" in (PAGES / "tree-govuk" / "studio" / "frame.njk").read_text(encoding="utf-8"), "a real mount to read"


# ------------------------------------------------------------------------- planted in a copy of the real page service


#: What each copy mounts before anything is planted in it: the real tree's own pages that draw with Sigma (since slice GG2b, the saved
#: view page; more as R4's pages are written). A planted case asks what its plant adds, so it holds whatever the real tree mounts, before
#: WS4b and after it. Whether the real tree may mount them at all is `test_the_real_trees_hold_the_window`'s, which this does not touch.
BASELINE: dict[Path, list[str]] = {}


def copy_pages(tmp_path: Path, window: str = OPEN) -> Path:
    pages = tmp_path / "pages"
    for folder in ("modules", "server", *TREES):
        shutil.copytree(PAGES / folder, pages / folder)
    (pages / WINDOW).write_text(window, encoding="utf-8")
    BASELINE[pages] = mounts(pages)
    return pages


def planted(pages: Path) -> list[str]:
    """The findings a plant adds to its copy: I20's third test on the copy, less what the copy held before the plant."""
    return [found for found in findings(pages) if found not in BASELINE[pages]]


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def template(key: str) -> str:
    """A Studio page's template mounting one module, as `studio/frame.njk` mounts its own."""
    return (
        '{% extends "studio/frame.njk" %}\n'
        "{% block place %}<h2>Graph preview</h2><div id=\"graph-preview\"></div>{% endblock %}\n"
        f"{{% block scripts %}}<script type=\"module\" src=\"{{{{ asset('{key}') }}}}\"></script>{{% endblock %}}\n"
    )


ROUTE = """import { context, loadFrame } from "./studio.js";
import type { PageModule } from "./pages.js";

export const studioGraphPreview: PageModule = {
  id: "studio-graph-preview",
  path: "/studio/graph-preview",
  methods: ["GET"],
  handler: async (req, res) => {
    const frame = await loadFrame(req, res, { path: "/studio/graph-preview", place: "frame", caseId: undefined });
    if (frame === "sent") return;
    res.render("studio/graph-preview", context(req, frame, { title: "Ingest Studio · Graph preview" }));
  },
};
"""


def plant_the_studio_s_graph_preview(pages: Path) -> None:
    """The Studio's graph preview as a page is added here: its route module, its two lines in the page list, its
    template and its own module, which draws with the budget page's Sigma 4 module."""
    write(pages / "server" / "graphPreview.ts", ROUTE)
    listed = pages / "server" / "pageList.ts"
    text = listed.read_text(encoding="utf-8")
    assert "  studioFrame,\n" in text, "the page list has changed shape"
    text = 'import { studioGraphPreview } from "./graphPreview.js";\n' + text.replace("  studioFrame,\n", "  studioFrame,\n  studioGraphPreview,\n", 1)
    listed.write_text(text, encoding="utf-8")
    write(pages / "tree-govuk" / "studio" / "graph-preview.njk", template("modules/studio-graph-preview.ts"))
    write(
        pages / "modules" / "studio-graph-preview.ts",
        'import { mountGraph } from "./graph/index";\n'
        'const at = document.getElementById("graph-preview");\n'
        "if (at) mountGraph(at, { nodes: [], edges: [] });\n",
    )


PREVIEW_FINDING = "tree-govuk/studio/graph-preview.njk mounts the Sigma module modules/studio-graph-preview.ts"


def test_the_copy_is_clean_before_anything_is_planted(tmp_path: Path) -> None:
    """A copy holds what the real tree mounts and nothing more: a plant is then the only thing a planted case can add."""
    pages = copy_pages(tmp_path)
    assert planted(pages) == []
    assert BASELINE[pages] == mounts(PAGES)


def test_the_studio_s_graph_preview_route_added_while_the_window_is_open_is_red(tmp_path: Path) -> None:
    """ADR-152's own red. The module it mounts imports no Sigma itself: it reaches it through the graph module."""
    pages = copy_pages(tmp_path)
    plant_the_studio_s_graph_preview(pages)
    assert planted(pages) == [PREVIEW_FINDING]


def test_the_same_route_with_the_window_shut_is_not_held(tmp_path: Path) -> None:
    """It is the window that holds the page back: once WS4b shuts it, the preview may merge."""
    pages = copy_pages(tmp_path, SHUT)
    plant_the_studio_s_graph_preview(pages)
    assert planted(pages) == []
    (pages / WINDOW).write_text(OPEN, encoding="utf-8")
    assert planted(pages) == [PREVIEW_FINDING]


@pytest.mark.parametrize("where", ["tree-govuk/studio/graph-preview.njk", "views/graph-preview.njk"])
def test_either_tree_mounting_the_budget_page_s_own_module_is_red(tmp_path: Path, where: str) -> None:
    """R4's budget page is the perf harness's: a tree that mounts its module is a second page drawing with it."""
    pages = copy_pages(tmp_path)
    write(pages / where, template(BUDGET_MODULE))
    assert planted(pages) == [f"{where} mounts the Sigma module {BUDGET_MODULE}"]


@pytest.mark.parametrize(
    "files",
    [
        {"planted-drawing.ts": 'import Sigma from "sigma";\nnew Sigma(null as never, document.body);\n'},
        {"planted-drawing.ts": 'import { createNodeBorderProgram } from "@sigma/node-border";\nconsole.log(createNodeBorderProgram);\n'},
        {"planted-drawing.ts": 'void import("sigma/rendering").then((m) => console.log(m));\n'},
        {
            "planted-drawing.ts": 'import { draw } from "./shared/draw";\ndraw();\n',
            "shared/draw.ts": 'import Sigma from "sigma";\nexport const draw = (): unknown => Sigma;\n',
        },
    ],
    ids=["sigma itself", "a Sigma plugin", "imported when it runs", "through a file further down"],
)
def test_a_page_module_that_reaches_sigma_is_red_once_a_tree_mounts_it(tmp_path: Path, files: dict[str, str]) -> None:
    pages = copy_pages(tmp_path)
    for name, text in files.items():
        write(pages / "modules" / name, text)
    write(pages / "tree-govuk" / "planted-drawing.njk", template("modules/planted-drawing.ts"))
    assert planted(pages) == ["tree-govuk/planted-drawing.njk mounts the Sigma module modules/planted-drawing.ts"]


def test_a_type_of_sigma_alone_mounts_nothing(tmp_path: Path) -> None:
    pages = copy_pages(tmp_path)
    write(pages / "modules" / "words.ts", 'import type Sigma from "sigma";\nexport const none: Sigma | null = null;\n')
    write(pages / "tree-govuk" / "words.njk", template("modules/words.ts"))
    assert planted(pages) == []


@pytest.mark.parametrize("call", ["asset(preview.script)", "assetIfBuilt('modules/' ~ preview.name)"])
def test_a_name_the_server_hands_the_template_is_red_on_both_sides(tmp_path: Path, call: str) -> None:
    pages = copy_pages(tmp_path)
    write(pages / "tree-govuk" / "studio" / "graph-preview.njk", f'<script type="module" src="{{{{ {call} }}}}"></script>\n')
    write(pages / "server" / "graphPreview.ts", f'export const preview = {{ script: "{BUDGET_MODULE}" }};\n')
    found = planted(pages)
    assert any(f.startswith("tree-govuk/studio/graph-preview.njk: asset") and "cannot be read" in f for f in found), found
    assert f"server/graphPreview.ts names the Sigma module {BUDGET_MODULE}" in found, found


def test_a_name_no_module_has_is_red(tmp_path: Path) -> None:
    """A bundle a build step adds under a name of its own would be named so: this check could not read what it holds."""
    pages = copy_pages(tmp_path)
    write(pages / "tree-govuk" / "preview.njk", template("modules/preview-bundle.ts"))
    assert planted(pages) == ["tree-govuk/preview.njk names modules/preview-bundle.ts, which no module here is, so what it mounts cannot be read"]


def test_a_missing_window_file_does_not_pass(tmp_path: Path) -> None:
    pages = copy_pages(tmp_path)
    (pages / WINDOW).unlink()
    with pytest.raises(FileNotFoundError):
        findings(pages)


@pytest.mark.parametrize("tree", TREES)
def test_a_tree_with_no_template_does_not_pass(tmp_path: Path, tree: str) -> None:
    pages = copy_pages(tmp_path)
    shutil.rmtree(pages / tree)
    with pytest.raises(AssertionError, match=f"no template in {tree}"):
        findings(pages)
