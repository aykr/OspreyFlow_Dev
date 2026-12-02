/** The case map's heat layer (0.7.5 batch 6, slice M3): not built yet. */
export const HEAT_SOURCE_ID = "case-map-heat";
export const HEAT_LAYER_ID = "case-map-heat";
export function heatStyle(_cells: readonly { lat: number; lng: number; count: number }[] | undefined, _token: (name: string) => string): { source: unknown; layer: unknown } | undefined {
  return undefined;
}
