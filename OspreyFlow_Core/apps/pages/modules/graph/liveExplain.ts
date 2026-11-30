// The live graph page's explanation of a group shown as one, with no browser in it (slice GG4i3; `spec/01_DOMAIN_MODEL.md` §4, ADR-006,
// ADR-124 Amendment 19; scenario RS): the one call it makes through the page service's `/v1` forwarder (same origin, the page's
// `X-CSRF-Token`, no credential: the forwarder adds the person's bearer on the server), what its answer is read as, the item's group read
// from the page's own store, the table's rows and its words. `liveExplainUi.ts` wires these to the DOM.
//
// The route narrows the group to what the reader may see (`narrow_to_visible`); the page filters nothing after the answer comes, and
// drops only a pair whose end its own store does not hold (the shared `visiblePairs`, moved from the workspace's overlay), whole, never
// shown redacted. The group's id is the reader's own, as their stream gave it them (`resolution.cluster_id` on their snapshot), read from
// the store and never from the address or the page's markup, and never shown. An answer is held for the page alone, never in the
// browser's storage. Rules 5 and 6 are in the words: a model's match is "inferred", a person's is asserted, none is "confirmed".
import { visiblePairs } from "@ospreyflow/glass-shared";
import type { ClusterExplanation, PairwiseExplanation, WorkingSetGraph } from "@ospreyflow/glass-shared";

export const EXPLAIN_WORDS = {
  offer: "Why are these shown as one?",
  shownWith: (names: readonly string[]): string => `Shown as one with ${andList(names)}.`,
  caption: "Each pair of items in this group, and how they were matched",
  headers: { items: "Items", link: "Link", basis: "Basis", meets: "Meets the current setting", comparisons: "Comparisons" },
  comparison: "Comparison",
  weight: "Weight",
  pairOf: (a: string, b: string): string => `${a} and ${b}`,
  same: "the same as",
  notSame: "not the same as",
  person: "Asserted by a person",
  model: (score: number | null, model: string | null): string =>
    `${score === null ? "A model's match, with no score recorded" : `A model's score: ${score.toFixed(2)}`}, model ${model ?? "not named"}, inferred`,
  yes: "Yes",
  no: "No",
  holds: "Holds at every setting: a person's assertion",
  noneShown: "None of this group's pairs is on this page yet.",
  gone: "These are no longer shown as one. The graph has changed since.",
  failed: "Why these are shown as one could not be read just now. Nothing is shown. Try again in a few minutes.",
  caseGone: "This case is no longer there, so nothing is shown.",
  noRight: "You need the right to investigate to see why items are shown as one.",
  asking: "Reading why these are shown as one…",
  changed: "The case's matches have changed, so the graph has been brought up to date.",
  strictnessChanged: "Match strictness has been changed in this case. Reload the page to see the new setting.",
} as const;

function andList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export type ExplainAnswer = { explanation: ClusterExplanation } | { gone: string } | { refused: string };

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isScore = (value: unknown): boolean => value === null || (typeof value === "number" && Number.isFinite(value));

/** `PairwiseExplanation`, read strictly: both ends, a link of the two kinds, the score, model and vector each null or of their type. */
function isPair(value: unknown): value is PairwiseExplanation {
  if (!isObject(value)) return false;
  const vector = value["comparison_vector"];
  return (
    isText(value["node_a"]) &&
    isText(value["node_b"]) &&
    (value["edge_type"] === "SAME_AS" || value["edge_type"] === "NOT_SAME_AS") &&
    isScore(value["score"]) &&
    (value["model_version"] === null || typeof value["model_version"] === "string") &&
    (vector === null || isObject(vector)) &&
    typeof value["manually_asserted"] === "boolean" &&
    typeof value["meets_threshold"] === "boolean"
  );
}

/** `ClusterExplanation` for the group asked about; `undefined` when the body is not the route's answer to that question. */
export function explanationOf(body: unknown, clusterId: string): ClusterExplanation | undefined {
  if (!isObject(body) || body["cluster_id"] !== clusterId) return undefined;
  const members = body["member_node_ids"];
  const pairs = body["pairs"];
  if (!Array.isArray(members) || !members.every(isText) || !Array.isArray(pairs) || !pairs.every(isPair)) return undefined;
  return body as unknown as ClusterExplanation;
}

