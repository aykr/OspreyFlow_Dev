"""Scenario DM: the Studio's dataset map as a server-rendered page, the GOV.UK tree since 0.7.5 slice D4 (slice IS3; ADR-152
decision 12, "each rebuilt screen's acceptance scenario is written first"), and the order pipelines run in
(slice IS6a, 24 November 2026: the owner's rulings on the IS6 draft; `spec/08` DM2 and DM11 to DM14 are changed with the
spec, DM15 to DM24 are new).

**There is no React dataset map to read the behaviour from** (`FUNCTIONS.yaml`'s `studio-dataset-map` row says so),
so the scenario is written against the ADR text, the prototype's Pipelines list, the words the Studio already uses and
the owner's ruling of 21 November 2026 (in `slices/IS3.md`: "show the dataset as a table with no 'runs after' column.
IS6 adds the column when it stores the order. Do not show an empty column or a suggestion nothing backs").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario DM") holds one row per behaviour. Each row names (a) what it was read from, by
path and by words that must be in that file today, and (b) the page test that proves it, by id. `spec/09_INGEST_STUDIO.md`
(section 1.2) says what the table shows, that it is read-only, and that "runs after" is IS6's and shown only when the
order is stored. This file holds the document, the two sections, the page test, the page's own files and the
`studio-dataset-map` row of `apps/pages/FUNCTIONS.yaml` in step:

* a scenario with no page test, or a page test with no scenario -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites -> `test_every_row_cites_words_that_are_in_the_source`
* the section of spec/09 that does not say the four columns, that "Runs after" is drawn only when an order is stored, that the
  order is edited here with an expected number, that a cycle is refused and that a release carries it
  -> `test_spec_09_says_what_the_table_shows`
* the FUNCTIONS row left without its scenarios, or given a GOV.UK route -> `test_the_function_row_names_the_scenarios`
* a suggestion of an order in the page's words or template, or the "Runs after" cell drawn with no check that an order is stored
  -> `test_the_page_s_words_make_no_suggestion_and_draw_the_order_only_when_stored`
* the words gates (`ui_words_check`, `colour_drift_check`, `no_branches_check`, `design_check`) not reading the page's own
  files -> `test_each_gate_reads_the_page_s_own_files`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and copies two of
them (the page's words and its template) into a temporary folder to plant a violation in; it never writes into the
repository. The files, from the repository's root: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`,
`OspreyFlow_Build/spec/09_INGEST_STUDIO.md`, `OspreyFlow_Build/spec/06_DECISIONS.md`,
`OspreyFlow_Build/spec/ingest_studio_redesign/ingest_studio_prototype.html`,
`OspreyFlow_Build/process/CLAUDE.md`, `OspreyFlow_Build/process/lanes/v062/slices/IS3.md`,
`OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py`, `OspreyFlow_Build/tests/services/api/test_dataset_run_order.py`, and under
`OspreyFlow_Core`: `apps/pages/server/csrf.ts`, `apps/pages/FUNCTIONS.yaml`,
`apps/pages/test/default/dataset-map.test.ts`, `apps/pages/server/datasetMap.ts`, `apps/pages/server/pageList.ts`,
`apps/pages/server/views/datasetMapWords.ts`, `apps/pages/tree-default/studio/dataset-map.njk`,
`apps/pages/server/views/studioWords.ts`, `apps/pages/server/conduit.ts`,
`apps/workspace/src/ingest/studio/{vocabulary.ts,ModelTab.tsx}`,
`apps/workspace/src/ingest/dag/{PipelineCanvas.tsx,pipelineLayout.ts}`.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go
through, which finds nothing in them.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml
from tools import colour_drift_check, design_check, no_branches_check, ui_words_check
from tools.layout import PAGES_COPY_ROOTS

from tests import react_citation
from scripts import tree_parity

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
SPEC_09 = BUILD / "spec" / "09_INGEST_STUDIO.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
FUNCTIONS_TEST = BUILD / "tests" / "glass_trees" / "test_functions_yaml.py"
#: The page test: the GOV.UK tree's, the one tree since 0.7.5 (slice D4 deleted the Default tree and its test).
PAGE_TEST = PAGES / "test" / "govuk" / "dataset-map.test.ts"
#: The GOV.UK tree's test of the same page, since slice GS2, and its walks.
GOVUK_PAGE_TEST = PAGES / "test" / "govuk" / "dataset-map.test.ts"
GOVUK_PAGE_TEST_NAME = "govuk/dataset-map.test.ts"
GOVUK_WALKS = [PAGES / "test" / "govuk" / "keyboard" / "studio-dataset-map.spec.ts",
               PAGES / "test" / "govuk" / "scripts-off" / "studio-dataset-map.spec.ts"]
GOVUK_TEMPLATE = PAGES / "tree-govuk" / "studio" / "dataset-map.njk"
#: The drawn map (slice DM1, rows DM25 to DM38): a GOV.UK page alone, its own test and the GOV.UK keyboard walk's DM37.
DRAWN_TEST = PAGES / "test" / "govuk" / "dataset-map-drawn.test.ts"
DRAWN_NAME = "govuk/dataset-map-drawn.test.ts"
DRAWN_KEYBOARD = PAGES / "test" / "govuk" / "keyboard" / "studio-dataset-map.spec.ts"
DRAWN_KEYBOARD_NAME = "govuk/keyboard/studio-dataset-map.spec.ts"
#: The detail panel (slice DM2, rows DM39 to DM49): its own test, and the GOV.UK walks' DM48 and DM49.
PANEL_TEST = PAGES / "test" / "govuk" / "dataset-map-panel.test.ts"
PANEL_NAME = "govuk/dataset-map-panel.test.ts"
DRAWN_SCRIPTS_OFF = PAGES / "test" / "govuk" / "scripts-off" / "studio-dataset-map.spec.ts"
DRAWN_SCRIPTS_OFF_NAME = "govuk/scripts-off/studio-dataset-map.spec.ts"
#: Each drawn row's one test: the GOV.UK tree's, since the Default tree's twin is owed for 0.7.5.
DRAWN_ROWS: dict[str, str] = {
    **{f"DM{n}": DRAWN_NAME for n in range(25, 39) if n != 37},
    "DM37": DRAWN_KEYBOARD_NAME,
    **{f"DM{n}": PANEL_NAME for n in range(39, 48)},
    "DM48": DRAWN_KEYBOARD_NAME,
    "DM49": DRAWN_SCRIPTS_OFF_NAME,
    # The whole domain model on the map (batch 1, slice 2; ruling R9).
    **{f"DM{n}": DRAWN_NAME for n in range(50, 61)},
    # The chosen pipeline's tabs (batch 1, slice 5).
    **{f"DM{n}": PANEL_NAME for n in range(61, 64)},
    # The database commands tab (ADR-003 Amendment 2; rulings R6 and R22).
    **{f"DM{n}": PANEL_NAME for n in range(64, 68)},
    # After a load (batch 1, slice 16).
    **{f"DM{n}": DRAWN_NAME for n in range(68, 70)},
}
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
#: The page's own path, the row's route since slice GS2.
PATH = "/studio/dataset-map"
ROUTE = PAGES / "server" / "datasetMap.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
WORDS = PAGES / "server" / "views" / "datasetMapWords.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "dataset-map.njk"

SECTION = "## Scenario DM"
ID = re.compile(r"^DM\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(DM\d+): """)
PAGE_TEST_NAME = "dataset-map.test.ts"

