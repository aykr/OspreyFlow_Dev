/**
 * Drawing a boundary on the case map (0.7.5 batch 6, slice M4; GG5d2's boundary, which was split off and never built; REQ-066 "'Draw
 * boundary' is a prominent, labelled button"; REQ-023 "After a boundary is drawn, the count of points and the actions on them are
 * prominent"; `spec/02` §3.5: "a drawn or selected boundary is a spatial filter like any other"). Run with the kit against answers
 * recorded from the case map's fixture Conduit (`test/recorded/map-depots.json`, with the heat layer's and hotspot cells' answers since
 * A1: `map-depots-heat.json`): twelve depots in a ring.
 *
 * The boundary is drawn by a form of points, so it works by keyboard and with scripts off alike: one "latitude, longitude" a line, three
 * to 50 of them. Which places it holds is worked out by the page from this render's own places (no Conduit call), so a boundary can
 * never count a place the person may not see.
 *
 * Which test fails if it is broken (rule 12):
 *  - "Draw boundary" missing, not the form's one main button, unlabelled, or below the tables                   -> MB1
 *  - the count of places inside not said, not announced, or not above the map; no actions on them                -> MB2
 *  - a place on the wrong side of the boundary counted (the inside test)                                           -> MB2
 *  - "Show only these places" not leaving exactly those places in the table and the map; no way back                -> MB3
 *  - a boundary that is not one said with no field message, no summary or no next step, or counted anyway           -> MB4
 *  - "Remove the boundary" keeping it                                                                              -> MB5
 *  - the boundary sending anything to the Conduit                                                                  -> MB6
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                          -> MB1 to MB4
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { BOUNDARY_WORDS } from "../../server/views/batch6MapWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";

afterEach(closeAll);

const MAP = "/cases/map?case=k-depots&view=k-twelve";
/** A box over the ring's east side: Depot A (51.43025, -1.13705), Depot B (51.43325, -1.13866) and Depot L (51.42725, -1.13866) inside;
 * Depot C (-1.14305) and Depot K (-1.14305) just outside. */
const EAST = "51.42, -1.142\n51.44, -1.142\n51.44, -1.13\n51.42, -1.13";

const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const dataOf = (html: string): Record<string, unknown> => JSON.parse(doc(html).getElementById("page-data")?.textContent ?? "{}") as Record<string, unknown>;
const placeRows = (html: string): string[] => Array.from(doc(html).querySelectorAll("#case-map-places tbody tr th")).map((th) => (th.textContent ?? "").trim());
const before = (html: string, first: string, second: string): boolean => {
  const d = doc(html);
  const a = d.querySelector(first);
  const b = d.querySelector(second);
  return a !== null && b !== null && (a.compareDocumentPosition(b) & 4) === 4;
};

