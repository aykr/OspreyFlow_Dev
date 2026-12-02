/**
 * Admin › Operations' words and the views it is drawn from (slice AD3l; ADR-145 decision 9; ADR-141; scenario OP). Nothing here is a call
 * or a right: a word, or a function from what the Conduit answered to what the template draws. The run ledger's own words (an outcome,
 * a trigger, a run in words, a withheld count) are the shared package's (`packages/glass-shared/src/admin/operationsWords.ts`), the
 * React section's, imported and never written again. Who sent a promotion and who owns a schedule are left out for 0.7.0, as "who made
 * it" is (RULINGS.md). A body that is not the shape the page draws from is not a view (`undefined`): nothing partial is drawn (rule 2).
 * Plain words, British English.
 */
import { OPERATIONS_WORDS, TRIGGER_WORDS, formatDay, formatNumber, runInWords, triggerInWords, utcStampOf } from "@ospreyflow/glass-shared";

/** A run as the shared words read it (the generated `ScheduleRunView`; the stub declares the same fields). */
type ScheduleRunView = Parameters<typeof runInWords>[0];

/** The windows the page offers, as the React section offers them: `days` and its words. */
export const WINDOWS = [
  { days: 1, label: "today" },
  { days: 7, label: "the last 7 days" },
  { days: 30, label: "the last 30 days" },
] as const;

