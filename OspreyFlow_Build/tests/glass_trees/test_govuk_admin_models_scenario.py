"""Scenario MO: Admin › Models, a section of the GOV.UK tree's Admin page (slice AD3o, read-only, and slice AD3p1, an engine's key set,
rotated and removed; ADR-135 and its amendments; ADR-152 decisions 5 and 12; the owner's rulings D295 and D297, his O-A7 (a), and his key
rules: write-only, sent once and never shown back, replace and remove and never reveal, only a holder of the right).

This file holds the document, the page test, the `admin` function row, the route list and the section's module in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  it works with scripts off, or that a key's state is words alone    -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without MO's ids after SY's, or not at /admin      -> `test_the_admin_row_carries_the_ids_and_no_route`
* the section not listed, not the React place's, without its write,
  or its words reading an engine by a field they do not name         -> `test_the_section_is_listed_and_reads_no_failure_text`
* the key read from the form more than once, sent as anything but
  `{"key": key}`, put in the session, logged, or put in an address    -> `test_the_key_is_read_once_sent_once_and_kept_nowhere`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`
and the files its rows cite, and under `OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`, `tree-govuk/routes.yaml`,
`test/govuk/admin-models.test.ts`, `test/govuk/admin-models-keys.test.ts`, `test/govuk/keyboard/admin-models.spec.ts`, `server/admin/{sections,models}.ts`,
`server/views/adminModelsWords.ts`. Every planted fault is the real inputs with one thing changed (rule 15).
"""

# ruff: noqa: E501

from __future__ import annotations

import re
from collections.abc import Callable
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
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "admin-models.test.ts"
KEYS_TEST = PAGES / "test" / "govuk" / "admin-models-keys.test.ts"
ENGINES_TEST = PAGES / "test" / "govuk" / "admin-models-engines.test.ts"
SETTINGS_TEST = PAGES / "test" / "govuk" / "admin-models-settings.test.ts"
#: ADR-135 Amendment 18 (landing M step 5c): the catalogue, Each job's model, a model's page and the default for Ask.
CATALOGUE_TEST = PAGES / "test" / "govuk" / "admin-models-catalogue.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "admin-models.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"
MODULE = PAGES / "server" / "admin" / "models.ts"
WORDS = PAGES / "server" / "views" / "adminModelsWords.ts"

