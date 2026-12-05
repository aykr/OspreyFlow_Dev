/**
 * 0.7.5 group 4, GRAPH (d): the live graph page's server drawing, laid out as the owner's ruling R79 and the agreed design have it
 * (wave2f screen 2; the design-gap table's rows 4 and 6 to 10). What the browser measures (the canvas filling the window, the legend, zoom
 * and selection bar on the canvas, the side column held in view) is `test/govuk/graph-layout.spec.ts`'s; this file holds what the server
 * draws, with scripts off as with them. Opened with the kit against recorded Conduit answers, synthetic throughout.
 *
 * Which test fails if it is broken (rule 12):
 *  - the graph page held to GOV.UK's 960px column, where a working page uses the window's width (row 4)                       -> GL1
 *  - the case's title, the Graph | Map switch and the jumps on more than one row (A)                                           -> GL1
 *  - the jumps a list of ten lines again, or a tool lost from the page, or its whole name lost (the link's name says it all)   -> GL2
 *  - a tool for which the person lacks the right offered on the line, or the sentence that says why gone                       -> GL2
 *  - the timeline folded when the case has dated events, or open when it has none (R79 point 5)                               -> GL3
 *  - a section under the graph whose fold says only its name, not what it holds (E)                                           -> GL4
 *  - the item chosen on the graph shown in a list under the canvas, not in the side column's Inspector (row 8)                -> GL5
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { closeMatched, openMatched } from "./matchConduit.js";
import type { MatchedAnswer, MatchedRecording } from "./matchConduit.js";

afterEach(closeAll);
afterEach(closeMatched);

const GRAPH = "/cases/graph?case=c-harbour";
const TIMELINE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "recorded", "graph-timeline.json"), "utf8")) as MatchedRecording;

const docOf = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** What a sighted reader sees of an element: its words less the parts drawn for a screen reader alone. */
const seen = (el: Element | null | undefined): string => {
  if (!el) return "";
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll(".govuk-visually-hidden").forEach((hidden) => hidden.remove());
  return words(copy);
};
const withRights = (...held: string[]): Recording => {
  const base = recording("graph");
  return { ...base, answers: base.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: held } } : a)) };
};

