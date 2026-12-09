"""Scenario AQ: the alert queue as a read-only page of the GOV.UK tree (slice RM1a; ADR-152 decisions 1, 4, 5, 6, 7 and 12; invariants
I1, I2, I5, I7, I9, I10 and I15; the owner's rulings of 24 November 2026: "RM1 is alerts, rules and watches", a missing scenario is the
first item of a part's brief, a GOV.UK page may exist before its Default twin, no oracle for what a reader may not see).

**Which of B12, B13, B14 and B20 the queue page proves: none.** B12 adds an endpoint to a hotlist, B13 fires an alert on an ingest, B14
opens one alert at its own address and B20 saves a pattern as a monitor: none says what a person who only reads the queue is shown. So the
scenario is new (`spec/08`, "Scenario AQ"), written first, and `apps/pages/test/govuk/alert-queue.test.ts` is the proof; the `alerts-rules-
watches` row of `FUNCTIONS.yaml` names its rows beside B12, B13, B14 and B20.

This file holds the document, the page test, the function row, the route list (this page's path in it, once), and the page's own
source in step (items 1 and 2 of the slice's brief; the access rules are the vitest file's, and this file holds the source to the one
thing a source can be held to: nothing in it filters, counts or draws what an alert rests on):

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* the `alerts-rules-watches` row given a route (the function is not complete, so its route stays empty and the tree's state does not
  count it as covered), or without its scenarios or slice, or its path not in the route list once
                                                                     -> `test_the_function_row_and_the_route_list_are_in_step`,
                                                                        `test_the_trees_state_does_not_count_the_row_as_covered`
* what the scenario says of the row's route disagreeing with the row -> `test_the_scenario_says_what_the_row_has_for_a_route`
* a page source that filters or counts rows after the Conduit sent
  them, or names what an alert rests on                              -> `test_the_page_source_filters_nothing_and_draws_no_evidence`
* a queue row or a case written by hand in the page's tests, not the
  real route's golden (slice RM1b; the owner's GR3b ruling (a))      -> `test_the_queue_page_reads_no_hand_written_rows`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, `OspreyFlow_Build/tests/glass_trees/{test_tree_parity,test_govuk_help_scenario}.py`,
`OspreyFlow_Build/tests/harness/test_pages_setting.py`, and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`,
`apps/pages/tree-govuk/{routes.yaml,alert-queue.njk}`, `apps/pages/test/govuk/{alert-queue.test.ts,help.test.ts}`,
`apps/pages/test/govuk/keyboard/alert-queue.spec.ts`, `apps/pages/server/{alertQueue,pageList,pages}.ts`,
`apps/pages/server/views/alertQueueWords.ts`, `apps/workspace/src/alerts/AlertQueue.tsx`, `services/api/app.py`,
`apps/pages/server/conduit.ts`, `apps/pages/test/govuk/{alertQueueServer,alertQueueConduit}.ts` (RM1b: the second must not be there).

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through,
which finds nothing in them; a source plant takes the shape the code really has (a `.filter(` over the rows, a `|length` in the template).
"""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml
from scripts import tree_parity

from tests import react_citation

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC = BUILD / "spec"

SPEC_08 = SPEC / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "alert-queue.test.ts"
#: RM1f: the filters' own page test, which AQ12 onward name.
FILTERS_TEST = PAGES / "test" / "govuk" / "alert-queue-filters.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "alert-queue.spec.ts"
TEMPLATE = PAGES / "views" / "alert-queue.njk"  # batch 4 (0.7.5): moved to the pack's components
PAGE_SOURCES = {
    "server/alertQueue.ts": PAGES / "server" / "alertQueue.ts",
    "server/views/alertQueueWords.ts": PAGES / "server" / "views" / "alertQueueWords.ts",
}

SECTION = "## Scenario AQ"
ID = re.compile(r"^AQ\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(AQ\d+): """)
PAGE_TEST_NAME = "alert-queue.test.ts"
FILTERS_TEST_NAME = "alert-queue-filters.test.ts"
ROUTE = "/alert-queue"
ROW = "alerts-rules-watches"
ROW_NAME = "Alerts: the alert queue and its filters"