#: What each behaviour of the table is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "a table: caption, column headers, one row header per pipeline, no script": ("DM1",),
    "with no order stored: four columns, no runs-after column, no empty one, no suggestion, no line (the owner's ruling)": ("DM2",),
    "the stages, as the Studio's own words, in the canvas's layout order": ("DM3",),
    "the status and the version, as the Studio's own words": ("DM4",),
    "rows sorted by pipeline name, and said": ("DM5",),
    "the empty dataset, said in words": ("DM6",),
    "only this dataset's pipelines": ("DM7",),
    "one refusal for no right, no such dataset and not allowed; no row, count or name": ("DM8",),
    "a read that failed is said, never an empty table": ("DM9",),
    "the model place, in plain words": ("DM10",),
    "asked of the Conduit as the person, and nothing else": ("DM11",),
    "no script needed, every control native and labelled": ("DM12",),
    "the service's own page under /studio, a GET and the form's POST only": ("DM13",),
    "every check is red against a planted fault": ("DM14",),
    "with an order stored: the Runs after column, not deployed said, the version, who and when": ("DM15",),
    "an order with nothing to say about these pipelines draws no column": ("DM16",),
    "the order form: tick boxes, labels, the number read, the token, scripts off": ("DM17",),
    "a save sends the order as ticked with the number read, and says the new version": ("DM18",),
    "a cycle is refused in words naming its pipelines, ticks kept": ("DM19",),
    "an order that moved on is refused and shown as it is, ticks kept": ("DM20",),
    "no right, not the person's dataset, ended session: the refusal's words, nothing saved": ("DM21",),
    "a form that is not the page's own is refused before the Conduit is asked": ("DM22",),
    "an order that could not be read, or saved, is said and never drawn as none": ("DM23",),
    "nothing of a pipeline the reader may not see is named, counted or implied": ("DM24",),
    # The drawn map (slice DM1; the owner's word of 29 November 2026), on the GOV.UK tree.
    "drawn in three columns, sources to pipelines to types, no line back": ("DM25",),
    "a type two pipelines write is one box": ("DM26",),
    "a hidden pipeline adds no box, no line, no type and no count": ("DM27",),
    "a table of the same beside it: nothing only drawn": ("DM28",),
    "no line between two pipelines, order stored or not": ("DM29",),
    "O13 (a): without add_ingest_files, the files as named, no sources read": ("DM30",),
    "O13 (a): with it, the registered names, read once": ("DM31",),
    "no pipeline: the sources, the model and Add a pipeline drawn, no line": ("DM32",),
    "past the cap: nothing drawn, said, the table whole": ("DM33",),
    "every refusal is DM8's sentence, nothing drawn": ("DM34",),
    "a failed read: the alert, no drawing": ("DM35",),
    "tokens alone, no script, no style, no handler": ("DM36",),
    "by keyboard: each box, column by column, Enter follows": ("DM37",),
    "the Studio's words, never recipe": ("DM38",),
    # The detail panel (slice DM2).
    "a pipeline chosen: its facts and Open in the editor, no read of its own": ("DM39",),
    "a type chosen: its class and the pipelines that write it, none hidden": ("DM40",),
    "a source chosen: its pipelines; Open the source only with the right (O13 (a))": ("DM41",),
    "Test on the map is IS4e's own action, its report in the panel": ("DM42",),
    "a deploy refused in Deploy and run now sends no run": ("DM43",),
    "a pipeline that writes nothing is offered no action": ("DM44",),
    "a box not on the map, and a hidden one: the same notice, no panel": ("DM45",),
    "every action by right; forged posts sent and refused; nothing done": ("DM46",),
    "no anti-forgery token: refused, nothing sent": ("DM47",),
    "by keyboard: the panel, its actions and Close": ("DM48",),
    "with scripts off: the same": ("DM49",),
    # The whole domain model (batch 1, slice 2; the gaps' rows 16 and 2; ruling R9).
    "every model type drawn, mapped or not mapped yet, and the count": ("DM50",),
    "the model read as the person from the dataset's own ontology (R9)": ("DM51",),
    "a type only a hidden pipeline writes: not mapped yet, no line, not counted": ("DM52",),
    "a model that could not be read: said, the pipelines' types drawn, no count": ("DM53",),
    # Add a pipeline (batch 1, slice 3; the gaps' rows 18 and 20).
    "Add a pipeline closes the pipelines' column, and is a plain link too": ("DM54",),
    "Add a pipeline only with Edit pipelines": ("DM55",),
    "a source chosen: Add a pipeline from this source, Connect with its file": ("DM56",),
    # The drawing leads the map (batch 1, slice 4; the gaps' rows 15, 19 and 20).
    "the drawing first, before the table, the order and the load": ("DM57",),
    "the chosen box's detail beside it; marked, joined kept, the rest faded": ("DM58",),
    "a filter on the pipelines drawn, said, the table whole": ("DM59",),
    "the filter with scripts off; every every-page rule": ("DM60",),
    # The chosen pipeline's tabs (batch 1, slice 5; the gaps' row 22).
    "the tabs Row template, Checks and Definition; no database commands yet (R6)": ("DM61",),
    "the Row template tab in words, from the map's own read": ("DM62",),
    "the Checks tab to the load rules, the Definition tab to the definition": ("DM63",),
    # The database commands tab (ADR-003 Amendment 2; rulings R6 and R22).
    "the database commands tab, closed by default, nothing read": ("DM64",),
    "Show database commands with scripts off; Hide closes them": ("DM65",),
    "no tab and no read without read_store_commands": ("DM66",),
    "a store that cannot describe them; a read refused said as one": ("DM67",),
    # After a load (batch 1, slice 16; the gaps' row 27).
    "each pipeline's last run in words: ran, failed or not run": ("DM68",),
    "a run the reader may not read is not said": ("DM69",),
}

