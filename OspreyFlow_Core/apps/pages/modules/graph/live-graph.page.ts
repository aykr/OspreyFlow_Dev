// The case's live graph (slices GG2e1 and GG2e2; ADR-152 decisions 1, 3, 5 and 6; scenario GW): a page entry of the graph module, built
// into the production bundle by `scripts/assets.mjs` under the `graph` folder's allowance, and loaded by `tree-govuk/live-graph.njk` alone.
//
// It opens the case's stream on the page's own origin (the page service's proxy, `server/stream.ts`, which signs the stream in as the
// person on the server: no credential reaches the browser), runs the shared delta client and store over it (`liveLogic.ts`), and draws the
// store's graph with `mountGraph`: the first snapshot mounts it, and each change after brings the drawing into line with the store. Each
// item is named by its label, never its id (rule 7).
//
// GG2e2 adds the canvas's read-only actions (`OFFERED_LIVE_ACTIONS`: zoom, fit, the legend, the focus ring, the walks, the focused item
// announced, L through its links) and the live Matrix (`liveMatrix.ts`, GG2d's rows over the store's graph, in GG2d's grid keys), which
// carries the selection to the canvas and back, shows a row on the graph, and sorts links by strength and rarity once a sort is asked.
// No inline style attribute and no markup written as a string (decision 3): text is set with `textContent`, elements made with
// `createElement`, and the one CSSOM write is `setCanvasHeight`, the named helper.
import { namedLabel } from "@ospreyflow/glass-shared";
import type { WorkingSet, WorkingSetGraph } from "@ospreyflow/glass-shared";

import { attachGrid } from "../matrix/grid.js";
import { mountGraph } from "./index.js";
import type { GraphHandle } from "./index.js";
import { LIVE_ACTION_WORDS, legendOf, linkSaid, linkStep, nodeSaid } from "./liveActions.js";
import { attachExpansion } from "./liveExpandUi.js";
import { SELECTION_WORDS, SELECT_WORDS, saveRequestOf, saveView, selectionActionsOf } from "./liveSelection.js";
import type { SelectionAction } from "./liveSelection.js";
import type { Legend } from "./liveActions.js";
import { startLive } from "./liveLogic.js";
import type { LiveWords, SocketLike } from "./liveLogic.js";
import { DEFAULT_LIVE_QUERY, matrixOf, selectionOf, sortController } from "./liveMatrix.js";
import type { LiveQuery, LiveTable } from "./liveMatrix.js";
import { cycle } from "./savedViewLogic.js";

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

const byId = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (text !== undefined) made.textContent = text;
  return made;
};