SECTION = "## Scenario MO"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(MO\d+): """)
PAGE_TEST_NAME = "admin-models.test.ts"
KEYS_TEST_NAME = "admin-models-keys.test.ts"
ENGINES_TEST_NAME = "admin-models-engines.test.ts"
SETTINGS_TEST_NAME = "admin-models-settings.test.ts"
CATALOGUE_TEST_NAME = "admin-models-catalogue.test.ts"
EXPECTED_IDS = [f"MO{n}" for n in range(1, 55)]
#: Each part's rows and its page test: AD3o's read-only rows, AD3p1's key rows, AD3p2's engine rows.
KEY_IDS = [f"MO{n}" for n in range(9, 20)]
ENGINE_IDS = [f"MO{n}" for n in range(20, 32)]
SETTINGS_IDS = [f"MO{n}" for n in range(32, 43)]
CATALOGUE_IDS = [f"MO{n}" for n in range(43, 55)]
BEFORE = [f"AP{n}" for n in range(1, 69)] + [f"AX{n}" for n in range(1, 22)] + [f"AR{n}" for n in range(1, 23)] + [f"DS{n}" for n in range(1, 34)] + [f"CX{n}" for n in range(1, 22)] + [f"OP{n}" for n in range(1, 25)] + [f"SY{n}" for n in range(1, 10)]


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        if (base / name).is_file():
            return base / name
    return None


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| MO"):
            cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
            if len(cells) == 5:
                rows[cells[0]] = cells[1:]
    return rows


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "keys_test": read(KEYS_TEST),
        "engines_test": read(ENGINES_TEST),
        "settings_test": read(SETTINGS_TEST),
        "catalogue_test": read(CATALOGUE_TEST),
        "sections": read(SECTIONS),
        "module": read(MODULE),
        "words": read(WORDS),
    }


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(section_of(data["spec_08"]))
    found: list[str] = []
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the section is the GOV.UK tree's")
        expected = KEYS_TEST_NAME if row_id in KEY_IDS else ENGINES_TEST_NAME if row_id in ENGINE_IDS else SETTINGS_TEST_NAME if row_id in SETTINGS_IDS else CATALOGUE_TEST_NAME if row_id in CATALOGUE_IDS else PAGE_TEST_NAME
        if f"`{expected}`" not in page_test:
            found.append(f"{row_id} names no page test, or not {expected}")
    for name, key, ids in (
        (PAGE_TEST_NAME, "page_test", [r for r in rows if r not in KEY_IDS + ENGINE_IDS + SETTINGS_IDS + CATALOGUE_IDS]),
        (KEYS_TEST_NAME, "keys_test", [r for r in rows if r in KEY_IDS]),
        (ENGINES_TEST_NAME, "engines_test", [r for r in rows if r in ENGINE_IDS]),
        (SETTINGS_TEST_NAME, "settings_test", [r for r in rows if r in SETTINGS_IDS]),
        (CATALOGUE_TEST_NAME, "catalogue_test", [r for r in rows if r in CATALOGUE_IDS]),
    ):
        named = set(TITLE.findall(data[key]))
        found += [f"{r} names {name} but no case of it is titled {r}" for r in sorted(set(ids) - named)]
        found += [f"{name} has a case titled {r}, which is no scenario of its own" for r in sorted(named - set(ids))]
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    return [
        f"the scenario does not say {label}: {text!r}"
        for label, text in (
            ("what the page is", "**What the page is.**"),
            ("who may see it", "**Who may see it.**"),
            ("scripts off", "**Works with scripts off.**"),
            ("the refusal", "a 404 with the very same page as a path nothing serves"),
            ("a key's state in words alone", "**its key's state in words alone**"),
            ("who made it", "left out for 0.7.0"),
            ("how a key crosses the page service", "**How a key crosses the page service**"),
            ("that the key is sent once", "**once**"),
            ("that a refused person is sent nothing", "**nothing sent**"),
            ("the second route", "stays a second route"),
            ("that a changed address carries its key", "**a changed address goes with the key typed for it**"),
            ("that nothing typed is drawn back", "never from what was typed"),
            ("that the settings carry no key", "**with no key typed or sent**"),
        )
        if text not in section
    ]


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        for part in cells[1].split(";"):
            paths = re.findall(r"`([^`]+)`", part)
            words = re.findall(r'"([^"]+)"', part)
            if not (paths and words):
                continue
            if react_citation.withdrawn(paths[0]):
                continue
            source = _find_file(paths[0])
            if source is None:
                found.append(f"{row_id} cites {paths[0]}, which is not a file")
                continue
            text = read(source)
            found += [f"{row_id}: {paths[0]} does not hold {w!r}" for w in words if w not in text]
    return found


def function_problems(data: dict[str, Any]) -> list[str]:
    admin = next((row for row in data["functions"] if row["id"] == "admin"), None)
    if admin is None:
        return ["the admin row is missing"]
    ids = [i.strip() for i in admin["scenario"].split(",") if i.strip()]
    found: list[str] = []
    if ids[: len(BEFORE) + len(EXPECTED_IDS)] != BEFORE + EXPECTED_IDS:
        found.append(f"the admin row's scenario is {admin['scenario']!r}, not AP's, AX's, OP's, SY's, then MO's ids")
    # Slice AD3g, the last section's part, closed the row: its route is the Admin page's.
    if admin["route"] != "/admin":
        found.append(f"the admin row has the route {admin['route']!r}, not /admin: slice AD3g closed it")
    if data["routes"].count("/admin") != 1:
        found.append("the route list does not hold /admin once")
    return found


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if not re.search(r"^  models,$", data["sections"], flags=re.MULTILINE):
        found.append("the Admin section list (sections.ts) does not hold Models")
    for label, needle in (("its id", 'id: "models"'), ("its label", 'label: "Models"'), ("its group", 'group: "Data"'), ("its order", "order: 3"), ("its right", 'right: "manage_models"')):
        if needle not in data["module"]:
            found.append(f"the Models section does not name {label}: {needle!r}")
    if not re.search(r"^  post: modelsPost,$", data["module"], flags=re.MULTILINE):
        found.append("the Models section has no write: AD3p1 sets, rotates and removes a key")
    # The key rules: no field that could hold a key is read, and no engine is drawn by a generic walk of its properties.
    code = re.sub(r"//.*|/\*[\s\S]*?\*/", "", data["words"])
    # The one exception (AD3p2): a catalogue entry's `key` is a yes or no, whether that provider signs in by a key (`CatalogueEntry.key:
    # bool`), read only after it is shown to be a boolean. Any other read of a field named `key` is still refused.
    code = code.replace('typeof p["key"] !== "boolean"', "").replace('key: p["key"],', "")
    if re.search(r"""\[\s*["'](?:key|api_key|secret|token)["']\s*\]|\.(?:api_key|secret)\b|Object\.(?:entries|keys|values)\(\s*(?:e|p|engine|provider)\s*\)""", code):
        found.append("the words read an engine by a field they do not name (a key, or a walk of its properties)")
    return found


#: Every place the module sends a key, as its code writes it (`json: …`): the key alone (AD3p1), an edit and a check (AD3p2).
KEY_SENDS = ["{ key }", "withKey({ provider }, key)", "withKey({ provider }, key)"]


def key_path_problems(data: dict[str, Any]) -> list[str]:
    """The new key path (AD3p1, O-A7 (a)), read in the module that carries it: the key is read from the form in one place, sent once as
    `{"key": key}` and nowhere else, never put in the session (only fixed words are), never logged, and never put in an address."""
    code = re.sub(r"//.*|/\*[\s\S]*?\*/", "", data["module"])
    found: list[str] = []
    if len(re.findall(r"""field\(\s*req\.body\s*,\s*"key"\s*\)""", code)) != 1 or re.search(r"""req\.body\s*(?:\?\.)?\s*\[\s*["']key["']\s*\]|req\.body\.key\b""", code):
        found.append("the key is not read from the form in exactly one place")
    # A call's body as the module writes it, `…, json: <body> });` at the end of its line.
    sends = re.findall(r"\bjson:\s*(.*?)\s*\}\);?\s*$", code, flags=re.MULTILINE)
    carrying = [s for s in sends if re.search(r"\bkey\b", s)]
    if sorted(carrying) != sorted(KEY_SENDS) or re.search(r"\bjson:\s*(?:req\.body|body)\b", code):
        found.append('the key is not sent exactly once in each of its three shapes (a key alone, an edit, a check), or the form is passed on')
    for assignment in re.findall(r"req\.session\.\w+\s*=\s*([^;]+);", code):
        if not assignment.strip().startswith("ADMIN_MODELS_WORDS."):
            found.append(f"the session is given something other than fixed words: {assignment.strip()!r}")
    if re.search(r"\b(?:console\.\w+|log)\s*\(", code):
        found.append("the module that carries a key logs")
    if re.search(r"""location:(?!\s*(?:engineHref\(|SECTION_HREF\b))""", code):
        found.append("a redirect's address is made from something other than the engine's name")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, section_problems, key_path_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert PAGE_TEST.is_file() and KEYBOARD_TEST.is_file()


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_admin_row_carries_the_ids_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_section_is_listed_and_reads_no_failure_text() -> None:
    assert section_problems(inputs()) == []


def test_the_key_is_read_once_sent_once_and_kept_nowhere() -> None:
    assert key_path_problems(inputs()) == []


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        if key == "spec_08":
            start = data[key].find(SECTION)
            data[key] = data[key][:start] + data[key][start:].replace(old, new, 1)
            return
        data[key] = data[key].replace(old, new, 1)

    return plant


def _admin(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r["id"] == "admin").update(changes)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a case retitled", _replace("page_test", 'it("MO4: ', 'it("MO44: '), scenario_problems, "titled MO4"),
    ("a row on the other tree", _replace("spec_08", "| `admin-models.test.ts` | GOV.UK |", "| `admin-models.test.ts` | Default |"), scenario_problems, "runs on"),
    ("the key's state not said as words", _replace("spec_08", "**its key's state in words alone**", "its key"), prose_problems, "words alone"),
    ("words a source does not hold", _replace("spec_08", '`packages/glass-shared/src/admin/modelsWords.ts` "Key lost: enter it again"', '`packages/glass-shared/src/admin/modelsWords.ts` "Key mislaid"'), citation_problems, "does not hold"),
    ("the admin row without MO", _admin(scenario=", ".join(BEFORE)), function_problems, "then MO's ids"),
    ("the admin row left unrouted", _admin(route=""), function_problems, "slice AD3g closed it"),
    ("Models left out of the list", _replace("sections", "  models,\n", ""), section_problems, "does not hold Models"),
    ("Models without its write", _replace("module", "  post: modelsPost,\n", ""), section_problems, "has no write"),
    ("a key case in the read-only test", _replace("page_test", 'it("MO8: ', 'it("MO9: '), scenario_problems, "no scenario of its own"),
    ("a key row naming the read-only test", _replace("spec_08", "| `admin-models-keys.test.ts` | GOV.UK |", "| `admin-models.test.ts` | GOV.UK |"), scenario_problems, "not admin-models-keys.test.ts"),
    ("the key path not described", _replace("spec_08", "**How a key crosses the page service**", "How keys go"), prose_problems, "how a key crosses"),
    ("the key read twice", _replace("module", 'const key = field(req.body, "key");', 'const key = field(req.body, "key") ?? field(req.body, "key");'), key_path_problems, "exactly one place"),
    ("the form passed on", _replace("module", "json: { key }", "json: req.body"), key_path_problems, "form is passed on"),
    ("an edit's key sent twice", _replace("module", "json: withKey({ provider }, key) });", "json: withKey({ provider }, key) });\n  await write(conduit, { method: \"PUT\", path: \"/x\", json: withKey({ provider }, key) });"), key_path_problems, "three shapes"),
    ("a key case in the read-only engines test", _replace("engines_test", 'it("MO31: ', 'it("MO19: '), scenario_problems, "no scenario of its own"),
    ("the key put in the session", _replace("module", "req.session.modelsSaid = ADMIN_MODELS_WORDS.keySaid(", "req.session.modelsSaid = key + ADMIN_MODELS_WORDS.keySaid("), key_path_problems, "other than fixed words"),
    ("the key logged", _replace("module", 'const key = field(req.body, "key");', 'const key = field(req.body, "key");\n  console.info(key);'), key_path_problems, "logs"),
    ("the key in a redirect", _replace("module", "location: engineHref(", "location: `/admin?k=${key}` + engineHref("), key_path_problems, "other than the engine's name"),
    ("a key field read", _replace("words", 'const name = p["name"];', 'const name = p["name"];\n    const held = p["api_key"];'), section_problems, "do not name"),
    ("an engine walked", _replace("words", 'const roles = Object.entries(p["roles"]);', 'const roles = Object.entries(p);'), section_problems, "walk of its properties"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
