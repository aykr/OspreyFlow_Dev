// The budget page's graph module (slice GG2a; the owner's ruling 1(a) of 25 November 2026): Sigma 4 drawing a working set in
// the page service, so `spec/02_GLASS_FRONTEND.md` §5's budget can be measured on Sigma 4 before any graph module is built
// (ADR-152 I12). Served only by the perf harness (`apps/pages/test/perf/`): a folder of `modules/`, which `buildAssets` never
// builds (it takes the `.ts` files directly in `modules/`), so no tree's route list names it and no production render reaches
// it; `buildDrawingModule("graph")` in `apps/pages/scripts/assets.mjs` builds it alone, with `sigma` the one drawing library allowed.
//
// Plain TypeScript, no React (invariant I1). It imports `sigma` and `graphology`, and of `@sigma/*` only `@sigma/node-image`, by name, for
// a picture drawn inside a node when a page asks for one (`images`; slice GG2h1, ADR-152 decision 9's amendment). Without it, the
// module draws with Sigma's own programs alone, as the budget was measured.
//
// Its readiness signal is its own (Sigma 4 has no `canvas.sigma-nodes`): the container's `data-graph-state` is `ready` once a
// frame has been drawn after the renderer was made and the browser has had a frame to show it. Sigma 4.0.6's constructor
// draws its first frame synchronously (`refresh()` then `render()`); the module schedules one more render after it and waits
// for that render's `afterRender` and the animation frame after, so the signal is never earlier than a drawn, shown frame,
// whichever way a later Sigma schedules its first one. That costs one more draw, so the figure errs slow, never fast. When the
// signal is given, and when `expand` resolves, are held by `test/server/budgetPageModule.test.ts` on every run of the pages'
// tests, and the signal again, against the real renderer, by the perf spec's readiness case.
import { layerImage } from "@sigma/node-image";
import Graph from "graphology";
import Sigma, { DEFAULT_STYLES } from "sigma";
import { layerDashed, layerFill, sdfCircle, sdfDiamond, sdfSquare, sdfTriangle } from "sigma/rendering";

/** What the module draws: the shape of the shared package's `Node` and `Edge`, narrowed to what drawing reads. */
export interface DrawnNode {
  id: string;
  type: string;
}
export interface DrawnEdge {
  id: string;
  source: string;
  target: string;
  /** How the link is known (`edge.provenance.state`): drawn solid, dashed or dotted (R259, spec 02 "Provenance is stroke"). A state not
   * sent, or one this module does not know, is drawn as asserted. */
  state?: string | undefined;
}
export interface WorkingSetData {
  nodes: readonly DrawnNode[];
  edges: readonly DrawnEdge[];
}

export interface GraphOptions {
  /** Each entity type's colour channel, a `--ch-<name>` token of `packages/design/tokens.css` (as the ontology names it). */
  channels?: Readonly<Record<string, string>>;
  /** Sigma's own settings, over the module's; the perf spec's diagnosis only (`PAGES_PERF_SIGMA_SETTINGS`), never a gate run's. */
  settings?: Readonly<SigmaSettings>;
  /** Where a node is drawn (slice GG2b: a saved view's saved place); the deterministic scatter where it gives none. */
  place?: (nodeId: string) => { x: number; y: number } | undefined;
  /** What a node is called on the canvas (slice GG2b: the page's own label, never its id); its id where it gives none. */
  labelOf?: (nodeId: string) => string | undefined;
  /** Draws a node's `image` attribute (a data address) inside its circle (slice GG2h1: an item's own picture, a type's icon); a node with
   * none is its circle alone. Off unless a page asks for it, so the budget page and the saved view draw as they always have. */
  images?: boolean;
  /** The owner's look of 6 December 2026, 17:08, item 2: draws each node's `shape` attribute (circle, square, diamond, triangle) and a
   * halo, in the colour given, around a node whose `halo` attribute is true (the item chosen). With `images` only. */
  halo?: string;
}

/** R259 (spec 02, "Provenance is stroke"): how each way a link is known is drawn, in screen pixels at every zoom (Sigma 4's `layerDashed` in
 * its pixel mode). Asserted is solid: Sigma reads a dash or a gap of 0 as "use the layer's default", so a solid link is one dash too long
 * to end, with a gap that never shows. Inferred is dashed, 8 on and 4 off; unresolved is dotted, 3 on and 4 off. */
