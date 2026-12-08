/**
 * The chosen case flows through, and dataset work is the data engineers' (B6, CASE-FLOW; the owner's R109 of 6 December 2026; ADR-146
 * Amendment 8). The walks are `keyboard/case-flow.spec.ts` and `scripts-off/case-flow.spec.ts`; this file holds what each page draws, through
 * the kit (the real app, the recorded Conduit, scripts off).
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - the service navigation's Rules and alerts dropping the page's case (the Preview's fault, 11:55)           -> CFU1
 *  - a case carried into a place that is not the case's (Load data, Admin), or out of a page with no case     -> CFU1, CFU2
 *  - "Choose a case" said with a case chosen, or no plain "Change case" beside it                              -> CFU3
 *  - Change case losing which alerts were shown (open or closed)                                               -> CFU3
 *  - the navigation's search on a Rules and alerts page searching every case when one is chosen               -> CFU4
 *  - the case's search offered to a reader whose rights are known to lack investigate (a Reports viewer)      -> CFU10
 *  - the case carried by Rules and alerts losing the menu's order (FC13)                                       -> CFU11
 *  - a case's page (Search results, Timeline, Case settings, New case) ending Where you are without its own name -> CFU12
 *    (R121's withheld search on a case bar's page falling back to the case's own: `test/batch8/reports-viewer-case.test.ts` RV4)
 *  - a rule started from a case with one dataset asking which (ADR-146 Amendment 8)                             -> CFU5
 *  - a rule started from a case with several offering any but the route's (the case's own: the Conduit's
 *    `test_a_rule_is_declared_only_on_the_cases_own_source_or_composite` holds the route)                     -> CFU6
 *  - a link into Load data on an analyst's screen for a person whose rights do not open Load data             -> CFU7, CFU8, CFU9
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";

afterEach(closeAll);

const FLOW = "case-flow-walk";
const CASE = "case-b4";
const QUEUE = `/alert-queue?case=${CASE}`;

function doc(html: string): Document {
  return new JSDOM(html).window.document;
}

/** The service navigation's links (the pack's frame: GOV.UK's service navigation, labelled Places), as `[words, address]`. */
function placeLinks(html: string): [string, string][] {
  const nav = doc(html).querySelector("nav[aria-label='Places']");
  return Array.from(nav?.querySelectorAll("a") ?? []).map((a) => [(a.textContent ?? "").replace(/\s+/g, " ").trim(), a.getAttribute("href") ?? ""]);
}

/** The Rules and alerts tree's links outside its leaves (its Change case). */
function treeLink(html: string, words: string): string | null | undefined {
  const nav = doc(html).querySelector("main nav[aria-label='Rules and alerts']");
  const found = Array.from(nav?.querySelectorAll("a") ?? []).find((a) => (a.textContent ?? "").trim() === words);
  return found === undefined ? undefined : found.getAttribute("href");
}

/** `rec` with the person's rights answered as `rights`. */
function withRights(rec: string | Recording, rights: string[]): Recording {
  const base = typeof rec === "string" ? recording(rec) : rec;
  return { answers: [{ request: "GET /v1/me/rights", status: 200, body: { rights } }, ...base.answers.filter((a) => a.request !== "GET /v1/me/rights")] };
}

/** `rec` with one request answered as `body` instead. */
function answering(rec: string, request: string, body: unknown): Recording {
  const base = recording(rec);
  return { answers: [{ request, status: 200, body }, ...base.answers.filter((a) => a.request !== request)] };
}

const FLOW_RIGHTS = (recording(FLOW).answers.find((a) => a.request === "GET /v1/me/rights")?.body as { rights: string[] }).rights;
/** Load data's own right (`places.json`: the ingest place opens on `edit_pipelines`). */
const LOAD_DATA = "edit_pipelines";

