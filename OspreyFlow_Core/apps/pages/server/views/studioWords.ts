/**
 * The Studio pages' words and the plain logic they read from (slice IS5a): the frame (`IngestStudio.tsx`, the readiness
 * strip, the rights gate) and Releases (`ReleasesTab.tsx`), re-expressed for the Default tree's pages. Nothing here is a page
 * or a call: a word, or a function from what the Conduit answered to words, so each is a test's to read.
 *
 * Why this is not `packages/glass-shared`: the dataset and pack helpers (in `packages/glass-shared/src/ingest/studio`), the
 * Needs-you words and `releaseName` are shared plain TypeScript, but the server compiles under `NodeNext`, which wants a file
 * extension on every relative import, and the shared package's files have none, so a server file cannot import them (a module
 * the browser build bundles can). The few functions the server needs are written once here and held to the shared ones'
 * answers by `test/server/studioShared.test.ts`, which runs both on the same inputs. When the server is bundled rather than
 * compiled file by file, this file's copies go and the imports come in.
 *
 * Rights are named, never their identifiers; the roles that hold a right are not named at all (see `whyNot`).
 */
import { DISABLED_ACCOUNT_WORDS, actionableAnswerWords, isDisabledAnswer } from "@ospreyflow/glass-shared";

export type StudioPlace = "model" | "sources" | "pipelines" | "runs" | "releases";

/** A dataset of the person's unit, as `GET /v1/datasets` answers it: what Load data opens on (owner's ruling R102; FC14). */
export interface StudioDataset {
  id: string;
  name: string;
}

// ------------------------------------------------------------------------------------------------ the frame's words

export const STUDIO_WORDS = {
  choosePlace: "Choose a step above, or a page from the list.",
  /** A read the person's rights do not open, said with the right it needs and what to do (REQ-044; the F1 look's finding 3). */
  readNeeds: (what: string, right: string) => `${what} needs ${right}. Ask an administrator to give it to you.`,
  /** The place's name on screen: the glossary's task name (REQ-050, REQ-051; `glossary/0.7.5-foundation.json`). */
  place: "Load data",
  noDataset: "Your unit has no dataset to load data into yet.",
  datasetLabel: "Dataset",
  switchButton: "Switch dataset",
  /** The same words for another unit's dataset and one that does not exist (rule 3): nobody learns what exists by how it is refused. */
  switchRefused: "You can't open that dataset, or it does not exist.",
  datasetsUnreadable:
    "Your unit's datasets could not be read just now, so Load data cannot say which dataset it is open on. Try again in a few minutes.",
  pipelinesUnreadable: "The pipelines could not be read just now. Try again in a few minutes.",
  rightsUnreadable: "Your rights could not be read just now, so every action is offered and the service decides.",
  stripLabel: "Where this dataset stands",
  /** The title of a GOV.UK error summary on the Studio's pages (slice GS0). */
  problemTitle: "There is a problem",
  placesLabel: "Load data places",
  needsYouCame: (proposed: number, datasetName: string) =>
    proposed > 0
      ? `Needs you sent you here: ${plural(proposed, "proposed link type", "proposed link types")} to decide in ${datasetName}. They are in Proposals and versions.`
      : `Needs you sent you here: the proposed link types of ${datasetName} are in Proposals and versions.`,
  help: {
    title: "Roles, teams and Authors",
    intro:
      "What you can do in Load data depends on the rights your roles give you. An administrator gives roles and teams; the Studio says which right an action needs when you do not hold it.",
    roles: "Your roles",
    rights: "Your rights",
    nothing: "none",
    rolesUnreadable: "Your roles could not be read just now.",
  },
} as const;

/**
 * The places in order, with the labels the screens use: ids and labels only, which no page edits (slice F1). Which page a
 * place is, in a tree, is said on that page's own module (`place` in `pages.ts`), and the frame reads it from the pages its tree
 * serves; a place no page of the tree names opens the Studio in the workspace. `test_page_lists_merge.py` holds this list to
 * one place, its id and its label, to a line.
 */
export const PLACES: readonly { id: StudioPlace; label: string }[] = [
  { id: "model", label: "1 Model" },
  { id: "sources", label: "2 Sources" },
  { id: "pipelines", label: "3 Pipelines" },
  { id: "runs", label: "4 Runs" },
  { id: "releases", label: "5 Releases" },
];

