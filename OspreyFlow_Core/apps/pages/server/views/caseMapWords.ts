/**
 * The case map page's words and the views it is drawn from (slice GG5b2; ADR-152 decisions 1, 3, 5 and 6; FUNCTIONS row
 * `map-and-site-plans`; scenario MP's case-map rows). Nothing here is a call or a right: a word, or a function from what the Conduit
 * answered to what the template, or the map module, draws.
 *
 * **What a place is.** A node of the saved view (GG2b's strict reader, `savedViewWords.ts`'s `readOpened`) whose type is placeable
 * (`placeableTypes`: `Location`, and every type the ontology declares a `geometry_ref` on) and whose reference resolved to a record the
 * reader's own geometries read sent: a point at its `lat`/`lon`, a polygon at its centroid (`coordinatesFrom`, `glass-shared`). Every
 * other node is absent, not dimmed and not counted. A place is named as the Matrix names an item (`labelOf`, the shared default label;
 * one with no name is said as its type) and coloured by the token of its type's channel (`channelToken`).
 *
 * **The strict readers.** The ontology is read for its types' names, channels and properties' names alone; the geometries answer field
 * by field against `GeometryRecord` (`packages/schemas/analytics.py`), and a record for a reference that was not asked, or one asked
 * twice, is not an answer: each is "could not be read", never an empty map (rule 2). `GEOMETRY_CENSUS` names the fields drawn, checked
 * and left out; `tests/glass_trees/test_govuk_case_map_scenario.py` holds it to the model's own fields and to the scenario's sentence.
 * The map's providers are read for the default basemap's local source alone; anything else leaves the map without a basemap and the
 * table whole.
 *
 * Plain words, British English.
 */
import { coordinatesFrom, locationGeometryRefs, placeableTypes } from "@ospreyflow/glass-shared";

import { channelToken } from "../../modules/map/caseMapLogic.js";
import type { ItemRead } from "./savedViewWords.js";

export const CASE_MAP_WORDS = {
  title: (name: string): string => `${name}: places on a map`,
  lede: "The places in a saved view of this case that have a map position, on the case's basemap. Nothing on this page changes the view.",
  skip: "Skip to the table of places",
  mapLabel: "A map of the places in this view",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  drawing: "Drawing the map…",
  tableHeading: "The places in this view",
  caption: (n: number): string => (n === 1 ? "1 place in this view has a map position." : `${n.toLocaleString("en-GB")} places in this view have a map position.`),
  headers: { name: "Name", type: "Type", where: "Where" },
  noPlaces: "Nothing in this view has a map position.",
  // The module's own words: the table stays, and the page says why there is no map.
  basemapNotBuilt: "The map's basemap has not been built. The table below shows the same places.",
  noBasemap: "This service has no basemap this page can draw. The table below shows the same places.",
  mapFailed: "The map could not be drawn just now. The table below shows the same places.",
  mapShows: (n: number): string => (n === 1 ? "The map shows 1 place." : `The map shows ${n.toLocaleString("en-GB")} places.`),
  cannotPlaceTitle: "You cannot see places on a map in this case",
  cannotPlace: "Your role does not let you look up where places are, so no map or table of places is shown. The view itself is on its own page.",
  unreadable: "This view's places could not be read just now. Nothing is shown. Try again in a few minutes.",
  toView: "See this view as a graph",
  toMap: "Back to the map",
  toCase: "Back to this case",
  back: "Back to Home",
} as const;

/** The words the map module reads from the page's data block (decision 1: a module's words come from the page). */
export const MODULE_WORDS = {
  mapLabel: CASE_MAP_WORDS.mapLabel,
  drawing: CASE_MAP_WORDS.drawing,
  basemapNotBuilt: CASE_MAP_WORDS.basemapNotBuilt,
  noBasemap: CASE_MAP_WORDS.noBasemap,
  mapFailed: CASE_MAP_WORDS.mapFailed,
  mapShowsOne: CASE_MAP_WORDS.mapShows(1),
  mapShowsMany: CASE_MAP_WORDS.mapShows(2).replace("2", "{n}"),
} as const;

/** `GeometryRecord`'s fields: drawn, checked, and left out (the scenario's "Left out, by field name" names the same). */
export const GEOMETRY_CENSUS = {
  GeometryRecord: { drawn: ["kind", "lon", "lat", "geometry_wkb"], checked: ["geometry_ref"], left: ["version", "source_crs", "source_x", "source_y", "handling"] },
} as const;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isNumberOrNull = (value: unknown): boolean => value === null || isNumber(value);
const isTextOrNull = (value: unknown): boolean => value === null || isText(value);

/** Where a place is, in words: "51.5072 N, 0.1276 W", four decimal places. */
export function positionWords(lat: number, lng: number): string {
  const part = (value: number, positive: string, negative: string): string => `${Math.abs(value).toFixed(4)} ${value < 0 ? negative : positive}`;
  return `${part(lat, "N", "S")}, ${part(lng, "E", "W")}`;
}