describe("the chosen case flows through (R109)", () => {
  it("CFU1: on a page of the case, the service navigation's Rules and alerts opens on the case, and no other place carries it", async () => {
    const page = await openPage(`/reports?case=${CASE}`, { recording: withRights(FLOW, [...FLOW_RIGHTS, LOAD_DATA, "administer_system"]) });
    expect(page.status).toBe(200);
    const links = placeLinks(page.html);
    expect(links.find(([words]) => words === "Rules and alerts")?.[1]).toBe(QUEUE);
    // Load data is dataset work and Admin the deployment's: neither is a case's, so neither carries it.
    for (const [words, href] of links.filter(([w]) => w !== "Rules and alerts")) expect(href, words).not.toContain("case=");
    expect(links.map(([words]) => words)).toEqual(expect.arrayContaining(["Load data", "Admin"]));
  });

  it("CFU2: with no case chosen, Rules and alerts opens on the list of cases, as before", async () => {
    const page = await openPage("/alert-queue", { recording: FLOW });
    expect(page.status).toBe(200);
    expect(placeLinks(page.html).find(([words]) => words === "Rules and alerts")?.[1]).toBe("/alert-queue");
    expect(page.text).toContain("Choose a case to see its alert queue.");
    expect(treeLink(page.html, "Change case")).toBeUndefined();
  });

  it("CFU3: with a case chosen, every Rules and alerts page says a plain Change case, never Choose a case, and keeps open or closed", async () => {
    for (const [path, change] of [
      [QUEUE, "/alert-queue"],
      [`${QUEUE}&status=closed`, "/alert-queue?status=closed"],
      [`/rules?case=${CASE}`, "/alert-queue"],
      [`/rules?case=${CASE}&part=screening`, "/alert-queue"],
    ] as const) {
      const page = await openPage(path, { recording: FLOW });
      expect(page.status, path).toBe(200);
      expect(treeLink(page.html, "Change case"), path).toBe(change);
      expect(page.text, path).not.toContain("Choose a case");
    }
  });

  it("CFU4: on a Rules and alerts page with a case chosen, the navigation's search is the case's own", async () => {
    const page = await openPage(QUEUE, { recording: FLOW });
    const form = doc(page.html).querySelector("form[data-frame-search]");
    expect(form?.getAttribute("action")).toBe("/cases/search");
    expect(form?.querySelector("input[type=hidden][name=case]")?.getAttribute("value")).toBe(CASE);
    expect(form?.querySelector("label")?.textContent?.trim()).toBe("Search this case");
    // With none chosen, it is still a search of your cases.
    const list = await openPage("/alert-queue", { recording: FLOW });
    expect(doc(list.html).querySelector("form[data-frame-search]")?.getAttribute("action")).toBe("/cases");
  });

  it("CFU10 (B1's R121 check): a Reports viewer, whose rights lack investigate, is never offered the case's search, which would refuse them", async () => {
    const viewer = await openPage(QUEUE, { recording: withRights(FLOW, ["read_alert_queue", "read_reports", "read_data_feeds"]) });
    expect(viewer.status).toBe(200);
    const form = doc(viewer.html).querySelector("form[data-frame-search]");
    expect(form?.getAttribute("action")).toBe("/cases");
    expect(form?.querySelector("input[type=hidden][name=case]")).toBeNull();
    expect(form?.querySelector("label")?.textContent?.trim()).toBe("Search your cases");
    expect(viewer.text).not.toContain("Search this case");
    // With the rights unread, it is the case's own, as before (the route refuses: drawing is never the gate).
    const unread = await openPage(QUEUE, { recording: { answers: [{ request: "GET /v1/me/rights", status: 503, body: {} }, ...recording(FLOW).answers.filter((a) => a.request !== "GET /v1/me/rights")] } });
    expect(doc(unread.html).querySelector("form[data-frame-search]")?.getAttribute("action")).toBe("/cases/search");
  });

  it("CFU11 (CASE-FLOW meeting C1 and landing A): the places keep the rights answer's order (FC13), and Rules and alerts still opens on the chosen case", async () => {
    const rights = [...FLOW_RIGHTS, LOAD_DATA, "administer_system"];
    const ordered: Recording = {
      answers: [{ request: "GET /v1/me/rights", status: 200, body: { rights, place_order: ["admin", "rules", "ingest", "glass"] } }, ...recording(FLOW).answers.filter((a) => a.request !== "GET /v1/me/rights")],
    };
    const page = await openPage(`/reports?case=${CASE}`, { recording: ordered });
    expect(page.status).toBe(200);
    const links = placeLinks(page.html).filter(([words]) => words !== "Home");
    expect(links.map(([words]) => words)).toEqual(["Admin", "Rules and alerts", "Load data", "Analyse networks"]);
    expect(links.find(([words]) => words === "Rules and alerts")?.[1]).toBe(QUEUE);
  });
});