/** The Needs-you words the Studio uses (`packages/glass-shared/src/admin/needsYou/needsYouApi.ts`, `NEEDS_YOU_WORDS`). */
export const NEEDS_YOU_WORDS = {
  reminder: (n: number) => `${plural(n, "proposed link type waits", "proposed link types wait")} for you in Proposals and versions.`,
  reminderTip:
    "Analysts proposed new link types for this dataset. Decide them in Proposals and versions: added to the draft model, a type is made live with the next model version.",
  unreadProposals: "The proposed link types waiting for you could not be counted; Proposals and versions lists them.",
} as const;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Load data's own page with no dataset named: it opens on the first of the person's unit's datasets. What a page that is not Load
 * data's links to (a case's page knows its case, not which of the unit's datasets Load data should open on): never a case.
 */
export const STUDIO_HOME = "/studio";

/** Load data's own page for a dataset (0.7.5, slice D5; keyed by the dataset, never a case: owner's ruling R102, FC14). */
export function studioHomeHref(datasetId: string): string {
  return `/studio?dataset=${encodeURIComponent(datasetId)}`;
}

/** The address of a place, for a dataset: the path of the page that is the place, or Load data's own page when none is (`undefined`). */
export function placeHref(path: string | undefined, datasetId: string): string {
  return path === undefined ? studioHomeHref(datasetId) : `${path}?dataset=${encodeURIComponent(datasetId)}`;
}

// ------------------------------------------------------------------------------------------------------- the datasets

/**
 * The datasets Load data offers, from `GET /v1/datasets` as the Conduit answered it (the person's unit's: never an analyst layer
 * or a drawn dataset), each once, in the Conduit's order; `undefined` when the answer is not a list of datasets (rule 2: never
 * drawn as none).
 */
export function unitDatasets(body: unknown): StudioDataset[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const seen = new Map<string, StudioDataset>();
  for (const item of body as unknown[]) {
    const row = item as { id?: unknown; name?: unknown } | null;
    if (typeof row !== "object" || row === null || typeof row.id !== "string" || row.id === "") return undefined;
    if (!seen.has(row.id)) seen.set(row.id, { id: row.id, name: typeof row.name === "string" && row.name.trim() !== "" ? row.name : row.id });
  }
  return [...seen.values()];
}

/** The strip's model item when the dataset's packs were not read. */
export const MODEL_NOT_READ = "see the domain model";

export const PACKS: readonly { name: string; label: string }[] = [
  { name: "fibo", label: "Financial fraud and AML (FIBO)" },
  { name: "niem", label: "Crime case analysis (NIEM)" },
  { name: "stix", label: "Cyber threat analytics (STIX 2.1)" },
];

/** The domain model in words: the POLE core, then each pack the dataset's live model carries, in the catalogue's order. */
export function modelInWords(packs: readonly string[] | undefined): string {
  const named = PACKS.filter((p) => (packs ?? []).includes(p.name)).map((p) => p.label);
  return ["POLE core", ...named].join(" + ");
}

// ------------------------------------------------------------------------------------------------ the readiness strip

export interface Pipeline {
  recipe_id?: string;
  /** The pipeline's name, as the Studio shows it. */
  label?: string;
  version?: number;
  /** The dataset it loads into; `null` for one made before datasets were stamped (the dataset map leaves it out). */
  dataset_id?: string | null;
  /** The recipe as a graph of stages; `null` for one kept without (a version 1 recipe). */
  pipeline?: { nodes?: { id: string; kind: string }[]; edges?: { source: string; target: string }[] } | null;
  status?: string;
  source_location?: string | null;
  verified_at?: string | null;
}

export interface Run {
  started_at: string;
  outcome: string;
}

export interface Source {
  location?: string;
}

export function isDeployed(p: Pipeline): boolean {
  return p.status === "published" || p.status === "flagged";
}

export function isUntested(p: Pipeline): boolean {
  return p.status === "draft" && !p.verified_at;
}

export function sourcesInWords(sources: readonly Source[] | "unreadable", pipelines: readonly Pipeline[]): string {
  if (sources === "unreadable") return "sources could not be read";
  const registered = new Set(sources.map((s) => s.location));
  const read = [...new Set(pipelines.map((p) => p.source_location).filter((s): s is string => !!s))];
  const loose = read.filter((f) => !registered.has(f)).length;
  const count = `${sources.length} ${sources.length === 1 ? "source" : "sources"}`;
  return loose ? `${count} · ${loose} ${loose === 1 ? "file" : "files"} not registered` : count;
}

