/**
 * Layers switched in place (0.7.5 batch 7, piece 3, part 5; R31; the sketch's Layers tab: "Each switch changes the map at once. Nothing
 * reloads."). The switches are the pack's checkboxes component, inside the map region (which shows only with scripts on, so a switch is
 * never offered that does nothing), one for each layer the map has: places, links between places (only when a link is drawn), the
 * places' own shapes (only when one has a shape), buildings, names, and the heat layer (only when the page has it). The module changes
 * the map at once (`modules/map/caseMapRespond.ts`); the browser's `case-map-respond.spec.ts` RS7 proves that by keyboard.
 *
 * Which test fails if it is broken (rule 12):
 *  - no switches, switches outside the panel's script-only part (PV-MAP item 5), or not the pack's component                               -> RL1
 *  - a switch offered for a layer the map does not have (links, shapes, heat)                               -> RL1, RL2
 *  - the heat switch missing once the page has the heat layer                                               -> RL2
 *  - the page not saying what is shown                                                                      -> RL1
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { LAYER_WORDS, RESPOND_WORDS } from "../../server/views/batch7RespondWords.js";
import { switchReads } from "../support/analyticsSeam.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { MAP, mapWorld, prisonWorld } from "./support/mapWorld.js";

afterEach(async () => {
  switchReads({});
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const switches = (d: Document): { value: string; label: string; checked: boolean }[] =>
  // PV-MAP item 5: in the map's side panel, in its script-only part (`#case-map-side`, hidden until the module shows the map).
  Array.from(d.querySelectorAll<HTMLInputElement>('#case-map-panel #case-map-side input[type="checkbox"][name="layer"]')).map((i) => ({
    value: i.value,
    label: text(d.querySelector(`label[for="${i.id}"]`)),
    checked: i.checked,
  }));

describe("layers switched in place (batch 7, piece 3)", () => {
  it("RL1: inside the map region, one switch for each layer the map has, all on, and the page says what is shown", async () => {
    // The heat layer's switch is RL2's; here it is off through the seam, so the list is the drawn layers alone.
    switchReads({ heat: false });
    const page = await openPage(MAP, { recording: prisonWorld() });
    await checkPage(page);
    const d = doc(page.html);
    // Offered only with a script: with scripts off a switch would do nothing.
    expect(d.getElementById("case-map-side")?.hasAttribute("hidden")).toBe(true);
    expect(switches(d)).toEqual([
      { value: "places", label: LAYER_WORDS.places, checked: true },
      { value: "links", label: LAYER_WORDS.links, checked: true },
      { value: "shapes", label: LAYER_WORDS.shapes, checked: true },
      { value: "buildings", label: LAYER_WORDS.buildings, checked: true },
      { value: "names", label: LAYER_WORDS.names, checked: true },
    ]);
    // The pack's checkboxes component: a fieldset with its legend and hint.
    const fieldset = d.querySelector("#case-map-side fieldset");
    expect(text(fieldset?.querySelector("legend"))).toBe(RESPOND_WORDS.layersLegend);
    expect(text(fieldset)).toContain(RESPOND_WORDS.layersHint);
    expect(text(d.getElementById("case-map-layers-shown"))).toBe(RESPOND_WORDS.shown([LAYER_WORDS.places, LAYER_WORDS.links, LAYER_WORDS.shapes, LAYER_WORDS.buildings, LAYER_WORDS.names]));
    expect(d.getElementById("case-map-layers-shown")?.getAttribute("aria-live")).toBe("polite");
  }, 30_000);

  it("RL2: with no link or shape drawn, no switch for them; with the heat layer (on since A1), a switch for it", async () => {
    switchReads({ heat: false });
    const plain = doc((await openPage(MAP, { recording: mapWorld() })).html);
    expect(switches(plain).map((s) => s.value)).toEqual(["places", "buildings", "names"]);
    switchReads({});
    const heat = doc((await openPage(MAP, { recording: recording("map-depots-heat") })).html);
    expect(switches(heat).map((s) => s.value)).toEqual(["places", "buildings", "names", "heat"]);
    expect(switches(heat).find((s) => s.value === "heat")?.label).toBe(LAYER_WORDS.heat);
  }, 30_000);
});
