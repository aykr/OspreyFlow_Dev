/**
 * Batch 8 (0.7.5; the owner's ruling R50 B, and the AI mark of R50 F): "Search this case" at the top of every case page, with "Ask AI
 * about this case" beside it (the approved sketch, `graph_page_sketch_v0.3.html`, key B). The bar is the frame's, drawn from `caseBar`,
 * which `server/caseBar.ts` adds to a page's own successful render of a case page; the partial is `views/case-bar.njk`.
 *
 * **What a case page is** (`caseBarFor`): a path that is `/cases` or under it, whose query names `case` once, as a plain value (not empty,
 * not `.` or `..`, holding no slash: the pages' own check of a case id), rendered below 400 and not as the error page. The case list
 * (`/cases` with no case), Home, Admin, Help and every refusal have no bar.
 *
 * **The search page's one box** (the governing prototype, 6 December 2026; until then batch 8's reading kept the page's own box): the
 * words are the frame's Search's, in the service navigation row, which holds them on the results; the page has no words box of its own
 * and says where to search again, and its filters, beside the results, keep the words. One box, one Search button, one search landmark.
 * No two fields on any case page share a label.
 *
 * Which test fails if it is broken (rule 12):
 *  - the bar missing from a case page, or drawn below the page's heading                                      -> B8B1
 *  - the bar on a page that is not a case's, or on a refusal                                                   -> B8B2, B8B3
 *  - the bar's field, hint, button, Ask link, mark or sentence not as the sketch says (a placeholder for a hint) -> B8B1
 *  - two words boxes, or two Search buttons, on the search page                                               -> B8B4
 *  - the bar drawn on a refusal or the 404 page of a case path                                               -> B8B8
 *  - the bar's search needing a script, or not reaching this case's results with the words                     -> B8B5
 *  - "Ask AI about this case" needing a script, or not opening this case's Ask page                           -> B8B6
 *  - a page's own Ask address replaced by the wrapper's                                                       -> B8B7
 */
import type { Request, Response } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, OpenedPage, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";

afterEach(closeAll);
// Imported when used, so that before the wrapper existed each case failed on its own: the page cases on the missing bar, not the file on a
// missing import.
const caseBar = (): Promise<typeof import("../../server/caseBar.js")> => import("../../server/caseBar.js");
vi.setConfig({ testTimeout: 60_000 });

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** The words a screen reader is given for an element: its text, leaving out what is hidden from it. */
const spoken = (el: Element): string => {
  const copy = el.cloneNode(true) as Element;
  for (const hidden of Array.from(copy.querySelectorAll("[aria-hidden='true']"))) hidden.remove();
  return words(copy);
};
/** Recordings put together: the first answer for a request wins, as the kit's recorded Conduit finds it. */
const joined = (...names: (string | Recording)[]): Recording => ({
  answers: names.flatMap((name) => (typeof name === "string" ? recording(name) : name).answers) as Answer[],
});

const BAR = "[data-case-bar]";
const SENTENCE = "Answers are suggested by AI. Check them against the case before you rely on them.";

/** Every case page R50 B names, with the recording it is opened against and the case it is of. */
const CASE_PAGES: [string, string, Recording | string, string][] = [
  ["the case's page", "/cases?case=c-quay", "case-page", "c-quay"],
  ["the case brief", "/cases?case=c-quay&brief=1", "case-page", "c-quay"],
  ["the graph", "/cases/graph?case=c-harbour", "graph", "c-harbour"],
  ["the timeline", "/cases/timeline?case=c-quay", "timeline-days", "c-quay"],
  ["the whiteboards", "/cases/boards?case=c-quay", "batch8-boards", "c-quay"],
  ["Ask", "/cases/ask?case=c-harbour", "ask-editor", "c-harbour"],
  ["the map", "/cases/map?case=c-quay&view=v-quay", "batch8-case-map", "c-quay"],
];

