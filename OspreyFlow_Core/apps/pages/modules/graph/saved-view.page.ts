// The saved view page's graph (slice GG2b; ADR-152 decisions 1, 3 and 6; scenario GV): a page entry of the graph module, built into the
// production bundle by `apps/pages/scripts/assets.mjs` under the `graph` folder's allowance, and loaded by `tree-govuk/saved-view.njk` alone.
//
// It reads the case's and the view's ids and its words from the page's data block, reads the view itself through the page service's
// `/v1` forwarder (the server inlines none of it: an answer of 50,000 items would be megabytes to parse before the first frame), reads it
// with the same strict reader the server's Matrix is drawn from, keeps only the latest answer (decision 3's guard), and draws each item
// at its saved place with `mountGraph`, which marks the canvas ready. The Matrix stays below (slice GG2d). A failed read keeps the
// Matrix and says why in words; it never leaves a blank canvas. Once read, it hands the items, in the route's order, to the Matrix module
// as a `saved-view:read` event, so the Matrix can name them by the reader's own label choice without asking anything more.
//
// What it offers is read-only (the brief's item 5; `OFFERED_ACTIONS`): zoom in and out, fit to view, focus that starts at the first item,
// Tab out of the canvas, Ctrl and an arrow key within the selection, Ctrl, Shift and an arrow key over every item, the arrow walk along a
// link, and the focused item said in a live region and shown in the panel. Nothing here writes.
//
// No inline style attribute and no markup written as a string (decision 3): text is set with `textContent`, and the one CSSOM write is `setCanvasHeight`,
// the named helper, which gives Sigma's container its height.
import { readOpened } from "../../server/views/savedViewWords.js";
import type { OpenedRead } from "../../server/views/savedViewWords.js";
import { mountGraph } from "./index.js";
import type { GraphHandle } from "./index.js";
import { announcement, arrowStep, cycle, latestAnswerWins, linkCount } from "./savedViewLogic.js";

interface PageData {
  page: string;
  case: string;
  view: string;
  words: { canvasLabel: string; drawing: string; graphFailed: string; graphEnded: string; nothingSelected: string; link: string; links: string };
}

/** The canvas's height, the one CSSOM write this module makes (decision 3's named helper). */
const CANVAS_HEIGHT_PX = 480;
function setCanvasHeight(element: HTMLElement, pixels: number): void {
  element.style.height = `${pixels}px`;
}

function pageData(): PageData | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as PageData;
    return data.page === "saved-view" && typeof data.case === "string" && typeof data.view === "string" ? data : undefined;
  } catch {
    return undefined;
  }
}

const guard = latestAnswerWins();

async function readView(data: PageData): Promise<{ opened: OpenedRead } | { failed: "ended" | "failed" }> {
  const ticket = guard.begin();
  let response: Response;
  try {
    response = await fetch(`/v1/investigations/${encodeURIComponent(data.case)}/views/${encodeURIComponent(data.view)}`, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
  } catch {
    return { failed: "failed" };
  }
  if (!guard.isLatest(ticket)) return { failed: "failed" };
  if (response.status === 401) return { failed: "ended" };
  if (response.status !== 200) return { failed: "failed" };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { failed: "failed" };
  }
  if (!guard.isLatest(ticket)) return { failed: "failed" };
  const opened = readOpened(data.case, data.view, body);
  return opened === undefined ? { failed: "failed" } : { opened };
}

