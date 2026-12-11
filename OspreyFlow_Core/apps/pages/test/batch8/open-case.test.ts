/**
 * Batch 8, one more slice (0.7.5; the owner's ruling R54, 3 December 2026): opening a case goes straight to its graph, as in 0.7.0. A
 * case's name in "Your cases", and anywhere a case is opened, opens the graph page (`/cases/graph?case=<id>`). The case's own page
 * stays, titled "About this case", reached from the case bar (on every other case page) and from a link beside each case in the list.
 *
 * Where a case is opened (the reading taken, listed in the slice's report): a case's name in Your cases; the list's "You last opened
 * this case" (it marks the row whose case was last opened, now on its graph); Home's "Continue:" and its recent cases; a loaded demo
 * pack's case (Admin); and the cases that hold a case's events, named on the timeline page and on the graph's timeline. A way back to
 * the case from one of its own pages ("Back to the case") is not an opening; it reaches About this case from the pages only a holder of
 * the right to investigate is answered, and the case's graph from every page a reader without it can reach (the R54 fixes' review, N3:
 * B8O13). New case still lands on About this case, which carries its "Case made" banner and next step.
 *
 * Which test fails if it is broken (rule 12):
 *  - a case's name in the list opening the case page, not its graph; no About link beside it                 -> B8O1
 *  - opening a case's graph not counted as opening the case (the list's mark and Home's Continue)           -> B8O2
 *  - the case page not titled About this case, or no longer naming its case                                 -> B8O3
 *  - no About this case in the case bar of a case page, or not marked as the page on About this case itself    -> B8O4
 *  - the cases holding a case's events opening their case pages, not their graphs (the graph's timeline)    -> B8O5
 *  - any of it needing a script                                                                              -> B8O6
 *  - About this case offered in the list to a reader without the right to investigate, whom its page refuses with
 *    the 404 page (CS7); the missing right not named; rights that cannot be read offering it                    -> B8O7, B8O8
 *  - a Reports viewer's case page telling the case is there, or which right they lack, where an unseen case's 404 page says
 *    nothing (R151's case-page half)                                                                                    -> B8O15
 *  - the same on the graph page, in its case bar or its "Back to this case"                                    -> B8O9, B8O10
 *  - the bar offering it on a page that does not show the reader holds the right (one answered on the case's
 *    level alone, which read no rights), or the settings page, which did, not saying which right is needed      -> B8O11
 *  - the graph offering a reader without the right to investigate its tools that need it (Where to start, the query
 *    builder, Explore, History and restore), whose pages answer such a reader with the 404 page, or a way to About
 *    this case anywhere on it; the right not named (the R54 fixes' review, N1)                                  -> B8O12
 *  - "Back to the case" on a page a reader without the right can reach (one answered on the case's level or another
 *    right alone, or the page that says a right is needed) leading to About this case, not the graph (N3)         -> B8O13
 *  - the bar's rule held by the real pages: a page answered on the level alone, the settings, and a holder-only page
 *    refusing for want of the right (its 403 draws no bar link)                                                    -> B8O14
 * The graph's expansion for a reader without the right (N2): `test/govuk/graph-investigate.spec.ts`, B8E1 and B8E2.
 * Home's recent cases and Continue, the demo pack's case and the timeline page's holders: HO6, HC2, DP4 and TL7, whose expectations
 * moved with this slice.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import { request } from "../support/http.js";

afterEach(closeAll);
vi.setConfig({ testTimeout: 60_000 });

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** Recordings put together: the first answer for a request wins, as the kit's recorded Conduit finds it. */
const joined = (...names: (string | Recording)[]): Recording => ({
  answers: names.flatMap((name) => (typeof name === "string" ? recording(name) : name).answers) as Answer[],
});
/** The graph's recording, made a recording of another case (the case page's `c-quay`). */
const graphOf = (caseId: string, name = "graph"): Recording => JSON.parse(JSON.stringify(recording(name)).replaceAll("c-harbour", caseId)) as Recording;
/** Quay lights: the case page's recording, then its graph's, so the list and the case page read as the case page has them. */
const QUAY = (): Recording => joined("case-page", graphOf("c-quay"));

