// The case map's pure parts (slice GG5b2; scenario MP): the token a place's colour is, the camera's box, the archive's own centre and
// the style's layers. Plain TypeScript with no import of the drawing library, so the server's words module and the page test read the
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
/** The one fontstack the font list names for map glyphs (`packages/design/fonts.json`, role `map-glyphs`). */
export const GLYPH_FONT = "Noto Sans Regular";
/** Where the labels' glyphs come from: the page service's own glyph route (slice GG5b1), on the page's origin. Written as a style's
 * `glyphs` template so the font list's check reads it (`tests/glass_trees/test_fonts_list.py`); the module puts the origin before it. */
export const GLYPH_SOURCE = { glyphs: "/assets/pages/glyphs/{fontstack}/{range}.pbf" } as const;
/** The layers' ids, so the module and its tests name the same ones. */
export const CIRCLE_LAYER = "case-map-places";
export const LABEL_LAYER = "case-map-labels";
export const PLACES_SOURCE = "places";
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
  layout?: Record<string, unknown>;
  paint: Record<string, unknown>;
}

/** The basemap's layers: land, water, roads and boundaries of the archive's own source layers, each a token. */
export function basemapLayers(resolve: Resolve): Layer[] {
  return [
    { id: "background", type: "background", paint: { "background-color": resolve("surface-app") } },
    { id: "landcover", type: "fill", source: BASEMAP_SOURCE, "source-layer": "landcover", paint: { "fill-color": resolve("surface-raised"), "fill-antialias": false } },
    { id: "water", type: "fill", source: BASEMAP_SOURCE, "source-layer": "water", paint: { "fill-color": resolve("surface-sunken"), "fill-antialias": false } },
    { id: "road", type: "line", source: BASEMAP_SOURCE, "source-layer": "transportation", paint: { "line-color": resolve("border"), "line-width": 2 } },
    { id: "boundary", type: "line", source: BASEMAP_SOURCE, "source-layer": "boundary", paint: { "line-color": resolve("border-strong"), "line-width": 1 } },
  ];
}

/** The places' layers: the circles and their labels, each place's colour its own token's value (`["get", "colour"]` is the token's
 * name; a `match` turns it into the resolved value). */
export function placeLayers(resolve: Resolve, tokens: readonly string[]): Layer[] {
  const unique = [...new Set(tokens)];
  const colour = unique.length === 0 ? resolve(FALLBACK_TOKEN) : ["match", ["get", "colour"], ...unique.flatMap((token) => [token, resolve(token)]), resolve(FALLBACK_TOKEN)];
  return [
    {
      id: CIRCLE_LAYER,
      type: "circle",
      source: PLACES_SOURCE,
      paint: { "circle-color": colour, "circle-radius": 7, "circle-stroke-color": resolve("surface-app"), "circle-stroke-width": 2 },
    },
    {
      id: LABEL_LAYER,
      type: "symbol",
      source: PLACES_SOURCE,
      layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 13, "text-offset": [0, 1.2], "text-anchor": "top" },
      paint: { "text-color": resolve("text-primary"), "text-halo-color": resolve("surface-app"), "text-halo-width": 1.5 },
    },
  ];
}
