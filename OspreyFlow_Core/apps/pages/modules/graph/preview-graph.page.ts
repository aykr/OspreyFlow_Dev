// The graph preview, drawn (slice PV2; ADR-140 Amendment 23 point 9; ADR-152 decisions 1, 3 and 9; spec/09 §1.5, item 9; Scenario PD,
// rows PD39 to PD46): a page entry of the graph module, built into the production bundle by `apps/pages/scripts/assets.mjs` under the
// `graph` folder's allowance, and loaded on a target's Preview only with its data block (`tree-govuk/studio/pipeline-canvas-module.njk`).
//
// It reads what the dry run would make from the page's data block (`server/pipelinePreview.ts`'s `previewGraphOf`: the report's own
// nodes and links, type by type no more than its tables count, re-keyed and labelled so no identifier reaches the page) and draws it
// read-only with `mountGraph`. It reads nothing more and writes nothing. The keyboard: the drawing is a tab stop; the arrow keys, Home
// and End reach every node and then every link, each said in the region's live text by its label and type.
//
// No inline style attribute and no markup written as a string (decision 3): text is set with `textContent`; the height is the
// stylesheet's.
import { mountGraph } from "./index.js";

interface Drawn {
  page: string;
  nodes: { id: string; type: string; label: string; said: string }[];
  edges: { id: string; source: string; target: string; type: string; label: string; said: string }[];
}

/** Each POLE type's colour channel where the preview's types are the POLE classes' own, else the module's default colour. */
const CHANNELS: Readonly<Record<string, string>> = { Person: "azure", Object: "ochre", Location: "jade", Event: "plum", Organisation: "indigo", Delivery: "plum", Depot: "jade" };

function drawnData(): Drawn | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as Drawn;
    return data.page === "preview-graph" && Array.isArray(data.nodes) && Array.isArray(data.edges) ? data : undefined;
  } catch {
    return undefined;
  }
}

const data = drawnData();
const container = document.getElementById("preview-graph-canvas");
const said = document.getElementById("preview-graph-said");
if (data !== undefined && container !== null && said !== null) {
  const fallback = container.parentElement?.querySelector<HTMLElement>(".preview-graph__fallback");
  if (fallback) fallback.hidden = true;
  const place = new Map(data.nodes.map((n, i) => [n.id, { x: (i % 6) * 90, y: Math.floor(i / 6) * 70 }]));
  const handle = mountGraph(
    container,
    { nodes: data.nodes.map((n) => ({ id: n.id, type: n.type })), edges: data.edges.map((e) => ({ id: e.id, source: e.source, target: e.target })) },
    { channels: CHANNELS, place: (id) => place.get(id), labelOf: (id) => data.nodes.find((n) => n.id === id)?.label },
  );
  for (const n of data.nodes) handle.graph.setNodeAttribute(n.id, "size", 10);
  for (const e of data.edges) if (handle.graph.hasEdge(e.id)) handle.graph.mergeEdgeAttributes(e.id, { type: "arrow", label: e.type, size: 2 });
  handle.renderer.refresh();

  // The keyboard: one stop; the arrows reach every node, then every link, each said.
  const elements = [...data.nodes.map((n) => ({ id: n.id, said: n.said, node: true })), ...data.edges.map((e) => ({ id: e.id, said: e.said, node: false }))];
  let at = 0;
  container.tabIndex = 0;
  const say = (): void => {
    const element = elements[at];
    if (element === undefined) return;
    said.textContent = element.said;
    for (const n of data.nodes) handle.graph.setNodeAttribute(n.id, "highlighted", element.node && n.id === element.id);
    handle.renderer.refresh();
  };
  container.addEventListener("focus", say);
  container.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") at = Math.min(elements.length - 1, at + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") at = Math.max(0, at - 1);
    else if (event.key === "Home") at = 0;
    else if (event.key === "End") at = elements.length - 1;
    else return;
    event.preventDefault();
    say();
  });
}
