/**
 * The saved view page's words and the views it is drawn from (slice GG2b; ADR-144 decision 2; ADR-152 decisions 1, 3, 5, 6 and 12; FUNCTIONS
 * row `saved-view`; scenario GV). Nothing here is a call or a right: a word, or a function from what the Conduit answered to what the
 * template, or the graph module, draws. The graph module (`modules/graph/saved-view.page.ts`) reads its view through this same reader, so
 * the canvas and the tables are drawn from one reading of the route's answer, never two.
 *
 * **The strict reader.** A body is read field by field against the route's models: `CaseViewOpened`, `CaseView` and `NodePosition`
 * (`packages/schemas/case_views.py`), `Node` and `Edge` (`packages/schemas/domain.py`) and the cap's `LimitExceeded`
 * (`services/api/working_set/models.py`). Every field the route sends must be there, of its type; a field the page leaves out is read only
 * as being of its kind. A body missing one, or with one of another shape, is not a view (`undefined`), said as "could not be read", never
 * as an empty graph or table (rule 2). So is a body that is not the one asked for (another case's view, or another view), one that names
 * an item or a link twice, one with a link whose end is not among the items sent (the page never looks an end up elsewhere), and one with
 * a saved place for an item it did not send.
 * **The field census.** `CENSUS` names, for each model, the fields the page draws, the fields it reads only to know the body is the one it
 * asked for (`checked`), and the fields it leaves out; Scenario GV's "Left out, by field name" sentence names the same, and
 * `tests/glass_trees/test_govuk_saved_view_scenario.py` holds them to the models' own fields.
 *
 * The views keep every item and link the Conduit sent, in the order it sent them: nothing here removes, sorts or counts but the rows of the
 * reader's own answer (decision 5; rule 3 stays with the Conduit and its adapters). The tables are cut into pages of `PAGE_SIZE` rows, and
 * each page says which rows it holds of how many were sent, with a link to the next and the previous (rule 2: never a silent slice).
 *
 * What it calls an item is the canvas's default label (`apps/workspace/src/canvas/labelChoices.ts`, `defaultLabel`), less its last
 * fall-back to the item's id (rule 7: no internal id in the page): an item with no name is "Unnamed <type>". Slice GG2d moves the
 * workspace's rule to the shared package, and this one goes with it. Plain words, British English.
 */

export const SAVED_VIEW_WORDS = {
  lede: "A saved view of this case, as the people who may see it saw it when it was saved. Nothing on this page changes it.",
  canvasLabel: "The saved view as a graph",
  canvasHelp:
    "Tab to the graph to start at its first item. Arrow keys follow a link; Ctrl and an arrow key moves within the selection; Ctrl, Shift and an arrow key walks every item. Plus and minus zoom, and F fits the graph to the view.",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Fit to view",
  drawing: "Drawing the graph…",
  panelTitle: "Selected item",
  panelItem: "Item",
  panelType: "Type",
  nothingSelected: "None selected",
  // The module's own read failing: the tables stay, and the page says why there is no graph.
  graphFailed: "The graph could not be drawn just now. The tables below show the same view.",
  graphEnded: "Your session has ended, so the graph could not be drawn. Sign in again to see it. The tables below show the view as it was when the page opened.",
  tablesSummary: "The graph as tables",
  nodesCaption: "Items in this view",
  nodeColumns: ["Item", "Type"],
  linksCaption: "Links in this view",
  linkColumns: ["From", "Link", "To"],
  range: (kind: "Nodes" | "Links", first: number, last: number, total: number): string =>
    `${kind} ${first.toLocaleString("en-GB")} to ${last.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")}`,
  // What is shown, never what is there: an item the reader may not see is in no table and no sentence (rule 3).
  noNodes: "No items in this view are shown.",
  noLinks: "No links in this view are shown.",
  previous: "Previous page",
  next: "Next page",
  pageOf: (page: number, pages: number): string => `Page ${page.toLocaleString("en-GB")} of ${pages.toLocaleString("en-GB")}`,
  missing: (n: number): string =>
    n === 1 ? "1 item in this view has been deleted since it was saved" : `${n.toLocaleString("en-GB")} items in this view have been deleted since it was saved`,
  tooLargeTitle: "This view is too large to show",
  // The canvas's figure for the cap (`apps/workspace/src/workingset/ViewOverCapDialog.tsx`, `figure`): the reader's own count.
  tooLarge: (wouldBe: number, kind: string, cap: number): string =>
    `Too many for the canvas: ${wouldBe.toLocaleString("en-GB")} ${kind} against a limit of ${cap.toLocaleString("en-GB")}. Nothing of this view is shown.`,
  kinds: { nodes: "nodes", edges: "links", pairs: "pairs" },
  whatYouCanDo: "The ways on from here",
  // The canvas prompt's choices (`apps/workspace/src/canvas/CapRefusalPrompt.tsx`), in words.
  optionWords: {
    save_as_view: "Save a smaller view: a view of this case that holds fewer items.",
    filter: "Narrow what is shown: some types of item, or a window of dates.",
    promote_to_batch: "Run it on the server as a batch job: its result opens as a saved view when it finishes.",
  },
  noPageYet: "None of these has a page in this service yet.",
  unreadable: "This view could not be read just now. Nothing is shown. Try again in a few minutes.",
  unnamed: (type: string): string => `Unnamed ${type}`,
  toCase: "Back to this case",
  back: "Back to Home",
} as const;

