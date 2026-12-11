/**
 * Slice GG2a: what the budget page's module (`modules/graph/index.ts`) promises about the moments its figures stop at, held
 * on every run of the pages' tests. The perf spec (`test/perf/graph.spec.ts`) has its own target and a browser; this runs the
 * real module, the real graphology and the shared package's real fixture, with the animation frames stepped by hand:
 *
 *   * the readiness signal (the attribute and the mark, where every first-frame figure ends) comes only after a frame drawn
 *     after mount *and* the animation frame that follows it;
 *   * `expand` (the 500-node figure) resolves only after a frame that draws the expansion and the animation frame after it;
 *   * every one of the expansion's links is in the drawn graph, each from a new node to one already there. The module skips a
 *     link whose end is missing without a word, so nothing else would say that a smaller expansion had been timed.
 *
 * It also holds what Sigma is told: the five settings of the workspace canvas's own that add or take away drawing work, in
 * `options.settings`, where Sigma 4 reads them. A setting left out changes what every figure measures, and nothing else says so.
 *
 * Sigma needs WebGL, so a stand-in takes its place, doing only what Sigma 4.0.6 does that these promises rest on (read in its
 * `dist/sigma.esm.js`): the constructor draws at once, before anyone can be listening; a node or link added to the graph
 * schedules a render for the next frame; `scheduleRender` asks for one frame however often it is called; `render` cancels a
 * scheduled one and emits `afterRender` when it has drawn. The real renderer's side is the perf spec's readiness case.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { generateExpansion, generateFixture } from "@ospreyflow/glass-shared";

import { DASHED_BELOW_LINKS, mountGraph, READY_ATTRIBUTE, READY_MARK, READY_VALUE, STROKES, strokeOf } from "../../modules/graph/index.js";

/** What happened, in order: each draw with the size of the graph drawn, each half of the readiness signal, and the options
 * each renderer was made with. */
const seen = vi.hoisted(() => ({ draws: [] as { order: number; size: number }[], signals: [] as string[], options: [] as unknown[] }));

// The picture layer's two imports (slice GG2h1): Sigma's rendering pieces and `@sigma/node-image` reach for WebGL as they load, so
// each is a stand-in that only names what it would make; the module draws with them only when a page asks for pictures (`images`).
// The live graph draws its types' shapes (the 17:08 graph item 2, `d66b304bc`): the module imports each of them.
vi.mock("sigma/rendering", () => ({ sdfCircle: () => "circle", sdfSquare: () => "square", sdfDiamond: () => "diamond", sdfTriangle: () => "triangle", layerFill: () => "fill", layerDashed: (options: unknown) => ({ dashed: options }) }));
vi.mock("@sigma/node-image", () => ({ layerImage: (options: unknown) => ({ image: options }) }));

vi.mock("sigma", async () => {
  const { EventEmitter } = await import("node:events");
  interface Drawable {
    order: number;
    size: number;
    on(event: "nodeAdded" | "edgeAdded", listener: () => void): void;
  }
  class SigmaStandIn extends EventEmitter {
    private renderFrame: number | null = null;
    constructor(
      private readonly graph: Drawable,
      _container: unknown,
      options: unknown,
    ) {
      super();
      seen.options.push(options);
      graph.on("nodeAdded", () => this.scheduleRender());
      graph.on("edgeAdded", () => this.scheduleRender());
      this.render();
    }
    render(): void {
      if (this.renderFrame !== null) cancelAnimationFrame(this.renderFrame);
      this.renderFrame = null;
      seen.draws.push({ order: this.graph.order, size: this.graph.size });
      this.emit("afterRender");
    }
    scheduleRender(): void {
      this.renderFrame ??= requestAnimationFrame(() => this.render());
    }
    /** What Sigma's `scaleSize(1)` is, for the module's strokes (R259): 2 makes a dash's unit a screen pixel, as the live page's graph has it. */
    scaleSize(): number {
      return 2;
    }
    kill(): void {
      this.removeAllListeners();
    }
  }
  return { default: SigmaStandIn };
});

/** The frame callbacks waiting for the next frame, by their handle. */
const waiting = new Map<number, (time: number) => void>();
let handle = 0;

