"""Scenario PD: a pipeline step's drawer on the GOV.UK tree, read (slice IS4b, the first part of the pipeline editor chain;
ADR-140 Amendments 22 and 23; ADR-152 decision 12, "each rebuilt screen's acceptance scenario is written first").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario PD") holds one row per behaviour; `spec/09_INGEST_STUDIO.md` section 1.5 states the
whole editor as the owner described it on 29 November 2026, each item with the part that builds it. This file holds the two
documents, the tests, the `studio-pipelines-place` row of `apps/pages/FUNCTIONS.yaml`, the drawer's words and its template in step:

* a scenario with no test, or a test with no scenario -> `test_every_scenario_has_its_test_and_back`
* a row whose cited words are not in the file it cites -> `test_every_row_cites_words_that_are_in_the_source`
* section 1.5 missing, or an item of the owner's description left out or without its part -> `test_spec_09_states_the_whole_editor`
* the FUNCTIONS row without Scenario PD, or given a route while the function is not complete -> `test_the_function_row_names_pd`
* a word of the drawer that is not its source's, or "recipe" or "YAML" in the words -> `test_the_drawer_s_words_are_its_sources`
* a keyboard or scripts-off case missing, or one that uses a pointer -> `test_the_keyboard_and_scripts_off_cases`
* a control that writes, a script, an inline style or `|safe` in the drawer's template -> `test_the_drawer_s_template_writes_nothing`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS.md,09_INGEST_STUDIO.md,06_DECISIONS.md,00_ARCHITECTURE.md,02_GLASS_FRONTEND.md}`;
under `OspreyFlow_Core`: `apps/workspace/src/ingest/dag/{StagingDrawer.tsx,ExpertStepDrawer.tsx,stagePanels.tsx,NodeDrawer.tsx,
PipelineCanvas.tsx}`, `apps/workspace/src/ingest/map/ElementInspector.tsx`, `services/api/{app.py,studio_recipes.py}`; and under
`OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`, `server/views/pipelineWords.ts`, `tree-govuk/studio/pipeline-drawer.njk`,
`test/govuk/pipeline-drawer.test.ts`, `test/govuk/pipelineDrawerWalk.ts`, `test/govuk/keyboard/pipeline-drawer.spec.ts`,
`test/govuk/scripts-off/pipeline-drawer.spec.ts`.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go
through, which finds nothing in them.
"""

from __future__ import annotations

import copy
import re
from pathlib import Path
from typing import Any

import pytest
import yaml
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
SPEC_09 = BUILD / "spec" / "09_INGEST_STUDIO.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
WORDS_FILE = PAGES / "server" / "views" / "pipelineWords.ts"
PREVIEW_FILE = PAGES / "server" / "pipelinePreview.ts"
DEFINITION_FILE = PAGES / "server" / "pipelineDefinition.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "pipeline-drawer.njk"
DAG = "apps/workspace/src/ingest/dag"

SECTION = "## Scenario PD"
SPEC_09_HEADING = "### 1.5 The pipeline editor"
ROW = "studio-pipelines-place"
GOVUK = "GOV.UK"
THIS_FILE = "test_govuk_pipeline_drawer_scenario.py"

TESTS = {
    "pipeline-drawer.test.ts": PAGES / "test" / "govuk" / "pipeline-drawer.test.ts",
    "pipeline-preview.test.ts": PAGES / "test" / "govuk" / "pipeline-preview.test.ts",
    "pipeline-preview-graph.test.ts": PAGES / "test" / "govuk" / "pipeline-preview-graph.test.ts",
    "pipeline-definition.test.ts": PAGES / "test" / "govuk" / "pipeline-definition.test.ts",
    "govuk/keyboard/pipeline-drawer.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "pipeline-drawer.spec.ts",
    "govuk/scripts-off/pipeline-drawer.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "pipeline-drawer.spec.ts",
    THIS_FILE: Path(__file__),
}
WALK = PAGES / "test" / "govuk" / "pipelineDrawerWalk.ts"

ID = re.compile(r"^PD\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|'|`)(PD\d+): """)
PY_TITLE = re.compile(r"^def test_(pd\d+)_", re.MULTILINE)