export const SOLID_DASH_PX = 100_000;
export const STROKES = {
  asserted: { dashSize: SOLID_DASH_PX, gapSize: 4 },
  inferred: { dashSize: 8, gapSize: 4 },
  unresolved: { dashSize: 3, gapSize: 4 },
} as const;
export type LinkState = keyof typeof STROKES;
/** The dash and the gap a link is drawn with, from the state it came with; asserted for a state not sent or not known. */
export function strokeOf(state?: string): { dashSize: number; gapSize: number } {
  return Object.prototype.hasOwnProperty.call(STROKES, state ?? "") ? STROKES[state as LinkState] : STROKES.asserted;
}
/** Above this many links the workspace draws one pixel per link (spec 02, "Provenance is stroke"; ADR-119), so no stroke is drawn: the
 * plain edge layer draws every link, as the budget was measured. */
export const DASHED_BELOW_LINKS = 10_000;

/** The edge primitives with a dashed layer, which takes each link's dash and gap from its own `dashSize` and `gapSize`. Sigma reads a layer's
 * per-link attribute only when it is declared as a variable. */
function strokePrimitives() {
  return { edges: { variables: { dashSize: { type: "number" as const, default: SOLID_DASH_PX }, gapSize: { type: "number" as const, default: 4 } }, layers: [layerDashed({ dashSize: { attribute: "dashSize", default: SOLID_DASH_PX }, gapSize: { attribute: "gapSize", default: 4 }, align: 0 })] } };
}

/** The size a node is drawn at when it holds a picture: large enough that the picture can be seen. */
export const PICTURED_NODE_SIZE = 9;
/** The size every other node is drawn at. */
export const NODE_SIZE = 2;

/** The shared loader's other three shapes (`color/nodeVisual.ts` draws them as SVG for the map and the legend), drawn on the canvas as
 * signed distance functions in Sigma's form (`sdf_<name>(uv, size)`), each to the same proportions as its SVG: the conductor's ruling
 * C-2039 (revised, 20:40), so no two shapes fold into one and hue is never the only encoding (DESIGN.md §3.4). */
const GLSL_TRIANGLE = /* glsl */ `
float sdf_tri3(vec2 p, vec2 p0, vec2 p1, vec2 p2) {
  vec2 e0 = p1 - p0, e1 = p2 - p1, e2 = p0 - p2;
  vec2 v0 = p - p0, v1 = p - p1, v2 = p - p2;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}`;
/** A hexagon, a corner at the top as the SVG's: Inigo Quilez's hexagon with the axes swapped, its inradius √3/2 of the size. */
const SDF_HEXAGON = {
  name: "hexagon",
  uniforms: [],
  inradiusFactor: Math.sqrt(3) / 2,
  glsl: /* glsl */ `
float sdf_hexagon(vec2 uv, float size) {
  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
  float r = size * 0.866025404;
  vec2 p = abs(uv.yx);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}`,
};
/** A sheet, 0.72 of its height wide, its top right-hand corner folded (0.4 of the size), as the SVG's page. */
const SDF_PAGE = {
  name: "page",
  uniforms: [],
  inradiusFactor: 0.72,
  glsl: /* glsl */ `
float sdf_page(vec2 uv, float size) {
  vec2 b = vec2(0.72 * size, size);
  vec2 d = abs(uv) - b;
  float sheet = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  vec2 n = vec2(0.70710678, 0.70710678);
  float fold = dot(uv, n) - dot(vec2(0.72 * size, 0.6 * size), n);
  return max(sheet, fold);
}`,
};
/** A map-pin teardrop: a circle (0.62 of the size, its centre 0.28 above the middle) on a point at the foot, as the SVG's pin. */
const SDF_PIN = {
  name: "pin",
  uniforms: [],
  inradiusFactor: 0.62,
  glsl: `${GLSL_TRIANGLE}
float sdf_pin(vec2 uv, float size) {
  float r = 0.62 * size;
  vec2 c = vec2(0.0, 0.28 * size);
  float head = length(uv - c) - r;
  float shoulder = 0.86 * r;
  float point = sdf_tri3(uv, vec2(-shoulder, c.y - 0.5 * r), vec2(shoulder, c.y - 0.5 * r), vec2(0.0, -size));
  return min(head, point);
}`,
};

/** The node primitives with a picture's layer over the fill: Sigma 4's own circle and fill, then `@sigma/node-image`'s layer, which
 * draws a node's `image` as it is (its transparent pixels show the fill). */
function imagePrimitives() {
  return {
    nodes: {
      shapes: [sdfCircle(), sdfSquare(), sdfDiamond(), sdfTriangle(), SDF_HEXAGON, SDF_PAGE, SDF_PIN],
      variables: { image: { type: "string" as const, default: "" } },
      layers: [layerFill(), layerImage({ drawingMode: "image", padding: 0, imageAttribute: "image" })],
    },
  };
}