#: A row that is a duty of the page with no counterpart in a source says so, with a reason; no other row may.
PAGE_ONLY = {"DM5", "DM6", "DM14"}
NONE_PREFIX = "none:"
#: The words the page must never say: no suggestion of an order is made or drawn (rule 5: a model-derived suggestion stays
#: inferred and is not stored as the order); "runs after" itself is the stored order's column and is allowed, but only when stored.
SUGGESTION_WORDS = re.compile(r"suggest|recommend|proposed\s+order|inferred\s+order", re.IGNORECASE)
#: The template's cell for what a pipeline runs after: it is inside the check that an order is stored, or it is a fault.
GUARDED_CELL = re.compile(r"\{%\s*if\s+dm\.drawsOrder\s*%\}\s*<td(?: class=\"[^\"]*\")?>\{\{\s*row\.runsAfter\s*\}\}</td>\s*\{%\s*endif\s*%\}")


#: The GOV.UK template's key among the page's words (its file has the Default template's name).
GOVUK_KEY = "govuk/dataset-map.njk"
#: Between the Default and the GOV.UK page tests in the one text `problems` is given.
GOVUK_MARK = "\n/* ---- govuk/dataset-map.test.ts ---- */\n"
#: And after them, the drawn map's test and the GOV.UK keyboard walk (slice DM1).
DRAWN_MARK = "\n/* ---- govuk/dataset-map-drawn.test.ts ---- */\n"
KEYBOARD_MARK = "\n/* ---- govuk/keyboard/studio-dataset-map.spec.ts ---- */\n"
PANEL_MARK = "\n/* ---- govuk/dataset-map-panel.test.ts ---- */\n"
SCRIPTS_OFF_MARK = "\n/* ---- govuk/scripts-off/studio-dataset-map.spec.ts ---- */\n"


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def section_of(spec: str) -> str:
    """Scenario DM's text, to the next `## ` heading; empty when there is no such section."""
    start = spec.find(SECTION)
    if start < 0:
        return ""
    section = spec[start:]
    end = section.find("\n## ", len(SECTION))
    return section if end < 0 else section[:end]


def rows_of(spec: str) -> dict[str, list[str]]:
    """Scenario DM's table rows by id, each as its five cells; `{}` when there is no such section."""
    out: dict[str, list[str]] = {}
    for line in section_of(spec).splitlines():
        cells = (
            [c.strip() for c in line.strip().strip("|").split("|")]
            if line.startswith("| DM")
            else []
        )
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def titles_in(text: str) -> set[str]:
    return set(TITLE.findall(text))


def cited(cell: str) -> list[tuple[str, list[str]]]:
    """`path` then its quoted words, for each path a source cell cites (paths from the repository's root)."""
    return [
        (path, re.findall(r'"([^"]+)"', words))
        for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)
    ]


def spec_09_section(spec: str) -> str:
    start = spec.find("### 1.2 The dataset map")
    if start < 0:
        return ""
    end = spec.find("\n## ", start)
    return spec[start:] if end < 0 else spec[start:end]


