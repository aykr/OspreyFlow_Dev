/**
 * A case's saved view's places on a map, read-only, with a table of the same places, on the GOV.UK tree (slice GG5b2; ADR-152 decisions 1,
 * 3, 5, 6, 8 and 9; FUNCTIONS row `map-and-site-plans`; scenario MP's case-map rows of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_case_map_scenario.py` holds the scenario and this file in step: each case's id is a row of the scenario.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real routes
 * refuse (`caseMapConduit.ts`: the geometries route's right before its body, and a reference the reader may not see left out, as the
 * adapter leaves it). The map module's pure parts (`modules/map/caseMapLogic.ts`) run here as they are; its drawing in a browser is
 * `case-map.spec.ts`'s.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the module not loaded, or without its nonce; the places not in the data block; a table missing a place               -> MP20
 *  - the table drawn only by the module; a position not in words                                                         -> MP21
 *  - every node with a `geometry_ref` placed, whatever its type                                                          -> MP22
 *  - a reference that did not resolve drawn somewhere (0, 0) or counted                                                  -> MP23
 *  - the render kept between readers                                                                                     -> MP24
 *  - a geometries call per node, a reference asked twice, a read made twice, a failed read drawn as an empty map         -> MP25
 *  - the local source's detail (a server path) on the page                                                               -> MP26
 *  - no place drawn as an empty table, a camera fitted to an empty box                                                   -> MP27
 *  - the first places drawn past the cap                                                                                 -> MP28
 *  - a refusal told apart, or in the Conduit's words; a reader without `investigate` shown an empty map                  -> MP29
 *  - a colour that is not a `--ch-*` token by the ontology's channel; a name not the Matrix's                            -> MP30
 *  - a node id or a reference in the page                                                                                -> MP32
 *  - the moved steps defined twice, or imported from the old path                                                        -> MP33
 *  - the page in the Default tree, its path not in the route list once                                                  -> MP34
 * MP31 (the keyboard) is the browser's alone (`case-map.spec.ts`).
 */
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import * as shared from "@ospreyflow/glass-shared";
import type * as Stub from "../../server/types/glassShared.js";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { CASE_MAP_WORDS, GEOMETRY_CENSUS, MODULE_WORDS, positionWords, readGeometries } from "../../server/views/caseMapWords.js";
import { SAVED_VIEW_WORDS } from "../../server/views/savedViewWords.js";
import { archiveCentre, boundsOf, channelToken } from "../../modules/map/caseMapLogic.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { NOT_FOUND_CASE, NOT_FOUND_VIEW } from "./savedViewConduit.js";
import type { Item, View } from "./savedViewConduit.js";
import { caseMapConduit } from "./caseMapConduit.js";
import type { CaseMapConduit, CaseMapConduitOptions, Geometry, MapReader } from "./caseMapConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/map";
const NOWHERE = "/nothing-is-served-here";
const CASE = "c-depots";
const UNIT = "supply-unit";
const MODULE_KEY = "modules/map/case-map.page.ts";
const MODULE_FILE = "case-map.page-ABCD1234.js";
const WORKER_KEY = "modules/map/worker.js";
const WORKER_FILE = "maplibre-gl-worker-ABCD1234.js";
const PROVIDER = "synthetic-local";

// The compiled service is checked against `server/types/glassShared.d.ts`, not the package's source (`tsconfig.build.json`). The geometry
// steps' declarations there are looser than the package's own (a node list, an ontology's types by name and properties alone), so a
// type-level equality cannot hold them; they are held by the service build itself (`buildLayout.test.ts` compiles and bundles the
// server against them) and by this file's runs of the real functions (MP22, MP23, MP33).
void (null as unknown as typeof Stub | null);

// ------------------------------------------------------------------------------------------------ the world

/** A little-endian WKB polygon of one ring, base64, as `GeometryRecord.geometry_wkb` crosses the wire. */
function polygon(corners: Array<[number, number]>): string {
  const ring = [...corners, corners[0] as [number, number]];
  const bytes = Buffer.alloc(13 + ring.length * 16);
  bytes.writeUInt8(1, 0);
  bytes.writeUInt32LE(3, 1);
  bytes.writeUInt32LE(1, 5);
  bytes.writeUInt32LE(ring.length, 9);
  ring.forEach(([lon, lat], i) => {
    bytes.writeDoubleLE(lon, 13 + i * 16);
    bytes.writeDoubleLE(lat, 13 + i * 16 + 8);
  });
  return bytes.toString("base64");
}