describe("drawing a boundary on the case map (slice M4)", () => {
  it("MB1 (REQ-066): 'Draw boundary' is the boundary form's one main button, labelled, with its field labelled and hinted, above the tables", async () => {
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    expect(page.status).toBe(200);
    await checkPage(page);
    const d = doc(page.html);
    const form = d.querySelector("form#case-map-boundary-form");
    expect(form).not.toBeNull();
    const buttons = Array.from(form?.querySelectorAll("button") ?? []);
    expect(buttons.map((b) => (b.textContent ?? "").trim())).toEqual([BOUNDARY_WORDS.draw]);
    // The pack's main button: not the secondary or the warning kind.
    expect(buttons[0]?.className).not.toMatch(/secondary|warning/);
    const field = form?.querySelector("textarea[name='boundary']");
    expect(field).not.toBeNull();
    expect(d.querySelector(`label[for='${field?.id ?? ""}']`)?.textContent ?? "").toContain(BOUNDARY_WORDS.label);
    expect(field?.getAttribute("aria-describedby") ?? "").not.toBe("");
    // Prominent: it comes straight after the map, before the places and the hotspot cells.
    expect(before(page.html, "#case-map", "form#case-map-boundary-form")).toBe(true);
    expect(before(page.html, "form#case-map-boundary-form", "#places-heading")).toBe(true);
  }, 30_000);

  it("MB2 (REQ-023): after a boundary is drawn, the count of places inside is said as the page arrives, above the map, with the actions on them", async () => {
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    const drawn = await submit(page, { button: BOUNDARY_WORDS.draw }, { boundary: EAST });
    expect(drawn.status).toBe(200);
    await checkPage(drawn);
    const said = BOUNDARY_WORDS.inside(3, 12);
    expect(announced(drawn.html)).toContain(said);
    // PV-MAP item 5: in the map's side panel, beside the map, above the boundary's form.
    expect(doc(drawn.html).querySelector("#case-map-panel #case-map-inside")).not.toBeNull();
    expect(before(drawn.html, "#case-map-inside", "form#case-map-boundary-form")).toBe(true);
    // The count is the block's heading, and the places inside are named.
    expect(doc(drawn.html).querySelector("#case-map-inside h2")?.textContent ?? "").toContain(said);
    for (const name of ["Depot A", "Depot B", "Depot L"]) expect(doc(drawn.html).querySelector("#case-map-inside")?.textContent ?? "").toContain(name);
    for (const name of ["Depot C", "Depot K"]) expect(doc(drawn.html).querySelector("#case-map-inside")?.textContent ?? "").not.toContain(name);
    // The actions on them, as buttons in the block.
    const actions = Array.from(doc(drawn.html).querySelectorAll("#case-map-inside a")).map((a) => (a.textContent ?? "").trim());
    expect(actions).toEqual(expect.arrayContaining([BOUNDARY_WORDS.showInside, BOUNDARY_WORDS.remove]));
    // The module is given the boundary to draw, as longitude and latitude pairs, closed.
    expect(dataOf(drawn.html)["boundary"]).toEqual([[-1.142, 51.42], [-1.142, 51.44], [-1.13, 51.44], [-1.13, 51.42], [-1.142, 51.42]]);
    // The field keeps what was typed, to change it.
    expect(doc(drawn.html).querySelector("textarea[name='boundary']")?.textContent ?? "").toContain("51.44, -1.13");
  }, 30_000);

  it("MB3: 'Show only these places' leaves exactly the places inside in the table and on the map, and offers every place again", async () => {
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    const drawn = await submit(page, { button: BOUNDARY_WORDS.draw }, { boundary: EAST });
    const only = await follow(drawn, BOUNDARY_WORDS.showInside);
    expect(only.status).toBe(200);
    await checkPage(only);
    expect(placeRows(only.html)).toEqual(["Depot A", "Depot B", "Depot L"]);
    expect((dataOf(only.html)["places"] as { name: string }[]).map((p) => p.name)).toEqual(["Depot A", "Depot B", "Depot L"]);
    expect(mainText(only.html)).toContain(BOUNDARY_WORDS.showingInside(3, 12));
    const every = await follow(only, BOUNDARY_WORDS.showAll);
    expect(placeRows(every.html)).toHaveLength(12);
    expect(mainText(every.html)).toContain(BOUNDARY_WORDS.inside(3, 12));
  }, 30_000);

  it("MB4: a boundary that is not one is said at its field and in a summary, with what to do; nothing is counted and the map stays whole", async () => {
    const cases: [string, string][] = [
      ["51.42, -1.142\n51.44, -1.142", BOUNDARY_WORDS.tooFew],
      ["51.42, -1.142\nnorth, west\n51.44, -1.13", BOUNDARY_WORDS.notAPoint(2)],
      ["95, -1.142\n51.44, -1.142\n51.44, -1.13", BOUNDARY_WORDS.notAPoint(1)],
      [Array.from({ length: 51 }, (_, i) => `51.4, ${(-1.1 - i / 1000).toFixed(3)}`).join("\n"), BOUNDARY_WORDS.tooMany],
      ["", BOUNDARY_WORDS.empty],
    ];
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    for (const [typed, problem] of cases) {
      const drawn = await submit(page, { button: BOUNDARY_WORDS.draw }, { boundary: typed });
      expect(drawn.status, typed).toBe(200);
      await checkPage(drawn);
      const summary = doc(drawn.html).querySelector(".govuk-error-summary, [role='alert']");
      expect(summary?.textContent ?? "", typed).toContain(problem);
      expect(doc(drawn.html).querySelector("#case-map-boundary-error")?.textContent ?? "", typed).toContain(problem);
      expect(doc(drawn.html).querySelector("#case-map-inside"), typed).toBeNull();
      expect(placeRows(drawn.html), typed).toHaveLength(12);
    }
  }, 60_000);

  it("MB5: 'Remove the boundary' goes back to the map with no boundary", async () => {
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    const drawn = await submit(page, { button: BOUNDARY_WORDS.draw }, { boundary: EAST });
    const removed = await follow(drawn, BOUNDARY_WORDS.remove);
    expect(removed.url).toBe(MAP);
    expect(doc(removed.html).querySelector("#case-map-inside")).toBeNull();
  }, 30_000);

  it("MB6: drawing a boundary asks the Conduit nothing more than the map does", async () => {
    const plain = await openPage(MAP, { recording: "map-depots-heat" });
    const plainCalls = [...plain.calls];
    const drawn = await openPage(`${MAP}&boundary=${encodeURIComponent(EAST)}`, { recording: "map-depots-heat" });
    expect(drawn.calls).toEqual(plainCalls);
  }, 30_000);
});
