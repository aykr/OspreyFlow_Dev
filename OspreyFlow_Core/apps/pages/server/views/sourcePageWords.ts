/**
 * One source's page's words and the plain logic they read from (slice IS5b2; scenario SN11 to SN22), re-expressed from the React page
 * (`apps/workspace/src/ingest/sources/SourcePage.tsx`) for the GOV.UK tree. Nothing here is a page or a call: a word, or a function
 * from what the Conduit answered to words, so each is a test's to read.
 */
import { SOURCES_WORDS, readSources } from "./studioSourcesWords.js";
import type { SourceRow } from "./studioSourcesWords.js";

/** A source's refresh as `SourceRefresh` serialises it: what the governance list says. */
export interface Refresh {
  trigger: string;
  pattern: string | null;
  mode: string | null;
  dropped_rows: string | null;
  watermark_column: string | null;
  owner: string | null;
  paused: boolean;
  paused_reason: string | null;
}

/** One source as `SourceTable` serialises it: the fields its page draws. */
export interface SourceDetail extends SourceRow {
  refresh: Refresh;
  /** Whether it is read through a connection (`read` set): only such a source has *Refresh now*. */
  readThroughConnection: boolean;
  default_marking: string | null;
  default_marking_set_by: string | null;
  default_marking_set_at: string | null;
}

export interface ProfileView {
  rows_sampled: number;
  sample_is_whole_source: boolean;
  values_masked: boolean;
  columns: { name: string; inferred_type: string; null_count: number; distinct_count: number }[];
}

export interface LineageRow {
  label: string;
  version: number;
  status: string;
}

