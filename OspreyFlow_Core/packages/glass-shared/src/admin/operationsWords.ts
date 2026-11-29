// The run ledger's words, kept once for both front ends (ADR-152 decision 6; slice AD3l moved them, byte for byte but for the names
// `RUN_OUTCOME_WORDS` and `TRIGGER_WORDS` made exportable, out of the React `admin/Schedules.tsx` and `admin/OperationsFigures.tsx`,
// which import them back). A count the reader may not see is *withheld*, never a number (rule 3); no account id is said.
import type { RunMetering, ScheduleRunView } from "../../../schemas/generated";

export const OPERATIONS_WORDS = {
  withheld: "withheld",
  withheldNote:
    "A count is withheld where one of the day's runs wrote a marking you may not view; its outcome and time are shown.",
  noRuns: "No run started in this window.",
  noExternal: "No orchestrator triggered a run in this window.",
  noQuota: "No quota is set, so no run is refused for its number.",
  quotaRight:
    "Setting a quota needs Administer system: it binds every unit's runs into a dataset.",
} as const;

export const TRIGGER_WORDS: Record<string, string> = {
  manual: "Run now",
  schedule: "Schedule",
  watch: "Folder watch",
  release: "Release",
  source_refresh: "Source refresh",
  external: "External",
};

export const RUN_OUTCOME_WORDS: Record<ScheduleRunView["outcome"], string> = {
  running: "Running",
  succeeded: "Succeeded",
  failed: "Failed",
  refused: "Refused",
  blocked: "Blocked",
  skipped: "Skipped",
  missed: "Missed",
};

/** Why a run's counts are not shown (rule 3, ADR-127 Amendment 25; ADR-124 option A′: a withheld
 * count says that it withholds, and never shows a zero). A count of what a run loaded includes every
 * row it wrote, at each marking it wrote them at. */
export const COUNTS_WITHHELD_REASON =
  "some of what it loaded is above your clearance or restricted to another unit";

/** What a run cost, in words (ADR-110 Amendment 6 point 9): a figure not yet measured says so, and
 * is never shown as 0. */
export function meteringInWords(m: RunMetering): string {
  const seconds = (m.wall_ms / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1 });
  const measured = (n: number | null | undefined, what: string) => (n === null || n === undefined ? `${what} not measured` : `${n} ${what}`);
  return [
    `took ${seconds} s`,
    `${m.rows_read} rows read`,
    measured(m.rows_staged, "rows staged"),
    measured(m.parquet_bytes, "bytes to Parquet"),
    measured(m.object_store_bytes, "bytes to the object store"),
    `${m.graph_writes} graph writes`,
  ].join(", ");
}

/** One run in words: its outcome, then its counts and what it cost, or why there are none. */
export function runInWords(run: ScheduleRunView): string {
  const outcome = RUN_OUTCOME_WORDS[run.outcome];
  if (run.withheld) return `${outcome}: counts withheld — ${COUNTS_WITHHELD_REASON}`;
  if (run.rows_read !== null && run.rows_read !== undefined) {
    return (
      `${outcome}: ${run.rows_read} rows read, ${run.nodes_created ?? 0} created, ` +
      `${run.nodes_referenced ?? 0} referenced, ${run.rows_rejected ?? 0} rejected` +
      (run.rows_held ? `, ${run.rows_held} held` : "") +
      (run.metering ? ` (${meteringInWords(run.metering)})` : "")
    );
  }
  return run.failure ? `${outcome}: ${run.failure}` : outcome;
}

/** What started a run, for a list of runs: a watched run names its file (ADR-110 Amendment 4),
 * which the Conduit leaves out where the reader may not view the source; a source's refresh says so
 * (Amendment 6 point 5). */
export function triggerInWords(run: ScheduleRunView): string {
  if (run.trigger === "watch") return run.file ? `watch, ${run.file}` : "watch";
  if (run.trigger === "source_refresh") return run.file ? `source refresh, ${run.file}` : "source refresh";
  return run.trigger;
}