#: What each behaviour of the page is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the table: caption, scoped headers, a row for each alert the Conduit sent, nothing else of the alert": ("AQ1",),
    "kinds, states and the time said in words, the React queue's words": ("AQ2",),
    "no case: the cases the Conduit sends as links, no queue read": ("AQ3",),
    "empty and unreadable, in words, never a zero": ("AQ4",),
    "a refusal is the words and status of a path nothing serves": ("AQ5",),
    "read as the person, with nothing the browser sent": ("AQ6",),
    "a hidden alert is not named or counted; nothing is filtered after retrieval; no count": ("AQ7",),
    "read-only: GET alone, no form but sign-out, no control that acts": ("AQ8",),
    "scripts off, structure, and the tab order a keyboard follows": ("AQ9",),
    "the route, the tree switch, the page's own words": ("AQ10",),
    "each check is red against the real page with one thing changed": ("AQ11",),
}

#: The calls on a list of rows that would leave some of them out, put them in another order or make a number of them: none belongs in a
#: page that draws what the Conduit sent. (`.map` and `for … of` draw each row once; `.length` is how emptiness is told, and is allowed
#: only in a comparison with 0 or 1, never in a template.)
FILTERING_CALLS = (".filter(", ".slice(", ".splice(", ".sort(", ".reduce(", ".find(", ".flatMap(", ".some(", ".every(")
TEMPLATE_COUNTS = ("|length", "| length", "loop.length", "|count", "| count", "loop.index", "|batch", "|slice", "|first", "|last", "|sort")
#: What an alert rests on: the page draws the alert's own words and five facts, never these.
EVIDENCE_FIELDS = ("referent_node_ids", "citations", "edge_ids", "event_ids", "alert_node_id", "referent_node", "evidence")
SOURCE_FILES = ("server/alertQueue.ts", "server/views/alertQueueWords.ts")