/** The words the graph module reads from the page's data block (decision 1: a module's words come from the page). */
export const MODULE_WORDS = {
  canvasLabel: SAVED_VIEW_WORDS.canvasLabel,
  drawing: SAVED_VIEW_WORDS.drawing,
  graphFailed: SAVED_VIEW_WORDS.graphFailed,
  graphEnded: SAVED_VIEW_WORDS.graphEnded,
  nothingSelected: SAVED_VIEW_WORDS.nothingSelected,
  link: "link",
  links: "links",
} as const;

/** The read-only canvas actions this page offers (the brief's item 5), each a `CANVAS_ACTIONS` id; nothing on a saved view writes. */
export const OFFERED_ACTIONS = ["zoom-in-and-out-by-keyboard", "fit-to-view-by-keyboard", "focus-establishes-ring", "tab-leaves-the-canvas", "ctrl-arrow-cycles-ring", "ctrl-shift-arrow-walks-every-node", "arrow-walk-forward", "arrow-walk-backward", "focused-node-is-announced"] as const;

/** Rows a page of each table holds (the brief's item 3). */
export const PAGE_SIZE = 100;

/** Each model the page reads: the fields it draws, the fields it only checks, and the fields it leaves out (Scenario GV names the same). */
export const CENSUS = {
  CaseViewOpened: { drawn: ["view", "nodes", "edges", "layout", "missing"], checked: [], left: ["annotations"] },
  CaseView: { drawn: ["name"], checked: ["id", "case_id"], left: ["created_by", "created_at", "shared", "chosen", "first_item", "filter", "window", "threshold", "drawing", "converted_from_case", "merged_load"] },
  NodePosition: { drawn: ["x", "y"], checked: [], left: [] },
  Node: { drawn: ["type", "properties"], checked: ["id"], left: ["provenance", "handling", "resolution", "audit", "datasets"] },
  Edge: { drawn: ["type", "source", "target"], checked: ["id"], left: ["properties", "interval", "occurrences", "weight", "weight_components", "basis", "provenance", "handling", "audit", "datasets"] },
  LimitExceeded: { drawn: ["cap_kind", "cap", "would_be", "options"], checked: ["error"], left: [] },
} as const;

/** A field of a model that is never on the wire (`exclude=True`): the reader does not ask for it. */
export const NOT_SENT: readonly string[] = ["Edge.weight_components"];

type Model = keyof typeof CENSUS;

/** Every field each model always sends: the strict reader asks for each one. */
export const REQUIRED = Object.fromEntries(
  Object.entries(CENSUS).map(([model, { drawn, checked, left }]) => [model, [...drawn, ...checked, ...left].filter((field) => !NOT_SENT.includes(`${model}.${field}`))]),
) as Record<Model, string[]>;

// The values each closed field may take: the models' own, which the scenario test holds these lists to.
export const OPTIONS = ["save_as_view", "filter", "promote_to_batch"] as const;
export const CAP_KINDS = ["nodes", "edges", "pairs"] as const;
export const BASES: readonly string[] = ["direct", "probabilistic"];

