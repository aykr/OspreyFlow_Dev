/**
 * The case map's basemap, restyled (0.7.5 batch 7, piece 1; R31; `MAP_AND_TRAIL_BRIEF_0.7.5.md` v0.2 §2 piece 1: "names, road hierarchy,
 * parks, water, buildings ... Colours become map tokens in the design-system pack"). Batch 6's basemap drew land, water, one grey road and
 * boundaries: "it looks very bland" (the owner, 3 December, ruling 1). The tiles already carry what is needed: read from the preview's
 * built archive on 3 December (planetiler's OpenMapTiles profile), `place`, `transportation` with its `class`, `transportation_name`,
 * `park`, `landcover`, `water`, `waterway`, `water_name`, and `building` with `render_height` and `render_min_height`.
 *
 * Which test fails if it is broken (rule 12):
 *  - no town, village or road name on the map, or no water name                                             -> BS1
 *  - every road the one width and colour again (no hierarchy), or a main road no wider than a lane           -> BS2
 *  - parks, woods or water not drawn                                                                         -> BS3
 *  - no buildings; buildings not raised by their own height in 3D, or raised when the map is flat            -> BS4
 *  - a colour of the basemap that is not a `--map-*` token, or a map token missing from a theme              -> BS5
 *  - a label, a road or a building that cannot be told from the land under GOV.UK's colours                  -> BS6
 *  - the site plan's map given labels it has no glyphs for                                                   -> BS7
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { BUILDINGS_3D_LAYER, basemapLayers } from "../../modules/map/caseMapLogic.js";
import type { Layer } from "../../modules/map/caseMapLogic.js";

const CORE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const TOKENS = readFileSync(join(CORE, "packages", "design", "tokens.css"), "utf8");

/** Every token the layers ask for, and the layers, with a resolver that answers each token's own name. */
function drawn(labels: boolean): { asked: string[]; layers: Layer[] } {
  const asked: string[] = [];
  const layers = basemapLayers((token) => {
    asked.push(token);
    return `token(${token})`;
  }, { labels });
  return { asked, layers };
}

const of = (layers: Layer[], sourceLayer: string): Layer[] => layers.filter((l) => l["source-layer"] === sourceLayer);
const json = (value: unknown): string => JSON.stringify(value);

/** A token's literal value inside one block of tokens.css: `:root`, `[data-theme="light"]` or `[data-brand="govuk"]`. */
function blockOf(selector: string): string {
  const start = TOKENS.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no block ${selector}`);
  return TOKENS.slice(start, TOKENS.indexOf("}", start));
}
function valueIn(block: string, token: string): string | undefined {
  return new RegExp(`--${token}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1];
}
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

