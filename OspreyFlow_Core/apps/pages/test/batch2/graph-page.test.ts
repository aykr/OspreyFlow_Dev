/**
 * Batch 2 (0.7.5, the graph family): the graph page, `/cases/graph`, opened with the kit against recorded Conduit answers
 * (`test/recorded/graph.json`).
 *
 * Which test fails if it is broken (rule 12):
 *  - the page, as served, says a read failed before any read was made (the F1 look's "The types of item could not be read
 *    just now", 2 December 2026: the over-cap form's placeholder, served on every load)                          -> B2G1
 *  - a page of the case's graph unlinked from the graph page, or linked only with scripts on                      -> B2L1
 *  - a link offered to a reader the page would refuse (neighbourhood risk without trace_ownership)                -> B2L2
 *  - the matrix view with no entry point of its own, or one below the canvas                                       -> B2L3
 *  - no way, with scripts off, to see the case's graph as tables                                                   -> B2L4
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";

afterEach(closeAll);

const GRAPH = "/cases/graph?case=c-harbour";

/** Every word in the served page, hidden parts included: what a crawler, or a reader whose script has not run, is given. */
const allWords = (html: string): string => (new JSDOM(html).window.document.body.textContent ?? "").replace(/\s+/g, " ");

const mainOf = (html: string): Element => new JSDOM(html).window.document.querySelector("main") as Element;
const linksIn = (el: Element | null): [string, string][] => Array.from(el?.querySelectorAll("a") ?? []).map((a) => [(a.textContent ?? "").trim(), a.getAttribute("href") ?? ""]);
const withRights = (...held: string[]): Recording => {
  const base = recording("graph");
  return { ...base, answers: base.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: held } } : a)) };
};
/** The list of the case's graph pages: the one navigation landmark the page's own main holds, named for it. */
const toolsOf = (html: string): Element | null => mainOf(html).querySelector("nav[aria-labelledby='graph-tools-heading']");

describe("the graph page's ways to its family (F1 look: the query builder and the rest were unlinked)", () => {
  it("B2L1: links each page of the case's graph, with the case, outside the canvas, so it is there with scripts off", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const tools = toolsOf(page.html);
    expect(tools).not.toBeNull();
    expect(tools?.closest("[hidden]")).toBeNull();
    expect(linksIn(tools)).toEqual([
      ["Build a query, with measures and cross-filter (query builder)", "/cases/patterns?case=c-harbour"],
      ["Explore the case", "/cases/explore?case=c-harbour"],
      ["Find connections between two items", "/cases/connections?case=c-harbour"],
      ["Find paths between two items", "/cases/paths?case=c-harbour"],
      ["Add many items to the graph by their identifiers", "/cases/graph/add?case=c-harbour"],
      ["Saved views, each with its matrix view", "/cases/views?case=c-harbour"],
      ["Neighbourhood risk of an item", "/cases/risk?case=c-harbour"],
      ["Connection strength", "/connection-strength?case=c-harbour"],
      ["History and restore", "/cases/history?case=c-harbour"],
    ]);
  });

  it("B2L2: neighbourhood risk is offered only to a holder of trace_ownership; the rest are offered to every reader", async () => {
    const page = await openPage(GRAPH, { recording: withRights("investigate") });
    const hrefs = linksIn(toolsOf(page.html)).map(([, href]) => href);
    expect(hrefs).not.toContain("/cases/risk?case=c-harbour");
    expect(hrefs).toContain("/cases/patterns?case=c-harbour");
  });

  it("B2L3: the matrix view has its own entry point, a link to its section, above the canvas", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const main = mainOf(page.html);
    const entry = linksIn(main.querySelector("#live-graph")).find(([words]) => words === "Matrix view: the graph as two tables");
    expect(entry?.[1]).toBe("#live-matrix");
    expect(main.querySelector("#live-matrix h2")?.textContent).toBe("Matrix view");
    // Above the canvas in reading order, so it is found without searching the page (REQ-033).
    const html = main.innerHTML;
    expect(html.indexOf('href="#live-matrix"')).toBeLessThan(html.indexOf('id="graph"'));
  });

  it("B2L5: the main controls, the ranking by a measure and Communities, are reached from links above the canvas (REQ-033)", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const main = mainOf(page.html);
    const entries = linksIn(main.querySelector("#live-graph-jumps"));
    expect(entries).toEqual([
      ["Matrix view: the graph as two tables", "#live-matrix"],
      ["Ranking: measures such as betweenness", "#live-metrics"],
      ["Communities", "#live-graph-communities"],
    ]);
    for (const [, href] of entries) expect(main.querySelector(href), href).not.toBeNull();
    const html = main.innerHTML;
    expect(html.indexOf('id="live-graph-jumps"')).toBeLessThan(html.indexOf('id="graph"'));
  });

  it("B2L4: with scripts off, the page says how to see the case's graph as tables, and links there", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const said = mainOf(page.html).querySelector("#live-graph-scripts-off");
    expect(said?.textContent).toContain("Without scripts, open a saved view to see it as tables.");
    expect(linksIn(said)).toContainEqual(["open a saved view", "/cases/views?case=c-harbour"]);
  });
});

describe("the graph page", () => {
  it("B2G1: as served, it claims no read has failed: no read has been made yet", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    expect(page.status).toBe(200);
    expect(allWords(page.html)).not.toMatch(/could not be read/i);
  });
});
