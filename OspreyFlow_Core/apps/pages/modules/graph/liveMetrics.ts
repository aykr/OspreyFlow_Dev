// The live graph page's Ranking section, with no browser in it (slice GG4i2; ADR-029, ADR-139 decisions 6 and 7 and Amendment 2; scenario
// MT): the calls it makes through the page service's `/v1` forwarder (same origin, the page's `X-CSRF-Token`, no credential: the forwarder
// adds the person's bearer on the server), what each answer is read as, the strength legend in the React legend's words
// (`packages/glass-shared/src/strength/words.ts`), the keyboard ids the section offers, and its words. `liveMetricsUi.ts` wires these to
// the DOM.
//
// The three routes narrow the working set to what the reader may see before they compute (rule 3: `narrow_to_visible`); the page filters
// nothing after an answer comes, and drops only a value for an item its own store does not hold (`rankingOf`). An answer is kept by the
// section for this page alone, never in the browser's storage, so nothing of one reader's ranking reaches another on the same browser.
import { RANK_CHOICES, RANK_SYNC_LIMIT, RANK_WORDS, andList, compositionWords, influencerWords, layerWords, linkTypeName, strengthValues } from "@ospreyflow/glass-shared";
import type { RankMetric, WorkingSetGraph } from "@ospreyflow/glass-shared";

/** The `METRICS_PANEL_ACTIONS` ids the Ranking section offers, each with its case in `keyboard/live-metrics.spec.ts`. */
export const OFFERED_METRICS_ACTIONS = [
  "ranking-opens-loaded-and-folds-by-keyboard",
  "row-select-and-centre",
  "legend-lists-the-strength-influencers-by-keyboard",
  "legend-shows-the-composition-by-keyboard",
] as const;

/** The filter ids: GG4i4's, whose dimming offers them (the brief's question 7 (a)). */
export const NOT_OFFERED_METRICS_ACTIONS: Readonly<Record<string, string>> = {
  "filter-section-sets-a-strength-floor-by-keyboard": "GG4i4",
  "filter-section-dims-below-a-metric-value-by-keyboard": "GG4i4",
  "filter-section-dims-below-connection-strength-by-keyboard": "GG4i4",
  "filter-section-dims-below-shared-attribute-rarity-by-keyboard": "GG4i4",
};

export const METRICS_WORDS = {
  failed: "This could not be ranked just now. Nothing is shown. Try again in a few minutes.",
  caseGone: "This case is no longer there, so nothing was ranked.",
  noInvestigate: "You need the right to investigate to rank what is in view.",
  noRights: "Your rights could not be read just now, so no ranking is offered. Reload the page to try again.",
  ranking: "Ranking",
  nothing: "Nothing",
  // Batch 2: the two lists' names, as the page's legends say them (`server/views/liveGraphWords.ts`).
  rankBy: "Rank by",
  compareWith: "Compare with",
  pressRank: (label: string): string => `Press Rank to rank by ${label}.`,
  headers: { rank: "Rank", item: "Item", type: "Type", memberOf: "Member of" },
  strengthLegend: "Strength legend",
  caseOverride: "Case override",
  influencers: "Strength influencers",
  noInfluencers: "No influencers: each link is drawn at its stored strength.",
  onlyAdds: "Only the adds count in it: a multiplier, floor or exclusion is not used.",
  noDirect: "No link type counts as direct in this case.",
} as const;

export type Answer = { values: Record<string, number>; legend?: LegendLike } | { refused: string };