/** The case map's address, the query form the saved view page uses. */
export function caseMapHref(caseId: string, viewId: string): string {
  return `/cases/map?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}`;
}

export interface OntologyRead {
  placeable: ReadonlySet<string>;
  channelOf: ReadonlyMap<string, string>;
}

/** `GET /v1/ontology`'s answer, read for its types' names, channels and properties' names; `undefined` when it is not one. */
export function readOntology(body: unknown): OntologyRead | undefined {
  if (!isObject(body) || !Array.isArray(body["entity_types"])) return undefined;
  const types: { name: string; properties: { name: string }[] }[] = [];
  const channelOf = new Map<string, string>();
  for (const entity of body["entity_types"] as unknown[]) {
    if (!isObject(entity) || !isText(entity["name"]) || !isText(entity["channel"]) || !Array.isArray(entity["properties"])) return undefined;
    const properties = entity["properties"] as unknown[];
    if (!properties.every((p) => isObject(p) && isText(p["name"]))) return undefined;
    types.push({ name: entity["name"], properties: properties as { name: string }[] });
    channelOf.set(entity["name"], entity["channel"]);
  }
  return { placeable: placeableTypes({ entity_types: types } as never), channelOf };
}

/** The default provider's local source (`/v1/map/local-source/<id>`, as `public_view` writes it), or `null` for anything else. */
export function basemapOf(body: unknown): string | null {
  if (!isObject(body) || !isText(body["default"]) || !Array.isArray(body["providers"])) return null;
  const provider = (body["providers"] as unknown[]).find((p) => isObject(p) && p["id"] === body["default"]);
  if (!isObject(provider) || provider["kind"] !== "vector" || !isText(provider["source"])) return null;
  const source = provider["source"];
  return /^\/v1\/map\/local-source\/[A-Za-z0-9._-]+$/.test(source) ? source : null;
}

export interface GeometryRead {
  geometry_ref: string;
  lat: number | null;
  lon: number | null;
  geometry_wkb: string | null;
}

function recordOf(body: unknown): GeometryRead | undefined {
  if (!isObject(body)) return undefined;
  const { geometry_ref, version, kind, lon, lat, source_crs, source_x, source_y, geometry_wkb, handling } = body;
  if (!isText(geometry_ref) || !(typeof version === "number" && Number.isInteger(version) && version >= 1)) return undefined;
  if (kind !== "point" && kind !== "polygon") return undefined;
  if (!isNumberOrNull(lon) || !isNumberOrNull(lat) || !isTextOrNull(source_crs) || !isNumberOrNull(source_x) || !isNumberOrNull(source_y)) return undefined;
  if (!isTextOrNull(geometry_wkb) || !isObject(handling)) return undefined;
  if (kind === "point" && (lon === null || lat === null || geometry_wkb !== null)) return undefined;
  if (kind === "polygon" && (geometry_wkb === null || lon !== null || lat !== null)) return undefined;
  return { geometry_ref, lat: lat as number | null, lon: lon as number | null, geometry_wkb: geometry_wkb as string | null };
}

/** `POST /v1/analytics/geometries`'s answer, read strictly, for the references asked; `undefined` when it is not one. */
export function readGeometries(body: unknown, asked: ReadonlySet<string>): GeometryRead[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: GeometryRead[] = [];
  const seen = new Set<string>();
  for (const row of body as unknown[]) {
    const record = recordOf(row);
    if (record === undefined || !asked.has(record.geometry_ref) || seen.has(record.geometry_ref)) return undefined;
    seen.add(record.geometry_ref);
    out.push(record);
  }
  return out;
}

export interface Place {
  name: string;
  type: string;
  where: string;
  lat: number;
  lng: number;
  /** The token of the place's colour, `ch-<channel>`. */
  colour: string;
}

/** The view's references to resolve, keyed by node, in the route's order, and the unique references in first-seen order. */
export function referencesOf(nodes: readonly ItemRead[], ontology: OntologyRead): { byNode: Map<string, string>; unique: string[] } {
  const byNode = locationGeometryRefs(nodes.map((node) => ({ id: node.id, type: node.type, properties: node.properties })) as never, ontology.placeable);
  return { byNode, unique: [...new Set(byNode.values())] };
}

/** The places, in the route's order, of the nodes whose references resolved: no node id and no reference. */
export function placesOf(nodes: readonly ItemRead[], byNode: ReadonlyMap<string, string>, records: readonly GeometryRead[], ontology: OntologyRead): Place[] {
  const coordinates = coordinatesFrom(byNode, records as never);
  const places: Place[] = [];
  for (const node of nodes) {
    const at = coordinates.get(node.id);
    if (at === undefined) continue;
    places.push({ name: node.label, type: node.type, where: positionWords(at.lat, at.lng), lat: at.lat, lng: at.lng, colour: channelToken(ontology.channelOf.get(node.type)) });
  }
  return places;
}