/** Checks the bar on a page of `caseId`, with its search box (every case page but the search page's own). */
function expectBar(page: OpenedPage, caseId: string, name: string, askHref = `/cases/ask?case=${caseId}`): void {
  const d = doc(page.html);
  const main = d.querySelector("main") as Element;
  // Since 0.7.5 group 4 the bar is the case's half of the frame's context bar (FRAME_SKETCH_v3, layer 5), before the main landmark.
  const bar = d.querySelector(`.app-context-bar ${BAR}`);
  expect(bar, `${name}: no case bar`).not.toBeNull();
  // Above the page's own heading, as in the sketch.
  // FE1 (ruling (b)): on a view's own page the h1 is the case's name, at the top of the main landmark; elsewhere the page's own.
  const h1 = (main.querySelector("h1") ?? d.querySelector("h1")) as Element;
  expect(bar?.compareDocumentPosition(h1) && (bar.compareDocumentPosition(h1) & 4) !== 0, `${name}: the bar is not above the h1`).toBe(true);
  // The one search landmark, a GET form to the case's search: the frame's, in the service navigation row since FE1 (R96).
  const form = d.querySelector(".govuk-service-navigation form[role='search']");
  expect(form?.getAttribute("role"), name).toBe("search");
  expect(d.querySelectorAll("[role='search'], search")).toHaveLength(1);
  expect(form?.getAttribute("method")?.toLowerCase()).toBe("get");
  expect(form?.getAttribute("action")).toBe("/cases/search");
  const hidden = form?.querySelector("input[type='hidden'][name='case']") as HTMLInputElement | null;
  expect(hidden?.value, name).toBe(caseId);
  // The field: labelled "Search this case", with a hint (never a placeholder).
  const box = form?.querySelector("input[name='q']") as HTMLInputElement | null;
  expect(box, name).not.toBeNull();
  expect(words(d.querySelector(`label[for='${box?.id ?? ""}']`))).toBe("Search this case");
  expect(box?.getAttribute("placeholder")).toBeNull();
  const hint = (box?.getAttribute("aria-describedby") ?? "").split(/\s+/).map((id) => words(d.getElementById(id))).join(" ");
  expect(hint).toBe("People, numbers, places, documents");
  // Search, a secondary button (FRAME_SKETCH_v3: one primary per working area, and the context bar's Search is grey); then Ask, a
  // secondary button-styled link carrying the AI mark.
  const search = Array.from(form?.querySelectorAll("button") ?? []).filter((b) => words(b) === "Search");
  expect(search).toHaveLength(1);
  expect(search[0]?.className).toContain("govuk-button--secondary");
  expectAsk(d.querySelector(".app-context-bar") as Element, askHref, name);
}

/** Where each page's Ask goes: the Ask page, but on the graph page, which opens Ask beside the graph (R50 B; `graph-ask.test.ts`). */
const askHrefOf = (path: string, caseId: string): string =>
  path.startsWith("/cases/graph?") ? `/cases/graph?case=${caseId}&ask=open` : `/cases/ask?case=${caseId}`;

/** `described`: the page is whole, so the Ask link's description (said by the frame or the Ask panel, not the bar) is on it. */
function expectAsk(bar: Element, href: string, name: string, described = true): void {
  const ask = Array.from(bar.querySelectorAll("a")).find((a) => spoken(a) === "Ask AI about this case");
  expect(ask, `${name}: no Ask link`).toBeDefined();
  expect(ask?.getAttribute("href")).toBe(href);
  expect(ask?.className).toContain("govuk-button--secondary");
  const mark = ask?.querySelector("[data-ai-mark]");
  expect(words(mark)).toBe("AI");
  expect(mark?.getAttribute("aria-hidden")).toBe("true");
  // The sentence that answers are suggested by AI is off the context bar (the owner's answer of 5 December 2026, 12:21, point 2) and still
  // describes the Ask link for a screen reader: the link's description is an element outside the bar that says it.
  expect(words(bar), `${name}: the sentence in the context bar`).not.toContain(SENTENCE);
  if (!described) return;
  const said = (ask?.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id !== "").map((id) => bar.ownerDocument.getElementById(id));
  expect(said.map((el) => words(el)), `${name}: the Ask link's description`).toEqual([SENTENCE]);
  expect(said[0]?.closest(".app-context-bar"), `${name}: the description inside the context bar`).toBeNull();
}

