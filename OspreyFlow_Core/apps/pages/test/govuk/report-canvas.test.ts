/**
 * Reports › Reports, the report canvas as a GOV.UK page (FS6, FC12; the owner's rulings R99 and R100; the final prototype's `reports`
 * screen's Reports tab and its `reportcanvas` screen), drawn on the server and whole without a script: every drag of the prototype is a
 * button or a form here (R99: "every action also has a button").
 *
 *   GET  /reports/canvas?case=…                        the case's reports: Report, Blocks, Version, Last changed; View, and Edit for an
 *                                                       editor; Start a report
 *   GET  /reports/canvas?case=…&report=…               one report read: each block's figures as this reader is shown them
 *   GET  /reports/canvas?case=…&report=…&edit=1        the same, with its forms: the title, Add a block, each block's Move up, Move down
 *                                                       and Remove, Tidy, and Publish this version
 *   POST /reports/canvas?case=…[&report=…]             one form (`action`), one call, then a 303 back, said once
 *
 * The Conduit is `reportCanvasConduit.ts`, which refuses what the real routes refuse and computes each reader's own figures.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the list not in the prototype's words, or Edit offered to a Viewer                                                  -> RC1, RC2
 *  - a reader without the right not told it by name (REQ-044)                                                            -> RC2
 *  - a block's figures not this reader's own, or "withheld" said as zero (R99)                                           -> RC3
 *  - a form drawn for a Viewer, or a Viewer's hand-posted change drawn as done                                           -> RC4
 *  - a report started, a block added, moved, removed, the report tidied or published, needing a script or not done       -> RC5
 *  - Move up or Move down leaving the blocks in the order they were (the block before at the top of the grid)              -> RC5
 *  - an empty title not refused at its field, with nothing sent (REQ-008)                                                -> RC6
 *  - a report not in the case read as anything but the one not-found page (rule 3)                                       -> RC7
 *  - the case's reports drawn without FC12's tab row, or with Reports not its current tab, first (relay 14:41, Q-F2)       -> RC8
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type { OpenedPage, RecordedConduit } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { withoutCaseBar } from "../support/caseBar.js";
import { CASE } from "./dossiersConduit.js";
import { reportCanvasConduit } from "./reportCanvasConduit.js";
import type { CanvasConduit } from "./reportCanvasConduit.js";

const LIST = `/reports/canvas?case=${CASE}`;
const ONE = `${LIST}&report=r-calls`;
const conduits: CanvasConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Signed {
  app: Express;
  cookie: string;
  conduit: CanvasConduit;
}

async function signedIn(as: string): Promise<Signed> {
  const token = bearer();
  const conduit = await reportCanvasConduit([{ token, key: as }]);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }), identityProvider: providerFor(token), sessionSecret: generateSecret(48),
    pages: ALL_PAGES, tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 64, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });  // fmt: skip
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  return { app, cookie, conduit };
}

async function open(w: Signed, path: string): Promise<OpenedPage> {
  const res = await request(w.app).get(path).set("Cookie", w.cookie);
  const stub = { url: "", calls: [], unrecorded: [], sent: [], close: async () => undefined } as unknown as RecordedConduit;
  return { url: path, status: res.status, html: res.text, text: textOf(res.text), res, app: w.app, cookie: w.cookie, calls: [], unrecorded: [], conduit: stub };
}

const mainOf = (html: string): Element => new JSDOM(withoutCaseBar(html)).window.document.querySelector("main") as Element;
const textIn = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const rows = (main: Element, table: string): string[][] =>
  Array.from(main.querySelectorAll(`#${table} tbody tr`)).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => textIn(c)));
const writes = (w: Signed): string[] => w.conduit.calls.filter((c) => c.method !== "GET" && c.url.startsWith("/v1/investigations")).map((c) => `${c.method} ${c.url}`);

describe("Reports › Reports, the report canvas (FS6, FC12)", () => {
  it("RC1: the case's reports in the prototype's words, with View and Edit for an editor, and Start a report", async () => {
    const w = await signedIn("alex");
    const page = await open(w, LIST);
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    // P7 (the prototype `…_mapsidecolumn.html`, the `reports` screen: `<h1>Reports</h1>`): the title is the tab's own word, not a second heading repeating it.
    expect(textIn(main.querySelector("h1"))).toBe("Reports");
    expect(page.text).not.toContain("Reports built in this case");
    // The prototype draws "Create a new report" at the right of the title row (`margin: 0 0 20px auto`): here "Start a report", in the h1's own row.
    const row = main.querySelector("h1")?.parentElement;
    expect(row?.classList.contains("app-title-row")).toBe(true);
    expect(Array.from(row?.querySelectorAll("a") ?? []).map((a) => textIn(a))).toEqual(["Start a report"]);
    expect(page.text).toContain("Charts and tables built from this case's data to help test a hypothesis. Open one to read it, or change it with Edit.");
    expect(Array.from(main.querySelectorAll("#reports-table thead th")).map((th) => textIn(th))).toEqual(["Report", "Blocks", "Version", "Last changed", "Action"]);
    expect(rows(main, "reports-table")).toEqual([
      ["Calls around the throw-overs Published", "2", "2", "Priya Shah 5 December 2026", "View Calls around the throw-overs Edit Calls around the throw-overs"],
    ]);
    expect(page.text).toContain("Start a report");
    await checkPage(page);
  });

  it("RC2: a Viewer of the case is offered View alone; a reader without the right to investigate is told the right", async () => {
    const viewer = await open(await signedIn("olu"), LIST);
    expect(rows(mainOf(viewer.html), "reports-table").map((r) => r[4])).toEqual(["View Calls around the throw-overs"]);
    expect(viewer.text).not.toContain("Start a report");
    const reports = await open(await signedIn("reports"), LIST);
    expect(reports.status).toBe(403);
    expect(reports.text).toContain("You need the right “Investigate”");
    await checkPage(reports);
  });

  it("RC3: each block's figures are the reader's own, and withheld is said in words, never as zero (R99)", async () => {
    const official = await open(await signedIn("alex"), ONE);
    expect(official.status).toBe(200);
    const main = mainOf(official.html);
    expect(textIn(main.querySelector("h1"))).toBe("Calls around the throw-overs");
    expect(official.text).toContain("Version 2 · Marking OFFICIAL · Published");
    expect(Array.from(main.querySelectorAll("h2")).map((h) => textIn(h))).toEqual(["CALLED: a count", "CALLED: over time, by week"]);
    expect(official.text).toContain("4 events");
    expect(official.text).toContain("Some of these events are withheld: their source is above your clearance. They are not counted as zero.");
    const secret = await open(await signedIn("priya"), ONE);
    expect(secret.text).toContain("5 events");
    expect(secret.text).toContain("Version 2 · Marking SECRET · Published");
    expect(secret.text).not.toContain("withheld");
    await checkPage(official);
  });

  it("RC4: a Viewer's read has no form; a change posted by hand is the route's refusal, said", async () => {
    const w = await signedIn("olu");
    const page = await open(w, `${ONE}&edit=1`);
    expect(page.status).toBe(200);
    expect(mainOf(page.html).querySelector("form")).toBeNull();
    const csrf = (/name="_csrf" value="([^"]+)"/.exec(page.html) ?? [])[1] ?? "";
    const res = await request(w.app).post(ONE).set("Cookie", w.cookie).type("form").send({ action: "tidy", _csrf: csrf });
    expect(res.status).toBe(403);
    // Olu holds `investigate` alone: the route refuses for the right, and the page says it by name (REQ-044).
    expect(textOf(res.text)).toContain("You need the right “Record assessment” to change this case's reports.");
    expect(writes(w)).toEqual([`POST /v1/investigations/${CASE}/canvas-reports/r-calls/tidy`]);
  });

  it("RC5: start a report, add a block, move it, remove it, tidy and publish, each by its form with no script", async () => {
    const w = await signedIn("alex");
    const list = await open(w, LIST);
    const start = await follow(list, "Start a report");
    const made = await submit(start, { button: "Start the report" }, { title: "Weekend calls" });
    expect(made.status).toBe(200);
    expect(textIn(mainOf(made.html).querySelector("h1"))).toBe("Weekend calls");
    expect(made.text).toContain("The report is started.");
    const added = await submit(made, { button: "Add the block" }, { source: "event", kind: "CALLED", view: "count" });
    expect(added.text).toContain("The block is on the report.");
    expect(Array.from(mainOf(added.html).querySelectorAll("h2")).map((h) => textIn(h))).toContain("CALLED: a count");
    const twice = await submit(added, { button: "Add the block" }, { source: "event", kind: "CALLED", view: "over_time" });
    const heads = (p: OpenedPage): string[] => Array.from(mainOf(p.html).querySelectorAll("section.report-block h2")).map((h) => textIn(h));
    expect(heads(twice)).toEqual(["CALLED: a count", "CALLED: over time, by week"]);
    const moved = await submit(twice, { button: "Move CALLED: over time, by week up" }, {});
    expect(moved.text).toContain("The block is moved.");
    // The order changes, though the block before sat at the top: the two change places (R99).
    expect(heads(moved)).toEqual(["CALLED: over time, by week", "CALLED: a count"]);
    const back = await submit(moved, { button: "Move CALLED: over time, by week down" }, {});
    expect(heads(back)).toEqual(["CALLED: a count", "CALLED: over time, by week"]);
    const removed = await submit(back, { button: "Remove CALLED: a count" }, {});
    expect(removed.text).toContain("The block is removed.");
    const tidied = await submit(removed, { button: "Tidy" }, {});
    expect(tidied.text).toContain("The blocks are laid out again.");
    const published = await submit(tidied, { button: "Publish this version" }, {});
    expect(published.text).toContain("This version is published and frozen. Reports viewers can read it in Reports, Published.");
    expect(writes(w).map((c) => c.replace(/r-new-\d+/, "r").replace(/b-new-\d+/g, "b"))).toEqual([
      `POST /v1/investigations/${CASE}/canvas-reports`,
      `POST /v1/investigations/${CASE}/canvas-reports/r/blocks`,
      `POST /v1/investigations/${CASE}/canvas-reports/r/blocks`,
      `POST /v1/investigations/${CASE}/canvas-reports/r/blocks/b/order`,
      `POST /v1/investigations/${CASE}/canvas-reports/r/blocks/b/order`,
      `DELETE /v1/investigations/${CASE}/canvas-reports/r/blocks/b`,
      `POST /v1/investigations/${CASE}/canvas-reports/r/tidy`,
      `POST /v1/investigations/${CASE}/canvas-reports/r/publish`,
    ]);
    await checkPage(published);
  });

  it("RC6: an empty title is refused at its field, and nothing is sent", async () => {
    const w = await signedIn("alex");
    const start = await follow(await open(w, LIST), "Start a report");
    const empty = await submit(start, { button: "Start the report" }, { title: "  " });
    expect(empty.status).toBe(400);
    expect(mainOf(empty.html).querySelector(".govuk-error-summary a")?.getAttribute("href")).toBe("#title");
    expect(empty.text).toContain("Give the report a title");
    expect(writes(w)).toEqual([]);
    await checkPage(empty);
  });

  it("RC8: the case's reports draw FC12's tab row: Reports first and current, then the other places, each with the case", async () => {
    const w = await signedIn("alex");
    const page = await open(w, LIST);
    expect(page.status).toBe(200);
    const nav = mainOf(page.html).querySelector("nav.app-sub-tabs[aria-label='Reports']");
    expect(nav).not.toBeNull();
    const tabs = Array.from(nav?.querySelectorAll("li") ?? []).map((li) => [textIn(li), li.querySelector("a")?.getAttribute("href") ?? null]);
    expect(tabs[0]).toEqual(["Reports", null]);
    expect(tabs[1]?.[0]).toBe("Figures");
    expect(tabs[1]?.[1]).toBe(`/reports?case=${CASE}`);
  });

  it("RC7: a report not in the case is the one not-found page", async () => {
    const w = await signedIn("alex");
    const absent = await open(w, `${LIST}&report=r-nope`);
    const nothing = await open(w, "/nothing-is-here");
    expect(absent.status).toBe(404);
    expect(textIn(mainOf(absent.html))).toBe(textIn(mainOf(nothing.html)));
  });
});