const DEPOT_NAMES = ["North depot", "South depot", "East yard", "West yard", "Canal wharf", "Rail sidings", "Bonded store", "Cold store", "Parcel hub"];
/** Ten depots (the tenth with no name), two suppliers (the second's site a polygon), then five that are never placed. */
const DEPOTS: Item[] = [
  ...DEPOT_NAMES.map((name, i): Item => ({ id: `n-depot-${i + 1}`, type: "Location", properties: { name, geometry_ref: `g-${i + 1}` }, marking: i === 6 ? "OFFICIAL-SENSITIVE" : "OFFICIAL" })),
  { id: "n-depot-10", type: "Location", properties: { geometry_ref: "g-10" }, marking: "OFFICIAL" },
  { id: "n-supplier-1", type: "Supplier", properties: { name: "Harbour Packaging Ltd", geometry_ref: "g-11" }, marking: "OFFICIAL" },
  { id: "n-supplier-2", type: "Supplier", properties: { name: "Ridge Timber Ltd", geometry_ref: "g-12" }, marking: "OFFICIAL" },
  // A Person carrying a reference its type does not declare (MP22), a Person with none, two orders, a boundary with no single point.
  { id: "n-person-1", type: "Person", properties: { given_names: "Rowan", family_name: "Hale", geometry_ref: "g-1" }, marking: "OFFICIAL" },
  { id: "n-person-2", type: "Person", properties: { name: "Night driver" }, marking: "OFFICIAL" },
  { id: "n-order-1", type: "Order", properties: { name: "Order 1042" }, marking: "OFFICIAL" },
  { id: "n-order-2", type: "Order", properties: { name: "Order 1043" }, marking: "OFFICIAL" },
  { id: "n-district", type: "Location", properties: { name: "Delivery district" }, marking: "OFFICIAL" },
];
const UNRESOLVED: Item[] = [
  { id: "n-lost", type: "Location", properties: { name: "Lost depot", geometry_ref: "g-missing" }, marking: "OFFICIAL" },
  { id: "n-depot-1", type: "Location", properties: { name: "North depot", geometry_ref: "g-1" }, marking: "OFFICIAL" },
];
const NO_PLACES: Item[] = DEPOTS.filter((item) => item.type === "Person" || item.type === "Order");

/** Each depot's point, the first at the brief's own example; the eighth's row is marked above Casey's clearance. */
const GEOMETRIES: Geometry[] = [
  ...Array.from({ length: 11 }, (_, i): Geometry => ({ geometry_ref: `g-${i + 1}`, lat: 51.5072 + i * 0.01, lon: -0.1276 + i * 0.02, marking: i === 7 ? "OFFICIAL-SENSITIVE" : "OFFICIAL" })),
  { geometry_ref: "g-12", wkb: polygon([[-0.1, 51.52], [-0.08, 51.52], [-0.08, 51.54], [-0.1, 51.54]]), marking: "OFFICIAL" },
];

const ONTOLOGY = {
  version: 1,
  entity_types: [
    { name: "Person", pole_class: "person", channel: "indigo", shape: "circle", icon: null, icon_by_value: null, identifiers: [], properties: [{ name: "name", type: "string", indexed: false, required: false, sensitivity: null, values: null }], resolution: null },
    { name: "Location", pole_class: "location", channel: "ochre", shape: "pin", icon: null, icon_by_value: null, identifiers: [], properties: [{ name: "name", type: "string", indexed: false, required: false, sensitivity: null, values: null }], resolution: null },
    {
      name: "Supplier",
      pole_class: "object",
      channel: "azure",
      shape: "square",
      icon: null,
      icon_by_value: null,
      identifiers: [],
      properties: [
        { name: "name", type: "string", indexed: false, required: false, sensitivity: null, values: null },
        { name: "geometry_ref", type: "string", indexed: false, required: false, sensitivity: null, values: null },
      ],
      resolution: null,
    },
    { name: "Order", pole_class: "event", channel: "moss", shape: "diamond", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null },
  ],
  edge_types: [],
  storage_aliases: {},
  overlay_revision: 0,
};

