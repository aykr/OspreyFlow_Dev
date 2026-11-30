/**
 * Where each box of a pipeline sits on its canvas (slice IS4g1; ADR-108 phase A; ADR-140 Amendment 23 points 1 to 3 and 9).
 *
 * `pipelineLayout` is **ported, not moved**, from the workspace's `apps/workspace/src/ingest/dag/pipelineLayout.ts` (that file is
 * unchanged): columns by longest path from a root (a stage draws right of everything that feeds it), rows in the node list's own
 * stable order. `pipelineLayout.test.ts` runs React's own cases against it.
 *
 * `canvasLayout` is the owner's drawing (29 November 2026), built on it, for the GOV.UK tree's server-drawn canvas (IS4g1) and the
 * dataset map's lines (DM1):
 *  - the stored nodes the drawing does not show are folded out: the domain root, each source's profile and the map. A line that
 *    ran through one runs past it, from what fed it to what it fed;
 *  - the row template's items stand in a column after the last transformation, and its links in a column after the items, each
 *    link drawn joined from its two items; the one table every item and link reads (Amendment 23 point 3) is the line from the last
 *    step (or each source, with no step) into each item;
 *  - the load is the end box, after everything else.
 * Pure: a layout is a unit-tested fact, not a renderer's accident.
 */

export interface LayoutNode {
  id: string;
  kind?: string;
}
export interface LayoutGraph {
  nodes?: LayoutNode[];
  edges?: { source: string; target: string }[];
}

export interface PlacedNode {
  id: string;
  column: number;
  row: number;
}

export function pipelineLayout(graph: LayoutGraph): PlacedNode[] {
  // The generated types leave the lists optional (they default server-side); absent means empty.
  const allNodes = graph.nodes ?? [];
  const allEdges = graph.edges ?? [];
  const feeders = new Map<string, string[]>();
  for (const edge of allEdges) {
    const into = feeders.get(edge.target) ?? [];
    into.push(edge.source);
    feeders.set(edge.target, into);
  }
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  function depthOf(id: string): number {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0; // a cycle never reaches the canvas (validation), but never hang
    visiting.add(id);
    const above = (feeders.get(id) ?? []).map(depthOf);
    const found = above.length === 0 ? 0 : Math.max(...above) + 1;
    visiting.delete(id);
    depth.set(id, found);
    return found;
  }
  const rows = new Map<number, number>();
  return allNodes.map((node) => {
    const column = depthOf(node.id);
    const row = rows.get(column) ?? 0;
    rows.set(column, row + 1);
    return { id: node.id, column, row };
  });
}

// ------------------------------------------------------------------------------------------------ the owner's drawing (IS4g1)

/** The stored nodes the drawing folds out (Amendment 23 point 2): they are kept as stored, and not drawn. */
export const FOLDED_KINDS: readonly string[] = ["domain_model", "profile", "map"];
const STAGING = new Set(["lookup", "join", "filter", "derive", "union", "dedupe", "sql", "fuzzy_match"]);
const EXPERT = new Set(["sql", "fuzzy_match"]);

export interface CanvasBox {
  /** `step:<id>`, `item:<n>`, `link:<n>` (counted from 1, as the drawer's addresses are), or `end:<id>` for the load. */
  key: string;
  kind: "step" | "item" | "link" | "end";
  /** The stored node's id for a step or the end, else the item's ref or the link's place. */
  id: string;
  nodeKind: string;
  column: number;
  row: number;
  expert: boolean;
}
export interface CanvasLine {
  from: string;
  to: string;
}
export interface CanvasLayout {
  boxes: CanvasBox[];
  lines: CanvasLine[];
  columns: number;
  rows: number;
}

/** The template's items and links, by ref and ends: what the canvas draws of it. */
export interface CanvasTemplate {
  entities: { ref: string }[];
  edges: { from: string; to: string }[];
}

