/**
 * The pages server started for the GOV.UK tree against the case map's fixture Conduit (`caseMapConduit.ts`), for the page's browser cases
 * (slice GG5b2; scenario MP20, MP21, MP26, MP27, MP30 and MP31): `case-map.spec.ts`. The real assets are built once to a scratch folder
 * (`buildScratchAssets`), so the map module and its worker are the ones the production build writes; the glyphs are one synthetic range
 * of the one listed fontstack, served by the real glyph route; the basemap is GG6's synthetic archive, read by range through the real
 * forwarder. Synthetic throughout (rule 9): depots and suppliers.
 *
 * The archive covers a small box at zoom 14 alone (`apps/workspace/keyboard/fixtures/map-tiles.pmtiles`), so the places sit inside it.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { caseMapConduit } from "./caseMapConduit.js";
import type { CaseMapConduitOptions, Geometry } from "./caseMapConduit.js";
import type { Item, View } from "./savedViewConduit.js";
import { ARCHIVE_FILE } from "../csp/mapServer.js";
import { FONT, blockGlyphRange } from "../csp/mapModuleServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

const UNIT = "supply-unit";
const ME = "acct-k";
export const CASE = "k-depots";
export const PROVIDER = "synthetic-local";

/** Twelve depots in a ring inside the archive's box, five that are never placed. */
const CENTRE = { lat: 51.43025, lng: -1.14905 };
// Ids zero-padded, so the members route's id order (C-0154, Q3: the case's own map reads its working set, sorted by id) is the ring's order.
const DEPOTS: Item[] = Array.from({ length: 12 }, (_, i): Item => ({ id: `k-depot-${String(i).padStart(2, "0")}`, type: "Location", properties: { name: `Depot ${String.fromCharCode(65 + i)}`, geometry_ref: `k-g-${i}` }, marking: "OFFICIAL" }));
const UNPLACED: Item[] = [
  { id: "k-person-1", type: "Person", properties: { name: "Night driver", geometry_ref: "k-g-0" }, marking: "OFFICIAL" },
  { id: "k-person-2", type: "Person", properties: { name: "Day driver" }, marking: "OFFICIAL" },
  { id: "k-order-1", type: "Order", properties: { name: "Order 2042" }, marking: "OFFICIAL" },
  { id: "k-order-2", type: "Order", properties: { name: "Order 2043" }, marking: "OFFICIAL" },
  { id: "k-district", type: "Location", properties: { name: "Delivery district" }, marking: "OFFICIAL" },
];
/**
 * One sighting each for the two drivers, at the ring's centre (P8; the owner's ruling R231): the trail lists only the vehicles and people
 * with sightings, so without these the panel would offer no trail form, and the specs that walk the page by Tab would lose its fields.
 * A spec that gives its own `sightings` replaces these.
 */
const DRIVERS_SEEN: Record<string, { occurred_at: string; lat: number; lon: number }[]> = {
  "k-person-1": [{ occurred_at: "2026-03-08T07:31:00Z", lat: CENTRE.lat, lon: CENTRE.lng }],
  "k-person-2": [{ occurred_at: "2026-03-08T08:05:00Z", lat: CENTRE.lat, lon: CENTRE.lng }],
};
const GEOMETRIES: Geometry[] = DEPOTS.map((_, i) => ({
  geometry_ref: `k-g-${i}`,
  lat: CENTRE.lat + 0.006 * Math.sin((i / 12) * 2 * Math.PI),
  lon: CENTRE.lng + 0.012 * Math.cos((i / 12) * 2 * Math.PI),
  marking: "OFFICIAL",
}));

const ONTOLOGY = {
  version: 1,
  entity_types: [
    { name: "Person", pole_class: "person", channel: "indigo", shape: "circle", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null },
    { name: "Location", pole_class: "location", channel: "ochre", shape: "pin", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null },
    { name: "Order", pole_class: "event", channel: "moss", shape: "diamond", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null },
  ],
  edge_types: [],
  storage_aliases: {},
  overlay_revision: 0,
};

