/**
 * The case map is reached from the saved view it draws (0.7.5 batch 7; batch 6's review W5: "the map has no link from the case page or a
 * saved view yet"). A saved view's page links to that view's map. The case page's link is a line of `server/views/casePartsWords.ts`,
 * which batch 8 also edits, so batch 7 hands it to the conductor as a patch (the batch's report) rather than editing it.
 *
 * Which test fails if it is broken (rule 12):
 *  - a saved view's page with no way to its map, or a way to another view's map                                 -> LK1
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { CASE_MAP_WORDS } from "../../server/views/caseMapWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { follow } from "../kit/scriptsOff.js";
import { mapWorld } from "./support/mapWorld.js";

afterEach(closeAll);

describe("ways to the case map (batch 6's review W5)", () => {
  it("LK1: a saved view's page links to that view's places on a map, and the link opens it", async () => {
    const page = await openPage("/cases/views?case=k-depots&view=k-twelve", { recording: mapWorld({ answers: [{ request: "POST /v1/analytics/first-seen", status: 403, body: { detail: { error: "right_required", right: "investigate" } } }] }) });
    expect(page.status).toBe(200);
    const link = Array.from(new JSDOM(page.html).window.document.querySelectorAll("main a")).find((a) => (a.textContent ?? "").trim() === CASE_MAP_WORDS.fromView);
    expect(link?.getAttribute("href")).toBe("/cases/map?case=k-depots&view=k-twelve");
    const map = await follow(page, CASE_MAP_WORDS.fromView);
    expect(map.status).toBe(200);
    expect(map.text).toContain("Twelve depots: places on a map");
  }, 30_000);
});
