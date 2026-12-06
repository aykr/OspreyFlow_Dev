/**
 * The words of R125's Sources leaves (the prototype's `loaddata`, 6 December 2026): **A source and its settings**, the record pattern,
 * and **Profile of a source**, a record with findings; each a view of one source's page (`server/studioSources.ts`, `&view=…`). Plain
 * logic from what the Conduit answered to words, nothing guessed: a finding is read from the profile's own counts alone.
 */
import { fileOf } from "./studioSourcesWords.js";
import type { ProfileView, SourceDetail } from "./sourcePageWords.js";

/** The views of one source that are leaves of their own. */
export const SOURCE_LEAF_VIEWS = ["settings", "profile", "markings"] as const;
export type SourceLeafView = (typeof SOURCE_LEAF_VIEWS)[number];

export const SOURCE_LEAF_WORDS = {
  settingsTitle: "Load data · A source and its settings",
  profileTitle: "Load data · Profile of a source",
  choose: "Choose a source",
  chooseSettings: "Choose a source to see its settings.",
  chooseProfile: "Choose a source to see its profile.",
  chooseMarkings: "Choose a source to set the marking and handling code of the items its pipelines load.",
  markingsTitle: "Load data · Markings and handling codes",
  /** The prototype's own words over the markings leaf's form. */
  markingsLede:
    "Every item a pipeline loads gets a marking, and handling codes where needed. You can only set what is within your own clearance and codes.",
  noSources: "No source is registered for this dataset yet.",
  keys: { kind: "Kind", marking: "Highest marking", basis: "Legal basis", refreshed: "Refreshed", pipelines: "Pipelines that read it" },
  /** The Change links' words for a screen reader: "Change highest marking". */
  changeWhat: { marking: "highest marking", basis: "legal basis", refreshed: "refreshed" },
  change: "Change",
  fileKind: (location: string): string => `A file you upload: ${fileOf(location)}`,
  connectionKind: "A database or service, read through a connection",
  noPipeline: "None yet",
  unreadableLineage: "Not read just now",
  seeProfile: "See its profile",
  seeMarkings: "Its markings and handling codes",
  backToSettings: "Back to its settings",
  profileHeading: (name: string): string => `Profile of ${name}`,
  profileLede: "A profile is what the data looks like, so a pipeline can be set up correctly.",
  readFrom: (p: ProfileView): string =>
    `Read from ${p.rows_sampled.toLocaleString("en-GB")} rows ${p.sample_is_whole_source ? "(the whole source)" : "(a sample)"}.${p.values_masked ? " Values above your clearance are masked." : ""}`,
  profileCaption: "Each column of the source",
  profileHeaders: { column: "Column", looks: "Looks like", empty: "Empty", distinct: "Distinct", finding: "Finding" },
  unreadableProfile: "The profile could not be read. Try again in a few minutes.",
  mostlyEmpty: "Mostly empty",
  noValue: (n: number): string => (n === 1 ? "1 row has no value" : `${n.toLocaleString("en-GB")} rows have no value`),
} as const;

/** What a column looks like, from the profile's inferred type, in words; a type this page does not know is said as the profile has it. */
const LOOKS: Record<string, string> = {
  string: "Text",
  integer: "Whole number",
  int: "Whole number",
  float: "Number",
  number: "Number",
  decimal: "Number",
  boolean: "Yes or no",
  bool: "Yes or no",
  date: "Date",
  datetime: "Date and time",
  timestamp: "Date and time",
  time: "Time",
};
export const looksLike = (type: string): string => LOOKS[type] ?? type;

/** A column's empty rows as the prototype says them: a share, and the count where there are any. */
export function emptyWords(empty: number, rows: number): string {
  const share = rows > 0 ? Math.round((empty / rows) * 100) : 0;
  return empty === 0 ? `${share}%` : `${share}% (${empty.toLocaleString("en-GB")} ${empty === 1 ? "row" : "rows"})`;
}

/** The share of rows empty at which a column is "Mostly empty" (the prototype's finding for a column 41% empty). */
export const MOSTLY_EMPTY_SHARE = 0.4;

/** A column's finding, read from the profile's own counts alone: nothing is guessed about what it means or what it links to. */
export function findingOf(empty: number, rows: number): string {
  if (empty === 0 || rows === 0) return "";
  return empty / rows >= MOSTLY_EMPTY_SHARE ? SOURCE_LEAF_WORDS.mostlyEmpty : SOURCE_LEAF_WORDS.noValue(empty);
}

/** The source's kind: read through a connection, or a file uploaded (its file's name). */
export const kindOf = (s: SourceDetail): string => (s.readThroughConnection ? SOURCE_LEAF_WORDS.connectionKind : SOURCE_LEAF_WORDS.fileKind(s.location));
