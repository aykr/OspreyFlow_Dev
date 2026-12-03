// The case map's pure parts (slice GG5b2; scenario MP): the token a place's colour is, the camera's box, the archive's own centre and
// the basemap's layers (since slice GG5f the places are Sigma's nodes over the map, not MapLibre's circles, so no place layer is here). Plain TypeScript with no import of the drawing library, so the server's words module and the page test read the
// same functions the map module (`case-map.page.ts`) draws with.
//
// COLOURS. A place's colour is the design token `--ch-<channel>`, the channel the ontology names for its type (`/v1/ontology`'s
// `EntityTypeDef.channel`); a channel that is not one of the nine is drawn in `--text-secondary`. The module reads each token's value
// from the page's own stylesheet (`getComputedStyle`), so no colour is written here or in the module: the layers name only what the
// resolver gives back.

/** The nine data channels of `packages/design/tokens.css` (`--ch-ochre` to `--ch-moss`). */
export const CHANNELS = ["ochre", "rose", "plum", "violet", "indigo", "azure", "cyan", "jade", "moss"] as const;
/** The token a place of an unknown channel is drawn in. */
export const FALLBACK_TOKEN = "text-secondary";
/** The one fontstack the font list names for map glyphs (`packages/design/fonts.json`, role `map-glyphs`). Each style writes it out as
 * a string in its `text-font` (batch 7), as the font list's scan reads it there: never this name, which a bundle renames. */
export const GLYPH_FONT = "Noto Sans Regular";
/** Where the labels' glyphs come from: the page service's own glyph route (slice GG5b1), on the page's origin. Written as a style's
 * `glyphs` template so the font list's check reads it (`tests/glass_trees/test_fonts_list.py`); the module puts the origin before it. */
export const GLYPH_SOURCE = { glyphs: "/assets/pages/glyphs/{fontstack}/{range}.pbf" } as const;
/** The basemap source's id, so the module and its tests name the same one. */
export const BASEMAP_SOURCE = "basemap";

/** The token of a channel: `ch-<channel>` for one of the nine, the fall-back for anything else. */
export function channelToken(channel: unknown): string {
  return typeof channel === "string" && (CHANNELS as readonly string[]).includes(channel) ? `ch-${channel}` : FALLBACK_TOKEN;
}

export interface Located {
  lat: number;
  lng: number;
}

/** The box the camera fits, `[[west, south], [east, north]]`, or `undefined` for no place (the basemap's own centre is kept). */
export function boundsOf(places: readonly Located[]): [[number, number], [number, number]] | undefined {
  if (places.length === 0) return undefined;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const { lat, lng } of places) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}

/** Where the camera goes: a chosen place's centre (a found place, at `PLACE_ZOOM`) wins over the view's places' box (slice GG5d1). */
export function cameraOf(
  places: readonly Located[],
  centre: { lat: number; lng: number; zoom: number } | undefined | null,
): { centre: { lat: number; lng: number; zoom: number } } | { bounds: [[number, number], [number, number]] } | undefined {
  if (centre) return { centre };
  const bounds = boundsOf(places);
  return bounds ? { bounds } : undefined;
}

/** The PMTiles v3 header's centre (zoom at byte 118, longitude and latitude as 1e7 integers at 119 and 123), from the archive's first
 * 127 bytes; `undefined` when fewer were read. */
export function archiveCentre(bytes: Uint8Array): { lng: number; lat: number; zoom: number } | undefined {
  if (bytes.length < 127) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { zoom: view.getUint8(118), lng: view.getInt32(119, true) / 1e7, lat: view.getInt32(123, true) / 1e7 };
}

type Resolve = (token: string) => string;

export interface Layer {
  id: string;
  type: string;
  source?: string;
  "source-layer"?: string;
  filter?: unknown;
  minzoom?: number;
  layout?: Record<string, unknown>;
  paint: Record<string, unknown>;
}

/** The buildings raised by their own height, shown only in 3D (0.7.5 batch 7, piece 1). */
export const BUILDINGS_3D_LAYER = "building-3d";
/** The flat buildings, shown when the map is flat. */
export const BUILDINGS_FLAT_LAYER = "building";

/** A line width that grows with the zoom: `[z, width, z, width, ...]`. */
const widths = (...stops: number[]): unknown[] => ["interpolate", ["exponential", 1.5], ["zoom"], ...stops];
/** The road classes of OpenMapTiles' `transportation` layer, by rank. */
const MAJOR = ["motorway", "trunk", "primary"];
const MIDDLE = ["secondary", "tertiary"];
const MINOR = ["minor", "service", "track"];
const isClass = (classes: readonly string[]): unknown[] => ["in", ["get", "class"], ["literal", classes]];

