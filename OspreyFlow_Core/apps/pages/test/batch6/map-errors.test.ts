/**
 * The case map's errors say what happened and what the person can do (0.7.5 batch 6, slice M2; REQ-044 on the Map: "The map's failure
 * message is plain and gives a next step"; the F1 look of 2 December 2026, finding 3: a refusal must say which right). Run with the kit
 * against answers recorded from the case map's fixture Conduit (`test/recorded/map-depots*.json`).
 *
 * The geometries route checks the right before anything else (`require_right(Right.INVESTIGATE)`), so its `403 right_required` is the
 * same for any case: naming the right reveals nothing of the case (rule 3).
 *
 * Which test fails if it is broken (rule 12):
 *  - a reader without the right to investigate told only that their "role" does not let them, with no right named and no next step -> ME1
 *  - the right said by its code, or the refusal not announced                                                                  -> ME1
 *  - the basemap's absence said with no next step (the error the review saw, ENV-01)                                           -> ME2
 *  - a read that fails said with no next step and no way on                                                                    -> ME3
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                                     -> ME1, ME3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { CASE_MAP_WORDS, MODULE_WORDS } from "../../server/views/caseMapWords.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

const MAP = "/cases/map?case=k-depots&view=k-twelve";
const ADMIN = /ask an administrator/i;

const mainText = (html: string): string => (new JSDOM(html).window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("the case map's errors say what happened and what to do (slice M2, REQ-044)", () => {
  it("ME1: without the right to investigate, the map names the right and says to ask an administrator", async () => {
    const page = await openPage(MAP, { recording: "map-depots-no-investigate" });
    expect(page.status).toBe(403);
    await checkPage(page);
    const text = mainText(page.html);
    expect(text).toContain("“Investigate”");
    expect(text).toMatch(ADMIN);
    expect(text).not.toMatch(/\binvestigate\b(?!”)/);
    expect(text).not.toMatch(/page not found/i);
    expect(announced(page.html)).toContain("“Investigate”");
    // The way on is Home (R103): the view itself asks the same right, so a link to it, or to any case page, would say this again.
    const hrefs = Array.from(new JSDOM(page.html).window.document.querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs).toContain("/");
    expect(hrefs.filter((href) => href.startsWith("/cases"))).toEqual([]);
  }, 30_000);

  it("ME2: the basemap's absence, and a map that could not be drawn, each say what the person can do", () => {
    for (const words of [MODULE_WORDS.basemapNotBuilt, MODULE_WORDS.noBasemap, CASE_MAP_WORDS.basemapNotBuilt, CASE_MAP_WORDS.noBasemap]) {
      expect(words, words).toMatch(ADMIN);
      expect(words, words).toContain("Admin");
    }
    expect(MODULE_WORDS.mapFailed).toMatch(/try again|reload/i);
  });

  it("ME3: a read that fails says nothing is shown, to try again, and gives a way back to the case", async () => {
    const rec = recording("map-depots");
    const failed = { ...rec, answers: rec.answers.map((a) => (a.request === "POST /v1/analytics/geometries" ? { request: a.request, status: 500, body: { detail: "boom" } } : a)) };
    const page = await openPage(MAP, { recording: failed });
    expect(page.status).toBe(502);
    await checkPage(page);
    const text = mainText(page.html);
    expect(text).toMatch(/try again/i);
    expect(text).not.toContain("boom");
    expect(page.html).toContain('href="/cases/graph?case=k-depots"'); // the way back opens the case's graph (the R54 fixes' review, N3)
    expect(announced(page.html)).toMatch(/could not be read/);
  }, 30_000);
});