/** Sigma's own styles, with each node's `shape` drawn and, around a node whose `halo` is true, a ring of `halo`'s colour with no
 * shadow; a node under the pointer keeps Sigma's own white backdrop. */
function lookStyles(halo: string) {
  return {
    ...DEFAULT_STYLES,
    nodes: {
      ...DEFAULT_STYLES.nodes,
      shape: { attribute: "shape", defaultValue: "circle" },
      backdropVisibility: { whenData: "halo", then: "visible", else: { whenState: "isHovered", then: "visible", else: "hidden" } },
      backdropColor: { whenData: "halo", then: halo, else: DEFAULT_STYLES.nodes.backdropColor },
      backdropShadowColor: { whenData: "halo", then: "transparent", else: DEFAULT_STYLES.nodes.backdropShadowColor },
      backdropArea: { whenData: "halo", then: "node", else: "both" },
      backdropPadding: 5,
      // Readable labels (item 2): 14px, the size the page measures its labels at (`LABEL_PX`), where Sigma 4 draws 12 by default.
      labelSize: 14,
      // R241 (Organic A): on a crowded graph the page names some items (`labelShown`); the rest are named while the pointer is on them.
      labelVisibility: { whenData: "labelShown", then: "visible", else: { whenState: "isHovered", then: "visible", else: "auto" } },
    },
  } as const;
}

export interface GraphHandle {
  readonly renderer: Sigma;
  readonly graph: Graph;
  /** Adds the nodes and links to the drawn graph; resolves with the milliseconds until the frame that draws them is shown. */
  expand(data: WorkingSetData): Promise<number>;
  kill(): void;
}

/** Sigma's settings, as its own constructor types them (no second import of the library for a type). */
type SigmaSettings = NonNullable<NonNullable<ConstructorParameters<typeof Sigma>[2]>["settings"]>;

export const READY_ATTRIBUTE = "data-graph-state";
export const READY_VALUE = "ready";
/** The performance mark set at the same moment, so a figure can be read from the page's own clock. */
export const READY_MARK = "graph-ready";

/** The workspace canvas's own deterministic scatter (`GlassCanvas.tsx`'s `seededScatter`), so both place a node alike at
 * first. (The canvas moves a large case's nodes into their communities afterwards, ADR-119; this module never moves them.) */
