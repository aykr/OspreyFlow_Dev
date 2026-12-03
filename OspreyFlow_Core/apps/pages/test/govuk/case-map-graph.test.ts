/**
 * The graph drawn over the case map, its server half and its rules (slice GG5f; ADR-152 decision 9; `spec/02` §3.5; scenario MP's rows
 * MP77 to MP91, written first), reworked in 0.7.5 batch 7 (piece 2; R29: the map library owns the camera, and places and links are the
 * map's own layers). `tests/glass_trees/test_govuk_case_map_scenario.py` holds the scenario and this file in step; the browser's cases
 * are `keyboard/case-map-camera.spec.ts` (batch 7; `case-map-graph.spec.ts`, Sigma's, is gone).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - Sigma drawing the places again, or the places and links not the map's own layers         -> MP79
 *  - a link with an unlocated end dropped from the table, or handed to the module             -> MP80
 *  - every `@sigma/*` package let in, or the layer refused                                     -> MP83
 *  - the layer at a range, or left out of I20's check                                          -> MP84
 *  - no turn, tilt, 3D or fit offered, or the map's own turning switched off                   -> MP87
 *  - the links table drawn only by the module                                                  -> MP88
 *  - one reader's links in another's page                                                      -> MP89
 *  - a part of a view past the cap drawn                                                       -> MP90
 *  - the keys not said                                                                         -> MP91
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { buildAssets, bundledBy, drawingAllowed, DRAWING_MODULES } from "../../scripts/assets.mjs";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { CASE_MAP_WORDS } from "../../server/views/caseMapWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { caseMapConduit } from "./caseMapConduit.js";
import type { CaseMapConduit, CaseMapConduitOptions, Geometry, MapReader } from "./caseMapConduit.js";
import { markedLink, ringLinks } from "./caseMapGraphWorld.js";
import type { Item } from "./caseMapGraphWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");
const CASE = "c-ring";
const UNIT = "ring-unit";
const PATH = `/cases/map?case=${CASE}&view=v-ring`;
const PROVIDER = "synthetic-local";
const MODULE_FILE = "case-map.page-ABCD1234.js";

const DEPOTS: Item[] = Array.from({ length: 12 }, (_, i): Item => ({ id: `g-depot-${i}`, type: "Location", properties: { name: `Depot ${String.fromCharCode(65 + i)}`, geometry_ref: `g-g-${i}` }, marking: "OFFICIAL" }));
const DRIVER: Item = { id: "g-person-1", type: "Person", properties: { name: "Night driver" }, marking: "OFFICIAL" };
const GEOMETRIES: Geometry[] = DEPOTS.map((_, i) => ({ geometry_ref: `g-g-${i}`, lat: 51.43 + 0.006 * Math.sin((i / 12) * 2 * Math.PI), lon: -1.149 + 0.012 * Math.cos((i / 12) * 2 * Math.PI), marking: "OFFICIAL" }));
const ONTOLOGY = {
  version: 1,
  entity_types: [
    { name: "Person", pole_class: "person", channel: "indigo", shape: "circle", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null },
    { name: "Location", pole_class: "location", channel: "ochre", shape: "pin", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null },
  ],
  edge_types: [],
  storage_aliases: {},
  overlay_revision: 0,
};
const ME = "acct-ring";

let assetsDir = "";
const conduits: CaseMapConduit[] = [];
beforeAll(() => {
  mkdirSync(join(PAGES_DIR, "node_modules", ".cache"), { recursive: true });
  assetsDir = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "case-map-graph-assets-"));
  writeFileSync(join(assetsDir, MODULE_FILE), "export {};\n");
  writeFileSync(join(assetsDir, "pages-ABCD1234.css"), "\n");
});
afterAll(() => {
  if (assetsDir) rmSync(assetsDir, { recursive: true, force: true });
});
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function world(over: Partial<CaseMapConduitOptions> & { clearance?: string } = {}): Promise<{ app: Express; conduit: CaseMapConduit; cookie: string }> {
  const token = bearer();
  const reader: MapReader = { token, id: ME, unit: UNIT, cases: [CASE], clearance: (over.clearance ?? "OFFICIAL-SENSITIVE") as MapReader["clearance"], rights: ["investigate"] };
  const { clearance: _c, ...rest } = over;
  const conduit = await caseMapConduit({
    readers: [reader],
    cases: [{ id: CASE, owning_unit: UNIT }],
    views: [{ id: "v-ring", case_id: CASE, name: "Ring of depots", created_by: ME, created_at: "2026-11-10T09:30:00Z", shared: false, items: [...DEPOTS, DRIVER].map((i) => i.id), layout: {} }],
    items: [...DEPOTS, DRIVER],
    links: [...ringLinks("g"), markedLink("g")],
    ontology: ONTOLOGY,
    geometries: GEOMETRIES,
    providers: [{ id: PROVIDER, archive: Buffer.alloc(1024) }],
    defaultProvider: PROVIDER,
    ...rest,
  });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: { async signIn() { return { subject: `sub-${ME}`, displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 }; } },
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    assets: { dir: assetsDir, manifest: { "modules/map/case-map.page.ts": MODULE_FILE, "pages.css": "pages-ABCD1234.css" } },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie };
}
const page = async (w: { app: Express; cookie: string }, path = PATH) => request(w.app).get(path).set("Cookie", w.cookie);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const dataOf = (html: string): Record<string, unknown> => JSON.parse(/<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "{}") as Record<string, unknown>;
/** The links table's rows: from, to, the link and whether it is on the map. */
function linkRows(html: string): string[][] {
  const table = /<table\b[^>]*>\s*<caption[^>]*>Links between places<\/caption>([\s\S]*?)<\/table>/.exec(mainOf(html))?.[1] ?? "";
  return [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].slice(1).map((m) => [...(m[1] as string).matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
}

describe("the graph over the case map (scenario MP)", () => {
  it("MP79: (batch 7, R29) the places and links are MapLibre's own layers of the module's GeoJSON sources, not Sigma's nodes", () => {
    const module = read(PAGES_DIR, "modules", "map", "case-map.page.ts");
    expect(module).not.toMatch(/MAP_SIGMA_SETTINGS|from "sigma"|@sigma\/layer-maplibre/);
    expect(module).toMatch(/caseLayers\(tokenValue, data\)/);
    const layers = read(PAGES_DIR, "modules", "map", "caseMapLayers.ts");
    expect(layers).toMatch(/source: PLACES_SOURCE/);
    expect(layers).toMatch(/id: LINKS_LAYER, type: "line"/);
  });

  it("MP80: a link with one end not on the map is listed as such and never handed to the module; the nine are", async () => {
    const w = await world();
    const res = await page(w);
    expect(res.status).toBe(200);
    const rows = linkRows(res.text);
    expect(rows).toHaveLength(11);
    expect(rows.find((r) => r[1] === "Night driver")).toEqual(["Depot A", "Night driver", "Delivered to", "One end has no map position."]);
    expect(rows.filter((r) => r[3] === "Drawn on the map")).toHaveLength(10);
    const links = dataOf(res.text)["links"] as { from: number; to: number }[];
    expect(links).toHaveLength(10);
    expect(links.every((l) => Number.isInteger(l.from) && Number.isInteger(l.to))).toBe(true);
    expect(JSON.stringify(dataOf(res.text))).not.toMatch(/g-depot|g-l-|g-person/);
  });

  it("MP83: the allow-list reads a scoped import's first two segments: the layer is let in to the map module, @sigma/node-image is not", async () => {
    const MAP = DRAWING_MODULES["map"] ?? [];
    const GRAPH = DRAWING_MODULES["graph"] ?? [];
    expect(DRAWING_MODULES["map"]).toEqual(["maplibre-gl", "sigma", "@sigma/layer-maplibre"]);
    expect(drawingAllowed("@sigma/layer-maplibre", MAP)).toBe(true);
    expect(drawingAllowed("@sigma/node-image", MAP)).toBe(false);
    expect(drawingAllowed("sigma/rendering", MAP)).toBe(true);
    expect(drawingAllowed("maplibre-gl", GRAPH)).toBe(false);
    // The layer's own dependency is the layer's: let in when the layer imports it, refused from anywhere else.
    const layerFile = join(PAGES_DIR, "node_modules", "@sigma", "layer-maplibre", "dist", "sigma-layer-maplibre.esm.js");
    expect(bundledBy(layerFile, "@sigma/utils", MAP)).toBe("@sigma/layer-maplibre");
    expect(bundledBy(layerFile, "@sigma/node-image", MAP)).toBeUndefined();
    expect(bundledBy(layerFile, "@sigma/utils", GRAPH)).toBeUndefined();
    expect(bundledBy(join(PAGES_DIR, "modules", "map", "case-map.page.ts"), "@sigma/utils", MAP)).toBeUndefined();
    // The real build, with a planted page entry in a scratch copy of the map module that imports @sigma/node-image: refused in words.
    const scratch = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "map-plant-"));
    try {
      mkdirSync(join(scratch, "modules", "map"), { recursive: true });
      writeFileSync(join(scratch, "modules", "map", "index.ts"), 'export const MAP = 1;\n');
      writeFileSync(join(scratch, "modules", "map", "planted.page.ts"), 'import createNodeImageProgram from "@sigma/node-image";\nexport const planted = createNodeImageProgram;\n');
      await expect(buildAssets({ outDir: join(scratch, "out"), modulesDir: join(scratch, "modules") })).rejects.toThrow(/@sigma\/node-image is imported by .*a drawing library is not bundled/);
      // The layer's own dependency, imported by a page entry itself, is refused the same way.
      writeFileSync(join(scratch, "modules", "map", "planted.page.ts"), 'import { getCameraStateToFitViewportToNodes } from "@sigma/utils";\nexport const planted = getCameraStateToFitViewportToNodes;\n');
      await expect(buildAssets({ outDir: join(scratch, "out"), modulesDir: join(scratch, "modules") })).rejects.toThrow(/@sigma\/utils is imported by .*planted\.page\.ts: a drawing library is not bundled/);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 120_000);

  it("MP84: the page service pins @sigma/layer-maplibre 4.0.1 exactly, and I20's check holds the package", () => {
    // Bundled, never served: pinned beside `sigma` and `maplibre-gl`, in the build's own dependencies.
    const pkg = JSON.parse(read(PAGES_DIR, "package.json")) as { devDependencies: Record<string, string> };
    expect(pkg.devDependencies["@sigma/layer-maplibre"]).toBe("4.0.1");
    expect(pkg.devDependencies["sigma"]).toBe("4.0.6");
    expect(read(CORE, "scripts", "same_drawing_versions_check.mjs")).toContain('"@sigma/layer-maplibre"');
  });

  it("MP87: (batch 7, R29) the map turns and tilts, by its buttons and its own keys, and the page says how", async () => {
    const w = await world();
    const res = await page(w);
    expect(textOf(mainOf(res.text))).toContain(CASE_MAP_WORDS.keys);
    expect(textOf(mainOf(res.text))).not.toContain("stays north up and flat");
    for (const action of ["turn-left", "turn-right", "north-up", "three-d", "fit"]) expect(mainOf(res.text)).toContain('data-action="' + action + '"');
    expect(read(PAGES_DIR, "modules", "map", "case-map.page.ts")).not.toMatch(/disableRotation\(\)|dragRotate\.disable/);
  });

  it("MP88: with scripts off the places table, the links table and a link to the view's Matrix are whole", async () => {
    const w = await world();
    const res = await page(w);
    expect(mainOf(res.text)).toMatch(/<caption[^>]*>Links between places<\/caption>/);
    expect(linkRows(res.text)[0]).toEqual(["Depot A", "Depot B", "Supplies", "Drawn on the map"]);
    expect(mainOf(res.text)).toContain(`href="/cases/views?case=${CASE}&amp;view=v-ring#matrix-heading"`);
    expect(mainOf(res.text)).toMatch(/<caption[^>]*>[^<]*places?[^<]*<\/caption>/i);
  });

  it("MP89: two readers of different clearance each see only the links their own read sent", async () => {
    const high = await world();
    const low = await world({ clearance: "OFFICIAL" });
    const highRows = linkRows((await page(high)).text);
    const lowRows = linkRows((await page(low)).text);
    expect(highRows).toHaveLength(11);
    expect(lowRows).toHaveLength(10);
    expect(lowRows.some((r) => r[0] === "Depot K" && r[1] === "Depot L")).toBe(false);
    expect((dataOf((await page(low)).text)["links"] as unknown[]).length).toBe(9);
  });

  it("MP90: a view past the cap draws no map, places or links", async () => {
    const w = await world({ cap: 3 });
    const res = await page(w);
    expect(res.status).toBe(409);
    expect(mainOf(res.text)).not.toMatch(/Links between places|id="map"/);
    expect(dataOf(res.text)["links"]).toBeUndefined();
  });

  it("MP91: the page says how the keyboard moves from one place to the next on the map", async () => {
    const w = await world();
    const res = await page(w);
    expect(textOf(mainOf(res.text))).toContain(CASE_MAP_WORDS.keys);
    expect(read(PAGES_DIR, "modules", "map", "case-map.page.ts")).toMatch(/event\.key === "\]"/);
  });
});