/** Lets every promise that can settle do so. */
function settled(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * One animation frame, as a browser runs it: the callbacks asked for before it began, in the order asked, one that another
 * cancels left out, the promises settled after each; a callback asked for during the frame waits for the next.
 */
async function frame(): Promise<void> {
  for (const id of [...waiting.keys()]) {
    const callback = waiting.get(id);
    if (!callback) continue;
    waiting.delete(id);
    callback(0);
    await settled();
  }
}

/** The container as far as the module touches it. */
function container(): HTMLElement {
  return {
    setAttribute: (name: string, value: string) => void seen.signals.push(`attribute ${name}=${value}`),
    removeAttribute: () => undefined,
  } as unknown as HTMLElement;
}

const READY_SIGNALS = [`mark ${READY_MARK}`, `attribute ${READY_ATTRIBUTE}=${READY_VALUE}`];

beforeEach(() => {
  seen.draws.length = 0;
  seen.signals.length = 0;
  seen.options.length = 0;
  waiting.clear();
  vi.stubGlobal("requestAnimationFrame", (callback: (time: number) => void) => {
    waiting.set(++handle, callback);
    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => void waiting.delete(id));
  vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
  vi.spyOn(performance, "mark").mockImplementation((name: string) => {
    seen.signals.push(`mark ${name}`);
    return undefined as unknown as PerformanceMark;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** R259: the dashed layer reads each link's own dash and gap; a link with none is solid (the layer's default is one dash too long to end). */
const DASHED_LAYER = { dashSize: { attribute: "dashSize", default: 100_000 }, gapSize: { attribute: "gapSize", default: 4 }, align: 0 };
/** Sigma reads a layer's per-link attribute only when the edge primitives declare it as a variable: without them every link drew the layer's
 * default (seen in a real browser, 11 December 2026), so the dash and the gap are declared here. */
const STROKE_VARIABLES = { dashSize: { type: "number", default: 100_000 }, gapSize: { type: "number", default: 4 } };
const DASHED_EDGES = { variables: STROKE_VARIABLES, layers: [{ dashed: DASHED_LAYER }] };

describe("R259: the stroke each link is drawn with, by how it is known (spec 02, Provenance is stroke)", () => {
  it("is solid for asserted, dashed 8 on and 4 off for inferred, dotted 3 on and 4 off for unresolved, in screen pixels", () => {
    expect(strokeOf("asserted").gapSize).toBe(4);
    expect(strokeOf("asserted").dashSize, "solid: a dash too long to end, since a gap of 0 is read as the default").toBeGreaterThanOrEqual(100_000);
    expect(strokeOf("inferred")).toEqual({ dashSize: 8, gapSize: 4 });
    expect(strokeOf("unresolved")).toEqual({ dashSize: 3, gapSize: 4 });
  });

  it("is asserted's for a state the stream does not send, or does not know, and never inherits from the object's own keys", () => {
    for (const state of [undefined, "", "unknown", "toString", "__proto__", "constructor"]) expect(strokeOf(state), String(state)).toEqual(STROKES.asserted);
  });

  it("is written on each drawn link from its own state, at mount and in an expansion", async () => {
    const nodes = [{ id: "a", type: "Person" }, { id: "b", type: "Person" }, { id: "c", type: "Person" }, { id: "d", type: "Person" }];
    const edges = [
      { id: "e-asserted", source: "a", target: "b", state: "asserted" },
      { id: "e-inferred", source: "a", target: "c", state: "inferred" },
      { id: "e-unresolved", source: "b", target: "c", state: "unresolved" },
      { id: "e-none", source: "b", target: "d" },
    ];
    const { graph, expand } = mountGraph(container(), { nodes, edges });
    const stroke = (id: string): { dashSize: unknown; gapSize: unknown } => ({ dashSize: graph.getEdgeAttribute(id, "dashSize"), gapSize: graph.getEdgeAttribute(id, "gapSize") });
    expect(stroke("e-asserted")).toEqual(STROKES.asserted);
    expect(stroke("e-inferred")).toEqual({ dashSize: 8, gapSize: 4 });
    expect(stroke("e-unresolved")).toEqual({ dashSize: 3, gapSize: 4 });
    expect(stroke("e-none"), "a link whose state is not sent").toEqual(STROKES.asserted);
    void expand({ nodes: [{ id: "e", type: "Person" }], edges: [{ id: "x-inferred", source: "a", target: "e", state: "inferred" }, { id: "x-plain", source: "b", target: "e" }] });
    expect(stroke("x-inferred"), "an expansion's inferred link").toEqual({ dashSize: 8, gapSize: 4 });
    expect(stroke("x-plain")).toEqual(STROKES.asserted);
  });

  it("is drawn by the dashed layer below 10,000 links, and above that by Sigma's plain layer (every link one pixel, spec 02)", () => {
    mountGraph(container(), generateFixture(100, DASHED_BELOW_LINKS - 1));
    mountGraph(container(), generateFixture(100, DASHED_BELOW_LINKS));
    const [below, above] = seen.options as { primitives?: unknown }[];
    expect(below?.primitives).toEqual({ edges: DASHED_EDGES });
    expect(above?.primitives).toBeUndefined();
  });
});

describe("the budget page's Sigma settings", () => {
  it("are the workspace canvas's five that change the drawing work, given where Sigma 4 reads them", () => {
    mountGraph(container(), generateFixture(100, 200));

    // `GlassCanvas.tsx`'s own values. `toEqual` on the whole third argument: one left out, or given at the top level, fails.
    expect(seen.options).toEqual([
      {
        settings: {
          hideEdgesOnMove: true,
          renderLabels: true,
          renderEdgeLabels: true,
          enableEdgeEvents: true,
          labelRenderedSizeThreshold: 0,
        },
        primitives: { edges: DASHED_EDGES },
      },
    ]);
  });

  it("are the same with pictures asked for, with the picture layer over Sigma's own circle and fill (GG2h1), and no node larger", () => {
    const { graph } = mountGraph(container(), generateFixture(10, 9), { images: true });
    // The live graph draws its types' seven shapes (the 17:08 graph item 2, `d66b304bc`; C-2039): Sigma's four, by the mock's names,
    // and the module's own three, by their names (their GLSL is the module's, not this test's).
    const options = seen.options as { primitives: { nodes: { shapes: unknown[] } } }[];
    expect(options[0]?.primitives.nodes.shapes.map((shape) => (typeof shape === "string" ? shape : (shape as { name: string }).name))).toEqual([
      "circle",
      "square",
      "diamond",
      "triangle",
      "hexagon",
      "page",
      "pin",
    ]);
    expect(seen.options).toEqual([
      {
        settings: { hideEdgesOnMove: true, renderLabels: true, renderEdgeLabels: true, enableEdgeEvents: true, labelRenderedSizeThreshold: 0 },
        primitives: {
          edges: DASHED_EDGES,
          nodes: {
            shapes: options[0]?.primitives.nodes.shapes,
            variables: { image: { type: "string", default: "" } },
            layers: ["fill", { image: { drawingMode: "image", padding: 0, imageAttribute: "image" } }],
          },
        },
      },
    ]);
    // A node is drawn larger only once a page gives it a picture.
    expect(new Set(graph.mapNodes((_id, a) => a["size"]))).toEqual(new Set([2]));
  });
});

describe("the budget page's readiness signal", () => {
  it("comes only after a frame drawn after mount and the animation frame that follows it", async () => {
    mountGraph(container(), generateFixture(100, 200));
    await settled();
    // The constructor's own draw has happened, and it is not enough: nothing has been shown.
    expect(seen.draws).toEqual([{ order: 100, size: 200 }]);
    expect(seen.signals).toEqual([]);

    await frame();
    // A frame has been drawn after mount; the browser has not yet had a frame to show it.
    expect(seen.draws).toHaveLength(2);
    expect(seen.signals).toEqual([]);

    await frame();
    expect(seen.signals).toEqual(READY_SIGNALS);
  });
});

describe("the budget page's expansion", () => {
  it("draws all 500 of its links, each from a new node to one already in the graph", () => {
    const { graph, expand } = mountGraph(container(), generateFixture(1_000, 2_000));
    const before = { nodes: new Set(graph.nodes()), order: graph.order, size: graph.size };
    const links = new Set(graph.edges());

    // The links are added before `expand` first waits; the case below holds what it waits for.
    void expand(generateExpansion(500, 1_000));

    expect(graph.order - before.order).toBe(500);
    expect(graph.size - before.size).toBe(500);
    const added = graph.edges().filter((edge) => !links.has(edge));
    const ends = added.map((edge) => graph.extremities(edge));
    expect(ends.filter(([a, b]) => before.nodes.has(a) === before.nodes.has(b))).toEqual([]);
    expect(new Set(ends.flat().filter((node) => !before.nodes.has(node))).size).toBe(500);
  });

  it("is timed to a frame that draws it and the animation frame that follows", async () => {
    const mounted = mountGraph(container(), generateFixture(1_000, 2_000));
    await frame();
    await frame();
    seen.draws.length = 0;

    let milliseconds: number | undefined;
    void mounted.expand(generateExpansion(500, 1_000)).then((ms) => (milliseconds = ms));
    await settled();
    expect(milliseconds).toBeUndefined();

    await frame();
    expect(seen.draws).toEqual([{ order: 1_500, size: 2_500 }]);
    expect(milliseconds).toBeUndefined();

    await frame();
    expect(milliseconds).toBeGreaterThanOrEqual(0);
  });
});
