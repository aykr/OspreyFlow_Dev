import { describe, expect, it } from "vitest";

import {
  attachLinkLabelLayer,
  drawLinkLabels,
  drawStraightLinkLabel,
  linksToLabel,
  LINK_LABEL_FONT,
  LINK_LABEL_SIZE,
  LINK_LABEL_WEIGHT,
} from "./linkLabelLayer";
import { GLASS_SIGMA_SETTINGS } from "./sigmaSettings";

// A link's label written beside its line as Sigma 3.0.3 wrote it (D281 item 2; slice WS4b-look). The figures below are
// worked by hand from Sigma 3.0.3's `drawStraightEdgeLabel` and `edgeLabelsToDisplayFromNodes`; the browser comparison
// against WS4a's Sigma 3 references is WS4b-look's measurement (`process/lanes/v062/away/WS4b_LOOK_records/`), and the
// layer as the canvas draws it is `keyboard/link-labels.spec.ts`.

/** A 2D context that records what is drawn, with every character 6 px wide. */
function recorder() {
  const calls: unknown[][] = [];
  const context = {
    fillStyle: "",
    font: "",
    measureText: (text: string) => ({ width: [...text].length * 6 }),
    save: () => calls.push(["save"]),
    restore: () => calls.push(["restore"]),
    translate: (x: number, y: number) => calls.push(["translate", x, y]),
    rotate: (angle: number) => calls.push(["rotate", angle]),
    fillText: function (text: string, x: number, y: number) {
      calls.push(["fillText", text, x, y, this.font, this.fillStyle]);
    },
  };
  return { context: context as unknown as CanvasRenderingContext2D, calls };
}

const FONT = `${LINK_LABEL_WEIGHT} ${LINK_LABEL_SIZE}px ${LINK_LABEL_FONT}`;

describe("drawStraightLinkLabel: Sigma 3.0.3's drawStraightEdgeLabel", () => {
  it("writes the label beside the middle of the stretch between the nodes' edges, half the line's size plus its own from it", () => {
    const { context, calls } = recorder();
    drawStraightLinkLabel(context, "Knows", 2, { x: 0, y: 0, size: 5 }, { x: 100, y: 0, size: 5 }, "#eee");
    expect(calls).toEqual([
      ["save"],
      ["translate", 50, 0],
      ["rotate", 0],
      ["fillText", "Knows", -15, 2 / 2 + 14, FONT, "#eee"],
      ["restore"],
    ]);
  });

  it("is in Sigma 3's face, at its size", () => {
    expect([LINK_LABEL_WEIGHT, LINK_LABEL_SIZE, LINK_LABEL_FONT]).toEqual(["normal", 14, "Arial"]);
  });

  it("never writes a label upside down: a link drawn right to left is written left to right", () => {
    const { context, calls } = recorder();
    drawStraightLinkLabel(context, "Knows", 2, { x: 100, y: 0, size: 5 }, { x: 0, y: 0, size: 5 }, "#eee");
    expect(calls.filter((c) => c[0] === "rotate")).toEqual([["rotate", 0]]);
  });

  it("turns with the link", () => {
    const { context, calls } = recorder();
    drawStraightLinkLabel(context, "Owns", 1, { x: 0, y: 0, size: 0 }, { x: 30, y: 40, size: 0 }, "#eee");
    expect(calls.slice(1, 3)).toEqual([
      ["translate", 15, 20],
      ["rotate", Math.acos(0.6)],
    ]);
    const { context: up, calls: upCalls } = recorder();
    drawStraightLinkLabel(up, "Owns", 1, { x: 0, y: 40, size: 0 }, { x: 30, y: 0, size: 0 }, "#eee");
    expect(upCalls[2]).toEqual(["rotate", Math.asin(-0.8)]);
  });

  it("cuts a label longer than the stretch with an ellipsis", () => {
    const { context, calls } = recorder();
    drawStraightLinkLabel(context, "abcdefghijklmnopqrst", 0, { x: 0, y: 0, size: 5 }, { x: 100, y: 0, size: 5 }, "#eee");
    expect(calls.find((c) => c[0] === "fillText")?.slice(1, 3)).toEqual(["abcdefghijklmn…", -45]);
  });

  it("writes nothing when under four characters would be left, the nodes overlap, or there is no label", () => {
    for (const [text, target] of [
      ["Knows", { x: 30, y: 0, size: 5 }],
      ["Knows", { x: 8, y: 0, size: 5 }],
      ["", { x: 100, y: 0, size: 5 }],
    ] as const) {
      const { context, calls } = recorder();
      drawStraightLinkLabel(context, text, 0, { x: 0, y: 0, size: 5 }, target, "#eee");
      expect(calls, `${text} to ${target.x}`).toEqual([]);
    }
  });
});

/** A graph of three nodes in a row: a–b and b–c. */
const graph = {
  forEachEdge(callback: (edge: string, attributes: unknown, source: string, target: string) => void) {
    callback("ab", {}, "a", "b");
    callback("bc", {}, "b", "c");
  },
  extremities: (edge: string) => (edge === "ab" ? ["a", "b"] : ["b", "c"]),
};