describe("the case map's basemap, restyled (batch 7, piece 1)", () => {
  it("BS1: towns, villages and roads are named on the map, and water too, in the font list's one map font", () => {
    const { layers } = drawn(true);
    const places = of(layers, "place");
    expect(places.length).toBeGreaterThan(0);
    expect(places.every((l) => l.type === "symbol" && json(l.layout?.["text-field"]).includes("name"))).toBe(true);
    // Towns larger than villages and hamlets: the size follows the place's class.
    expect(json(places.map((l) => l.layout?.["text-size"]))).toMatch(/town|city/);
    const roads = of(layers, "transportation_name");
    expect(roads.some((l) => l.type === "symbol" && l.layout?.["symbol-placement"] === "line" && json(l.layout?.["text-field"]).includes("name"))).toBe(true);
    expect(of(layers, "water_name").some((l) => l.type === "symbol")).toBe(true);
    for (const l of layers.filter((x) => x.type === "symbol")) expect(l.layout?.["text-font"]).toEqual(["Noto Sans Regular"]);
  });

  it("BS2: roads are drawn by their class, main roads wider and coloured apart from lanes, each with a casing", () => {
    const { layers } = drawn(false);
    const lines = of(layers, "transportation").filter((l) => l.type === "line");
    // Each road layer names the classes it draws; motorways and trunk roads, A and B roads, and minor roads are apart.
    const classesOf = (l: Layer): string => json(l["filter"]);
    const major = lines.filter((l) => /motorway|trunk|primary/.test(classesOf(l)) && !/minor/.test(classesOf(l)));
    const minor = lines.filter((l) => /minor|service/.test(classesOf(l)) && !/primary/.test(classesOf(l)));
    expect(major.length).toBeGreaterThan(0);
    expect(minor.length).toBeGreaterThan(0);
    // The width at zoom 14 of each layer: `["interpolate", ..., ["zoom"], z, w, ...]`.
    const widthAt14 = (l: Layer): number => {
      const w = l.paint["line-width"];
      if (typeof w === "number") return w;
      const stops = (w as unknown[]).slice(3) as number[];
      let at = stops[1] as number;
      for (let i = 0; i < stops.length; i += 2) if ((stops[i] as number) <= 14) at = stops[i + 1] as number;
      return at;
    };
    const fills = (ls: Layer[]): Layer[] => ls.filter((l) => !/casing/.test(l.id));
    expect(Math.min(...fills(major).map(widthAt14))).toBeGreaterThan(Math.max(...fills(minor).map(widthAt14)));
    expect(json(fills(major).map((l) => l.paint["line-color"]))).not.toBe(json(fills(minor).map((l) => l.paint["line-color"])));
    expect(lines.some((l) => /casing/.test(l.id))).toBe(true);
    // Railways are drawn too, apart from roads.
    expect(lines.some((l) => classesOf(l).includes("rail"))).toBe(true);
  });

  it("BS3: parks, woods and grass, and water (areas and rivers) are drawn", () => {
    const { layers } = drawn(false);
    expect(of(layers, "park").some((l) => l.type === "fill")).toBe(true);
    expect(of(layers, "landcover").some((l) => l.type === "fill" && /wood|grass/.test(json(l["filter"])))).toBe(true);
    expect(of(layers, "water").some((l) => l.type === "fill")).toBe(true);
    expect(of(layers, "waterway").some((l) => l.type === "line")).toBe(true);
  });

  it("BS4: buildings are drawn flat, and raised by their own height (render_height from render_min_height) only when the map is in 3D", () => {
    const { layers } = drawn(false);
    const buildings = of(layers, "building");
    const flat = buildings.find((l) => l.type === "fill");
    const raised = buildings.find((l) => l.type === "fill-extrusion");
    expect(flat).toBeDefined();
    expect(raised?.id).toBe(BUILDINGS_3D_LAYER);
    expect(json(raised?.paint["fill-extrusion-height"])).toContain("render_height");
    expect(json(raised?.paint["fill-extrusion-base"])).toContain("render_min_height");
    // Flat until the person asks for 3D.
    expect(raised?.layout?.["visibility"]).toBe("none");
  });

  it("BS5: every colour the basemap draws is a --map-* token, and each map token is defined in the dark, light and GOV.UK blocks", () => {
    const { asked, layers } = drawn(true);
    expect(asked.length).toBeGreaterThan(0);
    for (const token of asked) expect(token).toMatch(/^map-/);
    // No literal colour in any layer: everything painted is what the resolver gave back.
    expect(json(layers)).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\(/);
    for (const selector of [":root", '[data-theme="light"]', '[data-brand="govuk"]']) {
      const block = blockOf(selector);
      for (const token of new Set(asked)) expect(valueIn(block, token), `${token} in ${selector}`).toBeDefined();
    }
  });

  it("BS6: under GOV.UK's colours, labels read against their halo and the land (4.5:1), and roads, water, parks and buildings stand apart from the land", () => {
    const block = blockOf('[data-brand="govuk"]');
    const v = (t: string): string => valueIn(block, t) as string;
    expect(ratio(v("map-label"), v("map-label-halo"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(v("map-label"), v("map-land"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(v("map-label-water"), v("map-label-halo"))).toBeGreaterThanOrEqual(4.5);
    for (const t of ["map-water", "map-park", "map-building", "map-road-major-casing", "map-road-casing"]) {
      expect(v(t), t).not.toBe(v("map-land"));
      expect(ratio(v(t), v("map-land")), t).toBeGreaterThan(1.15);
    }
  });

  it("BS7: without glyphs (the site plan's map) the basemap holds no label, so the map asks for no font it cannot have", () => {
    const { layers } = drawn(false);
    expect(layers.some((l) => l.type === "symbol")).toBe(false);
    // The background is still the first layer: the site plan draws it alone when there is no basemap.
    expect(layers[0]?.type).toBe("background");
  });
});
