/**
 * The words of the files loaded but not registered, and of registering them in one step (batch 1, slice 7b; the design of 16
 * November, §5.2; gaps row 14a), and the plain logic they read from. Nothing here is a page or a call.
 */
import { governanceBody } from "./sourceGovernanceWords.js";
import type { GovernanceForm } from "./sourceGovernanceWords.js";

export const REGISTER_FILES_WORDS = {
  title: "Load data · Register the loaded files",
  heading: "Files loaded but not registered",
  intro: "These files are in the dataset's folder, but no source reads them yet. A pipeline can read a file, but it carries no marking until it is registered.",
  link: "Register these files",
  unreadable: "The dataset's loaded files could not be read, so those not registered cannot be offered. Try again in a few minutes.",
  pageIntro:
    "Register each file as a source in one step. Each carries its own marking, handling, originator, owning unit and legal basis, and every pipeline that reads it inherits them.",
  refreshNote: "Each is read again by hand until you change its refresh on its own page.",
  noneLeft: "Every file in this dataset's folder is registered already, or there are none in it yet.",
  take: "Register this file",
  takeLegend: (file: string) => `Register ${file}?`,
  name: "Name of the source",
  classification: "Marking",
  handlingCode: "Handling code",
  originator: "Originator",
  owningUnit: "Owning unit",
  legalBasis: "Legal basis",
  button: "Register the files",
  back: "Back to Sources",
  refusedWhat: "Registering a source",
  failedWhat: "Registering the file",
  chooseOne: "Choose at least one file to register",
  bannerTitle: "Registered",
  registered: (names: readonly string[]) => `Registered ${names.length} ${names.length === 1 ? "source" : "sources"}: ${names.join(", ")}.`,
  missing: {
    name: (file: string) => `Give a name for ${file}`,
    classification: (file: string) => `Choose a marking for ${file}`,
    handling_code: (file: string) => `Choose a handling code for ${file}`,
    originator: (file: string) => `Give an originator for ${file}`,
    owning_unit: (file: string) => `Give an owning unit for ${file}`,
    legal_basis: (file: string) => `Give a legal basis for ${file}`,
  },
} as const;

/** The fields each file has on the form, in its order; each posted as `<field>-<n>`. */
export const FILE_FIELDS = ["name", "classification", "handling_code", "originator", "owning_unit", "legal_basis"] as const;
export type FileField = (typeof FILE_FIELDS)[number];

/** One file on the form: its number (kept from the form as served), its location and file name, whether ticked, and its answers. */
export interface FileEntry {
  n: number;
  location: string;
  file: string;
  take: boolean;
  answers: Record<FileField, string>;
}

/** The file's own name: the location's last part. */
export const fileNameOfLocation = (location: string): string => location.split(/[\\/]/).pop() || location;

/** The files as posted: every `location-<n>`, at most `max`, in number order, each with its own answers. */
export function entriesFrom(fields: Record<string, string>, max = 500): FileEntry[] {
  const numbers = Object.keys(fields)
    .map((key) => /^location-([1-9][0-9]{0,3})$/.exec(key)?.[1])
    .filter((n): n is string => n !== undefined)
    .map(Number)
    .sort((a, b) => a - b)
    .slice(0, max);
  return numbers.map((n) => {
    const location = fields[`location-${n}`] ?? "";
    const answers = Object.fromEntries(FILE_FIELDS.map((f) => [f, fields[`${f}-${n}`] ?? ""])) as Record<FileField, string>;
    return { n, location, file: fileNameOfLocation(location), take: fields[`take-${n}`] === "yes", answers };
  });
}

/** Each ticked file's missing answers, as `[field id, words]` in the form's order; empty when every ticked file is complete. */
export function missingAnswers(entries: readonly FileEntry[]): [string, string][] {
  const out: [string, string][] = [];
  for (const e of entries) {
    if (!e.take) continue;
    for (const f of FILE_FIELDS) if (e.answers[f].trim() === "") out.push([`${f}-${e.n}`, REGISTER_FILES_WORDS.missing[f](e.file)]);
  }
  return out;
}

/** The file's `RegisterSourceInput`: the built-in files connection, its own answers, read again by hand. */
export function fileBody(e: FileEntry): Record<string, unknown> {
  const form: GovernanceForm = {
    classification: e.answers.classification,
    handling_code: e.answers.handling_code,
    originator: e.answers.originator,
    owning_unit: e.answers.owning_unit,
    units: "",
    legal_basis: e.answers.legal_basis,
    refresh_trigger: "manual",
    refresh_pattern: "",
    refresh_mode: "snapshot",
    refresh_dropped: "keep",
    refresh_watermark: "",
  };
  const governance = governanceBody(form);
  return {
    connection_id: "files",
    name: e.answers.name.trim(),
    location: e.location,
    read: null,
    connector_profile: "generic-csv",
    handling: governance.handling,
    legal_basis: governance.legal_basis,
    refresh: governance.refresh,
  };
}

/** Which of the file's fields a refusal of it is about, by its code: the marking's, or else its name's. */
export const fieldOfRefusal = (code: string): FileField => (code === "source_marking_refused" ? "classification" : "name");
