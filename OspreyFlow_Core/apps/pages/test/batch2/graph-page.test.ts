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
import { announced } from "../kit/pageRules.js";
import { request } from "../support/http.js";
import { bodyConduit, closeBodies, forwardTo } from "./bodyConduit.js";
import type { Answer, Recording } from "../kit/page.js";

afterEach(closeAll);
afterEach(closeBodies);

const GRAPH = "/cases/graph?case=c-harbour";

/** Every word in the served page, hidden parts included: what a crawler, or a reader whose script has not run, is given. */
const allWords = (html: string): string => (new JSDOM(html).window.document.body.textContent ?? "").replace(/\s+/g, " ");

const mainOf = (html: string): Element => new JSDOM(html).window.document.querySelector("main") as Element;
const linksIn = (el: Element | null): [string, string][] => Array.from(el?.querySelectorAll("a") ?? []).map((a) => [(a.textContent ?? "").trim(), a.getAttribute("href") ?? ""]);
const withRights = (...held: string[]): Recording => {
  const base = recording("graph");
  return { ...base, answers: base.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: held } } : a)) };
};
/** The case's graph pages: since P3 (R225), the case's row, This case, with its Case disclosure (drawn by the frame above the page's own
 * content), and the graph toolbar's one menu, Tools; both outside the canvas. */
const toolsOf = (html: string): Element | null => {
  const d = new JSDOM(html).window.document;
  const both = d.createElement("div");
  for (const part of d.querySelectorAll("nav[aria-label='This case'], .live-graph__toolbar details")) both.append(part.cloneNode(true));
  const nav = d.querySelector("nav[aria-label='This case']");
  // Kept in place for the hidden-ancestor check: the clone answers which links, the original where.
  return nav === null ? null : Object.assign(both, { closest: (sel: string) => nav.closest(sel) });
};

describe("the graph page's ways to its family (F1 look: the query builder and the rest were unlinked)", () => {
  it("B2L1: links each page of the case's graph, with the case, outside the canvas, so it is there with scripts off", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    const tools = toolsOf(page.html);
    expect(tools).not.toBeNull();
    expect(tools?.closest("[hidden]")).toBeNull();
    // REQ-035 (batch 2; the owner's R24): Where to start, first, on every case and with scripts off. P3 (R225): each page of the graph's,
    // by its address, once: under the row's Case or the toolbar's Tools. Explore the case's data went (Where to start's page).
    const hrefs = linksIn(tools).map(([, href]) => href);
    // Where to start is Case's first page (P3).
    expect(new JSDOM(page.html).window.document.querySelector("nav[aria-label='This case'] details a")?.getAttribute("href")).toBe("/cases/explore?case=c-harbour#starters");
    for (const href of [
      "/cases/explore?case=c-harbour#starters",
      "/cases/connections?case=c-harbour",
      "/cases/paths?case=c-harbour",
      "/cases/patterns?case=c-harbour",
      "/cases/graph/add?case=c-harbour",
      "/cases/risk?case=c-harbour",
      "/connection-strength?case=c-harbour",
      "/cases/history?case=c-harbour",
    ]) {
      expect(hrefs.filter((h) => h === href), href).toHaveLength(1);
    }
    // FC1 (R96, C-0154 Q1): no saved views, so no way to them among the graph's tools.
    expect(hrefs.filter((h) => h.startsWith("/cases/views")), "saved views").toEqual([]);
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
    // The Preview's graph gaps (item 3): one of the jumps behind How to use the graph, above the canvas.
    const entry = linksIn(main.querySelector("#live-graph-jumps")).find(([words]) => words === "Matrix view: the graph as two tables");
    expect(entry?.[1]).toBe("#live-matrix");
    // Batch 8 (R50 E): the matrix is its own fold under the graph, named by the fold's summary, not a heading of its own.
    expect(main.querySelector("#live-matrix")?.closest("details")?.querySelector("summary")?.textContent?.trim()).toBe("Matrix view: the graph's items and links, as two tables");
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
    // FC1 (R96, C-0154 Q1): no saved views; the case's map lists every item on the graph by name with no script (R68).
    expect(said?.textContent).toContain("Without scripts, the case's map lists every item on its graph by name.");
    expect(linksIn(said)).toContainEqual(["the case's map", "/cases/map?case=c-harbour&graph=now"]);
  });
});

describe("a starter question's answer put on the graph (REQ-035; the owner's R24)", () => {
  /** Posts the run as Explore's form does, with the graph page's own anti-forgery token, and follows the 303. */
  async function run(answer: Answer): Promise<{ conduit: Awaited<ReturnType<typeof bodyConduit>>; posted: number; page: string }> {
    const rec = recording("graph");
    const conduit = await bodyConduit({ ...rec, answers: [answer, ...rec.answers] });
    const page = await openPage(GRAPH, { recording: "graph", app: { forward: forwardTo(conduit) } });
    const csrf = /name="_csrf" value="([^"]+)"/.exec(page.html)?.[1] ?? "";
    const posted = await request(page.app).post(GRAPH).set("Cookie", page.cookie).type("form").send(new URLSearchParams({ _csrf: csrf, starter: "q-supply" }).toString());
    expect(posted.status).toBe(303);
    expect(posted.headers["location"]).toBe(GRAPH);
    const after = await request(page.app).get(GRAPH).set("Cookie", page.cookie);
    return { conduit, posted: posted.status, page: after.text };
  }
  const RUN = "POST /v1/investigations/c-harbour/explore/starter-questions/q-supply/run";

  it("B2W3: one POST to the run route, with nothing of the form sent on; the graph says once what was put on it", async () => {
    const { conduit, page } = await run({ request: RUN, status: 200, body: { delta: { seq: 4, nodes: [], edges: [] }, added_nodes: 3, added_links: 2 } });
    // The graph page the run lands on reads its timeline's histogram by a POST (batch 8, R50 D): a read, left out by name, so the one
    // write is still the run alone.
    expect(conduit.sent.filter((c) => c.request.startsWith("POST ") && c.request !== "POST /v1/analytics/histogram")).toEqual([{ request: RUN, body: undefined }]);
    expect(announced(page)).toContain("The starter question put 3 items and 2 links on the graph.");
  });

  it("B2W4: each refusal is said in words, and that nothing was put on the graph", async () => {
    const cases: [Answer, string][] = [
      [{ request: RUN, status: 409, body: { error: "too_many_matches", at_least: 1000 } }, "At least 1,000 items match that question, more than can be shown, so nothing was put on the graph."],
      [{ request: RUN, status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 50000, would_be: 61000, options: [] } }, "That would put more on the graph than it can hold, so nothing was put on it."],
      [{ request: RUN, status: 404, body: { error: "not_offered" } }, "That starter question is no longer offered for this case, so nothing was put on the graph."],
      [{ request: RUN, status: 403, body: { detail: "Editor level required" } }, "You need to be an Editor of this case to put a question's answer on the graph."],
    ];
    for (const [answer, words] of cases) {
      const { page } = await run(answer);
      expect(announced(page), words).toContain(words);
    }
  });
});

describe("the graph page", () => {
  it("B2G1: as served, it claims no read has failed: no read has been made yet", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    expect(page.status).toBe(200);
    expect(allWords(page.html)).not.toMatch(/could not be read/i);
  });
});
