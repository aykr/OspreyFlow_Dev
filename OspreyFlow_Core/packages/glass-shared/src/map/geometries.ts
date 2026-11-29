// The plain geometry steps of the map, kept once for both front ends (slice GG5b2; ADR-152 decision 6, invariant I11): which
// types the map places, a node's `geometry_ref`, the references a set of nodes carries, a polygon's centroid, and the
// coordinates the references resolve to. Moved, behaviour unchanged, from `apps/workspace/src/map/geometries.ts`, which keeps
// the one step that calls the Conduit (`resolveNodeCoordinates`) and calls these. The case map page
// (`apps/pages/server/caseMap.ts`) runs the same steps over a saved view's node list.
//
// Nothing here calls anything: the references are resolved by `POST /v1/analytics/geometries` (`fetchGeometries`, or the page
// service's own door), and the answer is handed in. Only nodes with a resolved coordinate are placed; the rest are absent, not
// dimmed.
import type { GeometryRecord, Node, OntologySchema } from "../../../schemas/generated";
import type { WorkingSetGraph } from "../workingset/store";

/** How close a found place is shown: a village fills the view, a city's centre is legible (moved from the workspace's `MapView.tsx`,
 * slice GG5d1, so both front ends centre a chosen place alike). */
export const PLACE_ZOOM = 13;

/** `node.properties.geometry_ref` is untyped JSON on the wire (`Node.ts`'s `Properties` is an index signature), narrowed here
 * once, rather than at every call site. */
export function geometryRefOf(node: Pick<Node, "properties">): string | null {
  const ref = node.properties?.["geometry_ref"];
  return typeof ref === "string" ? ref : null;
}

/** The entity types the map places: `Location`, and every type the ontology declares a `geometry_ref` on — a FIBO `Account`,
 * whose site was given it "so the money flow itself draws on the map" (ADR-108 Amendment 4), which the map never read until
 * ADR-117's demonstration found it plotting no account at all. A type that declares no `geometry_ref` (a `Person`) is never
 * placed, whatever a node of it happens to carry. */
export function placeableTypes(schema: Pick<OntologySchema, "entity_types"> | null): ReadonlySet<string> {
  const types = new Set(["Location"]);
  for (const entity of schema?.entity_types ?? []) {
    if (entity.properties?.some((p) => p.name === "geometry_ref")) types.add(entity.name);
  }
  return types;
}

const ONLY_LOCATIONS: ReadonlySet<string> = new Set(["Location"]);

/** Every node of a placeable type with a `geometry_ref`, keyed by node id, from the working set's graph or a plain list of nodes
 * (a saved view's, in the route's order). A `Location` with none (a jurisdiction or boundary with no single point, per
 * `packages/ontology/default.yaml`'s own comment) is simply absent from the result, as is one the partition has no row for. */
export function locationGeometryRefs(
  nodes: WorkingSetGraph | readonly Pick<Node, "id" | "type" | "properties">[],
  placeable: ReadonlySet<string> = ONLY_LOCATIONS,
): Map<string, string> {
  const refs = new Map<string, string>();
  const take = (nodeId: string, node: Pick<Node, "type" | "properties">): void => {
    if (!placeable.has(node.type)) return;
    const ref = geometryRefOf(node);
    if (ref) refs.set(nodeId, ref);
  };
  if (Array.isArray(nodes)) {
    for (const node of nodes as readonly Pick<Node, "id" | "type" | "properties">[]) take(node.id, node);
  } else {
    (nodes as WorkingSetGraph).forEachNode((nodeId, attrs) => take(nodeId, attrs.data));
  }
  return refs;
}

/** Each node's coordinate from the records its reference resolved to: a point's own `lat`/`lon`, a polygon's centroid. A node
 * whose reference has no record, or a record with neither, is absent: "only nodes with a resolved coordinate are plotted, the
 * rest are absent, not dimmed" (`MapView`'s own module docstring). */
export function coordinatesFrom(
  refsByNode: ReadonlyMap<string, string>,
  records: readonly Pick<GeometryRecord, "geometry_ref" | "lat" | "lon" | "geometry_wkb">[],
): Map<string, { lat: number; lng: number }> {
  const recordByRef = new Map(records.map((record) => [record.geometry_ref, record]));
  const coordinates = new Map<string, { lat: number; lng: number }>();
  for (const [nodeId, ref] of refsByNode) {
    const record = recordByRef.get(ref);
    if (record && record.lat != null && record.lon != null) {
      coordinates.set(nodeId, { lat: record.lat, lng: record.lon });
      continue;
    }
    // **A site-grid cell is a `POLYGON` (owner ruling R9, round 13cf)**, so it carries no `lat`/`lon`. It is drawn at its derived
    // centroid, the mean of its ring's corners. Before R9 a polygon record was simply absent here, and every cell would have
    // vanished from the map the moment cells became polygons.
    const centroid = record?.geometry_wkb ? polygonCentroid(record.geometry_wkb) : null;
    if (centroid) coordinates.set(nodeId, centroid);
  }
  return coordinates;
}

/** The mean of a WKB polygon's outer-ring corners, or `null` for anything that is not a well-formed little-endian polygon.
 * `geometry_wkb` is base64 on the wire (`GeometryRecord`, round 13cf). The closing point, which repeats the first, is not counted
 * twice. `packages/geo/wkb.py` writes this layout and `ring_centroid` there is the same arithmetic. */
export function polygonCentroid(wkbBase64: string): { lat: number; lng: number } | null {
  let bytes: Uint8Array;
  try {
    // Pydantic's `base64` JSON mode is the URL-safe alphabet (`-`, `_`), which `atob` refuses, so it is mapped back to the
    // standard alphabet and re-padded first.
    const standard = wkbBase64.replace(/-/g, "+").replace(/_/g, "/");
    const padded = standard + "=".repeat((4 - (standard.length % 4)) % 4);
    bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  if (bytes.length < 13) return null;
  const view = new DataView(bytes.buffer);
  if (view.getUint8(0) !== 1 || view.getUint32(1, true) !== 3) return null;
  if (view.getUint32(5, true) < 1) return null;
  const points = view.getUint32(9, true);
  if (points < 4 || bytes.length < 13 + points * 16) return null;
  let lng = 0;
  let lat = 0;
  const corners = points - 1;
  for (let i = 0; i < corners; i += 1) {
    lng += view.getFloat64(13 + i * 16, true);
    lat += view.getFloat64(13 + i * 16 + 8, true);
  }
  return { lat: lat / corners, lng: lng / corners };
}
