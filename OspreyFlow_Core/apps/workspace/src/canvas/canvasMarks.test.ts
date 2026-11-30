// @vitest-environment jsdom
// The canvas's own marks (`canvasMarks.ts`, WS4a), without a browser: what the budget gate, the comparison and the
// specs wait for and find the layers by. The renderer here is only what the marks read of Sigma 4's: its stage and its
// pointer layer, by the two methods Sigma 4 has for them, and its events, on Node's `EventEmitter`, which Sigma's own
// emitter extends. The canvas's own two layers are named as their modules name them, by the id each is made with
// (`communityLinkLayer.ts`, `linkLabelLayer.ts`: slice WS4b).
import { EventEmitter } from "node:events";

import type Sigma from "sigma";
import { describe, expect, it } from "vitest";

import { CANVAS_LAYER, CANVAS_STATE, markLayers, markRenderer } from "./canvasMarks";

class Renderer extends EventEmitter {
  readonly stage = document.createElement("canvas");
  readonly mouse = document.createElement("div");

  getStageCanvas() {
    return this.stage;
  }

  getMouseLayer() {
    return this.mouse;
  }
}

function mounted() {
  const element = document.createElement("div");
  const renderer = new Renderer();
  const takeDown = markRenderer(element, renderer as unknown as Sigma);
  return { element, renderer, takeDown, state: () => element.getAttribute(CANVAS_STATE) };
}

describe("the canvas's marks", () => {
  it("names every layer the renderer draws on", () => {
    const { renderer } = mounted();
    expect([renderer.stage, renderer.mouse].map((layer) => layer.getAttribute(CANVAS_LAYER))).toEqual(["stage", "pointer"]);
    const added = { communityLinks: document.createElement("canvas"), linkLabels: document.createElement("canvas") };
    markLayers(renderer as unknown as Sigma, added);
    expect(Object.values(added).map((layer) => layer.getAttribute(CANVAS_LAYER))).toEqual([
      "community-links",
      "link-labels",
    ]);
  });

  it("says mounted at once, and drawn only once the renderer has finished a frame", () => {
    const { renderer, state } = mounted();
    expect(state()).toBe("mounted");
    renderer.emit("beforeRender");
    expect(state()).toBe("mounted");
    renderer.emit("afterRender");
    expect(state()).toBe("drawn");
    expect(renderer.listenerCount("afterRender"), "it stops listening after the first").toBe(0);
  });

  it("takes the state off when the renderer is taken down", () => {
    const { element, renderer, takeDown } = mounted();
    renderer.emit("afterRender");
    takeDown();
    expect(element.hasAttribute(CANVAS_STATE)).toBe(false);
  });

  it("stays unmarked when a renderer taken down before its frame finishes one afterwards", () => {
    const { element, renderer, takeDown } = mounted();
    takeDown();
    expect(element.hasAttribute(CANVAS_STATE)).toBe(false);
    expect(renderer.listenerCount("afterRender")).toBe(0);
    renderer.emit("afterRender");
    expect(element.hasAttribute(CANVAS_STATE)).toBe(false);
  });
});