#: Each behaviour, by id, with the test that proves it.
BRIEF: dict[str, tuple[str, str]] = {
    "PD1": ("the Join's drawer in React's words", "pipeline-drawer.test.ts"),
    "PD2": ("every kind's drawer; expert steps read-only; an unknown kind as stored", "pipeline-drawer.test.ts"),
    "PD3": ("a target item's choice in words; a link's two items", "pipeline-drawer.test.ts"),
    "PD4": ("the load's dataset by name and its load rules", "pipeline-drawer.test.ts"),
    "PD5": ("Close back to the step's place; Preview", "pipeline-drawer.test.ts"),
    "PD6": ("one notice for a step not there, alike for every reason", "pipeline-drawer.test.ts"),
    "PD7": ("access control on the recipe read", "pipeline-drawer.test.ts"),
    "PD8": ("an answer that is not a whole pipeline said in an alert", "pipeline-drawer.test.ts"),
    "PD9": ("no read per step", "pipeline-drawer.test.ts"),
    "PD10": ("Pipeline, never recipe; never YAML", "pipeline-drawer.test.ts"),
    "PD11": ("the keyboard walk", "govuk/keyboard/pipeline-drawer.spec.ts"),
    "PD12": ("the same with scripts off", "govuk/scripts-off/pipeline-drawer.spec.ts"),
    "PD13": ("spec/09 section 1.5 states the whole editor", THIS_FILE),
    "PD14": ("every check red against a planted fault", "pipeline-drawer.test.ts"),
    # Slice PV1: the drawer's Preview.
    "PD15": ("the first ten rows of a source's sample, said so", "pipeline-preview.test.ts"),
    "PD16": ("all of a short sample, said so; no read past its end", "pipeline-preview.test.ts"),
    "PD17": ("a staging step's preview, the gate's refusals above it", "pipeline-preview.test.ts"),
    "PD18": ("the targets' dry run as tables, the report's counts", "pipeline-preview.test.ts"),
    "PD19": ("no dry run without the right to test pipelines", "pipeline-preview.test.ts"),
    "PD20": ("a masked sample as sent", "pipeline-preview.test.ts"),
    "PD21": ("access control on each preview read", "pipeline-preview.test.ts"),
    "PD22": ("an unsaved expert step's refusal, no SQL", "pipeline-preview.test.ts"),
    "PD23": ("a failed preview in an alert", "pipeline-preview.test.ts"),
    "PD24": ("a preview is not Test", "pipeline-preview.test.ts"),
    "PD25": ("the preview's keyboard walk", "govuk/keyboard/pipeline-drawer.spec.ts"),
    "PD26": ("the same with scripts off", "govuk/scripts-off/pipeline-drawer.spec.ts"),
    # Slice IS4d: the definition.
    "PD27": ("the definition read, captioned", "pipeline-definition.test.ts"),
    "PD28": ("saved by one PUT of exactly the text, with a banner", "pipeline-definition.test.ts"),
    "PD29": ("the gate's refusal, the text kept", "pipeline-definition.test.ts"),
    "PD30": ("the expert right's refusal, the Conduit's alone", "pipeline-definition.test.ts"),
    "PD31": ("a viewer and a deployed pipeline read only; a composite's refusal", "pipeline-definition.test.ts"),
    "PD32": ("access control on the read and the write", "pipeline-definition.test.ts"),
    "PD33": ("no save without the anti-forgery token", "pipeline-definition.test.ts"),
    "PD34": ("a failed read in an alert", "pipeline-definition.test.ts"),
    "PD35": ("definition, never YAML or recipe", "pipeline-definition.test.ts"),
    "PD36": ("the definition's keyboard walk", "govuk/keyboard/pipeline-drawer.spec.ts"),
    "PD37": ("the same with scripts off", "govuk/scripts-off/pipeline-drawer.spec.ts"),
    "PD38": ("a save refused when the stored definition moved (O7 (a))", "pipeline-definition.test.ts"),
    # The graph preview (slice PV2).
    "PD39": ("the dry run's own nodes and links, as the tables count them", "pipeline-preview-graph.test.ts"),
    "PD40": ("rejected rows in their table alone", "pipeline-preview-graph.test.ts"),
    "PD41": ("no region and no data block without the right to test", "pipeline-preview-graph.test.ts"),
    "PD42": ("access control: nothing the tables do not count, no identifier", "pipeline-preview-graph.test.ts"),
    "PD43": ("I20's planted fault: the window gate names the page", "pipeline-preview-graph.test.ts"),
    "PD44": ("Sigma in the graph module's bundle alone", "pipeline-preview-graph.test.ts"),
    "PD45": ("the graph preview's keyboard walk", "govuk/keyboard/pipeline-drawer.spec.ts"),
    "PD46": ("the same with scripts off", "govuk/scripts-off/pipeline-drawer.spec.ts"),
}
#: The rows of the drawer's Preview belong to the preview's own FUNCTIONS row; the rest to the Pipelines place's.
PREVIEW_ROW = "studio-preview"
PREVIEW_IDS = {f"PD{n}" for n in (*range(15, 27), *range(39, 47))}
PAGE_ONLY = {"PD14"}
NONE_PREFIX = "none:"

