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
 * **The links (slice GG5f).** The view's links, read by the same strict reader, each between two of the view's own nodes. A link whose two
 * ends are both places is drawn on the map, by Sigma over MapLibre, and handed to the module as the two places' positions in the data
 * block's `places` (`{ from, to }`, never an id); a link with an end that has no map position is not drawn, and the links table says so in
 * its row (rule 2: listed, never dropped). The links table is drawn on the server, whole without a script, each link's two ends by name
 * and its type by its label (`linkRowsOf`, the Matrix's own rows, with no ontology read: `linkTypeName`'s sentence case).
 *
 * Plain words, British English.
 */
import { coordinatesFrom, linkRowsOf, locationGeometryRefs, placeableTypes } from "@ospreyflow/glass-shared";

import { heightOf, polygonRing } from "./batch7Shapes.js";

import { channelToken } from "../../modules/map/caseMapLogic.js";
import type { ItemRead, LinkRead } from "./savedViewWords.js";

/** The map's dates (0.7.5 group 4, point e, D; the 12-05 prototype's date strip): which places have events in them, said in words. */
export const MAP_DATES_WORDS = {
  says: (lit: number, total: number): string =>
    lit === total
      ? `${total === 1 ? "The place has" : `All ${total.toLocaleString("en-GB")} places have`} events in these dates. The graph uses the same dates.`
      : `${lit.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")} ${total === 1 ? "place" : "places"} ${lit === 1 ? "has" : "have"} events in these dates; the others are dimmed. The graph uses the same dates.`,
  withEvents: (lit: number, from: string, to: string): string => `${lit.toLocaleString("en-GB")} with events ${from} to ${to}`,
  header: "In these dates",
  hasEvents: "Events",
  noEvents: "None (dimmed)",
  failed: "Which places have events in these dates could not be read just now, so every place is shown in full. Try again in a few minutes.",
  rightNeeded: (right: string): string =>
    `You need the right “${right}” to see which places have events in these dates, so every place is shown in full. Ask an administrator to give it to you.`,
} as const;

export const CASE_MAP_WORDS = {
  title: (name: string): string => `${name}: places on a map`,
  // R103: choosing a view to map reads the saved views, which ask the right to investigate (REQ-044: said, with the way Home).
  rightDoing: "open the case's map",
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
  // REQ-044 (0.7.5 batch 6, slice M2): each says what the person can do, not only what went wrong.
  basemapNotBuilt: "The map's basemap has not been built. Ask an administrator to build it in Admin, Maps. The table below shows the same places.",
  noBasemap: "This service has no basemap this page can draw. Ask an administrator to choose one in Admin, Maps. The table below shows the same places.",
  mapFailed: "The map could not be drawn just now. Reload the page to try again. The table below shows the same places.",
  mapShows: (n: number): string => (n === 1 ? "The map shows 1 place." : `The map shows ${n.toLocaleString("en-GB")} places.`),
  cannotPlaceTitle: "You cannot see places on a map in this case",
  // REQ-044 and the F1 look's finding 3 (0.7.5 batch 6, slice M2): the right by its name, and what to do.
  cannotPlace: "You need the right “Investigate” to see where places are on a map, so no map or table of places is shown.",
  cannotPlaceTodo: "Ask an administrator to give you the right, then try again. The view itself is on its own page, without a map.",
  unreadable: "This view's places could not be read just now. Nothing is shown. Try again in a few minutes.",
  unreadableTitle: "The places could not be read",
  // The map library owns the camera (0.7.5 batch 7, piece 2; R29): it turns and tilts, by its buttons and by the keys of the sketch's Keys tab.
  turnLeft: "Turn left",
  turnRight: "Turn right",
  northUp: "North up, flat",
  threeD: "3D",
  fit: "Fit to the places",
  keys: "On the map: the arrow keys move it, + and - zoom, Shift with left or right turns it, Shift with up or down tilts it, and ] and [ step from one place to the next and back, saying each one's name. Every action also has a button.",
  stepKeys: "On the map, press ] to move from one place to the next and [ to move back; the map centres on each place and says its name.",
  noWebgl: "This map needs a browser with WebGL 2. The tables below show the same places and links.",
  linksHeading: "The links between places in this view",
  linksCaption: "Links between places",
  linkHeaders: { from: "From", to: "To", link: "Link", onMap: "On the map" },
  drawnOnMap: "Drawn on the map",
  unlocatedEnd: "One end has no map position.",
  noLinks: "No link in this view joins two of its items.",
  toMatrix: "See this view's links in its Matrix",
  toView: "See this view as a graph",
  toMap: "Back to the map",
  toCase: "Back to this case",
  back: "Back to Home",
  // Batch 7 (batch 6's review W5): the saved view's page links to its map with these words.
  fromView: "See this view's places on a map",
} as const;

