/**
 * The Matrix on the saved view page: its words and the view it is drawn from (slice GG2d; `spec/02_GLASS_FRONTEND.md` §6's Matrix; the
 * owner, 26 November 2026: "The Matrix is GG2d's"; O2 (a) of 28 November; scenario GV, rows GV17 to GV28). Nothing here is a call: a word,
 * or a function from the view's own answer (read strictly by `savedViewWords.ts`) and the page's address to what the template draws.
 *
 * Two tables, *Entities* and *Links*, with `spec/02`'s columns. Their rows are the shared package's (`entityRows`, `linkRows`,
 * `sortRows` and `pageOf`, moved from the workspace's Matrix in this slice), built from the view's own lists (`entityRowsOf`, `linkRowsOf`), so
 * the workspace's Matrix and this one name, sort and page a row alike. What an item is called is `labelOf` (the default label, or its
 * type: never its id). Each column's header is a link that sorts the whole set by it, then pages it (rule 2); the caption says how it
 * is sorted and which rows are shown, in the workspace's words. A row's `data-id` is its place in the route's answer (`e<n>`, `l<n>`),
 * never an item's or a link's id (rule 7), for the grid module (`modules/matrix.ts`) to read.
 *
 * **Left out on a saved view** (O2 (a)): sorting links by connection strength and rarity. Both routes work over the case's working set,
 * so the figures would change with whatever it holds that minute; the page says so in words, and GG2e2's live Matrix offers it.
 * *Expand* and *Show on the graph* are GG2f1's and GG2e2's.
 */
import { entityRowsOf, linkRowsOf, pageOf, sortRows } from "@ospreyflow/glass-shared";
import type { EntityRow, LinkRow, SortDirection } from "@ospreyflow/glass-shared";

// A node and a link as the package's own `entityRowsOf` takes them: the generated `Node` and `Edge` in the package, the parts the page
// reads in the compiled service's declaration of it (`server/types/glassShared.d.ts`). Typed by the function, so both fit.
type GraphNode = Parameters<typeof entityRowsOf>[0][number];
type GraphEdge = Parameters<typeof entityRowsOf>[1][number];

import type { OpenedRead } from "./savedViewWords.js";
import { SAVED_VIEW_WORDS } from "./savedViewWords.js";

const COUNT = new Intl.NumberFormat("en-GB");

/** Where an item or a link came from, in plain words (REQ-058), in place of `provenanceText`'s "Asserted", "Inferred" and "Unresolved".
 * What a model proposed still says so until a person confirms it (rule 5). */
export function provenanceWords(state: string): string {
  switch (state) {
    case "inferred":
      return "Inferred by a model, not yet confirmed";
    case "unresolved":
      return "Not yet matched";
    default:
      return "Recorded";
  }
}

export const MATRIX_WORDS = {
  heading: "Matrix",
  skip: "Skip to the Matrix",
  keys:
    "Each table is a grid: Tab reaches it once. The arrow keys move between cells; Home and End go to the ends of a row, and with Ctrl to the first and last cell; Page Down and Page Up turn the page; Enter on a column's heading sorts by it; Enter selects a row, and Space adds it to the selection or takes it out.",
  strengthLeftOut: "Sorting links by connection strength is offered on the live graph.",
  // Batch 2 (0.7.5, REQ-058): plain words in place of internal ones, in both matrices (the live graph's imports these).
  entities: "Items",
  provenance: "Where it came from",
  links: "Links",
  noEntities: SAVED_VIEW_WORDS.noNodes,
  noLinks: SAVED_VIEW_WORDS.noLinks,
  previous: SAVED_VIEW_WORDS.previous,
  next: SAVED_VIEW_WORDS.next,
  noName: SAVED_VIEW_WORDS.unnamed,
  /** The workspace Matrix's caption (`apps/workspace/src/matrix/MatrixView.tsx`), word for word. */
  caption: (title: string, total: number, sortedBy: string, how: string, first: number, last: number): string =>
    `${title} in this view, ${COUNT.format(total)}. Sorted by ${sortedBy.toLowerCase()}, ${how}. Rows ${COUNT.format(first)} to ${COUNT.format(last)} of ${COUNT.format(total)}.`,
} as const;

