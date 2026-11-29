// The Matrix view's rows — `02_GLASS_FRONTEND.md` §6 ("the Matrix view is not a novelty, it is the
// screen-reader-navigable rendering of the same data") and §2 rule 1 ("Graph, Map and Matrix are
// three renderings of the same graphology instance").
//
// Read from the graph it is given and nothing else: no request, no count from the server.
// What the reader may not see never reaches that graph (rule 3, in the adapter), so it cannot reach
// a row either, and the Glass learns no number about it (rule 7). A node the cross-filter dims stays
// a row, marked as dimmed, as it stays on the canvas (§2 rule 2).
//
// Moved here from `apps/workspace/src/matrix/` (slice GG2d, I11; behaviour unchanged) so the workspace's Matrix and the saved view
// page's are one set of rows, never two that can disagree. What a node is called is a parameter (`label`): the workspace names it as
// its canvas does (`canvas/nodeAttributes.ts`'s `nodeLabel`, with the browser's own label choice), the page by `namedLabel` or its type.
// A row is made by one function for each table (`entityRow`, `linkRow`), whether the rows come from the working set's graph
// (`entityRows`, `linkRows`: the workspace) or from an answer's own lists (`entityRowsOf`, `linkRowsOf`: the saved view page, whose server
// bundles no graph library), so the two can never shape a row differently.
import type { Edge, Node } from "../../../schemas/generated";
import type { ProvenanceState } from "../../../schemas/generated/Node";
import { linkTypeName, type NamedType } from "../canvas/linkLabel";
import type { WorkingSetGraph } from "../workingset/store";

/** How many rows a page of the Matrix shows. A longer view is paged, and says which rows are shown
 * (rule 2: never a silent cut). Small enough that a page draws well inside §5's budget at 50k. */
export const PAGE_SIZE = 100;

export interface EntityRow {
  id: string;
  /** The name the canvas draws for it (the analyst's chosen label, else the default). */
  name: string;
  type: string;
  /** The node's own protective marking, as the Inspector's badge shows it. */
  marking: string | null;
  provenance: ProvenanceState;
  /** Its links in this view — what the working set holds, never the store's count. */
  links: number;
  /** The cross-filter dims it on the canvas. */
  dimmed: boolean;
}

export interface LinkRow {
  id: string;
  /** The link type's label, as the canvas and the Inspector read it (ADR-091). */
  type: string;
  from: string;
  fromId: string;
  to: string;
  toId: string;
  marking: string | null;
  provenance: ProvenanceState;
  dimmed: boolean;
  /** ADR-139: its connection strength as the reader may see it, once worked out; else `null`. */
  strength: number | null;
  /** ADR-139: the shared-attribute rarity of its two ends, once worked out; else `null`. */
  rarity: number | null;
}

/** ADR-139's two values for the link table, by link id. */
export interface LinkValues {
  strength?: Readonly<Record<string, number>>;
  rarity?: Readonly<Record<string, number>>;
}

const NONE: ReadonlySet<string> = new Set();

/** What a row calls a node. */
export type NodeLabel = (node: Node) => string;

/** One entity's row: `links` is how many links it has in what the rows are read from. */
function entityRow(node: Node, links: number, label: NodeLabel, dimmed: ReadonlySet<string>): EntityRow {
  return {
    id: node.id,
    name: label(node),
    type: node.type,
    marking: node.handling?.classification ?? null,
    provenance: node.provenance.state,
    links,
    dimmed: dimmed.has(node.id),
  };
}

/** One link's row, its ends already named. */
function linkRow(
  edge: Edge,
  ends: { source: string; target: string; from: string; to: string },
  edgeTypes: readonly NamedType[],
  dimmed: ReadonlySet<string>,
  values: LinkValues,
): LinkRow {
  return {
    id: edge.id,
    type: linkTypeName(edge.type, edgeTypes),
    from: ends.from,
    fromId: ends.source,
    to: ends.to,
    toId: ends.target,
    marking: edge.handling?.classification ?? null,
    provenance: edge.provenance.state,
    dimmed: dimmed.has(edge.id),
    strength: values.strength?.[edge.id] ?? null,
    rarity: values.rarity?.[edge.id] ?? null,
  };
}

export function entityRows(
  graph: WorkingSetGraph,
  label: (node: Node) => string,
  dimmed: ReadonlySet<string> = NONE,
): EntityRow[] {
  return graph.mapNodes((id, attributes) => entityRow(attributes.data, graph.edges(id).length, label, dimmed));
}

/** The entities' rows from lists, in the order of `nodes`: a link counts once for each of its two ends, and once for an end linked to
 * itself, as the working set's graph counts it. Only a link whose two ends are among `nodes` is counted (the graph holds no other). */
