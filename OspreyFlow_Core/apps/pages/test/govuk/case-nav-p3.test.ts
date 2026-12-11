/**
 * P3 of the 0.7.5 patterns (the owner's R223 and R225; the approved render, `ux_phase_2026-12-10/p3_render/`): the case's navigation is one
 * row, `<nav aria-label="This case">`: the five views, Reports and Dossiers as tabs (the page's own said, not linked), then **Case**, a
 * plain `<details>` holding the case's own pages (Where to start, History and restore, Assessment, Site plans, Add items from a list, Case
 * settings). About this case stays in the Where you are bar alone (R225), never under Case. The graph's tools leave the case's row for the
 * graph's toolbar, whose one menu, **Tools**, holds them with the canvas's less-used controls (R225: no two menus side by side).
 *
 * Which test fails (rule 12):
 *  - two navigation rows (Views of this case and This case), a tab out of the render's order, or Reports or Dossiers drawn as a plain link -> P3-1
 *  - Case not a native disclosure, About this case or a graph tool under it, or a page in it out of order or offered without its right -> P3-2
 *  - About this case gone from the Where you are bar                                                                                     -> P3-3
 *  - the graph's tools still in the case's row, the toolbar with two menus, Tools drawn inside the canvas's hidden part (so not there with
 *    no script), or its canvas controls shown with no script                                                                             -> P3-4
 *  - a page that Case holds not marked there (the tab drawn as here, the link aria-current)                                              -> P3-5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";

afterEach(closeAll);

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const nav = (d: Document): Element | null => d.querySelector("main nav[aria-label='This case']");
/** The row's items as drawn: a tab's words and its address (`null` where it is the page's own), then Case's summary. */
const row = (d: Document): [string, string | null][] =>
  Array.from(nav(d)?.querySelectorAll(":scope > ul > li") ?? []).map((li) => {
    const summary = li.querySelector(":scope > details > summary");
    // The summary's name, as a screen reader says it: the caret is `aria-hidden`.
    if (summary) return [`${Array.from(summary.childNodes).filter((n) => !(n as Element).getAttribute?.("aria-hidden")).map((n) => n.textContent).join("").trim()} (menu)`, null];
    return [words(li), li.querySelector(":scope > a")?.getAttribute("href") ?? null];
  });
const caseMenu = (d: Document): [string, string | null][] =>
  Array.from(nav(d)?.querySelectorAll(":scope > ul > li > details a") ?? []).map((a) => [words(a), a.getAttribute("href")]);
const withRights = (name: string, rights: string[]) => {
  const rec = recording(name);
  return { ...rec, answers: rec.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights } } : a)) };
};