#: The queue page's own test files (RM1b): each reads the real routes' goldens through `test/support/goldenConduit.ts`, and none
#: writes a row, an alert or a case of its own. `alertQueueConduit.ts`, the hand-written fixture RM1a wrote, is gone.
FIXTURE_FILES = {
    "test/govuk/alert-queue.test.ts": PAGE_TEST,
    "test/govuk/keyboard/alert-queue.spec.ts": KEYBOARD_TEST,
    "test/govuk/alertQueueServer.ts": PAGES / "test" / "govuk" / "alertQueueServer.ts",
}
HAND_WRITTEN_FIXTURE = PAGES / "test" / "govuk" / "alertQueueConduit.ts"
#: A key of `Alert`, `QueuedAlert` or `CaseRow` written as an object literal's key, or a call that makes a row or a case: what a
#: hand-written answer looks like in TypeScript. A golden is JSON beside the tests, read by the golden Conduit, never written here.
ROW_LITERAL = re.compile(
    r"\b(?:referent_node_ids|alert_node_id|rule_id|owner_id|edge_ids|event_ids|assignee_name|dataset_ids|created_by)\s*:"
    r"|\b(?:aRow|aCase|aReader|queueConduit)\(|alertQueueConduit"
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        candidate = base / name
        if candidate.is_file():
            return candidate
    return None


# ---------------------------------------------------------------------------------------------------- reading the scenario


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    """`{id: [behaviour, read-from, page test, tree]}` for each table row of the section."""
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if not line.startswith("| AQ"):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
        if len(cells) == 5:
            rows[cells[0]] = cells[1:]
    return rows


def cited(cell: str) -> list[tuple[str, list[str]]]:
    """Each `path` of a read-from cell with the quoted words that go with it (the parts are split at `;`)."""
    out: list[tuple[str, list[str]]] = []
    for part in cell.split(";"):
        paths = re.findall(r"`([^`]+)`", part)
        words = re.findall(r'"([^"]+)"', part)
        if paths and words:
            out.append((paths[0], words))
    return out


def page_test_ids(text: str) -> set[str]:
    return set(TITLE.findall(text))


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "filters_test": read(FILTERS_TEST),
        "template": read(TEMPLATE),
        "sources": {name: read(path) for name, path in PAGE_SOURCES.items()},
        "keyboard_test": read(KEYBOARD_TEST),
        "fixtures": {name: read(path) for name, path in FIXTURE_FILES.items()},
        "hand_written_fixture": read(HAND_WRITTEN_FIXTURE),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario AQ section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form AQ<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the alert queue page is the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        if PAGE_TEST_NAME not in page_test and FILTERS_TEST_NAME not in page_test and "spec.ts" not in page_test and ".py" not in page_test:
            found.append(f"{row_id} names no page test")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    named_in_tests = page_test_ids(data["page_test"])
    page_rows = {row_id for row_id, cells in rows.items() if PAGE_TEST_NAME in cells[2]}
    for row_id in sorted(page_rows - named_in_tests):
        found.append(f"{row_id} names {PAGE_TEST_NAME} but no case of it is titled {row_id}")
    for row_id in sorted(named_in_tests - set(rows)):
        found.append(f"{PAGE_TEST_NAME} has a case titled {row_id}, which is no scenario")
    # RM1f: the filters' rows and their own page test, each way.
    named_in_filters = page_test_ids(data["filters_test"])
    filter_rows = {row_id for row_id, cells in rows.items() if FILTERS_TEST_NAME in cells[2]}
    for row_id in sorted(filter_rows - named_in_filters):
        found.append(f"{row_id} names {FILTERS_TEST_NAME} but no case of it is titled {row_id}")
    for row_id in sorted(named_in_filters - set(rows)):
        found.append(f"{FILTERS_TEST_NAME} has a case titled {row_id}, which is no scenario")
    for text in ("Which of B12, B13, B14 and B20 the queue page proves: none", "read-only", "one case at a time", "not `/alerts`"):
        if text not in section.replace("**", ""):
            found.append(f"the scenario's own text does not say {text!r}")
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        for path, words in cited(cells[1]):
            if react_citation.withdrawn(path):
                continue
            source = _find_file(path)
            if source is None:
                found.append(f"{row_id} cites {path}, which is not a file")
                continue
            text = read(source)
            found += [f"{row_id}: {path} does not hold {word!r}" for word in words if word not in text]
    return found


def function_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = {row["id"]: row for row in data["functions"]}
    row = rows.get(ROW)
    if row is None:
        return [f"the row {ROW} is missing"]
    scenario_ids = {item.strip() for item in row["scenario"].split(",") if item.strip()}
    section_ids = set(rows_of(section_of(data["spec_08"])))
    # RM1f's Q2 (a): B13 and B14 are the alert's page's (`alert-detail`); B12 and B20 are the watches', and stay here only until RM3a's
    # `alert-watches` row, on its own branch, takes them at merge.
    for kept in ("B12", "B20"):
        if kept not in scenario_ids:
            found.append(f"the {ROW} row's scenario has lost {kept}, which no row on this branch carries yet")
    for moved in ("B13", "B14"):
        if moved in scenario_ids:
            found.append(f"the {ROW} row still names {moved}, which is the alert's page's")
        if moved not in {i.strip() for i in rows.get("alert-detail", {}).get("scenario", "").split(",")}:
            found.append(f"the alert-detail row does not name {moved}")
    if section_ids and not section_ids <= scenario_ids:
        found.append(f"the {ROW} row's scenario does not name {sorted(section_ids - scenario_ids)}")
    if row["slice"] != "RM1":
        found.append(f"the {ROW} row's slice is {row['slice']!r}, not RM1")
    if row["route"] != ROUTE:
        found.append(f"the {ROW} row has the route {row['route']!r}: RM1f narrowed it to the queue and its filters, whole, so its route is {ROUTE}")
    if not tree_parity._row_has_page(row, data["routes"]):
        found.append(f"the tree's state does not count the {ROW} row as having its page, which RM1f made whole")
    if row["name"] != ROW_NAME:
        found.append(f"the {ROW} row's name is {row['name']!r}, not the queue's: {ROW_NAME!r}")
    # The React files the row also names are a record of where the queue was read from (0.7.5 slice D3): only the page is held.
    if "apps/pages/server/alertQueue.ts" not in row["where"]:
        found.append(f"the {ROW} row's `where` does not name the page, apps/pages/server/alertQueue.ts")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}: rows stay planned until the owner's release")
    # Which other rows carry a route is each of those pages' own scenario test's to say (a row is routed when its function is whole:
    # Help's; trends shown together's since GR4b; the alert monitoring figures' is emptied from GR3c until GR3d). Pinning the whole
    # list here broke this file each time another page's function closed or opened; what holds for every row is that Help keeps its.
    if "/help" not in {r["route"] for r in data["functions"] if r.get("route")}:
        found.append("no row has the route /help")
    for r in data["functions"]:
        # `/` is the service's own route, never in the list (`routes.yaml`): the frame's Home rows (HM1, NY1) carry it.
        if r.get("route") and r["route"] != "/" and r["route"] not in data["routes"]:
            found.append(f"the row {r['id']} has the route {r['route']!r}, which is not in the route list (I8)")
    if len(data["functions"]) != 65:
        found.append(f"FUNCTIONS.yaml has {len(data['functions'])} rows, not 65 (GR1e2, GG5e1, GG4g, GG4g2, GG4h, GG2b, GG2f2, RM1c, GR6b, GR5a1 and GR6a1, RM2a1, RM3a, RM4a, GR4d1 and FS6's reports-canvas added rows since; R124 took out two): this slice adds none")
    return found