#: The owner's description of the editor (29 November 2026), item by item, with the words each item is found by and the parts
#: that build it. An item of section 1.5 is a numbered paragraph; each must hold its words and name each of its parts.
EDITOR_ITEMS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("A palette", ("IS4g2a",)),
    ("Boxes dragged onto a canvas, left to right", ("IS4g1", "IS4g2a")),
    ("press one dot, then the other", ("IS4g2b", "IS4c2")),
    ("The join-two-sources step", ("IS4c2",)),
    ("The staging container is not in the graph", ("IS4a",)),
    ("Target items", ("IS4f", "IS4c3", "IS4g2c")),
    ("Target links", ("IS4c3", "IS4g2c")),
    ("must finish in at least one target item or link, said in words", ("IS4c3", "IS4e")),
    ("A preview of up to ten rows at every step", ("PV1", "PV2")),
    ("The definition", ("IS4d",)),
    ("Edit as SQL", ("IS4h",)),
    # IS4m1 was split into IS4m1a (the bindings) and IS4m1b (the suggestions) on the owner's word for a part of size L.
    ("The suggested mapping", ("IS4m1b", "IS4m2a", "IS4m2b")),
    ("Test, Load now and Deploy", ("IS4e", "DM2", "DM1")),
    ("scripts-off form or table beside it", ()),
)

