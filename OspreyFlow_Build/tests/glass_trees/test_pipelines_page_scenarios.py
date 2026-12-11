"""Scenario PP: the Studio's Pipelines page as a server-rendered page of both trees, read-only (slice IS4a, IS4's first slice;
ADR-140 Amendment 22 items 1 and 2; ADR-152 decisions 6, 7, 12 and 13, "each rebuilt screen's acceptance scenario is written
first").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario PP") holds one row per behaviour. Each row names (a) what it was read from, by path
and by words that must be in that file today, and (b) the test that proves it, by id: the page test, or a keyboard case of a
tree's own folder (`CLAUDE.md` rule 13). `spec/09_INGEST_STUDIO.md` (section 1.4) says what the page shows. This file holds the
document, the two sections, the tests, the `studio-pipelines-place` row of `apps/pages/FUNCTIONS.yaml`, the GOV.UK tree's route
list, the page list and the page's own sources in step:

* a scenario with no test, or a test with no scenario -> `test_every_scenario_has_its_test_and_back`
* a row whose cited words are not in the file it cites -> `test_every_row_cites_words_that_are_in_the_source`
* the section of spec/09 that does not say the page is read-only, in both trees, drawn left to right with no graph library, and
  one refusal for a pipeline that is not there and one that may not be seen -> `test_spec_09_says_what_the_page_shows`
* the FUNCTIONS row left without its scenarios, or given a route while the function is not complete
  -> `test_the_function_row_names_the_scenarios`
* the page left out of the GOV.UK route list or listed twice, or a tree's page left out of the page list
  -> `test_each_tree_s_page_is_registered_and_routed`
* a keyboard or scripts-off case missing from a tree's folder, or one that uses a pointer
  -> `test_each_tree_has_its_keyboard_and_scripts_off_cases`
* a template or a server file that reads a step's settings, a template with a control that writes, or a graph library
  -> `test_the_page_s_sources_draw_kind_and_name_alone_and_write_nothing`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in
an in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, `OspreyFlow_Build/spec/09_INGEST_STUDIO.md`, each file a row of the scenario
cites (today `OspreyFlow_Build/spec/{00_ARCHITECTURE.md,02_GLASS_FRONTEND.md,06_DECISIONS.md,09_INGEST_STUDIO.md}`,
`OspreyFlow_Build/spec/ingest_studio_redesign/INGEST_STUDIO_REDESIGN_BRIEF_v2.md`, and under `OspreyFlow_Core`: `apps/workspace/src/ingest/dag/{PipelineCanvas.tsx,pipelineLayout.ts}`, `services/api/{app.py,studio_recipes.py}`,
`apps/pages/server/{plainName.ts,pages.ts}`, `apps/pages/server/views/{datasetMapWords.ts,studioWords.ts}`), and under
`OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`, `tree-govuk/{routes.yaml,pipelines.njk}`, (and until slice D4 `tree-default/studio/pipelines.njk`),
`server/{pipelines.ts,pageList.ts}`, `server/views/pipelinesWords.ts`, `test/default/pipelines.test.ts`,
`keyboard/studio-pipelines.spec.ts`, `test/govuk/keyboard/pipelines.spec.ts`, `test/govuk/scripts-off/pipelines.spec.ts`.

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

from tests import react_citation
from scripts import tree_parity

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
SPEC_09 = BUILD / "spec" / "09_INGEST_STUDIO.md"

FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_LIST = PAGES / "server" / "pageList.ts"

SECTION = "## Scenario PP"
SPEC_09_HEADING = "### 1.4 The Pipelines page"
ROW = "studio-pipelines-place"
ROUTE = "/studio/pipelines"
BOTH = "GOV.UK"  # the one tree since 0.7.5 (slice D4)

#: The tests a row may name, by the name it cites.
TESTS = {
    "govuk/pipelines.test.ts": PAGES / "test" / "govuk" / "pipelines.test.ts",
    "govuk/keyboard/pipelines.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "pipelines.spec.ts",
    "govuk/scripts-off/pipelines.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "pipelines.spec.ts",
}
TEMPLATES = {
    "tree-govuk/pipelines.njk": PAGES / "tree-govuk" / "pipelines.njk",
}
SERVER_FILES = {
    "server/pipelines.ts": PAGES / "server" / "pipelines.ts",
    "server/views/pipelinesWords.ts": PAGES / "server" / "views" / "pipelinesWords.ts",
}

ID = re.compile(r"^(PP|PPK|PPO)\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|'|`)((?:PP|PPK|PPO)\d+): """)

