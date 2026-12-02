// Resolving a working set's `Location` nodes to coordinates `MapView` can
// plot — `AnalyticsPort.get_geometries` (built Checkpoint 1), exposed over
// HTTP for the first time this checkpoint (`POST /v1/analytics/geometries`,
// `services/api/app.py`). Previously `App.tsx` fed `MapView` a hardcoded
// empty map (`MapView.tsx`'s own module docstring) since no read path
// existed yet.
//
// The plain steps (`placeableTypes`, `geometryRefOf`, `locationGeometryRefs`,
// `coordinatesFrom`, `polygonCentroid`) live in `glass-shared`'s
// `map/geometries.ts` since slice GG5b2 (I11), where the page service's case
// map runs them too; the one step that calls the Conduit stays here.
import {
  coordinatesFrom,
  fetchGeometries,
  locationGeometryRefs,
} from "@ospreyflow/glass-shared";
import type { WorkingSetGraph } from "@ospreyflow/glass-shared";

const ONLY_LOCATIONS: ReadonlySet<string> = new Set(["Location"]);

/** Resolves every working-set `Location` node's `geometry_ref` to a
 * plottable coordinate in one round trip. Only nodes with a *resolvable*
 * geometry_ref appear in the result — `MapView`'s own module docstring:
 * "only nodes with a resolved coordinate are plotted, the rest are
 * absent, not dimmed." */
export async function resolveNodeCoordinates(
  apiBaseUrl: string,
  bearerToken: string,
  graph: WorkingSetGraph,
  placeable: ReadonlySet<string> = ONLY_LOCATIONS,
): Promise<Map<string, { lat: number; lng: number }>> {
  const refsByNode = locationGeometryRefs(graph, placeable);
  if (refsByNode.size === 0) return new Map();

  const uniqueRefs = [...new Set(refsByNode.values())];
  const records = await fetchGeometries(apiBaseUrl, bearerToken, uniqueRefs);
  return coordinatesFrom(refsByNode, records);
}