function wire(region: HTMLElement, canvas: HTMLElement, handle: GraphHandle, opened: OpenedRead, data: PageData): void {
  const ids = opened.nodes.map((node) => node.id);
  const byId = new Map(opened.nodes.map((node) => [node.id, node]));
  const announce = document.getElementById("saved-view-announce");
  const panelLabel = document.getElementById("saved-view-panel-label");
  const panelType = document.getElementById("saved-view-panel-type");
  const camera = handle.renderer.getCamera();
  let focused: string | null = null;
  let ring: string[] = [];

  const showCamera = (): void => canvas.setAttribute("data-camera-ratio", camera.ratio.toFixed(3));
  camera.on("updated", showCamera);
  showCamera();

  let lit: string[] = [];
  const show = (): void => {
    // Only the items whose highlight changes are touched: a view may hold 50,000.
    const now = [...new Set([...(focused === null ? [] : [focused]), ...ring])];
    for (const id of lit) if (!now.includes(id)) handle.graph.setNodeAttribute(id, "highlighted", false);
    for (const id of now) handle.graph.setNodeAttribute(id, "highlighted", true);
    lit = now;
    const node = focused === null ? undefined : byId.get(focused);
    if (panelLabel) panelLabel.textContent = node ? node.label : data.words.nothingSelected;
    if (panelType) panelType.textContent = node ? node.type : "";
    if (announce) announce.textContent = node ? announcement(node.label, node.type, linkCount(opened.edges, node.id), data.words) : "";
    canvas.setAttribute("data-selected", String(ring.length));
    handle.renderer.refresh();
  };

  // Focusing the canvas starts at the first item, and selects it, when nothing is focused yet (`focus-establishes-ring`).
  canvas.addEventListener("focus", () => {
    if (focused === null && ids.length > 0) {
      focused = ids[0] as string;
      ring = [focused];
      show();
    }
  });
  // A click selects an item; Ctrl or Cmd adds it to the selection or takes it out, as the workspace canvas does.
  handle.renderer.on("clickNode", ({ node, event }) => {
    const original = event.original as MouseEvent;
    if (original.ctrlKey || original.metaKey) ring = ring.includes(node) ? ring.filter((id) => id !== node) : [...ring, node];
    else ring = [node];
    focused = node;
    show();
  });

  // Sigma 4's camera has `animate` alone (no zoom helpers): a step of 1.5, as Sigma 3's helpers and the workspace's zoom cluster take,
  // and the fit back to the whole graph at its first framing.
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
    } else if (across && ctrl) {
      event.preventDefault();
      if (ring.length > 0) {
        focused = cycle(ring, focused, back);
        show();
      }
    } else if ((event.key.startsWith("Arrow")) && !ctrl && !event.shiftKey && focused !== null) {
      event.preventDefault();
      const next = arrowStep(opened.edges, focused, back);
      if (next !== null) {
        focused = next;
        show();
      }
    }
  });
}

async function start(): Promise<void> {
  const data = pageData();
  const region = document.getElementById("saved-view-graph");
  const canvas = document.getElementById("graph");
  const status = document.getElementById("saved-view-status");
  if (!data || !region || !canvas || !status) return;
  region.hidden = false;
  canvas.hidden = true;
  status.textContent = data.words.drawing;
  const read = await readView(data);
  if ("failed" in read) {
    // The Matrix stays; the canvas is never shown blank.
    status.textContent = read.failed === "ended" ? data.words.graphEnded : data.words.graphFailed;
    status.setAttribute("role", "alert");
    for (const part of Array.from(region.children)) if (part !== status && part instanceof HTMLElement) part.hidden = true;
    return;
  }
  const { opened } = read;
  canvas.hidden = false;
  setCanvasHeight(canvas, CANVAS_HEIGHT_PX);
  const labels = new Map(opened.nodes.map((node) => [node.id, node.label]));
  const handle = mountGraph(
    canvas,
    { nodes: opened.nodes.map((node) => ({ id: node.id, type: node.type })), edges: opened.edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target })) },
    { place: (id) => opened.layout.get(id), labelOf: (id) => labels.get(id) },
  );
  // What was drawn, said on the canvas for a reader's tools and the browser cases: how many items and links, never which.
  canvas.setAttribute("data-drawn-items", String(handle.graph.order));
  canvas.setAttribute("data-drawn-links", String(handle.graph.size));
  status.textContent = "";
  status.hidden = true;
  wire(region, canvas, handle, opened, data);
  // The Matrix module's label choice (GG2d): each item's type and properties, in the route's order (a row's `data-id`), never its id.
  document.dispatchEvent(new CustomEvent("saved-view:read", { detail: { items: opened.nodes.map((node) => ({ type: node.type, properties: node.properties })) } }));
}

void start();