#: What each behaviour of the page is, by id, with the test that proves it and the tree it runs on.
BRIEF: dict[str, tuple[str, str, str]] = {
    "PP1": ("the list of the reader's pipelines for a dataset, no count", "govuk/pipelines.test.ts", BOTH),
    "PP2": ("a pipeline's steps in order, left to right, each with its kind and name", "govuk/pipelines.test.ts", BOTH),
    "PP3": ("the steps joined by a line for each join, and the same said in words", "govuk/pipelines.test.ts", BOTH),
    "PP4": ("the steps from the pipeline's own read, and no setting or governance of it", "govuk/pipelines.test.ts", BOTH),
    "PP5": ("a keyboard path to every step, and nothing needs a script", "govuk/pipelines.test.ts", BOTH),
    "PP6": ("read-only: no edit, test or deploy; the way to the workspace", "govuk/pipelines.test.ts", BOTH),
    "PP7": ("asked of the Conduit as the person, reads only", "govuk/pipelines.test.ts", BOTH),
    "PP8": ("no such pipeline and not allowed: the same words, status and page", "govuk/pipelines.test.ts", BOTH),
    "PP9": ("the list refused with no name or count of what is hidden", "govuk/pipelines.test.ts", BOTH),
    "PP10": ("a failed or unreadable read said, never drawn as empty", "govuk/pipelines.test.ts", BOTH),
    "PP11": ("no pipeline, and no steps, said in words", "govuk/pipelines.test.ts", BOTH),
    "PP12": ("an identifier that is not a plain name never sent on", "govuk/pipelines.test.ts", BOTH),
    "PP13": ("each tree serves it behind sign-in, GET alone, with a way to it", "govuk/pipelines.test.ts", BOTH),
    "PP14": ("every check red against a planted fault", "govuk/pipelines.test.ts", BOTH),
    "PPK2": ("the GOV.UK tree's keyboard walk to every step", "govuk/keyboard/pipelines.spec.ts", "GOV.UK"),
    "PPO2": ("the same with scripts switched off", "govuk/scripts-off/pipelines.spec.ts", "GOV.UK"),
}

#: A row that is a duty of the page with no counterpart in a source says so, with a reason; no other row may.
PAGE_ONLY = {"PP11", "PP14"}
NONE_PREFIX = "none:"

#: What spec/09's section must say, and the words it is looked for by.
SPEC_09_SAYS = (
    ("read-only", "that the page is read-only"),
    ("both trees", "that both trees have the page"),
    ("left to right", "that the steps are drawn left to right"),
    ("no graph library", "that the page draws no graph library"),
    ("the same words", "one refusal for no such pipeline and not allowed"),
    ("no drawer", "that the drawer is a later slice"),
    ("Edit pipelines", "the right that reads a pipeline"),
    ("Scenario PP", "the scenario that tests it"),
)

#: A template's control that writes or edits, and a graph library: none belongs on this page.
WRITES = re.compile(r"<(form|button|input|select|textarea)\b|\bcontenteditable\b|\bdraggable\b")
GRAPH_LIBRARY = re.compile(r"""["'](?:sigma|@sigma/[^"']+|graphology[^"']*)["']""")
#: A step's settings: the page reads a step's id, kind and label, never what it is configured with. A member, a key or a field
#: named `config` (the import of the server's own `./config.js`, its address settings, is none of those).
SETTINGS = re.compile(r"""\.config\b|\[["']config["']\]|\bconfig\??\s*:""")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def section_of(spec: str, heading: str, ends: tuple[str, ...]) -> str:
    start = spec.find(heading)
    if start < 0:
        return ""
    section = spec[start:]
    found = [at for end in ends if (at := section.find(end, len(heading))) >= 0]
    return section[: min(found)] if found else section


def scenario_section(spec_08: str) -> str:
    return section_of(spec_08, SECTION, ("\n## ",))


def rows_of(spec_08: str) -> dict[str, list[str]]:
    """Scenario PP's table rows by id, each as its five cells; `{}` when there is no such section."""
    out: dict[str, list[str]] = {}
    for line in scenario_section(spec_08).splitlines():
        cells = (
            [c.strip() for c in line.strip().strip("|").split(" | ")]
            if line.startswith("| PP")
            else []
        )
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    """`path` then its quoted words, for each path a source cell cites."""
    return [
        (path, re.findall(r'"([^"]+)"', words))
        for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)
    ]


