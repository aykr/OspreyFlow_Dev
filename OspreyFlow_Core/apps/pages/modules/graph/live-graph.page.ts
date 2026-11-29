// The case's live graph (slice GG2e1; ADR-152 decisions 1, 5 and 6; scenario GW): a page entry of the graph module, built into the production
// bundle by `scripts/assets.mjs` under the `graph` folder's allowance, and loaded by `tree-govuk/live-graph.njk` alone.
//
// It opens the case's stream on the page's own origin (the page service's proxy, `server/stream.ts`, which signs the stream in as the
// person on the server: no credential reaches the browser), runs the shared delta client and store over it (`liveLogic.ts`), and draws the store's graph with `mountGraph`:
// the first snapshot mounts it, and each change after brings the drawing into line with the store (an item or a link the store no longer
// holds is taken off; one it holds that is not drawn is added). Each item is named by its label, never its id (rule 7). It says each state
// of the stream in the page's own status line, from the words in the data block.
import { namedLabel } from "@ospreyflow/glass-shared";
import type { WorkingSet } from "@ospreyflow/glass-shared";

import { mountGraph } from "./index.js";
import type { GraphHandle } from "./index.js";
import { startLive } from "./liveLogic.js";
import type { LiveWords, SocketLike } from "./liveLogic.js";

interface PageData {
  page: string;
  case: string;
  words: LiveWords & { canvasLabel: string; connecting: string; noName: string };
}

/** The canvas's height, the one CSSOM write this module makes (decision 3's named helper). */
const CANVAS_HEIGHT_PX = 480;
function setCanvasHeight(element: HTMLElement, pixels: number): void {
  element.style.height = `${pixels}px`;
}

function pageData(): PageData | undefined {
  try {
    const data = JSON.parse(document.getElementById("page-data")?.textContent ?? "") as PageData;
    return data.page === "live-graph" && typeof data.case === "string" ? data : undefined;
  } catch {
    return undefined;
  }
}

/** Whether the person's session still stands: a plain same-origin read of the home page, which sends a signed-out person to sign in. */
async function sessionStands(): Promise<boolean> {
  try {
    const answer = await fetch("/", { redirect: "manual", credentials: "same-origin", headers: { Accept: "text/html" } });
    return !(answer.type === "opaqueredirect" || answer.status === 401);
  } catch {
    return true;
  }
}

function start(): void {
  const data = pageData();
  const region = document.getElementById("live-graph");
  const canvas = document.getElementById("graph");
  const status = document.getElementById("live-graph-status");
  if (!data || !region || !canvas || !status) return;
  region.hidden = false;
  document.getElementById("live-graph-scripts-off")?.setAttribute("hidden", "");
  status.textContent = data.words.connecting;
  setCanvasHeight(canvas, CANVAS_HEIGHT_PX);
  let handle: GraphHandle | undefined;
  let working: WorkingSet | undefined;
  const labelOf = (id: string): string | undefined => {
    const node = working?.graph.hasNode(id) ? working.graph.getNodeAttribute(id, "data") : undefined;
    return node ? (namedLabel(node) ?? `${node.type} ${data.words.noName}`) : undefined;
  };
  const counts = (): void => {
    if (!handle) return;
    canvas.setAttribute("data-drawn-items", String(handle.graph.order));
    canvas.setAttribute("data-drawn-links", String(handle.graph.size));
  };
  const draw = (): void => {
    if (!working) return;
    const store = working.graph;
    if (!handle) {
      handle = mountGraph(
        canvas,
        { nodes: store.mapNodes((id, a) => ({ id, type: a.data.type })), edges: store.mapEdges((id, _a, source, target) => ({ id, source, target })) },
        { labelOf: (id) => labelOf(id) },
      );
      counts();
      return;
    }
    const drawn = handle.graph;
    drawn.forEachEdge((id) => {
      if (!store.hasEdge(id)) drawn.dropEdge(id);
    });
    drawn.forEachNode((id) => {
      if (!store.hasNode(id)) drawn.dropNode(id);
    });
    const nodes = store.filterNodes((id) => !drawn.hasNode(id)).map((id) => ({ id, type: store.getNodeAttribute(id, "data").type }));
    const edges = store.filterEdges((id) => !drawn.hasEdge(id)).map((id) => ({ id, source: store.source(id), target: store.target(id) }));
    void handle.expand({ nodes, edges }).then(counts);
    counts();
  };
  const live = startLive({
    // The browser's socket has what the client reads (`onopen`, `onmessage`, `onclose` with its code and reason, `send`, `close`); its
    // handlers' event types are the DOM's own, wider than the shared package's `SocketLike` names, hence the cast.
    createSocket: () => new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/v1/investigations/${encodeURIComponent(data.case)}/stream`) as unknown as SocketLike,
    sessionStands,
    onState: (state) => {
      status.textContent = state.kind === "live" ? "" : state.kind === "too-large" ? [state.says, ...state.options].join(" ") : state.says;
      status.setAttribute("data-live-state", state.kind);
    },
    onChange: draw,
    words: data.words,
  });
  working = live.workingSet;
}

start();
