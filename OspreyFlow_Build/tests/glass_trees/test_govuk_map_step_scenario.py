"""Scenario MF: the Map step's bindings by form on the GOV.UK tree, and its drawn row template (slices IS4m1a, IS4m1b and IS4m2a; ADR-140 Amendment 23; ADR-152 decision 12,
"each rebuilt screen's acceptance scenario is written first").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario MF") holds one row per behaviour, and `spec/09_INGEST_STUDIO.md` section 1.5 says
what the Map step is in the editor. This file holds them, the tests, the `studio-map-step` row of `apps/pages/FUNCTIONS.yaml` and
the Map step's template in step:

* a scenario with no test, or a test with no scenario -> `test_every_scenario_has_its_test_and_back`
* a row whose cited words are not in the file it cites -> `test_every_row_cites_words_that_are_in_the_source`
* section 1.5 not saying what the Map step is -> `test_spec_09_says_what_the_map_step_is`
* the FUNCTIONS row without Scenario MF, or given a route while the drawn template is to come -> `test_the_function_row_names_mf`
* a keyboard or scripts-off case missing, or one that uses a pointer -> `test_the_keyboard_and_scripts_off_cases`
* a script, a style, a handler, a text field a transform could be typed into, or `|safe` in the template ->
  `test_the_map_template_takes_no_expression`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only and plants every fault in an in-memory
copy of what it read: `OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS.md,09_INGEST_STUDIO.md,00_ARCHITECTURE.md,
02_GLASS_FRONTEND.md}`; under `OspreyFlow_Core`: `packages/schemas/{ingest.py,profile.py}`, `services/ingest/recipe_rules.py`,
`services/api/app.py`, `apps/pages/PARITY_EXCEPTIONS.yaml`, `apps/pages/FUNCTIONS.yaml`,
`apps/pages/tree-govuk/studio/map-step.njk`, `apps/pages/test/govuk/{map-step.test.ts,mapStepWalk.ts}`,
`packages/glass-shared/src/ingest/suggestMapping.test.ts`, `services/ingest/profiler.py`, `services/api/studio_map.py`,
`apps/pages/test/govuk/{keyboard,scripts-off}/map-step.spec.ts`.
"""

from __future__ import annotations

import copy
import re
from pathlib import Path
from typing import Any

import pytest
import yaml

from tests import react_citation

