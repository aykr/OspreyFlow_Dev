/**
 * The map without a view (0.7.5 batch 6, slice M1; the F1 look of 2 December 2026: "`/cases/map` answers 404 even with a case"). Batch 6
 * made `/cases/map?case=…` the choice of one of the case's saved views. FC1 (the owner's R96; the conductor's ruling C-0154, Q3 (a)) made
 * the map the case's own map only: the case alone is now a 303 to it (`graph=now`, R68), and nothing is asked first. Run with the kit
 * against recorded answers (`test/recorded/map-choose*.json`).
 *
 * Which test fails if it is broken (rule 12):
 *  - `/cases/map?case=…` answering 404, listing saved views, or asking the Conduit anything               -> MC1
 *  - `play` beside the case lost on the way to the case's own map                                         -> MC2
 *  - a case that is not one plain value answered as anything but the page of a path nothing serves       -> MC3
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";

afterEach(closeAll);

const CHOOSE = "/cases/map?case=c-harbour";
const caseCalls = (calls: string[]): string[] => calls.filter((c) => c.includes("/v1/investigations"));

describe("the map without a view is the case's own map (slice M1; C-0154, Q3)", () => {
  it("MC1: a case's map with no view is a 303 to the case's own map, and nothing is asked", async () => {
    const page = await openPage(CHOOSE, { recording: "map-choose" });
    expect(page.status).toBe(303);
    expect(page.res.headers["location"]).toBe(`${CHOOSE}&graph=now`);
    expect(caseCalls(page.calls)).toEqual([]);
    expect(page.text).not.toMatch(/saved view/i);
  }, 30_000);

  it("MC2: with `play`, the 303 keeps it, so the case's own map plays the item (R32, R62)", async () => {
    const page = await openPage(`${CHOOSE}&play=b7-v-van`, { recording: "map-choose" });
    expect(page.status).toBe(303);
    expect(page.res.headers["location"]).toBe(`${CHOOSE}&graph=now&play=b7-v-van`);
    expect(caseCalls(page.calls)).toEqual([]);
  }, 30_000);

  it("MC3: a case that is not one plain value is the page of a path nothing serves, and nothing is asked", async () => {
    const unknown = await openPage("/nothing-is-served-here", { recording: "map-choose" });
    for (const path of ["/cases/map", "/cases/map?case=", "/cases/map?case=..", "/cases/map?case=a/b", "/cases/map?case=c-harbour&case=c-other"]) {
      const page = await openPage(path, { recording: "map-choose" });
      expect(page.status, path).toBe(404);
      expect(page.text.replace(/\s+/g, " "), path).toBe(unknown.text.replace(/\s+/g, " "));
      expect(caseCalls(page.calls), path).toEqual([]);
    }
  }, 30_000);
});
