// The case map's piece 4 (0.7.5 batch 7): drawing a boundary on the map with the pointer. A stub until the piece is built; wired by
// `case-map.page.ts`.
import type { CaseMapContext } from "./caseMapContext.js";

export function wireDraw(_context: CaseMapContext): void {
  // Nothing yet.
}

// Red stubs (batch 7, piece 4): the drawing's logic, built in the next commit.
export type Corner = { lng: number; lat: number };
export const DRAW_LINE_LAYER = "case-map-draw-line";
export const DRAW_POINTS_LAYER = "case-map-draw-points";
export function cornersText(_corners: readonly Corner[]): string {
  return "";
}
export function distinctCount(_corners: readonly Corner[]): number {
  return 0;
}
export function said(template: string, _n: number): string {
  return template;
}
export function drawData(_corners: readonly Corner[]): { type: "FeatureCollection"; features: { type: "Feature"; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }[] } {
  return { type: "FeatureCollection", features: [] };
}
export function drawLayers(_token: (name: string) => string): { id: string; type: string; source: string; paint: Record<string, unknown> }[] {
  return [];
}
