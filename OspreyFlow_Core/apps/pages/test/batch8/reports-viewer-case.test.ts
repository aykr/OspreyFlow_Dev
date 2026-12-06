/**
 * The owner's R121 (6 December 2026, ~15:00, decision 6): a case opens on its reports for a Reports viewer, and the graph link, and every
 * other case link they would be refused, is not drawn for them. A Reports viewer holds the role's rights (`packages/schemas/rights.py`,
 * `REPORTS_VIEWER`): `read_cases`, `read_alert_queue`, `read_reports`, `read_report_feed`, `read_data_feeds`; never `investigate`, which
 * the graph, its map, its saved views (R103), the timeline, the boards, the case's own page, Ask and the case's search all ask.
 *
 * Which test fails if it is broken (rule 12):
 *  - Home's recent cases opening the graph for this reader                                                   -> RV1
 *  - Home's Continue opening the graph, or opening the case's reports not counted as opening the case          -> RV2
 *  - the case list's names, its words or its last-opened link sending this reader to the graph                 -> RV3
 *  - on a case page this reader can open: a view's tab, Ask, the case's search, or a More tools page they would be refused  -> RV4
 *  - any of it for a reader who holds investigate (the graph still opens a case for them, R54)                -> RV1, RV3
 * By keyboard: `test/govuk/keyboard/reports-viewer-case.spec.ts`, RK1.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { request } from "../support/http.js";

afterEach(closeAll);
vi.setConfig({ testTimeout: 60_000 });

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** The Reports viewer role's own rights, as `packages/schemas/rights.py` gives them. */
export const REPORTS_VIEWER_RIGHTS = ["read_cases", "read_alert_queue", "read_reports", "read_report_feed", "read_data_feeds"];
const VIEWER_RIGHTS: Answer = { request: "GET /v1/me/rights", status: 200, body: { rights: REPORTS_VIEWER_RIGHTS } };
/** A holder of investigate who may read reports too: their cases still open on the graph (R54). */
const HOLDER_RIGHTS: Answer = { request: "GET /v1/me/rights", status: 200, body: { rights: ["investigate", "read_reports"] } };

/** The case list (`case-page`'s: Quay lights and Ferry routes), its figures (`reports-figures`'s case-wing and case-quiet, readdressed to Quay lights and Ferry routes),
 * then Home's and the sites list's own reads; the first answer for a request wins. `rights` first, when given. */
