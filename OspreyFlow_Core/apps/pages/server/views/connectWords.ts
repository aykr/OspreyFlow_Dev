/**
 * Connect on the GOV.UK tree: the words and the plain logic they read from (slice IS5f1; scenario CN), re-expressed from the React
 * screen (`apps/workspace/src/ingest/ConnectScreen.tsx`, `handlingParts.ts`, `fileSize.ts`). `formToInput`, `draftToForm`,
 * `sourceDeclarationProblem`, `describeFileSize` and the marking columns are React's written once more, held to React's own by
 * `test/govuk/studio-connect.test.ts` (CN1) on the same inputs. Nothing here is a page or a call.
 */

/** The marking parts a column may carry (React's `HANDLING_BINDABLE` and `HANDLING_PART_LABELS`). */
export const HANDLING_BINDABLE = ["classification", "handling_code", "action_code", "sanitisation_code", "originator", "owning_unit"] as const;
export const HANDLING_PART_LABELS: Record<string, string> = {
  classification: "Classification",
  handling_code: "Handling code",
  action_code: "Action code",
  sanitisation_code: "Sanitisation code",
  originator: "Originator",
  owning_unit: "Owning unit",
};

/** React's `FormState`, without the deduplication key (IS5f3's). */
export interface ConnectForm {
  label: string;
  connectorProfile: string;
  sourceLocation: string;
  classification: string;
  handlingCode: string;
  originator: string;
  owningUnit: string;
  legalBasis: string;
  units: string[];
  handlingColumns: Record<string, string>;
}

export const EMPTY_FORM: ConnectForm = {
  label: "",
  connectorProfile: "",
  sourceLocation: "",
  classification: "",
  handlingCode: "",
  originator: "",
  owningUnit: "",
  legalBasis: "",
  units: [],
  handlingColumns: {},
};

