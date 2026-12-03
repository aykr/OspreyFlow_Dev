/**
 * The case map module draws a drawn boundary (0.7.5 batch 6, slice M4, its scripts-on half): the data block's ring as one GeoJSON line,
 * coloured from a design token. The drawn pixels need a browser with WebGL 2, which this batch's proof does not run.
 *
 * Which test fails if it is broken (rule 12):
 *  - a ring in the data block not drawn, or one drawn when there is none        -> BL1, BL2
 *  - the line's colour not a design token                                      -> BL1
 *  - the module not adding the line to the map's style                         -> BL3
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { BOUNDARY_LAYER_ID, BOUNDARY_SOURCE_ID, boundaryStyle } from "../../modules/map/boundaryLayer.js";

const token = (name: string): string => (name === "border-strong" ? "#1d1d1b" : "");

describe("the case map module's boundary (slice M4, scripts on)", () => {
  it("BL1: the ring is one line, its colour the border-strong token", () => {
    const ring: [number, number][] = [[-1.142, 51.42], [-1.142, 51.44], [-1.13, 51.44], [-1.142, 51.42]];
    const style = boundaryStyle(ring, token);
    const source = style?.source as { type: string; data: { geometry: { type: string; coordinates: number[][] } } };
    expect(source.type).toBe("geojson");
    expect(source.data.geometry).toEqual({ type: "LineString", coordinates: ring });
    expect(style?.layer).toMatchObject({ id: BOUNDARY_LAYER_ID, type: "line", source: BOUNDARY_SOURCE_ID, paint: { "line-color": "#1d1d1b" } });
  });

  it("BL2: no ring, or one of fewer than four points (three corners closed), draws nothing", () => {
    expect(boundaryStyle(undefined, token)).toBeUndefined();
    expect(boundaryStyle([[-1, 51], [-1.1, 51], [-1, 51]], token)).toBeUndefined();
  });

  it("BL3: the module adds the boundary to the map's style when the page has one", () => {
    const module = readFileSync(new URL("../../modules/map/case-map.page.ts", import.meta.url), "utf8");
    expect(module).toMatch(/boundaryStyle\(data\.boundary, tokenValue\)/);
  });
});