/**
 * The basemap's layers (0.7.5 batch 7, piece 1; R31), from the archive's own OpenMapTiles source layers, every colour a `--map-*` token:
 * land, parks, woods and grass, water and rivers, buildings (flat, and raised by their own `render_height` in 3D), roads by class with a
 * casing (main roads wider and coloured apart), railways and boundaries; with `labels`, the names of towns and villages, of roads along
 * their line, and of water, in the font list's one map font. The site plan's map, which has no glyphs, asks for none.
 */
export function basemapLayers(resolve: Resolve, options: { labels?: boolean } = {}): Layer[] {
  const src = { source: BASEMAP_SOURCE } as const;
  const layers: Layer[] = [
    { id: "background", type: "background", paint: { "background-color": resolve("map-land") } },
    { id: "landcover", type: "fill", ...src, "source-layer": "landcover", filter: isClass(["wood", "forest"]), paint: { "fill-color": resolve("map-wood"), "fill-antialias": false } },
    { id: "landcover-grass", type: "fill", ...src, "source-layer": "landcover", filter: isClass(["grass", "farmland", "wetland"]), paint: { "fill-color": resolve("map-park"), "fill-opacity": 0.55, "fill-antialias": false } },
    { id: "park", type: "fill", ...src, "source-layer": "park", paint: { "fill-color": resolve("map-park"), "fill-antialias": false } },
    { id: "water", type: "fill", ...src, "source-layer": "water", paint: { "fill-color": resolve("map-water"), "fill-antialias": false } },
    { id: "waterway", type: "line", ...src, "source-layer": "waterway", paint: { "line-color": resolve("map-water-line"), "line-width": widths(10, 0.5, 16, 4) } },
    { id: BUILDINGS_FLAT_LAYER, type: "fill", ...src, "source-layer": "building", minzoom: 13, paint: { "fill-color": resolve("map-building"), "fill-outline-color": resolve("map-building-edge") } },
    { id: "road-minor-casing", type: "line", ...src, "source-layer": "transportation", filter: isClass(MINOR), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": resolve("map-road-casing"), "line-width": widths(12, 1, 18, 14) } },
    { id: "road-middle-casing", type: "line", ...src, "source-layer": "transportation", filter: isClass(MIDDLE), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": resolve("map-road-casing"), "line-width": widths(8, 1.5, 18, 22) } },
    { id: "road-major-casing", type: "line", ...src, "source-layer": "transportation", filter: isClass(MAJOR), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": resolve("map-road-major-casing"), "line-width": widths(6, 2, 18, 30) } },
    { id: "road-minor", type: "line", ...src, "source-layer": "transportation", filter: isClass(MINOR), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": resolve("map-road-minor"), "line-width": widths(12, 0.5, 18, 11) } },
    { id: "road-middle", type: "line", ...src, "source-layer": "transportation", filter: isClass(MIDDLE), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": resolve("map-road"), "line-width": widths(8, 1, 18, 18) } },
    { id: "road-major", type: "line", ...src, "source-layer": "transportation", filter: isClass(MAJOR), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": resolve("map-road-major"), "line-width": widths(6, 1.5, 18, 26) } },
    { id: "rail", type: "line", ...src, "source-layer": "transportation", filter: isClass(["rail"]), paint: { "line-color": resolve("map-rail"), "line-width": widths(10, 1, 18, 3), "line-dasharray": [3, 2] } },
    { id: "boundary", type: "line", ...src, "source-layer": "boundary", paint: { "line-color": resolve("map-boundary"), "line-width": 1, "line-dasharray": [4, 2] } },
    {
      id: BUILDINGS_3D_LAYER,
      type: "fill-extrusion",
      ...src,
      "source-layer": "building",
      minzoom: 13,
      layout: { visibility: "none" },
      paint: {
        "fill-extrusion-color": resolve("map-building-side"),
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 5],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.85,
      },
    },
  ];
  if (!options.labels) return layers;
  const text = { "text-font": ["Noto Sans Regular"], "text-field": ["get", "name"] };
  const halo = { "text-color": resolve("map-label"), "text-halo-color": resolve("map-label-halo"), "text-halo-width": 1.5 };
  layers.push(
    { id: "water-name", type: "symbol", ...src, "source-layer": "water_name", layout: { ...text, "text-size": 12 }, paint: { ...halo, "text-color": resolve("map-label-water") } },
    { id: "road-name", type: "symbol", ...src, "source-layer": "transportation_name", minzoom: 13, layout: { ...text, "symbol-placement": "line", "text-size": 11 }, paint: halo },
    {
      id: "place-name",
      type: "symbol",
      ...src,
      "source-layer": "place",
      layout: { ...text, "text-size": ["match", ["get", "class"], ["city", "town"], 16, "village", 13, 11], "text-transform": ["match", ["get", "class"], ["city", "town"], "uppercase", "none"] },
      paint: halo,
    },
  );
  return layers;
}
