/**
 * The case's search page as the governing prototype draws it (`PROTOTYPE_FINAL_2026-12-06.html`, its `search` screen; FE5 and C1, the
 * conductor's word of 6 December 2026, 08:35; R96: "Search in the service navigation row"): the words are searched from the frame's
 * Search, which holds them on the results; the page has no words box of its own and says how to search again; its filters sit beside
 * the results, a GET form of their own that keeps the words.
 *
 * Which test fails if it is broken (rule 12):
 *  - the navigation's Search missing on the search page, or not holding the words searched                         -> SR1
 *  - a words box of the page's own, or no sentence saying where to search again                                      -> SR1
 *  - the heading not the prototype's ("Search results"), or the title not the page's                                 -> SR1
 *  - the filters not beside the results, not a GET form, losing the words, or with no button that applies them        -> SR2
 *  - a refusal of the words not linked to the box that holds them, or that box not saying why                         -> SR3
 *  - the page before any search with no way to search said                                                           -> SR4
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { searchConduit } from "./searchConduit.js";
import type { Hit, Reader, SearchCase, SearchConduit } from "./searchConduit.js";

const UNIT = "harbour-unit";
const DATASETS = [
  { id: "ds-ledger", name: "Harbour ledger" },
  { id: "ds-gate", name: "Gate camera log" },
];
const HITS: Hit[] = [
  {
    records: [{ id: "n-kestrel", type: "Organisation", properties: { name: "Kestrel Holdings" } }],
    type: "Organisation",
    band: "name_words",
    why: "Every word of the name",
    field: "Name",
    date: null,
    datasets: ["ds-ledger"],
    clearance: 1,
    terms: ["kestrel"],
  },
];
const CASES: SearchCase[] = [{ id: "c-harbour", owning_unit: UNIT, datasets: DATASETS, unnamed: [], hits: HITS }];

const conduits: SearchConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function world(): Promise<{ app: Express; cookie: string }> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: ["investigate"], levels: { "c-harbour": "author" }, clearance: 1 };
  const conduit = await searchConduit({ readers: [reader], cases: CASES });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  return { app, cookie: cookieFrom(res) };
}

const pageAt = async (w: { app: Express; cookie: string }, path: string): Promise<Document> =>
  new JSDOM((await request(w.app).get(path).set("Cookie", w.cookie)).text).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const AGAIN = "To search again, use the search bar at the top of the page.";

describe("the case's search page as the prototype draws it (FE5, C1; R96)", () => {
  it("SR1: the navigation's Search holds the words; the page has no box of its own, says where to search again, and is headed Search results", async () => {
    const w = await world();
    const d = await pageAt(w, "/cases/search?case=c-harbour&q=Kestrel");
    const nav = d.querySelector(".govuk-service-navigation form[role='search']");
    expect(nav?.getAttribute("action")).toBe("/cases/search");
    expect(nav?.querySelector<HTMLInputElement>("input[name='case']")?.value).toBe("c-harbour");
    expect(nav?.querySelector<HTMLInputElement>("input#case-bar-q")?.value).toBe("Kestrel");
    expect(d.querySelectorAll("main input[name='q']:not([type='hidden'])")).toHaveLength(0);
    expect(words(d.querySelector("main [data-search-again]"))).toBe(`For “Kestrel”. ${AGAIN}`);
    expect(Array.from(d.querySelectorAll("h1")).map(words)).toEqual(["Search results"]);
    expect(words(d.querySelector("title"))).toMatch(/^Search results/);
    // One search landmark on the page: the frame's.
    expect(d.querySelectorAll("[role='search']")).toHaveLength(1);
  });

  it("SR2: the filters sit beside the results, a GET form of their own keeping the words, applied by Filter", async () => {
    const w = await world();
    const d = await pageAt(w, "/cases/search?case=c-harbour&q=Kestrel");
    const side = d.querySelector("main .search-layout__side");
    const results = d.querySelector("main .search-layout__results");
    expect(side).not.toBeNull();
    expect(results).not.toBeNull();
    const form = side?.querySelector("form.search-filters");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/cases/search");
    expect(form?.querySelector<HTMLInputElement>("input[type='hidden'][name='q']")?.value).toBe("Kestrel");
    expect(form?.querySelector<HTMLInputElement>("input[type='hidden'][name='case']")?.value).toBe("c-harbour");
    expect(Array.from(form?.querySelectorAll<HTMLInputElement>("input[type='checkbox'][name='dataset']") ?? []).map((i) => i.value)).toContain("ds-ledger");
    expect(form?.querySelectorAll("input[name='from-day'], input[name='to-day']")).toHaveLength(2);
    expect(Array.from(form?.querySelectorAll("button") ?? []).map(words)).toEqual(["Filter"]);
    expect(results?.querySelector("table")).not.toBeNull();
    // Side first, as the prototype reads: the filters, then the results.
    expect((side as Element).compareDocumentPosition(results as Element) & 4).toBe(4);
  });

  it("SR3: words refused are said at the top and by the navigation's box, which the summary links to", async () => {
    const w = await world();
    const d = await pageAt(w, "/cases/search?case=c-harbour&q=");
    const summary = d.querySelector("main .govuk-error-summary");
    expect(summary?.querySelector("a")?.getAttribute("href")).toBe("#case-bar-q");
    expect(words(summary)).toContain("Enter the words to search for");
    const box = d.querySelector(".govuk-service-navigation input#case-bar-q");
    const said = (box?.getAttribute("aria-describedby") ?? "").split(/\s+/).map((id) => words(d.getElementById(id))).join(" ");
    expect(said).toContain("Enter the words to search for");
    expect(words(d.querySelector("title"))).toMatch(/^Error: /);
  });

  it("SR4: before any search, the page says to search with the bar at the top; the bar is there, empty", async () => {
    const w = await world();
    const d = await pageAt(w, "/cases/search?case=c-harbour");
    expect(d.querySelector<HTMLInputElement>(".govuk-service-navigation input#case-bar-q")?.value ?? "").toBe("");
    expect(words(d.querySelector("main [data-search-again]"))).toBe("Search this case with the search bar at the top of the page.");
    expect(d.querySelectorAll("main input[name='q']:not([type='hidden'])")).toHaveLength(0);
  });
});