function seededScatter(nodeId: string): { x: number; y: number } {
  let hash = 0;
  for (let i = 0; i < nodeId.length; i++) hash = (hash * 31 + nodeId.charCodeAt(i)) | 0;
  const angle = (((hash >>> 0) % 3600) / 3600) * 2 * Math.PI;
  const radius = 50 + (((hash >>> 8) >>> 0) % 400);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/** A token's value as the page's stylesheet resolves it, or nothing (Sigma's own default then applies: no colour is written here). */
function token(element: Element, name: string): string | undefined {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  return value === "" ? undefined : value;
}

function nextFrame(): Promise<number> {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function addTo(graph: Graph, data: WorkingSetData, colourOf: (type: string) => string | undefined, edgeColour: string | undefined, options: GraphOptions = {}): void {
  for (const node of data.nodes) {
    if (graph.hasNode(node.id)) continue;
    const colour = colourOf(node.type);
    // The label is the node's id, as the workspace's fixture names each node (`family_name: id`), unless the page names it.
    const at = options.place?.(node.id) ?? seededScatter(node.id);
    graph.addNode(node.id, { x: at.x, y: at.y, size: NODE_SIZE, label: options.labelOf?.(node.id) ?? node.id, ...(colour ? { color: colour } : {}) });
  }
  for (const edge of data.edges) {
    if (graph.hasEdge(edge.id) || !graph.hasNode(edge.source) || !graph.hasNode(edge.target)) continue;
    graph.addEdgeWithKey(edge.id, edge.source, edge.target, { size: 0.5, ...strokeOf(edge.state), strokeDash: strokeOf(edge.state).dashSize, strokeGap: strokeOf(edge.state).gapSize, ...(edgeColour ? { color: edgeColour } : {}) });
  }
}

/** Draws `data` into `container` with Sigma 4 and marks the container ready once a frame is shown. */
export function mountGraph(container: HTMLElement, data: WorkingSetData, options: GraphOptions = {}): GraphHandle {
  container.removeAttribute(READY_ATTRIBUTE);
  const colours = new Map<string, string | undefined>();
  const colourOf = (type: string): string | undefined => {
    if (!colours.has(type)) {
      const channel = options.channels?.[type];
      colours.set(type, channel ? token(container, `--ch-${channel}`) : undefined);
    }
    return colours.get(type);
  };
  const graph = new Graph({ multi: true, type: "undirected" });
  addTo(graph, data, colourOf, token(container, "--border"), options);
  // Sigma 4 reads its settings from `options.settings` (Sigma 3 took them at the top level, where Sigma 4 ignores them without
  // a word: the first runs of this module measured Sigma's defaults that way). These five have the workspace canvas's own
  // values (`GlassCanvas.tsx`): `spec/02` §1.1's "`hideEdgesOnMove` during interaction, never at rest ... what buys the frame
  // budget at 250,000 edges"; every label considered (`labelRenderedSizeThreshold: 0`; the label grid thins them); link labels
  // on; and link events on, which inspecting a link needs (the links are then drawn into Sigma's picking buffer as well).
  //
  // The same five settings are not the same work, so a figure here and the workspace's are not like for like, either way:
  //   * above 10,000 links, at the zoom bands it opens in and zooms out to, the workspace draws no link by itself except the
  //     selected one and those on a found path, but one line for each pair of communities, on a canvas of its own, and an
  //     ordinary node as a plain dot (ADR-119). This module has Sigma draw all 250,000 links;
  //   * the workspace works out every node and link in a reducer, with its own node and link programs, widths and colours.
  //     This module has no reducer and uses Sigma 4's own programs, with one size and colour for every link;
  //   * the workspace's reducer captions a link only close in, beside the node under the pointer, or when it is selected.
  //     This module's links have no label, so link labels being on has Sigma look for ones to write, and write none.
  const settings: SigmaSettings = {
    hideEdgesOnMove: true,
    renderLabels: true,
    renderEdgeLabels: true,
    enableEdgeEvents: true,
    labelRenderedSizeThreshold: 0,
    ...options.settings,
  };
  // R259: the dashed layer draws every link's stroke, below DASHED_BELOW_LINKS links.
  const dashed = data.edges.length < DASHED_BELOW_LINKS;
  const primitives = { ...(options.images ? imagePrimitives() : {}), ...(dashed ? strokePrimitives() : {}) };
  const renderer = new Sigma(graph, container, {
    settings,
    ...(Object.keys(primitives).length > 0 ? { primitives } : {}),
    ...(options.images && options.halo ? { styles: lookStyles(options.halo) } : {}),
  });

  // Sigma's pixel-mode dash is in the layer's own units: it grows with the zoom (the square root of it, as a link's thickness does) and with
  // the graph's extent on the screen (`itemSizesReference: "positions"`), and Sigma draws it at `scaleSize(1) / 2` screen pixels for each
  // unit given. R259 wants the same 8 and 4 screen pixels whatever the zoom, the layout or the window, so each link's dash and gap are given
  // again in those units whenever that scale changes (a drawn frame that finds it changed sets them, and the next finds it still).
  const keepStrokesInPixels = (): void => {
    if (!dashed) return;
    const k = 2 / renderer.scaleSize(1);
    const differs = (now: unknown, want: number): boolean => typeof now !== "number" || Math.abs(now - want) > want * 1e-3;
    graph.forEachEdge((id: string, attributes: Record<string, unknown>) => {
      const dash = ((attributes["strokeDash"] as number | undefined) ?? SOLID_DASH_PX) * k;
      const gap = ((attributes["strokeGap"] as number | undefined) ?? 4) * k;
      if (differs(attributes["dashSize"], dash)) graph.setEdgeAttribute(id, "dashSize", dash);
      if (differs(attributes["gapSize"], gap)) graph.setEdgeAttribute(id, "gapSize", gap);
    });
  };
  keepStrokesInPixels();
  if (dashed) renderer.on("afterRender", keepStrokesInPixels);

  const shown = (): Promise<void> =>
    new Promise((resolve) => {
      renderer.once("afterRender", () => {
        void nextFrame().then(() => resolve());
      });
      renderer.scheduleRender();
    });

  void shown().then(() => {
    performance.mark(READY_MARK);
    container.setAttribute(READY_ATTRIBUTE, READY_VALUE);
  });

  return {
    renderer,
    graph,
    async expand(more: WorkingSetData): Promise<number> {
      const started = performance.now();
      const drawn = new Promise<void>((resolve) => {
        renderer.once("afterRender", () => {
          void nextFrame().then(() => resolve());
        });
      });
      addTo(graph, more, colourOf, token(container, "--border"), options);
      keepStrokesInPixels();
      renderer.scheduleRender();
      await drawn;
      return performance.now() - started;
    },
    kill(): void {
      renderer.kill();
      container.removeAttribute(READY_ATTRIBUTE);
    },
  };
}
