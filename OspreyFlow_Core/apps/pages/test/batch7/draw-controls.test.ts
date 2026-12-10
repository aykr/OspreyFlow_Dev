/**
 * Drawing a boundary on the case map with the pointer (0.7.5 batch 7, piece 4; R31; the owner's ruling of 3 December, item 4: "The
 * boundary can be drawn on the map with the pointer. The typed form stays."). Run with the kit against batch 6's recorded depots
 * (`support/mapWorld.ts`), and the module's own logic as plain functions. The drawing itself, in a browser, by pointer and by keyboard, is
 * `test/govuk/keyboard/case-map-draw.spec.ts`.
 *
 * Which test fails if it is broken (rule 12):
 *  - the "Draw on the map" button missing, not grey, a submit button, or outside the map region                     -> DR1
 *  - the drawing controls (add at the centre, undo, finish, cancel) missing, not grey, or shown before drawing starts -> DR1
 *  - the drawing group shown with scripts off (its buttons would do nothing)                                       -> DR1
 *  - "Draw boundary" no longer the typed form's one main button, or the typed form gone (MB1 holds it too)          -> DR1
 *  - the module not given its words, or a node id or a reference put in the data block for it                       -> DR2
 *  - the drawing part asking the Conduit anything (a drawn boundary is counted from this render's places: MB6)      -> DR3
 *  - finished corners written in a shape the typed form's reader does not read back to the same corners            -> DL1
 *  - fewer than three different corners taken as a boundary; a repeated corner (a double press) counted twice       -> DL2
 *  - the corners drawn on the map as anything but points joined by a broken line                                     -> DL3
 *  - the module placing a press by its own arithmetic instead of MapLibre's `unproject` (wrong on a turned map)     -> DL4
 *  - a colour literal in the module (MP30), or markup written as a string                                           -> DL4
 *  - a drawn boundary shown only as a line: no light fill, or a fill colour not from a token                        -> DL5
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { BOUNDARY_FILL_LAYER_ID, BOUNDARY_FILL_SOURCE_ID, boundaryFillStyle } from "../../modules/map/boundaryLayer.js";
import { DRAW_LINE_LAYER, DRAW_POINTS_LAYER, cornersText, distinctCount, drawData, drawLayers, said } from "../../modules/map/caseMapDraw.js";
import { readBoundary } from "../../server/views/batch6Boundary.js";
import { BOUNDARY_WORDS } from "../../server/views/batch6MapWords.js";
import { DRAW_MODULE_WORDS, DRAW_WORDS } from "../../server/views/batch7DrawWords.js";
import { mainActions } from "../batch6/support/buttons.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { MAP, mapWorld } from "./support/mapWorld.js";

afterEach(closeAll);

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const doc = (html: string): Document => new JSDOM(html).window.document;
const dataOf = (html: string): Record<string, unknown> => JSON.parse(doc(html).getElementById("page-data")?.textContent ?? "{}") as Record<string, unknown>;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const resolve = (token: string): string => `token(${token})`;

describe("drawing a boundary on the map with the pointer (batch 7, piece 4)", () => {
  it("DR1: 'Draw on the map' is a grey script button in the map region; the drawing controls wait hidden; the typed form keeps its one main button", async () => {
    const page = await openPage(MAP, { recording: mapWorld() });
    expect(page.status).toBe(200);
    await checkPage(page);
    const d = doc(page.html);
    // PV-MAP item 5: in the map's side panel, after the typed form, beside the map rather than inside its region.
    const group = d.querySelector("#case-map-panel #case-map-draw");
    expect(group).not.toBeNull();
    // Hidden until the module has drawn the map and wired the buttons: with scripts off they would do nothing.
    expect(group?.hasAttribute("hidden")).toBe(true);
    const start = Array.from(group?.querySelectorAll("button") ?? []).find((b) => words(b) === DRAW_WORDS.start);
    expect(start?.getAttribute("type")).toBe("button");
    expect(start?.className).toMatch(/secondary/);
    const controls = group?.querySelector("#case-map-draw-controls");
    expect(controls?.hasAttribute("hidden")).toBe(true);
    const named = Array.from(controls?.querySelectorAll("button") ?? []);
    expect(named.map(words)).toEqual([DRAW_WORDS.addCentre, DRAW_WORDS.undo, DRAW_WORDS.finish, DRAW_WORDS.cancel]);
    for (const b of named) {
      expect(b.getAttribute("type"), words(b)).toBe("button");
      expect(b.className, words(b)).toMatch(/secondary/);
    }
    expect(words(controls)).toContain(DRAW_WORDS.hint);
    // The typed form stays, whole, its "Draw boundary" the one main button (REQ-002, MB1).
    const form = d.querySelector("form#case-map-boundary-form");
    expect(Array.from(form?.querySelectorAll("button") ?? []).map(words)).toEqual([BOUNDARY_WORDS.draw]);
    // The page's one main action, read as batch 6's checks read it: batch 8's case bar (its Search) is the frame's, not this page's.
    expect(mainActions(page.html)).toEqual([BOUNDARY_WORDS.draw]);
  }, 30_000);

  it("DR2: the module is given its words under the part's key, and nothing that names an item", async () => {
    const page = await openPage(MAP, { recording: mapWorld() });
    const data = dataOf(page.html);
    expect(data["draw"]).toEqual({ words: DRAW_MODULE_WORDS });
    const block = doc(page.html).getElementById("page-data")?.textContent ?? "";
    expect(block).not.toMatch(/k-depot-|k-g-/);
  }, 30_000);

  it("DR3: the drawing part asks the Conduit nothing (a drawn boundary is sent as the typed form, MB6)", async () => {
    const plain = await openPage(MAP, { recording: "map-depots-heat" });
    const drawn = await openPage(`${MAP}&boundary=${encodeURIComponent("51.42, -1.142\n51.44, -1.142\n51.44, -1.13")}`, { recording: "map-depots-heat" });
    expect(drawn.calls).toEqual([...plain.calls]);
    // The map's own reads (the case's and its working set's since C-0154, Q3), the heat layer's two since A1 among them, and the frame's
    // read of the reader's own case list for the case's name (the owner's answer of 12:21, S2 (ii)), and the trail's counts of each
    // subject's sightings (R231); nothing the drawing part asks.
    expect(plain.calls.filter((c) => c !== "GET /v1/investigations" && c !== "GET /v1/investigations/k-depots" && !/geometries|geobins|histogram|sightings|working-set\/members|ontology|providers|rights|gazetteers|datasets|handling-scheme/.test(c))).toEqual([]);
  }, 30_000);

  it("DL1: finished corners are written 'latitude, longitude' one to a line at 6 decimal places, read back by the typed form's reader unchanged", () => {
    const corners = [
      { lng: -1.1420004, lat: 51.4200001 },
      { lng: -1.142, lat: 51.44 },
      { lng: -1.13, lat: 51.4400009 },
    ];
    const text = cornersText(corners);
    expect(text).toBe("51.420000, -1.142000\n51.440000, -1.142000\n51.440001, -1.130000");
    const read = readBoundary(text);
    expect(read).toEqual({ corners: [{ lat: 51.42, lng: -1.142 }, { lat: 51.44, lng: -1.142 }, { lat: 51.440001, lng: -1.13 }] });
  });

  it("DL2: different corners are counted at the precision written, so a double press's repeat is one corner", () => {
    expect(distinctCount([])).toBe(0);
    expect(distinctCount([{ lng: 1, lat: 2 }, { lng: 1.0000001, lat: 2 }, { lng: 1, lat: 3 }])).toBe(2);
    expect(distinctCount([{ lng: 1, lat: 2 }, { lng: 1, lat: 3 }, { lng: 2, lat: 3 }])).toBe(3);
    expect(said(DRAW_MODULE_WORDS.drawing, 2)).toBe("Press the map to add each corner (2 so far). At least three.");
  });

  it("DL3: the corners are drawn as points joined by a broken line, in the design system's colours", () => {
    const one = drawData([{ lng: 1, lat: 2 }]);
    expect(one.features.map((f) => f.geometry.type)).toEqual(["Point"]);
    const three = drawData([{ lng: 1, lat: 2 }, { lng: 1, lat: 3 }, { lng: 2, lat: 3 }]);
    expect(three.features.map((f) => f.geometry.type)).toEqual(["Point", "Point", "Point", "LineString"]);
    expect(three.features[3]?.geometry).toEqual({ type: "LineString", coordinates: [[1, 2], [1, 3], [2, 3]] });
    const layers = drawLayers(resolve);
    const line = layers.find((l) => l.id === DRAW_LINE_LAYER) as { type: string; paint: Record<string, unknown> };
    expect(line.type).toBe("line");
    expect(Array.isArray(line.paint["line-dasharray"])).toBe(true);
    expect(String(line.paint["line-color"])).toMatch(/^token\(/);
    const points = layers.find((l) => l.id === DRAW_POINTS_LAYER) as { type: string; paint: Record<string, unknown> };
    expect(points.type).toBe("circle");
    expect(String(points.paint["circle-color"])).toMatch(/^token\(/);
  });

  it("DL4: the module places a press with MapLibre's unproject and the centre with getCenter; no colour literal, no markup as a string", () => {
    const source = readFileSync(join(PAGES, "modules", "map", "caseMapDraw.ts"), "utf8");
    expect(source).toMatch(/map\.unproject\(/);
    expect(source).toMatch(/map\.getCenter\(\)/);
    // No arithmetic of its own on the press's pixels (a turned or tilted map would put the corner in the wrong place).
    expect(source).not.toMatch(/\.point\.(x|y)\s*[-+*/]/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(source).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML/);
  });

  it("DL5: a drawn boundary is filled lightly under its outline, the fill a token's colour", () => {
    const ring: [number, number][] = [[-1.142, 51.42], [-1.142, 51.44], [-1.13, 51.44], [-1.142, 51.42]];
    const style = boundaryFillStyle(ring, resolve) as { source: { data: { geometry: unknown } }; layer: { id: string; type: string; source: string; paint: Record<string, unknown> } };
    expect(style.source.data.geometry).toEqual({ type: "Polygon", coordinates: [ring] });
    expect(style.layer).toMatchObject({ id: BOUNDARY_FILL_LAYER_ID, type: "fill", source: BOUNDARY_FILL_SOURCE_ID });
    expect(String(style.layer.paint["fill-color"])).toMatch(/^token\(/);
    const opacity = style.layer.paint["fill-opacity"] as number;
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThanOrEqual(0.25);
    expect(boundaryFillStyle(undefined, resolve)).toBeUndefined();
    // The module adds it under the line, once the map has loaded.
    const module = readFileSync(join(PAGES, "modules", "map", "caseMapDraw.ts"), "utf8");
    expect(module).toMatch(/boundaryFillStyle\(/);
  });
});
