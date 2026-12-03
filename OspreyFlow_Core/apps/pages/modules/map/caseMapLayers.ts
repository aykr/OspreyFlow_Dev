// The case's own map layers (0.7.5 batch 7, piece 2): a stub until its fix lands, so the red test compiles.
import type { Layer } from "./caseMapLogic.js";

export const PLACES_SOURCE = "case-places";
export const PLACES_LAYER = "case-places";
export const LINKS_LAYER = "case-links";
export const SHAPES_LAYER = "case-shapes";
export const SHAPES_3D_LAYER = "case-shapes-3d";

export function iconId(shape: string, colour: string): string {
  return shape + "-" + colour;
}

export function caseLayers(_resolve: (token: string) => string, _data: unknown): { sources: Record<string, unknown>; layers: Layer[] } {
  return { sources: {}, layers: [] };
}
