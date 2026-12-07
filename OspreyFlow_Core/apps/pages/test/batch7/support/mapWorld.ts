/**
 * Batch 7's case-map worlds, built on batch 6's recording of the case map's fixture Conduit (`test/recorded/map-depots.json`: twelve
 * synthetic depots in a ring, the reader holding `investigate` and `run_pipelines`). Each world adds to that recording, so every answer
 * keeps the shape the fixture Conduit (and so the real route) sends. Synthetic throughout (rule 9): an invented prison's wall, wing and
 * yard, as the demo lane publishes them (`site_plan_geojson()`, `2026-12-03_1125_demo12-progress-1.md`: one polygon a part, a height in
 * metres for a wall or a wing, none for a yard), drawn inside the test archive's box.
 */
import { edgeOf, nodeOf } from "../../govuk/savedViewConduit.js";
import { recordOf } from "../../govuk/caseMapConduit.js";
import type { Item, Link } from "../../govuk/savedViewConduit.js";
import { recording } from "../../kit/page.js";
import type { Answer, Recording } from "../../kit/page.js";

/** The case's own map (C-0154, Q3 (a): the map is never a saved view's; R68's `graph=now`). */
export const MAP = "/cases/map?case=k-depots&graph=now";
const UNIT = "supply-unit";
const VIEW = "GET /v1/investigations/k-depots/views/k-twelve";
const CASE_READ = "GET /v1/investigations/k-depots";
const MEMBERS = "GET /v1/investigations/k-depots/working-set/members";

/**
 * The case's own read and its working set's members (`working_set_members`: a `Subgraph`, sorted by id), holding what the recorded saved
 * view holds, so the case's own map draws what the view's map drew (C-0154, Q3). A view answer a test planted that is not a `200` (a
 * 409 past the cap, a refusal, a right refused) is the members route's same answer, as the route gives the same refusals.
 */
function withMembers(answers: Answer[], planted: readonly Answer[]): void {
  const view = answers.find((a) => a.request === VIEW);
  if (!answers.some((a) => a.request === CASE_READ)) answers.push({ request: CASE_READ, status: 200, body: { id: "k-depots", name: "Depots watch" } });
  if (planted.some((a) => a.request === MEMBERS) || view === undefined) return;
  const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const body = view.body as { nodes?: { id: string }[]; edges?: { id: string }[] } | undefined;
  const members: Answer =
    view.status === 200 && body?.nodes !== undefined && body.edges !== undefined
      ? { request: MEMBERS, status: 200, body: { nodes: [...body.nodes].sort(byId), edges: [...body.edges].sort(byId) } }
      : { request: MEMBERS, status: view.status, body: view.body };
  const at = answers.findIndex((a) => a.request === MEMBERS);
  if (at >= 0) answers[at] = members;
  else answers.push(members);
}
const GEOMETRIES = "POST /v1/analytics/geometries";

/** A WKB polygon of one ring, base64 (the Conduit's `GeometryRecord.geometry_wkb`: little-endian, closed ring, lon then lat). */
export function wkbPolygon(ring: readonly [number, number][]): string {
  const closed = [...ring, ring[0] as [number, number]];
  const bytes = Buffer.alloc(13 + closed.length * 16);
  bytes.writeUInt8(1, 0);
  bytes.writeUInt32LE(3, 1);
  bytes.writeUInt32LE(1, 5);
  bytes.writeUInt32LE(closed.length, 9);
  closed.forEach(([lon, lat], i) => {
    bytes.writeDoubleLE(lon, 13 + i * 16);
    bytes.writeDoubleLE(lat, 13 + i * 16 + 8);
  });
  return bytes.toString("base64");
}

/** A box around a centre, as a ring of four corners (lon, lat). */
export function box(lat: number, lng: number, dLat: number, dLng: number): [number, number][] {
  return [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat - dLat],
    [lng + dLng, lat + dLat],
    [lng - dLng, lat + dLat],
  ];
}

export interface Shape {
  item: Item;
  ring: [number, number][];
}

/** The prison of batch 7's tests: a wall with a height, a wing with a height, and a yard with none, inside the depots' ring. */
export const PRISON = { lat: 51.43025, lng: -1.14905 } as const;
export const SHAPES: Shape[] = [
  { item: { id: "b7-wall", type: "Location", properties: { name: "Fenwick Moor Prison", geometry_ref: "b7-g-wall", height_m: 5.2 }, marking: "OFFICIAL" }, ring: box(PRISON.lat, PRISON.lng, 0.002, 0.003) },
  { item: { id: "b7-wing-f", type: "Location", properties: { name: "Wing F", geometry_ref: "b7-g-wing-f", height_m: 11 }, marking: "OFFICIAL" }, ring: box(PRISON.lat + 0.0005, PRISON.lng + 0.0015, 0.0008, 0.0004) },
  { item: { id: "b7-yard-04", type: "Location", properties: { name: "Yard 04", geometry_ref: "b7-g-yard-04" }, marking: "OFFICIAL" }, ring: box(PRISON.lat - 0.0008, PRISON.lng + 0.0022, 0.0003, 0.0004) },
];

export interface WorldChange {
  items?: Item[];
  links?: Link[];
  /** Geometry rows to add: a polygon's ring, or a point. */
  geometries?: { geometry_ref: string; ring?: [number, number][]; lat?: number; lon?: number }[];
  /** Answers to add or replace, by request. */
  answers?: Answer[];
  /** Entity types to add to the ontology. */
  types?: Record<string, unknown>[];
}

/** Batch 6's depots recording with `change` added. */
export function mapWorld(change: WorldChange = {}): Recording {
  const base = recording("map-depots-heat");
  const answers = base.answers.map((a) => structuredClone(a));
  const view = answers.find((a) => a.request === VIEW)?.body as { nodes: unknown[]; edges: unknown[] };
  for (const item of change.items ?? []) view.nodes.push(nodeOf(item, UNIT));
  for (const link of change.links ?? []) view.edges.push(edgeOf(link, UNIT));
  const geometries = answers.find((a) => a.request === GEOMETRIES)?.body as unknown[];
  for (const g of change.geometries ?? []) {
    geometries.push(recordOf(g.ring ? { geometry_ref: g.geometry_ref, marking: "OFFICIAL", wkb: wkbPolygon(g.ring) } : { geometry_ref: g.geometry_ref, marking: "OFFICIAL", lat: g.lat as number, lon: g.lon as number }, UNIT));
  }
  if (change.types?.length) {
    const ontology = answers.find((a) => a.request === "GET /v1/ontology")?.body as { entity_types: unknown[] };
    ontology.entity_types.push(...change.types);
  }
  for (const extra of change.answers ?? []) {
    const at = answers.findIndex((a) => a.request === extra.request);
    if (at >= 0) answers[at] = extra;
    else answers.push(extra);
  }
  withMembers(answers, change.answers ?? []);
  return { about: `${base.about ?? ""} With batch 7's additions, and the case's own read and members (C-0154, Q3).`, answers };
}

/** The depots and the prison's three shapes, with a link between the wing and its yard. */
export function prisonWorld(change: WorldChange = {}): Recording {
  return mapWorld({
    ...change,
    items: [...SHAPES.map((s) => s.item), ...(change.items ?? [])],
    links: [{ id: "b7-l-wing-yard", type: "USES", source: "b7-wing-f", target: "b7-yard-04", marking: "OFFICIAL" }, ...(change.links ?? [])],
    geometries: [...SHAPES.map((s) => ({ geometry_ref: s.item.properties["geometry_ref"] as string, ring: s.ring })), ...(change.geometries ?? [])],
  });
}