export function entityRowsOf(
  nodes: readonly Node[],
  edges: readonly Edge[],
  label: NodeLabel,
  dimmed: ReadonlySet<string> = NONE,
): EntityRow[] {
  const held = new Set(nodes.map((node) => node.id));
  const counts = new Map<string, number>();
  for (const edge of edges) {
    if (!held.has(edge.source) || !held.has(edge.target)) continue;
    counts.set(edge.source, (counts.get(edge.source) ?? 0) + 1);
    if (edge.target !== edge.source) counts.set(edge.target, (counts.get(edge.target) ?? 0) + 1);
  }
  return nodes.map((node) => entityRow(node, counts.get(node.id) ?? 0, label, dimmed));
}

export function linkRows(
  graph: WorkingSetGraph,
  edgeTypes: readonly NamedType[],
  label: NodeLabel,
  dimmed: ReadonlySet<string> = NONE,
  values: LinkValues = {},
): LinkRow[] {
  // Each end's name is worked out once, not once per link (a busy node has thousands).
  const names = new Map<string, string>();
  const nameOf = (id: string): string => {
    let name = names.get(id);
    if (name === undefined) {
      name = label(graph.getNodeAttribute(id, "data"));
      names.set(id, name);
    }
    return name;
  };
  return graph.mapEdges((_id, attributes, source, target) =>
    linkRow(attributes.data, { source, target, from: nameOf(source), to: nameOf(target) }, edgeTypes, dimmed, values),
  );
}

/** The links' rows from lists, in the order of `edges`: only a link whose two ends are among `nodes` (the graph holds no other). */
export function linkRowsOf(
  nodes: readonly Node[],
  edges: readonly Edge[],
  edgeTypes: readonly NamedType[],
  label: NodeLabel,
  dimmed: ReadonlySet<string> = NONE,
  values: LinkValues = {},
): LinkRow[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const names = new Map<string, string>();
  const nameOf = (id: string): string => {
    let name = names.get(id);
    if (name === undefined) {
      name = label(byId.get(id) as Node);
      names.set(id, name);
    }
    return name;
  };
  return edges
    .filter((edge) => byId.has(edge.source) && byId.has(edge.target))
    .map((edge) => linkRow(edge, { source: edge.source, target: edge.target, from: nameOf(edge.source), to: nameOf(edge.target) }, edgeTypes, dimmed, values));
}

/** Provenance in words (rule 5: what a model proposed is labelled inferred until a person confirms
 * it). The canvas carries it by stroke; a table carries it by text. */
export function provenanceText(state: ProvenanceState): string {
  switch (state) {
    case "inferred":
      return "Inferred";
    case "unresolved":
      return "Unresolved";
    default:
      return "Asserted";
  }
}

export type SortDirection = "ascending" | "descending";

const COLLATOR = new Intl.Collator("en-GB", { numeric: true, sensitivity: "base" });

function compareValues(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  // A value not worked out (ADR-139's strength or rarity, `null`) compares as "", below every
  // number written out, so it sorts below every value worked out.
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return COLLATOR.compare(a == null ? "" : String(a), b == null ? "" : String(b));
}

/** Sorted by `key`, either way. Ties fall back to the name (or the From end), then the id, so a
 * re-sort never shuffles rows that compare equal. */
export function sortRows<R extends { id: string }>(
  rows: readonly R[],
  key: keyof R & string,
  direction: SortDirection,
): R[] {
  const sign = direction === "ascending" ? 1 : -1;
  const tie = (row: R): unknown => (row as { name?: unknown; from?: unknown }).name ?? (row as { from?: unknown }).from;
  return [...rows].sort(
    (a, b) =>
      sign * compareValues(a[key], b[key]) ||
      compareValues(tie(a), tie(b)) ||
      COLLATOR.compare(a.id, b.id),
  );
}

export interface Page<R> {
  rows: R[];
  /** Zero-based. */
  page: number;
  pages: number;
  /** One-based positions of the first and last row shown; both 0 when there are none. */
  first: number;
  last: number;
  total: number;
}

export function pageOf<R>(rows: readonly R[], page: number, size: number = PAGE_SIZE): Page<R> {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const at = Math.min(Math.max(0, page), pages - 1);
  const start = at * size;
  const shown = rows.slice(start, start + size);
  return {
    rows: shown,
    page: at,
    pages,
    first: total === 0 ? 0 : start + 1,
    last: start + shown.length,
    total,
  };
}

/** The page `id` is on, or `null` when no row has it. */
export function pageContaining<R extends { id: string }>(
  rows: readonly R[],
  id: string,
  size: number = PAGE_SIZE,
): number | null {
  const index = rows.findIndex((row) => row.id === id);
  return index < 0 ? null : Math.floor(index / size);
}
