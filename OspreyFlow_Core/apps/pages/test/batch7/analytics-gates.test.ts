/**
 * The analytics reads that waited for security fix A1 are switched in code, and nothing but a test can switch them otherwise (0.7.5 batch 7;
 * batch 6's review, W4: "`MAP_HEAT` is exported mutable so tests can turn it on ... Any module could set it. A test seam that the build
 * leaves out, or a frozen object with an override only in tests, would keep it a true constant"). The heat layer and hotspot cells
 * (batch 6) and the trail (batch 7, R41) read routes that leak an end the reader may not see until A1 lands; the owner ruled the fix is
 * the Vault's, "never a page filter" (GG5c Q2 (a), 27 November 2026). A1's change turns each on by editing one literal in
 * `server/views/analyticsGates.ts`.
 *
 * Which test fails if it is broken (rule 12):
 *  - a module able to switch a read on by assignment (the object not frozen, the switch a writable property)   -> AG1
 *  - a gate left off in code now A1 is in (group 2's landing), or on before it                                -> AG1
 *  - the test seam not reaching the page (a test can no longer prove what the page does with a read off)      -> AG2
 *  - "who was near" asking its route with its read off (batch 7 review M1 (b))                              -> AG4
 *  - the seam's key used by any file outside `test/` but the gates' own module (a back door in the product)   -> AG3
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { ANALYTICS_READS, SEAM_KEY, readsOn } from "../../server/views/analyticsGates.js";
import { MAP_HEAT } from "../../server/views/batch6MapWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { switchReads } from "../support/analyticsSeam.js";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

afterEach(async () => {
  switchReads({});
  await closeAll();
});

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "dist" || name === "test") return [];
    return statSync(path).isDirectory() ? filesUnder(path) : /\.(ts|mjs|js|njk)$/.test(name) ? [path] : [];
  });
}

describe("the reads that waited for A1 (batch 6's review W4; group 2's landing with A1)", () => {
  it("AG1: each gate is on in code now A1 is in, and cannot be switched by assignment", () => {
    expect(Object.isFrozen(ANALYTICS_READS)).toBe(true);
    expect(ANALYTICS_READS).toEqual({ heat: true, near: true, trail: true });
    expect(readsOn("heat")).toBe(true);
    expect(readsOn("near")).toBe(true);
    expect(readsOn("trail")).toBe(true);
    expect(MAP_HEAT.reads).toBe(true);
    expect(Object.isFrozen(MAP_HEAT)).toBe(true);
    expect(() => {
      (MAP_HEAT as { reads: boolean }).reads = false;
    }).toThrow(TypeError);
    expect(() => {
      (ANALYTICS_READS as { heat: boolean }).heat = false;
    }).toThrow(TypeError);
    expect(MAP_HEAT.reads).toBe(true);
  });

  it("AG2: a test switches a read off through the test seam alone, and the page then asks nothing of it; {} gives back the code's own", async () => {
    switchReads({ heat: false });
    expect(MAP_HEAT.reads).toBe(false);
    expect(readsOn("heat")).toBe(false);
    expect(readsOn("trail")).toBe(true);
    const off = await openPage("/cases/map?case=k-depots&view=k-twelve", { recording: "map-depots-heat" });
    expect(off.calls.filter((c) => c === "POST /v1/analytics/geobins" || c === "POST /v1/analytics/histogram")).toEqual([]);
    switchReads({});
    expect(MAP_HEAT.reads).toBe(true);
    const on = await openPage("/cases/map?case=k-depots&view=k-twelve", { recording: "map-depots-heat" });
    expect(on.calls).toContain("POST /v1/analytics/geobins");
  }, 30_000);

  it("AG3: no file of the product but the gates' own module names the seam's key", () => {
    const naming = filesUnder(PAGES)
      .filter((path) => readFileSync(path, "utf8").includes(SEAM_KEY))
      .map((path) => relative(PAGES, path));
    expect(naming).toEqual(["server/views/analyticsGates.ts"]);
  });
});
