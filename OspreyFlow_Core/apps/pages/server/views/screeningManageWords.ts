/**
 * Managing the screening lists on the GOV.UK tree: the words and the plain logic they read from (slice IS5c2; scenario SL, rows SL13
 * to SL25), re-expressed from the React section's forms (`apps/workspace/src/ingest/sources/ScreeningLists.tsx`: `ImportListForm`,
 * `ScheduleForm`, `OwnListForm`). `importGaps`, `mappingOf`, `MAPPED` and `WEEKDAYS` are React's written once more, held to React's own
 * by `test/govuk/screening-lists-manage.test.ts` (SL13, SL14). Nothing here is a page or a call.
 */

/** The blank template's columns, one for each screening field (React's `MAPPED`). */
export const MAPPED: { key: string; label: string; required?: boolean }[] = [
  { key: "ref", label: "Reference column", required: true },
  { key: "primary_name", label: "Name column", required: true },
  { key: "aliases", label: "Aliases column" },
  { key: "date_of_birth", label: "Date of birth column" },
  { key: "nationality", label: "Nationality column" },
  { key: "identifiers", label: "Identifiers column" },
  { key: "programme", label: "Programme column" },
];

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The import form as posted: every field as text. */
export type ImportForm = Record<string, string>;
export const IMPORT_FIELDS = ["name", "template", "location", ...MAPPED.map((m) => `col_${m.key}`), "separator", "party", "party_column"] as const;

export function importFormFrom(fields: Record<string, string | undefined>): ImportForm {
  const out: ImportForm = {};
  for (const key of IMPORT_FIELDS) out[key] = fields[key] ?? "";
  if (!["|", ";", ","].includes(out["separator"] as string)) out["separator"] = "|";
  if (!["Person", "Organisation", "column"].includes(out["party"] as string)) out["party"] = "Person";
  return out;
}

/** What is still to give, in React's words; empty when the form is complete. */
export function importGaps(f: ImportForm): string[] {
  const blank = f["template"] === "blank";
  return [
    !(f["name"] ?? "").trim() && "a name",
    !(f["location"] ?? "").trim() && "the file",
    blank && !(f["col_ref"] ?? "").trim() && "the reference column",
    blank && !(f["col_primary_name"] ?? "").trim() && "the name column",
    blank && f["party"] === "column" && !(f["party_column"] ?? "").trim() && "the column that says person or organisation",
  ].filter(Boolean) as string[];
}

/** The blank template's mapping as React's `submit` builds it; null for any other template. */
export function mappingOf(f: ImportForm): Record<string, unknown> | null {
  if (f["template"] !== "blank") return null;
  const pick = (k: string): string | null => (f[`col_${k}`] ?? "").trim() || null;
  return {
    ref: pick("ref") ?? "",
    primary_name: pick("primary_name") ?? "",
    aliases: pick("aliases"),
    date_of_birth: pick("date_of_birth"),
    nationality: pick("nationality"),
    identifiers: pick("identifiers"),
    programme: pick("programme"),
    separator: f["separator"],
    entity_type: f["party"] === "column" ? null : f["party"],
    entity_type_column: f["party"] === "column" ? (f["party_column"] ?? "").trim() : null,
    listing: "sanction",
  };
}

/** Exactly what React's form sends: `{name, template, location, mapping}`; never `dataset` or `use` (question 2 (a)). */
export function importBody(f: ImportForm): Record<string, unknown> {
  return { name: (f["name"] ?? "").trim(), template: f["template"], location: (f["location"] ?? "").trim(), mapping: mappingOf(f) };
}