def resolve(path: str) -> Path | None:
    """A cited path is written from `OspreyFlow_Core` (a product file) or from the specification's own folder."""
    for base in (CORE, BUILD):
        if (base / path).is_file():
            return base / path
    return None


def without_comments(name: str, body: str) -> str:
    if name.endswith(".njk"):
        return re.sub(r"\{#.*?#\}", "", body, flags=re.S)
    body = re.sub(r"/\*.*?\*/", "", body, flags=re.S)
    return "\n".join(line for line in body.splitlines() if not line.lstrip().startswith("//"))


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    spec_08 = read(SPEC_08)
    wanted = {path for cells in rows_of(spec_08).values() for path, _ in cited(cells[2])}
    return {
        "spec_08": spec_08,
        "spec_09": read(SPEC_09),
        "sources": {path: read(found) for path in wanted if (found := resolve(path)) is not None},
        "tests": {name: read(path) for name, path in TESTS.items()},
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_list": read(PAGE_LIST),
        "templates": {name: read(path) for name, path in TEMPLATES.items()},
        "server": {name: read(path) for name, path in SERVER_FILES.items()},
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(data["spec_08"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    found: list[str] = []
    for sid in BRIEF:
        if sid not in rows:
            found.append(f"spec/08 does not have {sid}: {BRIEF[sid][0]}")
    for sid, (_, behaviour, _, test, tree) in rows.items():
        if sid not in BRIEF:
            found.append(f"{sid} answers no line of the brief")
            continue
        _, wanted_test, wanted_tree = BRIEF[sid]
        if not behaviour:
            found.append(f"{sid} says nothing of the behaviour")
        if tree != wanted_tree:
            found.append(f"{sid} runs on {tree!r}, not on {wanted_tree!r}")
        name = test.strip("` ")
        if name != wanted_test:
            found.append(f"{sid} names the test {name!r}, not {wanted_test!r}")
        elif sid not in TITLE.findall(data["tests"][name]):
            found.append(f"{sid} names {name}, which has no test titled {sid}")
    for name, body in data["tests"].items():
        for sid in sorted(set(TITLE.findall(body))):
            if sid not in rows or rows[sid][3].strip("` ") != name:
                found.append(f"{name} has a test for {sid}, which spec/08 does not give it")
    if re.search(r"target\s+model", scenario_section(data["spec_08"]), re.IGNORECASE):
        found.append('Scenario PP says "target model": the screens say "domain model"')
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for sid, cells in rows_of(data["spec_08"]).items():
        source = cells[2]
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
    section = norm(section_of(data["spec_09"], SPEC_09_HEADING, ("\n## ", "\n### ")))
    if not section:
        return ["spec/09 has no section 1.4 on the Pipelines page"]
    return [
        f"spec/09 section 1.4 does not say {why} (looked for {need!r})"
        for need, why in SPEC_09_SAYS
        if need not in section
    ]


def function_problems(data: dict[str, Any]) -> list[str]:
    row = {r["id"]: r for r in data["functions"]}.get(ROW)
    if row is None:
        return [f"FUNCTIONS.yaml lacks the {ROW} row"]
    found: list[str] = []
    have = {part.strip() for part in row["scenario"].split(",") if part.strip()}
    # Slice IS4b's drawer is the same function's next part: Scenario PD's rows are this row's too
    # (`test_govuk_pipeline_drawer_scenario.py` holds them).
    drawer = {part for part in have if re.fullmatch(r"P[DE]\d+", part)}
    want = {"B13", *rows_of(data["spec_08"]), *drawer}
    if have != want:
        found.append(f"FUNCTIONS row {ROW} names scenarios {sorted(have)}, not {sorted(want)}")
    # Slice IS4e completed the function on the GOV.UK tree (the drawer, the editor, Test and Deploy): its route is the page's.
    if row["route"] != ROUTE:
        found.append(f"FUNCTIONS row {ROW} has the route {row['route']!r}, not the page's {ROUTE}: IS4e completed the function")
    # "built" is the Default tree's page (`test_functions_yaml.py`), whose editor is owed for 0.7.5.
    if row["status"] != "planned":
        found.append(f"FUNCTIONS row {ROW} is {row['status']!r}, not planned")
    if row["slice"] != "IS4":
        found.append(f"FUNCTIONS row {ROW}'s slice is {row['slice']!r}, not IS4")
    if "apps/pages/server/pipelines.ts" not in row["where"]:
        found.append(f"FUNCTIONS row {ROW}'s `where` does not name apps/pages/server/pipelines.ts")
    return found


def registration_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    # The page's own path is in the GOV.UK tree's route list, once (`apps/pages/test/govuk/help.test.ts`, HP9, holds the
    # list and the pages that name the tree in step).
    if data["routes"].count(ROUTE) != 1:
        found.append(f"the GOV.UK route list holds {ROUTE} {data['routes'].count(ROUTE)} times, not once")
    for name in ("studioPipelinesGovuk",):
        if not re.search(rf"^  {name},$", data["page_list"], re.M):
            found.append(f"pageList.ts does not list {name}")
    server = data["server"]["server/pipelines.ts"]
    if server.count(f'id: "{ROW}"') < 1 or f'"{ROUTE}"' not in server:
        found.append(f"server/pipelines.ts is not the page of the row {ROW} at {ROUTE}")
    if 'trees: ["govuk"]' not in server:
        found.append("server/pipelines.ts has no page for the GOV.UK tree")
    return found


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name, body in data["tests"].items():
        if not name.endswith(".spec.ts"):
            continue
        if not body:
            found.append(f"{name} is not a file: rule 13 asks for the keyboard cases in the tree's folder")
            continue
        code = without_comments(name, body)
        if "page.mouse" in code or ".click(" in code:
            found.append(f"{name} uses a pointer")
        # `focusThenEnter(` (test/govuk/focusThenEnter.ts) is the walks' one way to press Enter on an
        # element (item 3, R228): a spec that uses it presses a key as a literal press does.
        if "keyboard.press" not in code and "focusThenEnter(" not in code:
            found.append(f"{name} presses no key")
        if "pipeline-step" not in code and "Step 1" not in code:
            found.append(f"{name} reaches no step")
        if (name.endswith("scripts-off/pipelines.spec.ts") or name.startswith("keyboard/")) and (
            "javaScriptEnabled: false" not in code
        ):
            found.append(f"{name} never switches scripts off")
    return found


def source_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name, body in {**data["templates"], **data["server"]}.items():
        if not body:
            found.append(f"{name} is not a file")
            continue
        code = without_comments(name, body)
        if SETTINGS.search(code):
            found.append(f"{name} reads a step's settings (`config`): the page draws a step's kind and name alone")
        if GRAPH_LIBRARY.search(code):
            found.append(f"{name} imports a graph library: this page draws none")
        if name.endswith(".njk"):
            if WRITES.search(code):
                found.append(f"{name} has a control that writes or edits: the page is read-only")
            if re.search(r"\sstyle\s*=|<script\b", code):
                found.append(f"{name} has an inline style or a script")
            if re.search(r"\|\s*(safe|length)\b", code):
                found.append(f"{name} uses |safe or |length: words are escaped and the page states no count")
    return found


def problems(data: dict[str, Any]) -> list[str]:
    return [
        *scenario_problems(data),
        *citation_problems(data),
        *spec_09_problems(data),
        *function_problems(data),
        *registration_problems(data),
        *keyboard_problems(data),
        *source_problems(data),
    ]


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_there_is_a_scenario_pp_in_spec_08() -> None:
    assert SECTION in read(SPEC_08), "spec/08 has no Scenario PP for the Studio's Pipelines page"
    assert set(rows_of(read(SPEC_08))) == set(BRIEF)


def test_every_scenario_has_its_test_and_back() -> None:
    assert scenario_problems(inputs()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_spec_09_says_what_the_page_shows() -> None:
    assert spec_09_problems(inputs()) == []


def test_the_function_row_names_the_scenarios() -> None:
    assert function_problems(inputs()) == []


def test_each_tree_s_page_is_registered_and_routed() -> None:
    assert registration_problems(inputs()) == []


def test_each_tree_has_its_keyboard_and_scripts_off_cases() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_page_s_sources_draw_kind_and_name_alone_and_write_nothing() -> None:
    assert source_problems(inputs()) == []


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


# ---------------------------------------------------------------------------------------------------- planted faults


def planted(change: Any) -> list[str]:
    """The problems of the real inputs with one thing changed; the change must change something."""
    real = inputs()
    changed = copy.deepcopy(real)
    change(changed)
    assert changed != real, "the planted fault changed nothing"
    return problems(changed)


def _replace(key: str, name: str | None, old: str, new: str) -> Any:
    def change(data: dict[str, Any]) -> None:
        if name is None:
            data[key] = data[key].replace(old, new)
        else:
            data[key][name] = data[key][name].replace(old, new)

    return change


def _append(key: str, name: str, text: str) -> Any:
    def change(data: dict[str, Any]) -> None:
        data[key][name] += text

    return change


def _row(data: dict[str, Any]) -> dict[str, str]:
    return next(r for r in data["functions"] if r["id"] == ROW)


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        (
            lambda d: d.update(spec_08="\n".join(x for x in d["spec_08"].splitlines() if not x.startswith("| PP8 |"))),
            "spec/08 does not have PP8",
        ),
        (_replace("tests", "govuk/pipelines.test.ts", "`PP9: ", "`dropped: "), "PP9 names govuk/pipelines.test.ts, which has no test titled PP9"),
        (
            _append("tests", "govuk/pipelines.test.ts", '\nit("PP99: a case of no scenario", () => {});\n'),
            "has a test for PP99, which spec/08 does not give it",
        ),
        (
            _replace("sources", "apps/pages/server/plainName.ts", "would reach another real route", "might go astray"),
            "PP12 cites apps/pages/server/plainName.ts",
        ),
        (_replace("spec_09", None, "the same words", "other words"), "one refusal for no such pipeline"),
        (lambda d: _row(d).update(scenario="B13"), "names scenarios ['B13']"),
        (lambda d: _row(d).update(route=""), "not the page's /studio/pipelines"),
        (lambda d: d.update(routes=[p for p in d["routes"] if p != ROUTE]), "0 times, not once"),
        (lambda d: d.update(routes=[*d["routes"], ROUTE]), "2 times, not once"),
        (_replace("page_list", None, "  studioPipelinesGovuk,\n", ""), "pageList.ts does not list studioPipelinesGovuk"),
        (
            _append("tests", "govuk/keyboard/pipelines.spec.ts", '\nawait page.getByRole("link").click();\n'),
            "govuk/keyboard/pipelines.spec.ts uses a pointer",
        ),
        (
            _replace("tests", "govuk/scripts-off/pipelines.spec.ts", "javaScriptEnabled: false", "javaScriptEnabled: true"),
            "never switches scripts off",
        ),
        (
            _append("templates", "tree-govuk/pipelines.njk", "<p>{{ step.config.source_location }}</p>\n"),
            "tree-govuk/pipelines.njk reads a step's settings",
        ),
        (
            _append("templates", "tree-govuk/pipelines.njk", '<button type="button">Deploy</button>\n'),
            "has a control that writes or edits",
        ),
        (
            _append("server", "server/pipelines.ts", '\nimport Sigma from "sigma";\n'),
            "imports a graph library",
        ),
    ],
)
def test_each_planted_fault_is_caught(change: Any, expected: str) -> None:
    found = planted(change)
    assert any(expected in p for p in found), (expected, found)


@pytest.mark.parametrize("template", sorted(TEMPLATES))
@pytest.mark.parametrize(
    ("drawn", "planted_as"),
    [
        # A step's name is a person's own words: `|safe` would draw them unescaped.
        pytest.param("{{ step.name }}", "{{ step.name | safe }}", id="safe"),
        # The line above the list is where a count of the pipelines would be stated.
        pytest.param("{{ pv.caption }}", "{{ pv.caption }} ({{ pv.rows | length }})", id="length"),
    ],
)
def test_a_template_that_unescapes_words_or_states_a_count_is_caught(template: str, drawn: str, planted_as: str) -> None:
    """The real template with one filter added where it draws. The check's own line is the only problem found, so no other
    check can be what turns the plant red."""
    assert read(TEMPLATES[template]).count(drawn) == 1, f"{template} no longer draws {drawn} once"
    assert planted(_replace("templates", template, drawn, planted_as)) == [
        f"{template} uses |safe or |length: words are escaped and the page states no count"
    ]


def test_a_row_that_claims_no_source_where_it_may_not_is_caught() -> None:
    data = inputs()
    changed = re.sub(
        r"(\| PP8 \| [^\n]*?) \| [^|\n]* \| `govuk/pipelines\.test\.ts` \|",
        r"\1 | none: this cites nothing at all, for no good reason at all | `pipelines.test.ts` |",
        data["spec_08"],
    )
    assert changed != data["spec_08"]
    data["spec_08"] = changed
    assert any("PP8 claims no source" in p for p in problems(data))