function world(rights?: Answer): Recording {
  const figures = JSON.parse(JSON.stringify(recording("reports-figures").answers).split("case-wing").join("c-quay").split("case-quiet").join("c-ferry")) as Answer[];
  const sites = JSON.parse(JSON.stringify(recording("sites-list").answers).split("c-harbour").join("c-quay")) as Answer[];
  const list = recording("case-page").answers.filter((a) => a.request === "GET /v1/investigations");
  // A holder of investigate's Home reads each case's counts: answered as b9-tree-walk records them, readdressed to each case.
  const counts = recording("b9-tree-walk").answers.find((a) => a.request.endsWith("/explore/counts"));
  const each = counts === undefined ? [] : ["c-quay", "c-ferry"].map((id) => ({ ...counts, request: `GET /v1/investigations/${id}/explore/counts` }));
  return { answers: [...(rights ? [rights] : []), ...list, ...figures, ...sites, ...each, ...recording("case-page").answers, ...recording("home").answers] };
}
const reportsHref = (id: string): string => `/reports?case=${id}`;
const graphHref = (id: string): string => `/cases/graph?case=${id}`;
/** Every link in the main landmark, as its address. */
const hrefsIn = (html: string): string[] => Array.from(doc(html).querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
/** Home's recent cases: each row's link. */
const recentOf = (html: string): [string, string][] => Array.from(doc(html).querySelectorAll("main th[scope='row'] a")).map((a) => [words(a), a.getAttribute("href") ?? ""]);

describe("a Reports viewer's case opens on its reports (R121)", () => {
  it("RV1: Home's recent cases open each case's reports for a Reports viewer, and its graph for a holder of investigate", async () => {
    const home = await openPage("/", { recording: world(VIEWER_RIGHTS) });
    expect(home.status).toBe(200);
    const recent = recentOf(home.html);
    expect(recent.length).toBeGreaterThan(0);
    for (const [, href] of recent) expect(href).toMatch(/^\/reports\?case=/);
    expect(hrefsIn(home.html).filter((h) => h.startsWith("/cases/graph"))).toEqual([]);
    // A holder of investigate, who may read reports too: the graph, as R54 has it.
    const holder = await openPage("/", { recording: world(HOLDER_RIGHTS) });
    for (const [, href] of recentOf(holder.html)) expect(href).toMatch(/^\/cases\/graph\?case=/);
  });

  it("RV2: opening a case's reports counts as opening it, and Home's Continue opens its reports again", async () => {
    const figures = await openPage(reportsHref("c-quay"), { recording: world(VIEWER_RIGHTS) });
    expect(figures.status).toBe(200);
    const home = await request(figures.app).get("/").set("Cookie", figures.cookie);
    const d = doc(home.text);
    const go = Array.from(d.querySelectorAll("main a")).find((a) => words(a) === "Quay lights" && !a.closest("table"));
    expect(go?.getAttribute("href")).toBe(reportsHref("c-quay"));
    expect(hrefsIn(home.text).filter((h) => h.startsWith("/cases/graph"))).toEqual([]);
  });

  it("RV3: in Your cases a Reports viewer's case names open their reports, the list says so, and the last-opened link does too", async () => {
    const list = await openPage("/cases", { recording: world(VIEWER_RIGHTS) });
    expect(list.status).toBe(200);
    const names = Array.from(doc(list.html).querySelectorAll("main tbody th a")).map((a) => [words(a), a.getAttribute("href")]);
    expect(names).toEqual([
      ["Quay lights", reportsHref("c-quay")],
      ["Ferry routes", reportsHref("c-ferry")],
    ]);
    expect(list.text).toContain("Open a case to read its reports: its name opens them.");
    expect(list.text).not.toContain("its name opens its graph");
    await checkPage(list);
    // Once the case's reports are opened, the list's way back to the last case opens them too.
    const opened = await request(list.app).get(reportsHref("c-quay")).set("Cookie", list.cookie);
    expect(opened.status).toBe(200);
    const again = await request(list.app).get("/cases").set("Cookie", list.cookie);
    expect(hrefsIn(again.text).filter((h) => h.startsWith("/cases/graph"))).toEqual([]);
    expect(hrefsIn(again.text)).toContain(reportsHref("c-quay"));
    // A holder of investigate, who may read reports too: names open the graph (R54).
    const holder = await openPage("/cases", { recording: world(HOLDER_RIGHTS) });
    expect(Array.from(doc(holder.html).querySelectorAll("main tbody th a")).map((a) => a.getAttribute("href"))).toEqual([graphHref("c-quay"), graphHref("c-ferry")]);
  });

  it("RV4: on a case page a Reports viewer can open, no view's tab, no Ask, no case search, and no More tools page they would be refused", async () => {
    const sites = await openPage("/cases/sites?case=c-quay", { recording: world(VIEWER_RIGHTS) });
    expect(sites.status).toBe(200);
    const d = doc(sites.html);
    // The views: the graph and its map ask investigate (R103), the timeline and the boards are answered only to a holder.
    const tabs = Array.from(d.querySelectorAll("nav[aria-label='Views of this case'] a, nav[aria-label='Views of this case'] strong")).map(words);
    for (const refused of ["Graph", "Map", "Timeline", "Board"]) expect(tabs).not.toContain(refused);
    // Ask asks investigate (its page is a holder's alone); the case's search asks it too: the navigation searches the person's cases.
    const all = Array.from(d.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    expect(all.filter((h) => h.startsWith("/cases/ask"))).toEqual([]);
    expect(d.querySelector("form[action='/cases/search']")).toBeNull();
    expect(d.querySelector("form[action='/cases']")).not.toBeNull();
    // More tools: no page answered only to a holder of investigate (Link types in this case, the assessment).
    const more = Array.from(d.querySelectorAll("nav[aria-label='This case'] details a")).map((a) => a.getAttribute("href") ?? "");
    for (const refused of ["/cases/link-types?case=c-quay", "/cases/assessment?case=c-quay", "/cases/history?case=c-quay", "/cases/explore?case=c-quay", "/cases/patterns?case=c-quay"]) expect(more).not.toContain(refused);
    // Reports is theirs.
    expect(Array.from(d.querySelectorAll("nav[aria-label='This case'] a")).map((a) => a.getAttribute("href"))).toContain(reportsHref("c-quay"));
  });
});