type Option = (typeof OPTIONS)[number];
type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isFilled = (value: unknown): value is string => isText(value) && value.length > 0;
const isTextOrNull = (value: unknown): boolean => value === null || isText(value);
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && (value as unknown[]).every(isText);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isCountOrNull = (value: unknown): boolean => value === null || isCount(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isNumberOrNull = (value: unknown): boolean => value === null || isNumber(value);
const isObjectOrNull = (value: unknown): boolean => value === null || isObject(value);
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const isTime = (value: unknown): value is string => isText(value) && MOMENT.test(value) && !Number.isNaN(new Date(value).getTime());

// Each field is checked for its type, and `undefined` is no required field's type, so a missing field is refused by the same check as a
// wrong one. `test/govuk/saved-view.test.ts` GV9 removes each field of `REQUIRED` in turn.

/** The address of a saved view, with the page of each table when it is not the first. */
export function savedViewHref(caseId: string, viewId: string, nodesPage = 1, linksPage = 1): string {
  let href = `/cases/views?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}`;
  if (nodesPage !== 1) href += `&nodes=${nodesPage}`;
  if (linksPage !== 1) href += `&links=${linksPage}`;
  return href;
}

// ------------------------------------------------------------------------------------------------ the models, read strictly

export interface ItemRead {
  id: string;
  type: string;
  label: string;
}

export interface LinkRead {
  id: string;
  type: string;
  source: string;
  target: string;
}

const NAME_KEYS = ["name", "title", "value_normalised"] as const;

/** What the page calls an item: the canvas's default label, never its id. */
export function labelOf(type: string, properties: Json): string {
  const text = (key: string): string | undefined => {
    const value = properties[key];
    return typeof value === "string" && value.trim() !== "" ? value : undefined;
  };
  const family = text("family_name");
  if (family !== undefined) {
    const given = text("given_names");
    return given !== undefined ? `${family}, ${given}` : family;
  }
  for (const key of NAME_KEYS) {
    const found = text(key);
    if (found !== undefined) return found;
  }
  return SAVED_VIEW_WORDS.unnamed(type);
}

function nodeOf(body: unknown): ItemRead | undefined {
  if (!isObject(body)) return undefined;
  const { id, type, properties, provenance, handling, resolution, audit, datasets } = body;
  if (!isFilled(id) || !isFilled(type) || !isObject(properties)) return undefined;
  if (!isObject(provenance) || !isObject(handling) || !isObject(resolution) || !isObject(audit) || !isTexts(datasets)) return undefined;
  return { id, type, label: labelOf(type, properties) };
}

function edgeOf(body: unknown): LinkRead | undefined {
  if (!isObject(body)) return undefined;
  const { id, type, source, target, properties, interval, occurrences, weight, basis, provenance, handling, audit, datasets } = body;
  if (!isFilled(id) || !isFilled(type) || !isFilled(source) || !isFilled(target) || !isObject(properties) || !isObjectOrNull(interval)) return undefined;
  if (!isCount(occurrences) || !isNumber(weight) || !(basis === null || BASES.includes(basis as string))) return undefined;
  if (!isObject(provenance) || !isObject(handling) || !isObject(audit) || !isTexts(datasets)) return undefined;
  return { id, type, source, target };
}

/** A view as answered, of the case and view asked for; its name, or `undefined` when it is not one. */
function caseViewOf(body: unknown, caseId: string, viewId: string): string | undefined {
  if (!isObject(body)) return undefined;
  const { id, case_id, name, created_by, created_at, shared, chosen, first_item, filter, window, threshold, drawing, converted_from_case, merged_load } = body;
  if (id !== viewId || case_id !== caseId || !isFilled(name) || !isText(created_by) || !isTime(created_at) || typeof shared !== "boolean") return undefined;
  if (!isCountOrNull(chosen) || !isTextOrNull(first_item) || !isObjectOrNull(filter) || !isObjectOrNull(window) || !isNumberOrNull(threshold)) return undefined;
  if (typeof drawing !== "boolean" || !isTextOrNull(converted_from_case) || !isTextOrNull(merged_load)) return undefined;
  return name;
}

function each<T>(body: unknown, read: (row: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: T[] = [];
  for (const row of body as unknown[]) {
    const one = read(row);
    if (one === undefined) return undefined;
    out.push(one);
  }
  return out;
}

export interface OpenedRead {
  name: string;
  nodes: ItemRead[];
  edges: LinkRead[];
  /** Each sent item's saved place, where the route sent one. */
  layout: ReadonlyMap<string, { x: number; y: number }>;
  missing: number;
}

/** The route's answer for this case and view (`CaseViewOpened`), read strictly; `undefined` when it is not one (said as a failure). */
export function readOpened(caseId: string, viewId: string, body: unknown): OpenedRead | undefined {
  if (!isObject(body)) return undefined;
  const { view, nodes, edges, layout, missing, annotations } = body;
  const name = caseViewOf(view, caseId, viewId);
  const nodesRead = each(nodes, nodeOf);
  const edgesRead = each(edges, edgeOf);
  if (name === undefined || nodesRead === undefined || edgesRead === undefined || !isObject(layout) || !isCount(missing) || !Array.isArray(annotations)) return undefined;
  if (!(annotations as unknown[]).every(isObject)) return undefined;
  const ids = new Set(nodesRead.map((node) => node.id));
  if (ids.size !== nodesRead.length || new Set(edgesRead.map((edge) => edge.id)).size !== edgesRead.length) return undefined;
  for (const edge of edgesRead) if (!ids.has(edge.source) || !ids.has(edge.target)) return undefined;
  const places = new Map<string, { x: number; y: number }>();
  for (const [id, place] of Object.entries(layout)) {
    if (!ids.has(id) || !isObject(place) || Object.keys(place).length !== 2 || !isNumber(place["x"]) || !isNumber(place["y"])) return undefined;
    places.set(id, { x: place["x"], y: place["y"] });
  }
  return { name, nodes: nodesRead, edges: edgesRead, layout: places, missing };
}

// ------------------------------------------------------------------------------------------------ the tables

export interface Pager {
  /** "Nodes 1 to 100 of 4,213", or `undefined` for an empty table. */
  range: string | undefined;
  pageOf: string | undefined;
  previous: string | undefined;
  next: string | undefined;
}

export interface TablesView {
  kind: "view";
  name: string;
  missing: string | undefined;
  nodes: { label: string; type: string }[];
  links: { from: string; type: string; to: string }[];
  nodesPager: Pager;
  linksPager: Pager;
}

const pagesOf = (total: number): number => Math.max(1, Math.ceil(total / PAGE_SIZE));

/**
 * The view as the template draws it, the items' table at page `nodesPage` and the links' at `linksPage`; `undefined` when either page is
 * past its table's last (the page is then the 404 page: a page number names nothing there).
 */
export function tablesView(caseId: string, viewId: string, opened: OpenedRead, nodesPage: number, linksPage: number): TablesView | undefined {
  if (nodesPage > pagesOf(opened.nodes.length) || linksPage > pagesOf(opened.edges.length)) return undefined;
  const labels = new Map(opened.nodes.map((node) => [node.id, node.label]));
  const pager = (kind: "Nodes" | "Links", total: number, page: number, href: (p: number) => string): Pager => {
    if (total === 0) return { range: undefined, pageOf: undefined, previous: undefined, next: undefined };
    const first = (page - 1) * PAGE_SIZE + 1;
    const last = Math.min(total, page * PAGE_SIZE);
    const pages = pagesOf(total);
    return {
      range: SAVED_VIEW_WORDS.range(kind, first, last, total),
      pageOf: pages > 1 ? SAVED_VIEW_WORDS.pageOf(page, pages) : undefined,
      previous: page > 1 ? href(page - 1) : undefined,
      next: page < pages ? href(page + 1) : undefined,
    };
  };
  const slice = <T>(rows: readonly T[], page: number): T[] => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return {
    kind: "view",
    name: opened.name,
    missing: opened.missing > 0 ? SAVED_VIEW_WORDS.missing(opened.missing) : undefined,
    nodes: slice(opened.nodes, nodesPage).map((node) => ({ label: node.label, type: node.type })),
    links: slice(opened.edges, linksPage).map((edge) => ({ from: labels.get(edge.source) as string, type: edge.type, to: labels.get(edge.target) as string })),
    nodesPager: pager("Nodes", opened.nodes.length, nodesPage, (p) => savedViewHref(caseId, viewId, p, linksPage)),
    linksPager: pager("Links", opened.edges.length, linksPage, (p) => savedViewHref(caseId, viewId, nodesPage, p)),
  };
}

export interface LimitView {
  kind: "too-large";
  says: string;
  options: string[];
}

/** The working-set cap's typed refusal (`LimitExceeded`, a 409) as the page says it, or `undefined` when the body is not one. */
export function limitView(body: unknown): LimitView | undefined {
  if (!isObject(body)) return undefined;
  const { error, cap_kind, cap, would_be, options } = body;
  if (error !== "limit_exceeded" || !CAP_KINDS.some((kind) => kind === cap_kind) || !isCount(cap) || !isCount(would_be)) return undefined;
  if (!Array.isArray(options) || options.length !== OPTIONS.length || !OPTIONS.every((option) => (options as unknown[]).includes(option))) return undefined;
  return {
    kind: "too-large",
    says: SAVED_VIEW_WORDS.tooLarge(would_be, SAVED_VIEW_WORDS.kinds[cap_kind as (typeof CAP_KINDS)[number]], cap),
    options: (options as Option[]).map((option) => SAVED_VIEW_WORDS.optionWords[option]),
  };
}