/** A refusal in words: a group gone since (the route's 404 `cluster_not_found`), a case gone, the right wanting, or could not be read. */
function refusalOf(status: number, body: unknown): ExplainAnswer {
  const error = isObject(body) ? body["error"] : undefined;
  if (status === 404 && error === "cluster_not_found") return { gone: EXPLAIN_WORDS.gone };
  if (status === 404) return { refused: EXPLAIN_WORDS.caseGone };
  const detail = isObject(body) && isObject(body["detail"]) ? body["detail"] : undefined;
  if (status === 403 && detail?.["error"] === "right_required") return { refused: EXPLAIN_WORDS.noRight };
  return { refused: EXPLAIN_WORDS.failed };
}

export function explainCalls(caseId: string, csrf: string, fetcher: Fetcher = (url, init) => fetch(url, init)) {
  return {
    /** One `GET .../resolution/explain/{cluster}`: the group's id is the store's, the reader's own. */
    async explain(clusterId: string): Promise<ExplainAnswer> {
      let status: number;
      let body: unknown;
      try {
        const answer = await fetcher(`/v1/investigations/${encodeURIComponent(caseId)}/resolution/explain/${encodeURIComponent(clusterId)}`, {
          method: "GET",
          credentials: "same-origin",
          headers: { Accept: "application/json", "X-CSRF-Token": csrf },
        });
        status = answer.status;
        try {
          body = await answer.json();
        } catch {
          body = undefined;
        }
      } catch {
        return { refused: EXPLAIN_WORDS.failed };
      }
      if (status !== 200) return refusalOf(status, body);
      const explanation = explanationOf(body, clusterId);
      return explanation ? { explanation } : { refused: EXPLAIN_WORDS.failed };
    },
  };
}

/** The item's group as the store holds it: its id (the reader's own) and the other members, in the store's order; `null` for none. */
export function groupOf(graph: WorkingSetGraph, nodeId: string): { clusterId: string; others: string[] } | null {
  if (!graph.hasNode(nodeId)) return null;
  const clusterId = graph.getNodeAttribute(nodeId, "data").resolution?.cluster_id;
  if (typeof clusterId !== "string" || clusterId === "") return null;
  const others = graph.filterNodes((id, attributes) => id !== nodeId && attributes.data.resolution?.cluster_id === clusterId);
  return others.length === 0 ? null : { clusterId, others };
}

/** A comparison's key in words: its underscores made spaces, its first letter a capital ("given_name" is "Given name"). */
export function comparisonName(key: string): string {
  const spaced = key.replace(/_+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const weightSaid = (value: unknown): string => (typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : String(value));

export interface PairRow {
  items: [string, string];
  link: string;
  basis: string;
  meets: string;
  comparisons: { name: string; weight: string }[];
}

/** The table's rows: each pair both the answer and the store hold (`visiblePairs`), by its items' labels; a person's pair has no score,
 * no model and no comparisons, and holds at every setting (a manual `SAME_AS` is 1.0, a `NOT_SAME_AS` always wins). */
export function pairRows(explanation: ClusterExplanation, graph: WorkingSetGraph, labelOf: (id: string) => string): PairRow[] {
  return visiblePairs(explanation, graph).map((pair) => ({
    items: [labelOf(pair.node_a), labelOf(pair.node_b)],
    link: pair.edge_type === "SAME_AS" ? EXPLAIN_WORDS.same : EXPLAIN_WORDS.notSame,
    basis: pair.manually_asserted ? EXPLAIN_WORDS.person : EXPLAIN_WORDS.model(pair.score, pair.model_version),
    meets: pair.manually_asserted ? EXPLAIN_WORDS.holds : pair.meets_threshold ? EXPLAIN_WORDS.yes : EXPLAIN_WORDS.no,
    comparisons: pair.manually_asserted || pair.comparison_vector === null ? [] : Object.entries(pair.comparison_vector).map(([key, value]) => ({ name: comparisonName(key), weight: weightSaid(value) })),
  }));
}
