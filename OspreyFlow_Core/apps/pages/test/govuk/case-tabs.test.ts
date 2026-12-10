/**
 * The case's own navigation on every case page (FE2; R100; the final prototype's case pages, `graph`, `board`, `timeline`, `submitted`):
 * the case's name, then **Views of this case** as tabs (Graph, Map, Timeline, Board, Submitted data), the page's own current, and **This
 * case** as a row of links (Where to start, Reports, Dossiers, Case settings, More tools), Reports before Dossiers. Each link only where the
 * tree serves its page (a link to a path nothing serves would be a dead link): Submitted data and Dossiers' list come with FC11 and FS2.
 * Which test fails (rule 12):
 *  - a case page without the views' tabs, a tab out of the prototype's order, or the page's own tab not current -> CT1, CT2
 *  - This case's links out of order (Reports after Dossiers), a link to a page not served, or to one the reader's
 *    rights do not open (R54: nothing offered leads to Page not found)                                          -> CT3
 *  - the navigation on a page that is no case's, or on a refusal                                                  -> CT4
 *  - the dates chosen on the graph's timeline (or the map's) not carried by the Graph and Map tabs, carried by another tab, or
 *    carried when they are not two plain days (G4 GRAPH e, D; the switch carried them before the tabs replaced it)  -> CT5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { caseTabsFor } from "../../server/caseTabs.js";
import { closeAll, openPage, recording } from "../kit/page.js";

afterEach(closeAll);

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const tabs = (d: Document): [string, string | null, boolean][] =>
  Array.from(d.querySelectorAll("main nav[aria-label='Views of this case'] li")).map((li) => [
    words(li),
    li.querySelector("a")?.getAttribute("href") ?? null,
    li.querySelector("[aria-current='page']") !== null,
  ]);
const links = (d: Document): [string, string | null][] =>
  Array.from(d.querySelectorAll("main nav[aria-label='This case'] > ul > li > a, main nav[aria-label='This case'] > ul > li > details > summary")).map((a) => [words(a), a.getAttribute("href")]);

describe("the case's own navigation (FE2)", () => {
  it("CT1: the timeline: the case's name, then the views' tabs in the prototype's order, Timeline current and said, not linked", async () => {
    const d = doc((await openPage("/cases/timeline?case=c-quay", { recording: "timeline-days" })).html);
    const header = d.querySelector("main .app-case-header");
    expect(words(header?.querySelector(".app-case-header__name"))).toBe("Quay lights");
    expect(tabs(d)).toEqual([
      ["Graph", "/cases/graph?case=c-quay", false],
      // R68: the Map tab is the graph's map, as the Graph | Map switch it replaces was.
      ["Map", "/cases/map?case=c-quay&graph=now", false],
      ["Timeline", null, true],
      ["Board", "/cases/boards?case=c-quay", false],
      // C3 (FC11; R94; scenario SD): the fifth tab, last, offered with the right to investigate, which its list route asks (R54).
      ["Submitted data", "/cases/submitted?case=c-quay", false],
    ]);
  });

  it("CT2: each view's page marks its own tab: the graph, the map, the whiteboards", async () => {
    const current = async (path: string, rec: string): Promise<string | undefined> => tabs(doc((await openPage(path, { recording: rec })).html)).find(([, , on]) => on)?.[0];
    expect(await current("/cases/graph?case=c-harbour", "graph")).toBe("Graph");
    expect(await current("/cases/map?case=c-quay&graph=now", "batch8-case-map")).toBe("Map");
    expect(await current("/cases/boards?case=c-quay", "batch8-boards")).toBe("Board");
  });

  it("CT6 (P1, R223): a view's page draws main as `app-main--view`, the heading scale's kind (`plain.css`); the case's other pages do not", async () => {
    const kind = async (path: string, rec: string): Promise<string> => doc((await openPage(path, { recording: rec })).html).querySelector("main")?.getAttribute("class") ?? "";
    for (const [path, rec] of [["/cases/graph?case=c-harbour", "graph"], ["/cases/map?case=c-quay&graph=now", "batch8-case-map"], ["/cases/timeline?case=c-quay", "timeline-days"], ["/cases/boards?case=c-quay", "batch8-boards"]] as const) {
      expect(await kind(path, rec), path).toContain("app-main--view");
    }
    // A refusal draws no navigation, so no view: the ordinary scale.
    expect(await kind("/cases/timeline?case=c-quay", "timeline-gone"), "a refusal").not.toContain("app-main--view");
  });

  it("CT3: This case: Where to start, Analyse, Reports, Dossiers, Case settings, then More tools, folded; Reports before Dossiers; each served and each the reader's rights open (R54; Dossiers ask investigate, R100)", async () => {
    // The timeline's reader holds investigate alone: no Reports, whose page asks read_reports.
    const own = doc((await openPage("/cases/timeline?case=c-quay", { recording: "timeline-days" })).html);
    expect(links(own)).toEqual([
      ["Where to start", "/cases/explore?case=c-quay#starters"],
      // FC2 (R96, R97; the final prototype's row): the graph's Analyse panel, to a holder of the right to investigate.
      ["Analyse", "/cases/graph?case=c-quay&analyse=connected#analyse"],
      ["Dossiers", "/cases/dossiers?case=c-quay"],
      ["Case settings", "/cases?case=c-quay&settings=1"],
      ["More tools", null],
    ]);
    const rec = recording("timeline-days");
    const reports = { ...rec, answers: rec.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: ["investigate", "read_reports"] } } : a)) };
    const d = doc((await openPage("/cases/timeline?case=c-quay", { recording: reports })).html);
    expect(links(d)).toEqual([
      ["Where to start", "/cases/explore?case=c-quay#starters"],
      ["Analyse", "/cases/graph?case=c-quay&analyse=connected#analyse"],
      // P7 (R223): Reports opens on its list, the canvas, not on Alert monitoring (`/reports`, Figures), for one who holds investigate too.
      ["Reports", "/reports/canvas?case=c-quay"],
      ["Dossiers", "/cases/dossiers?case=c-quay"],
      ["Case settings", "/cases?case=c-quay&settings=1"],
      ["More tools", null],
    ]);
    // Without investigate, the pages that ask it are not offered: Where to start, Analyse, Dossiers (whose drafts are read with
    // investigate, R100), Case settings, Explore, Query builder, the history, and Find connections, Find paths and Add items from a
    // list (the graph's own tools ask it: B8O12).
    const none = { ...rec, answers: rec.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: ["read_reports"] } } : a)) };
    const bare = doc((await openPage("/cases/timeline?case=c-quay", { recording: none })).html);
    expect(links(bare).map(([text]) => text)).toEqual(["Reports", "More tools"]);
    // P7: a reader with read_reports and no investigate cannot open the canvas (its route asks investigate): their Reports stays the figures page.
    expect(links(bare)[0]).toEqual(["Reports", "/reports?case=c-quay"]);
    const bareMore = Array.from(bare.querySelectorAll("main nav[aria-label='This case'] details a")).map((a) => words(a));
    for (const text of ["Query builder", "Find connections", "Find paths", "Add items from a list"]) expect(bareMore).not.toContain(text);
    // C3's Submitted data tab asks investigate, as its list route does: hidden from this reader, with every other view (rule 12;
    // the second review's S2). Planted: drawn for everyone, as it was at the merge, the sweep found seven pages leading to Page not found.
    const bareTabs = tabs(bare).map(([text]) => text);
    expect(bareTabs).not.toContain("Submitted data");
    expect(tabs(d).map(([text]) => text)).toContain("Submitted data");
    const more = Array.from(d.querySelectorAll("main nav[aria-label='This case'] details a")).map((a) => words(a));
    expect(more).toEqual(expect.arrayContaining(["Explore the case's data", "Query builder", "Find connections", "Find paths", "Site plans", "The case's history"]));
  });

  it("CT4: no case navigation on a page that is no case's (Home, the case list), nor on a refusal", async () => {
    for (const [path, rec] of [["/", "home"], ["/cases", "batch8-cases-list"]] as const) {
      expect(doc((await openPage(path, { recording: rec })).html).querySelector("nav[aria-label='Views of this case']"), path).toBeNull();
    }
    const refused = await openPage("/cases/timeline?case=c-quay", { recording: "timeline-gone" });
    expect(refused.status).toBe(404);
    expect(doc(refused.html).querySelector("nav[aria-label='Views of this case']")).toBeNull();
  });

  it("CT5: the dates chosen go with the Graph and Map tabs, and only two plain days do (G4 GRAPH e, D)", () => {
    const served = new Set(["/cases/graph", "/cases/map", "/cases/timeline", "/cases/boards"]);
    const hrefs = (path: string, dates?: { from: string; to: string } | null): (string | null)[] => caseTabsFor(path, "c-harbour", served, dates).views.map((v) => v.href);
    expect(hrefs("/cases/timeline", { from: "2026-03-01", to: "2026-03-31" })).toEqual([
      "/cases/graph?case=c-harbour&from=2026-03-01&to=2026-03-31",
      "/cases/map?case=c-harbour&graph=now&from=2026-03-01&to=2026-03-31",
      null,
      "/cases/boards?case=c-harbour",
    ]);
    // None asked, or not two plain days: nothing carried.
    for (const dates of [null, undefined, { from: "2026-03-01", to: "" }, { from: "2026-03-01T00:00", to: "2026-03-31" }, { from: "1 March", to: "2026-03-31" }]) {
      expect(hrefs("/cases/timeline", dates), JSON.stringify(dates)).toEqual(["/cases/graph?case=c-harbour", "/cases/map?case=c-harbour&graph=now", null, "/cases/boards?case=c-harbour"]);
    }
  });

  // FE1, the owner's ruling (b) of 6 December 2026 (`ANSWER_0139_AND_0237_2026-12-06.md`): on the views' tabs the case's name is the
  // page's one main heading and the page's own name a second-level heading; every other case page keeps its own main heading; the
  // browser's title is unchanged.
  const headings = (d: Document): string[] => Array.from(d.querySelectorAll("h1, h2")).map((h) => `${h.tagName.toLowerCase()}: ${words(h)}`);
  it("CT6: each view's page: the case's name its one h1, in the case's header; the page's own name the h2 after it; the title unchanged", async () => {
    for (const [path, rec] of [
      ["/cases/timeline?case=c-quay", "timeline-days"],
      ["/cases/graph?case=c-harbour", "graph"],
      ["/cases/map?case=c-quay&graph=now", "batch8-case-map"],
      ["/cases/boards?case=c-quay", "batch8-boards"],
    ] as const) {
      const d = doc((await openPage(path, { recording: rec })).html);
      const h1s = Array.from(d.querySelectorAll("h1"));
      expect(h1s, path).toHaveLength(1);
      const h1 = h1s[0] as Element;
      expect(h1.matches("main .app-case-header > h1.app-case-header__name"), path).toBe(true);
      expect(words(h1), path).not.toBe("");
      // PV-MAP item 5 (the owner's look at 17:08 on 6 December 2026): the map has the case's heading and its tabs only, no heading of
      // its own; its title is still its own name (CT6b).
      if (path.startsWith("/cases/map")) {
        expect(words(d.querySelector("title")).endsWith(words(h1)), path).toBe(false);
        // The case's own map (C-0154, Q3) is titled in R68's words: "<case>: the graph now, on a map".
        expect(words(d.querySelector("title")), path).toContain("on a map");
        continue;
      }
      const own = Array.from(d.querySelectorAll("main h2")).find((h) => (h1.compareDocumentPosition(h) & 4) === 4 && h.closest(".app-case-header") === null);
      expect(own, path).toBeDefined();
      // The title is the page's own, as before: its own name, never the case's alone.
      const title = words(d.querySelector("title"));
      expect(title.startsWith(words(own)), `${path}: ${title} / ${headings(d).join(" | ")}`).toBe(true);
    }
  });

  it("CT7: every other case page keeps its own h1, and the case's name there is no heading", async () => {
    for (const [path, rec] of [
      ["/cases/sites?case=c-harbour", "sites-list"],
      ["/cases/sites?case=c-harbour&site=site-annex", "sites-above-clearance"],
    ] as const) {
      const d = doc((await openPage(path, { recording: rec })).html);
      const h1s = Array.from(d.querySelectorAll("h1"));
      expect(h1s, path).toHaveLength(1);
      expect((h1s[0] as Element).closest(".app-case-header"), path).toBeNull();
      const name = d.querySelector("main .app-case-header__name");
      if (name) expect(name.tagName.toLowerCase(), path).toBe("div");
    }
  });

  it("CT5: the graph's page with dates gives them to its Map tab", async () => {
    const graph = await openPage("/cases/graph?case=c-harbour&from=2026-03-01&to=2026-03-31", { recording: "graph-timeline" });
    expect(graph.status).toBe(200);
    expect(tabs(doc(graph.html)).find(([t]) => t === "Map")?.[1]).toBe("/cases/map?case=c-harbour&graph=now&from=2026-03-01&to=2026-03-31");
  });
});