/** A schedule as posted, or null for one the form cannot make (the route judges the rest, `schedule_refused`). */
export function scheduleOf(fields: Record<string, string | undefined>): { every: string; hour: number; weekday: number | null } | null {
  const every = fields["every"] === "weekly" ? "weekly" : fields["every"] === "daily" ? "daily" : null;
  const hour = Number(fields["hour"]);
  if (every === null || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  const given = (fields["weekday"] ?? "").trim();
  const weekday = given === "" ? null : Number(given);
  return { every, hour, weekday: every === "weekly" && weekday !== null && Number.isInteger(weekday) ? weekday : null };
}

/** An import's answer (`ListImport`): its words, and whether it went through (`refused` and `failed` did not). */
export function importOutcomeOf(json: unknown): { words: string; through: boolean } | undefined {
  const r = json as { words?: unknown; outcome?: unknown } | undefined;
  if (typeof r?.words !== "string" || r.words.trim() === "") return undefined;
  return { words: r.words.trim(), through: r.outcome !== "refused" && r.outcome !== "failed" };
}

export const MANAGE_WORDS = {
  importTitle: "Ingest Studio · Import a list",
  scheduleTitle: "Ingest Studio · Schedule a list",
  ownTitle: "Ingest Studio · Import rows for one of this dataset's lists",
  importList: "Import a list",
  listName: "List name",
  template: "Template",
  chooseTemplate: "Choose the list's template; its fields follow.",
  continue: "Continue",
  file: "File in the ingest folder",
  fileHint: "For example, lists/SDN.CSV",
  mappingLegend: "The list's own columns, one for each screening field",
  optional: (label: string) => `${label} (optional)`,
  separator: "Many values in one cell are separated by",
  separators: [
    { value: "|", label: "a bar ( | )" },
    { value: ";", label: "a semicolon ( ; )" },
    { value: ",", label: "a comma ( , )" },
  ],
  party: "Each row is",
  parties: [
    { value: "Person", label: "a person" },
    { value: "Organisation", label: "an organisation" },
    { value: "column", label: "said by a column (Person or Organisation)" },
  ],
  partyColumn: "Party type column",
  partyColumnHint: "Only when each row is said by a column.",
  addAndImport: "Add and import",
  cancel: "Cancel",
  stillToGive: (gaps: string[]) => `Still to give: ${gaps.join(", ")}.`,
  added: (words: string) => `Added and imported: ${words}`,
  addedNotImported: (name: string) => `Added ${name}, but its first import could not be carried out just now: use Refresh now.`,
  refreshNow: "Refresh now",
  refreshed: (words: string) => `Refreshed: ${words}`,
  /** A first import the route answered `refused` or `failed`: the list was added, and the import's own words say why it did not load. */
  addedNotLoaded: (name: string, words: string) => `Added ${name}, but its first import did not go through: ${words}`,
  schedule: "Schedule",
  scheduleHeading: (name: string) => `Schedule ${name}`,
  refresh: "Refresh",
  daily: "every day",
  weekly: "every week",
  on: "On",
  onHint: "Only for a weekly refresh.",
  at: "At (UK time)",
  byHandOnly: "Refresh by hand only",
  saveSchedule: "Save schedule",
  scheduled: (name: string, words: string | null) => (words ? `${name}: refreshed ${words}.` : `${name}: refreshed by hand only.`),
  reads: "Lists this dataset reads",
  readsNone: "This dataset reads no list yet.",
  readsLine: (name: string, version: number, wide: boolean) => `${name}, version ${version} (${wide ? "deployment-wide, subscribed" : "this dataset's own"})`,
  readsUnreadable: "The lists this dataset reads could not be read just now.",
  own: "Import rows for one of this dataset's lists",
  ownListId: "The list's id, as the domain model names it",
  ownFile: "File",
  ownNoFiles: "There are no files in this dataset's folder yet.",
  ownName: "List name (its first import only)",
  ownKey: "Key column (its first import only)",
  importRows: "Import rows",
  ownGaps: (gaps: string[]) => `Still to give: ${gaps.join(", ")}.`,
  ownDone: (words: string) => `Imported: ${words}.`,
  failedWhat: "Changing the screening lists",
  ownWhat: "Importing the list's rows",
  filesUnreadable: "The dataset's files could not be read. Try again in a few minutes.",
  listUnreadable: "The list could not be read. Try again in a few minutes.",
} as const;
