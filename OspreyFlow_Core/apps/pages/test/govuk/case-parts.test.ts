/**
 * Every page a case has is reachable from the case's own page (0.7.5 batch 3, slice C1; the F1 look of 2 December 2026, finding 2:
 * "the case page links to none of the analysis pages").
 *
 * The case page draws its list from the pages the service serves (`app.locals.pagePaths`) and `views/casePartsWords.ts`'s words for
 * each, so a page that is not served is not offered. Every page in the service's table is classified: a part of a case (the case page
 * links to it), a page of one thing in a case (another page links to it), or not of a case. A page added with no classification fails
 * C1a, so a new page cannot go unlinked without a test saying so (rule 13's lesson: a walkthrough that cannot detect its own
 * violation is no gate).
 *
 * Which test fails if this is broken (rule 15):
 *  - a page added to the service's table and named in no list                                  -> C1a (shown red by C1e's plant)
 *  - the case page missing a link to a part the service serves                                 -> C1b
 *  - the list typed by hand, not drawn from what is served (a part offered that is not served)   -> C1c
 *  - a one-thing page whose linking page is not itself reachable from the case                 -> C1d
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { ALL_PAGES } from "../../server/allPages.js";
import { CASE_PART_GROUPS, ONE_THING_PAGES, classify } from "../../server/views/casePartsWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

const CASE = "c-quay";
const parts = CASE_PART_GROUPS.flatMap((g) => g.parts);

/** The `href`s of every link in the main landmark. */
function mainLinks(html: string): string[] {
  const dom = new JSDOM(html);
  try {
    return Array.from(dom.window.document.querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
  } finally {
    dom.window.close();
  }
}

/** Names (a link's own text, which is its accessible name) that two or more links with different destinations share. */
function sharedNames(links: readonly { name: string; href: string }[]): string[] {
  const byName = new Map<string, Set<string>>();
  for (const l of links) byName.set(l.name, (byName.get(l.name) ?? new Set()).add(l.href));
  return [...byName].filter(([, hrefs]) => hrefs.size > 1).map(([name]) => name);
}

/** Every link in the main landmark, by accessible name (its text) and destination. */
function namedLinks(html: string): { name: string; href: string }[] {
  const dom = new JSDOM(html);
  try {
    return Array.from(dom.window.document.querySelectorAll("main a")).map((a) => ({ name: (a.textContent ?? "").replace(/\s+/g, " ").trim(), href: a.getAttribute("href") ?? "" }));
  } finally {
    dom.window.close();
  }
}

/** Every path the service's table names, unclassified ones first in the message. */
function unclassified(paths: readonly string[]): string[] {
  return paths.filter((p) => classify(p) === undefined);
}

describe("every page a case has is reachable from the case (slice C1)", () => {
  it("C1a: every page the service serves is a part of a case, a page of one thing in a case, or not of a case", () => {
    const served = [...new Set(ALL_PAGES.map((p) => p.path))];
    expect(served.length).toBeGreaterThan(40);
    expect(unclassified(served)).toEqual([]);
    // Every path a list names is one the service serves: a list cannot name a page that is gone.
    for (const p of [...parts.map((x) => x.path), ...ONE_THING_PAGES.map((x) => x.path)]) expect(served).toContain(p);
  });

  it("C1b: the case page links to every part of a case the service serves, each with the case, and passes the every-page check", async () => {
    const page = await openPage(`/cases?case=${CASE}`, { recording: "case-page" });
    expect(page.status).toBe(200);
    const links = mainLinks(page.html);
    expect(parts.length).toBeGreaterThan(15);
    // A part with a field of its own after the case (the map's `graph=now`, so it opens with no 303) carries it. R109: a part that is
    // dataset work (`place`) is listed only for a person whose rights open Load data (`case-flow.test.ts`, CFU7).
    for (const part of parts.filter((x) => x.place === undefined)) {
      expect(links, part.path).toContain(`${part.path}?case=${CASE}${part.also === undefined ? "" : `&${part.also}`}`);
    }
    // The pages F1 found unlinked, by name, so the list cannot quietly lose one of them.
    for (const path of ["/cases/graph", "/cases/patterns", "/cases/search", "/cases/history", "/cases/ask", "/cases/timeline", "/cases/boards", "/rules", "/watches", "/reports", "/reports/published"]) {
      expect(links, path).toContain(`${path}?case=${CASE}`);
    }
    for (const part of parts.filter((x) => x.place === undefined)) expect(page.text).toContain(part.text);
    await checkPage(page);
  });

  it("C1c: the list is drawn from the pages served: a part the service does not serve is not offered", async () => {
    const without = ALL_PAGES.filter((p) => p.path !== "/cases/patterns");
    const page = await openPage(`/cases?case=${CASE}`, { recording: "case-page", app: { pages: without } });
    expect(page.status).toBe(200);
    const links = mainLinks(page.html);
    expect(links).not.toContain(`/cases/patterns?case=${CASE}`);
    expect(links).toContain(`/cases/search?case=${CASE}`);
  });

  it("C1d: a page of one thing names what it needs and a linking page that is the case page or a part of it", () => {
    expect(ONE_THING_PAGES.length).toBeGreaterThan(3);
    for (const one of ONE_THING_PAGES) {
      expect(one.needs, one.path).not.toBe("");
      expect(["/cases", ...parts.map((p) => p.path)], one.path).toContain(one.linkedFrom);
    }
  });

  it("C2: the case page links to the case's map as a part of the case, and to no saved view's map (FC1, C-0154 Q1 (a))", async () => {
    const page = await openPage(`/cases?case=${CASE}`, { recording: "case-page" });
    // The case's own map, directly, with no 303 on the way (the review of 6c53ba38c, its second leftover).
    expect(mainLinks(page.html)).toContain(`/cases/map?case=${CASE}&graph=now`);
    expect(mainLinks(page.html)).not.toContain(`/cases/map?case=${CASE}`);
    expect(mainLinks(page.html).filter((href) => href.startsWith("/cases/map") && href.includes("view="))).toEqual([]);
    expect(page.text).not.toContain("Show Night berths on a map");
    // Drawn from the pages served: without the map page, nothing links to it.
    const without = await openPage(`/cases?case=${CASE}`, { recording: "case-page", app: { pages: ALL_PAGES.filter((p) => p.path !== "/cases/map") } });
    expect(mainLinks(without.html).some((href) => href.startsWith("/cases/map"))).toBe(false);
  });

  it("C1e: a page added to the table and named in no list is found (C1a shown red)", () => {
    const planted = [...ALL_PAGES.map((p) => p.path), "/cases/a-new-page"];
    expect(unclassified(planted)).toEqual(["/cases/a-new-page"]);
  });

  it("C1f: no two links on the case page with different destinations share a name (WCAG 2.4.4): the contents' History and the part Case history", async () => {
    const page = await openPage(`/cases?case=${CASE}`, { recording: "case-page" });
    expect(page.status).toBe(200);
    expect(namedLinks(page.html).length).toBeGreaterThan(15);
    expect(sharedNames(namedLinks(page.html))).toEqual([]);
  });

  it("C1g: the check in C1f finds two links of one name going to two places, and lets two going to one place be (C1f shown red)", () => {
    expect(sharedNames([{ name: "History", href: "#history" }, { name: "History", href: "/cases/case-history?case=c" }])).toEqual(["History"]);
    expect(sharedNames([{ name: "Brief", href: "#brief" }, { name: "Brief", href: "#brief" }])).toEqual([]);
  });
});