/** The `MATRIX_ACTIONS` ids the view's Matrix offers (the brief's item 4), each proved by `keyboard/view-matrix.spec.ts`. */
export const OFFERED_MATRIX_ACTIONS = ["reach-the-matrix-view-by-keyboard", "move-between-cells-by-keyboard", "select-a-row-by-keyboard", "add-a-row-to-the-selection-by-keyboard", "sort-a-column-by-keyboard", "turn-the-page-by-keyboard", "select-a-link-row-by-keyboard"] as const;

/** The `MATRIX_ACTIONS` ids it does not offer, each with the slice that will: the live canvas's, and the strength sort (O2 (a)). */
export const NOT_OFFERED_MATRIX_ACTIONS = {
  "selection-carried-to-the-canvas": "GG2e2",
  "canvas-selection-carried-to-the-matrix": "GG2e2",
  "expand-from-a-row-by-keyboard": "GG2e2",
  "show-a-row-on-the-graph-by-keyboard": "GG2e2",
  "sort-links-by-strength-and-rarity-by-keyboard": "GG2e2",
} as const;

interface Column<R> {
  key: keyof R & string;
  header: string;
  numeric?: boolean;
  cell: (row: R) => string;
}

export const ENTITY_COLUMNS: readonly Column<EntityRow>[] = [
  { key: "name", header: "Name", cell: (r) => r.name },
  { key: "type", header: "Type", cell: (r) => r.type },
  { key: "marking", header: "Marking", cell: (r) => r.marking ?? "" },
  { key: "provenance", header: "Where it came from", cell: (r) => provenanceWords(r.provenance) },
  { key: "links", header: "Links in view", numeric: true, cell: (r) => COUNT.format(r.links) },
];

export const LINK_COLUMNS: readonly Column<LinkRow>[] = [
  { key: "type", header: "Link", cell: (r) => r.type },
  { key: "from", header: "From", cell: (r) => r.from },
  { key: "to", header: "To", cell: (r) => r.to },
  { key: "marking", header: "Marking", cell: (r) => r.marking ?? "" },
  { key: "provenance", header: "Where it came from", cell: (r) => provenanceWords(r.provenance) },
];

export const ENTITY_SORTS: readonly string[] = ENTITY_COLUMNS.map((c) => c.key);
export const LINK_SORTS: readonly string[] = LINK_COLUMNS.map((c) => c.key);
export const ORDERS: readonly SortDirection[] = ["ascending", "descending"];

/** What the address asks of the Matrix: each table's page and sort. The defaults are the workspace's: by the first column, A to Z. */
export interface MatrixQuery {
  entities: number;
  links: number;
  sort: string;
  order: SortDirection;
  linksort: string;
  linkorder: SortDirection;
}

export const DEFAULT_QUERY: MatrixQuery = { entities: 1, links: 1, sort: "name", order: "ascending", linksort: "type", linkorder: "ascending" };

/** The address of the view with this Matrix state, each value left out where it is the default. */
export function matrixHref(caseId: string, viewId: string, query: MatrixQuery): string {
  let href = `/cases/views?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}`;
  if (query.entities !== 1) href += `&entities=${query.entities}`;
  if (query.links !== 1) href += `&links=${query.links}`;
  if (query.sort !== DEFAULT_QUERY.sort || query.order !== DEFAULT_QUERY.order) href += `&sort=${query.sort}&order=${query.order}`;
  if (query.linksort !== DEFAULT_QUERY.linksort || query.linkorder !== DEFAULT_QUERY.linkorder) href += `&linksort=${query.linksort}&linkorder=${query.linkorder}`;
  return href;
}

export interface MatrixHeader {
  header: string;
  href: string;
  /** `aria-sort` on the sorted column alone. */
  sort: SortDirection | undefined;
}

export interface MatrixTable {
  caption: string;
  headers: MatrixHeader[];
  rows: { dataId: string; from?: string; to?: string; cells: string[]; risk?: { href: string; words: string; name: string } }[];
  /** GG3d3: the column of each item's neighbourhood risk link, drawn for a holder of `trace_ownership` alone. */
  riskHead?: string;
  previous: string | undefined;
  next: string | undefined;
}

export interface MatrixView {
  entities: MatrixTable | undefined;
  links: MatrixTable | undefined;
}

