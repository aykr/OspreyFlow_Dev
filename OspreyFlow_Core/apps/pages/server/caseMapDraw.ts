/**
 * The case map's boundary drawn by pointer, on the server (0.7.5 batch 7, piece 4; R31; the owner's ruling of 3 December, item 4: "The
 * boundary can be drawn on the map with the pointer. The typed form stays."). Called once a render by `caseMap.ts` (see `caseMapParts.ts`
 * for what a part is given and gives back); its template part is `views/case-map-draw.njk`, its map module `modules/map/caseMapDraw.ts`.
 *
 * It asks the Conduit nothing. Drawing ends in batch 6's typed form: the module writes the corners into the form's field and sends that
 * same GET form, so the server counts a drawn boundary exactly as a typed one (`caseMap.ts`'s `boundaryPart`, no second code path: MB6).
 * It gives the template the buttons' words (`view`) and the module its words (`data`), and nothing that names an item. When the address
 * holds a boundary the typed form's reader accepts, it also gives the way on to "who was near" for that boundary (`/cases/map/near`,
 * `batch7Near.ts`), drawn in the boundary's result block (`case-map.njk`): a plain link, whole with scripts off.
 */
import type { MapPartInput, MapPartOutput } from "./caseMapParts.js";
import { readBoundary } from "./views/batch6Boundary.js";
import { DRAW_MODULE_WORDS, DRAW_WORDS } from "./views/batch7DrawWords.js";
import { nearHref } from "./views/batch7NearWords.js";

export async function drawPart(input: MapPartInput): Promise<MapPartOutput> {
  const typed = input.query["boundary"];
  // "Who was near" reads a saved view: on the graph's map (R68), which has none, the way on is not offered.
  const near = typeof typed === "string" && input.viewId !== undefined && "corners" in readBoundary(typed) ? nearHref(input.caseId, input.viewId, typed) : undefined;
  return { view: { words: DRAW_WORDS, ...(near === undefined ? {} : { nearHref: near }) }, data: { words: DRAW_MODULE_WORDS } };
}