/** The legend as the strength route sends it (`StrengthLegend`), read only for what the legend says. */
export interface LegendLike {
  influencers: { influencer: { id: string; label: string; link_types: string[]; change?: string; size?: number; trigger?: unknown; note?: string | null }; layer: string; version?: number | null }[];
  direct_link_types: string[];
  switched_off?: string[];
  rarity_note: string;
  composition?: string;
  composition_layer?: string;
  rarity_measure?: string;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isFigures = (value: unknown): value is Record<string, number> => isObject(value) && Object.values(value).every((v) => typeof v === "number" && Number.isFinite(v));

/** A refusal in words: the right a 403 names, a case gone (404), and anything else as could not be ranked. */
function refusalOf(status: number, body: unknown): string {
  if (status === 403) {
    const detail = isObject(body) && isObject(body["detail"]) ? body["detail"] : undefined;
    if (detail?.["right"] === "run_analysis") return RANK_WORDS.needsRight;
    if (detail?.["right"] === "investigate") return METRICS_WORDS.noInvestigate;
    return METRICS_WORDS.failed;
  }
  if (status === 404) return METRICS_WORDS.caseGone;
  return METRICS_WORDS.failed;
}

function isLegend(value: unknown): value is LegendLike {
  return isObject(value) && Array.isArray(value["influencers"]) && Array.isArray(value["direct_link_types"]) && typeof value["rarity_note"] === "string";
}

export function metricsCalls(caseId: string, csrf: string, fetcher: Fetcher = (url, init) => fetch(url, init)) {
  const base = `/v1/investigations/${encodeURIComponent(caseId)}`;
  const ask = async (method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown } | undefined> => {
    try {
      const answer = await fetcher(path, {
        method,
        credentials: "same-origin",
        headers: { Accept: "application/json", "X-CSRF-Token": csrf, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      let read: unknown;
      try {
        read = await answer.json();
      } catch {
        read = undefined;
      }
      return { status: answer.status, body: read };
    } catch {
      return undefined;
    }
  };
  return {
    /** The person's rights (`GET /v1/me/rights`); `null` when they cannot be read. */
    async rights(): Promise<string[] | null> {
      const answer = await ask("GET", "/v1/me/rights");
      const rights = answer?.status === 200 && isObject(answer.body) ? answer.body["rights"] : undefined;
      return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? rights : null;
    },
    /** One measure's figures by item, asked of its route (never Mentions, which the page counts): or the refusal in words. */
    async values(metric: Exclude<RankMetric, "mentions">, graph: WorkingSetGraph): Promise<Answer> {
      const choice = RANK_CHOICES.find((c) => c.metric === metric);
      if (!choice) return { refused: METRICS_WORDS.failed };
      if (choice.source === "compute") {
        // The route's own limit: at it the measure would be a job, whose result no route reads (the brief's question 5 (b)).
        if (graph.order >= RANK_SYNC_LIMIT) return { refused: RANK_WORDS.tooLarge };
        const answer = await ask("POST", `${base}/compute/${metric}`, {});
        if (answer === undefined) return { refused: METRICS_WORDS.failed };
        if (answer.status !== 200) return { refused: refusalOf(answer.status, answer.body) };
        const body = answer.body;
        if (isObject(body) && body["mode"] === "job") return { refused: RANK_WORDS.tooLarge };
        return isObject(body) && body["mode"] === "sync" && isFigures(body["values"]) ? { values: body["values"] } : { refused: METRICS_WORDS.failed };
      }
      if (choice.source === "strength") {
        const answer = await ask("POST", `${base}/connection-strength`, { edge_ids: null });
        if (answer === undefined) return { refused: METRICS_WORDS.failed };
        if (answer.status !== 200) return { refused: refusalOf(answer.status, answer.body) };
        const body = answer.body;
        const links = isObject(body) ? body["links"] : undefined;
        if (!Array.isArray(links) || !links.every((l) => isObject(l) && typeof l["edge_id"] === "string" && typeof l["strength"] === "number") || !isLegend(isObject(body) ? body["legend"] : undefined)) {
          return { refused: METRICS_WORDS.failed };
        }
        const { nodes } = strengthValues(links as never, (id) => (graph.hasEdge(id) ? [graph.source(id), graph.target(id)] : null));
        return { values: nodes, legend: (body as Json)["legend"] as LegendLike };
      }
      const answer = await ask("POST", `${base}/rarity`, { scope: "dataset", pairs: [] });
      if (answer === undefined) return { refused: METRICS_WORDS.failed };
      if (answer.status !== 200) return { refused: refusalOf(answer.status, answer.body) };
      const values = isObject(answer.body) ? answer.body["node_values"] : undefined;
      return isFigures(values) ? { values } : { refused: METRICS_WORDS.failed };
    },
  };
}

export interface LegendLines {
  caseOverride: boolean;
  composition: string;
  influencers: { label: string; caseOverride: boolean; words: string }[];
  direct: string;
  rarity: string;
}

const linkName = (type: string): string => linkTypeName(type, []);

/** What the strength legend says, line by line, as the React legend says it (`CanvasLegend.tsx`'s strength part). */
export function legendLines(legend: LegendLike): LegendLines {
  const parity = legend.composition === "client_parity";
  const notAdds = legend.influencers.some((a) => (a.influencer.change ?? "add") !== "add");
  const switched = legend.switched_off ?? [];
  return {
    caseOverride: legend.composition_layer === "case",
    composition: `${compositionWords(legend as never)}${parity && notAdds ? ` ${METRICS_WORDS.onlyAdds}` : ""}`,
    influencers: legend.influencers.map((active) => ({
      label: active.influencer.label,
      caseOverride: active.layer === "case",
      words: `${influencerWords(active.influencer as never, linkName)} (${layerWords(active as never)}${active.influencer.note ? `; ${active.influencer.note}` : ""})`,
    })),
    direct: `${legend.direct_link_types.length > 0 ? `Direct links: ${andList(legend.direct_link_types.map(linkName))}.` : METRICS_WORDS.noDirect}${switched.length > 0 ? ` Switched off in this case: ${andList(switched)}.` : ""}`,
    rarity: legend.rarity_note,
  };
}
