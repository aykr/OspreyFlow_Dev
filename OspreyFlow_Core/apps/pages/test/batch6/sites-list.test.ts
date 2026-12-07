/**
 * A case's list of site plans (0.7.5 batch 6, slice S1; the owner's workbook of 1 December: "Sites list says 'not available'"; backlog
 * A11). The list's route, `GET /v1/investigations/{id}/sites`, does not exist yet: it is the security batch's (A11), because it must
 * filter by each plan's marking in its own `WHERE` (rule 3). Its answer's shape is written first, here and in the batch report:
 *
 *   200 [{ "id": str, "label": str, "marking": str, "calibrated": bool, "grid_drawn": bool }]
 *
 * (GG5e1's drafted `SiteSummary` with the plan's marking added: ADR-010 Amendment 2 gives every plan one). The page is built to recorded
 * answers of that shape (`test/recorded/sites-list*.json`); until the route lands the Conduit answers 405 and the page says the list is
 * not available, with what the person can do.
 *
 * Which test fails if it is broken (rule 12):
 *  - a plan of the answer not listed, or listed without its marking, its state on the map or its grid            -> SL1
 *  - a plan's id in the page's words                                                                             -> SL1
 *  - no way to add a plan, or to the case's map, from the list                                                    -> SL1
 *  - a reader without the right to edit the graph offered the upload, or not told which right it needs             -> SL2
 *  - the route's absence said with no next step                                                                   -> SL3
 *  - a row not of the route's shape drawn as a plan                                                                -> SL4
 *  - a refusal for want of the right to investigate said as "Page not found", or without the right's name          -> SL5
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                         -> SL1 to SL5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { SITE_LIST_WORDS } from "../../server/views/batch6SitesWords.js";
import { MAPS_WORDS } from "../../server/views/mapsAndSitesWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";

afterEach(closeAll);

const LIST = "/cases/sites?case=c-harbour";
const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const rows = (html: string): string[] => Array.from(doc(html).querySelectorAll("#site-plans tbody tr")).map((tr) => (tr.textContent ?? "").replace(/\s+/g, " ").trim());

describe("a case's list of site plans (slice S1, to A11's answer)", () => {
  it("SL1: each plan is a row: its name a link to it, its marking, whether it is on the map and whether its grid is drawn", async () => {
    const page = await openPage(LIST, { recording: "sites-list" });
    expect(page.status).toBe(200);
    await checkPage(page);
    const listed = rows(page.html);
    expect(listed).toHaveLength(2);
    expect(listed[0]).toContain("North depot yard");
    expect(listed[0]).toContain("OFFICIAL");
    // B2 FE8: one Plan column says whether it is pinned and its grid drawn.
    expect(listed[0]).toContain(MAPS_WORDS.pinnedGrid);
    expect(listed[1]).toContain("Quay sheds");
    expect(listed[1]).toContain("OFFICIAL-SENSITIVE");
    expect(listed[1]).toContain(MAPS_WORDS.notPinned);
    expect(page.html).toContain('href="/cases/sites?case=c-harbour&amp;site=site-north"');
    expect(page.text).not.toMatch(/site-north|site-quay/);
    // The ways on: add a plan (the page's main action), and the case's map.
    expect(page.html).toContain('href="/cases/sites?case=c-harbour&amp;add=1"');
    const map = await follow(page, MAPS_WORDS.toMap);
    // C-0154, Q3 (a): the case's own map, linked straight.
    expect(map.url).toBe("/cases/map?case=c-harbour&graph=now");
  }, 30_000);

  it("SL2: a reader without the right to add site plans sees the list, no upload, and which right adding a plan needs (ADR-112 Amendment 11)", async () => {
    const page = await openPage(LIST, { recording: "sites-list-viewer" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(rows(page.html)).toHaveLength(2);
    expect(doc(page.html).querySelector("main input[type='file']")).toBeNull();
    expect(page.html).not.toContain("add=1");
    expect(mainText(page.html)).toContain("“Add site plans”");
    expect(mainText(page.html)).toMatch(/ask an administrator/i);
  }, 30_000);

  it("SL3: before the list's route exists, the page says the list is not available and what to do", async () => {
    const page = await openPage(LIST, { recording: "sites-list-no-route" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(mainText(page.html)).toContain(SITE_LIST_WORDS.unavailable);
    expect(page.html).toContain('href="/cases/sites?case=c-harbour&amp;add=1"');
  }, 30_000);

  it("SL4: a row not of the route's shape (no marking) is not drawn as a plan: the list could not be read", async () => {
    const page = await openPage(LIST, { recording: "sites-list-old-shape" });
    expect(rows(page.html)).toHaveLength(0);
    expect(mainText(page.html)).toContain(SITE_LIST_WORDS.failed);
  }, 30_000);

  it("SL5: without the right to investigate, the list names the right and says to ask an administrator", async () => {
    const page = await openPage(LIST, { recording: "sites-list-no-investigate" });
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(mainText(page.html)).toContain("“Investigate”");
    expect(mainText(page.html)).not.toMatch(/page not found/i);
    expect(announced(page.html)).toContain("“Investigate”");
  }, 30_000);
});