const ALEX = "acct-alex";
const VIEWS: View[] = [
  { id: "v-depots", case_id: CASE, name: "Depots and suppliers", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: true, items: DEPOTS.map((i) => i.id), layout: {} },
  { id: "v-unresolved", case_id: CASE, name: "Since moved", created_by: ALEX, created_at: "2026-11-10T09:31:00Z", shared: false, items: UNRESOLVED.map((i) => i.id), layout: {} },
  { id: "v-none", case_id: CASE, name: "People and orders", created_by: ALEX, created_at: "2026-11-10T09:32:00Z", shared: false, items: NO_PLACES.map((i) => i.id), layout: {} },
  { id: "v-blake", case_id: CASE, name: "Blake's own", created_by: "acct-blake", created_at: "2026-11-10T09:33:00Z", shared: false, items: ["n-depot-1"], layout: {} },
  { id: "v-elsewhere", case_id: "c-other", name: "Another case's", created_by: ALEX, created_at: "2026-11-10T09:34:00Z", shared: true, items: ["n-depot-1"], layout: {} },
];
const CASES = [
  { id: CASE, owning_unit: UNIT },
  { id: "c-other", owning_unit: UNIT },
  { id: "c-nolevel", owning_unit: UNIT },
  { id: "c-elsewhere", owning_unit: "other-unit" },
];

let assetsDir = "";
const conduits: CaseMapConduit[] = [];
beforeAll(() => {
  mkdirSync(join(PAGES_DIR, "node_modules", ".cache"), { recursive: true });
  assetsDir = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "case-map-assets-"));
  writeFileSync(join(assetsDir, MODULE_FILE), "export {};\n");
  writeFileSync(join(assetsDir, WORKER_FILE), "\n");
  writeFileSync(join(assetsDir, "pages-ABCD1234.css"), "\n");
});
afterAll(() => {
  if (assetsDir) rmSync(assetsDir, { recursive: true, force: true });
});
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: CaseMapConduit;
  readers: MapReader[];
  cookies: string[];
}

interface WorldOptions extends Partial<Omit<CaseMapConduitOptions, "readers">> {
  /** The readers to sign in, in order: default Alex alone (OFFICIAL-SENSITIVE, investigate). */
  readers?: Array<Partial<MapReader>>;
  tree?: "govuk";
}

async function world(options: WorldOptions = {}): Promise<World> {
  const readers: MapReader[] = (options.readers ?? [{}]).map((over, i) => ({
    token: bearer(),
    id: i === 0 ? ALEX : `acct-casey-${i}`,
    unit: UNIT,
    cases: [CASE, "c-other", "c-elsewhere"],
    clearance: "OFFICIAL-SENSITIVE",
    rights: ["investigate"],
    ...over,
  }));
  const { readers: _r, tree, ...rest } = options;
  const conduit = await caseMapConduit({
    readers,
    cases: CASES,
    views: VIEWS,
    items: [...DEPOTS, ...UNRESOLVED.filter((i) => i.id === "n-lost")],
    links: [],
    ontology: ONTOLOGY,
    geometries: GEOMETRIES,
    providers: [{ id: PROVIDER, archive: Buffer.alloc(1024) }],
    defaultProvider: PROVIDER,
    ...rest,
  });
  conduits.push(conduit);
  let next = 0;
  const provider = {
    async signIn() {
      const reader = readers[next++] as MapReader;
      return { subject: `sub-${reader.id}`, displayName: "Alex Example", accessToken: reader.token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
    },
  };
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: provider as never,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: tree ?? "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    assets: { dir: assetsDir, manifest: { "pages.css": "pages-ABCD1234.css", [MODULE_KEY]: MODULE_FILE, [WORKER_KEY]: WORKER_FILE } },
  });
  const cookies: string[] = [];
  for (const _ of readers) {
    const res = await request(app).get("/session/sign-in");
    if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
    cookies.push(cookieFrom(res));
  }
  conduit.calls.splice(0);
  return { app, conduit, readers, cookies };
}

const getAs = (w: World, path: string, who = 0) => request(w.app).get(path).set("Cookie", w.cookies[who] as string);
/** The case's own map (C-0154, Q3 (a)): the world's graph is `v-depots`'s items unless a test gives another (`graph`). */
const mapPath = (caseId = CASE): string => `${PATH}?case=${encodeURIComponent(caseId)}&graph=now`;
const itemsOf = (viewId: string): string[] => (VIEWS.find((v) => v.id === viewId) as View).items;
const calls = (c: CaseMapConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const dataBlockOf = (html: string): string => /<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
const TABLE = "case-map-places";
/** The rows of the table the element `id` holds (0.7.5 batch 6, slice M5: the pack's table takes no id, so a wrapper carries it). */
function tableRows(html: string): string[][] {
  const table = new RegExp(`id="${TABLE}"[^>]*>\\s*<table\\b[^>]*>([\\s\\S]*?)</table>`).exec(strip(html))?.[1];
  if (table === undefined) return [];
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => unescape(textOf(cell[1] as string))));
}

