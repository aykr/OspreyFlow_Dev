"""Scenario PE: editing a pipeline by form on the GOV.UK tree (slice IS4c1; ADR-140 Amendments 12, 22 and 23; ADR-152 decision
12; the owner's O7 (a)).

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario PE") holds one row per behaviour, and `spec/09_INGEST_STUDIO.md` section 1.5 says
what editing by form is. This file holds them, the tests, the `studio-pipelines-place` row of `apps/pages/FUNCTIONS.yaml`, the
ported edit logic and the catalogues the page offers in step:

* a scenario with no test, or a test with no scenario -> `test_every_scenario_has_its_test_and_back`
* a row whose cited words are not in the file it cites -> `test_every_row_cites_words_that_are_in_the_source`
* section 1.5 not saying what editing by form is -> `test_spec_09_says_what_editing_by_form_is`
* the FUNCTIONS row without Scenario PE -> `test_the_function_row_names_pe`
* a case of React's own edit tests dropped from the port (PE14) -> `test_pe14_the_port_runs_every_one_of_react_s_cases`
* a text adapter the page offers that the registry does not, or one it leaves out -> `test_the_page_offers_the_registry_s_adapters`
* a keyboard or scripts-off case missing, or one that uses a pointer -> `test_the_keyboard_and_scripts_off_cases`
* a free expression offered in the editor's template (rule 8) -> `test_the_editor_offers_no_expression`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, and plants every fault in an
in-memory copy of what it read. The files, from the repository's root: `OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS.md,
09_INGEST_STUDIO.md,00_ARCHITECTURE.md,02_GLASS_FRONTEND.md,06_DECISIONS.md}`; under `OspreyFlow_Core`:
`apps/workspace/src/ingest/dag/{pipelineGraphEdit.ts,stagingSteps.ts,PipelineStudio.tsx,pipelineGraphEdit.test.ts,
stagingSteps.test.ts}`, `packages/schemas/{staging.py,ingest.py}`, `services/api/app.py`, `apps/pages/server/csrf.ts`,
`packages/glass-shared/src/ingest/pipelineEdit.test.ts`, `apps/pages/server/pipelineEditing.ts`,
`apps/pages/tree-govuk/studio/pipeline-editor.njk`, `apps/pages/FUNCTIONS.yaml`, `apps/pages/test/govuk/pipeline-editing.test.ts`,
`apps/pages/test/govuk/pipelineEditingWalk.ts`, `apps/pages/test/govuk/{keyboard,scripts-off}/pipeline-editing.spec.ts`.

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
DAG = CORE / "apps" / "workspace" / "src" / "ingest" / "dag"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
SPEC_09 = BUILD / "spec" / "09_INGEST_STUDIO.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
EDITING = PAGES / "server" / "pipelineEditing.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "pipeline-editor.njk"
WALK = PAGES / "test" / "govuk" / "pipelineEditingWalk.ts"
REACT_TESTS = (DAG / "pipelineGraphEdit.test.ts", DAG / "stagingSteps.test.ts")
PORTED_TESTS = CORE / "packages" / "glass-shared" / "src" / "ingest" / "pipelineEdit.test.ts"

SECTION = "## Scenario PE"
ROW = "studio-pipelines-place"
GOVUK = "GOV.UK"
TESTS = {
    "pipeline-editing.test.ts": PAGES / "test" / "govuk" / "pipeline-editing.test.ts",
    "pipeline-joining.test.ts": PAGES / "test" / "govuk" / "pipeline-joining.test.ts",
    "pipeline-targets.test.ts": PAGES / "test" / "govuk" / "pipeline-targets.test.ts",
    "pipeline-expert.test.ts": PAGES / "test" / "govuk" / "pipeline-expert.test.ts",
    "pipeline-actions.test.ts": PAGES / "test" / "govuk" / "pipeline-actions.test.ts",
    "test_pipeline_writes_nothing.py": BUILD / "tests" / "services" / "api" / "test_pipeline_writes_nothing.py",
    "pipelineEdit.test.ts": PORTED_TESTS,
    "govuk/keyboard/pipeline-editing.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "pipeline-editing.spec.ts",
    "govuk/scripts-off/pipeline-editing.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "pipeline-editing.spec.ts",
}
ID = re.compile(r"^PE\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|'|`)(PE\d+): """)
#: Each behaviour by id, with its test; PE14's test is the ported file, which proves it by holding React's own cases.
BRIEF: dict[str, str] = {
    **{f"PE{n}": "pipeline-editing.test.ts" for n in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 17, 18)},
    "PE14": "pipelineEdit.test.ts",
    "PE15": "govuk/keyboard/pipeline-editing.spec.ts",
    "PE16": "govuk/scripts-off/pipeline-editing.spec.ts",
    # Slice IS4c2: Join, Union and the line form.
    **{f"PE{n}": "pipeline-joining.test.ts" for n in range(19, 29)},
    "PE29": "govuk/keyboard/pipeline-editing.spec.ts",
    "PE30": "govuk/scripts-off/pipeline-editing.spec.ts",
    # Slice IS4c3: target items and links.
    **{f"PE{n}": "pipeline-targets.test.ts" for n in range(31, 44)},
    "PE44": "govuk/keyboard/pipeline-editing.spec.ts",
    "PE45": "govuk/scripts-off/pipeline-editing.spec.ts",
    # Slice IS4h: Edit as SQL and the fuzzy match.
    **{f"PE{n}": "pipeline-expert.test.ts" for n in range(46, 55)},
    "PE55": "govuk/keyboard/pipeline-editing.spec.ts",
    "PE56": "govuk/scripts-off/pipeline-editing.spec.ts",
    # Slice IS4e: Test, Load now and Deploy; and round 2, the Conduit's refusal (a Python file, its tests named for what they hold).
    **{f"PE{n}": "pipeline-actions.test.ts" for n in range(57, 65)},
    "PE65": "govuk/keyboard/pipeline-editing.spec.ts",
    "PE66": "govuk/scripts-off/pipeline-editing.spec.ts",
    "PE67": "test_pipeline_writes_nothing.py",
}
SPEC_09_SAYS = (
    "Editing by form",
    "as built, IS4c1",
    "never trusts it",
    "the page reads the stored pipeline again just before the save",
    "with no expression (rule 8)",
    "for a copy with no transformation the gate is not asked",
    "Scenario PE",
    "Join two boxes",
    "none chosen for the person",
    "This pipeline writes nothing yet. A pipeline must finish in at least one item or link of the domain model.",
    "The pipeline's steps were saved; its items and links were not.",
    "Edit as SQL** (*as built, IS4h*",
)
#: What the editor's template may hold: text inputs (a name, a column, a value) and selects from catalogues; never a field whose
#: content would be run (a textarea, a code editor), and never a script or an inline handler.
EXPRESSION = re.compile(r"\bcontenteditable\b|<script\b|\son[a-z]+\s*=|\bdata-expression\b")
#: The one field whose content is a declaration in a language: an SQL step's SELECT (ADR-140 decision 12, `CLAUDE.md` rule 8's
#: exception; slice IS4h), offered to holders of `write_sql_transforms` alone and run only in the sandbox. Any other textarea fails.
SQL_FIELD = re.compile(r'<textarea class="govuk-textarea pipeline-editor__sql" id="f-\{\{ f\.name \}\}" name="\{\{ f\.name \}\}"')


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def resolve(path: str) -> Path | None:
    for base in (CORE, BUILD):
        if (base / path).is_file():
            return base / path
    return react_record.find(path)


