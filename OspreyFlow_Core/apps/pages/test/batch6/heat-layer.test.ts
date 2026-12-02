/**
 * The case map module's heat layer (0.7.5 batch 6, slice M3, its scripts-on half): the data block's heat cells become one GeoJSON source
 * and one MapLibre heatmap layer, coloured from the design system's sequential ramp (`--seq-*`, `packages/design/tokens.css`), each
 * cell weighted by its share of the densest. A plain function of the data block and the page's tokens, so it is tested here; the drawn
 * pixels need a browser and WebGL 2, which this batch's proof does not run (see the batch report).
 *
 * Which test fails if it is broken (rule 12):
 *  - no heat cells drawn when the data block has them, or a layer drawn when it has none         -> HL1, HL2
 *  - a colour that is not a design token                                                       -> HL1
 *  - the weight not each cell's share of the densest (one cell drowning out the rest)            -> HL1
 *  - the style without the heat when the page has it (`styleOf` not adding it)                  -> HL3
 */
import { describe, expect, it } from "vitest";

import { HEAT_LAYER_ID, HEAT_SOURCE_ID, heatStyle } from "../../modules/map/heatLayer.js";

const TOKENS: Record<string, string> = { "seq-1": "#cfebec", "seq-2": "#a0ced0", "seq-3": "#6eaeb2", "seq-4": "#358f94", "seq-5": "#007177", "seq-6": "#00535b" };
const token = (name: string): string => TOKENS[name] ?? "";

describe("the case map's heat layer (slice M3, scripts on)", () => {
  it("HL1: the cells are one source of points weighted by their share of the densest, and one heatmap layer coloured from the --seq-* tokens", () => {
    const style = heatStyle([{ lat: 51.4, lng: -1.1, count: 20 }, { lat: 51.5, lng: -1.2, count: 5 }], token);
    expect(style).toBeDefined();
    const source = style?.source as { type: string; data: { features: { geometry: { coordinates: number[] }; properties: { weight: number } }[] } };
    expect(source.type).toBe("geojson");
    expect(source.data.features.map((f) => f.geometry.coordinates)).toEqual([[-1.1, 51.4], [-1.2, 51.5]]);
    expect(source.data.features.map((f) => f.properties.weight)).toEqual([1, 0.25]);
    const layer = style?.layer as { id: string; type: string; source: string; paint: Record<string, unknown> };
    expect(layer).toMatchObject({ id: HEAT_LAYER_ID, type: "heatmap", source: HEAT_SOURCE_ID });
    const colours = JSON.stringify(layer.paint["heatmap-color"]).match(/#[0-9a-f]{6}|rgba?\([^)]*\)/gi) ?? [];
    expect(colours.length).toBeGreaterThan(0);
    for (const colour of colours) expect(Object.values(TOKENS), colour).toContain(colour);
  });

  it("HL2: no cells, or none with a count, draw no layer", () => {
    expect(heatStyle([], token)).toBeUndefined();
    expect(heatStyle(undefined, token)).toBeUndefined();
    expect(heatStyle([{ lat: 1, lng: 1, count: 0 }], token)).toBeUndefined();
  });

  it("HL3: the module adds the heat to the map's style when the page has it", async () => {
    const { readFileSync } = await import("node:fs");
    const module = readFileSync(new URL("../../modules/map/case-map.page.ts", import.meta.url), "utf8");
    expect(module).toMatch(/heatStyle\(data\.heat, tokenValue\)/);
  });
});
