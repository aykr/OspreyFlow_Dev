/**
 * The case's own map layers (0.7.5 batch 7, piece 2; R29, which reverses GG5f's ruling that the graph layer replaces the map's markers;
 * R40). Plain TypeScript with no import of the drawing library, so the page tests read the same function the module draws with.
 *
 * From the data block's places, links and shapes (each by place index, never an id), three GeoJSON sources and MapLibre's own layers:
 *  - **shapes**: a place whose geometry is a polygon, filled and outlined, and raised by its own height in 3D (`SHAPES_3D_LAYER`, hidden
 *    until the person asks for 3D; a shape with no height is never raised);
 *  - **links**: a line between the two places of each link;
 *  - **places**: a symbol at each place, its icon the type's own shape in the type's own colour (`iconId`: colour is never the only
 *    signal, brief §4), with its name beside it once the map is close enough to read it.
 * Each feature carries its place index (`i`), so a hover, a press or a table row finds its place (piece 3). Every colour is a token's,
 * resolved by the caller from the page's own stylesheet; the icons are drawn by the module from the same tokens (`iconParts`).
 */
import type { Layer } from "./caseMapLogic.js";
import { GLYPH_FONT } from "./caseMapLogic.js";

export const PLACES_SOURCE = "case-places";
export const PLACES_LAYER = "case-places";
export const LINKS_SOURCE = "case-links";
export const LINKS_LAYER = "case-links";
export const SHAPES_SOURCE = "case-shapes";
export const SHAPES_LAYER = "case-shapes";
export const SHAPES_EDGE_LAYER = "case-shapes-edge";
export const SHAPES_3D_LAYER = "case-shapes-3d";
/** Crowded places grouped (batch 7, piece 3): a group's circle and its count, drawn from the places source's own clusters. */
export const CLUSTERS_LAYER = "case-place-groups";
export const CLUSTER_COUNT_LAYER = "case-place-group-counts";
/** The place symbols' icon prefix; an icon's id is `place:<shape>:<colour token>`. */
const ICON_PREFIX = "place:";
/** The shapes the module can draw; any other shape the ontology names is drawn as a circle. */
export const ICON_SHAPES = ["circle", "square", "diamond", "triangle", "pin", "hexagon", "page"] as const;

export interface LayerPlace {
  name: string;
  type: string;
  lat: number;
  lng: number;
  colour: string;
  shape: string;
}

export interface LayerData {
  places: readonly LayerPlace[];
  links: readonly { from: number; to: number }[];
  shapes?: readonly { place: number; ring: [number, number][]; height: number | null }[];
}

/** A place's symbol size for its events, of the most any place holds (batch 7, piece 3): a stub until the piece is built. */
export function sizeOf(_events: number | null, _most: number): number {
  return 1;
}

/** The icon's id for a type's shape in a colour token. */
export function iconId(shape: string, colour: string): string {
  const known = (ICON_SHAPES as readonly string[]).includes(shape) ? shape : "circle";
  return `${ICON_PREFIX}${known}:${colour}`;
}

/** The shape and the colour token an icon's id names, or `undefined` for an id that is not a place icon. */
export function iconParts(id: string): { shape: string; colour: string } | undefined {
  if (!id.startsWith(ICON_PREFIX)) return undefined;
  const [shape, colour] = id.slice(ICON_PREFIX.length).split(":");
  if (shape === undefined || colour === undefined || !(ICON_SHAPES as readonly string[]).includes(shape) || !/^[a-z0-9-]+$/.test(colour)) return undefined;
  return { shape, colour };
}

const collection = (features: unknown[]): unknown => ({ type: "geojson", data: { type: "FeatureCollection", features } });

/** The sources and layers the module adds over the basemap, in drawing order: shapes, links, then places on top. */
export function caseLayers(resolve: (token: string) => string, data: LayerData): { sources: Record<string, unknown>; layers: Layer[] } {
  const places = data.places.map((p, i) => ({
    type: "Feature",
    id: i,
    geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    properties: { i, name: p.name, type: p.type, icon: iconId(p.shape, p.colour), size: 1 },
  }));
  const links = data.links.map((l, i) => {
    const a = data.places[l.from] as LayerPlace;
    const b = data.places[l.to] as LayerPlace;
    return { type: "Feature", id: i, geometry: { type: "LineString", coordinates: [[a.lng, a.lat], [b.lng, b.lat]] }, properties: { i, from: l.from, to: l.to } };
  });
  const shapes = (data.shapes ?? []).map((s) => ({
    type: "Feature",
    id: s.place,
    geometry: { type: "Polygon", coordinates: [s.ring] },
    properties: { i: s.place, name: data.places[s.place]?.name ?? "", ...(s.height !== null ? { height: s.height } : {}) },
  }));
  const sources = { [SHAPES_SOURCE]: collection(shapes), [LINKS_SOURCE]: collection(links), [PLACES_SOURCE]: collection(places) };
  const layers: Layer[] = [
    { id: SHAPES_LAYER, type: "fill", source: SHAPES_SOURCE, paint: { "fill-color": resolve("map-shape"), "fill-opacity": 0.8 } },
    { id: SHAPES_EDGE_LAYER, type: "line", source: SHAPES_SOURCE, paint: { "line-color": resolve("map-shape-edge"), "line-width": 2 } },
    {
      id: SHAPES_3D_LAYER,
      type: "fill-extrusion",
      source: SHAPES_SOURCE,
      filter: ["has", "height"],
      layout: { visibility: "none" },
      paint: { "fill-extrusion-color": resolve("map-shape"), "fill-extrusion-height": ["get", "height"], "fill-extrusion-base": 0, "fill-extrusion-opacity": 0.9 },
    },
    { id: LINKS_LAYER, type: "line", source: LINKS_SOURCE, layout: { "line-cap": "round" }, paint: { "line-color": resolve("border-strong"), "line-width": 2 } },
    {
      id: PLACES_LAYER,
      type: "symbol",
      source: PLACES_SOURCE,
      layout: {
        "icon-image": ["get", "icon"],
        "icon-size": ["coalesce", ["get", "size"], 1],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "text-field": ["step", ["zoom"], "", 14, ["get", "name"]],
        "text-font": [GLYPH_FONT],
        "text-size": 12,
        "text-offset": [0, 1.2],
        "text-anchor": "top",
        "text-optional": true,
      },
      paint: { "text-color": resolve("map-label"), "text-halo-color": resolve("map-label-halo"), "text-halo-width": 1.5 },
    },
  ];
  return { sources, layers };
}
