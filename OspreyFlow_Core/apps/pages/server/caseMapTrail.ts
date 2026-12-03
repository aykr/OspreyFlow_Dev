// The case map's trail on the server (0.7.5 batch 7, piece 5): a stub until the piece is built; called by `caseMap.ts`, drawn by
// `views/case-map-trail.njk`. See `caseMapParts.ts` for what a part is given and gives back.
import type { MapPartInput, MapPartOutput } from "./caseMapParts.js";

export async function trailPart(_input: MapPartInput): Promise<MapPartOutput> {
  return {};
}