describe("the live graph page's layout (G4 GRAPH d)", () => {
  it("GL1: a working page at the window's width, with the case's title, the Graph | Map switch and the jumps in one title row", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const doc = docOf(page.html);
    // Row 4 (the owner's answer 3 of 10:37): the graph is a working page, so its column is the window's, less the gutters.
    expect(doc.querySelector("main")?.closest(".app-width-container--full")).not.toBeNull();
    // A: one title row, in this order.
    const row = doc.querySelector("main .live-graph__title-row");
    expect(row).not.toBeNull();
    const parts = Array.from(row?.children ?? []);
    expect(parts.map((p) => p.tagName.toLowerCase())).toEqual(["h1", "nav", "nav"]);
    expect(parts[0]?.textContent).toBe("Live graph: Harbour watch");
    expect(parts[1]?.classList.contains("app-graph-map-switch")).toBe(true);
    expect(parts[2]?.classList.contains("live-graph__tools")).toBe(true);
    await checkPage(page);
  });

  it("GL2: the jumps are one line of four, each link named in full, and More tools holds the rest, every one there with scripts off", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const doc = docOf(page.html);
    const tools = doc.querySelector("main nav.live-graph__tools");
    // The list's heading names the landmark for a screen reader; the row shows none.
    expect(tools?.getAttribute("aria-labelledby")).toBe("graph-tools-heading");
    expect(doc.querySelector("#graph-tools-heading")?.classList.contains("govuk-visually-hidden")).toBe(true);
    const line = Array.from(tools?.querySelectorAll(".live-graph__jumps-line > li > a") ?? []);
    expect(line.map((a) => seen(a))).toEqual(["Where to start", "Find connections", "Find paths", "Saved views"]);
    // Each link's whole name is its words (the visible ones first, WCAG 2.5.3): nothing lost to the short line.
    expect(line.map((a) => words(a))).toEqual([
      "Where to start: the most connected items and starter questions",
      "Find connections between two items",
      "Find paths between two items",
      "Saved views, each with its matrix view",
    ]);
    const more = tools?.querySelector("details.live-graph__more");
    expect(more?.hasAttribute("open")).toBe(false);
    expect(words(more?.querySelector("summary"))).toBe("More tools");
    expect(Array.from(more?.querySelectorAll("a") ?? []).map((a) => [words(a), a.getAttribute("href")])).toEqual([
      ["Build a query, with measures and cross-filter (query builder)", "/cases/patterns?case=c-harbour"],
      ["Explore the case", "/cases/explore?case=c-harbour"],
      ["Add many items to the graph by their identifiers", "/cases/graph/add?case=c-harbour"],
      ["Neighbourhood risk of an item", "/cases/risk?case=c-harbour"],
      ["Connection strength", "/connection-strength?case=c-harbour"],
      ["History and restore", "/cases/history?case=c-harbour"],
    ]);
    // A reader without the right to investigate: the line holds Saved views alone, and the sentence says why the rest are not offered.
    const without = await openPage(GRAPH, { recording: withRights() });
    const theirs = docOf(without.html).querySelector("main nav.live-graph__tools");
    expect(Array.from(theirs?.querySelectorAll(".live-graph__jumps-line > li > a") ?? []).map((a) => seen(a))).toEqual(["Saved views"]);
    expect(words(theirs)).toContain("need the right to investigate, which your account does not hold.");
  });

  it("GL3: the timeline is open when the case has dated events, and folded when it has none", async () => {
    const dated = await openMatched(GRAPH, TIMELINE);
    expect(docOf(dated.html).querySelector("#graph-timeline-fold")?.hasAttribute("open")).toBe(true);
    const empty = { bucketing: "fixed_interval", buckets: [], total: 0 };
    const none: MatchedRecording = {
      ...TIMELINE,
      answers: [
        ...TIMELINE.answers.map((a: MatchedAnswer) => (a.request === "POST /v1/analytics/histogram" ? { ...a, body: a.when?.["bucketing"] === "weekday_hour" ? { bucketing: "weekday_hour", buckets: [], total: 0 } : empty } : a)),
        { request: "GET /v1/investigations/c-harbour/events/holders", status: 200, body: { has_events: false, held_by: [] } },
      ],
    };
    const undated = await openMatched(GRAPH, none);
    const fold = docOf(undated.html).querySelector("#graph-timeline-fold");
    expect(words(fold?.querySelector("summary"))).toBe("Timeline: no dated events");
    expect(fold?.hasAttribute("open")).toBe(false);
  });

  it("GL4: each section under the graph says in its fold what it holds", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const doc = docOf(page.html);
    const summaries = Array.from(doc.querySelectorAll("#graph-below details > summary")).map((s) => words(s));
    expect(summaries).toEqual(["Matrix view: the graph's items and links, as two tables", "Match strictness: Balanced", "Saved views of this case: 2 saved views"]);
  });

  it("GL5: the item chosen on the graph is shown in the side column's Inspector, above the inspector's parts, not under the canvas", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const doc = docOf(page.html);
    const chosen = doc.querySelector("#live-graph-panel");
    expect(chosen?.closest("[data-panel-body='inspector']")).not.toBeNull();
    expect(doc.querySelector("#live-graph #live-graph-panel")).toBeNull();
    // With scripts off nothing can be chosen on the graph, so the module shows it; the inspector's own drawing is what is there.
    expect(chosen?.hasAttribute("hidden")).toBe(true);
    const inspector = doc.querySelector("#inspector");
    expect(chosen && inspector ? chosen.compareDocumentPosition(inspector) & 4 : 0).toBe(4);
  });
});
