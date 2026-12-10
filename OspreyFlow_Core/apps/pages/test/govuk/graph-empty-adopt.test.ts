/**
 * P4 (R223 7b): the empty graph's list is drawn by the server outside the canvas region, so it is there with scripts off (R201); with
 * scripts the module takes it into the stage, the canvas's own box, as its first part, where the stylesheet sets it at the canvas's top left
 * and caps it to the canvas, so it cannot run past the canvas onto the timeline. Which test fails if that is broken (rule 12): the
 * list left where the server drew it, or put anywhere but first (the keyboard's order: the list, the zoom, the legend, the canvas) -> AD1,
 * and a list lost when there is no stage, or taken twice                                                                      -> AD2.
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { adoptEmptyState } from "../../modules/graph/liveEmptyState.js";

const page = (): Document =>
  new JSDOM(`<main><div id="live-graph-empty"><p>Nothing</p></div><div id="live-graph" hidden><div id="live-graph-stage"><div class="live-graph__zoom"></div><section id="live-graph-legend"></section></div></div></main>`).window.document;

describe("the empty list is taken into the stage (P4)", () => {
  it("AD1: first in the stage, before the zoom and the legend", () => {
    const d = page();
    const empty = d.getElementById("live-graph-empty") as HTMLElement;
    adoptEmptyState(empty, d.getElementById("live-graph-stage"));
    const stage = d.getElementById("live-graph-stage") as HTMLElement;
    expect(empty.parentElement).toBe(stage);
    expect(stage.firstElementChild).toBe(empty);
    expect(Array.from(stage.children).map((c) => c.id || c.className)).toEqual(["live-graph-empty", "live-graph__zoom", "live-graph-legend"]);
  });

  it("AD2: with no stage the list stays where the server drew it; taken twice it is still one, first", () => {
    const d = page();
    const empty = d.getElementById("live-graph-empty") as HTMLElement;
    adoptEmptyState(empty, null);
    expect(empty.parentElement?.tagName).toBe("MAIN");
    adoptEmptyState(null, d.getElementById("live-graph-stage"));
    const stage = d.getElementById("live-graph-stage") as HTMLElement;
    adoptEmptyState(empty, stage);
    adoptEmptyState(empty, stage);
    expect(stage.querySelectorAll("#live-graph-empty")).toHaveLength(1);
    expect(stage.firstElementChild).toBe(empty);
  });
});