describe("the case bar on every case page (R50 B)", () => {
  it.each(CASE_PAGES)("B8B1: %s has the bar above its heading: Search this case, Search, Ask AI about this case and the sentence", async (name, path, rec, caseId) => {
    const page = await openPage(path, { recording: rec });
    expect(page.status, name).toBe(200);
    expectBar(page, caseId, name, askHrefOf(path, caseId));
    await checkPage(page);
  });

  it("B8B2: Home, Admin, Help, the case list and a page outside /cases naming a case have no bar", async () => {
    const pages: [string, Recording | string][] = [
      ["/", "home"],
      // The index's cards each read their section's own route for their line (AX20): the index recording answers those.
      ["/admin", joined("batch8-admin", "admin-index")],
      ["/help?case=c-quay", "batch8-admin"],
      ["/cases", "batch8-cases-list"],
    ];
    for (const [path, rec] of pages) {
      const page = await openPage(path, { recording: rec });
      expect(page.status, path).toBe(200);
      expect(doc(page.html).querySelector(BAR), path).toBeNull();
      expect(page.text, path).not.toContain("Search this case");
      expect(page.text, path).not.toContain("Ask AI about this case");
    }
  });

  it("B8B3: the rule: a path at or under /cases naming one plain case", async () => {
    const { caseBarFor } = await caseBar();
    const yes: [string, Record<string, unknown>][] = [
      ["/cases", { case: "c-quay" }],
      ["/cases/graph", { case: "c-harbour" }],
      ["/cases/graph/add", { case: "c 1" }],
      ["/cases/search", { case: "c-quay", q: "harbour" }],
    ];
    for (const [path, query] of yes) expect(caseBarFor(path, query)?.caseId, path).toBe(query["case"]);
    const no: [string, Record<string, unknown>][] = [
      ["/cases", {}],
      ["/cases/graph", { case: "" }],
      ["/cases/graph", { case: ["a", "b"] }],
      ["/cases/graph", { case: "." }],
      ["/cases/graph", { case: ".." }],
      ["/cases/graph", { case: "a/b" }],
      ["/casesx", { case: "c-quay" }],
      ["/studio", { case: "c-quay" }],
      ["/help", { case: "c-quay" }],
      ["/", { case: "c-quay" }],
    ];
    for (const [path, query] of no) expect(caseBarFor(path, query), `${path} ${JSON.stringify(query)}`).toBeUndefined();
    const bar = caseBarFor("/cases/graph", { case: "c harbour&x" });
    expect(bar?.askHref).toBe("/cases/ask?case=c%20harbour%26x");
    expect(bar?.searchHref).toBe("/cases/search?case=c%20harbour%26x");
    expect(caseBarFor("/cases/search", { case: "c-quay", q: "harbour" })).toMatchObject({ q: "harbour", searchHere: true });
    expect(caseBarFor("/cases/graph", { case: "c-quay", q: "harbour" })).toMatchObject({ q: "", searchHere: false });
  });

  it("B8B8: a refusal and the 404 page of a case path have no bar", async () => {
    const gone = joined({ answers: [{ request: "GET /v1/investigations/c-harbour", status: 404, body: { detail: "not found" } }] }, "graph");
    const page = await openPage("/cases/graph?case=c-harbour", { recording: gone });
    expect(page.status).toBe(404);
    expect(doc(page.html).querySelector(BAR)).toBeNull();
    const twice = await openPage("/cases/timeline?case=c-quay&case=c-other", { recording: "timeline-days" });
    expect(doc(twice.html).querySelector(BAR)).toBeNull();
  });

  it("B8B4: on the search page the one box is the navigation's, holding the words; the page has none of its own, and no two fields share a label", async () => {
    const page = await openPage("/cases/search?case=c-quay&q=harbour", { recording: "search-results" });
    expect(page.status).toBe(200);
    const d = doc(page.html);
    const bar = d.querySelector(`.app-context-bar ${BAR}`);
    expect(bar).not.toBeNull();
    expect(d.querySelector(".app-context-bar input[name='q']")).toBeNull();
    expectAsk(d.querySelector(".app-context-bar") as Element, "/cases/ask?case=c-quay", "search");
    // The governing prototype (6 December 2026): the words are the frame's Search's, which holds them; the page keeps them only hidden
    // (its filters' form and FE5's How are these connected? form), which is no box.
    const boxes = Array.from(d.querySelectorAll("input[name='q']:not([type='hidden'])")) as HTMLInputElement[];
    expect(boxes.map((b) => b.id)).toEqual(["case-bar-q"]);
    expect(boxes[0]?.value).toBe("harbour");
    expect(d.querySelectorAll("main input[name='q']:not([type='hidden'])")).toHaveLength(0);
    // The date fields' Day, Month and Year are each a group's own, named by its legend; every other label is said once.
    const labels = Array.from(d.querySelectorAll("label")).map(words).filter((w) => !["Day", "Month", "Year"].includes(w));
    expect(labels).toContain("Search this case");
    expect(new Set(labels).size).toBe(labels.length);
    expect(Array.from(d.querySelectorAll("button")).filter((b) => words(b) === "Search")).toHaveLength(1);
    expect(d.querySelectorAll("[role='search'], search")).toHaveLength(1);
    await checkPage(page);
  });
});

