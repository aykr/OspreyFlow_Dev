// The case map's boundary drawn by pointer on the server (0.7.5 batch 7, piece 4): a stub until the piece is built; called by `caseMap.ts`, drawn by
// `views/case-map-draw.njk`. See `caseMapParts.ts` for what a part is given and gives back.
import type { MapPartInput, MapPartOutput } from "./caseMapParts.js";

export async function drawPart(_input: MapPartInput): Promise<MapPartOutput> {
  return {};
}