/** The rights of an administrator who holds a level on a case but not the right to investigate (the built-in `osprey-admin`). */
const NO_INVESTIGATE: Answer = { request: "GET /v1/me/rights", status: 200, body: { rights: ["administer_system", "remove_case", "work_cases"] } };
/** Rights that cannot be read. */
const RIGHTS_UNREAD: Answer = { request: "GET /v1/me/rights", status: 503, body: { error: "unavailable" } };
const NEEDS_RIGHT = "About this case needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.";
const UNREAD = "Whether you may read About this case could not be read just now, so it is not offered.";
/** Every link in the page's main landmark whose words begin "About this case" or are "Back to this case". */
// The context bar's About this case (FRAME_SKETCH_v3, layer 5: the case bar is the frame's, before main), then the page's own links in main.
const aboutLinks = (html: string): string[] =>
  Array.from(doc(html).querySelectorAll(".app-context-bar a, main a")).map(words).filter((w) => w.startsWith("About this case") || w === "Back to this case");

const graphHref = (id: string): string => `/cases/graph?case=${id}`;
const aboutHref = (id: string): string => `/cases?case=${id}`;
/** Every link in the main landmark that leads to About this case (the case's own page, or a part of it). */
const toAbout = (html: string, id: string): string[] =>
  Array.from(doc(html).querySelectorAll("main a"))
    .map((a) => a.getAttribute("href") ?? "")
    .filter((href) => href === aboutHref(id) || href.startsWith(`${aboutHref(id)}#`));
/** The graph's tools, as their links' words and addresses: under the case row's Case and the graph toolbar's Tools (P3, R225). */
const toolsOf = (html: string): [string, string][] =>
  Array.from(doc(html).querySelectorAll("main nav[aria-label='This case'] a, main .live-graph__toolbar details a")).map((a) => [words(a), a.getAttribute("href") ?? ""] as [string, string]);
const TOOLS_NEED_RIGHT =
  "Where to start, the query builder, Explore the case, Find connections, Find paths, Add many items, Connection strength and History and restore need the right to investigate, which your account does not hold. Ask an administrator to give it to you.";
const TOOLS_UNREAD =
  "Whether you may use Where to start, the query builder, Explore the case, Find connections, Find paths, Add many items, Connection strength and History and restore could not be read just now, so they are not offered.";
/** The histogram's refusal for want of the right (the timeline under the graph). */
const HISTOGRAM_NO_RIGHT: Answer = { request: "POST /v1/analytics/histogram", status: 403, body: { detail: { error: "right_required", right: "investigate" } } };
/** "Back to the case" and "Back to this case" in the main landmark, as their addresses. */
const backToCase = (html: string): string[] =>
  Array.from(doc(html).querySelectorAll("main a"))
    .filter((a) => /^Back to th(e|is) case$/.test(words(a)))
    .map((a) => a.getAttribute("href") ?? "");

/** Each row of Your cases: its name's link, and every other link in the row with the words a screen reader is given. */
function rowsOf(html: string): { name: string; href: string | null; others: [string, string | null][] }[] {
  return Array.from(doc(html).querySelectorAll("main tbody tr")).map((tr) => {
    const links = Array.from(tr.querySelectorAll("a"));
    const head = tr.querySelector("th a");
    return {
      name: words(head),
      href: head?.getAttribute("href") ?? null,
      others: links.filter((a) => a !== head).map((a) => [words(a), a.getAttribute("href")] as [string, string | null]),
    };
  });
}

