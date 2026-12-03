/**
 * The map library owns the camera (0.7.5 batch 7, piece 2; R29, which reverses the ruling on slice GG5f that the graph layer replaces the
 * map's own markers; R40; the owner, 3 December: "I want the ability to pan, zoom and look at buildings from different perspectives").
 * Places and links are drawn as MapLibre's own layers, from GeoJSON sources the module builds from the data block; a place whose geometry
 * is a polygon is drawn as its shape, raised by its height where one is given (the conductor's site report: `geometries.ts:74-78`
 * reduced a polygon to its centre, `caseMapWords.ts:196-211` drew it as a point); the map turns and tilts, by its buttons and by Shift and
 * the arrows. Run with the kit against batch 6's recorded depots, with an invented prison's wall, wing and yard added
 * (`support/mapWorld.ts`).
 *
 * Which test fails if it is broken (rule 12):
 *  - places not a map layer of their own source, or each type not its own shape (colour the only signal)      -> CM1
 *  - links not a map layer, or a link drawn between the wrong places                                           -> CM1
 *  - a polygon place drawn as a point only; its ring lost; its height not used; raised when flat                -> CM2, CM3
 *  - a height taken from anything but the place's own `height_m`, or a nonsense height drawn                  -> CM3
 *  - a polygon place missing from the table, or not at its centre there                                        -> CM2
 *  - a node id or a reference in the page (rule 7, MP32)                                                       -> CM4
 *  - no turn, tilt, 3D, north-up or fit button; the old "stays north up and flat" sentence still said           -> CM5
 *  - the module still binding Sigma, or turning off the map's own turning and tilting                         -> CM6
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { LINKS_LAYER, PLACES_LAYER, PLACES_SOURCE, SHAPES_3D_LAYER, SHAPES_LAYER, caseLayers, iconId } from "../../modules/map/caseMapLayers.js";
import type { Layer } from "../../modules/map/caseMapLogic.js";
import { CASE_MAP_WORDS } from "../../server/views/caseMapWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { MAP, PRISON, SHAPES, mapWorld, prisonWorld } from "./support/mapWorld.js";

afterEach(closeAll);

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const doc = (html: string): Document => new JSDOM(html).window.document;
interface Data {
  places: { name: string; type: string; lat: number; lng: number; colour: string; shape: string }[];
  links: { from: number; to: number }[];
  shapes?: { place: number; ring: [number, number][]; height: number | null }[];
}
const dataOf = (html: string): Data => JSON.parse(doc(html).getElementById("page-data")?.textContent ?? "{}") as Data;
const resolve = (token: string): string => `token(${token})`;
const layer = (layers: Layer[], id: string): Layer | undefined => layers.find((l) => l.id === id);

describe("the map library owns the camera (batch 7, piece 2)", () => {
  it("CM1: places are a symbol layer of their own GeoJSON source, each type its own shape and colour; links a line layer between the right places", async () => {
    const page = await openPage(MAP, { recording: prisonWorld() });
    expect(page.status).toBe(200);
    const data = dataOf(page.html);
    // The ontology's own shape for the type (Location: a pin).
    expect(new Set(data.places.map((p) => p.shape))).toEqual(new Set(["pin"]));
    const { sources, layers } = caseLayers(resolve, data);
    const places = sources[PLACES_SOURCE] as { type: string; data: { features: { geometry: { coordinates: number[] }; properties: Record<string, unknown> }[] } };
    expect(places.type).toBe("geojson");
    expect(places.data.features).toHaveLength(data.places.length);
    expect(places.data.features[0]?.geometry.coordinates).toEqual([data.places[0]?.lng, data.places[0]?.lat]);
    const symbol = layer(layers, PLACES_LAYER);
    expect(symbol?.type).toBe("symbol");
    expect(JSON.stringify(symbol?.layout?.["icon-image"])).toContain("icon");
    expect(places.data.features[0]?.properties["icon"]).toBe(iconId("pin", data.places[0]?.colour ?? ""));
    // Two types, two shapes: colour is never the only signal.
    expect(iconId("pin", "ch-ochre")).not.toBe(iconId("circle", "ch-ochre"));
    // The one link (wing to yard), drawn between the two places' positions.
    const links = layer(layers, LINKS_LAYER);
    expect(links?.type).toBe("line");
    const wing = data.places.findIndex((p) => p.name === "Wing F");
    const yard = data.places.findIndex((p) => p.name === "Yard 04");
    expect(data.links).toEqual([{ from: wing, to: yard }]);
    const lineSource = sources[links?.source as string] as { data: { features: { geometry: { coordinates: number[][] } }[] } };
    expect(lineSource.data.features[0]?.geometry.coordinates).toEqual([
      [data.places[wing]?.lng, data.places[wing]?.lat],
      [data.places[yard]?.lng, data.places[yard]?.lat],
    ]);
  }, 30_000);

  it("CM2: a polygon place is drawn as its shape, its ring kept, and listed in the table at its centre", async () => {
    const page = await openPage(MAP, { recording: prisonWorld() });
    await checkPage(page);
    const data = dataOf(page.html);
    expect(data.shapes).toHaveLength(3);
    for (const s of SHAPES) {
      const i = data.places.findIndex((p) => p.name === s.item.properties["name"]);
      expect(i).toBeGreaterThanOrEqual(0);
      const shape = data.shapes?.find((x) => x.place === i);
      expect(shape?.ring).toEqual([...s.ring, s.ring[0]]);
      // At its centre: the mean of its corners.
      const lat = s.ring.reduce((a, [, y]) => a + y, 0) / 4;
      expect(data.places[i]?.lat).toBeCloseTo(lat, 9);
    }
    const rows = Array.from(doc(page.html).querySelectorAll("#case-map-places tbody tr th")).map((th) => (th.textContent ?? "").trim());
    expect(rows).toEqual(expect.arrayContaining(["Fenwick Moor Prison", "Wing F", "Yard 04"]));
    const { layers } = caseLayers(resolve, data);
    expect(layer(layers, SHAPES_LAYER)?.type).toBe("fill");
  }, 30_000);

  it("CM3: a shape is raised by its own height_m in 3D only; one with no height, or a nonsense one, stays flat", async () => {
    const odd = { id: "b7-odd", type: "Location", properties: { name: "Odd block", geometry_ref: "b7-g-odd", height_m: -4, height: 30 }, marking: "OFFICIAL" as const };
    const page = await openPage(MAP, { recording: prisonWorld({ items: [odd], geometries: [{ geometry_ref: "b7-g-odd", ring: [[PRISON.lng - 0.002, PRISON.lat - 0.004], [PRISON.lng - 0.001, PRISON.lat - 0.004], [PRISON.lng - 0.001, PRISON.lat - 0.0035]] }] }) });
    const data = dataOf(page.html);
    const heightOf = (name: string): number | null | undefined => data.shapes?.find((s) => data.places[s.place]?.name === name)?.height;
    expect(heightOf("Fenwick Moor Prison")).toBe(5.2);
    expect(heightOf("Wing F")).toBe(11);
    expect(heightOf("Yard 04")).toBeNull();
    expect(heightOf("Odd block")).toBeNull();
    const { layers } = caseLayers(resolve, data);
    const raised = layer(layers, SHAPES_3D_LAYER);
    expect(raised?.type).toBe("fill-extrusion");
    expect(JSON.stringify(raised?.paint["fill-extrusion-height"])).toContain("height");
    expect(raised?.layout?.["visibility"]).toBe("none");
    expect(JSON.stringify(raised?.["filter"])).toContain("height");
  }, 30_000);

  it("CM4: still no node id and no reference in the page or its data block (rule 7)", async () => {
    const page = await openPage(MAP, { recording: prisonWorld() });
    for (const s of SHAPES) {
      expect(page.html).not.toContain(s.item.id);
      expect(page.html).not.toContain(s.item.properties["geometry_ref"] as string);
    }
    expect(page.html).not.toContain("k-depot-0");
  }, 30_000);

  it("CM5: the map offers turn, tilt, 3D, north up and fit as buttons, and says how the keys move, turn and tilt it", async () => {
    const page = await openPage(MAP, { recording: mapWorld() });
    await checkPage(page);
    const d = doc(page.html);
    const names = Array.from(d.querySelectorAll("#case-map button")).map((b) => (b.textContent ?? "").trim());
    for (const name of [CASE_MAP_WORDS.zoomIn, CASE_MAP_WORDS.zoomOut, CASE_MAP_WORDS.turnLeft, CASE_MAP_WORDS.turnRight, CASE_MAP_WORDS.northUp, CASE_MAP_WORDS.threeD, CASE_MAP_WORDS.fit]) {
      expect(names).toContain(name);
    }
    // Every one grey: the page's one main button stays "Draw boundary" (REQ-002).
    for (const b of Array.from(d.querySelectorAll("#case-map button"))) expect(b.className).toMatch(/secondary/);
    const text = (d.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain(CASE_MAP_WORDS.keys);
    expect(text).not.toContain("stays north up and flat");
  }, 30_000);

  it("CM6: the module draws with MapLibre alone, its own turning and tilting left on", () => {
    const source = readFileSync(join(PAGES, "modules", "map", "case-map.page.ts"), "utf8");
    expect(source).not.toMatch(/from "sigma"|@sigma\/layer-maplibre|from "graphology"/);
    expect(source).not.toMatch(/dragRotate\.disable|disableRotation/);
    expect(source).toMatch(/caseLayers\(/);
  });
});
