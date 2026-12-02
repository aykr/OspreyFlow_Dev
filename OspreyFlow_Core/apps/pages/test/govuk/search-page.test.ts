/**
 * The case's search page through the 0.7.5 test kit (batch 3, the Search builder): every state the page and its add to the graph draw,
 * against recorded Conduit answers (`test/recorded/search-results.json`, one answer changed at a time), held to the every-page rules
 * (`checkPage`) and taken with scripts off (`submit`, `follow`). `search.test.ts` and `graph-seed.test.ts` keep the page's own fixture
 * Conduit, which refuses what the real routes refuse; this file holds the page's look and its UX rows.
 *
 * Which test fails if it is broken (rule 12):
 *  - a state of the page that breaks an every-page rule (one main heading, the error summary's links, the glossary, accessibility) -> SR1a
 *  - the page or the add's answer page drawn from `tree-govuk/`, or with a raw control or a product class in place of the pack's    -> SR1b
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { checkPage } from "../kit/pageRules.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, OpenedPage, Recording } from "../kit/page.js";
import { submit } from "../kit/scriptsOff.js";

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
  });
});
