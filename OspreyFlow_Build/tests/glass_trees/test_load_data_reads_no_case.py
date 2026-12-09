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
    "views/submittedWords.ts": "the case's Submitted data tab's words, reached by Review submitted data for its kinds' names alone "
    "(`kinds`, `kindAndType`); its `?case=` link is the case page's, never drawn by Review submitted data",
}
#: Reads inside a Load data module that are a case's name shown as words, never a case reached: each held to its exact hits, so a
#: second read in the same module is caught. FC15 part 1's One item: an item history entry names the case a correction was made in
#: (FC4's route, `case`, a name), which the history line says and never links to or asks of.
NAMED_READS: dict[str, tuple[list[str], str]] = {
    # FC11 (C-0520; ADR-143 Amendment 10 decision 7): Review submitted data, entered on `?dataset=`, lists the dataset's verified
    # items and merges them case by case, each from the case it was drawn in: the queue row's `caseId` groups them and is the
    # merge's `from`, and its words name the case. No case is opened, linked or read (r2 item 8, land-f2c4-c3).
    "reviewSubmitted.ts": (["caseId"] * 4, "the dataset's queue grouped by the case each item was drawn in, merged from it (FC11)"),
    "views/reviewSubmittedWords.ts": (["caseId"] * 2, "the queue row's case, as the Conduit's queue names it (FC11 step 4a)"),
    "views/provenanceWords.ts": (['["case"]'], "an item history entry's `case`, the name of the case a correction was made in, said as words"),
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
        if name in NAMED_READS and hits == NAMED_READS[name][0]:
            continue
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


def test_a_named_read_is_held_to_its_count(tmp_path: pathlib.Path) -> None:
    """Rule 15: the named read in `views/provenanceWords.ts` passes alone, and a second case read planted in the same module is
    caught, as is the same read in any other module."""
    server = tmp_path / "server"
    (server / "views").mkdir(parents=True)
    (server / "studio.ts").write_text('import { w } from "./views/provenanceWords.js";\nexport async function loadFrame() {}\n')
    words = server / "views" / "provenanceWords.ts"
    words.write_text('const caseName = e["case"];\n')
    assert case_reads(load_data_modules(server), server) == {}
    words.write_text('const caseName = e["case"];\nconst again = r["case"];\n')
    assert case_reads(load_data_modules(server), server) == {"views/provenanceWords.ts": ['["case"]', '["case"]']}
    words.write_text('const caseName = e["case"];\n')
    (server / "studio.ts").write_text('import { w } from "./views/provenanceWords.js";\nexport async function loadFrame() {}\nconst c = q["case"];\n')
    assert case_reads(load_data_modules(server), server) == {"studio.ts": ['["case"]']}


def test_the_named_reads_are_real() -> None:
    reached = {p.resolve().relative_to(SERVER.resolve()).as_posix(): p for p in load_data_modules()}
    for name, (hits, _) in NAMED_READS.items():
        assert name in reached, name
        assert CASE_READ.findall(reached[name].read_text()) == hits, name
