/**
 * The case's search page through the 0.7.5 test kit (batch 3, the Search builder): every state the page and its add to the graph draw,
 * against recorded Conduit answers (`test/recorded/search-results.json`, one answer changed at a time), held to the every-page rules
 * (`checkPage`) and taken with scripts off (`submit`, `follow`). `search.test.ts` and `graph-seed.test.ts` keep the page's own fixture
 * Conduit, which refuses what the real routes refuse; this file holds the page's look and its UX rows.
 *
 * Which test fails if it is broken (rule 12):
 *  - a state of the page that breaks an every-page rule (one main heading, the error summary's links, the glossary, accessibility) -> SR1a
 *  - the page or the add's answer page drawn from `tree-govuk/`, or with a raw control or a product class in place of the pack's    -> SR1b
 *  - a date of the filter as one box, or its day, month and year not one group on one line with a legend and a hint (REQ-013)       -> SR2a
 *  - a date's parts lost from the form after a search by the form, or a refused date not linked to its own day field               -> SR2b
 *  - (what the Conduit is sent from the parts is `search.test.ts` SP1's, which reads the body)
 *  - an add from a hit that leaves the person with no way back to the same search, with its words (REQ-069)                       -> SR3a
 *  - the add's message not naming what was added and what to do next, not announced, set over the results, or said twice (REQ-028) -> SR3b
 *  - a search refused for want of a right said as Page not found, or the right's refusal telling one case from another; a case
 *    refused told apart from a path nothing serves (rule 3)                                                                        -> SR4a
 *  - an add refused for want of the right or of the case's level that does not say whom to ask (REQ-044)                          -> SR4b
 *  - a list under the search box (the page's own, or the browser's remembered entries) whose choosing does not search as Enter
 *    does, or Enter in the box submitting anything but Search (REQ-068)                                                            -> SR5
 *  - an action of the page that needs a script: a link to `#` or `javascript:`, a button that submits nothing (the kit's own
 *    `submit` and `follow` are shown red in `test/kit/kit-scripts-off.test.ts`)                                                    -> SR6
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { announced, checkPage } from "../kit/pageRules.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, OpenedPage, Recording } from "../kit/page.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { request } from "../support/http.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CASE = "c-quay";
const SEARCH = `POST /v1/investigations/${CASE}/search`;
const ADD = `POST /v1/investigations/${CASE}/working-set/add-by-ids`;
const LEVELS = "GET /v1/investigations";
const FIRST = `/cases/search?case=${CASE}`;
const RESULTS = `/cases/search?case=${CASE}&q=harbour`;

afterEach(closeAll);

/** The recording with each of `changed` in place of the answer to the same request. */
function changed(...answers: Answer[]): Recording {
  const base = recording("search-results");
  const asked = new Set(answers.map((a) => a.request));
  return { about: base.about, answers: [...base.answers.filter((a) => !asked.has(a.request)), ...answers] };
}

const levelAnswer = (level: string): Answer => ({ request: LEVELS, status: 200, body: [{ id: CASE, name: "Quay lights", level, created_at: "2026-10-02T09:05:00Z", created_by: "sub-kit-search", domains: ["fibo"] }] });

/** The search's own answer with `results` and the counts emptied. */
function noResults(): Answer {
  const answer = recording("search-results").answers.find((a) => a.request === SEARCH) as Answer;
  const body = answer.body as Record<string, unknown>;
  return { request: SEARCH, status: 200, body: { ...body, nodes: [], total: 0, groups: [], filters: { datasets: [], dates: null }, results: [] } };
}

function doc(page: Pick<OpenedPage, "html">): Document {
  return new JSDOM(page.html).window.document;
}