export const ADMIN_OPERATIONS_WORDS = {
  title: "Admin: Operations",
  ageing: "What ages, and when",
  alertAfter: (n: number): string => `Reviewers and administrators are alerted after ${days(n)}.`,
  waiting: "Promotions waiting for review",
  waitingColumns: ["Load", "Into", "Sent", "Waiting"],
  overdue: "Overdue",
  notRecorded: "Promotions from drawing boards are not recorded yet, so none can wait. They are listed here, with their age, once analysts can promote.",
  noneWaiting: "No promotion you may see is waiting for review.",
  runs: "Runs and what they cost",
  window: "Window",
  show: "Show",
  unitsRead: (units: readonly string[]): string => `Units read: ${units.join(", ") || "none"}.`,
  withheldNote: OPERATIONS_WORDS.withheldNote,
  daysCaption: "Runs by day, pipeline and trigger",
  daysColumns: ["Day", "Pipeline", "Unit", "Trigger", "Runs", "Succeeded, refused, failed", "Time", "Rows read", "Graph writes"],
  noRuns: OPERATIONS_WORDS.noRuns,
  health: "The scheduler's health",
  healthSentence: (running: number, skipped: number, missed: number): string =>
    `${formatNumber(running)} running now; ${formatNumber(skipped)} skipped while the previous run was going; ${formatNumber(missed)} missed after downtime.`,
  refusedFor: (count: number, reason: string): string => `${formatNumber(count)} refused: ${reason}`,
  // 0.7.5 batch 5 (slice A12; AD3l): the Conduit writes a schedule owner's name into a refusal's reason (`operations_rollup.py`
  // `_named`), and "who made it" is left out on every page but Audit (convention 3): the refusals are counted, their reasons not drawn.
  refusedRuns: (count: number): string => `${formatNumber(count)} ${count === 1 ? "run was" : "runs were"} refused by the scheduler.`,
  refusedReasonsHidden: "Their reasons can name a person, so they are not shown here: Audit records each one.",
  pausedFor: (label: string, reason: string | null | undefined): string => `${label} is paused${reason ? `: ${reason}` : "."}`,
  external: "External triggers",
  // No "Ran as": the Conduit names a run's owner there, and who made it is left out for 0.7.0 (RULINGS.md; the drafts' convention 3).
  externalColumns: ["Started", "Pipeline", "Service identity", "Outcome", "Time"],
  noExternal: OPERATIONS_WORDS.noExternal,
  alerts: "Budget alerts",
  alert: (day: string, words: string): string => `${formatDay(day)}: ${words}.`,
  quotas: "Run quotas",
  quotaColumns: ["For", "Runs a day", "Alert at"],
  noQuota: OPERATIONS_WORDS.noQuota,
  quotaFor: (scope: string, key: string): string => `${scope === "dataset" ? "Dataset" : "Unit"} ${key}`,
  noLimit: "no limit",
  schedules: "Schedules",
  schedulesLede: "Every scheduled pipeline in this deployment. A scheduled run acts as its owner, in the case the schedule was set in. A run's counts are shown only where its source is within your clearance.",
  schedulesCaption: "Scheduled pipelines",
  schedulesColumns: ["Pipeline", "Case", "Schedule", "Next run", "Last run", "Actions"],
  noSchedules: "No pipeline is scheduled.",
  flagged: "Needs attention: the ontology changed since it was deployed",
  paused: "Paused",
  notRunYet: "Not run yet",
  noCase: "—",
  runsOf: (label: string): string => `Runs of ${label}`,
  runsLink: (label: string): string => `Runs of ${label}`,
  runsColumns: ["When", "Trigger", "Outcome"],
  noRunsYet: "It has not run yet.",
  capped: "The latest runs are shown, up to 50; older runs are not listed here.",
  runsWithheld: "Some runs' counts are withheld: some of what they loaded is above your clearance or restricted to another unit.",
  backToOperations: "Back to Operations",
  unreadable: "Operations could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  withheld: OPERATIONS_WORDS.withheld,
  notMeasured: "not measured",
  // The actions (slice AD3m). The banners are said once, after the 303; none names the schedule's owner.
  actions: "Actions",
  pause: "Pause",
  resume: "Resume",
  runNow: "Run now",
  change: "Change",
  pauseLabel: (label: string): string => `Pause ${label}`,
  resumeLabel: (label: string): string => `Resume ${label}`,
  runNowLabel: (label: string): string => `Run now: ${label}`,
  changeLabel: (label: string): string => `Change schedule of ${label}`,
  pausedSaid: (label: string): string => `${label} is paused.`,
  resumed: (label: string): string => `${label} runs on its schedule again.`,
  ranNow: (label: string): string => `${label} was run now.`,
  changed: (label: string, schedule: string): string => `${label} now runs ${schedule}.`,
  aSchedule: "The schedule",
  notRun: (detail: string): string => `Not run: ${detail}`,
  changeTitle: (label: string): string => `Change the schedule of ${label}`,
  cronLabel: "Schedule, as five fields: minute, hour, day of month, month, day of week",
  cronHint: "For example, 0 6 * * 1-5 runs on weekdays at 06:00.",
  timezoneLabel: "Time zone",
  timezoneHint: "For example, Europe/London. Left empty, Europe/London.",
  save: "Save",
  errorTitle: "There is a problem",
  alertDaysLabel: "Alert the reviewers and administrators after N days",
  alertDaysWrong: "The number of days must be a whole number from 1 to 90.",
  alertDaysSaved: (n: number): string => `Reviewers and administrators are now alerted after ${days(n)}.`,
  quotaLabel: (forWhat: string): string => `Runs a day for ${forWhat}`,
  quotaHint: "Empty for no limit.",
  quotaRight: OPERATIONS_WORDS.quotaRight,
  quotaWrong: "Runs a day is a whole number from 1 to 100,000, or empty for no limit.",
  quotaSaved: (key: string, runs: number | null): string => (runs === null ? `${key} has no limit now.` : `${key} may now start ${formatNumber(runs)} runs a day.`),
  quotasUnavailable: "Run quotas are not available just now, so the quota was not saved. Nothing has changed.",
  notDone: "That could not be done just now. Nothing has changed. Try again in a few minutes.",
} as const;

/**
 * A pause's reason as the page says it (OP24). The Conduit words it "paused by <the pausing principal's id>", then ": <reason>" when
 * one was given; the page says "Paused" and the reason, and never the id (no account's id is shown, rule 7). A reason not in that
 * form is said as it came.
 */
