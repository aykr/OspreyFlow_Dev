/**
 * The Data feeds page's words, and the view it is drawn from (slice GR6b; ADR-110 decision 9; FUNCTIONS row `reports-data-feeds`;
 * scenario DF). Plain words, British English, React's own (`apps/workspace/src/reports/DataFeedsTab.tsx`, and the run in words of
 * `apps/workspace/src/admin/Schedules.tsx`).
 *
 * **Everything on the page is what the Conduit's data feeds route sent for this reader, and nothing else.** `readFeeds` checks the
 * route's answer is a list of `DataFeed`s, every field the route always sends present, and returns `undefined` for anything else, so
 * a body that is not the feeds is never drawn in part (rule 2). A run's counts are drawn only where the route sent them: where it
 * withheld them (the source is above the reader's clearance, rule 3) the page says so, from the route's own `withheld`, and nothing is
 * shown in their place. No identifier is drawn (rule 7): not the recipe's, the run's, the load's, who it ran as or the file's.
 */

export const DATA_FEEDS_WORDS = {
  title: "Data feeds",
  says: "The pipelines that load into this case's data, and when each last ran. A run's counts are shown only where its source is within your clearance.",
  noFeeds: "No pipeline loads into this case's data yet.",
  // REQ-040 (0.7.5 batch 4): the next step from no feeds, loading data for the case (the place's name, REQ-050).
  noFeedsNext: "Load data for this case",
  /** R109: said in the link's place to a person whose rights do not open Load data ("dataset level features are for the data
   * engineers"). */
  loadByEngineer: "A data engineer loads data for this case in Load data.",
  caption: "Data feeds",
  columns: ["Pipeline", "Runs", "Next run", "Last run", "Finished"],
  byHand: "Run by hand",
  paused: "Paused",
  notRun: "Not run yet",
  // REQ-058 (0.7.5 batch 4): the screens say "domain model" (ADR-140 Amendment 9 decision 1), where React's tab said "ontology".
  stopped: "Stopped: the domain model changed since it was published",
  nothing: "—",
  withheld: "some of what it loaded is above your clearance or restricted to another unit",
  outcomes: { running: "Running", succeeded: "Succeeded", failed: "Failed", refused: "Refused", blocked: "Blocked", skipped: "Skipped", missed: "Missed" } as Record<string, string>,
  back: "Back to Home",
  notFound: { title: "Case not found", message: "This case is not one you can open." },
  // REQ-044 (0.7.5 batch 4): a refusal for want of the right is said with the right named (`rightNeededWords.ts`).
  rightDoing: "see this case's data feeds",
  unreadable: { title: "The data feeds could not be read", message: "The data feeds could not be read just now. Nothing has changed. Try again in a few minutes." },
} as const;

const OUTCOMES = Object.keys(DATA_FEEDS_WORDS.outcomes);
const TRIGGERS = ["manual", "schedule", "watch", "release", "source_refresh", "external"];

interface Run {
  outcome: string;
  withheld: boolean;
  rowsRead: number | null;
  nodesCreated: number | null;
  nodesReferenced: number | null;
  rowsRejected: number | null;
  rowsHeld: number | null;
  failure: string | null;
  finishedAt: string | null;
}

export interface Feed {
  label: string;
  schedule: string | null;
  nextRun: string | null;
  paused: boolean;
  flagged: boolean;
  lastRun: Run | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTime = (value: unknown): value is string => isText(value) && !Number.isNaN(Date.parse(value));
const textOrNull = (value: unknown): value is string | null => value === null || isText(value);
const timeOrNull = (value: unknown): value is string | null => value === null || isTime(value);
const countOrNull = (value: unknown): value is number | null => value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);

/** `ScheduleRunView`, every field the route sends checked (a default included); `undefined` when it is not one. */
function runOf(value: unknown): Run | undefined {
  if (!isRecord(value)) return undefined;
  const { run_id, trigger, slot, started_at, finished_at, outcome, run_as, withheld, failure, file, load_id, metering } = value;
  if (!isText(run_id) || !TRIGGERS.includes(trigger as string) || !timeOrNull(slot) || !isTime(started_at) || !timeOrNull(finished_at)) return undefined;
  if (!OUTCOMES.includes(outcome as string) || !isText(run_as) || typeof withheld !== "boolean" || !textOrNull(failure) || !textOrNull(file) || !textOrNull(load_id)) return undefined;
  if (metering !== null && !isRecord(metering)) return undefined;
  const counts = ["rows_read", "nodes_created", "nodes_referenced", "edges_created", "rows_rejected", "rows_held"].map((k) => value[k]);
  if (!counts.every(countOrNull)) return undefined;
  const [rowsRead, nodesCreated, nodesReferenced, , rowsRejected, rowsHeld] = counts as (number | null)[];
  return { outcome: outcome as string, withheld, rowsRead: rowsRead ?? null, nodesCreated: nodesCreated ?? null, nodesReferenced: nodesReferenced ?? null, rowsRejected: rowsRejected ?? null, rowsHeld: rowsHeld ?? null, failure, finishedAt: finished_at };
}

/** `DataFeed`; `undefined` when it is not one. */
function feedOf(value: unknown): Feed | undefined {
  if (!isRecord(value)) return undefined;
  const { recipe_id, label, schedule, next_run, paused, flagged, last_run } = value;
  if (!isText(recipe_id) || !isText(label) || !textOrNull(schedule) || !timeOrNull(next_run) || typeof paused !== "boolean" || typeof flagged !== "boolean") return undefined;
  if (last_run === undefined) return undefined;
  const run = last_run === null ? null : runOf(last_run);
  if (run === undefined) return undefined;
  return { label, schedule, nextRun: next_run, paused, flagged, lastRun: run };
}

/** The route's feeds in the order it sent them, or `undefined` when the body is not the route's list, or any feed in it is not a feed. */
export function readFeeds(body: unknown): Feed[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const feeds: Feed[] = [];
  for (const item of body) {
    const feed = feedOf(item);
    if (feed === undefined) return undefined;
    feeds.push(feed);
  }
  return feeds;
}

/** React's `when`: "24 Nov 2026, 06:00" in the deployment's own time zone; "—" for none. */
export function when(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }) : DATA_FEEDS_WORDS.nothing;
}

/** React's `runInWords` (`admin/Schedules.tsx`), for the counts this page draws: withheld said as withheld, never a zero in its place. */
export function runInWords(run: Run): string {
  const words = DATA_FEEDS_WORDS;
  const outcome = words.outcomes[run.outcome] as string;
  if (run.withheld) return `${outcome}: counts withheld — ${words.withheld}`;
  if (run.rowsRead !== null) {
    return `${outcome}: ${run.rowsRead} rows read, ${run.nodesCreated ?? 0} created, ${run.nodesReferenced ?? 0} referenced, ${run.rowsRejected ?? 0} rejected${run.rowsHeld ? `, ${run.rowsHeld} held` : ""}`;
  }
  return run.failure ? `${outcome}: ${run.failure}` : outcome;
}

export interface FeedRow {
  label: string;
  stopped: string | null;
  cells: string[];
}

/** The feeds as the table's rows, in React's words and the route's order. */
export function feedRows(feeds: Feed[]): FeedRow[] {
  const words = DATA_FEEDS_WORDS;
  return feeds.map((f) => ({
    label: f.label,
    stopped: f.flagged ? words.stopped : null,
    cells: [f.schedule ?? words.byHand, f.paused ? words.paused : when(f.nextRun), f.lastRun ? runInWords(f.lastRun) : words.notRun, when(f.lastRun?.finishedAt ?? null)],
  }));
}