def problems(
    spec_08: str,
    spec_09: str,
    page_test: str,
    sources: dict[str, str],
    functions: list[dict[str, str]],
    words: dict[str, str],
) -> list[str]:
    """Every fault in the scenarios, the section of spec/09, the page test, the cited words, the function row and the
    page's own words, in words."""
    found: list[str] = []
    rows = rows_of(spec_08)
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    # Since slice GS2 the page test is two files, the Default tree's and the GOV.UK tree's, joined as one text by `real()`
    # with a marker between them; each row names both and runs on both trees.
    both, _, drawn_part = page_test.partition(DRAWN_MARK)
    default_test, _, govuk_test = both.partition(GOVUK_MARK)
    drawn_test, _, rest = drawn_part.partition(KEYBOARD_MARK)
    keyboard_walk, _, rest = rest.partition(PANEL_MARK)
    panel_test, _, scripts_off_walk = rest.partition(SCRIPTS_OFF_MARK)
    titled = titles_in(default_test)
    govuk_titled = titles_in(govuk_test)
    drawn_titled = {
        DRAWN_NAME: titles_in(drawn_test),
        DRAWN_KEYBOARD_NAME: titles_in(keyboard_walk),
        PANEL_NAME: titles_in(panel_test),
        DRAWN_SCRIPTS_OFF_NAME: titles_in(scripts_off_walk),
    }
    for sid, cells in rows.items():
        _, behaviour, source, page, tree = cells
        if sid in DRAWN_ROWS:
            # A drawn row (slice DM1) runs on the GOV.UK tree alone, and names its one test.
            names = [part.strip("` ") for part in page.split(",") if part.strip("` ")]
            if tree != "GOV.UK":
                found.append(f"{sid} runs on {tree!r}, not on 'GOV.UK' (the drawn map is the GOV.UK tree's)")
            if names != [DRAWN_ROWS[sid]]:
                found.append(f"{sid} names the page tests {names!r}, not {[DRAWN_ROWS[sid]]!r}")
            elif sid not in drawn_titled[DRAWN_ROWS[sid]]:
                found.append(f"{sid} names {DRAWN_ROWS[sid]}, which has no test titled {sid}")
            for path, quoted in cited(source):
                if react_citation.withdrawn(path):
                    continue
                text = sources.get(path)
                if text is None:
                    found.append(f"{sid} cites {path}, which is not a file this test reads")
                    continue
                for phrase in quoted:
                    if norm(phrase) not in norm(text):
                        found.append(f"{sid} cites {path} for {phrase!r}, which is not in it today")
            if not cited(source):
                found.append(f"{sid} cites no source")
            continue
        if tree != "GOV.UK":
            found.append(f"{sid} runs on {tree!r}, not on 'GOV.UK'")
        if not behaviour:
            found.append(f"{sid} says nothing of the behaviour")
        names = [part.strip("` ") for part in page.split(",") if part.strip("` ")]
        if names != [GOVUK_PAGE_TEST_NAME]:
            found.append(f"{sid} names the page tests {names!r}, not {[GOVUK_PAGE_TEST_NAME]!r}")
        else:
            if sid not in govuk_titled:
                found.append(f"{sid} names {GOVUK_PAGE_TEST_NAME}, which has no test titled {sid}")
        if source.startswith(NONE_PREFIX):
            if sid not in PAGE_ONLY:
                found.append(f"{sid} claims no source, but only {sorted(PAGE_ONLY)} may")
            elif len(source) < len(NONE_PREFIX) + 30:
                found.append(f"{sid} claims no source without saying why")
            continue
        cites = cited(source)
        if not cites:
            found.append(f"{sid} cites no source")
        for path, quoted in cites:
            if react_citation.withdrawn(path):
                continue
            text = sources.get(path)
            if text is None:
                found.append(f"{sid} cites {path}, which is not a file this test reads")
                continue
            if not quoted:
                found.append(f"{sid} cites {path} with no words from it")
            for phrase in quoted:
                if norm(phrase) not in norm(text):
                    found.append(f"{sid} cites {path} for {phrase!r}, which is not in it today")
    for name, ids in drawn_titled.items():
        for orphan in sorted({i for i in ids if i.startswith("DM") and int(i[2:]) >= 25} - set(rows)):
            found.append(f"{name} has a test for {orphan}, which is no scenario of spec/08")
    for orphan in sorted(titled - set(rows)):
        found.append(f"{PAGE_TEST_NAME} has a test for {orphan}, which is no scenario of spec/08")
    for orphan in sorted(govuk_titled - set(rows)):
        found.append(f"{GOVUK_PAGE_TEST_NAME} has a test for {orphan}, which is no scenario of spec/08")
    for sid in rows:
        if sid not in titled and sid not in DRAWN_ROWS:
            found.append(f"{sid} has no page test")
    for line, ids in BRIEF.items():
        for sid in ids:
            if sid not in rows:
                found.append(f"the brief's line {line!r} needs {sid}, which spec/08 does not have")
    for sid in sorted(set(rows) - {sid for ids in BRIEF.values() for sid in ids}):
        found.append(f"{sid} answers no line of the brief")
    section = section_of(spec_08)
    if re.search(r"target\s+model", section, re.IGNORECASE):
        found.append('Scenario DM says "target model": the screens say "domain model"')

    # spec/09's section: what the table shows, read-only, IS6's order
    text = norm(spec_09_section(spec_09))
    if not text:
        found.append("spec/09 has no section 1.2 on the dataset map")
    else:
        for need, why in (
            ("IS6a", "that the order is IS6a's"),
            (
                "only when an order is stored",
                'that "runs after" is shown only when an order is stored',
            ),
            ("Pipeline, Status, Version and Stages", "the four columns"),
            ("no empty column", "that no empty column is drawn"),
            ("Edit pipelines", "the right that reads and sets the order"),
            ("the number of the order it read", "the number the form carries"),
            ("expected number is required on save", "that the expected number is required"),
            (
                "A cycle among the pipelines the saver can see is refused on save",
                "that a cycle among the pipelines the saver can see is refused on save",
            ),
            (
                "closes only through a pipeline hidden from the saver is stored, and the saver is told nothing of it",
                "that a cycle through a hidden pipeline is stored and the saver told nothing",
            ),
            (
                "A stored order whose links make a cycle is not run",
                "that a stored cycle is not run, and who is told",
            ),
            ("25 November 2026", "the owner's ruling of 25 November 2026 on the hidden path"),
            ("not deployed", "that an undeployed pipeline may be in the order"),
            ("release export carries the order", "that a release carries the order"),
            ("24 November 2026", "the owner's rulings of 24 November 2026"),
            ("Scenario DM", "the scenario that tests it"),
            # The drawn map (slice DM1).
            ("The drawing", "that the map is drawn"),
            ("29 November 2026", "the owner's word of 29 November 2026 that the map is drawn"),
            ("20 November", "the ruling of 20 November it reverses"),
            ("No line joins two pipelines", "that no line joins two pipelines (O12 (a))"),
            ("add_ingest_files", "who sees the registered sources' names (O13 (a))"),
            # The detail panel (slice DM2).
            ("The detail panel", "that a chosen box opens its detail"),
            ("Uses the saved pipeline", "that the map's actions use what is saved"),
            ("Deploy and run now", "that Load now is a pipeline's Deploy and run now"),
        ):
            if need not in text:
                found.append(f"spec/09 section 1.2 does not say {why} (looked for {need!r})")

    # the FUNCTIONS row
    by_id = {row["id"]: row for row in functions}
    row = by_id.get("studio-dataset-map")
    if row is None:
        found.append("FUNCTIONS.yaml lacks the studio-dataset-map row")
    else:
        # Scenario DM's rows, and Scenario DL's page rows for the map's own action (slice IS6b3: Load this dataset lives on the
        # map, so its rows DL35 to DL50 are this row's too, held by `test_dataset_load_scenario.py`).
        have = sorted(
            part.strip() for part in row["scenario"].split(",") if part.strip() and not part.strip().startswith("DL")
        )
        if have != sorted(rows):
            found.append(
                f"FUNCTIONS row studio-dataset-map names scenarios {have}, not {sorted(rows)}"
            )
        if row["route"] != PATH:
            found.append(
                f"FUNCTIONS row studio-dataset-map has the GOV.UK route {row['route']!r}, not {PATH!r} (slice GS2)"
            )
        if row["status"] != "built":
            found.append(
                f"FUNCTIONS row studio-dataset-map is {row['status']!r}, not built (the owner's ruling of 24 November 2026)"
            )

    # the page's own words: no suggestion, and the order's cell only behind the check that an order is stored
    for name, body in words.items():
        for hit in SUGGESTION_WORDS.finditer(body):
            found.append(
                f"{name} says {hit.group(0)!r}: no suggestion of an order is made (rule 5)"
            )
    for key in (TEMPLATE.name, GOVUK_KEY):
        template = words.get(key, "")
        if template and "row.runsAfter" in template and not GUARDED_CELL.search(template):
            found.append(
                f"{key} draws the runs-after cell with no check that an order is stored: "
                "an empty column when none is"
            )
    return found