/** A pipeline's stored status in the Studio's words (`apps/workspace/src/ingest/studio/vocabulary.ts`), an unknown one as stored. */
const STATUS_WORDS: Record<string, string> = { draft: "draft", published: "deployed", flagged: "needs attention", superseded: "previous version" };
export const statusWords = (status: string): string => STATUS_WORDS[status] ?? status;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A date as the screen says it ("22 November 2026", in UTC); null for one that is not a date. */
export function onDate(iso: string): string | null {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] ?? ""} ${at.getUTCFullYear()}`;
}

export const SOURCE_PAGE_WORDS = {
  title: "Ingest Studio · Source",
  back: "Back to sources",
  version: (n: number) => `version ${n}`,
  reprofile: "Re-profile",
  openInPipeline: "Open in a pipeline",
  governance: "Governance",
  keys: { marking: "Marking", basis: "Legal basis", refresh: "Refresh", runsAs: "Runs as", state: "State" },
  nobodyRunsAs: "nobody: set the refresh again",
  running: "running",
  paused: (why: string | null) => `paused: ${why ?? "by hand"}`,
  defaultMarking: "Default marking",
  defaultIntro:
    "A table with no marking column of its own is unmarked, and a Join never joins its rows to a marked table's. A source approver can declare the classification this source's rows carry when its table has none; they then carry it before any step runs. It sets the classification alone, is never below the source's own marking, and never replaces a marking a column gives.",
  noDefault: "None declared: this source's table, when it has no marking column, is unmarked and is never joined to a marked one.",
  declared: (marking: string, by: string | null, on: string | null) => `${marking}, declared by ${by ?? "someone"}${on === null ? "" : ` on ${on}`}.`,
  profile: "Profile",
  profileLine: (p: ProfileView) =>
    `${p.rows_sampled} rows ${p.sample_is_whole_source ? "(the whole source)" : "sampled"}${p.values_masked ? "; values above your clearance are masked" : ""}.`,
  profileColumns: ["Column", "Type", "Empty", "Distinct"],
  lineage: "Lineage",
  lineageColumns: ["Pipeline", "Version", "Status"],
  noLineage: "No pipeline reads this source yet.",
  pauseLabel: "Why pause it (optional)",
  pause: "Pause the refresh",
  resume: "Resume the refresh",
  readNow: "Refresh now",
  pausedSaid: "The refresh is paused; its files wait until it is resumed.",
  resumedSaid: "The refresh is resumed.",
  readSaid: (words: string) => `Read again: ${words}.`,
  tooLong: "Say why in 500 characters or fewer.",
  notUnderstood: "That request was not understood.",
  unreadableSource: "The source could not be read. Try again in a few minutes.",
  unreadableProfile: "The profile could not be read. Try again in a few minutes.",
  unreadableLineage: "The lineage could not be read. Try again in a few minutes.",
  refreshWhat: "Changing this source's refresh",
  readWhat: "Reading this source again",
  bannerTitle: "Success",
} as const;

/** The marking as the source's page says it: its classification and handling code, or "not marked". */
export function fullMarkingOf(row: SourceRow): string {
  const parts = [row.handling["classification"], row.handling["handling_code"]].filter((v): v is string => typeof v === "string" && v !== "");
  return parts.length > 0 ? parts.join(" · ") : SOURCES_WORDS.notMarked;
}

/** The refresh in words (`refreshInWords`, `apps/workspace/src/ingest/sources/GovernanceFields.tsx`). */
export function refreshInWords(refresh: Refresh): string {
  if (refresh.trigger !== "watch") return "by hand";
  const when = `when a file matching ${refresh.pattern ?? ""} arrives`;
  if (refresh.mode === "incremental") return `${when}, reading only the rows past the highest ${refresh.watermark_column ?? ""} already loaded`;
  return refresh.dropped_rows === "withdraw"
    ? `${when}, reading the whole file and withdrawing the events of rows it no longer carries; their nodes and links stay until their load is reverted`
    : `${when}, reading the whole file and keeping what rows it no longer carries had loaded`;
}

const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** One source whole, or `undefined`: what the list needs, and its refresh, read and default marking, every field present. */
export function readSource(value: unknown): SourceDetail | undefined {
  const row = readSources([value])?.[0];
  if (row === undefined) return undefined;
  const s = value as Record<string, unknown>;
  const r = s["refresh"];
  if (typeof r !== "object" || r === null || Array.isArray(r)) return undefined;
  const f = r as Record<string, unknown>;
  if (typeof f["trigger"] !== "string" || typeof f["paused"] !== "boolean") return undefined;
  for (const key of ["pattern", "mode", "dropped_rows", "watermark_column", "owner", "paused_reason"]) if (!isTextOrNull(f[key] ?? null)) return undefined;
  for (const key of ["default_marking", "default_marking_set_by", "default_marking_set_at"]) if (!(key in s) || !isTextOrNull(s[key])) return undefined;
  if (!("read" in s) || (s["read"] !== null && (typeof s["read"] !== "object" || Array.isArray(s["read"])))) return undefined;
  return {
    ...row,
    refresh: {
      trigger: f["trigger"],
      pattern: textOrNull(f["pattern"]),
      mode: textOrNull(f["mode"]),
      dropped_rows: textOrNull(f["dropped_rows"]),
      watermark_column: textOrNull(f["watermark_column"]),
      owner: textOrNull(f["owner"]),
      paused: f["paused"],
      paused_reason: textOrNull(f["paused_reason"]),
    },
    readThroughConnection: s["read"] !== null,
    default_marking: textOrNull(s["default_marking"]),
    default_marking_set_by: textOrNull(s["default_marking_set_by"]),
    default_marking_set_at: textOrNull(s["default_marking_set_at"]),
  };
}

/** A profile whole, or `undefined`: the line's three fields and each column's four, of their kinds. */
export function readProfile(value: unknown): ProfileView | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const p = value as Record<string, unknown>;
  if (!isCount(p["rows_sampled"]) || typeof p["sample_is_whole_source"] !== "boolean" || typeof p["values_masked"] !== "boolean") return undefined;
  if (!Array.isArray(p["columns"])) return undefined;
  const columns: ProfileView["columns"] = [];
  for (const item of p["columns"] as unknown[]) {
    if (typeof item !== "object" || item === null) return undefined;
    const c = item as Record<string, unknown>;
    if (typeof c["name"] !== "string" || typeof c["inferred_type"] !== "string" || !isCount(c["null_count"]) || !isCount(c["distinct_count"])) return undefined;
    // The sample values are never taken: the page draws none of them, masked or not.
    columns.push({ name: c["name"], inferred_type: c["inferred_type"], null_count: c["null_count"], distinct_count: c["distinct_count"] });
  }
  return { rows_sampled: p["rows_sampled"], sample_is_whole_source: p["sample_is_whole_source"], values_masked: p["values_masked"], columns };
}

/** The lineage whole, or `undefined`: each pipeline's label, version and status. */
export function readLineage(value: unknown): LineageRow[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const rows: LineageRow[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== "object" || item === null) return undefined;
    const l = item as Record<string, unknown>;
    if (typeof l["recipe_id"] !== "string" || typeof l["label"] !== "string" || !isCount(l["version"]) || typeof l["status"] !== "string") return undefined;
    rows.push({ label: l["label"], version: l["version"], status: l["status"] });
  }
  return rows;
}