export function canvasLayout(graph: LayoutGraph, template: CanvasTemplate | null): CanvasLayout {
  const nodes = graph.nodes ?? [];
  const kindOf = new Map(nodes.map((n) => [n.id, n.kind ?? ""]));
  const folded = (id: string): boolean => FOLDED_KINDS.includes(kindOf.get(id) ?? "");
  const feeders = new Map<string, string[]>();
  for (const e of graph.edges ?? []) feeders.set(e.target, [...(feeders.get(e.target) ?? []), e.source]);
  /** What feeds a box once the folded nodes are folded out: through each folded feeder to what fed it, once each. */
  const realFeeders = (id: string): string[] => {
    const found: string[] = [];
    const seen = new Set<string>();
    const walk = (at: string): void => {
      for (const f of feeders.get(at) ?? []) {
        if (seen.has(f)) continue;
        seen.add(f);
        if (folded(f)) walk(f);
        else if (kindOf.has(f)) found.push(f);
      }
    };
    walk(id);
    return found;
  };
  const shown = nodes.filter((n) => !folded(n.id) && n.kind !== "load");
  const loads = nodes.filter((n) => n.kind === "load");
  const reduced: LayoutGraph = {
    nodes: shown,
    edges: shown.flatMap((n) => realFeeders(n.id).filter((f) => kindOf.get(f) !== "load").map((f) => ({ source: f, target: n.id }))),
  };
  const placed = pipelineLayout(reduced);
  const boxes: CanvasBox[] = placed.map((p) => {
    const kind = kindOf.get(p.id) ?? "";
    return { key: `step:${p.id}`, kind: "step", id: p.id, nodeKind: kind, column: p.column, row: p.row, expert: EXPERT.has(kind) };
  });
  const lines: CanvasLine[] = (reduced.edges ?? []).map((e) => ({ from: `step:${e.source}`, to: `step:${e.target}` }));
  let next = boxes.length === 0 ? 0 : Math.max(...boxes.map((b) => b.column)) + 1;

  // The one table every target reads: the last step's (the step no other step reads), or each source's rows with no step.
  const steps = shown.filter((n) => STAGING.has(n.kind ?? ""));
  const readBySteps = new Set(reduced.edges?.filter((e) => STAGING.has(kindOf.get(e.target) ?? "")).map((e) => e.source) ?? []);
  const last = steps.find((s) => !readBySteps.has(s.id));
  const tables = last !== undefined ? [last.id] : shown.filter((n) => n.kind === "source").map((n) => n.id);

  const items = template?.entities ?? [];
  const links = template?.edges ?? [];
  const itemKey = new Map(items.map((e, at) => [e.ref, `item:${at + 1}`]));
  let tail: string[] = tables.map((t) => `step:${t}`);
  if (items.length > 0) {
    const column = next++;
    items.forEach((e, at) => boxes.push({ key: `item:${at + 1}`, kind: "item", id: e.ref, nodeKind: "item", column, row: at, expert: false }));
    for (const t of tables) for (const e of items) lines.push({ from: `step:${t}`, to: itemKey.get(e.ref) as string });
    tail = items.map((e) => itemKey.get(e.ref) as string);
  }
  if (links.length > 0) {
    const column = next++;
    links.forEach((l, at) => {
      boxes.push({ key: `link:${at + 1}`, kind: "link", id: String(at + 1), nodeKind: "link", column, row: at, expert: false });
      for (const end of [l.from, l.to]) {
        const from = itemKey.get(end);
        if (from !== undefined && !lines.some((x) => x.from === from && x.to === `link:${at + 1}`)) lines.push({ from, to: `link:${at + 1}` });
      }
    });
    // A link's two items feed the link; the end is fed by the links, and by any item no link joins.
    const joined = new Set(links.flatMap((l) => [l.from, l.to]));
    tail = [...links.map((_, at) => `link:${at + 1}`), ...items.filter((e) => !joined.has(e.ref)).map((e) => itemKey.get(e.ref) as string)];
  }
  if (loads.length > 0) {
    const column = next++;
    loads.forEach((l, at) => {
      boxes.push({ key: `end:${l.id}`, kind: "end", id: l.id, nodeKind: "load", column, row: at, expert: false });
      for (const t of tail) lines.push({ from: t, to: `end:${l.id}` });
    });
  }
  const rows = boxes.length === 0 ? 0 : Math.max(...boxes.map((b) => b.row)) + 1;
  return { boxes, lines, columns: next, rows };
}
