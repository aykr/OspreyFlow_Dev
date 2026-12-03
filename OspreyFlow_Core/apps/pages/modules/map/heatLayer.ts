/**
 * The case map's heat layer (0.7.5 batch 6, slice M3; `spec/02_GLASS_FRONTEND.md` §3.5's heat layer, from `geo_bins`): the data block's
 * heat cells (positions and counts alone, never a bin's id) as one GeoJSON source and one MapLibre heatmap layer. Its colours are the
 * design system's sequential ramp (`--seq-2` to `--seq-6`, read from the page's own stylesheet by `token`), rising with density from
 * nothing; a cell's weight is its count as a share of the densest cell's, so one busy cell does not drown out the rest. The server half
 * (`server/caseMapHeat.ts`) is the table of the same cells, whole without a script.
 */
export const HEAT_SOURCE_ID = "case-map-heat";
export const HEAT_LAYER_ID = "case-map-heat";

export interface HeatCell {
  lat: number;
  lng: number;
  count: number;
}

/** The source and the layer to add to the map's style; `undefined` when there is no cell with a count. */
export function heatStyle(cells: readonly HeatCell[] | undefined, token: (name: string) => string): { source: unknown; layer: unknown } | undefined {
  const counted = (cells ?? []).filter((c) => c.count > 0);
  if (counted.length === 0) return undefined;
  const most = Math.max(...counted.map((c) => c.count));
  const source = {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: counted.map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: [c.lng, c.lat] }, properties: { weight: c.count / most } })),
    },
  };
  const layer = {
    id: HEAT_LAYER_ID,
    type: "heatmap",
    source: HEAT_SOURCE_ID,
    paint: {
      "heatmap-weight": ["get", "weight"],
      // Nothing where there is no event, then the sequential ramp, lightest to darkest, as density rises.
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "transparent", 0.2, token("seq-2"), 0.4, token("seq-3"), 0.6, token("seq-4"), 0.8, token("seq-5"), 1, token("seq-6")],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 8, 12, 16, 40],
      "heatmap-opacity": 0.7,
    },
  };
  return { source, layer };
}