interface PlaceData {
  name: string;
  type: string;
  where: string;
  lat: number;
  lng: number;
  colour: string;
}
interface Data {
  page: string;
  basemap: string | null;
  worker: string;
  places: PlaceData[];
  words: Record<string, string>;
}
const dataOf = (html: string): Data => JSON.parse(dataBlockOf(html)) as Data;

/** The twelve places Alex may see in `v-depots`, in the route's order: name, type and where. */
/** The twelve places Alex may see, in the order the members route sends their items: sorted by id (C-0154, Q3: the case's own map reads
 * the working set, `working_set_members`, which sorts by id), so `n-depot-10` comes after `n-depot-1`. */
const ALEX_TWELVE: string[][] = [
  ...DEPOT_NAMES.map((name, i): [string, string[]] => [`n-depot-${i + 1}`, [name, "Location", positionWords(51.5072 + i * 0.01, -0.1276 + i * 0.02)]]),
  ["n-depot-10", ["A Location with no name", "Location", positionWords(51.5072 + 9 * 0.01, -0.1276 + 9 * 0.02)]] as [string, string[]],
  ["n-supplier-1", ["Harbour Packaging Ltd", "Supplier", positionWords(51.5072 + 10 * 0.01, -0.1276 + 10 * 0.02)]] as [string, string[]],
  ["n-supplier-2", ["Ridge Timber Ltd", "Supplier", "51.5300 N, 0.0900 W"]] as [string, string[]],
]
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .map(([, row]) => row);

async function notFoundPage(w: World): Promise<string> {
  return withoutNonce((await getAs(w, NOWHERE)).text);
}

// ------------------------------------------------------------------------------------------------ the cases

