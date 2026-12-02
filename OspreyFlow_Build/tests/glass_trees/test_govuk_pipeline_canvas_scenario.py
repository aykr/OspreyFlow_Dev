"""Scenario PC: the pipeline canvas drawn by the server on the GOV.UK tree, and its editing (slices IS4g1, IS4g2a, IS4g2b and IS4g2c; ADR-140 Amendment 23 points 1, 2 and 9;
ADR-152 decision 12, "each rebuilt screen's acceptance scenario is written first").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario PC") holds one row per behaviour, and `spec/09_INGEST_STUDIO.md` section 1.5 says
what the canvas is. This file holds them, the tests, the `studio-pipeline-canvas` row of `apps/pages/FUNCTIONS.yaml`, the ported
layout and the canvas's template in step:

* a scenario with no test, or a test with no scenario -> `test_every_scenario_has_its_test_and_back`
* a row whose cited words are not in the file it cites -> `test_every_row_cites_words_that_are_in_the_source`
* section 1.5 not saying what the canvas is -> `test_spec_09_says_what_the_canvas_is`
* the FUNCTIONS row without Scenario PC, or without its own route, unique and in the tree's route list (IS4g2c)
  -> `test_the_function_row_names_pc`
* a case of React's layout tests dropped from the port (PC13) -> `test_pc13_the_port_runs_react_s_layout_cases`
* a keyboard or scripts-off case missing, or one that uses a pointer -> `test_the_keyboard_and_scripts_off_cases`
* a script, an inline style, a handler, a colour or a tab stop in the canvas's template -> `test_the_canvas_template_is_inert`
* the editing module sending a request of its own, writing markup from a string, or holding words of its own
  -> `test_the_editing_module_only_submits_the_forms` (IS4g2a)

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only and plants every fault in an in-memory
copy of what it read. The files: `OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS.md,09_INGEST_STUDIO.md,00_ARCHITECTURE.md,
02_GLASS_FRONTEND.md,06_DECISIONS.md}`; under `OspreyFlow_Core`: `apps/workspace/src/ingest/dag/{pipelineLayout.ts,
PipelineCanvas.tsx,PipelineCanvas.test.tsx}`, `services/api/app.py`, `apps/pages/PARITY_EXCEPTIONS.yaml`,
`packages/glass-shared/src/ingest/pipelineLayout.test.ts`, `apps/pages/FUNCTIONS.yaml`,
`apps/pages/tree-govuk/studio/pipeline-canvas.njk`, `apps/pages/modules/pipeline-canvas.ts`,
`apps/pages/test/govuk/{pipeline-canvas.test.ts,pipeline-canvas-edit.test.ts,pipelineCanvasWalk.ts}`,
`apps/pages/test/govuk/{keyboard,scripts-off}/pipeline-canvas.spec.ts`.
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
CORE = BUILD.parent / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
SPEC_09 = BUILD / "spec" / "09_INGEST_STUDIO.md"
ROW = "studio-pipeline-canvas"
#: The canvas's own route (IS4g2c): the Pipelines page's is `studio-pipelines-place`'s, and two rows may not share one.
CANVAS_ROUTE = "/studio/pipelines/canvas"
SECTION = "## Scenario PC"
TESTS = {
    "pipeline-canvas.test.ts": PAGES / "test" / "govuk" / "pipeline-canvas.test.ts",
    "pipeline-canvas-edit.test.ts": PAGES / "test" / "govuk" / "pipeline-canvas-edit.test.ts",
    "pipelineLayout.test.ts": CORE / "packages" / "glass-shared" / "src" / "ingest" / "pipelineLayout.test.ts",
    "govuk/keyboard/pipeline-canvas.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "pipeline-canvas.spec.ts",
    "govuk/scripts-off/pipeline-canvas.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "pipeline-canvas.spec.ts",
}
WALK = PAGES / "test" / "govuk" / "pipelineCanvasWalk.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "pipeline-canvas.njk"
MODULE = PAGES / "modules" / "pipeline-canvas.ts"
REACT_LAYOUT_TESTS = react_record.path("src/ingest/dag/PipelineCanvas.test.tsx")
BRIEF: dict[str, str] = {
    **{f"PC{n}": "pipeline-canvas.test.ts" for n in range(1, 11)},
    "PC11": "govuk/keyboard/pipeline-canvas.spec.ts",
    "PC12": "govuk/scripts-off/pipeline-canvas.spec.ts",
    "PC13": "pipelineLayout.test.ts",
    **{f"PC{n}": "pipeline-canvas-edit.test.ts" for n in (14, 15, 16, 17, 18, 19, 20, 21, 24)},
    "PC22": "govuk/keyboard/pipeline-canvas.spec.ts",
    "PC23": "govuk/scripts-off/pipeline-canvas.spec.ts",
    **{f"PC{n}": "pipeline-canvas-edit.test.ts" for n in range(25, 33)},
    "PC33": "govuk/keyboard/pipeline-canvas.spec.ts",
    "PC34": "govuk/scripts-off/pipeline-canvas.spec.ts",
    **{f"PC{n}": "pipeline-canvas-edit.test.ts" for n in range(35, 43)},
    "PC43": "govuk/keyboard/pipeline-canvas.spec.ts",
    "PC44": "govuk/scripts-off/pipeline-canvas.spec.ts",
}
#: Rows proved by a case whose title is not the row's id: several rows one case (PC8 and PC10), or a ported file.
UNTITLED = {"PC8", "PC10", "PC13"}
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|'|`)(PC\d+)[:,]""")
SPEC_09_SAYS = (
    "The canvas, drawn by the server",
    "as built, IS4g1",
    "folds out",
    "adds no tab stop",
    "never a part of it",
    "Scenario PC",
    "Editing on the canvas",
    "as built, IS4g2a",
    "The module sends no request of its own",
    "never a box the person did not name",
    "The dots",
    "as built, IS4g2b",
    "Press one dot, then the other",
    "never a side guessed",
    "Items and links on the canvas",
    "as built, IS4g2c",
    "none is taken for them",
    "/studio/pipelines/canvas",
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def rows_of(spec_08: str) -> dict[str, list[str]]:
    start = spec_08.find(SECTION)
    if start < 0:
        return {}
    end = spec_08.find("\n## ", start + len(SECTION))
    out: dict[str, list[str]] = {}
    for line in spec_08[start : end if end >= 0 else len(spec_08)].splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")] if line.startswith("| PC") else []
        if len(cells) == 5 and re.match(r"^PC\d+$", cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(p, re.findall(r'"([^"]+)"', w)) for p, w in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)]


