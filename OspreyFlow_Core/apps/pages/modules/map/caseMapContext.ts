/**
 * What the case map module hands each of its parts once the map has loaded (0.7.5 batch 7): the map, the page's data block, the page's
 * own elements and the token resolver. Each part of the page that draws on the map is a file of its own, wired here in one line, so the
 * parts are built side by side without editing each other: the responsive map (piece 3, `caseMapRespond.ts`), drawing a boundary by
 * pointer (piece 4, `caseMapDraw.ts`) and the trail (piece 5, `caseMapTrail.ts`). A part draws nothing the page cannot also show with
 * scripts off, and says what it does in words in the page's live line.
 */
import type { Map as MapLibreMap } from "maplibre-gl";

import type { LayerData } from "./caseMapLayers.js";

export interface CasePlace {
  name: string;
  type: string;
  lat: number;
  lng: number;
  colour: string;
  shape: string;
  /** How many events the place holds, where the page read them (piece 3); absent otherwise. */
  events?: number;
}

export interface CaseMapData extends LayerData {
  page: string;
  basemap: string | null;
  worker: string;
  centre: { lat: number; lng: number; zoom: number } | null;
  places: CasePlace[];
  links: { from: number; to: number }[];
  shapes: { place: number; ring: [number, number][]; height: number | null }[];
  heat?: { lat: number; lng: number; count: number }[];
  boundary?: [number, number][];
  /** Each later part's own part of the data block, under its own key. */
  [part: string]: unknown;
  words: Record<string, string>;
}

export interface CaseMapContext {
  map: MapLibreMap;
  data: CaseMapData;
  /** The region around the map and its buttons (`#case-map`). */
  region: HTMLElement;
  /** The map's container (`#map`), which carries what the module reports. */
  container: HTMLElement;
  /** The live line under the map (`#case-map-place`): a part says what it did here, in words. */
  said: HTMLElement | null;
  /** A token's value from the page's own stylesheet. */
  token: (name: string) => string;
  /** Moves the map to fit the places (and their shapes), as the Fit button does. */
  fit: (animate: boolean) => void;
}

/** A part of the case map: called once, after the map's `load`. */
export type CaseMapPart = (context: CaseMapContext) => void;