/** Each state of the page and of an add from a hit, opened as the kit opens a page, and the add taken by its form. */
async function states(): Promise<[string, OpenedPage, number][]> {
  return [
    ["the first visit", await openPage(FIRST, { recording: "search-results" }), 200],
    ["an Editor's results", await openPage(RESULTS, { recording: "search-results" }), 200],
    ["a Viewer's results", await openPage(RESULTS, { recording: changed(levelAnswer("viewer")) }), 200],
    ["no results", await openPage(RESULTS, { recording: changed(noResults()) }), 200],
    [
      "a search refused (422)",
      await openPage(RESULTS, { recording: changed({ request: SEARCH, status: 422, body: { detail: [{ type: "string_too_short", loc: ["body", "query"], msg: "short", input: "", ctx: { min_length: 1 } }] } }) }),
      422,
    ],
    ["could not be read", await openPage(RESULTS, { recording: changed({ request: SEARCH, status: 500, body: { detail: "boom" } }) }), 502],
    ["the add refused for the level (403)", await openAdd(403,{ detail: "editor access is needed on this case; this account has viewer" }), 403],
    ["the add past the cap (409)", await openAdd(409, { error: "limit_exceeded", cap_kind: "nodes", cap: 50000, would_be: 50001, options: ["save_as_view"] }), 409],
    ["the add failed", await openAdd(500, { detail: "boom" }), 502],
  ];
}

/** The search page, then its first hit's add with the add-by-ids route answering `status` and `body`. */
async function openAdd(status: number, body: unknown): Promise<OpenedPage> {
  const page = await openPage(RESULTS, { recording: changed({ request: ADD, status, body }) });
  return submit(page, { button: "Add to the case's graph" }, {});
}

describe("the case's search page through the kit", () => {
  it("SR1a: each state of the page and of an add from a hit keeps every every-page rule", async () => {
    for (const [name, page, status] of await states()) {
      expect(page.status, name).toBe(status);
      await expect(checkPage(page), name).resolves.toBeUndefined();
    }
    // Nine pages opened and each checked for accessibility: past the five-second default under a loaded run.
  }, 60_000);

  it("SR1b: the page and the add's answer page are drawn from views/ on the pack's components: one main action per form, no raw control or product class", async () => {
    for (const name of ["search", "graph-seed"]) {
      expect(existsSync(join(PAGES_DIR, "views", `${name}.njk`)), `views/${name}.njk`).toBe(true);
      expect(existsSync(join(PAGES_DIR, "tree-govuk", `${name}.njk`)), `tree-govuk/${name}.njk`).toBe(false);
    }
    const page = await openPage(RESULTS, { recording: "search-results" });
    const d = doc(page);
    const main = d.querySelector("main") as HTMLElement;
    const search = Array.from(main.querySelectorAll("button")).find((b) => (b.textContent ?? "").trim() === "Search") as HTMLButtonElement;
    expect(search.classList.contains("govuk-button")).toBe(true);
    expect(search.classList.contains("govuk-button--secondary")).toBe(false);
    const adds = Array.from(main.querySelectorAll("form.search-add button"));
    expect(adds).toHaveLength(3);
    for (const add of adds) expect(add.className).toContain("govuk-button--secondary");
    for (const form of Array.from(main.querySelectorAll("form"))) {
      const primaries = Array.from(form.querySelectorAll("button")).filter((b) => !b.classList.contains("govuk-button--secondary"));
      expect(primaries.length, form.getAttribute("action") ?? "").toBeLessThanOrEqual(1);
    }
    const productClasses = Array.from(main.querySelectorAll("[class]")).flatMap((el) => Array.from(el.classList)).filter((c) => /^(btn|btn--.*|input|checkbox|table|caption|error-summary)$/.test(c));
    expect(productClasses).toEqual([]);
    expect(main.querySelector("table")?.classList.contains("govuk-table")).toBe(true);
  }, 30_000);
});

/** Each date of the filter as the page draws it: its group's legend and hint, and its fields in order, each by label and name. */
function datesOf(page: Pick<OpenedPage, "html">): { legend: string; hint: string; oneLine: boolean; fields: [string, string, string][] }[] {
  const main = doc(page).querySelector("main") as HTMLElement;
  return Array.from(main.querySelectorAll("fieldset"))
    .filter((set) => set.querySelector("input[type=text]") !== null)
    .map((set) => {
      const inputs = Array.from(set.querySelectorAll<HTMLInputElement>("input[type=text]"));
      // One line: the pack's date input holds the three fields side by side; a field each in its own form group stacks them.
      const line = inputs[0]?.closest(".govuk-date-input");
      const described = (set.getAttribute("aria-describedby") ?? "").split(/\s+/).map((id) => main.querySelector(`[id="${id}"]`)?.textContent?.trim() ?? "");
      return {
        legend: (set.querySelector("legend")?.textContent ?? "").trim(),
        hint: described.find((text) => text.startsWith("For example")) ?? "",
        oneLine: line !== null && line !== undefined && inputs.every((input) => line.contains(input)),
        fields: inputs.map((input): [string, string, string] => [(main.querySelector(`label[for="${input.id}"]`)?.textContent ?? "").trim(), input.name, input.value]),
      };
    });
}