def resolve(path: str) -> Path | None:
    for base in (CORE, BUILD):
        if (base / path).is_file():
            return base / path
    return react_record.find(path)


def without_comments(body: str) -> str:
    body = re.sub(r"/\*.*?\*/|\{#.*?#\}", "", body, flags=re.DOTALL)
    return "\n".join(line for line in body.splitlines() if not line.lstrip().startswith("//"))


def case_titles(body: str) -> set[str]:
    return {a or b for a, b in re.findall(r"""\bit\(\s*"([^"]+)"|\bit\(\s*'([^']+)'""", body)}


def inputs() -> dict[str, Any]:
    spec_08 = read(SPEC_08)
    wanted = {p for cells in rows_of(spec_08).values() for p, _ in cited(cells[2])}
    return {
        "spec_08": spec_08,
        "spec_09": read(SPEC_09),
        "sources": {p: read(found) for p in wanted if (found := resolve(p)) is not None},
        "tests": {name: read(path) for name, path in TESTS.items()},
        "walk": read(WALK),
        "react": read(REACT_LAYOUT_TESTS),
        "functions": yaml.safe_load(read(PAGES / "FUNCTIONS.yaml"))["functions"],
        "template": read(TEMPLATE),
        "routes": read(PAGES / "tree-govuk" / "routes.yaml"),
        "module": read(MODULE),
    }


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(data["spec_08"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section"]
    found = [f"spec/08 does not have {sid}" for sid in BRIEF if sid not in rows]
    for sid, (_, behaviour, _, test, tree) in rows.items():
        if sid not in BRIEF:
            found.append(f"{sid} answers no line of the brief")
            continue
        name = test.strip("` ")
        if name != BRIEF[sid] or tree != "GOV.UK" or not behaviour:
            found.append(f"{sid} names {name!r} on {tree!r}, not {BRIEF[sid]!r} on GOV.UK")
        elif sid not in UNTITLED and sid not in TITLE.findall(data["tests"][name]):
            found.append(f"{sid} names {name}, which has no test titled {sid}")
    if "PC8, PC10:" not in data["tests"]["pipeline-canvas.test.ts"]:
        found.append("PC8 and PC10 have no case of their own in pipeline-canvas.test.ts")
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for sid, cells in rows_of(data["spec_08"]).items():
        for path, quoted in cited(cells[2]):
            text = data["sources"].get(path)
            if text is None:
                found.append(f"{sid} cites {path}, which is not a file this test reads")
                continue
            for phrase in quoted:
                if norm(phrase) not in norm(text):
                    found.append(f"{sid} cites {path} for {phrase!r}, which is not in it today")
    return found


def spec_09_problems(data: dict[str, Any]) -> list[str]:
    start = data["spec_09"].find("### 1.5 The pipeline editor")
    section = norm(data["spec_09"][start : data["spec_09"].find("\n## ", start)]) if start >= 0 else ""
    return [f"spec/09 section 1.5 does not say {need!r}" for need in SPEC_09_SAYS if norm(need) not in section]


def function_problems(data: dict[str, Any]) -> list[str]:
    row = {r["id"]: r for r in data["functions"]}.get(ROW)
    if row is None:
        return [f"FUNCTIONS.yaml lacks the {ROW} row"]
    have = {p.strip() for p in row["scenario"].split(",")}
    found = [f"FUNCTIONS row {ROW} does not name {sid}" for sid in sorted(rows_of(data["spec_08"])) if sid not in have]
    # The canvas is complete on the GOV.UK tree now it is edited by gesture (IS4g2a to IS4g2c): it has a route of its own, which
    # no other row gives, and the tree lists it. It stays `planned`: the Default tree's twin is owed for 0.7.5.
    if row["route"] != CANVAS_ROUTE or row["status"] != "planned":
        found.append(f"FUNCTIONS row {ROW} does not give the route {CANVAS_ROUTE} as planned")
    sharing = [r["id"] for r in data["functions"] if r["id"] != ROW and r.get("route") == row["route"] and row["route"] != ""]
    if sharing:
        found.append(f"FUNCTIONS row {ROW} shares its route with {', '.join(sharing)}")
    if f"  - {CANVAS_ROUTE}\n" not in data["routes"]:
        found.append(f"tree-govuk/routes.yaml does not list {CANVAS_ROUTE}")
    if "apps/pages/server/views/pipelineCanvasWords.ts" not in row["where"]:
        found.append(f"FUNCTIONS row {ROW}'s `where` does not name pipelineCanvasWords.ts")
    return found


def port_problems(data: dict[str, Any]) -> list[str]:
    block = re.search(r'describe\("pipelineLayout", \(\) => \{(.*?)\n\}\);', data["react"], re.DOTALL)
    react = case_titles(block.group(1)) if block else set()
    ported = case_titles(data["tests"]["pipelineLayout.test.ts"])
    found = [f"React's layout case {t!r} is not in the port's tests" for t in sorted(react - ported)]
    return found or ([] if react else ["React's layout cases were not read"])


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name in ("govuk/keyboard/pipeline-canvas.spec.ts", "govuk/scripts-off/pipeline-canvas.spec.ts"):
        body = data["tests"][name]
        if not body:
            found.append(f"{name} is not a file: rule 13 asks for the keyboard cases in the tree's folder")
            continue
        code = without_comments(body + "\n" + data["walk"])
        if "page.mouse" in code or ".click(" in code or ".tap(" in code:
            found.append(f"{name} uses a pointer")
        if "keyboard.press" not in code:
            found.append(f"{name} presses no key")
        if name.startswith("govuk/scripts-off/") and "javaScriptEnabled: false" not in code:
            found.append(f"{name} never switches scripts off")
    if "await tabOrder(page)" not in without_comments(data["walk"]):
        found.append("the canvas walk never reads the tab order: the drawing could add stops unseen")
    return found


def template_problems(data: dict[str, Any]) -> list[str]:
    body = without_comments(data["template"])
    if not body:
        return ["the canvas's template is not a file"]
    found: list[str] = []
    if re.search(r"<script\b|\son[a-z]+\s*=|\sstyle\s*=", body):
        found.append("the canvas's template has a script, a handler or a style attribute")
    if re.search(r'\b(fill|stroke)="(?!none|currentColor)', body) or re.search(r"#[0-9a-fA-F]{3,6}\b", body):
        found.append("the canvas's template sets a colour: colours are the stylesheet's tokens")
    links = re.findall(r"<a\b[^>]*>", body)
    if not links or any('tabindex="-1"' not in a for a in links):
        found.append("a box of the drawing is a tab stop: the list beside it is the keyboard's way")
    if "|safe" in body.replace(" ", ""):
        found.append("the canvas's template uses |safe")
    return found


#: What the editing module must never hold: a request of its own, markup made from a string, or a word of the page's own (its words
#: are the server's, read from the figure's data).
MODULE_REFUSES = {
    "fetch(": "a request of its own (fetch)",
    "XMLHttpRequest": "a request of its own (XMLHttpRequest)",
    "sendBeacon": "a request of its own (sendBeacon)",
    "WebSocket": "a request of its own (WebSocket)",
    "EventSource": "a request of its own (EventSource)",
    ".submit()": "a form sent without its button (submit)",
    "innerHTML": "markup made from a string (innerHTML)",
    "insertAdjacentHTML": "markup made from a string (insertAdjacentHTML)",
}


def module_problems(data: dict[str, Any]) -> list[str]:
    body = without_comments(data["module"])
    if not body:
        return ["the editing module is not a file"]
    found = [f"the editing module holds {why}" for needle, why in MODULE_REFUSES.items() if needle in body]
    if "requestSubmit(" not in body:
        found.append("the editing module never submits a form as its button would")
    # Its words are the server's: a sentence written in the module (a capital, words, a full stop or a colon) is its own.
    for said in re.findall(r'"([A-Z][a-z]+(?: [a-z]+){2,}[^"]*)"', body):
        found.append(f"the editing module says words of its own: {said!r}")
    return found


def problems(data: dict[str, Any]) -> list[str]:
    return [
        *module_problems(data),
        *scenario_problems(data),
        *citation_problems(data),
        *spec_09_problems(data),
        *function_problems(data),
        *port_problems(data),
        *keyboard_problems(data),
        *template_problems(data),
    ]


def test_every_scenario_has_its_test_and_back() -> None:
    assert scenario_problems(inputs()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_spec_09_says_what_the_canvas_is() -> None:
    assert spec_09_problems(inputs()) == []


def test_the_function_row_names_pc() -> None:
    assert function_problems(inputs()) == []


def test_pc13_the_port_runs_react_s_layout_cases() -> None:
    assert port_problems(inputs()) == []


def test_the_keyboard_and_scripts_off_cases() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_canvas_template_is_inert() -> None:
    assert template_problems(inputs()) == []


def test_the_editing_module_only_submits_the_forms() -> None:
    assert module_problems(inputs()) == []


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


def _sub(key: str, name: str | None, old: str, new: str) -> Any:
    def change(data: dict[str, Any]) -> None:
        target = data[key] if name is None else data[key][name]
        assert old in target, old
        if name is None:
            data[key] = target.replace(old, new)
        else:
            data[key][name] = target.replace(old, new)

    return change


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        (lambda d: d.update(spec_08="\n".join(x for x in d["spec_08"].splitlines() if not x.startswith("| PC7 |"))), "spec/08 does not have PC7"),
        (_sub("tests", "pipeline-canvas.test.ts", '"PC4: ', '"dropped: '), "PC4 names pipeline-canvas.test.ts, which has no test titled PC4"),
        (_sub("tests", "pipelineLayout.test.ts", 'it("gives parallel branches their own rows in one column"', 'it("renamed"'), "is not in the port's tests"),
        (_sub("spec_09", None, "adds no tab stop", "adds a tab stop or two"), "does not say 'adds no tab stop'"),
        (_sub("template", None, 'tabindex="-1">', ">"), "is a tab stop"),
        (_sub("template", None, '<rect x="', '<rect fill="#ff0000" x="'), "sets a colour"),
        (lambda d: d.update(template=d["template"] + '<script>draw()</script>\n'), "has a script"),
        (_sub("walk", None, "tabOrder(page)", "page.title()"), "never reads the tab order"),
        (_sub("tests", "govuk/scripts-off/pipeline-canvas.spec.ts", "javaScriptEnabled: false", "javaScriptEnabled: true"), "never switches scripts off"),
        (lambda d: next(r for r in d["functions"] if r["id"] == ROW).update(route="/studio/pipelines"), "shares its route with studio-pipelines-place"),
        (lambda d: next(r for r in d["functions"] if r["id"] == ROW).update(route=""), "does not give the route /studio/pipelines/canvas"),
        (_sub("routes", None, "  - /studio/pipelines/canvas\n", ""), "does not list /studio/pipelines/canvas"),
        (_sub("module", None, "    addForm.requestSubmit(addButton);", '    void fetch("/studio/pipelines");'), "a request of its own (fetch)"),
        (_sub("module", None, "  says.className", '  says.innerHTML = "<b></b>";\n  says.className'), "markup made from a string"),
        (_sub("module", None, "words.palette;", '"Add something to the pipeline";'), "says words of its own"),
        (_sub("spec_09", None, "never a box the person did not name", "a box near it"), "does not say 'never a box the person did not name'"),
        (lambda d: d.update(spec_08="\n".join(x for x in d["spec_08"].splitlines() if not x.startswith("| PC22 |"))), "spec/08 does not have PC22"),
        (_sub("tests", "pipeline-canvas-edit.test.ts", '"PC30: ', '"dropped: '), "PC30 names pipeline-canvas-edit.test.ts, which has no test titled PC30"),
        (_sub("spec_09", None, "never a side guessed", "a side guessed when none is given"), "does not say 'never a side guessed'"),
    ],
)
def test_each_planted_fault_is_caught(change: Any, expected: str) -> None:
    real = inputs()
    changed = copy.deepcopy(real)
    change(changed)
    assert changed != real
    found = problems(changed)
    assert any(expected in p for p in found), (expected, found)
