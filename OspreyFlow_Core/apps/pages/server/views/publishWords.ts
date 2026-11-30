/**
 * The Deploy page's words and the plain logic they read from (slice IS5e1; scenario PB), re-expressed from the React screen Scenario PB
 * cites, for the GOV.UK tree's page. Nothing here is a page or a call: a word, or a function from what the Conduit answered to words,
 * so each is a test's to read. The Studio's words throughout (ADR-140 decision 2): a pipeline is deployed, never anything else.
 */

/** A pipeline as `StudioRecipeDraft` serialises it: the fields the page reads. */
export interface Draft {
  label: string;
  version: number;
  status: string;
  schedule_cron: string | null;
  schedule_watch: string | null;
  schedule_timezone: string | null;
  /** The schedule's state, which the schedule form reads (slice IS5e2): the dataset whose folder is watched, whether it is paused and
   * why, who set it, and who owns it externally. Each is null (or false) when the Conduit gave none of its kind. */
  dataset_id: string | null;
  schedule_paused: boolean;
  schedule_paused_reason: string | null;
  schedule_owner: string | null;
  owned_externally_by: string | null;
}

export const DEPLOY_WORDS = {
  title: "Ingest Studio · Deploy",
  heading: "Deploy",
  choose: "Choose a pipeline to deploy it, or to run one that is deployed.",
  noPipelines: "No pipeline loads into this dataset yet.",
  pipelinesUnreadable: "The pipelines could not be read. Try again in a few minutes.",
  noDataset: "This case loads into no dataset, so it has no pipelines.",
  back: "Back to the pipelines",
  deployAs: (version: number) => `Deploy as v${version}`,
  deployAndRun: "Deploy and run now",
  runNow: "Run now",
  committed:
    "Deploying commits a version; it does not run it or schedule it. This pipeline is run, and its schedule and folder watch are set, on the Runs tab.",
  runReads:
    "Runs on the file Test checked. If that file has changed since, or the source is another file, Run says so and loads nothing: run Test again first.",
  flagged:
    "This pipeline needs attention: the ontology has changed since it was deployed. Its scheduled runs are blocked until someone reopens it, checks the mapping still holds, and deploys it again.",
  deployed: (version: number) => `Deployed as v${version}.`,
  deployedThenRun: (version: number) => `Deployed as v${version}, then run.`,
  deployStopped: (why: string) => `Deploying stopped, so nothing was run. ${why}`,
  unreadableDraft: "The pipeline could not be read. Try again in a few minutes.",
  unreadableReport: "The run finished, but its report could not be read: the Runs place shows its outcome.",
  runUnconfirmed:
    "The run could not be confirmed: it may still be running, or it may have stopped part of the way. The Runs place shows its outcome; do not run it again until it does.",
  readWhat: "Reading this pipeline",
  deployWhat: "Deploying this pipeline",
  runWhat: "Running this pipeline",
  deployFailed: "Deploying",
  runFailed: "The run",
  bannerTitle: "Success",
  withheld: "Counts withheld — some of what it loaded is above your clearance or restricted to another unit",
  held: (n: number) => `Rows held for review: ${n} — a reviewer releases or rejects them on the Runs tab or in Monitoring › Held rows`,
  notUnderstood: "That request was not understood.",
  // Reopen for editing (slice IS5e3). The store supersedes the deployed version and makes a draft one version ahead holding no
  // schedule (`studio_recipes.py` `create_new_version`), so the banner says so: never that the deployed version keeps running.
  reopen: "Reopen for editing",
  // The draft's Test (slice IS5g1), which Deploy waits for.
  testLink: "Test this pipeline",
  reopened: (version: number) => [
    `v${version} is open for editing.`,
    `v${version - 1} is no longer deployed, so it does not run, by hand or on a schedule, until a version is deployed again.`,
    "A schedule or folder watch is not carried to the new version: set it again once it is deployed.",
  ],
  reopenAsViewer: "You can read this case but not change it: reopening a pipeline needs editor access to the case.",
  reopenWhat: "Reopening this pipeline",
  reopenFailed: "Reopening",
} as const;

/** A status as the screen's tag says it. */
const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  published: "Deployed",
  flagged: "Needs attention — the ontology changed since it was deployed",
  superseded: "Previous version",
};
export const statusLabel = (status: string): string => STATUS_LABEL[status] ?? status;

/** The screen's words for a refusal it names by its code; the Conduit's own words for any other. */
const REFUSAL_WORDS: Record<string, string> = {
  studio_recipe_not_verified: "This draft hasn't passed Test since its last edit — run Test again before deploying.",
  studio_recipe_not_a_draft: "This pipeline has already moved past draft — nothing to deploy here.",
  studio_recipe_cannot_version: "Only a deployed pipeline, or one that needs attention, can be reopened for a further edit.",
  recipe_not_runnable: "This pipeline isn't deployed — a draft, a previous version or one that needs attention can't be run.",
  source_above_clearance: "This source is marked above your clearance, so you can't load it. A loader cleared for its marking must run it.",
};