/**
 * The folds under the case map (PV-MAP item 5; the owner's look at 17:08 on 6 December 2026, item 5: "the tables folded below"), each
 * the pack's fold, saying what it holds as the graph page's folds do (`live-graph.njk`): its section's heading, then this.
 */
export const CASE_MAP_FOLD_WORDS = {
  places: (n: number): string => (n === 1 ? "1 place" : `${n.toLocaleString("en-GB")} places`),
  links: (n: number): string => (n === 1 ? "1 link" : `${n.toLocaleString("en-GB")} links`),
  items: (n: number): string => (n === 1 ? "1 item" : `${n.toLocaleString("en-GB")} items`),
  cells: (n: number): string => (n === 1 ? "1 cell" : `${n.toLocaleString("en-GB")} cells`),
  find: "by its name, in the gazetteers this case uses",
  gazetteers: (n: number): string => (n === 1 ? "1 gazetteer" : `${n.toLocaleString("en-GB")} gazetteers`),
  notRead: "not read just now",
  belowLabel: "The map's tables",
} as const;

/**
 * The layout's own keyboard action (PV-MAP item 5; rule 13): a fold under the map opened by Enter on its summary, and what it holds then
 * reached by Tab. Proved by `test/govuk/keyboard/case-map-layout.spec.ts`'s PB2, registered under `CASE_MAP_LAYOUT_ACTIONS`.
 */
export const OFFERED_MAP_LAYOUT_ACTIONS = ["open-a-fold-under-the-map-by-keyboard"] as const;

/**
 * The graph's actions on the case map this page offers by keyboard (slice GG5f; rule 13), each proved end to end by a case of
 * `test/govuk/case-map-graph.spec.ts` that registers it under `CASE_MAP_GRAPH_ACTIONS`, and a last case that checks every id was proved.
 * The page's own: the React Map view has no step between places, so these are not `MAP_VIEW_ACTIONS`' ids, which its walk holds.
 */
export const OFFERED_MAP_GRAPH_ACTIONS = ["step-between-places-by-keyboard", "zoom-the-graph-map-by-keyboard"] as const;

/**
 * The map's camera actions this page offers by keyboard (0.7.5 batch 7, piece 2; rule 13), each proved end to end by a case of
 * `test/govuk/case-map-camera.spec.ts` registered under `CASE_MAP_CAMERA_ACTIONS`, and a last case that checks every id was proved.
 */
export const OFFERED_MAP_CAMERA_ACTIONS = ["move-the-map-by-keyboard", "zoom-the-map-by-keyboard", "turn-the-map-by-keyboard", "tilt-the-map-by-keyboard", "step-between-places-by-keyboard", "turn-and-tilt-by-buttons", "show-3d-by-button", "fit-to-the-places-by-button"] as const;

/** The words the map module reads from the page's data block (decision 1: a module's words come from the page). */
export const MODULE_WORDS = {
  mapLabel: CASE_MAP_WORDS.mapLabel,
  drawing: CASE_MAP_WORDS.drawing,
  basemapNotBuilt: CASE_MAP_WORDS.basemapNotBuilt,
  noBasemap: CASE_MAP_WORDS.noBasemap,
  mapFailed: CASE_MAP_WORDS.mapFailed,
  // The module says this in the status line's place when the browser has no WebGL 2 (GG5f), with the tables whole below.
  noWebgl: "This map needs a browser with WebGL 2.",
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
  /** Each type's own shape (`EntityTypeDef.shape`), so colour is never the only signal on the map (batch 7, piece 2). */
  shapeOf: ReadonlyMap<string, string>;
}

/** `GET /v1/ontology`'s answer, read for its types' names, channels and properties' names; `undefined` when it is not one. */
export function readOntology(body: unknown): OntologyRead | undefined {
  if (!isObject(body) || !Array.isArray(body["entity_types"])) return undefined;
  const types: { name: string; properties: { name: string }[] }[] = [];
  const channelOf = new Map<string, string>();
  const shapeOf = new Map<string, string>();
  for (const entity of body["entity_types"] as unknown[]) {
    if (!isObject(entity) || !isText(entity["name"]) || !isText(entity["channel"]) || !Array.isArray(entity["properties"])) return undefined;
    const properties = entity["properties"] as unknown[];
    if (!properties.every((p) => isObject(p) && isText(p["name"]))) return undefined;
    types.push({ name: entity["name"], properties: properties as { name: string }[] });
    channelOf.set(entity["name"], entity["channel"]);
    if (isText(entity["shape"])) shapeOf.set(entity["name"], entity["shape"]);
  }
  return { placeable: placeableTypes({ entity_types: types } as never), channelOf, shapeOf };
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
  /** Its type's shape, as the ontology names it (`circle` when it names none). */
  shape: string;
}

