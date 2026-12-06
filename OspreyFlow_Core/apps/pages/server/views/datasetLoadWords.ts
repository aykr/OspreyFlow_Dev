/**
 * Load this dataset (slice IS6b3; the owner's word of 29 November 2026; ADR-141 Amendment 4, approved by the owner and not yet
 * applied): the words of the dataset map's one action and of the load's page, and the plain logic that reads what the Conduit
 * answered into what the page draws. Nothing here is a page or a call, so each word and rule is a test's to read.
 *
 * The on-screen word is Pipeline. The button is "Load the dataset", under the heading "Load this dataset", and never "Load now",
 * which is one Pipeline's Deploy and run now: the two are on the same map and must not be confused. The page never counts what a
 * load will run (it cannot know what it cannot see; the Conduit decides), and never says what the order should be.
 * `tests/glass_trees/test_dataset_load_scenario.py` fails on "recipe", "job", "Load now" or a suggested order here or in the
 * template.
 */
import { whenWords } from "./modelWords.js";
import { refusalWords } from "./studioWords.js";

export const DATASET_LOAD_WORDS = {
  title: "Load data · Dataset load",
  heading: "Load this dataset",
  sentence:
    "This runs each deployed Pipeline in the order above, one at a time, as you. A Pipeline that fails stops the Pipelines that run after it. The rest carry on.",
  button: "Load the dataset",
  noneDeployed: "No Pipeline in this dataset is deployed, so there is nothing to load.",
  loadsLink: "Loads of this dataset",
  /** The report's page and the list's. */
  reportHeading: (datasetName: string) => `Load of ${datasetName}`,
  listHeading: (datasetName: string) => `Loads of ${datasetName}`,
  checkAgain: "Check again",
  whereItStopped: "Where it stopped",
  caption: "What ran",
  columns: ["Pipeline", "Version", "Outcome", "Counts"] as const,
  listCaption: "Loads, newest first",
  listColumns: ["Started", "Started by", "Status", "Report"] as const,
  older: "Older loads",
  open: (when: string) => `Open the load of ${when}`,
  empty: "This dataset has not been loaded as a whole yet.",
  backToMap: "Back to the dataset map",
  summary: {
    startedBy: "Started by",
    started: "Started",
    finished: "Finished",
    status: "Status",
    order: "Run order",
    outcome: "Outcome",
  },
  notFinished: "Not yet",
  noRun: "No run was made",
  versionNone: "Not deployed",
  /** The one sentence for every reason a load or its dataset cannot be shown: the dataset map's own (DM8). */
  refused: refusalWords(403, undefined, "The dataset map"),
  unreadable: "The loads of this dataset could not be read just now. Try again in a few minutes.",
  startFailed: "The load could not be started just now. Nothing was run. Try again in a few minutes.",
  notUnderstood: "That request was not understood. Nothing was run.",
  sessionEnded: refusalWords(401, undefined, ""),
};

/** The Conduit's own codes for a start it refused in words (IS6b1): only these are shown as it said them. */
const START_REFUSALS = new Set([
  "dataset_load_refused",
  "run_order_cycle",
  "run_order_refused",
  "dataset_load_running",
  // The route's `refuse_loading_a_composite` (catch-up, 29 November 2026; the dataset's own since ADR-140 Amendment 25).
  "composite_read_only",
  "drawn_not_loaded",
]);

/** The Conduit's words for a refused start, when they are its own (its code, a string, not too long); else the page's own. */
export function startRefusal(status: number, json: unknown): string {
  const said = json as { error?: unknown; detail?: unknown } | undefined;
  const mine = typeof said?.error === "string" && START_REFUSALS.has(said.error);
  if (mine && typeof said?.detail === "string" && said.detail.trim() !== "" && said.detail.length <= 1000) return said.detail;
  return status >= 500 ? DATASET_LOAD_WORDS.startFailed : DATASET_LOAD_WORDS.notUnderstood;
}

// ------------------------------------------------------------------------------------------------ the report, read

export interface ReportRow {
  pipeline: string;
  version: string;
  outcome: string;
  counts: string;
}

export interface ReportView {
  heading: string;
  summary: [string, string][];
  whereItStopped: string[];
  rows: ReportRow[];
  running: boolean;
}

const isText = (v: unknown): v is string => typeof v === "string";
const isCount = (v: unknown): v is number | null => v === null || v === undefined || (typeof v === "number" && Number.isInteger(v) && v >= 0);