#: The sentences of the AQ section that speak of the row's route: "the `alerts-rules-watches` row's route", or "the route names".
ROUTE_SENTENCE = re.compile(r"row's route|route names")
#: The words that say the row has a route: the route itself named as the row's, or "the route names" the first half.
CLAIMS_A_ROUTE = re.compile(rf"`{ROUTE}` is the `{ROW}` row's route|route names")


def route_claim_problems(data: dict[str, Any]) -> list[str]:
    """Scenario AQ and the row say the same of the row's route (round 7: round 6 emptied the row's route and left the scenario saying the
    row's route is `/alert-queue`, with every check green). A route that is empty is said to be empty in each sentence that speaks of it, and
    no sentence says it is the queue's; a route that is not empty is named by a sentence that speaks of it."""
    section = section_of(data["spec_08"]).replace("**", "")
    row = next((r for r in data["functions"] if r["id"] == ROW), None)
    if row is None or not section:
        return []
    sentences = [
        sentence
        for line in section.splitlines()
        for sentence in re.split(r"(?<=[.;])\s+|\s\|\s", line)
        if ROUTE_SENTENCE.search(sentence)
    ]
    if not sentences:
        return [f"scenario AQ says nothing of the {ROW} row's route: it must say what the row has"]
    found: list[str] = []
    if row["route"] == "":
        for sentence in sentences:
            if CLAIMS_A_ROUTE.search(sentence):
                found.append(f"scenario AQ says the {ROW} row's route is {ROUTE}, and FUNCTIONS.yaml's row says it is empty ({sentence.strip()[:80]!r})")
            elif "empty" not in sentence:
                found.append(f"scenario AQ speaks of the {ROW} row's route without saying it is empty, which FUNCTIONS.yaml's row says ({sentence.strip()[:80]!r})")
    else:
        found += [
            f"scenario AQ says the {ROW} row's route is empty, and FUNCTIONS.yaml's row has the route {row['route']!r} ({sentence.strip()[:80]!r})"
            for sentence in sentences
            if "empty" in sentence
        ]
        if not any(row["route"] in sentence for sentence in sentences):
            found.append(f"FUNCTIONS.yaml's {ROW} row has the route {row['route']!r} and scenario AQ does not name it")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    # The page's own path is in the tree's route list, once. Whether the list and the pages that name the GOV.UK tree agree is
    # checked in one place, `apps/pages/test/govuk/help.test.ts` (HP9), from the files themselves, so a page added to the tree
    # edits no other page's test (`test_route_pins.py`).
    found: list[str] = []
    if data["routes"].count(ROUTE) != 1:
        found.append(f"the route list {data['routes']!r} holds {ROUTE} {data['routes'].count(ROUTE)} times, not once")
    if len(set(data["routes"])) != len(data["routes"]):
        found.append("the route list names a path twice")
    return found


