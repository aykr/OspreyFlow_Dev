// The Map step's row template, drawn (slice IS4m2a; ADR-140 Amendment 23 point 9; ADR-152 decisions 1, 3 and 9; spec/09 §4: "the
// template looks like the thing it will produce"; Scenario MF, rows MF19 to MF27): a page entry of the graph module, built into the
// production bundle by `apps/pages/scripts/assets.mjs` under the `graph` folder's allowance, and loaded in the pipeline editor only
// while its Map step is open and read (`tree-govuk/studio/pipeline-canvas-module.njk`).
//
// It reads the template from the page's data block (`server/mapStep.ts`'s `drawnData`: the items, the links and the values the forms
// show for the current row, and nothing else) and draws it with `mountGraph`: each item a node coloured by its class's channel and
// labelled by its class, name and type; each link an arrow labelled by its type; a fuzzy match's SAME_AS in the muted colour, its
// label saying it is inferred. It reads nothing more and writes nothing: Enter on an element, or a click, sends the Map step's own
// action for it (`map:item:<ref>`, `map:link:<n>`) by one of the step's own forms, as its buttons would, so the fields open in the
// forms and there is no second editor.
//
// The keyboard: the drawing is a tab stop; the arrow keys move between its elements, each said in the region's live text; Enter acts.
// No inline style attribute and no markup written as a string (decision 3): text is set with `textContent`; the canvas's height is the
// stylesheet's (`.map-template__canvas`).
import { mountGraph } from "./index.js";

interface Element {
  id: string;
  label: string;
  said: string;
  inferred: boolean;
  action: string | null;
}
interface Item extends Element {
  class: string;
}
interface Link extends Element {
  from: string;
  to: string;
}
interface Drawn {
  page: string;
  items: Item[];
  links: Link[];
}

/** Each POLE class's colour channel, a `--ch-<name>` token of `packages/design/tokens.css`. */
const CHANNELS: Readonly<Record<string, string>> = { Person: "azure", Object: "ochre", Location: "jade", Event: "plum", Organisation: "indigo" };

function drawnData(): Drawn | undefined {
  const block = document.getElementById("page-data");
  if (!block) return undefined;
  try {
    const data = JSON.parse(block.textContent ?? "") as Drawn;
    return data.page === "map-template" && Array.isArray(data.items) && Array.isArray(data.links) ? data : undefined;
  } catch {
    return undefined;
  }
}

/** The Map step's own action, sent by one of its own forms with a submitter of that value, as the step's buttons send it. */
function act(action: string | null): void {
  if (action === null) return;
  const form = document.querySelector<HTMLButtonElement>("#map button[name='action'][value='mapclose']")?.form;
  if (!form) return;
  const button = document.createElement("button");
  button.type = "submit";
  button.name = "action";
  button.value = action;
  button.hidden = true;
  form.appendChild(button);
  form.requestSubmit(button);
}

const data = drawnData();
const container = document.getElementById("map-template-canvas");
const said = document.getElementById("map-template-said");
if (data !== undefined && container !== null && said !== null) {
  const fallback = container.parentElement?.querySelector<HTMLElement>(".map-template__fallback");
  if (fallback) fallback.hidden = true;
  // The items in a row, left to right, in the template's order; Sigma lays nothing out of its own.
  const place = new Map(data.items.map((item, i) => [item.id, { x: i * 100, y: (i % 2) * 40 }]));
  const classOf = new Map(data.items.map((item) => [item.id, item.class]));
  const handle = mountGraph(
    container,
    { nodes: data.items.map((item) => ({ id: item.id, type: item.class })), edges: data.links.map((link) => ({ id: link.id, source: link.from, target: link.to })) },
    { channels: CHANNELS, place: (id) => place.get(id), labelOf: (id) => data.items.find((item) => item.id === id)?.label },
  );
  const muted = getComputedStyle(container).getPropertyValue("--text-secondary").trim();
  for (const item of data.items) handle.graph.setNodeAttribute(item.id, "size", 12);
  for (const link of data.links) {
    if (!handle.graph.hasEdge(link.id)) continue;
    handle.graph.mergeEdgeAttributes(link.id, { type: "arrow", label: link.label, size: 2, ...(link.inferred && muted !== "" ? { color: muted } : {}) });
  }
  handle.renderer.refresh();

  // The keyboard: one stop; the arrows move between the elements, items then links; Enter acts.
  const elements: Element[] = [...data.items, ...data.links];
  let at = 0;
  container.tabIndex = 0;
  const say = (): void => {
    const element = elements[at];
    if (element === undefined) return;
    said.textContent = element.said;
    for (const item of data.items) handle.graph.setNodeAttribute(item.id, "highlighted", item.id === element.id);
    handle.renderer.refresh();
  };
  container.addEventListener("focus", say);
  container.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") at = Math.min(elements.length - 1, at + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") at = Math.max(0, at - 1);
    else if (event.key === "Home") at = 0;
    else if (event.key === "End") at = elements.length - 1;
    else if (event.key === "Enter") {
      event.preventDefault();
      return void act(elements[at]?.action ?? null);
    } else return;
    event.preventDefault();
    say();
  });
  handle.renderer.on("clickNode", ({ node }) => act(data.items.find((item) => item.id === node)?.action ?? null));
  handle.renderer.on("clickEdge", ({ edge }) => act(data.links.find((link) => link.id === edge)?.action ?? null));
  void classOf;
}