export function pauseWords(reason: string | null | undefined): string {
  if (typeof reason !== "string" || reason.trim() === "") return ADMIN_OPERATIONS_WORDS.paused;
  // The id runs to the first ": " or the end: an id may hold a colon (a service's `system:<name>`), never a space. Anything else that
  // begins "paused by" is said as "Paused" alone, so an id is never shown however the words were made (fails closed).
  const by = /^paused by \S+?(?:: ([\s\S]+))?$/.exec(reason);
  if (by) return by[1] ? `${ADMIN_OPERATIONS_WORDS.paused}: ${by[1]}` : ADMIN_OPERATIONS_WORDS.paused;
  if (reason.startsWith("paused by ")) return ADMIN_OPERATIONS_WORDS.paused;
  return `${ADMIN_OPERATIONS_WORDS.paused}: ${reason}`;
}

/** The reason alone, for a sentence that already says the pipeline is paused; `null` when none was given. */
export function pauseReason(reason: string | null | undefined): string | null {
  const said = pauseWords(reason);
  return said === ADMIN_OPERATIONS_WORDS.paused ? null : said.slice(ADMIN_OPERATIONS_WORDS.paused.length + 2);
}

/** The route's cap: `recipe_runs.for_recipe(limit=50)`, which the route passes on and does not say (the owner's O-A5 (a)). */
export const RUNS_CAP = 50;