def rows_of(spec_08: str) -> dict[str, list[str]]:
    start = spec_08.find(SECTION)
    section = "" if start < 0 else spec_08[start : spec_08.find("\n## ", start + len(SECTION)) % (len(spec_08) + 1)]
    out: dict[str, list[str]] = {}
    for line in section.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")] if line.startswith("| PE") else []
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(p, re.findall(r'"([^"]+)"', w)) for p, w in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)]


def titles(body: str) -> list[str]:
    """The cases of a vitest file, by their titles (the strings `it(` names)."""
    return re.findall(r"""\bit\(\s*"([^"]+)"|\bit\(\s*'([^']+)'""", body)


def case_titles(body: str) -> set[str]:
    return {a or b for a, b in titles(body)}


def without_comments(body: str) -> str:
    body = re.sub(r"/\*.*?\*/|\{#.*?#\}", "", body, flags=re.DOTALL)
    return "\n".join(line for line in body.splitlines() if not line.lstrip().startswith("//"))


def registry_adapters() -> list[str]:
    from packages.knowledge_adapters.derive import (
        text_adapters,  # the registry the Conduit's gate reads
    )

    return sorted(text_adapters())


def page_adapters(editing: str) -> list[str]:
    found = re.search(r"export const TEXT_ADAPTERS = \[([^\]]*)\]", editing)
    return sorted(re.findall(r'"([^"]+)"', found.group(1))) if found else []