describe("opening a case goes to its graph (R54)", () => {
  it("B8O1: in Your cases a case's name opens its graph, and About this case, named for the case, opens its page", async () => {
    const list = await openPage("/cases", { recording: "case-page" });
    expect(list.status).toBe(200);
    expect(rowsOf(list.html)).toEqual([
      { name: "Quay lights", href: graphHref("c-quay"), others: [["About this case for Quay lights", aboutHref("c-quay")]] },
      { name: "Ferry routes", href: graphHref("c-ferry"), others: [["About this case for Ferry routes", aboutHref("c-ferry")]] },
    ]);
    // The list's opening words say where a name goes.
    expect(list.text).toContain("Open a case to work on it: its name opens its graph.");
    await checkPage(list);
  });

  it("B8O2: opening a case's graph counts as opening the case: the list marks it, and Home's Continue opens its graph", async () => {
    const graph = await openPage(graphHref("c-quay"), { recording: QUAY() });
    expect(graph.status).toBe(200);
    const list = await request(graph.app).get("/cases").set("Cookie", graph.cookie);
    expect(list.status).toBe(200);
    const marked = rowsOf(list.text).map((r) => r.name);
    expect(marked).toEqual(["Quay lights", "Ferry routes"]);
    const rows = Array.from(doc(list.text).querySelectorAll("main tbody th")).map(words);
    expect(rows[0]).toContain("You last opened this case");
    expect(rows[1]).not.toContain("You last opened this case");
  });

  it("B8O3: the case's page is titled About this case, and names its case above the heading", async () => {
    const about = await openPage(aboutHref("c-quay"), { recording: "case-page" });
    expect(about.status).toBe(200);
    const d = doc(about.html);
    expect(words(d.querySelector("title"))).toMatch(/^About this case/);
    const h1 = d.querySelector("main h1");
    expect(words(h1)).toBe("About this case");
    // The case's name, as a caption above the heading: the page still says which case it is about.
    const caption = d.querySelector("main [data-case-caption]");
    expect(words(caption)).toBe("Quay lights");
    expect(caption && h1 ? (caption.compareDocumentPosition(h1) & 4) !== 0 : false).toBe(true);
    // One heading says About this case: the section of facts below it is named for what it holds.
    expect(Array.from(d.querySelectorAll("main h1, main h2")).filter((h) => words(h) === "About this case")).toHaveLength(1);
    await checkPage(about);
  });

  it("B8O4: the case bar links About this case on every case page, marked as the current page on About this case itself", async () => {
    const pages: [string, Recording][] = [
      [graphHref("c-quay"), QUAY()],
      ["/cases?case=c-quay&brief=1", recording("case-page")],
      ["/cases?case=c-quay&settings=1", recording("case-page")],
      ["/cases/timeline?case=c-quay", recording("timeline-days")],
    ];
    for (const [path, rec] of pages) {
      const page = await openPage(path, { recording: rec });
      expect(page.status, path).toBe(200);
      const bar = doc(page.html).querySelector(".app-context-bar");
      const about = Array.from(bar?.querySelectorAll("a") ?? []).filter((a) => words(a) === "About this case");
      expect(about.map((a) => a.getAttribute("href")), path).toEqual([aboutHref("c-quay")]);
      expect(about[0]?.getAttribute("aria-current"), path).toBeNull();
      await checkPage(page);
    }
    const own = await openPage(aboutHref("c-quay"), { recording: "case-page" });
    const bar = doc(own.html).querySelector(".app-context-bar");
    // The same stop on every case page, so the bar is learnt once; here it says it is the page the reader is on.
    const here = Array.from(bar?.querySelectorAll("a") ?? []).filter((a) => words(a) === "About this case");
    expect(here.map((a) => [a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([[aboutHref("c-quay"), "page"]]);
  });

  it("B8O5: the cases holding a case's events, named on the graph's timeline, open their graphs", async () => {
    const holders: Answer = {
      request: "GET /v1/investigations/c-harbour/events/holders",
      status: 200,
      body: { has_events: false, held_by: [{ investigation_id: "c-ferry", name: "Ferry crossings" }] },
    };
    const graph = await openPage(graphHref("c-harbour"), { recording: joined({ answers: [holders] }, "graph") });
    expect(graph.status).toBe(200);
    const link = Array.from(doc(graph.html).querySelectorAll("main a")).find((a) => words(a) === "Ferry crossings");
    expect(link?.getAttribute("href")).toBe(graphHref("c-ferry"));
  });

  it("B8O6: with no script, a case's name opens its graph, and the bar's About this case opens its page", async () => {
    const list = await openPage("/cases", { recording: QUAY() });
    const graph = await follow(list, "Quay lights");
    expect(graph.status).toBe(200);
    expect(graph.url).toBe(graphHref("c-quay"));
    const about = await follow(graph, "About this case");
    expect(about.status).toBe(200);
    expect(about.url).toBe(aboutHref("c-quay"));
    expect(words(doc(about.html).querySelector("main h1"))).toBe("About this case");
  });

  // The review's M1: About this case reads the brief, which needs the right to investigate; the page answers a reader without it with
  // the 404 page (CS7, the owner's no-oracle rule). The graph needs the case's level alone, so such a reader can open a case. About this
  // case is offered only to a holder of the right, and a reader without it is told which right, never sent to the 404 page (REQ-044).
  it("B8O7: Your cases offers About this case to no one without the right to investigate, and says which right is needed", async () => {
    const list = await openPage("/cases", { recording: joined({ answers: [NO_INVESTIGATE] }, "case-page") });
    expect(list.status).toBe(200);
    expect(rowsOf(list.html)).toEqual([
      { name: "Quay lights", href: graphHref("c-quay"), others: [] },
      { name: "Ferry routes", href: graphHref("c-ferry"), others: [] },
    ]);
    // No column of empty cells: the table is the case's facts alone.
    expect(Array.from(doc(list.html).querySelectorAll("main thead th")).map(words)).toEqual(["Case", "Your level", "Domains", "Datasets", "Made"]);
    expect(aboutLinks(list.html)).toEqual([]);
    expect(list.text).toContain(NEEDS_RIGHT);
    await checkPage(list);
  });

  it("B8O15: a Reports viewer opening a case's page gets the 404 page, the same as an unseen case's, and is told no right (R151)", async () => {
    // The owner's R151 (its case-page half; rules 3 and 4): a reader holding read_reports and not investigate, as the Conduit answers
    // them, refused 403 by the right on each of the case's reads that needs it. The page says nothing that tells the case is there.
    const refused = (path: string): Answer => ({ request: `GET ${path}`, status: 403, body: { detail: { error: "right_required", right: "investigate" } } });
    const reportsViewer: Answer[] = [
      { request: "GET /v1/me/rights", status: 200, body: { rights: ["read_reports"] } },
      refused("/v1/investigations/c-quay/brief"),
      refused("/v1/investigations/c-quay/history"),
      refused("/v1/investigations/c-quay/views"),
    ];
    const seen = await openPage(aboutHref("c-quay"), { recording: joined({ answers: reportsViewer }, "case-page") });
    const unseen = await openPage(aboutHref("c-nowhere"), {
      recording: joined({ answers: [reportsViewer[0]!, { request: "GET /v1/investigations/c-nowhere", status: 404, body: { error: "investigation_not_found" } }] }, "case-page"),
    });
    expect([seen.status, unseen.status]).toEqual([404, 404]);
    expect(words(doc(seen.html).querySelector("main"))).toBe(words(doc(unseen.html).querySelector("main")));
    expect(words(doc(seen.html).querySelector("main"))).not.toMatch(/investigate|right|Quay lights/i);
    await checkPage(seen);
  });

  it("B8O8: rights that cannot be read offer About this case to no one, and the list says so", async () => {
    const list = await openPage("/cases", { recording: joined({ answers: [RIGHTS_UNREAD] }, "case-page") });
    expect(list.status).toBe(200);
    expect(rowsOf(list.html).map((r) => r.others)).toEqual([[], []]);
    expect(aboutLinks(list.html)).toEqual([]);
    expect(list.text).toContain(UNREAD);
    expect(list.text).not.toContain(NEEDS_RIGHT);
    await checkPage(list);
  });

  it("B8O9: on the graph, a reader without the right to investigate is offered no About this case, and is given the case's 404 page (R151)", async () => {
    // R151 (superseding R103 here): the graph is the case's 404 page for them, on its rights read, with no word of the right.
    const graph = await openPage(graphHref("c-quay"), { recording: joined({ answers: [NO_INVESTIGATE] }, QUAY()) });
    expect(graph.status).toBe(404);
    // Neither the case bar's link nor the graph's own way to the case's page.
    expect(aboutLinks(graph.html)).toEqual([]);
    expect(words(doc(graph.html).querySelector("main"))).toContain("If you typed the web address, check it is correct.");
    expect(words(doc(graph.html).querySelector("main"))).not.toMatch(/investigate|right/i);
    await checkPage(graph);
    // The holder of the right is offered it, in the bar and below the graph.
    const holder = await openPage(graphHref("c-quay"), { recording: QUAY() });
    expect(aboutLinks(holder.html)).toEqual(["About this case", "Back to this case"]);
    expect(holder.text).not.toContain(NEEDS_RIGHT);
  });

  it("B8O11: the bar offers About this case only where the reader is shown to hold the right to investigate", async () => {
    // The pages the Conduit answers only for a holder (their own render shows it), by path and the query that picks the page, against
    // the pages it answers on the case's level or another right alone (the review's audit of the Conduit's gates).
    const { holderOnly } = await import("../../server/caseBar.js");
    const holder: [string, Record<string, string>][] = [
      ["/cases", { case: "c" }],
      ["/cases", { case: "c", brief: "1" }],
      ["/cases/ask", { case: "c" }],
      ["/cases/timeline", { case: "c" }],
      ["/cases/history", { case: "c" }],
      ["/cases/explore", { case: "c" }],
      ["/cases/boards", { case: "c" }],
      // Its one read, `GET …/submissions`, asks investigate (`_READS_BOARDS`); a refusal is the 404 page (the land-r sweep's B8S1).
      ["/cases/submitted", { case: "c" }],
      ["/cases/submitted", { case: "c", verify: "i" }],
      ["/cases/document", { case: "c", document: "d" }],
    ];
    const levelAlone: [string, Record<string, string>][] = [
      ["/cases", { case: "c", settings: "1" }],
      ["/cases/graph", { case: "c" }],
      ["/cases/graph/add", { case: "c" }],
      ["/cases/graph/batch", { case: "c", job: "j" }],
      ["/cases/views", { case: "c", view: "v" }],
      ["/cases/map", { case: "c" }],
      ["/cases/search", { case: "c" }],
      ["/cases/search", { case: "c", q: "boat" }],
      ["/cases/ownership", { case: "c", q: "boat" }],
      ["/cases/sites", { case: "c" }],
      ["/cases/risk", { case: "c", node: "n" }],
      ["/cases/ownership", { case: "c", node: "n", type: "t" }],
      ["/cases/paths", { case: "c" }],
      ["/cases/connections", { case: "c" }],
      ["/cases/document", { case: "c", add: "1" }],
    ];
    for (const [path, query] of holder) expect(holderOnly(path, query), `${path} ${JSON.stringify(query)}`).toBe(true);
    for (const [path, query] of levelAlone) expect(holderOnly(path, query), `${path} ${JSON.stringify(query)}`).toBe(false);
  });

  it("B8O14: the real pages hold the bar's rule: none on a page answered on the level alone, the right named on the settings, none on a holder-only page's refusal", async () => {
    // FC1 (C-0154, Q1 (a)) took away the case's saved views as a page of their own, which was this row's page answered on the level alone;
    // the settings below are one too.
    // The settings, answered on the case's level alone, read the rights: without the right, the bar says which is needed.
    const settings = await openPage("/cases?case=c-quay&settings=1", { recording: joined({ answers: [NO_INVESTIGATE] }, "case-page") });
    expect(settings.status).toBe(200);
    expect(aboutLinks(settings.html)).toEqual([]);
    expect(words(doc(settings.html).querySelector(".app-context-bar"))).toContain(NEEDS_RIGHT);
    await checkPage(settings);
    // A page the Conduit answers only for a holder, refusing for want of the right (the timeline's 403 right_required): no About this
    // case in its bar, so a page moved into `HOLDER_ONLY` without its gate is caught (the R54 fixes' review's recommendation).
    const timeline = await openPage("/cases/timeline?case=c-harbour", { recording: "timeline-no-right" });
    expect(timeline.status).toBe(403);
    expect(aboutLinks(timeline.html)).toEqual([]);
  });

  it("B8O10: on the graph, rights that cannot be read offer no About this case, and the bar says so", async () => {
    const graph = await openPage(graphHref("c-quay"), { recording: joined({ answers: [RIGHTS_UNREAD] }, QUAY()) });
    expect(graph.status).toBe(200);
    expect(aboutLinks(graph.html)).toEqual([]);
    expect(words(doc(graph.html).querySelector(".app-context-bar"))).toContain(UNREAD);
    await checkPage(graph);
  });

  // The R54 fixes' review, N1: the graph is the way into a case, so what it offers is what its reader may open (REQ-044).
  it("B8O12: the graph offers its tools that need the right to investigate only to a holder, says which right otherwise, and links nowhere to About this case", async () => {
    // The four of N1, and the four the sweep found (B8S1): each page reads, or its one action sends, a route that needs the right.
    const needs = [
      "/cases/explore?case=c-quay#starters",
      "/cases/patterns?case=c-quay",
      "/cases/history?case=c-quay",
      "/cases/connections?case=c-quay",
      "/cases/paths?case=c-quay",
      "/cases/graph/add?case=c-quay",
      "/connection-strength?case=c-quay",
    ];
    const holder = await openPage(graphHref("c-quay"), { recording: QUAY() });
    expect(toolsOf(holder.html).map(([, href]) => href)).toEqual(expect.arrayContaining(needs));
    expect(holder.text).not.toContain(TOOLS_NEED_RIGHT);
    // Without the right: none of the four, the right named beside the tools, and no link to About this case anywhere on the page, the
    // timeline's own refusal included.
    // R151 (superseding R103 here): the graph is the case's 404 page for them (its rights read): none of the tools, no word of the
    // right, no way to About this case.
    const graph = await openPage(graphHref("c-quay"), { recording: joined({ answers: [NO_INVESTIGATE, HISTOGRAM_NO_RIGHT] }, QUAY()) });
    expect(graph.status).toBe(404);
    const hrefs = Array.from(doc(graph.html).querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
    for (const href of [...needs, "/cases/views?case=c-quay"]) expect(hrefs).not.toContain(href);
    expect(words(doc(graph.html).querySelector("main"))).toContain("If you typed the web address, check it is correct.");
    expect(words(doc(graph.html).querySelector("main"))).not.toMatch(/investigate|right/i);
    expect(toAbout(graph.html, "c-quay")).toEqual([]);
    await checkPage(graph);
    // Rights that cannot be read: none of the four, and said so.
    const unread = await openPage(graphHref("c-quay"), { recording: joined({ answers: [RIGHTS_UNREAD] }, QUAY()) });
    const unreadHrefs = toolsOf(unread.html).map(([, href]) => href);
    for (const href of needs) expect(unreadHrefs).not.toContain(href);
    expect(words(doc(unread.html).querySelector("main .live-graph__tools-say"))).toContain(TOOLS_UNREAD);
    await checkPage(unread);
  });

  // N3: "Back to the case" on a page a reader without the right can reach goes to the case's graph, which every reader of the case can
  // open (the review's recommendation; the owner's reading 1 of the R54 fixes).
  it("B8O13: on the pages a reader without the right to investigate can reach, Back to the case opens the case's graph, never About this case", async () => {
    const pages: [string, string, string, number][] = [
      ["search", "/cases/search?case=c-quay&q=harbour", "search-results", 200],
      ["paths", "/cases/paths?case=c-quay", "case-page", 200],
      ["connections", "/cases/connections?case=c-quay", "case-page", 200],
      ["ownership", "/cases/ownership?case=c-harbour", "ownership-analyst", 200],
      ["ownership, no right", "/cases/ownership?case=c-harbour", "ownership-no-right", 403],
      // C-0154, Q3 (a): the case's own map (its address with the case alone is a 303 there, MC1).
      ["map", "/cases/map?case=c-quay&graph=now", "batch8-case-map", 200],
      ["sites", "/cases/sites?case=c-harbour", "sites-list", 200],
      ["add a file", "/cases/document?case=c-quay&add=1", "document-add", 200],
      ["timeline, no right", "/cases/timeline?case=c-harbour", "timeline-no-right", 403],
      ["assessment, no right", "/cases/assessment?case=c-supply", "assessment-no-right", 403],
      ["document, no right", "/cases/document?case=c-quay&document=d-gate", "document-no-right", 403],
      ["ask, no right", "/cases/ask?case=c-harbour", "ask-no-investigate", 403],
      ["sites, no right", "/cases/sites?case=c-harbour", "sites-list-no-investigate", 403],
    ];
    for (const [name, path, rec, status] of pages) {
      const caseId = new URLSearchParams(path.slice(path.indexOf("?") + 1)).get("case") ?? "";
      const page = await openPage(path, { recording: rec });
      expect(page.status, name).toBe(status);
      expect(toAbout(page.html, caseId), name).toEqual([]);
      // A way back to the case, which is its graph (the saved views list's own "Open the case's live graph" is that, with no second link).
      const hrefs = Array.from(doc(page.html).querySelectorAll("main a")).map((a) => a.getAttribute("href"));
      // A refusal for want of a right, to a reader whose rights lack `investigate`, offers Home or the case's published reports in the
      // graph's place (R153, R162; `wayBack.ts`; the sweep's B8S8 holds that); every other page here, and a refusal to a holder, the graph.
      const away = status === 403 && !hrefs.includes(graphHref(caseId));
      const published = "/reports/published?case=" + caseId;
      if (away) expect(hrefs.some((h) => h === "/" || h === published), name + ": a way back that is not About this case").toBe(true);
      else expect(hrefs, name + ": a way back to the case").toContain(graphHref(caseId));
      for (const href of backToCase(page.html)) expect(away ? [graphHref(caseId), "/", published] : [graphHref(caseId)], name).toContain(href);
    }
    // The map of a saved view, to a reader without the right: since R103 the view and the graph both ask `investigate`, so its way is
    // Home, as the map's choice of a view is (the G4 map fix). Where a Reports viewer lands from a case is the owner's open question;
    // until it is answered, Home.
    const map = await openPage("/cases/map?case=k-depots&graph=now", { recording: "map-depots-no-investigate" });
    expect(map.status, "map, no right").toBe(403);
    expect(toAbout(map.html, "k-depots"), "map, no right").toEqual([]);
    const mapHrefs = Array.from(doc(map.html).querySelectorAll("main a")).map((a) => a.getAttribute("href"));
    expect(mapHrefs, "map, no right: the way Home").toContain("/");
    expect(mapHrefs.filter((href) => href?.startsWith("/cases")), "map, no right: no case page").toEqual([]);
  });
});