/** How a column's sort reads: "A to Z" for words, "fewest first" for a count (the workspace Matrix's `sortWords`). */
const sortWords = (numeric: boolean | undefined, direction: SortDirection): string =>
  numeric ? (direction === "ascending" ? "fewest first" : "most first") : direction === "ascending" ? "A to Z" : "Z to A";

/**
 * The Matrix as the template draws it; `undefined` when a page asked for is past its table's last (the 404 page). A table with no row is
 * `undefined`, and the page says so in words.
 */
export function matrixView(caseId: string, viewId: string, opened: OpenedRead, query: MatrixQuery): MatrixView | undefined {
  const label = (node: object): string => (node as { label: string }).label;
  // The view's own answer as the working set's graph holds one: each element's own fields the rows read, and its label as the page says it.
  const nodes = opened.nodes.map((n) => ({ id: n.id, type: n.type, properties: n.properties, label: n.label, handling: { classification: n.marking }, provenance: { state: n.provenance } }) as unknown as GraphNode);
  const edges = opened.edges.map((e) => ({ id: e.id, type: e.type, source: e.source, target: e.target, handling: { classification: e.marking }, provenance: { state: e.provenance } }) as unknown as GraphEdge);
  const nodePlace = new Map(opened.nodes.map((n, i) => [n.id, i]));
  const edgePlace = new Map(opened.edges.map((e, i) => [e.id, i]));

  function build<R extends { id: string }>(
    title: string,
    all: readonly R[],
    columns: readonly Column<R>[],
    page: number,
    sortKey: string,
    order: SortDirection,
    at: (s: MatrixQuery) => MatrixQuery,
    toQuery: (key: string, order: SortDirection) => Partial<MatrixQuery>,
    rowOf: (row: R) => { dataId: string; from?: string; to?: string },
  ): MatrixTable | undefined | "past" {
    const column = columns.find((c) => c.key === sortKey) as Column<R>;
    const sorted = sortRows(all, column.key, order);
    const shown = pageOf(sorted, page - 1);
    if (page > shown.pages) return "past";
    if (all.length === 0) return undefined;
    const here = at(query);
    return {
      caption: MATRIX_WORDS.caption(title, shown.total, column.header, sortWords(column.numeric, order), shown.first, shown.last),
      headers: columns.map((c) => {
        const sorting = c.key === sortKey;
        const next = sorting && order === "ascending" ? "descending" : "ascending";
        return { header: c.header, href: matrixHref(caseId, viewId, { ...here, ...toQuery(c.key, next) }), sort: sorting ? order : undefined };
      }),
      rows: shown.rows.map((row) => ({ ...rowOf(row), cells: columns.map((c) => c.cell(row)) })),
      previous: shown.page > 0 ? matrixHref(caseId, viewId, { ...here, ...pageTo(title, page - 1) }) : undefined,
      next: shown.page < shown.pages - 1 ? matrixHref(caseId, viewId, { ...here, ...pageTo(title, page + 1) }) : undefined,
    };
  }
  const pageTo = (title: string, page: number): Partial<MatrixQuery> => (title === MATRIX_WORDS.entities ? { entities: page } : { links: page });

  const entities = build(
    MATRIX_WORDS.entities,
    entityRowsOf(nodes, edges, label),
    ENTITY_COLUMNS,
    query.entities,
    query.sort,
    query.order,
    (s) => s,
    (key, order) => ({ sort: key, order, entities: 1 }),
    (row) => ({ dataId: `e${nodePlace.get(row.id) as number}` }),
  );
  const links = build(
    MATRIX_WORDS.links,
    // Each link by its type's label (`linkTypeName`, ADR-091), with no ontology read: the page asks nothing beyond the view.
    linkRowsOf(nodes, edges, [], label),
    LINK_COLUMNS,
    query.links,
    query.linksort,
    query.linkorder,
    (s) => s,
    (key, order) => ({ linksort: key, linkorder: order, links: 1 }),
    (row) => ({ dataId: `l${edgePlace.get(row.id) as number}`, from: `e${nodePlace.get(row.fromId) as number}`, to: `e${nodePlace.get(row.toId) as number}` }),
  );
  if (entities === "past" || links === "past") return undefined;
  return { entities, links };
}
