/**
 * B2 FE8: pinning a site's plan by three matching points, and its fit (`server/siteFit.ts`). Synthetic places only (rule 9).
 *
 * Which test fails if it is broken (rule 12):
 *  - the four corners sent not the picture's own, top left first, or not where the three points put them -> SF1
 *  - a plan drawn to scale not graded Good, or its miss not 0 m                                         -> SF1
 *  - a plan stretched off its shape graded Good, or its miss not measured in metres on the ground       -> SF2
 *  - the grades' edges anywhere but 5 m and 15 m                                                        -> SF3
 *  - two points in one place, three in a line, or a mirrored choice placed rather than refused          -> SF4
 *  - corners that cross (the Conduit's grid and the map's picture need a simple four-sided shape)       -> SF1, SF2
 */
import { formsASimpleQuadrilateral } from "@ospreyflow/glass-shared";
import { describe, expect, it } from "vitest";

import { fitOf, gradeOf } from "../../server/siteFit.js";
import type { Pair } from "../../server/siteFit.js";

const CENTRE = { lat: 51.435, lon: -1.15 };
const M = { lat: 1 / 111_320, lon: 1 / (111_320 * Math.cos((CENTRE.lat * Math.PI) / 180)) };

/** Where a plan's pixel lands on the ground: `scale` metres a pixel across and `stretch` times that down, turned `bearing` degrees. */
function ground(px: number, py: number, o: { scale?: number; stretch?: number; bearing?: number } = {}): { lat: number; lon: number } {
  const scale = o.scale ?? 0.5;
  const t = ((o.bearing ?? 30) * Math.PI) / 180;
  const x = (px - 200) * scale;
  const y = -(py - 150) * scale * (o.stretch ?? 1);
  const e = x * Math.cos(t) + y * Math.sin(t);
  const n = -x * Math.sin(t) + y * Math.cos(t);
  return { lat: CENTRE.lat + n * M.lat, lon: CENTRE.lon + e * M.lon };
}

const pair = (px: number, py: number, o?: Parameters<typeof ground>[2]): Pair => ({ px, py, ...ground(px, py, o) });
const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => Math.hypot((a.lat - b.lat) / M.lat, (a.lon - b.lon) / M.lon);

describe("pinning a plan by three points (B2 FE8)", () => {
  it("SF1: a plan to scale, pinned anywhere inside it, is Good with a 0 m miss, and its four corners are the picture's, where they belong", () => {
    const fit = fitOf([pair(40, 30), pair(350, 60), pair(300, 280)], 400, 300);
    if ("refused" in fit) throw new Error(fit.refused);
    expect(fit.furthest).toBe(0);
    expect(fit.grade).toBe("good");
    expect(fit.corners.map((c) => [c.px, c.py])).toEqual([[0, 0], [400, 0], [400, 300], [0, 300]]);
    for (const c of fit.corners) expect(metres(c, ground(c.px, c.py))).toBeLessThan(0.05);
    expect(formsASimpleQuadrilateral(fit.corners)).toBe(true);
  });

  it("SF2: a plan stretched off its shape is measured in metres on the ground, and Poor", () => {
    // Drawn half again as tall as the ground it shows: the points still fit an affine placement exactly, but not the plan's own shape.
    const fit = fitOf([pair(0, 0, { stretch: 1.5 }), pair(400, 0, { stretch: 1.5 }), pair(400, 300, { stretch: 1.5 })], 400, 300);
    if ("refused" in fit) throw new Error(fit.refused);
    expect(fit.grade).toBe("poor");
    // A 200 m by 150 m plan pinned over 200 m by 225 m: the best shape-keeping placement misses by tens of metres, not pixels.
    expect(fit.furthest).toBeGreaterThan(15);
    expect(fit.furthest).toBeLessThan(60);
    expect(formsASimpleQuadrilateral(fit.corners)).toBe(true);
    for (const c of fit.corners) expect(metres(c, ground(c.px, c.py, { stretch: 1.5 }))).toBeLessThan(0.05);
  });

  it("SF3: up to 5 m is Good, up to 15 m Fair, and above that Poor", () => {
    expect([0, 5, 6, 15, 16].map(gradeOf)).toEqual(["good", "good", "fair", "fair", "poor"]);
  });

  it("SF4: two points in one place, three in a line, or the map's points the other way round are refused, not placed", () => {
    expect(fitOf([pair(0, 0), pair(0, 0), pair(400, 300)], 400, 300)).toEqual({ refused: "samePlace" });
    expect(fitOf([pair(0, 0), pair(200, 150), pair(400, 300)], 400, 300)).toEqual({ refused: "inALine" });
    const [a, b, c] = [pair(0, 0), pair(400, 0), pair(400, 300)];
    // The plan's points in one order, the map's in another: the plan would be drawn mirrored.
    expect(fitOf([a, { ...b, lat: c.lat, lon: c.lon }, { ...c, lat: b.lat, lon: b.lon }], 400, 300)).toEqual({ refused: "mirrored" });
  });
});