export function lastRunInWords(runs: Record<string, readonly Run[]>): string {
  const all = Object.values(runs).flat();
  const last = all.reduce<Run | null>((latest, r) => (!latest || r.started_at > latest.started_at ? r : latest), null);
  if (!last) return "no run yet";
  const at = new Date(last.started_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  return `last run ${at} UTC, ${last.outcome}`;
}

const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * R208 (B5 (a)): the demo seed's loads on record, in words, for Load data: "Loaded by the demo seed on 9 December 2026: 1,203 items
 * and 2,210 links."; more than one, the times, the last one's date and the last one's own counts, never summed (the review's S5: a seed
 * run into a second case writes the same items again). Counts the Conduit withheld (the review's S1) are not said: the sentence ends at
 * the date. The date is the record's own, in UTC; the counts are the distinct items and links that seed run wrote.
 */
export function seededInWords(seeded: { times: number; lastAt: string; last: { items: number; links: number } | null }): string {
  const at = new Date(seeded.lastAt);
  const day = `${at.getUTCDate()} ${MONTHS_LONG[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
  const n = (x: number): string => x.toLocaleString("en-GB");
  const c = seeded.last;
  const what = c === null ? "" : `: ${n(c.items)} ${c.items === 1 ? "item" : "items"} and ${n(c.links)} ${c.links === 1 ? "link" : "links"}`;
  return seeded.times === 1 ? `Loaded by the demo seed on ${day}${what}.` : `Loaded by the demo seed ${seeded.times} times, last on ${day}${what}.`;
}

/** The strip's items, in words. */
export function stripItems(input: {
  packs: readonly string[] | undefined;
  pipelines: readonly Pipeline[] | "unreadable";
  sources: readonly Source[] | "unreadable";
  runs: Record<string, readonly Run[]>;
  /** A pipeline's runs could not be read (refused, or the Conduit failed): the last run is then not known, which is not "no run yet". */
  runsUnread?: boolean;
}): string[] {
  const list = input.pipelines === "unreadable" ? [] : input.pipelines;
  const untested = list.filter(isUntested).length;
  return [
    // Packs not read (the person does not hold Edit domain model, or the read failed) are said as on 1 Model, never guessed.
    `Model: ${input.packs === undefined ? MODEL_NOT_READ : modelInWords(input.packs)}`,
    sourcesInWords(input.sources, list),
    input.pipelines === "unreadable"
      ? "pipelines could not be read"
      : `${list.length} ${list.length === 1 ? "pipeline" : "pipelines"}${untested ? ` · ${untested} untested` : ""}`,
    input.runsUnread ? "last run could not be read" : lastRunInWords(input.runs),
  ];
}

/** The frame's heading: the place, and the dataset it is open on when there is one (batch 1, slice 14; the design's row 2). */
export function studioHeading(frame: { datasetId: string | null; datasetName: string; datasetsProblem: string | null }): string {
  return frame.datasetsProblem === null && frame.datasetId !== null ? `${STUDIO_WORDS.place} · ${frame.datasetName}` : STUDIO_WORDS.place;
}

/** A Load data page's heading (FE9; the prototype's `loaddata`): its own name, the part of its title after "Load data · " (Runs, Sources,
 * …); the frame alone is Load data itself. The dataset is said by the bar ("Load data › {dataset}"), not the heading. */
export function pageHeading(title: unknown): string {
  const own = typeof title === "string" && title !== "" ? title : STUDIO_WORDS.place;
  const prefix = `${STUDIO_WORDS.place} · `;
  return own.startsWith(prefix) ? own.slice(prefix.length) : own;
}

/** The strip's items as the one line of state under the heading: "Domain model: …", then the rest, joined (the design's row 2). */
export function stateLine(items: readonly string[], mapped?: { mapped: number; of: number }): string {
  const line = items.map((item, i) => (i === 0 ? item.replace(/^Model: /, "Domain model: ") : item));
  if (mapped !== undefined) line.push(`${mapped.mapped} of ${mapped.of} types mapped`);
  return line.join(" · ");
}

/** What each of the strip's four items is about, for a tree that draws the strip as a summary list (the GOV.UK tree: slice GS0). */
export const STRIP_KEYS = ["Model", "Sources", "Pipelines", "Last run"] as const;

/**
 * The strip's items as a summary list's rows: each item's subject as the key and the item's own words as the value. The model's
 * item says "Model: …", and the key says it once, so the value leaves the prefix off; the words are otherwise `stripItems`' own.
 */
export function stripRows(items: readonly string[]): { key: string; value: string }[] {
  return items.map((item, i) => {
    const key = STRIP_KEYS[i] ?? "";
    return { key, value: i === 0 ? item.replace(/^Model: /, "") : item };
  });
}

// -------------------------------------------------------------------------------------------------- the rights gate

/** The screens' name for a right: `edit_target_model` is "Edit domain model"; any other is its words capitalised. */
const RIGHT_NAMES: Record<string, string> = {
  edit_target_model: "Edit domain model",
  verify_submitted: "Verify submitted data",
  merge_submitted: "Merge submitted data",
};

export function rightName(right: string): string {
  const named = RIGHT_NAMES[right];
  if (named) return named;
  const words = right.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Why a person cannot take an action needing every one of `needs`, or `null` when they can (or when their rights are not
 * known: the action is then offered, and the Conduit answers for itself). The right's name only: the roles that hold a right
 * are not in any answer the Conduit gives a person (`GET /v1/me` has their own roles, `GET /v1/me/rights` their rights), and
 * the table that names them is now in the shared package (the role words, under `packages/glass-shared/src`), which this page does not use. This is words, not
 * access control: the Conduit refuses all the same (rule 3).
 */
export function whyNot(held: ReadonlySet<string> | null, needs: readonly string[]): string | null {
  if (held === null) return null;
  const missing = needs.find((right) => !held.has(right));
  return missing === undefined ? null : `You need ${rightName(missing)}. Ask an administrator to give it to you.`;
}

// ------------------------------------------------------------------------------------------------------- Releases

export const RELEASE_WORDS = {
  noDataset: "No dataset is open, so there is nothing to release.",
  intro:
    "A release carries this dataset's domain model, its published pipelines and its reference lists' definitions to another environment, as YAML. It never carries a credential, loaded data, case membership, an owner, or a licensed screening list's rows.",
  noExport: "Exporting needs Edit domain model and Publish pipelines.",
  noImport: "Importing needs Edit domain model and Edit pipelines.",
  drafts: "Everything imported is a draft. Make the model live on its own page when it is ready.",
  checkFirst: "Check the folder first: the import is offered once the check finds nothing wrong.",
  replaceOwn: "Replace my draft of the domain model",
  replaceOwnHint:
    "You have a draft of this dataset's domain model open. Importing replaces it, and what is not yet live is lost.",
  chooseFolder: "Choose the release's folder first.",
  gone: "That folder is no longer held. Choose the folder again.",
  badName: "A file in the folder has a name a release cannot use.",
  notInRelease: "That file is not in the release.",
  tooLarge: "That folder is larger than the Studio holds for a check (2 MB).",
  tooMany: "That folder has more files than the Studio holds for a check (200).",
  sessionEnding: "Your sign-in is about to end, so the folder could not be held. Sign in again and choose the folder again.",
  folderRead: (n: number) => `Read ${n} ${n === 1 ? "file" : "files"} from the folder.`,
  exported: (n: number) => `The release has ${n} ${n === 1 ? "file" : "files"}.`,
  // The same words whether or not a pipeline was left out, with no count (rules 3 and 7; batch 1, the Releases known issue: the
  // count told a less-cleared releaser that pipelines above them exist); rule 2: a bundle is never shown as whole when it may not be.
  leftOut: " Any published pipeline marked above what you may view is not in it.",
  cliHint: (datasetId: string, name: string, version: string) =>
    `To keep the files as a folder, run: ospreyflow release export ${datasetId} --name ${name} --release-version ${version} --out <folder>`,
  missingConnection: (name: string) =>
    `This environment has no connection named “${name}”: add one in Admin › Connections before a run.`,
  note: (note: string) => `Note: ${note}.`,
} as const;

export const ACTION_WORDS: Record<string, string> = {
  new_draft: "a new draft",
  replaces_draft: "the draft, in place of the one open now",
};

/** A release's name as Kubernetes takes one: lower case, digits, '-' and '.'. */
export function releaseName(datasetName: string): string {
  const slug = datasetName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, 60) || "release";
}

export interface Plan {
  dry_run?: boolean;
  items?: { role?: string; name: string; action: string }[];
  refused?: string[];
  missing_connections?: string[];
  notes?: string[];
  replaces_own_draft?: boolean;
  own_draft_version?: number;
}

export interface PlanView {
  refused: string[];
  lines: string[];
  captions: string[];
}

/** The plan in words: what would be (or was) written, and the connection and notes lines. */
export function planView(plan: Plan, dryRun: boolean): PlanView {
  return {
    refused: plan.refused ?? [],
    lines: (plan.items ?? []).map(
      (item) => `${dryRun ? "Would write" : "Wrote"} ${item.name} as ${ACTION_WORDS[item.action] ?? "a draft"}.`,
    ),
    captions: [
      ...(plan.missing_connections ?? []).map((name) => RELEASE_WORDS.missingConnection(name)),
      ...(plan.notes ?? []).map((note) => RELEASE_WORDS.note(note)),
    ],
  };
}

/**
 * A refusal in words. The same words for a dataset that is not the person's and a right they do not hold: the Conduit answers
 * both as a refusal, and the page must not tell them apart (rule 3: nobody learns what exists by how a refusal is worded).
 *
 * Its own `problems` and `refused` lists, which are the release's own faults, are shown as it sent them. So is a string
 * `detail` on any other refusal (4xx), as the React screen's `wordsOf` shows it: the import into a composite or a drawn dataset
 * is 409 with the reason in `detail`, a permanent refusal that must not read as a passing fault. The `detail` of a 401, a 403
 * and a 404 is never shown (the 403's names the right, and the 404's is the same as for a dataset that does not exist). Only a
 * Conduit that failed (5xx, or an answer the page could not read) is worded as a fault to try again; a 4xx never is.
 */
/** A page's Conduit 401 that is neither the disabled nor an actionable refusal: the words every page said before slice SI2. */
export const SESSION_ENDED_WORDS = "Your session has ended, or your access could not be checked. Sign in again.";

export function refusalWords(status: number, body: unknown, what: string): string {
  // A 401 (slice SI2): the disabled words only on the Conduit's own exact words, an actionable refusal by its own words, and every
  // other 401 as before. None is guessed from the status alone (`packages/glass-shared/src/auth/refusals.ts`).
  if (isDisabledAnswer(status, body)) return DISABLED_ACCOUNT_WORDS;
  const actionable = actionableAnswerWords(status, body);
  if (actionable !== null) return actionable;
  if (status === 401) return SESSION_ENDED_WORDS;
  if (status === 403 || status === 404) {
    return `${what} is not available to you: it needs rights you do not hold, or the dataset is not one of yours.`;
  }
  const said = body as { problems?: unknown; refused?: unknown; detail?: unknown } | undefined;
  for (const list of [said?.problems, said?.refused]) {
    if (Array.isArray(list) && list.length > 0 && list.every((line) => typeof line === "string")) return (list as string[]).join("; ");
  }
  if (status >= 400 && status < 500) {
    return typeof said?.detail === "string" && said.detail.trim() !== "" ? said.detail : `${what} was refused (${status}).`;
  }
  return `${what} could not be carried out just now. Nothing was changed. Try again in a few minutes.`;
}

/** The path inside the release for a file a folder sent: the folder's own name taken off, as `bundleFromFolder` does. Null for a name a release cannot use. */
export function bundlePath(filename: string): string | null {
  if (filename === "" || filename.length > 255 || /[\u0000-\u001f\u007f\\]/.test(filename)) return null;
  const parts = filename.split("/");
  const inside = parts.length > 1 ? parts.slice(1) : parts;
  if (inside.some((part) => part === "" || part === "." || part === "..")) return null;
  if (parts.length > 1 && parts[0] === "") return null;
  return inside.join("/");
}

/** A download's file name: the path with each slash made `__`, and only plain characters kept. */
export function downloadName(path: string): string {
  return path.replace(/\//g, "__").replace(/[^A-Za-z0-9._-]/g, "_");
}