function days(n: number): string {
  return `${formatNumber(n)} ${n === 1 ? "day" : "days"}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optionalString = (v: unknown): boolean => v === undefined || v === null || isString(v);
const optionalNumber = (v: unknown): boolean => v === undefined || v === null || isNumber(v);
const seconds = (ms: unknown): string => (isNumber(ms) ? `${(ms / 1000).toFixed(1)} s` : "—");
const count = (n: unknown, withheld: boolean): string =>
  withheld ? ADMIN_OPERATIONS_WORDS.withheld : isNumber(n) ? formatNumber(n) : ADMIN_OPERATIONS_WORDS.notMeasured;

export interface AgeingView {
  rules: { what: string; then: string }[];
  alertAfter: string;
  recorded: boolean;
  waiting: { load: string; into: string; sent: string; waiting: string; overdue: boolean }[];
}

export function ageingView(body: unknown): AgeingView | undefined {
  if (!isObject(body) || !isNumber(body["alert_after_days"]) || !Array.isArray(body["rules"])) return undefined;
  const waiting = body["waiting"] ?? [];
  if (!Array.isArray(waiting)) return undefined;
  const rules: AgeingView["rules"] = [];
  for (const r of body["rules"]) {
    if (!isObject(r) || !isString(r["what"]) || !isString(r["then"])) return undefined;
    rules.push({ what: r["what"], then: r["then"] });
  }
  const rows: AgeingView["waiting"] = [];
  for (const p of waiting) {
    if (!isObject(p) || !isString(p["load_id"]) || !isString(p["dataset_name"]) || !isString(p["proposed_at"]) || !isNumber(p["age_days"]) || typeof p["overdue"] !== "boolean") {
      return undefined;
    }
    rows.push({ load: p["load_id"], into: p["dataset_name"], sent: utcStampOf(p["proposed_at"]), waiting: days(p["age_days"]), overdue: p["overdue"] });
  }
  return { rules, alertAfter: ADMIN_OPERATIONS_WORDS.alertAfter(body["alert_after_days"]), recorded: body["promotions_recorded"] === true, waiting: rows };
}

export interface RollupView {
  units: string;
  rows: string[][];
  health: { sentence: string; refused: string[]; paused: string[] };
  external: string[][];
  alerts: string[];
  quotas: string[][];
  /** Each quota's own scope, key and alert share, for its form (AD3m: a save sends the share back, never resetting it). */
  quotaRows: { scope: string; key: string; share: number; forWhat: string; runs: string }[];
}

export function rollupView(body: unknown): RollupView | undefined {
  if (!isObject(body) || !Array.isArray(body["rows"]) || !isObject(body["scheduler"])) return undefined;
  const rows: string[][] = [];
  for (const r of body["rows"]) {
    if (!isObject(r) || !isString(r["day"]) || !isString(r["pipeline_label"]) || !isString(r["unit"]) || !isString(r["trigger"])) return undefined;
    if (![r["runs"], r["succeeded"], r["refused"], r["failed"], r["wall_ms"]].every(isNumber)) return undefined;
    if (!optionalNumber(r["rows_read"]) || !optionalNumber(r["graph_writes"])) return undefined;
    const withheld = r["withheld"] === true;
    rows.push([
      formatDay(r["day"]),
      r["pipeline_label"],
      r["unit"],
      TRIGGER_WORDS[r["trigger"]] ?? r["trigger"],
      formatNumber(r["runs"] as number),
      `${formatNumber(r["succeeded"] as number)}, ${formatNumber(r["refused"] as number)}, ${formatNumber(r["failed"] as number)}`,
      seconds(r["wall_ms"]),
      count(r["rows_read"], withheld),
      count(r["graph_writes"], withheld),
    ]);
  }
  const s = body["scheduler"];
  if (![s["running_now"], s["skipped"], s["missed"]].every(isNumber)) return undefined;
  // Every part looped over is a list first: a part that is not one is a body the page cannot draw (502), never a thrown loop.
  const lists = [s["refused"], s["paused"], body["external"], body["alerts"], body["quotas"]];
  if (!lists.every((l) => l === undefined || l === null || Array.isArray(l))) return undefined;
  let refusedRuns = 0;
  for (const r of (s["refused"] ?? []) as unknown[]) {
    if (!isObject(r) || !isNumber(r["count"]) || !isString(r["reason"])) return undefined;
    refusedRuns += r["count"];
  }
  // Counted, the reasons withheld and said to be (slice A12; AD3l): one line for every refusal, never a reason's words.
  const refused: string[] = refusedRuns > 0 ? [`${ADMIN_OPERATIONS_WORDS.refusedRuns(refusedRuns)} ${ADMIN_OPERATIONS_WORDS.refusedReasonsHidden}`] : [];
  const paused: string[] = [];
  for (const p of (s["paused"] ?? []) as unknown[]) {
    if (!isObject(p) || !isString(p["pipeline_label"]) || !optionalString(p["reason"])) return undefined;
    // The scheduler's paused pipelines carry the same reason as a schedule's: said without the pausing principal (OP24).
    paused.push(ADMIN_OPERATIONS_WORDS.pausedFor(p["pipeline_label"], pauseReason(p["reason"] as string | null | undefined)));
  }
  if (!Array.isArray(s["refused"] ?? []) || !Array.isArray(s["paused"] ?? [])) return undefined;
  const external: string[][] = [];
  for (const t of (body["external"] ?? []) as unknown[]) {
    if (!isObject(t) || !isString(t["started_at"]) || !isString(t["pipeline_label"]) || !isString(t["service_identity"]) || !isString(t["outcome"])) {
      return undefined;
    }
    external.push([utcStampOf(t["started_at"]), t["pipeline_label"], t["service_identity"], t["outcome"], seconds(t["wall_ms"])]);
  }
  const alerts: string[] = [];
  for (const a of (body["alerts"] ?? []) as unknown[]) {
    if (!isObject(a) || !isString(a["day"]) || !isString(a["words"])) return undefined;
    alerts.push(ADMIN_OPERATIONS_WORDS.alert(a["day"], a["words"]));
  }
  const quotas: string[][] = [];
  const quotaRows: RollupView["quotaRows"] = [];
  for (const q of (body["quotas"] ?? []) as unknown[]) {
    if (!isObject(q) || !isString(q["scope"]) || !isString(q["key"]) || !optionalNumber(q["runs_per_day"]) || !optionalNumber(q["alert_at_share"])) return undefined;
    const share = isNumber(q["alert_at_share"]) ? q["alert_at_share"] : 0.8;
    quotaRows.push({
      scope: q["scope"],
      key: q["key"],
      share,
      forWhat: ADMIN_OPERATIONS_WORDS.quotaFor(q["scope"], q["key"]),
      runs: isNumber(q["runs_per_day"]) ? String(q["runs_per_day"]) : "",
    });
    quotas.push([
      ADMIN_OPERATIONS_WORDS.quotaFor(q["scope"], q["key"]),
      isNumber(q["runs_per_day"]) ? formatNumber(q["runs_per_day"]) : ADMIN_OPERATIONS_WORDS.noLimit,
      `${Math.round(share * 100)}%`,
    ]);
  }
  const units = body["units"] ?? [];
  if (!Array.isArray(units) || !units.every(isString)) return undefined;
  return {
    units: ADMIN_OPERATIONS_WORDS.unitsRead(units),
    rows,
    health: { sentence: ADMIN_OPERATIONS_WORDS.healthSentence(s["running_now"] as number, s["skipped"] as number, s["missed"] as number), refused, paused },
    external,
    alerts,
    quotas,
    quotaRows,
  };
}

/** A run is the shape `runInWords` reads: its outcome is one of the ledger's. */
const OUTCOMES = new Set(["running", "succeeded", "failed", "refused", "blocked", "skipped", "missed"]);
const isRun = (r: unknown): r is ScheduleRunView =>
  isObject(r) && isString(r["run_id"]) && isString(r["started_at"]) && isString(r["trigger"]) && OUTCOMES.has(r["outcome"] as string) && optionalString(r["slot"]);

export interface ScheduleRow {
  id: string;
  label: string;
  paused: boolean;
  cron: string;
  timezone: string;
  caseId: string;
  schedule: string;
  nextRun: string;
  lastRun: string;
  notes: string[];
}

export function schedulesView(body: unknown): ScheduleRow[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const rows: ScheduleRow[] = [];
  for (const s of body) {
    if (!isObject(s) || !isString(s["recipe_id"]) || !isString(s["label"]) || !isString(s["schedule"]) || !optionalString(s["case_id"]) || !optionalString(s["next_run"])) {
      return undefined;
    }
    if (s["last_run"] !== undefined && s["last_run"] !== null && !isRun(s["last_run"])) return undefined;
    const paused = s["paused"] === true;
    const notes: string[] = [];
    if (s["flagged"] === true) notes.push(ADMIN_OPERATIONS_WORDS.flagged);
    if (paused) notes.push(pauseWords(s["paused_reason"] as string | null | undefined));
    rows.push({
      id: s["recipe_id"],
      label: s["label"],
      paused,
      cron: isString(s["cron"]) ? s["cron"] : "",
      timezone: isString(s["timezone"]) ? s["timezone"] : "",
      caseId: isString(s["case_id"]) ? s["case_id"] : ADMIN_OPERATIONS_WORDS.noCase,
      schedule: s["schedule"],
      nextRun: paused ? ADMIN_OPERATIONS_WORDS.paused : isString(s["next_run"]) ? utcStampOf(s["next_run"]) : "—",
      lastRun: isRun(s["last_run"]) ? runInWords(s["last_run"]) : ADMIN_OPERATIONS_WORDS.notRunYet,
      notes,
    });
  }
  return rows;
}

export interface RunsView {
  rows: string[][];
  capped: boolean;
  withheld: boolean;
}

/** A schedule's runs, whole and in the order sent; `capped` when the route's cap was reached, said and never cut further. */
export function runsView(body: unknown): RunsView | undefined {
  if (!Array.isArray(body) || !body.every(isRun)) return undefined;
  const runs = body as ScheduleRunView[];
  return {
    rows: runs.map((run) => [
      utcStampOf(run.slot ?? run.started_at),
      // A watched run and a source's refresh name their file, as the React list says them; any other trigger by its word.
      run.trigger === "watch" || run.trigger === "source_refresh" ? triggerInWords(run) : (TRIGGER_WORDS[run.trigger] ?? run.trigger),
      runInWords(run),
    ]),
    capped: runs.length >= RUNS_CAP,
    withheld: runs.some((run) => run.withheld === true),
  };
}