function countsWords(step: Record<string, unknown>): string | undefined {
  if (isText(step["counts_words"]) && step["counts_words"] !== "") return step["counts_words"];
  const counts = step["counts"];
  if (counts === null || counts === undefined) return DATASET_LOAD_WORDS.noRun;
  if (typeof counts !== "object") return undefined;
  const c = counts as Record<string, unknown>;
  // A withheld view with no words of its own is still never drawn as a figure.
  if (c["withheld"] === true) return undefined;
  const read = c["rows_read"];
  const rejected = c["rows_rejected"];
  const held = c["rows_held"];
  if (![read, rejected, held].every(isCount) || typeof read !== "number") return undefined;
  return `${read} rows read, ${typeof rejected === "number" ? rejected : 0} rejected, ${typeof held === "number" ? held : 0} held`;
}

/** The report the Conduit answered (IS6b2's `DatasetLoadReport`), as the page draws it; `undefined` for anything that is not one. */
export function reportView(json: unknown, datasetName: string): ReportView | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const r = json as Record<string, unknown>;
  const steps = r["steps"];
  const stopped = r["where_it_stopped"];
  const fields = ["started_by", "started_at", "status", "status_words", "order_words", "summary_words"];
  if (!fields.every((f) => isText(r[f])) || !Array.isArray(steps) || !Array.isArray(stopped) || !stopped.every(isText)) return undefined;
  if (r["finished_at"] !== null && r["finished_at"] !== undefined && !isText(r["finished_at"])) return undefined;
  const rows: ReportRow[] = [];
  for (const raw of steps) {
    if (typeof raw !== "object" || raw === null) return undefined;
    const step = raw as Record<string, unknown>;
    const counts = countsWords(step);
    const version = step["version"];
    if (!isText(step["label"]) || !isText(step["outcome_words"]) || counts === undefined) return undefined;
    if (version !== null && (typeof version !== "number" || !Number.isInteger(version))) return undefined;
    rows.push({
      pipeline: step["label"],
      version: typeof version === "number" ? `v${version}` : DATASET_LOAD_WORDS.versionNone,
      outcome: step["outcome_words"],
      counts,
    });
  }
  const w = DATASET_LOAD_WORDS.summary;
  const finished = r["finished_at"];
  return {
    heading: DATASET_LOAD_WORDS.reportHeading(datasetName),
    summary: [
      [w.startedBy, r["started_by"] as string],
      [w.started, whenWords(r["started_at"] as string)],
      [w.finished, isText(finished) ? whenWords(finished) : DATASET_LOAD_WORDS.notFinished],
      [w.status, r["status_words"] as string],
      [w.order, r["order_words"] as string],
      [w.outcome, r["summary_words"] as string],
    ],
    whereItStopped: stopped as string[],
    rows,
    running: r["status"] === "running",
  };
}

// ------------------------------------------------------------------------------------------------ the list, read

export interface ListRow {
  started: string;
  startedBy: string;
  status: string;
  loadId: string;
}

export interface ListView {
  heading: string;
  rows: ListRow[];
  /** The cursor of the next page, when the Conduit said there are more: never a page cut silently (rule 2). */
  next: string | null;
}

const LOAD_ID = /^[A-Za-z0-9_-]{1,100}$/;
const CURSOR = /^[A-Za-z0-9_=-]{1,200}$/;

/** Whether a load's id or a cursor is one the page will put in an address. */
export const isLoadId = (value: unknown): value is string => typeof value === "string" && LOAD_ID.test(value);
export const isCursor = (value: unknown): value is string => typeof value === "string" && CURSOR.test(value);

/** The list the Conduit answered (IS6b2's `DatasetLoadList`); `undefined` for anything that is not one. */
export function listView(json: unknown, datasetName: string): ListView | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const body = json as Record<string, unknown>;
  const loads = body["loads"];
  const next = body["next_before"];
  if (!Array.isArray(loads) || !(next === null || next === undefined || isCursor(next))) return undefined;
  const rows: ListRow[] = [];
  for (const raw of loads) {
    const l = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
    if (!isLoadId(l["load_id"]) || !isText(l["started_at"]) || !isText(l["started_by"]) || !isText(l["status_words"])) return undefined;
    rows.push({ started: whenWords(l["started_at"]), startedBy: l["started_by"], status: l["status_words"], loadId: l["load_id"] });
  }
  return { heading: DATASET_LOAD_WORDS.listHeading(datasetName), rows, next: isCursor(next) ? next : null };
}