describe("linksToLabel: Sigma 3.0.3's edgeLabelsToDisplayFromNodes", () => {
  it("labels the links touching the node under the pointer", () => {
    expect(linksToLabel(graph, "a", new Set())).toEqual(["ab"]);
    expect(linksToLabel(graph, "b", new Set())).toEqual(["ab", "bc"]);
  });

  it("labels a link both of whose nodes have their labels written, and no other", () => {
    expect(linksToLabel(graph, null, new Set(["b", "c"]))).toEqual(["bc"]);
    expect(linksToLabel(graph, null, new Set(["a", "c"]))).toEqual([]);
  });
});

/** A renderer drawing `graph` along a line, each node 5 px across, at the screen's own scale. */
function renderer(over: { hiddenLink?: string; labels?: Record<string, string>; displayed?: string[] } = {}) {
  const nodes: Record<string, { x: number; y: number; size: number; visibility?: string }> = {
    a: { x: 0, y: 0, size: 5 },
    b: { x: 100, y: 0, size: 5 },
    c: { x: 200, y: 0, size: 5 },
  };
  const labels = over.labels ?? { ab: "Knows", bc: "Owns" };
  return {
    getGraph: () => graph,
    getNodeDisplayedLabels: () => new Set(over.displayed ?? []),
    getNodeDisplayData: (key: string) => nodes[key],
    getEdgeDisplayData: (key: string) => ({
      label: labels[key],
      lineSize: 2,
      visibility: key === over.hiddenLink ? "hidden" : "visible",
    }),
    framedGraphToViewport: (at: { x: number; y: number }) => ({ x: at.x, y: at.y }),
    scaleSize: (size: number) => size,
  };
}

const written = (calls: unknown[][]) => calls.filter((c) => c[0] === "fillText").map((c) => c[1]);

describe("drawLinkLabels: Sigma 3.0.3's renderEdgeLabels over Sigma 4's display data", () => {
  it("writes each listed link's label, from the edge reducer's text and size", () => {
    const { context, calls } = recorder();
    drawLinkLabels(context, renderer() as never, "b", "#eee");
    expect(written(calls)).toEqual(["Knows", "Owns"]);
    expect(calls.find((c) => c[0] === "fillText")?.[3]).toBe(2 / 2 + 14);
  });

  it("takes every size through the renderer's scale at the zoom in force, as Sigma 3 passed them", () => {
    // Away from 100% Sigma scales a size on screen (`scaleSize`: by 1/√ratio at the closest zoom, where links are
    // labelled). Here it doubles: node a is 5 and b 10 across, so 10 and 20 on screen, and the link's 2 is 4. The middle
    // of the stretch between their edges is (0 + 10 + 100 − 20) / 2 = 45, and the label is 4 / 2 + 14 = 16 from it.
    const scaled = renderer();
    const nodes: Record<string, { x: number; y: number; size: number }> = { a: { x: 0, y: 0, size: 5 }, b: { x: 100, y: 0, size: 10 } };
    const { context, calls } = recorder();
    drawLinkLabels(
      context,
      { ...scaled, getNodeDisplayData: (key: string) => nodes[key], scaleSize: (size: number) => size * 2 } as never,
      "a",
      "#eee",
    );
    expect(calls.slice(0, 4)).toEqual([["save"], ["translate", 45, 0], ["rotate", 0], ["fillText", "Knows", -15, 16, FONT, "#eee"]]);
  });

  it("writes nothing for a hidden link or a link with no label", () => {
    const { context, calls } = recorder();
    drawLinkLabels(context, renderer({ hiddenLink: "ab", labels: { ab: "Knows", bc: "" } }) as never, "b", "#eee");
    expect(written(calls)).toEqual([]);
  });
});

/** A renderer to attach the layer to: its events, its layers, and what it was asked. */
function host() {
  const listeners = new Map<string, Set<(payload: never) => void>>();
  const killed: string[] = [];
  const element = () => ({ setAttribute: () => {}, clientWidth: 0, clientHeight: 0, width: 0, height: 0, getContext: () => null });
  const sigma = {
    createCanvas: () => element(),
    getStageCanvas: () => element(),
    getMouseLayer: () => element(),
    killLayer: (id: string) => killed.push(id),
    on: (event: string, listener: (payload: never) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
    },
    removeListener: (event: string, listener: (payload: never) => void) => listeners.get(event)?.delete(listener),
    emit: (event: string, payload?: unknown) => listeners.get(event)?.forEach((l) => l(payload as never)),
  };
  return { sigma, listeners, killed };
}

describe("attachLinkLabelLayer", () => {
  it("keeps the node under the pointer from Sigma's events, as Sigma 3 kept its hoveredNode", () => {
    const { sigma } = host();
    const layer = attachLinkLabelLayer(sigma as never, () => "#eee");
    const draw = () => {
      const { context, calls } = recorder();
      layer.drawFor(context, renderer() as never);
      return written(calls);
    };
    expect(draw()).toEqual([]);
    sigma.emit("enterNode", { node: "a" });
    expect(draw()).toEqual(["Knows"]);
    sigma.emit("leaveNode", { node: "a" });
    expect(draw()).toEqual([]);
  });

  it("takes its listeners and its canvas away when the canvas is taken down", () => {
    const { sigma, listeners, killed } = host();
    attachLinkLabelLayer(sigma as never, () => "#eee").detach();
    expect([...listeners.values()].every((set) => set.size === 0)).toBe(true);
    expect(killed).toEqual(["linkLabels"]);
  });
});

it("Sigma 4 writes no link label of its own: the layer writes them, once", () => {
  expect(GLASS_SIGMA_SETTINGS.renderEdgeLabels).toBe(false);
});
