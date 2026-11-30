// Verify's graph (slice IS5g2; ADR-152 decisions 1, 3 and 6; scenario VF's rows VF12 to VF18): a page entry of the graph module, built into
// the production bundle by `apps/pages/scripts/assets.mjs` under the `graph` folder's allowance, and loaded by `tree-govuk/studio/verify.njk` alone,
// beside a Test's report that has a graph to draw.
//
// It reads the sample's graph and its words from the page's data block, which the server wrote into the Test's own response: only what the
// tables count, each node and link already given a local id (`server/views/verifyWords.ts`, `graphOf`). It reads nothing else and asks the
// Conduit nothing, as React's Verify canvas asks nothing ("A dry run stores nothing"): the dry run's nodes do not exist anywhere to be
// asked about. It hides the region's scripts-off sentence, shows the drawn part and draws the graph with `mountGraph`, which marks the
// canvas ready.
//
// What it offers is read-only (`VERIFY_OFFERED_ACTIONS`): zoom in and out and fit to view, by keys and by buttons; focus that starts at
// the first item; Tab out of the canvas; Ctrl, Shift and an arrow key over every item; the arrow walk along a link; and the focused item's
// label, type and links said in a polite live region. No selection, no expansion, no drag, no write.
//
// No inline style attribute and no markup written as a string (decision 3): text is set with `textContent`, and the one CSSOM write is
// `setCanvasHeight`, the named helper, which gives Sigma's container its height.
import { mountGraph } from "./index.js";
import type { GraphHandle } from "./index.js";
import { announcement, arrowStep, cycle, linkCount } from "./savedViewLogic.js";

interface SampleGraph {
  nodes: { id: string; type: string; label: string }[];
  edges: { id: string; source: string; target: string }[];
}
interface PageData {
  page: string;
  graph: SampleGraph;
  words: { canvasLabel: string; link: string; links: string };
}

/** The canvas's height, the one CSSOM write this module makes (decision 3's named helper); React's Verify canvas is 480 high. */
const CANVAS_HEIGHT_PX = 480;
function setCanvasHeight(element: HTMLElement, pixels: number): void {
  element.style.height = `${pixels}px`;
}

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The data block, read strictly: a graph whose every link joins two of its nodes; `undefined` otherwise, and nothing is drawn. */
function pageData(): PageData | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  let data: PageData;
  try {
    data = JSON.parse(block.textContent ?? "") as PageData;
  } catch {
    return undefined;
  }
  if (data.page !== "studio-verify" || !Array.isArray(data.graph?.nodes) || !Array.isArray(data.graph?.edges)) return undefined;
  const ids = new Set<string>();
  for (const node of data.graph.nodes) {
    if (!isText(node?.id) || !isText(node.type) || !isText(node.label)) return undefined;
    ids.add(node.id);
  }
  for (const edge of data.graph.edges) if (!isText(edge?.id) || !ids.has(edge.source) || !ids.has(edge.target)) return undefined;
  return data;
}

function wire(region: HTMLElement, canvas: HTMLElement, handle: GraphHandle, graph: SampleGraph, data: PageData): void {
  const ids = graph.nodes.map((node) => node.id);
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const announce = document.getElementById("verify-graph-announce");
  const camera = handle.renderer.getCamera();
  let focused: string | null = null;
  let lit: string | null = null;

  const showCamera = (): void => canvas.setAttribute("data-camera-ratio", camera.ratio.toFixed(3));
  camera.on("updated", showCamera);
  showCamera();

  const show = (): void => {
    if (lit !== null && lit !== focused) handle.graph.setNodeAttribute(lit, "highlighted", false);
    if (focused !== null) handle.graph.setNodeAttribute(focused, "highlighted", true);
    lit = focused;
    const node = focused === null ? undefined : byId.get(focused);
    if (announce) announce.textContent = node ? announcement(node.label, node.type, linkCount(graph.edges, node.id), data.words) : "";
    handle.renderer.refresh();
  };

  // Focusing the canvas starts at the first item when nothing is focused yet (`focus-establishes-ring`; a ring of one: no selection).
  canvas.addEventListener("focus", () => {
    if (focused === null && ids.length > 0) {
      focused = ids[0] as string;
      show();
    }
  });

  // Sigma 4's camera has `animate` alone: a step of 1.5, as the saved view's, and the fit back to the whole graph at its first framing.
  const ZOOM_STEP = 1.5;
  const zoomIn = (): void => void camera.animate({ ratio: camera.getBoundedRatio(camera.ratio / ZOOM_STEP) }, { duration: 150 });
  const zoomOut = (): void => void camera.animate({ ratio: camera.getBoundedRatio(camera.ratio * ZOOM_STEP) }, { duration: 150 });
  const fit = (): void => void camera.animate({ x: 0.5, y: 0.5, ratio: 1, angle: 0 }, { duration: 150 });
  for (const button of Array.from(region.querySelectorAll<HTMLButtonElement>("button[data-action]"))) {
    const action = button.getAttribute("data-action");
    button.addEventListener("click", () => (action === "zoom-in" ? zoomIn() : action === "zoom-out" ? zoomOut() : fit()));
  }

  // Tab is never taken here: it leaves the canvas like any other control (`tab-leaves-the-canvas`).
  canvas.addEventListener("keydown", (event) => {
    const ctrl = event.ctrlKey || event.metaKey;
    const across = event.key === "ArrowRight" || event.key === "ArrowLeft";
    const back = event.key === "ArrowLeft" || event.key === "ArrowUp";
    if ((event.key === "+" || event.key === "=") && !ctrl) {
      event.preventDefault();
      zoomIn();
    } else if (event.key === "-" && !ctrl) {
      event.preventDefault();
      zoomOut();
    } else if ((event.key === "f" || event.key === "F") && !ctrl && !event.altKey) {
      event.preventDefault();
      fit();
    } else if (across && ctrl && event.shiftKey) {
      event.preventDefault();
      focused = cycle(ids, focused, back);
      show();
    } else if (event.key.startsWith("Arrow") && !ctrl && !event.shiftKey && focused !== null) {
      event.preventDefault();
      const next = arrowStep(graph.edges, focused, back);
      if (next !== null) {
        focused = next;
        show();
      }
    }
  });
}

function start(): void {
  const data = pageData();
  const region = document.getElementById("verify-graph");
  const drawn = document.getElementById("verify-graph-drawn");
  const sentence = document.getElementById("verify-graph-scripts-off");
  const canvas = document.getElementById("graph");
  // A block the module cannot read draws nothing: the sentence and the tables stay, and no canvas is shown blank.
  if (!data || !region || !drawn || !sentence || !canvas) return;
  sentence.hidden = true;
  drawn.hidden = false;
  setCanvasHeight(canvas, CANVAS_HEIGHT_PX);
  const labels = new Map(data.graph.nodes.map((node) => [node.id, node.label]));
  const handle = mountGraph(
    canvas,
    { nodes: data.graph.nodes.map((node) => ({ id: node.id, type: node.type })), edges: data.graph.edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target })) },
    { labelOf: (id) => labels.get(id) },
  );
  // What was drawn, said on the canvas for a reader's tools and the browser cases: how many items and links, never which.
  canvas.setAttribute("data-drawn-items", String(handle.graph.order));
  canvas.setAttribute("data-drawn-links", String(handle.graph.size));
  wire(region, canvas, handle, data.graph, data);
}

start();