function start(): void {
  const data = pageData();
  const region = byId("live-graph");
  const canvas = byId("graph");
  const status = byId("live-graph-status");
  if (!data || !region || !canvas || !status) return;
  region.hidden = false;
  byId("live-graph-scripts-off")?.setAttribute("hidden", "");
  status.textContent = data.words.connecting;
  setCanvasHeight(canvas, CANVAS_HEIGHT_PX);
  const announce = byId("live-graph-announce");
  const panelLabel = byId("live-graph-panel-label");
  const panelType = byId("live-graph-panel-type");
  // The panel's own words for no selection, as the server drew them.
  const noneSelected = panelLabel?.textContent ?? "";
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";

  let handle: GraphHandle | undefined;
  let working: WorkingSet | undefined;
  let legend: Legend = legendOf([]);
  let focused: string | null = null;
  let ring: string[] = [];
  let link: string | null = null;
  let lit: string[] = [];
  let query: LiveQuery = { ...DEFAULT_LIVE_QUERY };
  const selection = selectionOf();
  const sorts = sortController(data.case, { csrf });
  const graph = (): WorkingSetGraph | undefined => working?.graph;

  const labelOfId = (id: string): string | undefined => {
    const node = graph()?.hasNode(id) ? graph()?.getNodeAttribute(id, "data") : undefined;
    return node ? (namedLabel(node) ?? LIVE_ACTION_WORDS.noName(node.type)) : undefined;
  };
  const counts = (): void => {
    if (!handle) return;
    canvas.setAttribute("data-drawn-items", String(handle.graph.order));
    canvas.setAttribute("data-drawn-links", String(handle.graph.size));
    // Where the first items drawn sit (GG2f1a: an expansion leaves them where they were), by place alone, never by id (rule 7).
    const drawnGraph = handle.graph;
    canvas.setAttribute("data-layout", drawnGraph.nodes().slice(0, 50).map((id) => `${Number(drawnGraph.getNodeAttribute(id, "x")).toFixed(1)},${Number(drawnGraph.getNodeAttribute(id, "y")).toFixed(1)}`).join(";"));
  };
  // The expansion (GG2f1a): Enter, the item's menu, Show links among the view, and the prompts.
  const expansion = attachExpansion({
    caseId: data.case,
    csrf,
    canvas,
    region,
    graph: () => graph(),
    focused: () => focused,
    nameOf: (id) => labelOfId(id) ?? "",
    selected: () => ring,
    selectionActions: () => selectionActionsOf(ring.length, expansion.canChange()).map((action) => ({ says: SELECTION_WORDS[action], act: () => doAction(action) })),
  });
  // GG2g1: links hidden for this reader alone (Delete on a link L reached), shown again by Show hidden links; nothing is sent.
  const hiddenLinks = new Set<string>();
  const showHidden = region.querySelector<HTMLButtonElement>('button[data-action="show-hidden-links"]');
  const typeOfEdge = (id: string): string | undefined => (graph()?.hasEdge(id) ? graph()?.getEdgeAttribute(id, "data").type : undefined);
  const applyLegend = (): void => {
    if (!handle) return;
    const hidden = legend.hidden();
    handle.graph.forEachEdge((id) => handle?.graph.setEdgeAttribute(id, "hidden", hidden.includes(typeOfEdge(id) ?? "") || hiddenLinks.has(id)));
    canvas.setAttribute("data-hidden-links", String(handle.graph.filterEdges((id) => handle?.graph.getEdgeAttribute(id, "hidden") === true).length));
    for (const id of [...hiddenLinks]) if (!handle.graph.hasEdge(id)) hiddenLinks.delete(id);
    if (showHidden) showHidden.hidden = hiddenLinks.size === 0;
  };
  showHidden?.addEventListener("click", () => {
    hiddenLinks.clear();
    applyLegend();
    handle?.renderer.refresh();
    canvas.focus();
  });

  // ------------------------------------------------------------------------------------------ the selection bar and saving a view (GG2g1)
  const barBox = byId("live-graph-selection");
  const barCount = byId("live-graph-selection-count");
  const barActions = byId("live-graph-selection-actions");
  const saveBox = byId("live-graph-save");
  const saveName = byId<HTMLInputElement>("live-graph-save-name");
  const saveStatus = byId("live-graph-save-status");
  const drawBar = (): void => {
    if (!barBox || !barCount || !barActions) return;
    barBox.hidden = ring.length === 0;
    barCount.textContent = ring.length === 0 ? "" : SELECT_WORDS.selected(ring.length);
    barActions.replaceChildren(
      ...selectionActionsOf(ring.length, expansion.canChange()).map((action) => {
        const button = el("button", SELECTION_WORDS[action]);
        button.type = "button";
        button.className = "btn";
        button.addEventListener("click", () => doAction(action));
        return button;
      }),
    );
  };
  let saving: string[] = [];
  const openSave = (): void => {
    if (!saveBox || !saveName) return;
    saving = [...ring];
    saveName.value = SELECT_WORDS.defaultName(saving.length);
    if (saveStatus) saveStatus.replaceChildren();
    saveBox.hidden = false;
    saveName.focus();
    saveName.select();
  };
  const closeSave = (): void => {
    if (saveBox) saveBox.hidden = true;
    canvas.focus();
  };
  const sendSave = (): void => {
    const drawn = handle?.graph;
    const asked = saveRequestOf(saveName?.value ?? "", saving, (id) => (drawn?.hasNode(id) ? { x: Number(drawn.getNodeAttribute(id, "x")), y: Number(drawn.getNodeAttribute(id, "y")) } : undefined));
    if ("refused" in asked) {
      if (saveStatus) saveStatus.textContent = asked.refused;
      return;
    }
    void saveView(data.case, csrf, asked.body).then((answer) => {
      if (!saveStatus) return;
      if ("refused" in answer) {
        saveStatus.textContent = answer.refused;
        return;
      }
      const link = el("a", SELECT_WORDS.open);
      link.href = answer.href;
      saveStatus.replaceChildren(el("span", answer.saved), document.createTextNode(" "), link);
      if (saveBox) saveBox.hidden = true;
      link.focus();
    });
  };
  saveBox?.querySelector('button[data-action="save-view"]')?.addEventListener("click", sendSave);
  saveBox?.querySelector('button[data-action="save-cancel"]')?.addEventListener("click", closeSave);
  saveName?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") sendSave();
    else if (event.key === "Escape") closeSave();
    else return;
    event.preventDefault();
  });
  const doAction = (action: SelectionAction): void => {
    if (action === "expand" && ring[0] !== undefined) expansion.expand(ring[0]);
    else if (action === "linksAmong") expansion.linksAmong([...ring]);
    else if (action === "saveView") openSave();
    else if (action === "clear") {
      ring = [];
      show();
      canvas.focus();
    }
  };

  // ------------------------------------------------------------------------------------------ the selection, the panel, the region
  const show = (): void => {
    const g = graph();
    if (handle) {
      const now = [...new Set([...(focused === null ? [] : [focused]), ...ring])].filter((id) => handle?.graph.hasNode(id));
      for (const id of lit) if (!now.includes(id) && handle.graph.hasNode(id)) handle.graph.setNodeAttribute(id, "highlighted", false);
      for (const id of now) handle.graph.setNodeAttribute(id, "highlighted", true);
      lit = now;
      handle.renderer.refresh();
    }
    const node = focused !== null && g?.hasNode(focused) ? g.getNodeAttribute(focused, "data") : undefined;
    if (panelLabel) panelLabel.textContent = node ? (labelOfId(focused as string) ?? "") : noneSelected;
    if (panelType) panelType.textContent = node ? node.type : "";
    if (announce) announce.textContent = node ? nodeSaid(node, g?.edges(focused as string).length ?? 0, LIVE_ACTION_WORDS) : "";
    canvas.setAttribute("data-selected", String(ring.length));
    drawBar();
    // The canvas's selection carried to the Matrix (`canvas-selection-carried-to-the-matrix`).
    selection.fromCanvas(ring);
    markSelected();
  };
  // The bar's Expand and Show links wait for the reader's level (GG2g1).
  expansion.onLevel(() => show());

  // ------------------------------------------------------------------------------------------ the live Matrix
  const entitiesBox = byId("live-matrix-entities");
  const linksBox = byId("live-matrix-links");
  const sortStatus = byId("live-matrix-sort-status");
  let entityIds: string[] = [];
  const drawTable = (box: HTMLElement | null, name: "entities" | "links", t: LiveTable, withShow: boolean): string[] => {
    if (!box) return [];
    box.replaceChildren();
    const table = el("table");
    table.className = "table govuk-table matrix-grid";
    table.id = `live-matrix-${name}-grid`;
    table.setAttribute("data-matrix", name);
    table.setAttribute("aria-describedby", "live-matrix-keys");
    table.append(el("caption", t.caption));
    const head = el("thead");
    const headRow = el("tr");
    for (const header of [...t.headers, ...(withShow ? ["On the graph"] : [])]) {
      const th = el("th", header);
      th.scope = "col";
      headRow.append(th);
    }
    head.append(headRow);
    const body = el("tbody");
    for (const row of t.rows) {
      const tr = el("tr");
      row.cells.forEach((cell, i) => {
        const c = i === 0 ? el("th", cell) : el("td", cell);
        if (i === 0) (c as HTMLTableCellElement).scope = "row";
        tr.append(c);
      });
      if (withShow) {
        const td = el("td");
        const button = el("button", "Show");
        button.type = "button";
        button.className = "btn btn--quiet";
        button.setAttribute("aria-label", `Show ${row.cells[0] ?? ""} on the graph`);
        // Show a row on the graph (`show-a-row-on-the-graph-by-keyboard`): the canvas's focus goes to the row's own item.
        button.addEventListener("click", () => {
          focused = row.id;
          show();
          canvas.setAttribute("data-shown", String(row.cells[0] ?? ""));
        });
        td.append(button);
        tr.append(td);
      }
      body.append(tr);
    }
    table.append(head, body);
    box.append(table);
    const pages = (rel: "next" | "prev"): void => {
      const key = name === "entities" ? "entityPage" : "linkPage";
      const now = query[key];
      const next = rel === "next" ? Math.min(t.pages, now + 1) : Math.max(1, now - 1);
      if (next === now) return;
      query = { ...query, [key]: next };
      redraw();
      document.querySelector<HTMLElement>(`#live-matrix-${name}-grid tbody th`)?.focus();
    };
    attachGrid(table, {
      turn: pages,
      // A row selected in the Matrix selects its item on the canvas (`selection-carried-to-the-canvas`), by the item's id.
      select: (place, add) => {
        const id = t.rows[place]?.id;
        if (id === undefined) return;
        if (name === "entities") {
          selection.fromRow(id, add);
          ring = selection.ids();
          focused = id;
          show();
        } else {
          const rows = table.tBodies[0]?.rows;
          if (rows) for (let i = 0; i < rows.length; i += 1) rows[i]?.setAttribute("aria-selected", i === place ? "true" : rows[i]?.getAttribute("aria-selected") === "true" && add ? "true" : "false");
        }
      },
    });
    return t.rows.map((r) => r.id);
  };
  const markSelected = (): void => {
    const rows = document.querySelector<HTMLTableElement>("#live-matrix-entities-grid")?.tBodies[0]?.rows;
    if (!rows) return;
    for (let i = 0; i < rows.length; i += 1) rows[i]?.setAttribute("aria-selected", selection.has(entityIds[i] ?? "") ? "true" : "false");
  };
  const redraw = (): void => {
    const g = graph();
    if (!g) return;
    const m = matrixOf(g, query, sorts.values());
    entityIds = drawTable(entitiesBox, "entities", m.entities, true);
    drawTable(linksBox, "links", m.links, false);
    markSelected();
  };
  const askSort = (kind: "strength" | "rarity"): void => {
    const g = graph();
    if (!g) return;
    void sorts.ask(kind, g).then((answer) => {
      if ("refused" in answer) {
        if (sortStatus) sortStatus.textContent = answer.refused;
        if (query.linkSort === kind) query = { ...query, linkSort: "type", linkOrder: "ascending" };
      } else {
        if (sortStatus) sortStatus.textContent = "";
        query = { ...query, linkSort: kind, linkOrder: "descending", linkPage: 1 };
      }
      redraw();
    });
  };
  region.querySelector<HTMLButtonElement>('button[data-action="sort-strength"]')?.addEventListener("click", () => askSort("strength"));
  region.querySelector<HTMLButtonElement>('button[data-action="sort-rarity"]')?.addEventListener("click", () => askSort("rarity"));

  // ------------------------------------------------------------------------------------------ the legend
  const legendBox = byId("live-graph-legend");
  const legendList = byId("live-graph-legend-types");
  const drawLegend = (): void => {
    if (!legendBox || !legendList) return;
    legendBox.setAttribute("data-position", legend.position);
    legendList.hidden = legend.folded;
    legendBox.querySelector('button[data-action="legend-fold"]')?.setAttribute("aria-expanded", String(!legend.folded));
    legendList.replaceChildren();
    for (const row of legend.types) {
      const li = el("li");
      const button = el("button", `${row.label} (${row.shown ? LIVE_ACTION_WORDS.shown : LIVE_ACTION_WORDS.leftOut})`);
      button.type = "button";
      button.className = "btn btn--quiet";
      button.setAttribute("aria-pressed", String(row.shown));
      button.addEventListener("click", () => {
        legend = legend.toggle(row.type);
        drawLegend();
        applyLegend();
        legendList.querySelectorAll("button")[legend.types.findIndex((t) => t.type === row.type)]?.focus();
      });
      li.append(button);
      legendList.append(li);
    }
  };
  legendBox?.querySelector('button[data-action="legend-fold"]')?.addEventListener("click", () => {
    legend = legend.fold();
    drawLegend();
  });
  legendBox?.querySelector('button[data-action="legend-move"]')?.addEventListener("click", () => {
    legend = legend.move();
    drawLegend();
  });

  // ------------------------------------------------------------------------------------------ the drawing
  const draw = (): void => {
    const store = graph();
    if (!store) return;
    if (!handle) {
      handle = mountGraph(
        canvas,
        { nodes: store.mapNodes((id, a) => ({ id, type: a.data.type })), edges: store.mapEdges((id, _a, source, target) => ({ id, source, target })) },
        { labelOf: (id) => labelOfId(id) },
      );
      wire(handle);
    } else {
      const drawn = handle.graph;
      drawn.forEachEdge((id) => {
        if (!store.hasEdge(id)) drawn.dropEdge(id);
      });
      drawn.forEachNode((id) => {
        if (!store.hasNode(id)) drawn.dropNode(id);
      });
      const nodes = store.filterNodes((id) => !drawn.hasNode(id)).map((id) => ({ id, type: store.getNodeAttribute(id, "data").type }));
      const edges = store.filterEdges((id) => !drawn.hasEdge(id)).map((id) => ({ id, source: store.source(id), target: store.target(id) }));
      void handle.expand({ nodes, edges }).then(() => {
        applyLegend();
        counts();
      });
    }
    legend = legendOf(store.mapEdges((_id, a) => a.data.type), legend.folded, legend.position, legend.hidden());
    drawLegend();
    applyLegend();
    counts();
    redraw();
    expansion.changed();
  };

  // ------------------------------------------------------------------------------------------ the canvas's keys
  const wire = (h: GraphHandle): void => {
    if (!canvas) return;
    const camera = h.renderer.getCamera();
    const showCamera = (): void => {
      canvas.setAttribute("data-camera-ratio", camera.ratio.toFixed(3));
      canvas.setAttribute("data-camera", `${camera.x.toFixed(3)},${camera.y.toFixed(3)},${camera.ratio.toFixed(3)}`);
    };
    camera.on("updated", showCamera);
    showCamera();
    const ZOOM_STEP = 1.5;
    const zoomIn = (): void => void camera.animate({ ratio: camera.getBoundedRatio(camera.ratio / ZOOM_STEP) }, { duration: 150 });
    const zoomOut = (): void => void camera.animate({ ratio: camera.getBoundedRatio(camera.ratio * ZOOM_STEP) }, { duration: 150 });
    const fit = (): void => void camera.animate({ x: 0.5, y: 0.5, ratio: 1, angle: 0 }, { duration: 150 });
    for (const button of Array.from(region?.querySelectorAll<HTMLButtonElement>(".live-graph__zoom button[data-action]") ?? [])) {
      const action = button.getAttribute("data-action");
      button.addEventListener("click", () => (action === "zoom-in" ? zoomIn() : action === "zoom-out" ? zoomOut() : fit()));
    }
    canvas.addEventListener("focus", () => {
      const g = graph();
      if (focused === null && g && g.order > 0) {
        focused = g.nodes()[0] as string;
        ring = [focused];
        show();
      }
    });
    h.renderer.on("clickNode", ({ node, event }) => {
      const original = event.original as MouseEvent;
      if (original.ctrlKey || original.metaKey) ring = ring.includes(node) ? ring.filter((id) => id !== node) : [...ring, node];
      else ring = [node];
      focused = node;
      show();
    });
    canvas.addEventListener("keydown", (event) => {
      const g = graph();
      if (!g) return;
      const ctrl = event.ctrlKey || event.metaKey;
      const across = event.key === "ArrowRight" || event.key === "ArrowLeft";
      const back = event.key === "ArrowLeft" || event.key === "ArrowUp";
      const neighbours = (id: string): string[] => [...new Set(g.edges(id).map((e) => (g.source(e) === id ? g.target(e) : g.source(e))).filter((other) => other !== id))];
      if (event.key === " " && !ctrl && focused !== null) {
        // Space adds the focused item to the selection, or takes it out (GG2g1, `space-toggle-ring-membership`).
        const at = focused;
        ring = ring.includes(at) ? ring.filter((id) => id !== at) : [...ring, at];
        show();
      } else if (event.key === "Delete" && link !== null) {
        // A link L reached is hidden for this reader alone (GG2g1, `delete-hides-selected-link`): nothing is sent.
        hiddenLinks.add(link);
        link = null;
        applyLegend();
        handle?.renderer.refresh();
      } else if (expansion.key(event)) {
        // Enter or the backslash: the expansion's (GG2f1a).
      } else if ((event.key === "+" || event.key === "=") && !ctrl) zoomIn();
      else if (event.key === "-" && !ctrl) zoomOut();
      else if ((event.key === "f" || event.key === "F") && !ctrl && !event.altKey) fit();
      else if ((event.key === "l" || event.key === "L") && !ctrl && focused !== null) {
        const own = g.edges(focused).map((id) => ({ id, type: g.getEdgeAttribute(id, "data").type, source: g.source(id), target: g.target(id) }));
        link = linkStep(own, focused, link);
        const reached = own.find((e) => e.id === link);
        if (reached && announce) announce.textContent = linkSaid(reached, labelOfId(reached.source) ?? "", labelOfId(reached.target) ?? "");
        canvas.setAttribute("data-link", reached ? String(own.indexOf(reached) + 1) : "");
      } else if (across && ctrl && event.shiftKey) {
        focused = cycle(g.nodes(), focused, back);
        link = null;
        show();
      } else if (across && ctrl) {
        if (ring.length > 0) {
          focused = cycle(ring, focused, back);
          link = null;
          show();
        }
      } else if (event.key.startsWith("Arrow") && !ctrl && !event.shiftKey && focused !== null) {
        const near = neighbours(focused);
        const next = near.length === 0 ? null : (back ? near[near.length - 1] : near[0]) ?? null;
        if (next !== null) {
          focused = next;
          link = null;
          show();
        }
      } else return;
      event.preventDefault();
    });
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