const VIEWS: View[] = [
  { id: "k-twelve", case_id: CASE, name: "Twelve depots", created_by: ME, created_at: "2026-11-10T09:30:00Z", shared: false, items: [...DEPOTS, ...UNPLACED].map((i) => i.id), layout: {} },
  { id: "k-none", case_id: CASE, name: "People and orders", created_by: ME, created_at: "2026-11-10T09:31:00Z", shared: false, items: UNPLACED.slice(0, 4).map((i) => i.id), layout: {} },
];

// C-0154, Q3 (a): the case's own map. TWELVE is the case's graph holding the twelve depots and the four unplaced items (the fixture's
// default graph, its first view's items); NONE is the same address over a graph of the unplaced alone (`NONE_GRAPH`, given as `graph`).
export const TWELVE_PATH = `/cases/map?case=${CASE}&graph=now`;
export const NONE_PATH = TWELVE_PATH;
export const NONE_GRAPH: string[] = UNPLACED.slice(0, 4).map((i) => i.id);

/** FC4 (C-2237b): depot `i`'s provenance, as `GET …/nodes/k-depot-<i>/provenance` answers it (`ItemProvenance`), keyed by its item id for
 * the conduit's `provenance` option. */
export function depotProvenance(i: number): Record<string, Record<string, unknown>> {
  const label = `Depot ${String.fromCharCode(65 + i)}`;
  return {
    [`k-depot-${String(i).padStart(2, "0")}`]: {
      node: { id: `k-depot-${String(i).padStart(2, "0")}`, label, entity_type: "Location" },
      state: "asserted",
      stays_inferred: false,
      extracted_by: null,
      extraction_confidence: null,
      first_seen: "2026-03-03T00:00:00Z",
      last_confirmed: null,
      drawn: false,
      sources_withheld: false,
      sources_per_item: true,
      facts: [{ name: "name", value: label }],
      loaded: { pipeline: "Depots loader", run_started_at: "2026-03-02T06:00:00Z", run_finished_at: "2026-03-02T06:05:00Z" },
      cluster: null,
      in_this_case: [],
      other_cases: [],
      other_cases_limited: false,
    },
  };
}
export const READY = '#map[data-map-state="ready"]';

export interface CaseMapServer {
  base: string;
  options: CaseMapConduitOptions;
  /** The calls the Conduit saw so far: method, path and the `Range` asked. */
  calls(): { method: string; url: string; range?: string }[];
}

export async function withCaseMap(assets: Assets, run: (server: CaseMapServer) => Promise<void>, over: Partial<CaseMapConduitOptions> = {}): Promise<void> {
  const token = bearer();
  const root = mkdtempSync(join(tmpdir(), "ospreyflow-pages-case-map-"));
  const glyphs = join(root, "fonts");
  mkdirSync(join(glyphs, FONT), { recursive: true });
  writeFileSync(join(glyphs, FONT, "0-255.pbf"), blockGlyphRange(FONT, "0-255"));
  const conduit = await caseMapConduit({
    readers: [{ token, id: ME, unit: UNIT, cases: [CASE], clearance: "OFFICIAL", rights: ["investigate", "run_pipelines"] }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    views: VIEWS,
    items: [...DEPOTS, ...UNPLACED],
    links: [],
    ontology: ONTOLOGY,
    geometries: GEOMETRIES,
    providers: [{ id: PROVIDER, archive: readFileSync(ARCHIVE_FILE) }],
    defaultProvider: PROVIDER,
    sightings: DRIVERS_SEEN,
    ...over,
  });
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
      OSPREY_PAGES_GLYPHS_DIR: glyphs,
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-map", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run({
      base: `http://127.0.0.1:${running.port}`,
      options: conduit.options,
      calls() {
        return conduit.calls
          .filter((c) => c.url.startsWith("/v1/") && !c.url.startsWith("/v1/session-events"))
          .map((c) => ({ method: c.method, url: c.url, ...(typeof c.headers["range"] === "string" ? { range: c.headers["range"] } : {}) }));
      },
    });
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openMap(page: Page, base: string, path = TWELVE_PATH): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}
