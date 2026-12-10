/**
 * The key, places sized by events, and crowded places grouped (0.7.5 batch 7, piece 3, parts 6 to 8; R31; brief §4: colour is never the
 * only signal). The key names each type on the map with its shape in words; a place's symbol is larger the more events it holds, where
 * the page has a count (today only batch 6's hotspot histogram, read since security fix A1: `readsOn("heat")`), and otherwise every
 * place is one size and the page says why; places close together on the screen are grouped by MapLibre's own clustering on the places
 * source, the group drawn with its count. Run with the kit against batch 6's recorded depots (and its recorded heat answers) and batch
 * 7's prison; `caseLayers` is the same function the module draws with.
 *
 * Which test fails if it is broken (rule 12):
 *  - a type on the map missing from the key, or named without its shape in words                              -> RK1
 *  - the key not saying how links, shapes and groups are drawn                                                 -> RK1
 *  - places sized with no count, or the page not saying they are not sized and why                            -> RK2
 *  - a read asked for the counts with the heat read off (no analytics read but the geometries')                            -> RK2
 *  - with counts, places not sized by them, a place with more events not larger, or no "Larger" line in the key -> RK3
 *  - the counts not each place's own (a node id in the page, a count on the wrong place)                      -> RK3
 *  - the places source not clustered, a group drawn over its places, no count on a group, or `i` lost         -> RK4
 *  - the module building markup as a string, writing a style, or carrying a colour of its own                 -> RK5
 *    (shown red on 3 December with `canvas.style.cursor = ...` planted in the module: "not to match /\.style\./")
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { CLUSTERS_LAYER, CLUSTER_COUNT_LAYER, PLACES_LAYER, PLACES_SOURCE, caseLayers, sizeOf } from "../../modules/map/caseMapLayers.js";
import type { Layer } from "../../modules/map/caseMapLogic.js";
import { RESPOND_WORDS, SHAPE_WORDS } from "../../server/views/batch7RespondWords.js";
import { switchReads } from "../support/analyticsSeam.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { MAP, mapWorld, prisonWorld } from "./support/mapWorld.js";

afterEach(async () => {
  switchReads({});
  await closeAll();
});

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const doc = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const keyLines = (html: string): string[] => Array.from(doc(html).querySelectorAll("#case-map-key li")).map((li) => text(li));
interface Data {
  places: { name: string; type: string; lat: number; lng: number; colour: string; shape: string }[];
  links: { from: number; to: number }[];
  respond?: { places: { events: number | null }[] };
}
const dataOf = (html: string): Data => JSON.parse(doc(html).getElementById("page-data")?.textContent ?? "{}") as Data;
const resolve = (token: string): string => `token(${token})`;
const layer = (layers: Layer[], id: string): Layer | undefined => layers.find((l) => l.id === id);

describe("the key, places sized by events, and crowded places grouped (batch 7, piece 3)", () => {
  it("RK1: the key names each type on the map with its shape in words, and how links, shapes and groups are drawn", async () => {
    const camera = { name: "Camera", pole_class: "location", channel: "rose", shape: "triangle", icon: null, icon_by_value: null, identifiers: [], properties: [{ name: "geometry_ref", type: "string", required: false }], resolution: null };
    const page = await openPage(MAP, {
      recording: prisonWorld({
        types: [camera],
        items: [{ id: "b7-cam-1", type: "Camera", properties: { name: "Gate camera", geometry_ref: "b7-g-cam-1" }, marking: "OFFICIAL" }],
        geometries: [{ geometry_ref: "b7-g-cam-1", lat: 51.4312, lon: -1.1501 }],
      }),
    });
    expect(page.status, page.html.slice(0, 2000)).toBe(200);
    await checkPage(page);
    const lines = keyLines(page.html);
    expect(lines).toContain(RESPOND_WORDS.legendType("Location", SHAPE_WORDS["pin"] as string));
    expect(lines).toContain(RESPOND_WORDS.legendType("Camera", SHAPE_WORDS["triangle"] as string));
    expect(lines).toContain(RESPOND_WORDS.legendLink);
    expect(lines).toContain(RESPOND_WORDS.legendShape);
    expect(lines).toContain(RESPOND_WORDS.legendGroup);
    // Each type once.
    expect(lines.filter((l) => l.startsWith("Location:"))).toHaveLength(1);
    // In the map's side panel's script-only part (PV-MAP item 5), with its heading.
    expect(text(doc(page.html).querySelector("#case-map-panel #case-map-side #case-map-key h2"))).toBe(RESPOND_WORDS.legendHeading);
    // Without links or shapes, the key does not name them.
    const plain = keyLines((await openPage(MAP, { recording: mapWorld() })).html);
    expect(plain).not.toContain(RESPOND_WORDS.legendLink);
    expect(plain).not.toContain(RESPOND_WORDS.legendShape);
  }, 30_000);

  it("RK2: with the heat read off (as before A1), no counts are asked for, every place is one size, and the page says why", async () => {
    switchReads({ heat: false });
    const page = await openPage(MAP, { recording: mapWorld() });
    // The trail's counts of each subject's sightings (R231) are the trail's own read, not the heat layer's.
    expect(page.calls.filter((c) => c.startsWith("POST /v1/analytics/") && c !== "POST /v1/analytics/sightings")).toEqual(["POST /v1/analytics/geometries"]);
    const data = dataOf(page.html);
    expect(data.respond?.places.every((p) => p.events === null)).toBe(true);
    expect(text(doc(page.html).getElementById("case-map-key"))).toContain(RESPOND_WORDS.notSized);
    expect(text(doc(page.html).getElementById("case-map-key"))).not.toContain(RESPOND_WORDS.sizedByEvents);
    const { sources } = caseLayers(resolve, data);
    const sizes = (sources[PLACES_SOURCE] as { data: { features: { properties: { size: number } }[] } }).data.features.map((f) => f.properties.size);
    expect(new Set(sizes)).toEqual(new Set([1]));
  }, 30_000);

  it("RK3: with counts (the default since A1), each place sized by its own events, a larger count larger, and the key says so", async () => {
    const page = await openPage(MAP, { recording: recording("map-depots-heat") });
    expect(page.status).toBe(200);
    await checkPage(page);
    const data = dataOf(page.html);
    // The hotspot table's counts, by place name, are the data block's, by place index.
    const hotspots = new Map(
      Array.from(doc(page.html).querySelectorAll("#case-map-hotspots tbody tr")).map((tr) => [text(tr.querySelector("th")), Number(text(tr.querySelector("td")))]),
    );
    expect(hotspots.size).toBeGreaterThan(1);
    data.places.forEach((p, i) => expect(data.respond?.places[i]?.events, p.name).toBe(hotspots.get(p.name) ?? 0));
    const key = text(doc(page.html).getElementById("case-map-key"));
    expect(key).toContain(RESPOND_WORDS.sizedByEvents);
    expect(key).not.toContain(RESPOND_WORDS.notSized);
    const { sources } = caseLayers(resolve, data);
    const sizes = (sources[PLACES_SOURCE] as { data: { features: { properties: { size: number } }[] } }).data.features.map((f) => f.properties.size);
    const counts = data.respond?.places.map((p) => p.events ?? 0) ?? [];
    const most = counts.indexOf(Math.max(...counts));
    const least = counts.indexOf(Math.min(...counts));
    expect(sizes[most]).toBeGreaterThan(sizes[least] as number);
    expect(sizeOf(null, 10)).toBe(1);
    expect(sizeOf(10, 10)).toBeGreaterThan(sizeOf(1, 10));
    expect(sizeOf(0, 10)).toBe(1);
    // Still no node id in the page.
    expect(page.html).not.toContain("k-depot-");
  }, 30_000);

  it("RK4: the places source is clustered; a group is drawn as a circle with its count; the places layer draws only places not in a group", () => {
    const data = { places: [{ name: "A", type: "Location", lat: 51.43, lng: -1.15, colour: "ch-ochre", shape: "pin" }], links: [] };
    const { sources, layers } = caseLayers(resolve, data);
    const source = sources[PLACES_SOURCE] as { cluster?: boolean; clusterRadius?: number; clusterMaxZoom?: number; data: { features: { properties: Record<string, unknown> }[] } };
    expect(source.cluster).toBe(true);
    expect(source.clusterRadius).toBeGreaterThan(0);
    expect(source.data.features[0]?.properties["i"]).toBe(0);
    expect(JSON.stringify(layer(layers, PLACES_LAYER)?.["filter"])).toContain("point_count");
    const groups = layer(layers, CLUSTERS_LAYER);
    expect(groups?.source).toBe(PLACES_SOURCE);
    expect(JSON.stringify(groups?.["filter"])).toContain("point_count");
    const count = layer(layers, CLUSTER_COUNT_LAYER);
    expect(JSON.stringify(count?.layout?.["text-field"])).toContain("point_count");
    // Drawn on top: groups after the places layer.
    expect(layers.findIndex((l) => l.id === CLUSTERS_LAYER)).toBeGreaterThan(layers.findIndex((l) => l.id === PLACES_LAYER));
  });

  it("RK5: the module builds no markup as a string, writes no style and carries no colour of its own", () => {
    const source = readFileSync(join(PAGES, "modules", "map", "caseMapRespond.ts"), "utf8");
    expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|cssText|setAttribute\(\s*["']style["']/);
    expect(source).not.toMatch(/\.style\./);
    expect(source).not.toMatch(/["'`]#[0-9a-fA-F]{3,8}["'`]|rgba?\(|hsla?\(/);
  });
});
