// The case map's responsive map on the server (0.7.5 batch 7, piece 3): a stub until the piece is built; called by `caseMap.ts`, drawn by
// `views/case-map-respond.njk`. See `caseMapParts.ts` for what a part is given and gives back.
import type { MapPartInput, MapPartOutput } from "./caseMapParts.js";

export async function respondPart(_input: MapPartInput): Promise<MapPartOutput> {
  return {};
}
