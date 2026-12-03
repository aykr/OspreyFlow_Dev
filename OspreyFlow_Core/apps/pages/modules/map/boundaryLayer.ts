/**
 * The case map's drawn boundary (0.7.5 batch 6, slice M4; `spec/02_GLASS_FRONTEND.md` §3.5, "a drawn or selected boundary is a spatial
 * filter like any other"): the data block's ring (longitude and latitude pairs, closed) as one GeoJSON line over the basemap, in the
 * design system's `--border-strong`. The server half (`server/views/batch6Boundary.ts`) says which places are inside, whole without a
 * script; this only draws the line.
 */
export const BOUNDARY_SOURCE_ID = "case-map-boundary";
export const BOUNDARY_LAYER_ID = "case-map-boundary";

/** The source and the layer to add to the map's style; `undefined` with no ring of at least three corners. */
export function boundaryStyle(ring: readonly [number, number][] | undefined, token: (name: string) => string): { source: unknown; layer: unknown } | undefined {
  if (ring === undefined || ring.length < 4) return undefined;
  return {
    source: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: ring } } },
    layer: { id: BOUNDARY_LAYER_ID, type: "line", source: BOUNDARY_SOURCE_ID, paint: { "line-color": token("border-strong"), "line-width": 3 } },
  };
}

// Red stub (batch 7, piece 4): the drawn boundary's light fill, built in the next commit.
export const BOUNDARY_FILL_SOURCE_ID = "case-map-boundary-fill";
export const BOUNDARY_FILL_LAYER_ID = "case-map-boundary-fill";
export function boundaryFillStyle(_ring: readonly [number, number][] | undefined, _token: (name: string) => string): { source: unknown; layer: unknown } | undefined {
  return undefined;
}