def source_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name in SOURCE_FILES:
        text = data["sources"].get(name, "")
        if not text:
            found.append(f"{name} is not a file")
            continue
        code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith(("*", "/*", "//")))
        for call in FILTERING_CALLS:
            if call in code:
                found.append(f"{name} calls {call.strip('.(')} on what the Conduit sent: the page filters nothing after retrieval")
        for field in EVIDENCE_FIELDS:
            if re.search(rf"\b{field}\b", code):
                found.append(f"{name} names {field}: the page draws what an alert says, never what it rests on")
    template = data["template"]
    if not template:
        found.append("views/alert-queue.njk is not a file")
    code = re.sub(r"\{#.*?#\}", "", template, flags=re.S)
    for count in TEMPLATE_COUNTS:
        if count in code:
            found.append(f"the template uses {count.strip()}: the page states no count of its own")
    for field in EVIDENCE_FIELDS:
        if re.search(rf"\b{field}\b", code):
            found.append(f"the template names {field}")
    # RM1f: the one form the template holds is the filters' GET to this page, which writes nothing.
    for form in re.findall(r"<form\b[^>]*>", code):
        if 'method="get"' not in form or f'action="{ROUTE}"' not in form:
            found.append(f"the template has a form that is not the sign-out or the filters' GET: {form}")
    return found


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    text = data["keyboard_test"]
    if not text:
        return ["test/govuk/keyboard/alert-queue.spec.ts is not a file: rule 13 asks for the tab order in the tree's folder"]
    code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("//"))
    found: list[str] = []
    if "tabOrder(page)" not in code:
        found.append("the keyboard case does not read the tab order")
    if re.search(r"\.click\(|page\.mouse", code):
        found.append("the keyboard case uses a pointer")
    return found


def fixture_problems(data: dict[str, Any]) -> list[str]:
    """The queue page's tests read the real routes' answers (RM1b): no hand-written row, alert or case is left in them."""
    found: list[str] = []
    if data["hand_written_fixture"]:
        found.append("test/govuk/alertQueueConduit.ts is still there: its hand-written rows are what the goldens replace")
    for name, text in data["fixtures"].items():
        if not text:
            found.append(f"{name} is not a file")
            continue
        code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith(("*", "/*", "//")))
        for m in ROW_LITERAL.finditer(code):
            found.append(f"{name} writes a row of its own ({m.group(0).strip()}): a page test reads the route's golden")
    for name in ("test/govuk/alert-queue.test.ts", "test/govuk/keyboard/alert-queue.spec.ts"):
        if "goldenConduit" not in data["fixtures"].get(name, ""):
            found.append(f"{name} does not read the goldens (test/support/goldenConduit.ts)")
    return found


CHECKS = (
    scenario_problems,
    citation_problems,
    function_problems,
    route_claim_problems,
    route_problems,
    source_problems,
    keyboard_problems,
    fixture_problems,
)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert PAGE_TEST.is_file()
    assert KEYBOARD_TEST.is_file(), "AQ9 names keyboard/alert-queue.spec.ts, which is not a file"
    assert "keyboard/alert-queue.spec.ts" in section_of(read(SPEC_08))


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_function_row_and_the_route_list_are_in_step() -> None:
    data = inputs()
    assert function_problems(data) == []
    assert route_problems(data) == []


def test_the_scenario_says_what_the_row_has_for_a_route() -> None:
    assert route_claim_problems(inputs()) == []


def test_the_trees_state_counts_the_row_as_covered(tmp_path: Path) -> None:
    """RM1f: every other row routed to a path of its own and listed, the tree reads complete with this row's real route, and partial with
    it emptied (so the route is what makes the row count). The rows are the real file's own; only the routes of the others are made up."""
    data = inputs()

    def state(route: str) -> str:
        rows = [dict(row) for row in data["functions"]]
        for row in rows:
            row["route"] = route if row["id"] == ROW else f"/page-of-{row['id']}"
        listed = [row["route"] for row in rows if row["route"]]
        functions, exceptions, routes = tmp_path / "f.yaml", tmp_path / "e.yaml", tmp_path / "r.yaml"
        functions.write_text(yaml.safe_dump({"functions": rows}))
        exceptions.write_text(yaml.safe_dump({"exceptions": []}))
        routes.write_text(yaml.safe_dump({"routes": listed}))
        return tree_parity.govuk_tree_state(functions, exceptions, routes)

    real_route = next(row["route"] for row in data["functions"] if row["id"] == ROW)
    assert state(real_route) == "complete"
    assert state("") == "partial", "with the route emptied the tree reads partial: the plant would be caught"