# ---------------------------------------------------------------------------- the real inputs


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def resolve(path: str) -> Path | None:
    """A cited path is written from `OspreyFlow_Core` (a Glass file) or from the specification's own folder."""
    for base in (CORE, BUILD):
        if (base / path).is_file():
            return base / path
    return None


def real() -> tuple[str, str, str, dict[str, str], list[dict[str, str]], dict[str, str]]:
    spec_08 = read(SPEC_08)
    wanted: set[str] = set()
    for cells in rows_of(spec_08).values():
        wanted.update(path for path, _ in cited(cells[2]))
    sources = {path: read(found) for path in wanted if (found := resolve(path)) is not None}
    functions = yaml.safe_load(read(FUNCTIONS))["functions"]
    words = {path.name: read(path) for path in (WORDS, TEMPLATE) if path.is_file()}
    if GOVUK_TEMPLATE.is_file():
        words[GOVUK_KEY] = read(GOVUK_TEMPLATE)
    page_test = (
        (read(PAGE_TEST) if PAGE_TEST.is_file() else "")
        + GOVUK_MARK
        + (read(GOVUK_PAGE_TEST) if GOVUK_PAGE_TEST.is_file() else "")
        + DRAWN_MARK
        + (read(DRAWN_TEST) if DRAWN_TEST.is_file() else "")
        + KEYBOARD_MARK
        + (read(DRAWN_KEYBOARD) if DRAWN_KEYBOARD.is_file() else "")
        + PANEL_MARK
        + (read(PANEL_TEST) if PANEL_TEST.is_file() else "")
        + SCRIPTS_OFF_MARK
        + (read(DRAWN_SCRIPTS_OFF) if DRAWN_SCRIPTS_OFF.is_file() else "")
    )
    return spec_08, read(SPEC_09), page_test, sources, functions, words


def test_there_is_a_scenario_dm_in_spec_08() -> None:
    spec_08, *_ = real()
    assert SECTION in spec_08, "spec/08 has no Scenario DM for the Studio's dataset map"
    assert len(rows_of(spec_08)) == len(BRIEF)


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(*real()) == []


def test_every_scenario_has_a_page_test_and_back() -> None:
    spec_08, _, page_test, *_ = real()
    assert PAGE_TEST.is_file(), "the page test is missing"
    assert set(rows_of(spec_08)) == titles_in(page_test)