#: Each word of the drawer that is another file's, and that file, from `OspreyFlow_Core` or `OspreyFlow_Build`. A word quoted in
#: the words file must be in its source; a word that differs from its source carries the reason in `NOTES`.
WORDS: tuple[tuple[str, str], ...] = (
    ("Close the drawer", f"{DAG}/NodeDrawer.tsx"),
    ("Settings", f"{DAG}/NodeDrawer.tsx"),
    ("Preview", f"{DAG}/NodeDrawer.tsx"),
    ("Open load rules", f"{DAG}/NodeDrawer.tsx"),
    ("Run and read the source's profile.", f"{DAG}/NodeDrawer.tsx"),
    ("Bind the source's columns to the domain model. The pipeline stays across the top.", f"{DAG}/NodeDrawer.tsx"),
    ("idempotent and revertible by load.", f"{DAG}/NodeDrawer.tsx"),
    ("What this pipeline's data means. The pack adds its types over the POLE core.", f"{DAG}/stagePanels.tsx"),
    ("Connector profile", f"{DAG}/stagePanels.tsx"),
    ("Source location", f"{DAG}/stagePanels.tsx"),
    ("Domain pack", f"{DAG}/stagePanels.tsx"),
    ("Media kind", f"{DAG}/stagePanels.tsx"),
    ("Findings go to", f"{DAG}/stagePanels.tsx"),
    ("Geocode against", f"{DAG}/stagePanels.tsx"),
    ("Step name", f"{DAG}/StagingDrawer.tsx"),
    ("Reference list", f"{DAG}/StagingDrawer.tsx"),
    ("Match on column", f"{DAG}/StagingDrawer.tsx"),
    ("Normalise the key with (optional)", f"{DAG}/StagingDrawer.tsx"),
    ("Left table", f"{DAG}/StagingDrawer.tsx"),
    ("Right table", f"{DAG}/StagingDrawer.tsx"),
    ("Left key column", f"{DAG}/StagingDrawer.tsx"),
    ("Right key column", f"{DAG}/StagingDrawer.tsx"),
    ("Normalise both keys with (optional)", f"{DAG}/StagingDrawer.tsx"),
    ("Only left rows with a match", f"{DAG}/StagingDrawer.tsx"),
    ("Every left row", f"{DAG}/StagingDrawer.tsx"),
    ("Columns to bring across", f"{DAG}/StagingDrawer.tsx"),
    ("New column", f"{DAG}/StagingDrawer.tsx"),
    ("Tables to stack", f"{DAG}/StagingDrawer.tsx"),
    ("Stacks tables with the same columns; each row keeps where it came from.", f"{DAG}/StagingDrawer.tsx"),
    ("Same row when this column matches", f"{DAG}/StagingDrawer.tsx"),
    ("has a value", f"{DAG}/StagingDrawer.tsx"),
    ("Join columns into one", f"{DAG}/StagingDrawer.tsx"),
    ("Add, subtract, multiply or divide", f"{DAG}/StagingDrawer.tsx"),
    ("Tables it reads", f"{DAG}/ExpertStepDrawer.tsx"),
    ("What it does, in plain words", f"{DAG}/ExpertStepDrawer.tsx"),
    ("Threshold (between 0 and 1; part of the version)", f"{DAG}/ExpertStepDrawer.tsx"),
    ("Name similarity (Jaro-Winkler)", f"{DAG}/ExpertStepDrawer.tsx"),
    ("the same sound (Soundex)", f"{DAG}/ExpertStepDrawer.tsx"),
    ("The left row's element", f"{DAG}/ExpertStepDrawer.tsx"),
    ("The matched row's element", f"{DAG}/ExpertStepDrawer.tsx"),
    ("Entity type", "apps/workspace/src/ingest/map/ElementInspector.tsx"),
    ("POLE class", "apps/workspace/src/ingest/map/ElementInspector.tsx"),
    ("Match on", "apps/workspace/src/ingest/map/ElementInspector.tsx"),
    ("On match", "apps/workspace/src/ingest/map/ElementInspector.tsx"),
    ("Link type for this link", "apps/workspace/src/ingest/map/ElementInspector.tsx"),
    ("use it, or create", "spec/06_DECISIONS.md"),
    ("use it only", "spec/06_DECISIONS.md"),
    # Slice PV1's preview (`pipelinePreview.ts`).
    ("What the save gate refuses", f"{DAG}/StagingDrawer.tsx"),
    ("A graph Preview runs Test's dry run, so it needs the right to test pipelines, which you do not hold.", f"{DAG}/NodePreview.tsx"),
    ("Choose this pipeline's source first: there is nothing to preview yet.", f"{DAG}/NodePreview.tsx"),
    ("This source's connector has no reader yet, so it cannot be previewed.", f"{DAG}/NodePreview.tsx"),
)

#: A word of the drawer that differs from its React source, with why: the test reads each note, so none is silent.
NOTES: dict[str, str] = {
    "Columns it reads": "React's NameList pluralises its noun by adding an s ('Column it readss'); the drawer says it rightly.",
    "Conditions": "React's group label for the Filter's conditions (NameList's plural of 'Condition').",
    "Comparisons": "React's group label for the fuzzy match's comparisons (NameList's plural of 'Comparison').",
    "Blocking keys": "React's group label for the blocking keys (NameList's plural of 'Blocking key').",
    "is one of": "React's 'is one of (separate values with |)' is a field's hint; the drawer reads, so it says the test alone.",
    "Writes into this case's dataset, ": "React gives the dataset's id in brackets; the drawer names the dataset, PD4.",
}

WRITES = re.compile(r"<(form|button|input|select|textarea)\b|\bcontenteditable\b|\bdraggable\b")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def resolve(path: str) -> Path | None:
    for base in (CORE, BUILD):
        if (base / path).is_file():
            return base / path
    return react_record.find(path)


def section_of(spec: str, heading: str, ends: tuple[str, ...]) -> str:
    start = spec.find(heading)
    if start < 0:
        return ""
    section = spec[start:]
    found = [at for end in ends if (at := section.find(end, len(heading))) >= 0]
    return section[: min(found)] if found else section


def rows_of(spec_08: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for line in section_of(spec_08, SECTION, ("\n## ",)).splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")] if line.startswith("| PD") else []
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [
        (path, re.findall(r'"([^"]+)"', words))
        for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)
    ]


