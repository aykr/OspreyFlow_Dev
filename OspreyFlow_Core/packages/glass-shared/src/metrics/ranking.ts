// The ranking's pure part (slice GG4i2; ADR-029, ADR-139 decision 6; scenario MT): which measures a reader is offered by their rights,
// each measure's name and what it means, the order a ranking takes, its pages of 20 and its caption, Mentions counted from the links a
// graph holds, and each item's organisations by its `MEMBER_OF` links. No call and no drawing: the live graph page's module asks the
// Conduit and draws the table (`apps/pages/modules/graph/liveMetrics.ts`, `liveMetricsUi.ts`).
//
// Two rules the React panel (`apps/workspace/src/metrics/MetricsPanel.tsx`) does not keep, kept here for the page: every item is ranked,
// in pages, and the caption says of how many (rule 2: never a bare cut); and a value for an id the store does not hold is dropped, never
// shown with its id (rule 7, and the explain overlay's "belt and braces": a row for an item the reader's graph does not hold would say
// that something is there).

/** The compute route's measures that rank (its `communities` is a label for each item, not a figure, and is not offered). */
export type ComputeRankMetric = "degree" | "weighted_degree" | "betweenness" | "eigenvector" | "pagerank" | "clustering_coefficient" | "clique_metric";
export type RankMetric = ComputeRankMetric | "connection_strength" | "shared_attribute_rarity" | "mentions";

export interface RankChoice {
  metric: RankMetric;
  label: string;
  /** What the figure means, said under the choice. */
  says: string;
  /** The right the route asks (`GET /v1/me/rights`): `run_analysis` for the compute route, `investigate` for the rest. */
  needs: "run_analysis" | "investigate";
  /** Where the figure comes from: the compute route, the strength route, the rarity route, or the page's own graph. */
  source: "compute" | "strength" | "rarity" | "graph";
}

export const RANK_CHOICES: readonly RankChoice[] = [
  { metric: "degree", label: "Degree", says: "How many links an item has, among the items in view.", needs: "run_analysis", source: "compute" },
  { metric: "weighted_degree", label: "Weighted degree", says: "An item's links, each counted by its weight.", needs: "run_analysis", source: "compute" },
  { metric: "betweenness", label: "Betweenness", says: "How often an item lies on the shortest way between two others.", needs: "run_analysis", source: "compute" },
  { metric: "eigenvector", label: "Eigenvector", says: "How well linked an item is to other well-linked items.", needs: "run_analysis", source: "compute" },
  { metric: "pagerank", label: "PageRank", says: "How likely a walk along the links is to reach an item.", needs: "run_analysis", source: "compute" },
  { metric: "clustering_coefficient", label: "Clustering coefficient", says: "How many of an item's neighbours are linked to each other.", needs: "run_analysis", source: "compute" },
  {
    metric: "clique_metric",
    label: "Clique Metric",
    says: "How tightly an item's neighbours are linked to each other and to nothing else: 0 for an item with 4 links or fewer, rising to its full weight at 30 links (the bounds the Conduit uses).",
    needs: "run_analysis",
    source: "compute",
  },
  { metric: "connection_strength", label: "Connection strength", says: "Each link's strength with the influencers in the legend; an item takes its strongest link.", needs: "investigate", source: "strength" },
  { metric: "shared_attribute_rarity", label: "Shared-attribute rarity", says: "How rare what two items share is, over what you may see; an item takes its rarest pairing.", needs: "investigate", source: "rarity" },
  { metric: "mentions", label: "Mentions", says: "How many Mentioned in links an item has on the graph now.", needs: "investigate", source: "graph" },
];

const COUNT = new Intl.NumberFormat("en-GB");
const FIGURE = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });

export const RANK_PAGE = 20;
/** `services/api/compute_routes.py`'s `SYNC_NODE_LIMIT`: at this many items the route hands the measure to a job, whose result no route
 * reads (GG4i1's finding; the brief's question 5 (b), the owner's), so the page sends nothing and says why. */
export const RANK_SYNC_LIMIT = 20_000;

