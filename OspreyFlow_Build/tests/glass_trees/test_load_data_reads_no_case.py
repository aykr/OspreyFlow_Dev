"""Guard (b) of WP-DS (the owner's note of 5 December 2026, item 5; ADR-140 Amendment 25, approved): no Load data page
module reads a case. Load data is entered on `?dataset=` (R102); the case's analysis and the dataset's loading are kept
apart, and this fails if anyone puts the case back into a Load data page.

**What is Load data's** is found, never listed by hand: every page module of `apps/pages/server` that draws the Studio's
frame (it imports `loadFrame`), every module those import from the same folder, at any depth, and the Studio's
templates (`tree-govuk/studio/`, `views/studio/`, the pipelines page). A new Load data page or helper is therefore
held at once.

**What reading a case is**, in the shapes this code takes it: a `caseId`, a `?case=` or `&case=` in a link, the request's
`query.case` or `body.case` or `["case"]`, a form's `name="case"`, and a Conduit path through a case's Studio
(`"investigations", …, "ingest"`).

**Named, each with its reason:** `views/savedViewWords.ts`, a case page's words reached through the frame's shared
imports (`viewOverCap.ts`), and not Load data's own.

Shown red on a planted module of the real shape (`test_the_guard_finds_a_case_read_in_a_load_data_module`).
"""

from __future__ import annotations

import pathlib
import re

PAGES = (
    pathlib.Path(__file__).resolve().parents[3] / "OspreyFlow_Core" / "apps" / "pages"
)
SERVER = PAGES / "server"
TEMPLATES = (PAGES / "tree-govuk" / "studio", PAGES / "views" / "studio")
ONE_TEMPLATES = (PAGES / "tree-govuk" / "pipelines.njk",)
IMPORT = re.compile(r'from "(\.{1,2}/[^"]+)\.js"')
CASE_READ = re.compile(
    r"\bcaseId\b|[?&]case=|\bquery\.case\b|\bbody\.case\b|\[\"case\"\]|name=\"case\""
    r"|\"investigations\",[^)]*\"ingest\""
)
#: Shared modules a Load data page reaches that are a case page's own, each with its reason.
NOT_LOAD_DATA = {
    "views/savedViewWords.ts": "a case page's words, reached through the frame's shared `viewOverCap.ts`",
}


def load_data_modules(server: pathlib.Path = SERVER) -> list[pathlib.Path]:
    roots = [p for p in server.glob("*.ts") if "loadFrame" in p.read_text()]
    seen: set[pathlib.Path] = set()
    todo = list(roots)
    while todo:
        path = todo.pop()
        if path in seen or not path.exists():
            continue
        seen.add(path)
        for imported in IMPORT.findall(path.read_text()):
            target = (path.parent / f"{imported}.ts").resolve()
            if target.is_relative_to(server.resolve()):
                todo.append(target)
    return sorted(seen)


def case_reads(
    paths: list[pathlib.Path], root: pathlib.Path = SERVER
) -> dict[str, list[str]]:
    found: dict[str, list[str]] = {}
    for path in paths:
        name = (
            path.resolve().relative_to(root.resolve()).as_posix()
            if path.is_relative_to(root)
            else path.name
        )
        if name in NOT_LOAD_DATA:
            continue
        hits = CASE_READ.findall(path.read_text())
        if hits:
            found[name] = hits
    return found


def test_load_data_is_found() -> None:
    modules = {p.name for p in load_data_modules()}
    assert {
        "studio.ts",
        "model.ts",
        "pipelines.ts",
        "runs.ts",
        "promotions.ts",
        "datasetMap.ts",
    } <= modules
    assert len(modules) >= 30


def test_no_load_data_module_reads_a_case() -> None:
    assert case_reads(load_data_modules()) == {}


def test_no_load_data_template_reads_a_case() -> None:
    templates = [p for folder in TEMPLATES for p in folder.glob("*.njk")] + list(
        ONE_TEMPLATES
    )
    assert len(templates) >= 10
    found = {p.name: CASE_READ.findall(p.read_text()) for p in templates}
    assert {name: hits for name, hits in found.items() if hits} == {}


def test_the_named_modules_are_real_and_still_reached() -> None:
    reached = {
        p.resolve().relative_to(SERVER.resolve()).as_posix()
        for p in load_data_modules()
    }
    assert set(NOT_LOAD_DATA) <= reached


def test_the_guard_finds_a_case_read_in_a_load_data_module(
    tmp_path: pathlib.Path,
) -> None:
    """Rule 15, in the shape the mistake takes: a Studio page module that reads `?case=` and calls a case's Studio."""
    server = tmp_path / "server"
    server.mkdir()
    (server / "studio.ts").write_text("export async function loadFrame() {}\n")
    (server / "runsAgain.ts").write_text(
        'import { loadFrame } from "./studio.js";\nimport { words } from "./views/again.js";\n'
        "const caseId = String(req.query.case);\n"
        'const path = v1("investigations", caseId, "ingest", "recipe-registry");\n'
    )
    (server / "views").mkdir()
    (server / "views" / "again.ts").write_text(
        "export const href = (c: string) => `/studio?case=${c}`;\n"
    )
    found = case_reads(load_data_modules(server), server)
    assert set(found) == {"runsAgain.ts", "views/again.ts"}