/**
 * A refusal in words: the screen's for a code it names; else the Conduit's own `problems` (joined), `detail` (a string, or the `detail`
 * inside a coded one) or `message`; null when it gave none.
 */
export function refusalOf(json: unknown): string | null {
  const said = json as { error?: unknown; problems?: unknown; detail?: unknown; message?: unknown } | undefined;
  const inner = said?.detail as { error?: unknown; detail?: unknown } | undefined;
  const code = typeof said?.error === "string" ? said.error : typeof inner === "object" && inner !== null && typeof inner.error === "string" ? inner.error : null;
  if (code !== null && REFUSAL_WORDS[code] !== undefined) return REFUSAL_WORDS[code];
  if (Array.isArray(said?.problems) && said.problems.length > 0 && said.problems.every((p) => typeof p === "string")) return (said.problems as string[]).join("; ");
  if (typeof said?.detail === "string" && said.detail.trim() !== "") return said.detail;
  if (typeof inner === "object" && inner !== null && typeof inner.detail === "string" && inner.detail.trim() !== "") return inner.detail;
  if (typeof said?.message === "string" && said.message.trim() !== "") return said.message;
  return null;
}

/** Whether a 403 is the source's marking against the reader's clearance: said in words, past every gate, not a refusal of the page. */
export const isAboveClearance = (json: unknown): boolean => (json as { error?: unknown } | undefined)?.error === "source_above_clearance";

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** The draft whole, or `undefined`: its label, version, status and schedule, of their kinds. */
export function readDraft(value: unknown): Draft | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const d = value as Record<string, unknown>;
  if (typeof d["label"] !== "string" || !isCount(d["version"]) || typeof d["status"] !== "string") return undefined;
  for (const key of ["schedule_cron", "schedule_watch", "schedule_timezone"]) if (!(d[key] === null || d[key] === undefined || typeof d[key] === "string")) return undefined;
  const text = (key: string): string | null => (typeof d[key] === "string" ? (d[key] as string) : null);
  return {
    label: d["label"],
    version: d["version"],
    status: d["status"],
    schedule_cron: text("schedule_cron"),
    schedule_watch: text("schedule_watch"),
    schedule_timezone: text("schedule_timezone"),
    dataset_id: text("dataset_id"),
    schedule_paused: d["schedule_paused"] === true,
    schedule_paused_reason: text("schedule_paused_reason"),
    schedule_owner: text("schedule_owner"),
    owned_externally_by: text("owned_externally_by"),
  };
}

/** What a deploy sends (the screen's): the schedule the draft already holds, and none of its own. */
export function deployBody(d: Draft): { schedule_cron: string | null; schedule_watch: string | null; schedule_timezone: string | null } {
  return { schedule_cron: d.schedule_cron, schedule_watch: d.schedule_watch, schedule_timezone: d.schedule_cron ? d.schedule_timezone : null };
}

/**
 * A run's outcome in words, as the screen's load result says it, or `undefined` for a report the page cannot read whole: the load, the
 * rows read, what it made, what it rejected and held, and what the case's rules did. Withheld counts are said to be, never drawn as
 * nothing (rule 2: a held load must never read as one that made nothing).
 */
export function outcomeOf(value: unknown): string[] | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const r = value as Record<string, unknown>;
  if (typeof r["load_id"] !== "string" || typeof r["withheld"] !== "boolean") return undefined;
  const ran = `Ran: load ${r["load_id"]}.`;
  if (r["withheld"]) return [ran, DEPLOY_WORDS.withheld];
  for (const key of ["rows_read", "nodes_created", "nodes_referenced", "edges_created", "rows_held"]) if (!isCount(r[key])) return undefined;
  if (!Array.isArray(r["rejections"]) || !Array.isArray(r["rule_notes"]) || !(r["rule_notes"] as unknown[]).every((n) => typeof n === "string")) return undefined;
  const held = r["rows_held"] as number;
  return [
    ran,
    `Rows read: ${String(r["rows_read"])}`,
    `Nodes created: ${String(r["nodes_created"])}`,
    `Nodes referenced: ${String(r["nodes_referenced"])}`,
    `Edges created: ${String(r["edges_created"])}`,
    `Rows rejected: ${(r["rejections"] as unknown[]).length}`,
    ...(held > 0 ? [DEPLOY_WORDS.held(held)] : []),
    ...(r["rule_notes"] as string[]),
  ];
}
