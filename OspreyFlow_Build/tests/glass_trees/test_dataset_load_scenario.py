"""Scenario DL's page rows: Load this dataset on the GOV.UK tree (slice IS6b3; the owner's word of 29 November 2026; ADR-152 decision
12, "each rebuilt screen's acceptance scenario is written first"). No React screen loads a dataset as a whole, so the rows are
written from `spec/09_INGEST_STUDIO.md` section 1.2's whole-dataset load.

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario DL") holds DL35 to DL50, one row per behaviour of the page, each naming the words of
spec/09 it was read from and the test that proves it. This file holds the document, spec/09, the page's tests, the page's own
files and the `studio-dataset-map` row of `apps/pages/FUNCTIONS.yaml` in step:

* a page row with no test of its id, or a test of an id with no row -> `test_every_page_row_has_its_test_and_back`
* a row citing words spec/09 does not hold -> `test_every_row_cites_words_that_are_in_spec_09`
* spec/09 not saying the page's words (the heading, the button, the sentence, offered by right, the report's table, Check again
  and no refresh, Older loads) -> `test_spec_09_says_the_page_s_words`
* the FUNCTIONS row left without DL35 to DL50, or given a row of its own for the load -> `test_the_function_row_names_the_rows`
* "recipe", "job", "Load now" or a suggested order in the page's words or templates, or a count of what will run
  -> `test_the_page_s_words_say_pipeline_and_count_nothing`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants a violation in a
copy of the words held in memory; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, `OspreyFlow_Build/spec/09_INGEST_STUDIO.md`, and under `OspreyFlow_Core/apps/pages`:
`FUNCTIONS.yaml`, `test/govuk/dataset-load.test.ts`, `test/govuk/keyboard/studio-dataset-load.spec.ts`,
`test/govuk/scripts-off/studio-dataset-load.spec.ts`, `server/views/datasetLoadWords.ts`, `server/datasetLoad.ts`,
`tree-govuk/studio/dataset-load.njk` and `tree-govuk/studio/dataset-map.njk`.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
PAGES = ROOT / "OspreyFlow_Core" / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
SPEC_09 = BUILD / "spec" / "09_INGEST_STUDIO.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "dataset-load.test.ts"
WALKS = {
    "keyboard/studio-dataset-load.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "studio-dataset-load.spec.ts",
    "scripts-off/studio-dataset-load.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "studio-dataset-load.spec.ts",
}
WORDS = PAGES / "server" / "views" / "datasetLoadWords.ts"
MODULE = PAGES / "server" / "datasetLoad.ts"
TEMPLATES = [PAGES / "tree-govuk" / "studio" / "dataset-load.njk", PAGES / "tree-govuk" / "studio" / "dataset-map.njk"]
PAGE_IDS = [f"DL{n}" for n in range(35, 51)]

ROW = re.compile(r"^\| (DL\d+) \| (.*?) \| (.*?) \| `([^`]+)` \| (.*?) \|$", re.M)
CITE = re.compile(r'`spec/09_INGEST_STUDIO\.md` "(.+?)"')


def _rows(text: str) -> dict[str, tuple[str, str, str, str]]:
    return {m[1]: (m[2], m[3], m[4], m[5]) for m in ROW.finditer(text)}


def _flat(text: str) -> str:
    return " ".join(text.split())


# ------------------------------------------------------------------------------------------------ the rows and their tests


def row_problems(spec08: str, page_test: str, walks: dict[str, str]) -> list[str]:
    rows = _rows(spec08)
    problems = [f"{i} is not a row of Scenario DL" for i in PAGE_IDS if i not in rows]
    for i in PAGE_IDS:
        if i not in rows:
            continue
        _, _, test, tree = rows[i]
        if tree != "GOV.UK":
            problems.append(f"{i}'s tree is {tree}, not GOV.UK")
        source = page_test if test == "dataset-load.test.ts" else walks.get(test)
        if source is None:
            problems.append(f"{i} names {test}, which is not one of the page's tests")
        elif not re.search(rf"\({i}\)|\"{i}:|\({i},|, {i}\)", source):
            problems.append(f"{i} has no case in {test}")
    for i in set(re.findall(r'it\("(DL\d+):', page_test)) - set(PAGE_IDS):
        problems.append(f"{test_name()} tests {i}, which is not a page row")
    return problems


def test_name() -> str:
    return "dataset-load.test.ts"


def _real() -> tuple[str, str, dict[str, str]]:
    return SPEC_08.read_text(), PAGE_TEST.read_text(), {k: v.read_text() for k, v in WALKS.items()}


def test_every_page_row_has_its_test_and_back() -> None:
    assert row_problems(*_real()) == []


def test_a_row_without_its_test_is_caught() -> None:
    spec08, page_test, walks = _real()
    planted = page_test.replace('it("DL40:', 'it("DLx40:')
    assert row_problems(spec08, planted, walks) == ["DL40 has no case in dataset-load.test.ts"]


def test_a_missing_row_is_caught() -> None:
    spec08, page_test, walks = _real()
    planted = "\n".join(line for line in spec08.split("\n") if not line.startswith("| DL46 |"))
    assert row_problems(planted, page_test, walks) == ["DL46 is not a row of Scenario DL"]


def cite_problems(spec08: str, spec09: str) -> list[str]:
    rows, flat09 = _rows(spec08), _flat(spec09)
    problems = []
    for i in PAGE_IDS:
        cited = CITE.findall(rows.get(i, ("", "", "", ""))[1])
        if not cited:
            problems.append(f"{i} cites no words of spec/09")
        problems += [f"{i} cites {words!r}, which spec/09 does not hold" for words in cited if _flat(words) not in flat09]
    return problems


def test_every_row_cites_words_that_are_in_spec_09() -> None:
    assert cite_problems(SPEC_08.read_text(), SPEC_09.read_text()) == []


def test_a_citation_spec_09_does_not_hold_is_caught() -> None:
    spec09 = SPEC_09.read_text().replace("no automatic refresh", "an automatic refresh")
    assert cite_problems(SPEC_08.read_text(), spec09) == ["DL39 cites 'no automatic refresh', which spec/09 does not hold"]


# ------------------------------------------------------------------------------------------------ spec/09 and FUNCTIONS.yaml

SPEC_09_SAYS = [
    '"Load this dataset"',
    '"Load the dataset" (never "Load now"',
    "offered only to a person whose rights say they may run pipelines",
    "No count of what will run is drawn",
    'captioned "What ran" with the columns Pipeline, Version, Outcome and Counts',
    '"Check again" link to the same address and no automatic refresh',
    '"Older loads" only when the Conduit says there are more',
    "with `action=load`",
]


def test_spec_09_says_the_page_s_words() -> None:
    flat = _flat(SPEC_09.read_text())
    assert [said for said in SPEC_09_SAYS if _flat(said) not in flat] == []


def function_problems(doc: dict[str, object]) -> list[str]:
    rows = {row["id"]: row for row in doc["functions"]}  # type: ignore[index, union-attr]
    problems = []
    named = [s.strip() for s in str(rows["studio-dataset-map"].get("scenario", "")).split(",")]
    problems += [f"the studio-dataset-map row does not name {i}" for i in PAGE_IDS if i not in named]
    problems += [f"the load has a row of its own, {r}" for r in rows if "dataset-load" in str(r)]
    return problems


def test_the_function_row_names_the_rows() -> None:
    assert function_problems(yaml.safe_load(FUNCTIONS.read_text())) == []


def test_a_row_left_without_the_page_s_ids_is_caught() -> None:
    doc = yaml.safe_load(FUNCTIONS.read_text())
    for row in doc["functions"]:
        if row["id"] == "studio-dataset-map":
            row["scenario"] = ", ".join(s for s in row["scenario"].split(", ") if s != "DL44")
    assert function_problems(doc) == ["the studio-dataset-map row does not name DL44"]


# ------------------------------------------------------------------------------------------------ the page's words

BANNED = [
    (re.compile(r"\brecipes?\b", re.I), "recipe"),
    (re.compile(r"\bjobs?\b", re.I), "job"),
    (re.compile(r"load now", re.I), "Load now"),
    (re.compile(r"suggest", re.I), "a suggested order"),
    # A count of what a load will run, which the page cannot know (it cannot see what it cannot see; the Conduit decides). A
    # finished run's own counts, in the report's Counts column, are the Conduit's and are not this.
    (re.compile(r"\bwill run\b[^.\n]{0,20}\d|\d+\s+Pipelines?\s+(?:will|to)\s+run|\{\{[^}]*(?:will|to)_?run[^}]*\}\}", re.I),
     "a count of what will run"),
]


def _shown(text: str) -> str:
    """What a page could show: the strings of a TypeScript file and the text of a template, never its comments."""
    text = re.sub(r"/\*[\s\S]*?\*/|//[^\n]*|\{#[\s\S]*?#\}", " ", text)
    strings = re.findall(r'"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`', text)
    return " ".join(a or b for a, b in strings) if not text.lstrip().startswith(("{%", "<")) else text


def word_problems(files: dict[str, str]) -> list[str]:
    problems = []
    for name, text in files.items():
        shown = _shown(text)
        for pattern, what in BANNED:
            if pattern.search(shown):
                problems.append(f"{name} says {what}")
    return problems


def _page_files() -> dict[str, str]:
    return {p.name: p.read_text() for p in [WORDS, MODULE, *TEMPLATES]}


def test_the_page_s_words_say_pipeline_and_count_nothing() -> None:
    assert word_problems(_page_files()) == []
    assert '"Pipeline"' in WORDS.read_text() or "Pipeline" in WORDS.read_text()


@pytest.mark.parametrize(
    ("planted", "expected"),
    [
        ('button: "Load the dataset"', "Load now"),
        ('loadsLink: "Loads of this dataset"', "recipe"),
        ('empty: "This dataset has not been loaded as a whole yet."', "job"),
    ],
)
def test_a_banned_word_in_the_page_s_words_is_caught(planted: str, expected: str) -> None:
    files = _page_files()
    words = files[WORDS.name]
    assert planted in words, planted
    replacement = {
        "Load now": 'button: "Load now"',
        "recipe": 'loadsLink: "Loads of this recipe"',
        "job": 'empty: "No job has loaded this dataset."',
    }[expected]
    files[WORDS.name] = words.replace(planted, replacement)
    assert word_problems(files) == [f"datasetLoadWords.ts says {expected}"]


def test_a_count_of_what_will_run_on_the_map_is_caught() -> None:
    files = _page_files()
    template = files["dataset-map.njk"]
    anchor = "<p class=\"govuk-body\">{{ loadWords.sentence }}</p>"
    assert anchor in template
    files["dataset-map.njk"] = template.replace(anchor, anchor + "<p>{{ dm.load.will_run }} Pipelines will run.</p>")
    assert word_problems(files) == ["dataset-map.njk says a count of what will run"]
