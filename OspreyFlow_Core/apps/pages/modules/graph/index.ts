// The budget page's graph module (slice GG2a; the owner's ruling 1(a) of 25 November 2026): Sigma 4 drawing a working set in
// the page service, so `spec/02_GLASS_FRONTEND.md` §5's budget can be measured on Sigma 4 before any graph module is built
// (ADR-152 I12). Served only by the perf harness (`apps/pages/test/perf/`): a folder of `modules/`, which `buildAssets` never
// builds (it takes the `.ts` files directly in `modules/`), so no tree's route list names it and no production render reaches
// it; `buildDrawingModule("graph")` in `apps/pages/scripts/assets.mjs` builds it alone, with `sigma` the one drawing library allowed.
//
// Plain TypeScript, no React (invariant I1). It imports `sigma` and `graphology`, and nothing of `@sigma/*`.
//
// Its readiness signal is its own (Sigma 4 has no `canvas.sigma-nodes`): the container's `data-graph-state` is `ready` once a
// frame has been drawn after the renderer was made and the browser has had a frame to show it. Sigma 4.0.6's constructor
// draws its first frame synchronously (`refresh()` then `render()`); the module schedules one more render after it and waits
// for that render's `afterRender` and the animation frame after, so the signal is never earlier than a drawn, shown frame,
// whichever way a later Sigma schedules its first one. That costs one more draw, so the figure errs slow, never fast. When the
// signal is given, and when `expand` resolves, are held by `test/server/budgetPageModule.test.ts` on every run of the pages'
// tests, and the signal again, against the real renderer, by the perf spec's readiness case.
import Graph from "graphology";
import Sigma from "sigma";

/** What the module draws: the shape of the shared package's `Node` and `Edge`, narrowed to what drawing reads. */
export interface DrawnNode {
  id: string;
  type: string;
}
export interface DrawnEdge {
  id: string;
  source: string;
  target: string;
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
    graph.addNode(node.id, { x: at.x, y: at.y, size: 2, label: options.labelOf?.(node.id) ?? node.id, ...(colour ? { color: colour } : {}) });
  }
  for (const edge of data.edges) {
    if (graph.hasEdge(edge.id) || !graph.hasNode(edge.source) || !graph.hasNode(edge.target)) continue;
    graph.addEdgeWithKey(edge.id, edge.source, edge.target, { size: 0.5, ...(edgeColour ? { color: edgeColour } : {}) });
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
  const renderer = new Sigma(graph, container, { settings });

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