def test_the_page_source_filters_nothing_and_draws_no_evidence() -> None:
    assert source_problems(inputs()) == []


def test_the_tab_order_is_proved_in_the_trees_keyboard_folder() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_queue_page_reads_no_hand_written_rows() -> None:
    """RM1b: every case of the queue page's tests reads what the real queue route and the real case list wrote (`page_goldens`'
    `alert-queue-route` and `case-list-route`), so a page test cannot agree with an answer the route never gives (rule 15)."""
    assert fixture_problems(inputs()) == []


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _without_row(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["spec_08"] = "\n".join(line for line in data["spec_08"].splitlines() if not line.startswith(f"| {row_id} |"))

    return plant


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_section(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """A change inside the AQ section of spec/08 alone (the first `old` after its heading)."""

    def plant(data: dict[str, Any]) -> None:
        start = data["spec_08"].find(SECTION)
        assert start != -1 and old in data["spec_08"][start:], f"the plant's anchor {old!r} is not in the AQ section"
        data["spec_08"] = data["spec_08"][:start] + data["spec_08"][start:].replace(old, new, 1)

    return plant


def _in_section_all(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """Every `old` of the AQ section changed (a plant for a sentence that appears more than once)."""

    def plant(data: dict[str, Any]) -> None:
        start = data["spec_08"].find(SECTION)
        end = data["spec_08"].find("\n## ", start + 1)
        assert start != -1 and old in data["spec_08"][start:end], f"the plant's anchor {old!r} is not in the AQ section"
        data["spec_08"] = data["spec_08"][:start] + data["spec_08"][start:end].replace(old, new) + data["spec_08"][end:]

    return plant


def _in(key: str, name: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """A change inside one entry of a dict of texts (`sources`)."""

    def plant(data: dict[str, Any]) -> None:
        assert old in data[key][name], f"the plant's anchor {old!r} is not in {name}"
        # Every occurrence: a text can name its anchor more than once (a docstring, an assertion), and a plant that leaves one is no plant.
        data[key][name] = data[key][name].replace(old, new)

    return plant


def _append(key: str, name: str, extra: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data[key][name] = data[key][name] + "\n" + extra

    return plant


def _row(row_id: str, **changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r.get("id") == row_id).update(changes)

    return plant


QUEUE = "server/alertQueue.ts"
WORDS = "server/views/alertQueueWords.ts"

PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("AQ7"), scenario_problems, "no scenario AQ7"),
    ("a page test case with no scenario row", _without_row("AQ11"), scenario_problems, "titled AQ11"),
    ("a row run on the other tree", _in_section("| GOV.UK |", "| Default |"), scenario_problems, "GOV.UK tree's"),
    ("the which-scenario answer left out", _replace("spec_08", "the queue page proves: none", "the queue page proves B14"), scenario_problems, "proves: none"),
    ("the one-case-at-a-time sentence left out", _replace("spec_08", "for **one case at a time**", "for **all cases**"), scenario_problems, "one case at a time"),
    ("words a source does not hold", _replace("spec_08", '`packages/glass-shared/src/alerts/names.ts` "Rapid movement"', '`packages/glass-shared/src/alerts/names.ts` "Rapid motion"'), citation_problems, "does not hold"),
    ("the row's route emptied (RM1f)", _row(ROW, route=""), function_problems, "narrowed it to the queue"),
    ("the row's route emptied: the tree does not count it", _row(ROW, route=""), function_problems, "does not count"),
    ("the row's old name put back", _row(ROW, name="Alerts, rules, watches, connection strength"), function_problems, "not the queue's"),
    ("the row still naming B14", _row(ROW, scenario="B12, B14, B20, " + ", ".join(f"AQ{n}" for n in range(1, 21))), function_problems, "still names B14"),
    ("the scenario saying the row's route is empty", _in_section("row's route is `/alert-queue` since RM1f", "row's route stays empty since RM1f"), route_claim_problems, "says the alerts-rules-watches row's route is empty"),
    ("the scenario not naming the row's route", _in_section("row's route is `/alert-queue` since RM1f", "row's route is the queue's since RM1f"), route_claim_problems, "does not name it"),
    ("a filter row with no case in the filters' test", _replace("filters_test", 'it("AQ18: ', 'it("AQ88: '), scenario_problems, "titled AQ18"),
    ("the filter form posted", _replace("template", '<form method="get" action="/alert-queue"', '<form method="post" action="/alert-queue"'), source_problems, "filters' GET"),
    ("the scenario silent on the row's route", _in_section_all("row's route", "row's way"), route_claim_problems, "says nothing of"),
    ("the row on the wrong slice", _row(ROW, slice="R7"), function_problems, "RM1"),
    ("the row that lost the watches' scenarios before their row takes them", _row(ROW, scenario=", ".join(f"AQ{n}" for n in range(1, 21))), function_problems, "B12"),
    ("the row that does not name the page", _row(ROW, where="apps/pages/server/"), function_problems, "does not name the page"),
    ("a row marked built while its halves are not", _row(ROW, status="built"), function_problems, "status"),
    ("a second row given a route", _row("panel-frames", route="/panels"), function_problems, "not in the route list"),
    ("the route left out of the list", lambda d: d["routes"].remove(ROUTE), route_problems, "not once"),
    ("the page's path listed twice", lambda d: d["routes"].append(ROUTE), route_problems, "not once"),
    ("rows filtered after retrieval", _append("sources", QUEUE, "const shown = rows.filter((row) => row.state !== 'closed');"), source_problems, "filter"),
    ("rows cut to a page", _append("sources", QUEUE, "const shown = rows.slice(0, 20);"), source_problems, "slice"),
    ("rows sorted by the page", _append("sources", WORDS, "const ordered = rows.sort((a, b) => a.when.localeCompare(b.when));"), source_problems, "sort"),
    ("an alert's evidence named in the words", _append("sources", WORDS, "const cited = alert.citations;"), source_problems, "citations"),
    ("an alert's nodes named in the page", _append("sources", QUEUE, "const nodes = alert.referent_node_ids;"), source_problems, "referent_node_ids"),
    # Batch 4 (0.7.5): the template draws the pack's table, so the plants anchor on its call.
    ("a count in the template", _replace("template", "{{ table(", "<p>{{ rows|length }} alerts</p>{{ table("), source_problems, "count of its own"),
    ("a form that is not the sign-out", _replace("template", "{{ table(", '<form method="post" action="/alert-queue/close">{{ table('), source_problems, "not the sign-out"),
    ("a source that is not there", lambda d: d["sources"].update({QUEUE: ""}), source_problems, "is not a file"),
    ("a keyboard case that uses the pointer", _replace("keyboard_test", "tabOrder", "tabOrder(); await page.getByRole('link').click()"), keyboard_problems, "pointer"),
    ("a keyboard case that does not read the tab order", lambda d: d.update({"keyboard_test": "// nothing"}), keyboard_problems, "tab order"),
    (
        "a hand-written row kept in the page test",
        _append("fixtures", "test/govuk/alert-queue.test.ts", 'const kept = { alert: { id: "a-1", rule_id: "typology:r" }, summary: "x" };'),
        fixture_problems,
        "writes a row of its own (rule_id:)",
    ),
    ("a hand-written case kept in the keyboard case", _append("fixtures", "test/govuk/keyboard/alert-queue.spec.ts", 'const mine = aCase({ name: "x" });'), fixture_problems, "aCase("),
    ("the hand-written fixture put back", lambda d: d.update({"hand_written_fixture": "export function aRow() {}"}), fixture_problems, "still there"),
    ("the page test off the goldens", _in("fixtures", "test/govuk/alert-queue.test.ts", "goldenConduit", "fakeConduit"), fixture_problems, "does not read the goldens"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(
    label: str,
    plant: Callable[[dict[str, Any]], None],
    check: Callable[[dict[str, Any]], list[str]],
    expected: str,
) -> None:
    data = inputs()
    assert check(data) == [], f"{label}: the real inputs are not clean for this check"
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
