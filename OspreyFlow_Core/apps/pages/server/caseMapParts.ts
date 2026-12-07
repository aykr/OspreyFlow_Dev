/**
 * The case map page's later parts, on the server (0.7.5 batch 7): what each part is given and what it gives back. Each part is a file of
 * its own (`caseMapRespond.ts`, piece 3; `caseMapDraw.ts`, piece 4; `caseMapTrail.ts`, piece 5), called once a render by `caseMap.ts`
 * after the places are read, with this render's own reads and the person's own door to the Conduit. A part reads its own fields of the
 * address (and refuses a field given twice in its own words), makes its own reads as the person, and gives back what its template part
 * draws (`view`, under `view.parts.<name>`, drawn by `views/case-map-<name>.njk`) and what the map module draws (`data`, put in the data
 * block under the part's own key, only when it has something). It decides nothing about access: the Conduit does (rules 3 and 4).
 */
import type { Request } from "express";

import type { Call, Reply } from "./conduit.js";
import type { ItemRead, LinkRead } from "./views/savedViewWords.js";
import type { Place, PlaceShape } from "./views/caseMapWords.js";

export interface MapPartInput {
  /** The person's own door to the Conduit; a 401 from it is for the part to hand to `ended`. */
  call: (what: Call) => Promise<Reply>;
  caseId: string;
  /** The saved view the map draws; absent on the graph's map (R68, `graph=now`). */
  viewId?: string;
  /** The fields the map's own forms keep beside the case: the view's (`view`), or the graph's (`graph=now`). */
  keep: readonly { name: string; value: string }[];
  /** The page's address fields, as Express parsed them: a field given twice is an array. */
  query: Request["query"];
  /** This render's places, links and shapes, in the data block's order (a place's index is its position here). */
  places: readonly Place[];
  shapes: readonly PlaceShape[];
  /** Each placed node's index among the places (the server's own: it never leaves the page as an id). */
  indexOf: ReadonlyMap<string, number>;
  /**
   * Each place's event count, where the page read one (batch 6's hotspot histogram, asked only once security fix A1 is in), keyed by the
   * place itself so it holds whichever places a boundary leaves; absent when the page read none.
   */
  events?: ReadonlyMap<Place, number>;
  /** The view's items and links, as the strict reader read them. */
  nodes: readonly ItemRead[];
  edges: readonly LinkRead[];
  /** The map's own address, `/cases/map?case=…&view=…`, or the graph's, `/cases/map?case=…&graph=now` (R68). */
  mapHref: string;
  /** The person's session ended (a 401): the page says so and draws nothing more. */
  ended: () => never;
  /** FC4 (the review of C-2237b, M1): a check of a placed node, not its id, that a place's Provenance address carries
   * (`caseMapProvenance.ts`'s `placeCheck`); absent where the page holds no key. */
  itemCheck?: (nodeId: string) => string;
}

export interface MapPartOutput {
  /** What the part's template draws, as `view.parts.<name>`. */
  view?: Record<string, unknown>;
  /** What the map module reads, under the part's own key of the data block. */
  data?: unknown;
  /** A read of the part found the case gone for this person (a 404): the page answers as a path nothing serves (batch 7, piece 5). */
  notFound?: boolean;
}

export type MapPart = (input: MapPartInput) => Promise<MapPartOutput>;
