// The case map's piece 5 (0.7.5 batch 7): the trail. A stub until the piece is built; wired by `case-map.page.ts`.
import type { CaseMapContext } from "./caseMapContext.js";

export function wireTrail(_context: CaseMapContext): void {
  // Nothing yet.
}

// Red stub (the slice's tests fail first): the names the tests read, doing nothing yet.
export type TrailData = Record<string, unknown> & { subjects: { name: string; pattern: string; dashes: number[]; colour: string }[]; sightings: { t: number; lat: number; lng: number; s: number; at: string }[]; from: number; to: number; current: number | null; speeds: number[]; tails: number[]; words: Record<string, string> };
type Feature = { type: "Feature"; geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> };
export function trailDataOf(_raw: unknown): TrailData | undefined {
  return undefined;
}
export function trailFrame(_data: TrailData, _t: number, _tail: number): { lines: Feature[]; marks: Feature[]; now: Feature[]; unknown: number } {
  return { lines: [], marks: [], now: [], unknown: 0 };
}
export function momentOf(_ms: number): string {
  return "";
}
