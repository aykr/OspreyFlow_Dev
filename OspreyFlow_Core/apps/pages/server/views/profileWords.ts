/**
 * Connect's Profile step on the GOV.UK tree: the words and the plain logic they read from (slice IS5f2; scenario CN, rows CN15 to CN22),
 * re-expressed from the React screen (`apps/workspace/src/ingest/ProfileScreen.tsx` and `percent.ts`). `percent`, `ERROR_MESSAGES` and
 * `ANOMALY_LABELS` are React's written once more, held to React's own by `test/govuk/studio-profile.test.ts` (CN15, CN17). Nothing here
 * is a page or a call.
 */

/** A share as React's Profile says it (React's `percent`): never "100%" or "0%" when that is not so. */
export function percent(rate: number): string {
  const value = rate * 100;
  const whole = Math.round(value);
  const tenth = Math.round(value * 10) / 10;
  if (whole === 100 && rate < 1) return `${Math.min(tenth, 99.9)}%`;
  if (whole === 0 && rate > 0) return `${Math.max(tenth, 0.1)}%`;
  return `${whole}%`;
}

/** React's `ERROR_MESSAGES`: each refusal of the profile, in one sentence. */
export const ERROR_MESSAGES: Record<string, string> = {
  recipe_not_ready_for_profile:
    "This source isn't ready for Profile yet — go back to Connect and answer the location, handling marking and legal basis.",
  connector_not_available: "This source's connector has no reader yet, so it can't be profiled.",
  source_unreadable: "The source couldn't be read — check it's still at the location Connect recorded.",
  source_handling_incomplete:
    "This source's handling marking is incomplete — go back to Connect and fill in classification, handling code, originator and owning unit.",
};

/** React's `ANOMALY_LABELS`. */
export const ANOMALY_LABELS: Record<string, string> = {
  ragged_row: "Ragged row — column count varies",
  duplicate_row: "Apparent duplicate record",
  mixed_datetime_formats: "Mixed timestamp formats",
  undetermined_timezone: "Undeterminable timezone",
};

export interface ProfileColumn {
  name: string;
  sample_size: number;
  null_count: number;
  distinct_count: number;
  inferred_type: string;
  type_confidence: number;
  sample_values: string[];
  pattern_matches: { adapter: string; match_rate: number }[];
}

export interface RecipeProfile {
  rows_sampled: number;
  sample_is_whole_source: boolean;
  values_masked: boolean;
  columns: ProfileColumn[];
  anomalies: { kind: string; column: string | null; count: number; sample: string }[];
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isRate = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;
const isText = (v: unknown): v is string => typeof v === "string";

/** The answer as `SourceProfile`, or `undefined` when any field it must carry is missing or of the wrong kind: never drawn in part (rule 2). */
export function readRecipeProfile(value: unknown): RecipeProfile | undefined {
  const p = value as Record<string, unknown> | null;
  if (typeof p !== "object" || p === null) return undefined;
  if (!isCount(p["rows_sampled"]) || typeof p["sample_is_whole_source"] !== "boolean" || typeof p["values_masked"] !== "boolean" || !Array.isArray(p["columns"])) return undefined;
  const columns: ProfileColumn[] = [];
  for (const item of p["columns"] as unknown[]) {
    const c = item as Record<string, unknown> | null;
    if (typeof c !== "object" || c === null) return undefined;
    if (!isText(c["name"]) || !isCount(c["sample_size"]) || !isCount(c["null_count"]) || !isCount(c["distinct_count"]) || !isText(c["inferred_type"]) || !isRate(c["type_confidence"])) return undefined;
    if (!Array.isArray(c["sample_values"]) || !(c["sample_values"] as unknown[]).every(isText)) return undefined;
    if (!Array.isArray(c["pattern_matches"])) return undefined;
    const matches: { adapter: string; match_rate: number }[] = [];
    for (const m of c["pattern_matches"] as unknown[]) {
      const r = m as Record<string, unknown> | null;
      if (typeof r !== "object" || r === null || !isText(r["adapter"]) || !isRate(r["match_rate"])) return undefined;
      matches.push({ adapter: r["adapter"], match_rate: r["match_rate"] });
    }
    columns.push({
      name: c["name"],
      sample_size: c["sample_size"],
      null_count: c["null_count"],
      distinct_count: c["distinct_count"],
      inferred_type: c["inferred_type"],
      type_confidence: c["type_confidence"],
      sample_values: c["sample_values"] as string[],
      pattern_matches: matches,
    });
  }
  const anomalies: RecipeProfile["anomalies"] = [];
  const listed = p["anomalies"] ?? [];
  if (!Array.isArray(listed)) return undefined;
  for (const item of listed as unknown[]) {
    const a = item as Record<string, unknown> | null;
    if (typeof a !== "object" || a === null || !isText(a["kind"]) || !(a["column"] === null || a["column"] === undefined || isText(a["column"])) || !isCount(a["count"]) || !isText(a["sample"])) return undefined;
    anomalies.push({ kind: a["kind"], column: (a["column"] as string | null | undefined) ?? null, count: a["count"], sample: a["sample"] });
  }
  return { rows_sampled: p["rows_sampled"], sample_is_whole_source: p["sample_is_whole_source"], values_masked: p["values_masked"], columns, anomalies };
}

/** An anomaly in React's words: its label, its column, its count, then its sample. */
export function anomalyLine(a: RecipeProfile["anomalies"][number]): string {
  return `${ANOMALY_LABELS[a.kind] ?? a.kind}${a.column ? ` — column ${a.column}` : ""} — ${a.count} row(s)`;
}

export const PROFILE_WORDS = {
  title: "Ingest Studio · Profile",
  heading: (label: string) => (label ? `Profile — ${label}` : "Profile"),
  continue: "Continue to Profile",
  back: "Back to Connect",
  sampled: (p: RecipeProfile) => `${p.rows_sampled} row(s) sampled${p.sample_is_whole_source ? " — the whole source." : " — the source has more rows than were profiled."}`,
  masked:
    "You aren't cleared for this source's handling marking, so sample values are shown shape-masked — letters as A, digits as #, everything else shown as-is.",
  caption: "Columns",
  columns: ["Field", "Inferred type", "Nulls / distinct", "Sample values", "Pattern matches"],
  typeLabel: (c: ProfileColumn) => `${c.inferred_type} (${percent(c.type_confidence)})`,
  nulls: (c: ProfileColumn) => `${c.null_count} / ${c.distinct_count} of ${c.sample_size}`,
  noMatches: "—",
  match: (m: { adapter: string; match_rate: number }) => `${m.adapter} ${percent(m.match_rate)}`,
  hurt: "What will hurt later",
  unreadable: "The profile could not be read. Try again in a few minutes.",
  refusedWhat: "Profile",
} as const;