describe("the case bar with scripts off (R50 B)", () => {
  it("B8B5: the bar's Search, from the case's page, reaches the case's search results with the words", async () => {
    const casePage = await openPage("/cases?case=c-quay", { recording: joined("case-page", "search-results") });
    const searched = await submit(casePage, { button: "Search" }, { q: "harbour" });
    const at = new URL(searched.url, "https://pages.test");
    expect([searched.status, at.pathname, at.searchParams.get("case"), at.searchParams.get("q")]).toEqual([200, "/cases/search", "c-quay", "harbour"]);
    expect(searched.calls).toContain("POST /v1/investigations/c-quay/search");
    // The navigation's box holds the words on the results (the governing prototype, 6 December 2026).
    expect((doc(searched.html).getElementById("case-bar-q") as HTMLInputElement | null)?.value).toBe("harbour");
    expect(searched.text).toContain("Results");
    await checkPage(searched);
  });

  it("B8B6: following Ask AI about this case opens the case's Ask page", async () => {
    // From a case page other than the graph, whose Ask opens beside the graph instead (`graph-ask.test.ts`, B8G1).
    const types = await openPage("/cases/link-types?case=c-harbour", { recording: joined("link-types", "ask-editor") });
    // The link's words as a sighted reader sees them: the mark, then its words.
    const asked = await follow(types, "AI Ask AI about this case");
    expect([asked.status, asked.url]).toEqual([200, "/cases/ask?case=c-harbour"]);
    expect(words(doc(asked.html).querySelector("main h1"))).toBe("Ask & Chat");
    await checkPage(asked);
  });
});

describe("a page's own Ask address (R50 B; the graph page opens Ask beside the graph)", () => {
  /** The wrapper over a stand-in `res.render`, for one request. */
  async function wrapped(path: string, query: Record<string, unknown>, status = 200): Promise<{ render: (view: string, options?: object) => void; seen: { view: string; options: Record<string, unknown> }[] }> {
    const { caseBarInFrame } = await caseBar();
    const seen: { view: string; options: Record<string, unknown> }[] = [];
    const res = { statusCode: status, render: (view: string, options?: object): void => void seen.push({ view, options: (options ?? {}) as Record<string, unknown> }) } as unknown as Response;
    const req = { path, query, session: { auth: { csrfToken: "t" } } } as unknown as Request;
    caseBarInFrame()(req, res, () => undefined);
    return { render: res.render.bind(res) as (view: string, options?: object) => void, seen };
  }

  it("B8B7: a page's own caseBar.askHref is kept; the rest of the bar is filled in", async () => {
    const own = "/cases/graph?case=c-harbour&ask=open#ask";
    const { render, seen } = await wrapped("/cases/graph", { case: "c-harbour" });
    render("live-graph", { title: "Graph", caseBar: { askHref: own } });
    expect(seen[0]?.options["caseBar"]).toMatchObject({ caseId: "c-harbour", askHref: own, searchHref: "/cases/search?case=c-harbour" });
    expect(seen[0]?.options["title"]).toBe("Graph");
  });

  it("B8B7: without one, the Ask address is the case's Ask page; the error view and a status of 400 or more get no bar", async () => {
    const plain = await wrapped("/cases/graph", { case: "c-harbour" });
    plain.render("live-graph", {});
    expect(plain.seen[0]?.options["caseBar"]).toMatchObject({ askHref: "/cases/ask?case=c-harbour" });
    const error = await wrapped("/cases/graph", { case: "c-harbour" });
    error.render("error", {});
    expect(error.seen[0]?.options["caseBar"]).toBeUndefined();
    const refused = await wrapped("/cases/graph", { case: "c-harbour" }, 403);
    refused.render("live-graph", {});
    expect(refused.seen[0]?.options["caseBar"]).toBeUndefined();
  });

  it("B8B7: the frame draws the page's own Ask address", async () => {
    const own = "/cases/timeline?case=c-quay&ask=beside";
    const page = await openPage("/cases/timeline?case=c-quay", { recording: "timeline-days" });
    // The timeline names no Ask address of its own: the case's Ask page.
    expectAsk(doc(page.html).querySelector(".app-context-bar") as Element, "/cases/ask?case=c-quay", "timeline");
    // Through the wrapper as the graph page will call it, then the frame's own partial.
    const { render, seen } = await wrapped("/cases/timeline", { case: "c-quay" });
    render("timeline", { caseBar: { askHref: own } });
    const drawn = (page.app.render as unknown) as (view: string, options: object, cb: (err: Error | null, html: string) => void) => void;
    const html = await new Promise<string>((resolve, reject) => drawn.call(page.app, "case-bar.njk", seen[0]?.options ?? {}, (err, out) => (err ? reject(err) : resolve(out))));
    // The bar's partial alone: its Ask link, without the frame that says the link's description.
    expectAsk(doc(`<div id="bar">${html}</div>`).querySelector("#bar") as Element, own, "the page's own", false);
  });
});