def without_comments(name: str, body: str) -> str:
    if name.endswith(".njk"):
        return re.sub(r"\{#.*?#\}", "", body, flags=re.DOTALL)
    body = re.sub(r"/\*.*?\*/", "", body, flags=re.DOTALL)
    return "\n".join(line for line in body.splitlines() if not line.lstrip().startswith("//"))


def literals(ts: str) -> list[str]:
    """The string literals of a TypeScript file, its comments left out."""
    code = without_comments("x.ts", ts)
    return [a or b for a, b in re.findall(r'"([^"\n]*)"|`([^`\n]*)`', code)]


def inputs() -> dict[str, Any]:
    spec_08 = read(SPEC_08)
    wanted = {path for cells in rows_of(spec_08).values() for path, _ in cited(cells[2])}
    wanted |= {source for _, source in WORDS}
    return {
        "spec_08": spec_08,
        "spec_09": read(SPEC_09),
        "sources": {path: read(found) for path in wanted if (found := resolve(path)) is not None},
        "tests": {name: read(path) for name, path in TESTS.items()},
        "walk": read(WALK),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "words": read(WORDS_FILE) + "\n" + read(PREVIEW_FILE) + "\n" + read(DEFINITION_FILE),
        "template": read(TEMPLATE),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(data["spec_08"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    found: list[str] = [f"spec/08 does not have {sid}: {BRIEF[sid][0]}" for sid in BRIEF if sid not in rows]
    for sid, (_, behaviour, _, test, tree) in rows.items():
        if sid not in BRIEF:
            found.append(f"{sid} answers no line of the brief")
            continue
        if not behaviour:
            found.append(f"{sid} says nothing of the behaviour")
        if tree != GOVUK:
            found.append(f"{sid} runs on {tree!r}, not on {GOVUK!r}")
        name = test.strip("` ")
        if name != BRIEF[sid][1]:
            found.append(f"{sid} names the test {name!r}, not {BRIEF[sid][1]!r}")
            continue
        body = data["tests"][name]
        titles = [t.upper() for t in PY_TITLE.findall(body)] if name.endswith(".py") else TITLE.findall(body)
        if sid not in titles:
            found.append(f"{sid} names {name}, which has no test titled {sid}")
    for name, body in data["tests"].items():
        titles = [t.upper() for t in PY_TITLE.findall(body)] if name.endswith(".py") else TITLE.findall(body)
        for sid in sorted(set(titles)):
            if sid not in rows or rows[sid][3].strip("` ") != name:
                found.append(f"{name} has a test for {sid}, which spec/08 does not give it")
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for sid, cells in rows_of(data["spec_08"]).items():
        source = cells[2]
        if source.startswith(NONE_PREFIX):
            if sid not in PAGE_ONLY:
                found.append(f"{sid} claims no source, but only {sorted(PAGE_ONLY)} may")
            continue
        cites = cited(source)
        if not cites:
            found.append(f"{sid} cites no source")
        for path, quoted in cites:
            text = data["sources"].get(path)
            if text is None:
                found.append(f"{sid} cites {path}, which is not a file this test reads")
                continue
            if not quoted:
                found.append(f"{sid} cites {path} with no words from it")
            for phrase in quoted:
                if norm(phrase) not in norm(text):
                    found.append(f"{sid} cites {path} for {phrase!r}, which is not in it today")
    return found


def spec_09_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_09"], SPEC_09_HEADING, ("\n## ", "\n### "))
    if not section:
        return ["spec/09 has no section 1.5 on the pipeline editor"]
    items = [norm(m) for m in re.findall(r"^\d+\. .*?(?=^\d+\. |^\*\*|\Z)", section, re.MULTILINE | re.DOTALL)]
    found: list[str] = []
    if len(items) != len(EDITOR_ITEMS):
        found.append(f"section 1.5 has {len(items)} items of the editor, not {len(EDITOR_ITEMS)}")
    for words, parts in EDITOR_ITEMS:
        item = next((i for i in items if norm(words) in i), None)
        if item is None:
            found.append(f"section 1.5 leaves out the owner's item {words!r}")
            continue
        for part in parts:
            if not re.search(rf"\b(?:as built|to be built by)\b[^.]*?\b{part}\b|\({part}\)", item, re.IGNORECASE):
                found.append(f"section 1.5's item {words!r} does not name the part {part} as building it")
    if "the owner's word of 29 November 2026" not in norm(section):
        found.append("section 1.5 does not say whose description it is")
    return found


def function_problems(data: dict[str, Any]) -> list[str]:
    rows = {r["id"]: r for r in data["functions"]}
    row = rows.get(ROW)
    if row is None or PREVIEW_ROW not in rows:
        return [f"FUNCTIONS.yaml lacks the {ROW} row or the {PREVIEW_ROW} row"]
    found: list[str] = []
    for sid in sorted(rows_of(data["spec_08"])):
        owner = PREVIEW_ROW if sid in PREVIEW_IDS else ROW
        named = {part.strip() for part in rows[owner]["scenario"].split(",") if part.strip()}
        if sid not in named:
            found.append(f"FUNCTIONS row {owner} does not name {sid}")
    preview = rows[PREVIEW_ROW]
    # PV2 completed the preview on the GOV.UK tree: its own route, which no other row gives; "planned", the Default twin owed.
    if preview["route"] != "/studio/pipelines/preview" or preview["slice"] != "IS4" or "apps/pages/server/pipelinePreview.ts" not in preview["where"]:
        found.append(f"FUNCTIONS row {PREVIEW_ROW} is not IS4's at /studio/pipelines/preview, or names no pages file")
    # IS4e completed the function on the GOV.UK tree, so the route is the page's; "built" is the Default tree's twin, owed for 0.7.5.
    if row["route"] != "/studio/pipelines" or row["status"] != "planned":
        found.append(f"FUNCTIONS row {ROW} is not planned at /studio/pipelines: IS4e completed the GOV.UK tree's function")
    if "apps/pages/server/views/pipelineWords.ts" not in row["where"]:
        found.append(f"FUNCTIONS row {ROW}'s `where` does not name the drawer's words file")
    return found


def word_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    said = literals(data["words"])
    joined = "\n".join(said)
    for word, source in WORDS:
        if word not in joined:
            found.append(f"the drawer's words do not say {word!r}")
        if norm(word) not in norm(data["sources"].get(source, "")):
            found.append(f"{word!r} is not {source}'s word today")
    for word, why in NOTES.items():
        if word not in joined:
            found.append(f"the note on {word!r} is about a word the drawer does not say")
        if len(why) < 30:
            found.append(f"the note on {word!r} does not say why")
    # A literal with no space is a code's name (a route's segment, a key), never words a person reads.
    for literal in (x for x in said if " " in x):
        if re.search(r"\brecipe", literal, re.IGNORECASE):
            found.append(f"the drawer's words say 'recipe': {literal!r}")
        if re.search(r"\bYAML\b", literal):
            found.append(f"the drawer's words say 'YAML': {literal!r}")
    return found


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name in ("govuk/keyboard/pipeline-drawer.spec.ts", "govuk/scripts-off/pipeline-drawer.spec.ts"):
        body = data["tests"][name]
        if not body:
            found.append(f"{name} is not a file: rule 13 asks for the keyboard cases in the tree's folder")
            continue
        code = without_comments(name, body + "\n" + data["walk"])
        if "page.mouse" in code or ".click(" in code or ".tap(" in code:
            found.append(f"{name} uses a pointer")
        if "keyboard.press" not in code:
            found.append(f"{name} presses no key")
        if "drawerWalk" not in without_comments(name, body):
            found.append(f"{name} does not make the drawer's walk")
        if name.startswith("govuk/scripts-off/") and "javaScriptEnabled: false" not in code:
            found.append(f"{name} never switches scripts off")
    walk = without_comments("walk.ts", data["walk"])
    for needed in ("Close the drawer", "Preview", "toBeFocused"):
        if needed not in walk:
            found.append(f"the drawer's walk never reaches {needed!r}")
    return found


def template_problems(data: dict[str, Any]) -> list[str]:
    body = data["template"]
    if not body:
        return ["tree-govuk/studio/pipeline-drawer.njk is not a file"]
    code = without_comments("t.njk", body)
    found: list[str] = []
    if WRITES.search(code):
        found.append("the drawer's template has a control that writes or edits: the drawer is read-only")
    if re.search(r"\sstyle\s*=|<script\b", code):
        found.append("the drawer's template has an inline style or a script")
    if re.search(r"\|\s*safe\b", code):
        found.append("the drawer's template uses |safe: every word is escaped")
    if "<aside" not in code:
        found.append("the drawer is not an <aside>")
    return found


def problems(data: dict[str, Any]) -> list[str]:
    return [
        *scenario_problems(data),
        *citation_problems(data),
        *spec_09_problems(data),
        *function_problems(data),
        *word_problems(data),
        *keyboard_problems(data),
        *template_problems(data),
    ]


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_every_scenario_has_its_test_and_back() -> None:
    assert scenario_problems(inputs()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_pd13_spec_09_states_the_whole_editor() -> None:
    assert spec_09_problems(inputs()) == []


def test_the_function_row_names_pd() -> None:
    assert function_problems(inputs()) == []


def test_the_drawer_s_words_are_its_sources() -> None:
    assert word_problems(inputs()) == []


def test_the_keyboard_and_scripts_off_cases() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_drawer_s_template_writes_nothing() -> None:
    assert template_problems(inputs()) == []


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


# ---------------------------------------------------------------------------------------------------- planted faults


def planted(change: Any) -> list[str]:
    real = inputs()
    changed = copy.deepcopy(real)
    change(changed)
    assert changed != real, "the planted fault changed nothing"
    return problems(changed)


def _replace(key: str, name: str | None, old: str, new: str) -> Any:
    def change(data: dict[str, Any]) -> None:
        if name is None:
            assert old in data[key], old
            data[key] = data[key].replace(old, new)
        else:
            assert old in data[key][name], old
            data[key][name] = data[key][name].replace(old, new)

    return change


def _row(data: dict[str, Any]) -> dict[str, str]:
    return next(r for r in data["functions"] if r["id"] == ROW)


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        (
            lambda d: d.update(spec_08="\n".join(x for x in d["spec_08"].splitlines() if not x.startswith("| PD6 |"))),
            "spec/08 does not have PD6",
        ),
        (_replace("tests", "pipeline-drawer.test.ts", '"PD7: ', '"dropped: '), "PD7 names pipeline-drawer.test.ts, which has no test titled PD7"),
        (_replace("sources", f"{DAG}/StagingDrawer.tsx", "Only left rows with a match", "Only matched left rows"), "PD1 cites"),
        # PD13: an item of the owner's description left out, and one whose part is not named.
        (_replace("spec_09", None, "**The suggested mapping**", "**A mapping**"), "leaves out the owner's item 'The suggested mapping'"),
        (_replace("spec_09", None, "(IS4d)", "(a later part)"), "does not name the part IS4d"),
        (lambda d: _row(d).update(scenario=_row(d)["scenario"].replace(", PD9", "")), "does not name PD9"),
        # A key's label taken from its stored name, not React's word.
        (_replace("words", None, 'leftKey: "Left key column"', 'leftKey: "left_key"'), "do not say 'Left key column'"),
        (_replace("words", None, 'notInPipeline: "That step is not in this pipeline."', 'notInPipeline: "That recipe step is not here."'), "say 'recipe'"),
        (_replace("words", None, 'reference_only: "use it only"', 'reference_only: "reference_only"'), "do not say 'use it only'"),
        (_replace("tests", "govuk/keyboard/pipeline-drawer.spec.ts", "await drawerWalk(page, s.base);", 'await page.getByRole("link").click();'), "uses a pointer"),
        (_replace("tests", "govuk/scripts-off/pipeline-drawer.spec.ts", "javaScriptEnabled: false", "javaScriptEnabled: true"), "never switches scripts off"),
        (lambda d: d.update(walk=d["walk"].replace("Close the drawer", "Close")), "never reaches 'Close the drawer'"),
        (lambda d: d.update(template=d["template"] + '<button type="submit">Save</button>\n'), "has a control that writes"),
        (lambda d: d.update(template=d["template"].replace("{{ row.value }}", "{{ row.value | safe }}")), "uses |safe"),
    ],
)
def test_each_planted_fault_is_caught(change: Any, expected: str) -> None:
    found = planted(change)
    assert any(expected in p for p in found), (expected, found)