describe("the case map page (scenario MP, the case-map rows)", () => {
  it("MP20: a view of 12 located places and 5 not placeable loads the map module alone, with its nonce; the data block holds the 12; the table the same 12", async () => {
    const w = await world();
    const res = await getAs(w, mapPath());
    expect(res.status).toBe(200);
    const nonce = /'nonce-([^']+)'/.exec(String(res.headers["content-security-policy"]))?.[1];
    expect(nonce).toBeDefined();
    const modules = [...res.text.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1] as string).filter((s) => /\ssrc="/.test(s));
    expect(modules).toEqual([` type="module" src="/assets/pages/${MODULE_FILE}" nonce="${nonce}"`]);
    const data = dataOf(res.text);
    // GG5d1 added `centre`: a chosen place's, or null. Batch 7 (piece 2) added `shapes`: the places drawn as their own polygons; batch 7
    // (piece 3) added `respond`: each place's detail by index, for the hover card and the detail beside the map. Batch 7 (piece 4) added
    // `draw`: the drawing module's words, under its part's key (`caseMapParts.ts`; its own test is draw-controls DR2).
    expect(Object.keys(data).sort()).toEqual(["basemap", "centre", "draw", "links", "page", "places", "respond", "shapes", "words", "worker"]);
    expect(data.page).toBe("case-map");
    expect(data.worker).toBe(`/assets/pages/${WORKER_FILE}`);
    expect(data.basemap).toBe(`/v1/map/local-source/${PROVIDER}`);
    expect(data.words).toEqual(MODULE_WORDS);
    expect(data.places.map((p) => [p.name, p.type, p.where])).toEqual(ALEX_TWELVE);
    expect(tableRows(res.text)).toEqual(ALEX_TWELVE);
    // The map region is hidden until the module draws; the table stands below it.
    // B2 FE8: the map region carries the map the person chose (Streets unless they chose another).
    expect(res.text).toMatch(/<div class="case-map" id="case-map" data-basemap="streets" hidden>/);
    expect(mainText(res.text)).toContain(CASE_MAP_WORDS.caption(12));
  });

  it("MP21: with scripts off the table is whole and each place's position is in words; positionWords says north, south, east and west", async () => {
    const w = await world();
    const res = await getAs(w, mapPath());
    const rows = tableRows(res.text);
    expect(rows).toHaveLength(12);
    for (const row of rows) expect(row[2]).toMatch(/^\d{1,2}\.\d{4} [NS], \d{1,3}\.\d{4} [EW]$/);
    // Batch 7 (piece 3): the row header names the place as a link to its own detail, by index (`respond-detail.test.ts`).
    expect(res.text).toMatch(/<th scope="row" class="govuk-table__header"><a href="[^"]*&amp;place=\d+" data-place="\d+">North depot<\/a><\/th>/);
    expect(res.text).toContain("<td class=\"govuk-table__cell\">51.5072 N, 0.1276 W</td>");
    expect(positionWords(51.5072, -0.1276)).toBe("51.5072 N, 0.1276 W");
    expect(positionWords(-33.8688, 151.2093)).toBe("33.8688 S, 151.2093 E");
    expect(positionWords(0, 0)).toBe("0.0000 N, 0.0000 E");
    // The table is the server's: it is in the HTML before any script runs, beside the module's tag.
    expect(res.text.indexOf(`id="${TABLE}"`)).toBeGreaterThan(-1);
  });

  it("MP22: a Person carrying a geometry_ref its type does not declare is not placed; a type that declares one is", async () => {
    const w = await world();
    const res = await getAs(w, mapPath());
    const names = tableRows(res.text).map((r) => r[0]);
    expect(names).not.toContain("Hale, Rowan");
    expect(names).toContain("Harbour Packaging Ltd");
    expect(shared.placeableTypes(ONTOLOGY as never)).toEqual(new Set(["Location", "Supplier"]));
    expect([...shared.locationGeometryRefs(DEPOTS as never, shared.placeableTypes(ONTOLOGY as never)).keys()]).not.toContain("n-person-1");
  });

  it("MP23: a reference that does not resolve, and one the reader may not see, are absent: not in the table, not in the data block, not counted", async () => {
    const w = await world({ graph: itemsOf("v-unresolved") });
    const res = await getAs(w, mapPath());
    expect(tableRows(res.text)).toEqual([["North depot", "Location", "51.5072 N, 0.1276 W"]]);
    expect(dataOf(res.text).places).toHaveLength(1);
    expect(mainText(res.text)).toContain(CASE_MAP_WORDS.caption(1));
    // R68: the case's map lists every item on its graph, placed or not; the lost depot is there as not on the map, and nowhere else.
    expect(dataBlockOf(res.text)).not.toContain("Lost depot");
    expect(tableRows(res.text).map((r) => r[0])).not.toContain("Lost depot");
    // No circle at 0, 0: no place's position is anything but its record's.
    for (const p of dataOf(res.text).places) expect([p.lat, p.lng]).not.toEqual([0, 0]);
  });

  it("MP24: two readers of different clearance each see only what their own reads sent, render after render", async () => {
    const w = await world({ readers: [{}, { clearance: "OFFICIAL" }] });
    for (let round = 0; round < 2; round += 1) {
      const alex = await getAs(w, mapPath(), 0);
      const casey = await getAs(w, mapPath(), 1);
      expect(tableRows(alex.text)).toEqual(ALEX_TWELVE);
      // Casey's view read leaves out the bonded store (its node is above her); her geometries read leaves out the cold store's point.
      const caseyRows = tableRows(casey.text).map((r) => r[0]);
      expect(caseyRows).toHaveLength(10);
      expect(caseyRows).not.toContain("Bonded store");
      expect(caseyRows).not.toContain("Cold store");
      expect(dataOf(casey.text).places).toHaveLength(10);
      expect(mainText(casey.text)).toContain(CASE_MAP_WORDS.caption(10));
    }
    // Each render is the reader's own reads, with the reader's own bearer.
    const tokens = new Set(w.conduit.calls.map((c) => c.headers["authorization"]));
    expect(tokens).toEqual(new Set(w.readers.map((r) => `Bearer ${r.token}`)));
  });

  it("MP25: one render is the case's read, one members read, one ontology read, one providers read and one geometries call with the unique references; any failing read is could not be read", async () => {
    const w = await world();
    await getAs(w, mapPath());
    // The places' five reads (C-0154, Q3: the case's own read and its members in place of a view's); then GG5d1's three, for the place
    // search's gazetteers (MP39 holds them).
    expect(calls(w.conduit).slice(0, 5)).toEqual([`GET /v1/investigations/${CASE}`, `GET /v1/investigations/${CASE}/working-set/members`, "GET /v1/ontology", "GET /v1/map/providers", "POST /v1/analytics/geometries"]);
    // 0.7.5 batch 6: the heat layer's bins and the hotspot cells' histogram, read with the places since A1 (S3; lane a1).
    expect(calls(w.conduit).slice(5, 7)).toEqual(["POST /v1/analytics/geobins", "POST /v1/analytics/histogram"]);
    // P8 (R231): the trail counts the sightings of each of the graph's two vehicles and people, one read each with no window. F04c: then the
    // date strip's one read of the case's events by day.
    expect(calls(w.conduit).slice(7)).toEqual(["GET /v1/me/rights", `GET /v1/investigations/${CASE}/map/gazetteers`, `GET /v1/investigations/${CASE}/datasets`, "POST /v1/analytics/sightings", "POST /v1/analytics/sightings", "POST /v1/analytics/histogram", ...CASE_FRAME_READS]);
    const asked = (JSON.parse(w.conduit.calls[4]?.body ?? "{}") as { geometry_refs: string[] }).geometry_refs;
    expect([...asked].sort()).toEqual(Array.from({ length: 12 }, (_, i) => `g-${i + 1}`).sort());
    expect(new Set(asked).size).toBe(asked.length);
    // No reference, no geometries call.
    const none = await world({ graph: itemsOf("v-none") });
    await getAs(none, mapPath());
    expect(calls(none.conduit).slice(0, 4)).toEqual([`GET /v1/investigations/${CASE}`, `GET /v1/investigations/${CASE}/working-set/members`, "GET /v1/ontology", "GET /v1/map/providers"]);
    expect(calls(none.conduit).filter((c) => c.includes("geometries"))).toEqual([]);
    // Each read failing, or answering what the page cannot read: could not be read (502), no table, no map, no module.
    for (const [key, answer] of [
      ["GET /v1/ontology", { status: 500, body: { detail: "boom" } }],
      ["GET /v1/ontology", { status: 200, body: { entity_types: "none" } }],
      ["POST /v1/analytics/geometries", { status: 500, body: { detail: "boom" } }],
      ["POST /v1/analytics/geometries", { status: 200, body: [{ geometry_ref: "g-never-asked", version: 1, kind: "point", lon: 1, lat: 1, source_crs: null, source_x: null, source_y: null, geometry_wkb: null, handling: {} }] }],
      ["POST /v1/analytics/geometries", { status: 200, body: [{ geometry_ref: "g-1", version: 1, kind: "point", lat: 51 }] }],
      [`GET /v1/investigations/${CASE}/working-set/members`, { status: 500, body: { detail: "boom" } }],
    ] as const) {
      const failing = await world({ answers: { [key]: answer } });
      const res = await getAs(failing, mapPath());
      expect(res.status, key).toBe(502);
      expect(mainText(res.text), key).toContain(CASE_MAP_WORDS.unreadable);
      expect(res.text, key).not.toContain("<table");
      expect(dataBlockOf(res.text), key).not.toContain("places");
      expect(res.text, key).not.toContain(MODULE_FILE);
    }
    // The providers read failing leaves no basemap to draw, and the table whole.
    const noProviders = await world({ answers: { "GET /v1/map/providers": { status: 500, body: { detail: "boom" } } } });
    const res = await getAs(noProviders, mapPath());
    expect(res.status).toBe(200);
    expect(tableRows(res.text)).toEqual(ALEX_TWELVE);
    expect(dataOf(res.text).basemap).toBeNull();
    // The strict reader, on its own: every field the record sends is asked for.
    const record = { geometry_ref: "g-1", version: 1, kind: "point", lon: 1, lat: 2, source_crs: null, source_x: null, source_y: null, geometry_wkb: null, handling: { classification: "OFFICIAL" } };
    expect(readGeometries([record], new Set(["g-1"]))).toHaveLength(1);
    const census = GEOMETRY_CENSUS.GeometryRecord;
    for (const field of [...census.drawn, ...census.checked, ...census.left]) {
      const less: Record<string, unknown> = { ...record };
      delete less[field];
      expect(readGeometries([less], new Set(["g-1"])), field).toBeUndefined();
    }
  });

  it("MP26: a basemap not built is said in the page's own words by the module; the server never reads the local source and never shows its detail", async () => {
    const w = await world({ providers: [{ id: PROVIDER, archive: undefined }] });
    const res = await getAs(w, mapPath());
    expect(res.status).toBe(200);
    expect(tableRows(res.text)).toEqual(ALEX_TWELVE);
    expect(dataOf(res.text).words["basemapNotBuilt"]).toBe(CASE_MAP_WORDS.basemapNotBuilt);
    expect(CASE_MAP_WORDS.basemapNotBuilt).toMatch(/^The map's basemap has not been built\./);
    expect(calls(w.conduit).some((c) => c.includes("local-source"))).toBe(false);
    for (const word of ["basemap not built", "/srv/", "build_local_basemap"]) expect(res.text).not.toContain(word);
    // Through the forwarder the module's ranged read gets the route's 404; the module says the page's words, never its detail.
    const forwarded = await getAs(w, `/v1/map/local-source/${PROVIDER}`).set("Range", "bytes=0-126");
    expect(forwarded.status).toBe(404);
  });

  it("MP27: no located place is the page's sentence, no table, and the map drawn at the basemap's own centre", async () => {
    const w = await world({ graph: itemsOf("v-none") });
    const res = await getAs(w, mapPath());
    expect(res.status).toBe(200);
    expect(mainText(res.text)).toContain(CASE_MAP_WORDS.noPlaces);
    expect(CASE_MAP_WORDS.noPlaces).toBe("Nothing on the case's graph has a map position.");
    expect(res.text).not.toContain(`id="${TABLE}"`);
    expect(dataOf(res.text).places).toEqual([]);
    // The camera: an empty set of places has no bounds, so the module keeps the archive's centre.
    expect(boundsOf([])).toBeUndefined();
    expect(boundsOf([{ lat: 51.5, lng: -0.1 }, { lat: 51.6, lng: -0.3 }])).toEqual([[-0.3, 51.5], [-0.1, 51.6]]);
    const header = Buffer.alloc(127);
    header.writeUInt8(9, 118);
    header.writeInt32LE(Math.round(-1.5 * 1e7), 119);
    header.writeInt32LE(Math.round(52.25 * 1e7), 123);
    expect(archiveCentre(new Uint8Array(header))).toEqual({ lng: -1.5, lat: 52.25, zoom: 9 });
    expect(archiveCentre(new Uint8Array(10))).toBeUndefined();
  });

  it("MP28: the case's graph past the cap is its three options in words, and no map, no table, no module", async () => {
    const w = await world({ cap: 5 });
    const res = await getAs(w, mapPath());
    expect(res.status).toBe(409);
    const text = mainText(res.text);
    expect(text).toContain(SAVED_VIEW_WORDS.tooLarge(17, "nodes", 5));
    for (const option of Object.values(SAVED_VIEW_WORDS.optionWords)) expect(text).toContain(option);
    expect(res.text).not.toContain("<table");
    expect(res.text).not.toContain('id="case-map"');
    expect(res.text).not.toContain(MODULE_FILE);
    // Then, past the cap, the strip's own reads: the scheme and the person's clearance (the owner, 5 December 2026: never the floor).
    expect(calls(w.conduit)).toEqual([`GET /v1/investigations/${CASE}`, `GET /v1/investigations/${CASE}/working-set/members`, "GET /v1/handling-scheme", "GET /v1/me"]);
  });

  it("MP29: every refusal of the case is the 404 page of a path nothing serves, and any view is too (C-0154, Q3); a reader without investigate is told the right, with no map and no table", async () => {
    const w = await world({ readers: [{ cases: [CASE, "c-other", "c-elsewhere"] }] });
    const nowhere = await notFoundPage(w);
    for (const path of [mapPath("c-nolevel"), mapPath("c-elsewhere"), mapPath("c-missing")]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      expect(withoutNonce(res.text), path).toBe(nowhere);
      expect(w.conduit.calls, path).toHaveLength(1);
      for (const word of [NOT_FOUND_CASE.error, NOT_FOUND_VIEW.error]) expect(res.text).not.toContain(word);
    }
    // A view of any kind, one of the reader's or another's, is a path nothing serves (C-0154, Q3), and nothing is asked; so is no case.
    for (const path of [PATH, `${PATH}?view=v-depots`, `${PATH}?case=${CASE}&view=v-depots`, `${PATH}?case=${CASE}&view=v-blake`, `${PATH}?case=${CASE}&view=v-elsewhere`, `${PATH}?case=&graph=now`, `${PATH}?case=..&graph=now`, `${PATH}?case=${CASE}&graph=now&graph=now`, `${PATH}?case=${CASE}%2Fshare&graph=now`]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      expect(withoutNonce(res.text), path).toBe(nowhere);
      expect(w.conduit.calls, path).toEqual([]);
    }
    // R103: the members read asks the right to investigate, and the page names it (REQ-044), never "Page not found".
    const noRight = await world({ readers: [{ rights: [] }] });
    const res = await getAs(noRight, mapPath());
    expect(res.status).toBe(403);
    expect(mainText(res.text)).toContain("You need the right “Investigate” to open the case's map.");
    expect(res.text).not.toContain("<table");
    expect(res.text).not.toContain('id="case-map"');
    expect(res.text).not.toContain("right_required");
    // No session: the sign-in, never a Conduit call.
    const anon = await request(noRight.app).get(mapPath());
    expect([302, 401]).toContain(anon.status);
  });

  it("MP30: each place's colour is the --ch-* token of the ontology's channel for its type; the module's paint names only resolved tokens; names are the Matrix's", async () => {
    const w = await world();
    const data = dataOf((await getAs(w, mapPath())).text);
    const channel = new Map(ONTOLOGY.entity_types.map((t) => [t.name, t.channel]));
    for (const p of data.places) expect(p.colour).toBe(`ch-${channel.get(p.type)}`);
    expect(channelToken("ochre")).toBe("ch-ochre");
    expect(channelToken("not-a-channel")).toBe("text-secondary");
    // The paint (since batch 7, the map's own layers): every colour is a token read from the page's stylesheet, never a value written in
    // the module; each place's icon is drawn in its own colour token; the browser's MP30 reads what was painted.
    const drawing = read(PAGES_DIR, "modules", "map", "case-map.page.ts");
    expect(drawing).toMatch(/drawIcon\(parts\.shape, tokenValue\(parts\.colour\)/);
    expect(read(PAGES_DIR, "modules", "map", "caseMapLayers.ts")).toMatch(/resolve\("border-strong"\)/);
    const tokens = read(CORE, "packages", "design", "tokens.css");
    for (const p of data.places) expect(tokens).toContain(`--${p.colour}:`);
    // The module's source: no colour of its own, no style attribute, no markup as a string, and a CSSOM write only in its helper.
    const source = read(PAGES_DIR, "modules", "map", "case-map.page.ts") + read(PAGES_DIR, "modules", "map", "caseMapLogic.ts") + read(PAGES_DIR, "modules", "map", "caseMapLayers.ts");
    expect(source).not.toMatch(/["'`]#[0-9a-fA-F]{3,8}["'`]|rgba?\(|hsla?\(/);
    expect(source).not.toMatch(/setAttribute\(\s*["']style["']/);
    expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|cssText/);
    const page = read(PAGES_DIR, "modules", "map", "case-map.page.ts");
    // No CSSOM write of its own: the map's size and least height are the stylesheet's (`packages/design/caseMap.css`; glass-shared's
    // CSSOM rule, `setFrameSize.test.ts`).
    expect(page.match(/\.style\./g)).toBeNull();
    expect(page).not.toContain("function setMapHeight");
    // Named as the Matrix names a place: the shared default label, a nameless one as its type.
    expect(data.places.map((p) => p.name)).toContain("A Location with no name");
  });

  it("MP32: no node id and no geometry_ref is in the HTML or the data block", async () => {
    const w = await world();
    const res = await getAs(w, mapPath());
    for (const item of DEPOTS) expect(res.text).not.toContain(item.id);
    for (const g of GEOMETRIES) expect(res.text).not.toMatch(new RegExp(`\\b${g.geometry_ref}\\b`));
    expect(res.text).not.toContain("geometry_ref");
  });

  it("MP33: the plain geometry steps live once, in glass-shared; the one home of them (the React workspace went in 0.7.5 slice D3)", () => {
    for (const name of ["placeableTypes", "geometryRefOf", "locationGeometryRefs", "coordinatesFrom", "polygonCentroid"] as const) {
      expect(typeof (shared as Record<string, unknown>)[name], name).toBe("function");
    }
  });

  it("MP34: the page is the GOV.UK tree's, at /cases/map, once in its route list", async () => {
    const routes = read(PAGES_DIR, "tree-govuk", "routes.yaml").split("\n").filter((line) => line.trim() === "- /cases/map");
    expect(routes).toHaveLength(1);
    const page = PAGES.find((p) => p.path === PATH);
    // GG5d1 added the gazetteers' Add and Remove, its POST.
    expect(page).toMatchObject({ id: "map-and-site-plans", methods: ["GET", "POST"], trees: ["govuk"] });
  });
});
