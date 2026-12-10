/**
 * The trail's map module, read as plain functions (0.7.5 batch 7, piece 5; the brief's section 4). What it draws at a moment of the slice
 * (`trailFrame`), from the data block the server writes, and the module's own source held to the page's rules. The browser proves the
 * same end to end, by keyboard (`test/govuk/keyboard/case-map-trail.spec.ts`).
 *
 * Which test fails if it is broken (rule 12):
 *  - a line between two sightings that is not straight (snapped, or a route), or joins them out of time order          -> TM1
 *  - the position between two sightings drawn as known, or not on the straight line between them                       -> TM1
 *  - a subject at a camera drawn hollow, or one not yet seen drawn at all                                                -> TM1
 *  - "how long the trail stays" not dropping the older sightings, or "the whole slice" dropping any                     -> TM2
 *  - two subjects with the same line pattern (colour the only signal)                                                    -> TM3
 *  - a data block that is not the trail's drawn anyway                                                                   -> TM3
 *  - a colour literal, `innerHTML` or markup as a string in the module                                                   -> TM4
 *  - the player's ticks not one a sighting, not placed by time, or a subject told apart by colour alone (P8)              -> TM5
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { momentOf, trailDataOf, trailFrame, trailTicks } from "../../modules/map/caseMapTrail.js";
import type { TrailData } from "../../modules/map/caseMapTrail.js";
import { PATTERNS, momentWords } from "../../server/views/batch7TrailWords.js";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const T = (hhmm: string): number => Date.parse(`2026-03-08T${hhmm}:00Z`);

const DATA: TrailData = {
  subjects: PATTERNS.map((p, k) => ({ name: k === 0 ? "ZZ26 VXA" : "ZZ19 KPT", pattern: p.words, dashes: [...p.dashes], colour: p.colour })),
  sightings: [
    { t: T("07:31"), lat: 51.0, lng: -1.0, s: 0, at: "North Parade camera" },
    { t: T("07:33"), lat: 51.2, lng: -1.2, s: 1, at: "Dock Approach camera" },
    { t: T("07:41"), lat: 51.1, lng: -1.1, s: 0, at: "a camera" },
  ],
  from: T("07:00"),
  to: T("09:00"),
  current: null,
  speeds: [5, 15, 60],
  tails: [30, 120, 0],
  words: {},
};

describe("the trail's module (piece 5)", () => {
  it("TM1: between two sightings the line is straight and the position hollow, on that line; at a camera it is known", () => {
    // Halfway between the van's two sightings (07:31 and 07:41).
    const mid = trailFrame(DATA, T("07:36"), 0);
    const vanLine = mid.lines.find((l) => l.properties["s"] === 0);
    expect(vanLine?.geometry.coordinates).toEqual([
      [-1.0, 51.0],
      [-1.05, 51.05],
    ]);
    const vanNow = mid.now.find((n) => n.properties["s"] === 0);
    expect(vanNow?.properties["known"]).toBe(false);
    const [lng, lat] = vanNow?.geometry.coordinates as [number, number];
    expect(lng).toBeCloseTo(-1.05, 9);
    expect(lat).toBeCloseTo(51.05, 9);
    // The hatchback, seen once, at 07:33: past it, hollow at its last.
    expect(mid.now.find((n) => n.properties["s"] === 1)?.properties["known"]).toBe(false);
    expect(mid.unknown).toBe(2);
    expect(mid.marks).toHaveLength(2);
    // At the van's second sighting: known, the whole straight line drawn, a straight two-point line.
    const at = trailFrame(DATA, T("07:41"), 0);
    expect(at.now.find((n) => n.properties["s"] === 0)?.properties["known"]).toBe(true);
    expect(at.lines.find((l) => l.properties["s"] === 0)?.geometry.coordinates).toEqual([
      [-1.0, 51.0],
      [-1.1, 51.1],
    ]);
    // Before anyone is seen: nothing.
    const before = trailFrame(DATA, T("07:10"), 0);
    expect([before.lines.length, before.marks.length, before.now.length]).toEqual([0, 0, 0]);
  });

  it("TM2: how long the trail stays drops the older sightings; the whole slice keeps them all", () => {
    expect(trailFrame(DATA, T("08:30"), 0).marks).toHaveLength(3);
    expect(trailFrame(DATA, T("08:30"), 30).marks).toHaveLength(0);
    expect(trailFrame(DATA, T("08:05"), 30).marks).toHaveLength(1);
    expect(trailFrame(DATA, T("08:30"), 120).marks).toHaveLength(3);
  });

  it("TM3: each subject has its own line pattern, and a block that is not the trail's is refused", () => {
    expect(PATTERNS[0].dashes).not.toEqual(PATTERNS[1].dashes);
    expect(PATTERNS[0].words).not.toBe(PATTERNS[1].words);
    expect(trailDataOf(DATA)).toBe(DATA);
    expect(trailDataOf(undefined)).toBeUndefined();
    expect(trailDataOf({ ...DATA, sightings: [{ ...DATA.sightings[0], s: 5 }] })).toBeUndefined();
    expect(trailDataOf({ ...DATA, current: 9 })).toBeUndefined();
    expect(trailDataOf({ ...DATA, subjects: [{ ...DATA.subjects[0], colour: "#ff0000" }] })).toBeUndefined();
    // The module says a moment as the server does.
    expect(momentOf(T("07:44"))).toBe(momentWords(T("07:44")));
  });

  it("TM5: the player's track has one tick per sighting, placed by time across the slice, each its subject's, styled by tokens alone (P8)", () => {
    expect(trailTicks(DATA)).toEqual([
      { x: 258.3, s: 0 },
      { x: 275, s: 1 },
      { x: 341.7, s: 0 },
    ]);
    // The ends of the slice are the ends of the track.
    const one = { t: 0, lat: 51.0, lng: -1.0, s: 0, at: "North Parade camera" };
    expect(trailTicks({ ...DATA, sightings: [{ ...one, t: DATA.from }, { ...one, t: DATA.to }] }).map((k) => k.x)).toEqual([0, 1000]);
    // Each subject's tick class is styled in the stylesheet by its own pattern's colour token, and by a dash for the second (never colour alone).
    const css = readFileSync(join(PAGES, "..", "..", "packages", "design", "caseMap.css"), "utf8");
    PATTERNS.forEach((p, k) => expect(css).toMatch(new RegExp(`\\.case-map__tick--${k}\\s*\\{[^}]*stroke:\\s*var\\(--${p.colour}\\)`)));
    expect(css).toMatch(/\.case-map__tick--1\s*\{[^}]*stroke-dasharray/);
  });

  it("TM4: the module has no colour literal, no innerHTML and no markup as a string", () => {
    const source = readFileSync(join(PAGES, "modules", "map", "caseMapTrail.ts"), "utf8");
    expect(source).not.toMatch(/["'`]#[0-9a-fA-F]{3,8}["'`]|rgba?\(|hsla?\(/);
    expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
    expect(source).not.toMatch(/["'`]<[a-z]/);
    expect(source).toMatch(/token\(/);
  });
});