describe("the date filter as a day, a month and a year (REQ-013)", () => {
  it("SR2a: From and To are each a group with a legend and a hint, its day, month and year on one line; no date is one box", async () => {
    const page = await openPage(FIRST, { recording: "search-results" });
    expect(datesOf(page)).toEqual([
      { legend: "From date", hint: "For example, 30 11 2026", oneLine: true, fields: [["Day", "from-day", ""], ["Month", "from-month", ""], ["Year", "from-year", ""]] },
      { legend: "To date", hint: "For example, 30 11 2026", oneLine: true, fields: [["Day", "to-day", ""], ["Month", "to-month", ""], ["Year", "to-year", ""]] },
    ]);
    const names = Array.from(doc(page).querySelectorAll("main input")).map((input) => input.getAttribute("name"));
    expect(names).not.toContain("from");
    expect(names).not.toContain("to");
    await checkPage(page);
  }, 30_000);

  it("SR2b: a search by the form keeps each part in its field; a date the route refuses is said in the summary and linked to its day", async () => {
    const first = await openPage(FIRST, { recording: "search-results" });
    const searched = await submit(first, { button: "Search" }, { q: "harbour", "from-day": "1", "from-month": "3", "from-year": "2026", "to-day": "12", "to-month": "4", "to-year": "2026" });
    expect(searched.status).toBe(200);
    expect(new URL(searched.url, "https://pages.test").searchParams.get("from-day")).toBe("1");
    expect(datesOf(searched).map((d) => d.fields.map(([, , value]) => value))).toEqual([["1", "3", "2026"], ["12", "4", "2026"]]);
    await checkPage(searched);

    const refusal = { request: SEARCH, status: 422, body: { detail: [{ type: "date_from_datetime_parsing", loc: ["body", "filters", "date_from"], msg: "Input should be a valid date", input: "2026-02-31" }] } };
    const refused = await openPage(`${FIRST}&q=harbour&from-day=31&from-month=2&from-year=2026`, { recording: changed(refusal) });
    expect(refused.status).toBe(422);
    const d = doc(refused);
    const link = d.querySelector(".govuk-error-summary a") as HTMLAnchorElement;
    expect([link.textContent?.trim(), link.getAttribute("href")]).toEqual(["The From date must be a real date, for example 30 11 2026", "#search-from-day"]);
    expect(d.getElementById("search-from-error")?.textContent).toContain("The From date must be a real date");
    expect(datesOf(refused)[0]?.fields.map(([, , value]) => value)).toEqual(["31", "2", "2026"]);
    // KNOWN DEFECT, pinned and reported to the batch lead (2 December 2026): the pack's dateInput (`packages/themes/govuk/ui/`,
    // the lead's 50c2e0a3e) says the summary links to `#<id>-day` but gives the day field no `aria-describedby` naming the date's
    // message, so the kit's REQ-008 rule finds the link going to no field that shows its own message. This page may not change the
    // component. When it is mended this assertion turns red: replace it with `await checkPage(refused);`.
    await expect(checkPage(refused)).rejects.toThrow(/breaks 1 every-page rule\(s\):\nREQ-008: the summary's "The From date must be a real date, for example 30 11 2026" goes to no field showing its own message$/);
  }, 30_000);
});

/** The first hit's *Add to the case's graph* (its button's words: each hit's own name is its label for a screen reader). */
const addFirst = (page: OpenedPage): Promise<OpenedPage> => submit(page, { button: "Add to the case's graph" }, {});

/** Where the add's message sits: inside the main landmark, before the table of results, and not a dialog or a pop-over. */
function messagePlace(page: OpenedPage, words: string): string {
  const d = doc(page);
  const main = d.querySelector("main") as HTMLElement;
  const holder = Array.from(main.querySelectorAll("p, div")).find((el) => (el.textContent ?? "").replace(/\s+/g, " ").includes(words) && el.querySelector("p, div") === null);
  if (!holder) return "not on the page";
  if (holder.closest("dialog, [role='dialog'], [popover]")) return "in a dialog";
  const table = main.querySelector("table");
  if (table && !(holder.compareDocumentPosition(table) & 4)) return "after the results";
  return "before the results";
}

describe("after Add to the case's graph (REQ-069 and REQ-028)", () => {
  it("SR3a: the add leaves the person on the same search, with its words, and a link that opens the case's graph", async () => {
    const page = await openPage(RESULTS, { recording: "search-results" });
    page.conduit.calls.splice(0);
    const after = await addFirst(page);
    expect(page.conduit.calls.filter((c) => c === ADD)).toHaveLength(1);
    // The fault confirmed on 2 December: the add went to the case's graph, whose page links only to Home.
    expect(after.url).toBe(RESULTS);
    expect(after.status).toBe(200);
    expect(doc(after).querySelector("main table caption")?.textContent).toContain("Results for ‘harbour’");
    expect((doc(after).querySelector("main input[name='q']") as HTMLInputElement).value).toBe("harbour");
    const graph = Array.from(doc(after).querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === "Open the case's graph");
    expect(graph?.getAttribute("href")).toBe(`/cases/graph?case=${CASE}`);
    await checkPage(after);
  }, 30_000);

  it("SR3b: the message names what was added, or what could not be and that nothing needs doing; it is announced, sits before the results, and is said once", async () => {
    const added = await addFirst(await openPage(RESULTS, { recording: "search-results" }));
    const addedWords = "Harbour office has been added to the case's graph.";
    expect(announced(added.html)).toContain(addedWords);
    expect(messagePlace(added, addedWords)).toBe("before the results");
    await checkPage(added);
    const again = await request(added.app).get(RESULTS).set("Cookie", added.cookie);
    expect(again.text).not.toContain("has been added");

    const notShown = changed({ request: ADD, status: 200, body: { not_shown: 1, outcome: { delta: { nodes: [], links: [] } } } });
    const refused = await addFirst(await openPage(RESULTS, { recording: notShown }));
    const refusedWords = "Harbour office could not be added to the case's graph. Nothing has changed, and there is nothing you need to do.";
    expect(refused.url).toBe(RESULTS);
    expect(announced(refused.html)).toContain(refusedWords);
    expect(messagePlace(refused, refusedWords)).toBe("before the results");
    expect(refused.text).not.toMatch(/nd-harbour|hidden|not found|not shown/i);
    await checkPage(refused);
    const later = await request(refused.app).get(RESULTS).set("Cookie", refused.cookie);
    expect(later.text).not.toContain("could not be added");
  }, 30_000);
});

const RIGHT_REFUSAL = { detail: { error: "right_required", right: "investigate" } };

/** The words of the main landmark, one space between. */
const mainWords = (page: Pick<OpenedPage, "html">): string => (doc(page).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("a refusal for want of a right says which, and whom to ask (REQ-044)", () => {
  it("SR4a: a search refused for want of the right to investigate says so, never Page not found; a case refused stays the not-found page", async () => {
    const refused = await openPage(RESULTS, { recording: changed({ request: SEARCH, status: 403, body: RIGHT_REFUSAL }) });
    expect(refused.status).toBe(403);
    const words = mainWords(refused);
    expect(words).toContain("Searching a case needs the right to investigate, which your account does not hold.");
    expect(words).toContain("Ask an administrator to give you the right to investigate.");
    expect(words).not.toMatch(/Page not found|could not be found/);
    expect(announced(refused.html)).toContain("needs the right to investigate");
    await checkPage(refused);
    // The right is checked before the case (`require_right` runs first): any case named is answered alike, so nothing of the case is told.
    const elsewhere = `/cases/search?case=c-nope&q=harbour`;
    const other = await openPage(elsewhere, { recording: { answers: [...recording("search-results").answers, { request: "POST /v1/investigations/c-nope/search", status: 403, body: RIGHT_REFUSAL }] } });
    expect(mainWords(other).replace("c-nope", "c-quay")).toBe(words);
    // Rule 3: a case the person may not see, or that does not exist, is still the page of a path nothing serves.
    const hidden = await openPage(RESULTS, { recording: changed({ request: SEARCH, status: 404, body: { error: "investigation_not_found" } }) });
    expect([hidden.status, mainWords(hidden)]).toEqual([404, expect.stringContaining("That page could not be found.")]);
  }, 30_000);

  it("SR4b: an add refused for want of the right asks an administrator; one refused for the case's level asks the case's Author", async () => {
    const right = await openAdd(403, RIGHT_REFUSAL);
    expect(right.status).toBe(403);
    expect(mainWords(right)).toContain("You need the right to investigate to change the case's graph. Ask an administrator to give it to you.");
    await checkPage(right);
    const level = await openAdd(403, { detail: "editor access is needed on this case; this account has viewer" });
    expect(level.status).toBe(403);
    expect(mainWords(level)).toContain("You need the Editor level on this case to change its graph. Ask the case's Author to give it to you.");
    await checkPage(level);
  }, 30_000);
});

describe("the search box offers nothing whose choosing does other than Enter (REQ-068)", () => {
  it("SR5: the page offers no suggestion, the browser is asked to offer none, and Enter in the box is the form's one Search", async () => {
    for (const page of [await openPage(FIRST, { recording: "search-results" }), await openPage(RESULTS, { recording: "search-results" })]) {
      const d = doc(page);
      const box = d.getElementById("search-words") as HTMLInputElement;
      // No list of the page's own: no datalist, no combobox, no script but the page's data block.
      expect(box.getAttribute("list")).toBeNull();
      expect(d.querySelectorAll("datalist, [role='combobox'], [role='listbox'], [aria-autocomplete]")).toHaveLength(0);
      expect(d.querySelectorAll("main script, script[src*='search']")).toHaveLength(0);
      // The browser's remembered entries are the one list that could sit under the box: choosing one fills it and searches nothing.
      expect(box.getAttribute("autocomplete")).toBe("off");
      // Enter in a box submits its form by the form's first submit button: here the one there is, Search.
      const form = box.form as HTMLFormElement;
      const submits = Array.from(form.querySelectorAll("button, input[type=submit]")).filter((b) => (b.getAttribute("type") ?? "submit") === "submit");
      expect(submits.map((b) => (b.textContent ?? "").trim())).toEqual(["Search"]);
    }
  }, 30_000);
});

describe("every action of the page with scripts off", () => {
  it("SR6: Search, the pages of results, Start a new search, Add, Open the case's graph and the ways back, each by the form or the link alone", async () => {
    // Search by the form (SR2b takes it with the dates) and each hit's Add (SR3a) are submitted the same way; here the links.
    const searchAnswer = recording("search-results").answers.find((a) => a.request === SEARCH) as Answer;
    const more = changed({ request: SEARCH, status: 200, body: { ...(searchAnswer.body as Record<string, unknown>), more: true } });
    const first = await submit(await openPage(FIRST, { recording: more }), { button: "Search" }, { q: "harbour" });
    const asked = new URL(first.url, "https://pages.test");
    expect([first.status, asked.pathname, asked.searchParams.get("q")]).toEqual([200, "/cases/search", "harbour"]);
    const second = await follow(first, "Next page");
    expect([second.status, new URL(second.url, "https://pages.test").searchParams.get("page")]).toEqual([200, "2"]);
    // The recording answers one page whatever is asked: the second page's own answer draws its "Previous page".
    const onSecond = await openPage(`${RESULTS}&page=2`, { recording: changed({ request: SEARCH, status: 200, body: { ...(searchAnswer.body as Record<string, unknown>), page: 2 } }) });
    const back = await follow(onSecond, "Previous page");
    expect([back.status, new URL(back.url, "https://pages.test").searchParams.get("page")]).toEqual([200, "1"]);
    const none = await openPage(RESULTS, { recording: changed(noResults()) });
    const fresh = await follow(none, "Start a new search");
    expect([fresh.status, fresh.url]).toEqual([200, FIRST]);
    const added = await addFirst(await openPage(RESULTS, { recording: "search-results" }));
    // The links that leave the page go to real addresses (the kit refuses `#` and `javascript:`); the pages they open are their own.
    for (const [words, href] of [["Open the case's graph", `/cases/graph?case=${CASE}`], ["Back to this case", `/cases?case=${CASE}`], ["Back to Home", "/"]] as const) {
      const link = Array.from(doc(added).querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === words);
      expect(link?.getAttribute("href"), words).toBe(href);
    }
    expect((await follow(added, "Back to Home")).url).toBe("/");
  }, 30_000);
});