/** A place drawn as its own polygon (batch 7, piece 2; R40): its index in `places`, its ring (lon, lat, closed), its height or none. */
export interface PlaceShape {
  place: number;
  ring: [number, number][];
  height: number | null;
}

/** The view's references to resolve, keyed by node, in the route's order, and the unique references in first-seen order. */
export function referencesOf(nodes: readonly ItemRead[], ontology: OntologyRead): { byNode: Map<string, string>; unique: string[] } {
  const byNode = locationGeometryRefs(nodes.map((node) => ({ id: node.id, type: node.type, properties: node.properties })) as never, ontology.placeable);
  return { byNode, unique: [...new Set(byNode.values())] };
}

/** The places, in the route's order, of the nodes whose references resolved: no node id and no reference. */
export function placesOf(nodes: readonly ItemRead[], byNode: ReadonlyMap<string, string>, records: readonly GeometryRead[], ontology: OntologyRead): Place[] {
  return placedOf(nodes, byNode, records, ontology).places;
}

/** The places, and each placed node's index among them (the server's own: it never leaves the page as an id). */
export function placedOf(
  nodes: readonly ItemRead[],
  byNode: ReadonlyMap<string, string>,
  records: readonly GeometryRead[],
  ontology: OntologyRead,
): { places: Place[]; indexOf: ReadonlyMap<string, number>; shapes: PlaceShape[] } {
  const coordinates = coordinatesFrom(byNode, records as never);
  const recordOf = new Map(records.map((r) => [r.geometry_ref, r]));
  const places: Place[] = [];
  const shapes: PlaceShape[] = [];
  const indexOf = new Map<string, number>();
  for (const node of nodes) {
    const at = coordinates.get(node.id);
    if (at === undefined) continue;
    indexOf.set(node.id, places.length);
    // A polygon place keeps its ring (batch 7, piece 2): drawn as its shape, raised by its own `height_m` where it has one.
    const wkb = recordOf.get(byNode.get(node.id) ?? "")?.geometry_wkb;
    const ring = wkb ? polygonRing(wkb) : null;
    if (ring) shapes.push({ place: places.length, ring, height: heightOf(node.properties) });
    places.push({ name: node.label, type: node.type, where: positionWords(at.lat, at.lng), lat: at.lat, lng: at.lng, colour: channelToken(ontology.channelOf.get(node.type)), shape: ontology.shapeOf.get(node.type) ?? "circle" });
  }
  return { places, indexOf, shapes };
}

/** One row of the links table: its two ends by name, its type by label, and whether the map draws it. */
export interface LinkTableRow {
  from: string;
  to: string;
  link: string;
  onMap: string;
}

/** A link the map draws: the indices of its two places in the data block's `places`. */
export interface DrawnLink {
  from: number;
  to: number;
}

/**
 * The view's links as the links table lists them (every one, in the view's order) and as the map draws them (only those whose two ends
 * are both places, by place index): a link with an unlocated end is listed, said, and never handed to the module (rule 2).
 */
export function linksOf(nodes: readonly ItemRead[], edges: readonly LinkRead[], indexOf: ReadonlyMap<string, number>): { rows: LinkTableRow[]; drawn: DrawnLink[] } {
  const label = (node: object): string => (node as { label: string }).label;
  const asNodes = nodes.map((n) => ({ id: n.id, type: n.type, properties: n.properties, label: n.label, handling: { classification: n.marking }, provenance: { state: n.provenance } }));
  const asEdges = edges.map((e) => ({ id: e.id, type: e.type, source: e.source, target: e.target, handling: { classification: e.marking }, provenance: { state: e.provenance } }));
  const rows: LinkTableRow[] = [];
  const drawn: DrawnLink[] = [];
  for (const row of linkRowsOf(asNodes as never, asEdges as never, [], label)) {
    const from = indexOf.get(row.fromId);
    const to = indexOf.get(row.toId);
    const onMap = from !== undefined && to !== undefined;
    if (onMap) drawn.push({ from, to });
    rows.push({ from: row.from, to: row.to, link: row.type, onMap: onMap ? CASE_MAP_WORDS.drawnOnMap : CASE_MAP_WORDS.unlocatedEnd });
  }
  return { rows, drawn };
}