const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** A draft as the form shows it (React's `draftToForm`). */
export function draftToForm(draft: Record<string, unknown>): ConnectForm {
  const handling = (draft["handling"] ?? {}) as Record<string, unknown>;
  const columns = handling["handling_columns"];
  return {
    label: text(draft["label"]),
    connectorProfile: text(draft["connector_profile"]),
    sourceLocation: text(draft["source_location"]),
    classification: text(handling["classification"]),
    handlingCode: text(handling["handling_code"]),
    originator: text(handling["originator"]),
    owningUnit: text(handling["owning_unit"]),
    legalBasis: text(draft["legal_basis"]),
    units: Array.isArray(handling["units"]) ? (handling["units"] as unknown[]).filter((u): u is string => typeof u === "string") : [],
    handlingColumns:
      columns !== null && typeof columns === "object" && !Array.isArray(columns)
        ? Object.fromEntries(Object.entries(columns as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string"))
        : {},
  };
}

/** The columns the form declares, names trimmed and blanks dropped, as the server keeps them. */
function declaredColumns(form: ConnectForm): Record<string, string> {
  const declared: Record<string, string> = {};
  for (const part of HANDLING_BINDABLE) {
    const column = (form.handlingColumns[part] ?? "").trim();
    if (column) declared[part] = column;
  }
  return declared;
}

/** The server's rule for a declared unit column, in its own words (React's `sourceDeclarationProblem`). */
export function sourceDeclarationProblem(form: ConnectForm): string | null {
  const unitParts = (["originator", "owning_unit"] as const).filter((p) => p in declaredColumns(form));
  if (unitParts.length === 0 || form.units.length > 0) return null;
  return `handling_columns declares a column for ${unitParts.join(" and ")} but the source lists no units: a cell may name only a unit the source declares in units`;
}

/**
 * Exactly `ConnectDraftInput` as React's `formToInput` builds it, without `deduplicate` (IS5f3's): never sent here, so a draft's own key
 * is kept. `previous` is the draft being edited: a declaration emptied is sent as an explicit empty value, not left out.
 */
export function formToInput(form: ConnectForm, previous?: Record<string, unknown> | null): Record<string, unknown> {
  const handling: Record<string, unknown> = {};
  if (form.classification) handling["classification"] = form.classification;
  if (form.handlingCode) handling["handling_code"] = form.handlingCode;
  if (form.originator) handling["originator"] = form.originator;
  if (form.owningUnit) handling["owning_unit"] = form.owningUnit;
  const before = (previous?.["handling"] ?? {}) as Record<string, unknown>;
  if (form.units.length > 0 || "units" in before) handling["units"] = form.units;
  const columns = declaredColumns(form);
  if (Object.keys(columns).length > 0 || "handling_columns" in before) handling["handling_columns"] = columns;
  return {
    label: form.label,
    connector_profile: form.connectorProfile,
    source_location: form.sourceLocation || null,
    handling,
    legal_basis: form.legalBasis || null,
  };
}

/** A listed file's size, said so it never claims what is not so (React's `describeFileSize`). */
export function describeFileSize(sizeBytes: number): string {
  if (sizeBytes <= 0) return "empty";
  if (sizeBytes < 1024) return `${sizeBytes.toLocaleString("en-GB")} ${sizeBytes === 1 ? "byte" : "bytes"}`;
  if (sizeBytes < 1024 * 1024) return `${Math.round(sizeBytes / 1024)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What the form posts, read back into the form: every field as text, the units each a field of its own, blanks dropped. */
export function formFrom(fields: Record<string, string>, units: string[]): ConnectForm {
  const kind = fields["source_kind"] === "typed" ? "typed" : "file";
  const columns: Record<string, string> = {};
  for (const part of HANDLING_BINDABLE) columns[part] = fields[`column_${part}`] ?? "";
  return {
    label: (fields["label"] ?? "").trim(),
    connectorProfile: fields["connector_profile"] ?? "",
    sourceLocation: kind === "typed" ? (fields["source_typed"] ?? "").trim() : (fields["source_file"] ?? ""),
    classification: fields["classification"] ?? "",
    handlingCode: fields["handling_code"] ?? "",
    originator: (fields["originator"] ?? "").trim(),
    owningUnit: (fields["owning_unit"] ?? "").trim(),
    legalBasis: (fields["legal_basis"] ?? "").trim(),
    units: units.map((u) => u.trim()).filter((u, i, all) => u !== "" && all.indexOf(u) === i),
    handlingColumns: columns,
  };
}

/** Where a blank classification is recorded (React's "Left blank" words: the scheme's PUBLIC, or its lowest). */
export const blankRecordedAs = (levels: readonly string[]): string => (levels.includes("PUBLIC") ? "PUBLIC" : (levels[0] ?? "PUBLIC"));

export const CONNECT_WORDS = {
  title: "Ingest Studio · Connect",
  heading: "Connect",
  bannerTitle: "Success",
  intro: "Connect asks three things of every source: where the data is, the handling marking on it, and the legal basis for processing it.",
  label: "Label",
  labelHint: "For example, Carrier A — call detail records",
  connector: "Connector",
  notYet: " (not yet available)",
  greyed: "Greyed formats have no connector built yet.",
  where: "Where is the data?",
  fromServer: "A file already on the server",
  typed: "Type a path or address",
  typedLabel: "Path or address",
  typedHint: "For example, s3://ingest/carrier-a/2026-09.csv",
  noFiles: (root: string) => `No files on the server yet (${root}). Choose one from your computer above, or an operator can place source files there.`,
  filesRefused: "The files on the server could not be listed for you.",
  filesUnreadable: "The files on the server could not be read just now.",
  uploaded: ", uploaded",
  uploaded_: (name: string) => `Uploaded ${name}: it is chosen below as where the data is. Save to keep it.`,
  fromComputer: "From your computer",
  fromComputerHint: "The file is uploaded to the ingest folder, then chosen as where the data is.",
  chooseFile: "Choose file…",
  uploadButton: "Upload the file",
  uploadWhat: "Uploading the file",
  marking: "Handling marking",
  classification: "Classification",
  noClassification: "Leave blank",
  leftBlank: (level: string) => `Left blank: recorded as ${level}`,
  handlingCode: "Handling code",
  chooseCode: "Handling code…",
  originator: "Originator",
  owningUnit: "Owning unit",
  units: "Units this source's rows may name",
  unit: (n: number) => `Unit ${n}`,
  addUnit: "Add unit",
  columns: "Columns that carry the marking",
  columnOf: (label: string) => `Column carrying ${label}`,
  columnHint: "Column name (optional)",
  legalBasis: "Legal basis",
  legalHint: "For example, RIPA s22 acquisition — authorisation 2026/0114",
  create: "Create draft",
  save: "Save",
  notReady: "Answer location, handling marking and legal basis to continue.",
  stillToGive: (gaps: string[]) => `Still to give: ${gaps.join(", ")}.`,
  created: (label: string) => `Draft created: ${label}.`,
  saved: (label: string, version: number) => `Saved: ${label}, version ${version}.`,
  refusedWhat: "Connect",
  saveWhat: "Saving the draft",
  unreadable: "Connect could not be read. Try again in a few minutes.",
  schemeUnreadable: "The handling scheme could not be read, so the markings cannot be offered. Try again in a few minutes.",
} as const;