describe("a case's page ends Where you are with its own name (the final prototype; B7's search review, S4)", () => {
  /** Where you are, as read: the crumbs, the visually hidden separators left out. */
  const crumbs = (html: string): string[] =>
    (doc(html).querySelector("p.app-context-bar__where")?.textContent ?? "")
      .replace(/^Where you are:\s*/, "")
      .split("›")
      .map((c) => c.replace(/^\s*,\s*/, "").replace(/\s+/g, " ").trim());

  it("CFU12: Search results, Timeline, Case settings and New case each end the trail, after the case where there is one", async () => {
    for (const [path, rec, want] of [
      ["/cases/search?case=c-quay&q=harbour", "search-results", ["Analyse networks", "Quay lights", "Search results"]],
      ["/cases/search?case=c-quay", "search-results", ["Analyse networks", "Quay lights", "Search results"]],
      ["/cases/timeline?case=c-quay", "timeline-days", ["Analyse networks", "Quay lights", "Timeline"]],
      ["/cases?case=c-quay&settings=1", "case-page", ["Analyse networks", "Quay lights", "Case settings"]],
      ["/cases?new=1", "case-page", ["Analyse networks", "New case"]],
      // The case's own page, and its graph, are the case itself: nothing after its name.
      ["/cases?case=c-quay", "case-page", ["Analyse networks", "Quay lights"]],
    ] as const) {
      const page = await openPage(path, { recording: rec });
      expect(page.status, path).toBe(200);
      expect(crumbs(page.html), path).toEqual(want);
    }
  });
});

describe("a rule started from a case (ADR-146 Amendment 8)", () => {
  const NEW = `/rules?case=${CASE}&new=1`;

  it("CFU5: with one dataset the case's rules may watch, the frame opens on it and the dataset is never asked for", async () => {
    const page = await openPage(NEW, { recording: FLOW });
    expect(page.status).toBe(200);
    expect(page.text).not.toContain("Which dataset does this rule watch?");
    expect(doc(page.html).querySelectorAll("main input[type=radio][name=dataset]")).toHaveLength(0);
    expect(doc(page.html).querySelector("main input[type=hidden][name=dataset]")?.getAttribute("value")).toBe("ds-b4");
    expect(page.text).toContain("Watches Harbour calls");
  });

  it("CFU6: with more than one, only those the route offers (the case's own) are the choice, and nothing else is drawn", async () => {
    const offers = recording(FLOW).answers.find((a) => a.request === `GET /v1/investigations/${CASE}/rules/datasets`)?.body as Record<string, unknown>[];
    const two = [...offers, { ...offers[0], id: "ds-b4-calls", name: "Harbour radio log" }];
    const page = await openPage(NEW, { recording: answering(FLOW, `GET /v1/investigations/${CASE}/rules/datasets`, two) });
    expect(page.status).toBe(200);
    expect(page.text).toContain("Which dataset does this rule watch?");
    const values = Array.from(doc(page.html).querySelectorAll("main input[type=radio][name=dataset]")).map((i) => i.getAttribute("value"));
    expect(values).toEqual(["ds-b4", "ds-b4-calls"]);
  });
});

describe("dataset work is the data engineers': an analyst's screens offer no way into Load data (R109)", () => {
  const studioLinks = (html: string): string[] =>
    Array.from(doc(html).querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "").filter((h) => h.startsWith("/studio"));

  it("CFU7: the case's own page lists Load data for this case only for a person whose rights open Load data", async () => {
    const analyst = await openPage("/cases?case=c-quay", { recording: "case-page" });
    expect(analyst.status).toBe(200);
    expect(studioLinks(analyst.html)).toEqual([]);
    expect(analyst.text).not.toContain("Load data for this case");
    const engineer = await openPage("/cases?case=c-quay", { recording: withRights("case-page", ["create_case", "extract_files", "investigate", "work_cases", "trace_ownership", LOAD_DATA]) });
    expect(studioLinks(engineer.html)).toEqual(["/studio?case=c-quay"]);
  });

  it("CFU8: the timeline with no dated events links to Load data only for a person whose rights open it", async () => {
    const analyst = await openPage("/cases/timeline?case=c-quay", { recording: "timeline-empty" });
    expect(analyst.text).toContain("This case has no dated events.");
    expect(studioLinks(analyst.html)).toEqual([]);
    const engineer = await openPage("/cases/timeline?case=c-quay", { recording: withRights("timeline-empty", ["investigate", LOAD_DATA]) });
    expect(studioLinks(engineer.html)).toEqual(["/studio"]); // FC14: Load data is keyed by the unit's datasets, never a case
  });

  it("CFU9: Data feeds with none links to Load data only for a person whose rights open it", async () => {
    const analyst = await openPage("/reports/data-feeds?case=case-quiet", { recording: "reports-data-feeds" });
    expect(analyst.status).toBe(200);
    expect(studioLinks(analyst.html)).toEqual([]);
    const rights = (recording("reports-data-feeds").answers.find((a) => a.request === "GET /v1/me/rights")?.body as { rights: string[] }).rights;
    const engineer = await openPage("/reports/data-feeds?case=case-quiet", { recording: withRights("reports-data-feeds", [...rights, LOAD_DATA]) });
    expect(studioLinks(engineer.html)).toEqual(["/studio"]); // FC14: no case in a Load data address
  });
});
