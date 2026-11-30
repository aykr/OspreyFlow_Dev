/**
 * Registering a source, step by step by form: the words and the plain logic they read from (slice IS5b4; scenario SN, rows SN33 to
 * SN46), re-expressed from the React wizard (`apps/workspace/src/ingest/sources/RegisterSourceWizard.tsx`) for the GOV.UK tree's page.
 * `fileNameOf` and `readOf` are React's written once more, held to React's own by `test/govuk/studio-source-register.test.ts` (SN35) on
 * the same inputs. The governance step's fields are IS5b3's (`sourceGovernanceWords.ts`, `tree-govuk/studio/governance-fields.njk`).
 */
import { GOVERNANCE_FIELDS, governanceBody, missingOf } from "./sourceGovernanceWords.js";
import type { GovernanceForm } from "./sourceGovernanceWords.js";

/** The steps, in order; the second is "File" for a file and "What to read" for a connection, as React names them. */
export const STEPS = ["connection", "file", "governance", "check"] as const;
export type Step = (typeof STEPS)[number];

/** What a connection's read is made of, as text: React's `ReadFields`, under the names the forms post. */
export const READ_FIELDS = ["table", "columns", "path", "records_at", "pattern", "folder", "format", "athena", "named_query"] as const;

/** Every answer the steps ask, each as the text posted: the connection, the file, the read, the name, the governance. */
export const ANSWER_FIELDS: readonly string[] = ["connection", "location", ...READ_FIELDS, "name", ...GOVERNANCE_FIELDS];

/** Which answers each step asks; the others travel as hidden fields. */
export const STEP_FIELDS: Record<Step, readonly string[]> = {
  connection: ["connection"],
  file: ["location", ...READ_FIELDS],
  governance: ["name", ...GOVERNANCE_FIELDS],
  check: [],
};

export type Answers = Record<string, string>;

/** The answers posted or carried in the address: each field the steps ask, nothing else, as text. */
export function answersFrom(fields: Record<string, string | undefined>): Answers {
  const out: Answers = {};
  for (const key of ANSWER_FIELDS) {
    const v = fields[key];
    // Never cut short: an answer too long for the route is the route's to refuse, in its words (rule 2).
    out[key] = typeof v === "string" ? v : "";
  }
  if (out["format"] !== "parquet") out["format"] = "csv";
  if (out["athena"] !== "named_query") out["athena"] = "table";
  return out;
}

export const governanceOfAnswers = (a: Answers): GovernanceForm => {
  const form = {} as GovernanceForm;
  for (const key of GOVERNANCE_FIELDS) form[key] = a[key] ?? "";
  if (form.refresh_trigger !== "watch") form.refresh_trigger = "manual";
  if (form.refresh_mode !== "incremental") form.refresh_mode = "snapshot";
  if (form.refresh_dropped !== "withdraw") form.refresh_dropped = "keep";
  return form;
};

/** A source's own name for its file: lower case, digits, '-' and '_' (React's `fileNameOf`, the Conduit's rule). */
export function fileNameOf(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .slice(0, 63);
}