export const RANK_WORDS = {
  caption: (first: number, last: number, total: number): string => `Ranked ${COUNT.format(first)} to ${COUNT.format(last)} of ${COUNT.format(total)} in view`,
  nothing: "Nothing in view has a figure for this measure.",
  noFigure: (n: number): string => `${COUNT.format(n)} ${n === 1 ? "item" : "items"} in view ${n === 1 ? "has" : "have"} no figure for this measure.`,
  next: "Show the next 20",
  previous: "Show the previous 20",
  tooLarge: "This graph is too large to rank here: 20,000 items or more. Narrow it, or save a view of part of it.",
  outOfDate: "Out of date: the graph has changed since this was ranked. Rank again to bring it up to date.",
  needsRight: "You need the right to run analyses to rank by a network measure such as Degree or the Clique Metric. Connection strength, rarity and Mentions are offered.",
  mentionsNote: "Expand an item along Mentioned in to count every mention of it.",
} as const;

/** The measures offered: the seven network measures with `run_analysis` and `investigate`, the other three with `investigate`. */
export function offeredChoices(rights: readonly string[]): RankChoice[] {
  if (!rights.includes("investigate")) return [];
  return RANK_CHOICES.filter((choice) => rights.includes(choice.needs));
}

export interface Ranked {
  id: string;
  value: number;
  /** The item's place, from 1. */
  place: number;
}

/** Every item the store holds that has a figure, highest first, then by name; a value for an id the store does not hold is dropped. */
export function rankingOf(values: Readonly<Record<string, number>>, holds: (id: string) => boolean, nameOf: (id: string) => string): Ranked[] {
  return Object.entries(values)
    .filter(([id, value]) => holds(id) && typeof value === "number" && Number.isFinite(value))
    .map(([id, value]) => ({ id, value, name: nameOf(id) }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "en-GB") || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((row, i) => ({ id: row.id, value: row.value, place: i + 1 }));
}

export interface RankingPage {
  rows: Ranked[];
  page: number;
  pages: number;
  first: number;
  last: number;
  total: number;
}

/** One page of 20 of the ranking (the last page when asked past it). */
export function pageOfRanking(ranked: readonly Ranked[], page: number): RankingPage {
  const pages = Math.max(1, Math.ceil(ranked.length / RANK_PAGE));
  const at = Math.min(Math.max(1, page), pages);
  const rows = ranked.slice((at - 1) * RANK_PAGE, at * RANK_PAGE);
  return { rows, page: at, pages, first: rows.length === 0 ? 0 : (at - 1) * RANK_PAGE + 1, last: (at - 1) * RANK_PAGE + rows.length, total: ranked.length };
}

export function rankCaption(page: RankingPage): string {
  return page.total === 0 ? RANK_WORDS.nothing : RANK_WORDS.caption(page.first, page.last, page.total);
}

export function figureOf(value: number): string {
  return FIGURE.format(value);
}

interface LinkLike {
  type: string;
  source: string;
  target: string;
}

/** Mentions: each item's `MENTIONED_IN` links among those given (the graph's own), at either end; 0 for an item with none. */
export function mentionsOf(nodeIds: Iterable<string>, edges: Iterable<LinkLike>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of nodeIds) out[id] = 0;
  for (const edge of edges) {
    if (edge.type !== "MENTIONED_IN") continue;
    for (const end of new Set([edge.source, edge.target])) if (end in out) out[end] = (out[end] ?? 0) + 1;
  }
  return out;
}

/** Each item's organisations by its `MEMBER_OF` links among those given, by name, in name order; an item with none is not in the map. */
export function memberOfAll(edges: Iterable<LinkLike>, typeOf: (id: string) => string, nameOf: (id: string) => string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.type !== "MEMBER_OF" || typeOf(edge.target) !== "Organisation") continue;
    out.set(edge.source, [...new Set([...(out.get(edge.source) ?? []), nameOf(edge.target)])].sort((a, b) => a.localeCompare(b, "en-GB")));
  }
  return out;
}
