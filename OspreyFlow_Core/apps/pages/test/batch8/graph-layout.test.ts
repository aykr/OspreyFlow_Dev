/**
 * 0.7.5 group 4, GRAPH (d): the live graph page's server drawing, laid out as the owner's ruling R79 and the agreed design have it
 * (wave2f screen 2; the design-gap table's rows 4 and 6 to 10). What the browser measures (the canvas filling the window, the legend, zoom
 * and selection bar on the canvas, the side column held in view) is `test/govuk/graph-layout.spec.ts`'s; this file holds what the server
 * draws, with scripts off as with them. Opened with the kit against recorded Conduit answers, synthetic throughout.
 *
 * Which test fails if it is broken (rule 12):
 *  - the graph page held to GOV.UK's 960px column, where a working page uses the window's width (row 4)                       -> GL1
 *  - the case's title and the jumps on more than one row (A; the views are the case's tabs, FE2)                                       -> GL1
 *  - the jumps a list of ten lines again, or a tool lost from the page, or its whole name lost (the link's name says it all)   -> GL2
 *  - a tool for which the person lacks the right offered on the line, or the sentence that says why gone                       -> GL2
 *  - the timeline folded when the case has dated events, or open when it has none (R79 point 5)                               -> GL3
 *  - a section under the graph whose fold says only its name, not what it holds (E)                                           -> GL4
 *  (The item chosen on the graph in the side column's Inspector, row 8, is the module's move, so its proof is the browser's: GLB4.)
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
  it("GL1: a working page at the window's width: the case's name, its views' tabs and its row of links, then the toolbar, with no title row of the graph's own", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const doc = docOf(page.html);
    // Row 4 (the owner's answer 3 of 10:37): the graph is a working page, so its column is the window's, less the gutters.
    expect(doc.querySelector("main")?.closest(".app-width-container--full")).not.toBeNull();
    // FC2 (the final prototype's `graph` screen; the conductor's comparison of 09:38): one row of the case's links, no "Live graph: …"
    // heading, no sentence under it, no second row of jumps.
    expect(doc.querySelector("main .live-graph__title-row")).toBeNull();
    expect(doc.querySelector("main .live-graph__jumps-line")).toBeNull();
    expect(doc.querySelector("main .live-graph__lede")).toBeNull();
    // Its heading stays for a screen reader alone, the h2 under the case's name (FE1, the owner's ruling (b)), and nothing shows it.
    const heading = Array.from(doc.querySelectorAll("main h2")).find((h) => words(h) === "Live graph: Harbour inquiry");
    expect(heading?.classList.contains("govuk-visually-hidden")).toBe(true);
    // The Graph | Map switch is the case's views' tabs (FE2), in the one row (P3), then the graph's toolbar.
    expect(doc.querySelector("main .app-graph-map-switch")).toBeNull();
    const tabs = doc.querySelector("main nav[aria-label='This case']");
    const row = doc.querySelector("main nav[aria-label='This case']");
    const toolbar = doc.querySelector("main .live-graph__toolbar");
    expect(tabs).not.toBeNull();
    expect(row).not.toBeNull();
    expect(toolbar).not.toBeNull();
    // P3 (R225): one row, so the tabs and the case's links are one nav.
    expect(tabs).toBe(row);
    expect(((row as Element).compareDocumentPosition(toolbar as Element) & 4) !== 0).toBe(true);
    await checkPage(page);
  });

  it("GL2 (P3, R225): the graph's own tools are its toolbar's Tools, each once, every one there with scripts off, none in the case's row; a reader without investigate is told why", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const doc = docOf(page.html);
    const row = doc.querySelector("main nav[aria-label='This case']");
    const rowHrefs = Array.from(row?.querySelectorAll("a") ?? []).map((a) => a.getAttribute("href") ?? "");
    for (const tool of ["/cases/paths?case=c-harbour", "/cases/connections?case=c-harbour", "/connection-strength?case=c-harbour", "/cases/risk?case=c-harbour"]) expect(rowHrefs).not.toContain(tool);
    const tools = doc.querySelector(".live-graph__toolbar details");
    expect(tools?.hasAttribute("open")).toBe(false);
    expect(tools?.hasAttribute("hidden")).toBe(false);
    expect(words(tools?.querySelector("summary"))).toBe("Tools");
    const hrefs = Array.from(tools?.querySelectorAll("a") ?? []).map((a) => a.getAttribute("href") ?? "");
    // The risk and Connection strength among them (FC1, C-0154 Q1: no Saved views).
    expect(hrefs).toEqual(expect.arrayContaining(["/cases/risk?case=c-harbour", "/connection-strength?case=c-harbour"]));
    expect(hrefs.filter((h) => h.startsWith("/cases/views"))).toEqual([]);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    // A reader without the right to investigate: the graph is the case's 404 page for them (R151, superseding R103 here; its rights
    // read), with no word of the right and none of the tools.
    const without = await openPage(GRAPH, { recording: withRights() });
    expect(without.status).toBe(404);
    const theirs = docOf(without.html);
    expect(words(theirs.querySelector("main"))).toContain("If you typed the web address, check it is correct.");
    expect(words(theirs.querySelector("main"))).not.toMatch(/investigate|right/i);
    const theirHrefs = Array.from(theirs.querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
    for (const asks of ["/cases/paths?case=c-harbour", "/cases/connections?case=c-harbour", "/connection-strength?case=c-harbour", "/cases/views?case=c-harbour"]) expect(theirHrefs).not.toContain(asks);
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
    expect(words(fold?.querySelector("summary"))).toBe("Timeline · no dated events");
    expect(fold?.hasAttribute("open")).toBe(false);
  });

  it("GL4: each section under the graph says in its fold what it holds", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const doc = docOf(page.html);
    const summaries = Array.from(doc.querySelectorAll("#graph-below details > summary")).map((s) => words(s));
    // FC1 (R96, C-0154 Q1): no saved views section under the graph.
    expect(summaries).toEqual(["Matrix view: the graph's items and links, as two tables", "Match strictness: Balanced"]);
  });
});