def test_every_row_cites_words_that_are_in_the_source() -> None:
    spec_08, _, _, sources, *_ = real()
    for sid, cells in rows_of(spec_08).items():
        if cells[2].startswith(NONE_PREFIX):
            continue
        for path, quoted in cited(cells[2]):
            if react_citation.withdrawn(path):
                continue
            assert path in sources, f"{sid} cites {path}, which is not there"
            for phrase in quoted:
                assert norm(phrase) in norm(sources[path]), f"{sid}: {phrase!r} is not in {path}"


def test_spec_09_says_what_the_table_shows() -> None:
    _, spec_09, *_ = real()
    assert spec_09_section(spec_09), "spec/09 has no section 1.2 on the dataset map"
    assert "Scenario DM" in spec_09_section(spec_09)


def test_the_function_row_names_the_scenarios() -> None:
    spec_08, _, _, _, functions, _ = real()
    row = {r["id"]: r for r in functions}["studio-dataset-map"]
    assert row["scenario"].strip(), "studio-dataset-map has no scenario"
    assert row["route"] == PATH, "the row carries its page's GOV.UK route since slice GS2"
    # The list of functions with no scenario may only shrink (test_functions_yaml.py): this one has its own now.
    known = read(FUNCTIONS_TEST)
    listed = known[
        known.index("KNOWN_WITHOUT_SCENARIO") : known.index(
            "}", known.index("KNOWN_WITHOUT_SCENARIO")
        )
    ]
    assert '"studio-dataset-map"' not in listed
    assert set(rows_of(spec_08))


def test_the_page_is_the_function_rows_and_is_registered() -> None:
    route = read(ROUTE)
    assert 'id: "studio-dataset-map"' in route
    assert 'path: "/studio/dataset-map"' in route
    assert 'methods: ["GET", "POST"]' in route
    assert "studioDatasetMap" in read(PAGE_LIST)


def test_the_page_s_words_make_no_suggestion_and_draw_the_order_only_when_stored() -> None:
    words = real()[5]
    assert set(words) == {WORDS.name, TEMPLATE.name, GOVUK_KEY}, "the page's words or a template is missing"
    assert not [name for name, body in words.items() if SUGGESTION_WORDS.search(body)]
    assert GUARDED_CELL.search(words[TEMPLATE.name]), "the runs-after cell is not behind the stored-order check"
    assert GUARDED_CELL.search(words[GOVUK_KEY]), "the GOV.UK runs-after cell is not behind the stored-order check"
    # The four columns are the page's own words; the fifth is a separate list, so a table with no order cannot take it.
    assert '"Pipeline", "Status", "Version", "Stages"] as const' in words[WORDS.name]
    assert '"Stages", "Runs after"] as const' in words[WORDS.name]


def planted() -> tuple[str, str, str, dict[str, str], list[dict[str, str]], dict[str, str]]:
    spec_08, spec_09, page_test, sources, functions, words = real()
    return spec_08, spec_09, page_test, dict(sources), [dict(r) for r in functions], dict(words)


def test_a_scenario_row_removed_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    kept = "\n".join(line for line in spec_08.splitlines() if not line.startswith("| DM7 |"))
    found = problems(kept, spec_09, page_test, sources, functions, words)
    assert any("has a test for DM7, which is no scenario" in p for p in found)
    assert any("FUNCTIONS row studio-dataset-map names scenarios" in p for p in found)


def test_a_page_test_renamed_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    changed = re.sub(r'it\(\s*"DM8: ', 'it("dropped: ', page_test)
    assert changed != page_test
    found = problems(spec_08, spec_09, changed, sources, functions, words)
    assert any("DM8 names govuk/dataset-map.test.ts, which has no test titled DM8" in p for p in found)


def test_cited_words_that_are_not_in_the_source_are_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    path = "spec/06_DECISIONS.md"
    assert path in sources
    sources[path] = sources[path].replace("is set by a person on the dataset map", "is set on the dataset map")
    found = problems(spec_08, spec_09, page_test, sources, functions, words)
    assert any("DM2 cites" in p and "is set by a person" in p for p in found)


def test_a_source_that_is_not_read_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    sources.pop("spec/ingest_studio_redesign/ingest_studio_prototype.html")
    found = problems(spec_08, spec_09, page_test, sources, functions, words)
    assert any("DM1 cites" in p and "prototype" in p for p in found)


def test_a_row_may_claim_no_source_only_where_the_page_alone_has_the_duty() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    changed = re.sub(
        r"(\| DM4 \| [^|]*\|)[^|]*\|",
        r"\1 none: the Studio's words are not read from anywhere, so this cites none |",
        spec_08,
    )
    assert changed != spec_08
    found = problems(changed, spec_09, page_test, sources, functions, words)
    assert any("DM4 claims no source" in p for p in found)


def test_a_row_on_another_tree_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    changed = re.sub(r"(\| DM1 \|[^\n]*\|) GOV\.UK \|", r"\1 Default |", spec_08)
    assert changed != spec_08
    found = problems(changed, spec_09, page_test, sources, functions, words)
    assert any("DM1 runs on 'Default', not on 'GOV.UK'" in p for p in found)


def test_spec_09_without_the_stored_order_sentence_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    changed = spec_09.replace("only when an order is stored", "whenever it is wanted")
    assert changed != spec_09
    found = problems(spec_08, changed, page_test, sources, functions, words)
    assert any("shown only when an order is stored" in p for p in found)
    removed = spec_09.replace("### 1.2 The dataset map", "### 1.2 Something else")
    assert any(
        "no section 1.2" in p
        for p in problems(spec_08, removed, page_test, sources, functions, words)
    )