describe("P3: one row of case navigation, a Case disclosure, one graph toolbar menu (R225)", () => {
  it("P3-1: one nav, This case: the five views, Reports and Dossiers as tabs, then Case; the page's own tab said, not linked", async () => {
    const d = doc((await openPage("/cases/timeline?case=c-quay", { recording: withRights("timeline-days", ["investigate", "read_reports"]) })).html);
    expect(d.querySelector("nav[aria-label='Views of this case']"), "the second nav is gone").toBeNull();
    expect(d.querySelectorAll("main nav[aria-label='This case']")).toHaveLength(1);
    expect(row(d)).toEqual([
      ["Graph", "/cases/graph?case=c-quay"],
      ["Map", "/cases/map?case=c-quay&graph=now"],
      ["Timeline", null],
      ["Board", "/cases/boards?case=c-quay"],
      ["Submitted data", "/cases/submitted?case=c-quay"],
      ["Reports", "/reports/canvas?case=c-quay"],
      ["Dossiers", "/cases/dossiers?case=c-quay"],
      ["Case (menu)", null],
    ]);
    // Every item of the row is a tab, the page's own current.
    const items = Array.from(nav(d)?.querySelectorAll(":scope > ul > li") ?? []);
    expect(items.every((li) => li.classList.contains("app-sub-tabs__item"))).toBe(true);
    expect(nav(d)?.querySelector("[aria-current='page']")?.textContent).toBe("Timeline");
  });

  it("P3-2: Case is a native disclosure holding the case's own pages, About this case and the graph's tools not among them; each needs its right", async () => {
    const d = doc((await openPage("/cases/timeline?case=c-quay", { recording: "timeline-days" })).html);
    const details = nav(d)?.querySelector(":scope > ul > li > details");
    expect(details, "Case is a details element").not.toBeNull();
    expect(details?.hasAttribute("open"), "closed at first").toBe(false);
    const summary = details?.querySelector(":scope > summary");
    // Its name is "Case"; the caret is drawn for the eye alone.
    expect(Array.from(summary?.childNodes ?? []).filter((n) => !(n as Element).getAttribute?.("aria-hidden")).map((n) => n.textContent).join("").trim()).toBe("Case");
    expect(caseMenu(d)).toEqual([
      ["Where to start", "/cases/explore?case=c-quay#starters"],
      ["History and restore", "/cases/history?case=c-quay"],
      ["Assessment", "/cases/assessment?case=c-quay"],
      ["Site plans", "/cases/sites?case=c-quay"],
      ["Add items from a list", "/cases/graph/add?case=c-quay"],
      ["Case settings", "/cases?case=c-quay&settings=1"],
    ]);
    const all = words(nav(d));
    for (const gone of ["About this case", "Analyse", "Query builder", "Find connections", "Find paths", "Explore the case's data", "More tools"]) expect(all, gone).not.toContain(gone);
    // Without investigate: Site plans alone is offered (its list is answered on the case's level); Dossiers and Submitted data go too.
    const bare = doc((await openPage("/cases/timeline?case=c-quay", { recording: withRights("timeline-days", ["read_reports"]) })).html);
    expect(caseMenu(bare).map(([t]) => t)).toEqual(["Site plans"]);
    expect(row(bare).map(([t]) => t)).not.toContain("Dossiers");
    expect(row(bare).map(([t]) => t)).toContain("Reports");
  });

  it("P3-3: About this case stays in the Where you are bar", async () => {
    const d = doc((await openPage("/cases/timeline?case=c-quay", { recording: "timeline-days" })).html);
    const bar = d.querySelector("[role='region'][aria-label='Where you are']");
    expect(Array.from(bar?.querySelectorAll("a") ?? []).map((a) => words(a))).toContain("About this case");
  });

  it("P3-4: the graph: its tools are its toolbar's one menu, Tools, outside the canvas's hidden part; the canvas's controls in it hidden with no script", async () => {
    const d = doc((await openPage("/cases/graph?case=c-harbour", { recording: "graph" })).html);
    const all = words(nav(d));
    for (const gone of ["Analyse", "Query builder", "Find connections", "Find paths", "Connection strength", "More tools"]) expect(all, gone).not.toContain(gone);
    const toolbar = d.querySelector(".live-graph__toolbar");
    const menus = Array.from(toolbar?.querySelectorAll("details") ?? []);
    expect(menus, "one menu in the toolbar").toHaveLength(1);
    const tools = menus[0] as Element;
    expect(words(tools.querySelector(":scope > summary"))).toBe("Tools");
    expect(tools.closest("#live-graph-toolbar-canvas"), "not inside the part that needs the canvas").toBeNull();
    expect(Array.from(tools.querySelectorAll("a")).map((a) => [words(a), a.getAttribute("href")])).toEqual([
      ["Analyse", "/cases/graph?case=c-harbour&analyse=connected#analyse"],
      ["Query builder", "/cases/patterns?case=c-harbour"],
      ["Find connections", "/cases/connections?case=c-harbour"],
      ["Find paths", "/cases/paths?case=c-harbour"],
      // The recording's reader holds trace_ownership, which the risk's page asks.
      ["Neighbourhood risk of an item", "/cases/risk?case=c-harbour"],
      ["Connection strength", "/connection-strength?case=c-harbour"],
    ]);
    // The canvas's controls (Grid, Clear the graph and the rest) are in the same menu, in a group hidden until the module shows it.
    const canvasPart = tools.querySelector("#live-graph-more-canvas");
    expect(canvasPart?.hasAttribute("hidden")).toBe(true);
    expect(canvasPart?.querySelector("button[data-action='grid']")).not.toBeNull();
  });

  it("P3-5: a page Case holds is marked there: the Case tab drawn as here, the page's link aria-current", async () => {
    const d = doc((await openPage("/cases/sites?case=c-harbour", { recording: "sites-list" })).html);
    const tab = nav(d)?.querySelector(":scope > ul > li:has(> details)");
    expect(tab?.classList.contains("app-case-nav__case--here")).toBe(true);
    const here = nav(d)?.querySelector("details a[aria-current='page']");
    expect(words(here)).toBe("Site plans");
    expect(nav(d)?.querySelector(":scope > ul > li > [aria-current='page']"), "no tab is the page's own").toBeNull();
  });
});