def inputs() -> dict[str, Any]:
    spec_08 = read(SPEC_08)
    wanted = {p for cells in rows_of(spec_08).values() for p, _ in cited(cells[2])}
    return {
        "spec_08": spec_08,
        "spec_09": read(SPEC_09),
        "sources": {p: read(found) for p in wanted if (found := resolve(p)) is not None},
        "tests": {name: read(path) for name, path in TESTS.items()},
        "walk": read(WALK),
        "react_tests": [read(p) for p in REACT_TESTS],
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "editing": read(EDITING),
        "template": read(TEMPLATE),
        "adapters": registry_adapters(),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(data["spec_08"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    found = [f"spec/08 does not have {sid}" for sid in BRIEF if sid not in rows]
    for sid, (_, behaviour, _, test, tree) in rows.items():
        if sid not in BRIEF:
            found.append(f"{sid} answers no line of the brief")
            continue
        if tree != GOVUK or not behaviour:
            found.append(f"{sid} is not a GOV.UK row with a behaviour")
        name = test.strip("` ")
        if name != BRIEF[sid]:
            found.append(f"{sid} names the test {name!r}, not {BRIEF[sid]!r}")
        elif sid not in ("PE14", "PE67") and sid not in TITLE.findall(data["tests"][name]):
            found.append(f"{sid} names {name}, which has no test titled {sid}")
    for name, body in data["tests"].items():
        for sid in sorted(set(TITLE.findall(body))):
            if sid not in rows or rows[sid][3].strip("` ") != name:
                found.append(f"{name} has a test for {sid}, which spec/08 does not give it")
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for sid, cells in rows_of(data["spec_08"]).items():
        cites = cited(cells[2])
        if not cites:
            found.append(f"{sid} cites no source")
        for path, quoted in cites:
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
    if "apps/pages/server/pipelineEditing.ts" not in row["where"]:
        found.append(f"FUNCTIONS row {ROW}'s `where` does not name pipelineEditing.ts")
    # IS4e completed the function on the GOV.UK tree, so the route is the page's; "built" is the Default tree's twin, owed for 0.7.5.
    if row["route"] != "/studio/pipelines" or row["status"] != "planned":
        found.append(f"FUNCTIONS row {ROW} is not planned at /studio/pipelines: IS4e completed the GOV.UK tree's function")
    return found


def port_problems(data: dict[str, Any]) -> list[str]:
    react = set().union(*(case_titles(body) for body in data["react_tests"]))
    ported = case_titles(data["tests"]["pipelineEdit.test.ts"])
    found = [f"React's case {t!r} is not in the port's tests" for t in sorted(react - ported)]
    if not react:
        found.append("React's edit tests were not read")
    return found


def adapter_problems(data: dict[str, Any]) -> list[str]:
    page = page_adapters(data["editing"])
    return [] if page == data["adapters"] else [f"the page offers the adapters {page}, the registry's are {data['adapters']}"]


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name in ("govuk/keyboard/pipeline-editing.spec.ts", "govuk/scripts-off/pipeline-editing.spec.ts"):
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
    for needed in ("Add to the pipeline", "Apply step settings", "Save the pipeline", "toBeFocused", "Add the line", "Remove this line", "Keep every left row", "Use it, or create", "Add the link", "Check SQL", "Edit as SQL", "Deploy as v2", "Test"):
        if needed not in data["walk"]:
            found.append(f"the editing walk never reaches {needed!r}")
    return found


def template_problems(data: dict[str, Any]) -> list[str]:
    body = without_comments(data["template"])
    if not body:
        return ["the editor's template is not a file"]
    found: list[str] = []
    if EXPRESSION.search(body):
        found.append("the editor's template offers a field that would be run, a script or an inline handler (rule 8)")
    if len(re.findall(r"<textarea\b", body)) != len(SQL_FIELD.findall(body)):
        found.append("the editor's template offers a field that would be run: a textarea other than the SQL step's SELECT (rule 8)")
    if re.search(r"\|\s*safe\b", body):
        found.append("the editor's template uses |safe")
    if body.count('name="_csrf"') < 1:
        found.append("the editor's forms carry no anti-forgery token")
    return found


def problems(data: dict[str, Any]) -> list[str]:
    return [
        *scenario_problems(data),
        *citation_problems(data),
        *spec_09_problems(data),
        *function_problems(data),
        *port_problems(data),
        *adapter_problems(data),
        *keyboard_problems(data),
        *template_problems(data),
    ]


def test_every_scenario_has_its_test_and_back() -> None:
    assert scenario_problems(inputs()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_spec_09_says_what_editing_by_form_is() -> None:
    assert spec_09_problems(inputs()) == []


def test_the_function_row_names_pe() -> None:
    assert function_problems(inputs()) == []


def test_pe14_the_port_runs_every_one_of_react_s_cases() -> None:
    assert port_problems(inputs()) == []


def test_the_page_offers_the_registry_s_adapters() -> None:
    assert adapter_problems(inputs()) == []


def test_the_keyboard_and_scripts_off_cases() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_editor_offers_no_expression() -> None:
    assert template_problems(inputs()) == []


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


def planted(change: Any) -> list[str]:
    real = inputs()
    changed = copy.deepcopy(real)
    change(changed)
    assert changed != real, "the planted fault changed nothing"
    return problems(changed)


def _sub(key: str, name: str | None, old: str, new: str) -> Any:
    def change(data: dict[str, Any]) -> None:
        if name is None:
            assert old in data[key], old
            data[key] = data[key].replace(old, new)
        else:
            assert old in data[key][name], old
            data[key][name] = data[key][name].replace(old, new)

    return change


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        (lambda d: d.update(spec_08="\n".join(x for x in d["spec_08"].splitlines() if not x.startswith("| PE7 |"))), "spec/08 does not have PE7"),
        (_sub("tests", "pipeline-editing.test.ts", '"PE9: ', '"dropped: '), "PE9 names pipeline-editing.test.ts, which has no test titled PE9"),
        (_sub("tests", "pipelineEdit.test.ts", 'it("gives Map back its source when the last step goes"', 'it("a renamed case"'), "is not in the port's tests"),
        (_sub("editing", None, '"postcode"]', '"postcode", "grid_ref"]'), "the page offers the adapters"),
        (_sub("editing", None, '"account_ref", ', ""), "the page offers the adapters"),
        (_sub("spec_09", None, "never trusts it", "trusts it"), "does not say 'never trusts it'"),
        (lambda d: d.update(template=d["template"] + '<textarea name="expression"></textarea>\n'), "would be run"),
        (lambda d: d.update(template=d["template"].replace('name="_csrf"', 'name="csrf"')), "no anti-forgery token"),
        (lambda d: d.update(walk=d["walk"].replace("Apply step settings", "Apply")), "never reaches 'Apply step settings'"),
        (_sub("tests", "govuk/scripts-off/pipeline-editing.spec.ts", "javaScriptEnabled: false", "javaScriptEnabled: true"), "never switches scripts off"),
        (lambda d: next(r for r in d["functions"] if r["id"] == ROW).update(scenario="B13"), "does not name PE1"),
    ],
)
def test_each_planted_fault_is_caught(change: Any, expected: str) -> None:
    found = planted(change)
    assert any(expected in p for p in found), (expected, found)