def test_a_function_row_with_a_govuk_route_or_no_scenario_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    for row in functions:
        if row["id"] == "studio-dataset-map":
            row["route"] = ""
    assert any(
        "has the GOV.UK route ''" in p
        for p in problems(spec_08, spec_09, page_test, sources, functions, words)
    )
    for row in functions:
        if row["id"] == "studio-dataset-map":
            row["route"] = ""
            row["scenario"] = ""
    found = problems(spec_08, spec_09, page_test, sources, functions, words)
    assert any("names scenarios []" in p for p in found)


@pytest.mark.parametrize(
    "phrase", ["A suggested order", "Suggestion", "We recommend this order", "Suggest"]
)
def test_a_suggestion_of_an_order_in_the_page_is_caught(phrase: str) -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    for name in (WORDS.name, TEMPLATE.name):
        changed = dict(words)
        changed[name] = words[name] + f'\n<th scope="col">{phrase}</th>\n'
        found = problems(spec_08, spec_09, page_test, sources, functions, changed)
        assert any(name in p and "no suggestion of an order" in p for p in found), (name, phrase, found)
    # Control: the stored order's own words are not a suggestion.
    assert not any("suggestion" in p for p in problems(spec_08, spec_09, page_test, sources, functions, words))


def test_the_runs_after_cell_drawn_with_no_check_that_an_order_is_stored_is_caught() -> None:
    """The planted template is the real one with the guard taken off the cell: a table with no order would draw a fifth
    cell under four headers (and, with the column's header, an empty column)."""
    spec_08, spec_09, page_test, sources, functions, words = planted()
    real_template = words[TEMPLATE.name]
    assert GUARDED_CELL.search(real_template)
    changed = dict(words)
    changed[TEMPLATE.name] = GUARDED_CELL.sub("<td>{{ row.runsAfter }}</td>", real_template)
    assert changed[TEMPLATE.name] != real_template
    found = problems(spec_08, spec_09, page_test, sources, functions, changed)
    assert any("draws the runs-after cell with no check that an order is stored" in p for p in found)


def test_a_function_row_that_is_not_built_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    for row in functions:
        if row["id"] == "studio-dataset-map":
            row["status"] = "planned"
    found = problems(spec_08, spec_09, page_test, sources, functions, words)
    assert any("studio-dataset-map is 'planned', not built" in p for p in found)


# ---------------------------------------------------------------------------- the gates read this page's files


@pytest.fixture
def tmp_core(tmp_path: Path) -> Path:
    """A `OspreyFlow_Core` holding the page's own two files at their real places, and nothing else."""
    core = tmp_path / "OspreyFlow_Core"
    for root in PAGES_COPY_ROOTS:
        (core / root).mkdir(parents=True, exist_ok=True)
    for source in (WORDS, TEMPLATE):
        target = core / source.relative_to(CORE)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(read(source), encoding="utf-8")
    return core


def _rel(path: Path, core: Path) -> str:
    return path.relative_to(core).as_posix()


#: Each gate, the violation it must find, written the way each of the page's two files writes a string.
PLANTS = {
    WORDS: {
        "ui_words": '\nexport const planted = "Review the target model";\n',
        "colour_drift": '\nexport const planted = "rgba(12, 34, 56, 0.5)";\n',
        "no_branches": "\nexport const branchNodes = () => [];\n",
    },
    TEMPLATE: {
        "ui_words": "\n<p>Review the target model</p>\n",
        "colour_drift": '\n<svg><path fill="#ff00aa" d="M0 0"/></svg>\n',
        "no_branches": "\n<li>Branch of {{ name }}</li>\n",
    },
}


def _plant(core: Path, source: Path, gate: str) -> Path:
    target = core / source.relative_to(CORE)
    target.write_text(read(target) + PLANTS[source][gate], encoding="utf-8")
    return target


def _words(
    core: Path, capsys: pytest.CaptureFixture[str], mp: pytest.MonkeyPatch
) -> tuple[int, str]:
    none = core / "none"
    mp.setattr(ui_words_check, "PAGES_ROOTS", tuple(core / r for r in PAGES_COPY_ROOTS))
    for name in ("DESIGN_PACKAGE", "SHARED_SRC"):
        mp.setattr(ui_words_check, name, none)
    code = ui_words_check.main()
    return code, capsys.readouterr().out


def _colour(
    core: Path, capsys: pytest.CaptureFixture[str], mp: pytest.MonkeyPatch
) -> tuple[int, str]:
    roots = tuple((core / r, frozenset()) for r in PAGES_COPY_ROOTS)
    mp.setattr(colour_drift_check, "SCANNED", roots)
    mp.setattr(colour_drift_check, "CORE", core)
    mp.setattr(colour_drift_check, "PAGES_ROOTS", tuple(core / r for r in PAGES_COPY_ROOTS))
    code = colour_drift_check.main()
    captured = capsys.readouterr()
    return code, captured.out + captured.err