BUILD = Path(__file__).resolve().parents[2]
CORE = BUILD.parent / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
SPEC_09 = BUILD / "spec" / "09_INGEST_STUDIO.md"
ROW = "studio-map-step"
SECTION = "## Scenario MF"
TESTS = {
    "map-step.test.ts": PAGES / "test" / "govuk" / "map-step.test.ts",
    "suggestMapping.test.ts": CORE / "packages" / "glass-shared" / "src" / "ingest" / "suggestMapping.test.ts",
    "map-template.test.ts": PAGES / "test" / "govuk" / "map-template.test.ts",
    "govuk/keyboard/map-step.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "map-step.spec.ts",
    "govuk/scripts-off/map-step.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "map-step.spec.ts",
}
WALK = PAGES / "test" / "govuk" / "mapStepWalk.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "map-step.njk"
#: IS4m1a's rows, and IS4m1b's (MF8, MF10 to MF12); IS4m2a and IS4m2b add theirs, each with its own entries here.
BRIEF: dict[str, str] = {
    **{f"MF{n}": "map-step.test.ts" for n in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16)},
    "MF11": "suggestMapping.test.ts",
    "MF17": "govuk/keyboard/map-step.spec.ts",
    "MF18": "govuk/scripts-off/map-step.spec.ts",
    # The drawn row template (slice IS4m2a).
    **{f"MF{n}": "map-template.test.ts" for n in (19, 20, 21, 22, 23, 24, 25)},
    "MF26": "govuk/keyboard/map-step.spec.ts",
    "MF27": "govuk/scripts-off/map-step.spec.ts",
    # Binding by drag and by keyboard (slice IS4m2b).
    **{f"MF{n}": "map-template.test.ts" for n in (28, 29, 30, 31, 32, 33, 34, 35)},
    "MF36": "govuk/keyboard/map-step.spec.ts",
    "MF37": "govuk/scripts-off/map-step.spec.ts",
}
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|'|`)(MF\d+)[:,]""")
SPEC_09_SAYS = (
    "The Map step, by form",
    "as built, IS4m1a",
    "never an expression",
    "the adapter first",
    "only a column chosen there is saved",
    "Scenario MF",
    "The suggested mapping, by form",
    "as built, IS4m1b",
    "Use this suggestion",
    "never stored",
    "no accept all",
    "The row template, drawn",
    "as built, IS4m2a",
    "The drawing needs scripts; the forms below do the same job.",
    "Binding by drag, and by keyboard",
    "as built, IS4m2b",
    "/studio/pipelines/map",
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
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")] if line.startswith("| MF") else []
        if len(cells) == 5 and re.match(r"^MF\d+$", cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(p, re.findall(r'"((?:[^"\\]|\\.)+)"', w)) for p, w in re.findall(r'`([^`]+)`((?:\s*;?\s*"(?:[^"\\]|\\.)+")*)', cell)]


def resolve(path: str) -> Path | None:
    for base in (CORE, BUILD):
        if (base / path).is_file():
            return base / path
    return None


def without_comments(body: str) -> str:
    body = re.sub(r"/\*.*?\*/|\{#.*?#\}", "", body, flags=re.DOTALL)
    return "\n".join(line for line in body.splitlines() if not line.lstrip().startswith("//"))


def inputs() -> dict[str, Any]:
    spec_08 = read(SPEC_08)
    wanted = {p for cells in rows_of(spec_08).values() for p, _ in cited(cells[2])}
    return {
        "spec_08": spec_08,
        "spec_09": read(SPEC_09),
        "sources": {p: read(found) for p in wanted if (found := resolve(p)) is not None},
        "tests": {name: read(path) for name, path in TESTS.items()},
        "walk": read(WALK),
        "functions": yaml.safe_load(read(PAGES / "FUNCTIONS.yaml"))["functions"],
        "template": read(TEMPLATE),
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
        elif sid not in TITLE.findall(data["tests"][name]):
            found.append(f"{sid} names {name}, which has no test titled {sid}")
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for sid, cells in rows_of(data["spec_08"]).items():
        for path, quoted in cited(cells[2]):
            if react_citation.withdrawn(path):
                continue
            text = data["sources"].get(path)
            if text is None:
                found.append(f"{sid} cites {path}, which is not a file this test reads")
                continue
            for phrase in quoted:
                if norm(phrase.replace('\\"', '"')) not in norm(text):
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
    # The Map step is complete on the GOV.UK tree now its template is drawn and bound by drag (IS4m2a, IS4m2b): its own route,
    # which no other row gives. It stays planned: the Default tree's twin is owed for 0.7.5.
    if row["route"] != "/studio/pipelines/map" or row["status"] != "planned":
        found.append(f"FUNCTIONS row {ROW} does not give the route /studio/pipelines/map as planned")
    if any(r["id"] != ROW and r.get("route") == row["route"] for r in data["functions"]):
        found.append(f"FUNCTIONS row {ROW} shares its route")
    if "apps/pages/server/mapStep.ts" not in row["where"]:
        found.append(f"FUNCTIONS row {ROW}'s `where` does not name apps/pages/server/mapStep.ts")
    return found


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name in ("govuk/keyboard/map-step.spec.ts", "govuk/scripts-off/map-step.spec.ts"):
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
    return found


def template_problems(data: dict[str, Any]) -> list[str]:
    body = without_comments(data["template"])
    if not body:
        return ["the Map step's template is not a file"]
    found: list[str] = []
    if re.search(r"<script\b|\son[a-z]+\s*=|\sstyle\s*=", body):
        found.append("the Map step's template has a script, a handler or a style attribute")
    # Rule 8: a transform, an adapter, a part or a column is chosen from a list, never typed.
    for m in re.finditer(r"<(input|textarea)\b[^>]*>", body):
        if 'type="hidden"' in m.group(0):
            continue
        name = re.search(r'name="([^"]+)"', m.group(0))
        if name and re.match(r"m_(adapter|transform|part|col\d*|expression|time_column)", name.group(1)):
            found.append(f"the Map step's template lets {name.group(1)} be typed: rule 8 offers it as a choice")
    if "|safe" in body.replace(" ", ""):
        found.append("the Map step's template uses |safe")
    if re.search(r"accept all|use all|all (the )?suggestions", body, re.IGNORECASE) or "suggestall" in body:
        found.append("the Map step's template has a control that accepts every suggestion: each is the person's, one at a time")
    return found


def problems(data: dict[str, Any]) -> list[str]:
    return [*scenario_problems(data), *citation_problems(data), *spec_09_problems(data), *function_problems(data), *keyboard_problems(data), *template_problems(data)]


def test_every_scenario_has_its_test_and_back() -> None:
    assert scenario_problems(inputs()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_spec_09_says_what_the_map_step_is() -> None:
    assert spec_09_problems(inputs()) == []


def test_the_function_row_names_mf() -> None:
    assert function_problems(inputs()) == []


def test_the_keyboard_and_scripts_off_cases() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_map_template_takes_no_expression() -> None:
    assert template_problems(inputs()) == []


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
        (lambda d: d.update(spec_08="\n".join(x for x in d["spec_08"].splitlines() if not x.startswith("| MF4 |"))), "spec/08 does not have MF4"),
        (_sub("tests", "map-step.test.ts", '"MF5: ', '"dropped: '), "MF5 names map-step.test.ts, which has no test titled MF5"),
        (_sub("spec_09", None, "never an expression", "an expression where needed"), "does not say 'never an expression'"),
        (lambda d: d.update(template=d["template"] + '<input class="govuk-input" name="m_transform" type="text">\n'), "lets m_transform be typed"),
        (lambda d: d.update(template=d["template"] + '<script>bind()</script>\n'), "has a script"),
        (lambda d: d.update(template=d["template"] + '<button name="action" value="suggestall">Accept all</button>\n'), "accepts every suggestion"),
        (_sub("tests", "govuk/scripts-off/map-step.spec.ts", "javaScriptEnabled: false", "javaScriptEnabled: true"), "never switches scripts off"),
        (lambda d: next(r for r in d["functions"] if r["id"] == ROW).update(route=""), "does not give the route /studio/pipelines/map"),
        (lambda d: next(r for r in d["functions"] if r["id"] == ROW).update(route="/studio/pipelines"), "shares its route"),
    ],
)
def test_each_planted_fault_is_caught(change: Any, expected: str) -> None:
    real = inputs()
    changed = copy.deepcopy(real)
    change(changed)
    assert changed != real
    found = problems(changed)
    assert any(expected in p for p in found), (expected, found)