/** The source's read in the shape the Conduit takes; `null` while a field it needs is missing (React's `readOf`). */
export function readOf(kind: string, a: Answers): Record<string, unknown> | null {
  const recordsAt = (a["records_at"] ?? "").trim() || null;
  const table = (a["table"] ?? "").trim();
  if (kind === "s3") {
    const folder = (a["folder"] ?? "").trim();
    return { kind: "s3", folder: folder && !folder.endsWith("/") ? `${folder}/` : folder, format: a["format"] === "parquet" ? "parquet" : "csv" };
  }
  if (kind === "athena") {
    if (a["athena"] !== "named_query") return table ? { kind: "athena", table, named_query: null } : null;
    const named = (a["named_query"] ?? "").trim();
    return named ? { kind: "athena", table: null, named_query: named.toLowerCase() } : null;
  }
  if (kind === "sql") {
    if (!table) return null;
    const columns = (a["columns"] ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    return { kind: "sql", table, columns };
  }
  const path = (a["path"] ?? "").trim();
  const pattern = (a["pattern"] ?? "").trim();
  if (kind === "api") return path ? { kind: "api", path, records_at: recordsAt } : null;
  if (kind === "json") return pattern ? { kind: "json", pattern, records_at: recordsAt } : null;
  return null;
}

/** What a step still needs before the next, in React's manner ("Still to give: …"); empty when the step is complete. */
export function stepMissing(step: Step, kind: string | null, a: Answers, connectionIds: readonly string[]): string[] {
  if (step === "connection") return connectionIds.includes(a["connection"] ?? "") ? [] : [REGISTER_WORDS.missingConnection];
  if (step === "file") {
    if (kind === "files") return (a["location"] ?? "") !== "" ? [] : [REGISTER_WORDS.missingFile];
    return readOf(kind ?? "", a) === null ? [REGISTER_WORDS.missingRead(kind ?? "")] : [];
  }
  if (step === "governance") {
    const name = (a["name"] ?? "").trim();
    const out: string[] = [];
    if (name === "" || (kind !== "files" && fileNameOf(name) === "")) out.push(REGISTER_WORDS.missingName);
    return [...out, ...missingOf(governanceOfAnswers(a))];
  }
  return [];
}

/** Exactly `RegisterSourceInput`, as React's `register` builds it. */
export function registerBody(kind: string, a: Answers): Record<string, unknown> {
  const through = kind !== "files";
  const governance = governanceBody(governanceOfAnswers(a));
  return {
    connection_id: a["connection"] ?? "",
    name: (a["name"] ?? "").trim(),
    location: through ? fileNameOf(a["name"] ?? "") : (a["location"] ?? ""),
    read: through ? readOf(kind, a) : null,
    connector_profile: "generic-csv",
    handling: governance.handling,
    legal_basis: governance.legal_basis,
    refresh: governance.refresh,
  };
}

/** Which step a refusal of the registration belongs to, by its code; null for one said without a step (the check). */
export function stepOfRefusal(error: string, kind: string): Step | null {
  if (error === "not_found") return "connection";
  if (error === "source_not_offered" || error === "read_needed" || error === "read_refused" || error === "read_over_cap") return "file";
  if (error === "source_already_registered") return kind === "files" ? "file" : "governance";
  if (error === "refresh_needs_a_key" || error === "source_name_refused") return "governance";
  return null;
}

export const KIND_WORDS: Record<string, string> = {
  sql: "SQL database",
  api: "API",
  json: "JSON files",
  s3: "S3 bucket",
  athena: "Athena",
};

export const REGISTER_WORDS = {
  title: "Ingest Studio · Register a source",
  heading: "Register a source",
  register: "Register a source",
  steps: "Steps",
  stepNames: { connection: "Connection", file: "File", read: "What to read", governance: "Governance and refresh", check: "Check and register" },
  connection: "Connection",
  aFile: "A file in this dataset's folder",
  file: "File",
  noFiles: "Every file of this dataset is registered already, or there are none in its folder yet.",
  name: "Source name",
  landsAs: (file: string) => `Each read lands as ${file || "…"}.csv in the dataset's folder.`,
  table: "Table or view (schema.name)",
  columns: "Columns, separated by commas (all of them when empty)",
  path: "Path under the connection's address",
  pattern: "File names to read (* and ? match)",
  folder: "Folder under the connection's (empty for all of it)",
  format: "The objects' format",
  csv: "CSV",
  parquet: "Parquet",
  s3Note: "Every object of that format in the folder and the folders under it is read, in name order. A read past the size cap is refused whole, never cut short.",
  athenaRead: "Read",
  athenaTable: "A table, whole",
  athenaNamed: "A named query saved in Athena",
  athenaTableField: "Table (database.table)",
  namedQuery: "Named query's id",
  athenaNote: "A named query runs only if it is one SELECT, saved in the connection's workgroup. Results are read a thousand rows a page; a read past the size cap is refused whole.",
  example: (v: string) => "For example, " + v,
  recordsAt: "Where the records are (dotted names; the top level when empty)",
  next: "Next",
  back: "Back",
  cancel: "Cancel",
  change: "Change",
  registerButton: "Register",
  checkIntro: "Nothing is written until you register. The source is then profiled, masked by its marking.",
  keys: {
    connection: "Connection",
    file: "File",
    read: "What to read",
    name: "Source name",
    marking: "Marking",
    legalBasis: "Legal basis",
    refresh: "Refresh",
  },
  stillToGive: (missing: string[]) => `Still to give: ${missing.join(", ")}.`,
  missingConnection: "a connection",
  missingFile: "a file",
  missingRead: (kind: string) =>
    kind === "sql" ? "a table or view" : kind === "api" ? "a path" : kind === "json" ? "the file names to read" : kind === "athena" ? "a table or a named query's id" : "what to read",
  missingName: "a source name",
  registered: (name: string) => `Registered ${name}. Its profile is below.`,
  refusedWhat: "Registering a source",
  failedWhat: "Registering the source",
  filesUnreadable: "The dataset's files could not be read. Try again in a few minutes.",
  connectionsUnreadable: "The connections could not be read. Try again in a few minutes.",
  addFilesHeading: "Files added to the dataset",
  addFilesNote: "Images, video and text added straight to the dataset, each a Document with its own marking.",
  addFiles: "Add files",
  screeningLists: "Screening lists",
  startPipeline: "Start a pipeline from a file",
} as const;