@pytest.mark.parametrize("source", [WORDS, TEMPLATE], ids=lambda p: p.name)
def test_the_words_gate_reads_the_page_s_own_files(
    source: Path,
    tmp_core: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert source.is_file(), f"{source.name} is not written yet"
    assert _words(tmp_core, capsys, monkeypatch)[0] == 0
    target = _plant(tmp_core, source, "ui_words")
    code, out = _words(tmp_core, capsys, monkeypatch)
    assert code == 1, out
    assert f"{_rel(target, tmp_core)}:" in out, out


@pytest.mark.parametrize("source", [WORDS, TEMPLATE], ids=lambda p: p.name)
def test_the_colour_gate_reads_the_page_s_own_files(
    source: Path,
    tmp_core: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert source.is_file(), f"{source.name} is not written yet"
    assert _colour(tmp_core, capsys, monkeypatch)[0] == 0
    target = _plant(tmp_core, source, "colour_drift")
    code, out = _colour(tmp_core, capsys, monkeypatch)
    assert code == 1, out
    assert f"{_rel(target, tmp_core)}:" in out, out


@pytest.mark.parametrize("source", [WORDS, TEMPLATE], ids=lambda p: p.name)
def test_the_branches_gate_reads_the_page_s_own_files(source: Path, tmp_core: Path) -> None:
    assert source.is_file(), f"{source.name} is not written yet"

    def found() -> list[str]:
        files = no_branches_check.tree_files(tmp_core, no_branches_check.SCANNED)
        return [f[0] for f in no_branches_check.findings(files)]

    assert found() == []
    target = _plant(tmp_core, source, "no_branches")
    assert found() == [_rel(target, tmp_core)]


def test_the_design_detector_reads_the_page_s_template(
    tmp_core: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert TEMPLATE.is_file(), f"{TEMPLATE.name} is not written yet"
    roots = [tmp_core / r for r in PAGES_COPY_ROOTS]
    assert design_check.unexcused(design_check.detect(roots)) == []
    target = tmp_core / TEMPLATE.relative_to(CORE)
    target.write_text(
        read(target)
        + '\n<div class="card" style="border-left: 4px solid red; border-radius: 8px; padding: 8px 12px; '
        'background: var(--surface-raised)">A status</div>\n',
        encoding="utf-8",
    )
    found = design_check.unexcused(design_check.detect(roots))
    assert [(Path(f["file"]), f["antipattern"]) for f in found] == [(target, "side-tab")], found


def test_each_gate_reads_the_page_s_own_files() -> None:
    """The three roots the page's two files sit under are the roots the gates name (a gate that dropped one would
    read neither file)."""
    for source in (WORDS, TEMPLATE):
        root = next(r for r in PAGES_COPY_ROOTS if source.is_relative_to(CORE / r))
        assert root in {p.relative_to(CORE).as_posix() for p in ui_words_check.PAGES_ROOTS}
        assert root in {p.relative_to(CORE).as_posix() for p, _ in colour_drift_check.SCANNED}
        assert root in {Path(p).relative_to(CORE).as_posix() for p in design_check.SCANNED}
        assert root in no_branches_check.SCANNED


# ---------------------------------------------------------------------------- the GOV.UK tree (slice GS2)


def inputs() -> dict[str, list[str]]:
    """What the page's route check reads: the GOV.UK tree's route list."""
    return {"routes": tree_parity.govuk_tree_routes()}


def route_problems(data: dict[str, list[str]]) -> list[str]:
    """The page's own path is in the GOV.UK route list, once (it pins no other path: test_route_pins.py)."""
    n = data["routes"].count(PATH)
    return [] if n == 1 else [f"{PATH} is listed {n} times in tree-govuk/routes.yaml, not once"]


def test_the_page_s_own_route_is_listed_once() -> None:
    assert route_problems(inputs()) == []
    assert route_problems({"routes": [r for r in inputs()["routes"] if r != PATH]})
    assert route_problems({"routes": [*inputs()["routes"], PATH]})


def test_a_row_naming_another_test_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    changed = spec_08.replace("| `govuk/dataset-map.test.ts` | GOV.UK |", "| `dataset-map.test.ts` | GOV.UK |", 1)
    assert changed != spec_08
    assert any("names the page tests ['dataset-map.test.ts']" in p
               for p in problems(changed, spec_09, page_test, sources, functions, words))


def test_a_govuk_case_removed_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    default, mark, govuk = page_test.partition(GOVUK_MARK)
    changed = default + mark + re.sub(r'it\(\s*"DM17: ', 'it("dropped: ', govuk)
    assert changed != page_test
    assert any("DM17 names govuk/dataset-map.test.ts, which has no test titled DM17" in p
               for p in problems(spec_08, spec_09, changed, sources, functions, words))


def test_the_govuk_runs_after_cell_with_no_guard_is_caught() -> None:
    spec_08, spec_09, page_test, sources, functions, words = planted()
    changed = dict(words)
    changed[GOVUK_KEY] = GUARDED_CELL.sub('<td class="govuk-table__cell">{{ row.runsAfter }}</td>', words[GOVUK_KEY])
    assert changed[GOVUK_KEY] != words[GOVUK_KEY]
    assert any(f"{GOVUK_KEY} draws the runs-after cell" in p
               for p in problems(spec_08, spec_09, page_test, sources, functions, changed))


def test_the_govuk_walks_press_every_step() -> None:
    """Rule 13 (slice GS2): on the GOV.UK tree Tab reaches a tick box, Space ticks it and Enter on Save saves it, with
    scripts and without."""
    for path in GOVUK_WALKS:
        text = read(path)
        # The map's own GET form is its filter since batch 1 (slice 4); one dataset offers no switch (slice 14), and the switch with
        # two is the frame's walks' (GF2, GO2).
        for needle in ("withStudio(", "setTheOrder(", "refuseTheCycle(", "mapTabOrder(", '"Show the pipelines whose name holds"'):
            assert needle in text, f"{path.name} never says {needle!r}"
    assert "javaScriptEnabled: false" in read(GOVUK_WALKS[1])
    walk = read(PAGES / "test" / "govuk" / "studioDatasetMapWalk.ts")
    for needle in ('keyboard.press("Space")', 'keyboard.press("Enter")', '"button: Save the run order"'):
        assert needle in walk, needle
