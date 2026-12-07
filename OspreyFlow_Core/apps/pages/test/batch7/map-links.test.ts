/**
 * The ways to the case map (0.7.5 batch 7; batch 6's review W5: "the map has no link from the case page or a saved view yet"). Batch 7 gave
 * a saved view's page a link to that view's map. FC1 (the owner's R96; the conductor's ruling C-0154, Q3 (a)) made the map the case's own
 * map only: a saved view's page (held with Q2) links to no map, and the map is reached from the case's parts and the graph's Graph | Map
 * switch (R68, `graph-map.test.ts` GM5 and GM6), which open the case's own map.
 *
 * Which test fails if it is broken (rule 12):
 *  - a saved view's page with a way to a view's map, or the case's parts' way to the map not the case's own, or a 303 -> LK1
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { casePartLinks } from "../../server/views/casePartsWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { mapWorld } from "./support/mapWorld.js";

afterEach(closeAll);

describe("ways to the case map (batch 6's review W5; C-0154, Q3)", () => {
  it("LK1: a saved view's page links to no map of the view; the case's parts open the case's own map directly", async () => {
    const page = await openPage("/cases/views?case=k-depots&view=k-twelve", { recording: mapWorld({ answers: [{ request: "POST /v1/analytics/first-seen", status: 403, body: { detail: { error: "right_required", right: "investigate" } } }] }) });
    expect(page.status).toBe(200);
    const hrefs = Array.from(new JSDOM(page.html).window.document.querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
    // The case's own tabs link its own map; nothing links a view's.
    expect(hrefs.filter((href) => href.startsWith("/cases/map") && href.includes("view="))).toEqual([]);
    const toMap = casePartLinks("k-depots", new Set(["/cases/map"]), ["investigate"]).flatMap((g) => g.links).find((l) => l.href?.startsWith("/cases/map"));
    // Straight to the case's own map, with no 303 on the way (the review of 6c53ba38c, its second leftover).
    expect(toMap?.href).toBe("/cases/map?case=k-depots&graph=now");
    const map = await openPage(toMap?.href as string, { recording: mapWorld() });
    expect(map.status).toBe(200);
    expect(map.calls).toContain("GET /v1/investigations/k-depots/working-set/members");
  }, 30_000);
});
