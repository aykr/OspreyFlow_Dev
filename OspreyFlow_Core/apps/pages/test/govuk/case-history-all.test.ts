/**
 * The case's History, a page of the GOV.UK tree (FS7; the owner's ruling R96; the final prototype's `casesettings` screen, History).
 *
 *   GET /cases/case-history?case=<id>[&kind=case_step|dossier|data|case]   one read, `GET /v1/investigations/{id}/case-history`, as the
 *                                                                          person, with the case's own read first and the list
 *
 * Every entry, newest first, with who, when, its kind and what; filters by kind, each with its count of what this reader is shown; a
 * case step's "Restore to before this" goes to the history's asking page for the step before (`/cases/history?case=…&step=…`), whose
 * own form restores; a dossier entry's "Open" opens that version; a data event says "Never undone". Its fixture is `dossiersConduit.ts`.
 *
 * Which test fails if the page is broken (rule 15):
 *  - an entry, a count or a filter missing, or out of order                               -> CH1
 *  - a filter showing another kind, or its count wrong                                     -> CH2
 *  - an item or a dossier the reader may not see on the page, or counted                   -> CH3
 *  - Restore offered to a Viewer, or not leading to the asking page for the step before    -> CH4 (scripts off)
 *  - a refused read said otherwise than the page of a path nothing serves, or a right      -> CH5
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type { OpenedPage, RecordedConduit } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { withoutCaseBar } from "../support/caseBar.js";
import { CASE, dossiersConduit } from "./dossiersConduit.js";
import type { DossiersConduit } from "./dossiersConduit.js";

const PATH = `/cases/case-history?case=${CASE}`;
const conduits: DossiersConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function signedIn(as = "alex"): Promise<{ app: Express; cookie: string; conduit: DossiersConduit }> {
  const token = bearer();
  const conduit = await dossiersConduit([{ token, key: as }]);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }), identityProvider: providerFor(token), sessionSecret: generateSecret(48),
    pages: ALL_PAGES, tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 64, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });  // fmt: skip
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  return { app, cookie, conduit };
}

async function open(as: string, path: string): Promise<OpenedPage & { calls: string[] }> {
  const w = await signedIn(as);
  w.conduit.calls.splice(0);
  const res = await request(w.app).get(path).set("Cookie", w.cookie);
  const stub = {} as RecordedConduit;
  const calls = w.conduit.calls.filter((c) => c.url.startsWith("/v1/investigations")).map((c) => `${c.method} ${c.url}`);
  return { url: path, status: res.status, html: res.text, text: textOf(res.text), res, app: w.app, cookie: w.cookie, calls, unrecorded: [], conduit: stub };
}

const mainOf = (html: string): Element => new JSDOM(withoutCaseBar(html)).window.document.querySelector("main") as Element;
const textIn = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const rows = (main: Element): string[][] =>
  Array.from(main.querySelectorAll("#history-table tbody tr")).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => textIn(c)));
const filters = (main: Element): string[] => Array.from(main.querySelectorAll('nav[aria-label="Kinds of change"] li')).map((li) => textIn(li));

describe("the case's History (FS7)", () => {
  it("CH1: every entry newest first, with who, when, kind and what, and the filters with their counts", async () => {
    const page = await open("alex", PATH);
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(textIn(main.querySelector("h1"))).toBe("History");
    expect(page.text).toContain("Restore works on case steps only: what was in the case, the layout and filters.");
    expect(filters(main)).toEqual(["All (13)", "Case steps (3)", "Dossiers (6)", "Data (2)", "Case (2)"]);
    const table = rows(main);
    expect(table[0]).toEqual(["6 December", "Priya Shah", "Case step", "Expanded", "Restore to before this"]);
    expect(table.find((r) => r[3] === "Submitted: 07700 900418")).toEqual(["3 December", "Priya Shah", "Data", "Submitted: 07700 900418", "Never undone"]);
    expect(table.find((r) => r[3]?.startsWith("Dossier “Ryan Vance runs the handset supply on Wing F”: version 3"))?.[4]).toBe("Open");
    expect(table[table.length - 1]).toEqual(["1 December", "Demo Analyst", "Case", "Created the case", ""]);
    expect(page.calls).toEqual([`GET /v1/investigations/${CASE}`, `GET /v1/investigations/${CASE}/case-history`, "GET /v1/investigations"]);
    await checkPage(page);
  });

  it("CH2: a filter shows its kind alone", async () => {
    const page = await open("alex", `${PATH}&kind=data`);
    const table = rows(mainOf(page.html));
    expect(table.map((r) => r[2])).toEqual(["Data", "Data"]);
    expect(textIn(mainOf(page.html).querySelector('nav[aria-label="Kinds of change"] [aria-current="page"]'))).toBe("Data (2)");
    const bad = await open("alex", `${PATH}&kind=everything`);
    expect(bad.status).toBe(404);
  });

  it("CH3: an item or a dossier the reader may not see is not on the page, nor counted", async () => {
    const alex = await open("alex", PATH);
    expect(alex.text).not.toContain("Source 41");
    const priya = await open("priya", PATH);
    expect(priya.text).toContain("Source 41");
    expect(filters(mainOf(priya.html))[3]).toBe("Data (3)");
  });

  it("CH4: Restore to before this goes to the asking page for the step before, for an Editor alone (scripts off)", async () => {
    const page = await open("alex", PATH);
    const asked = await follow(page, "Restore to before this");
    expect(asked.url).toBe(`/cases/history?case=${CASE}&step=s-2`);
    const viewer = await open("olu", PATH);
    expect(viewer.text).not.toContain("Restore to before this");
  });

  it("CH5: a Reports viewer is told which right; no level is the page of a path nothing serves", async () => {
    const reports = await open("reports", PATH);
    expect(reports.status).toBe(403);
    expect(reports.text).toContain("You need the right to investigate");
    const stranger = await open("stranger", PATH);
    expect(stranger.status).toBe(404);
    for (const path of ["/cases/case-history", `${PATH}&other=1`, `${PATH}&kind=`]) {
      const answered = await open("alex", path);
      expect(answered.status, path).toBe(404);
      expect(answered.calls, path).toEqual([]);
    }
  });
});
