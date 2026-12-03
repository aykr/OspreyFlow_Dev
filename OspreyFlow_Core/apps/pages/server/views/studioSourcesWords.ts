/**
 * The Studio's Sources page's words and the plain logic they read from (slice IS5b1; scenario SN), re-expressed from the React place
 * (`apps/workspace/src/ingest/studio/SourcesTab.tsx`) for the GOV.UK tree's page. Nothing here is a page or a call: a word, or a
 * function from what the Conduit answered to words, so each is a test's to read.
 */

/** A registered source as `SourceTable` (`packages/schemas/sources.py`) serialises it: the fields the table draws. */
export interface SourceRow {
  id: string;
  name: string;
  location: string;
  handling: Record<string, unknown>;
  legal_basis: string | null;
  version: number;
  /** Its refresh as the source's own record holds it (batch 1, slice 7: a column of the table); absent for an older answer. */
  refresh?: { trigger?: unknown; pattern?: unknown; paused?: unknown; paused_reason?: unknown };
}

export const SOURCES_WORDS = {
  title: "Load data · Sources",
  caption: "Source tables",
  intro: "Each source is registered once, with its marking, legal basis and refresh; every pipeline that reads it inherits them.",
  // Refresh since batch 1, slice 7 (the design's "every source shows its columns, marking and refresh in one table"); the columns
  // themselves are each source's profile, on its own page.
  columns: ["Source", "File", "Marking", "Legal basis", "Version", "Refresh"],
  refreshByHand: "By hand",
  refreshWatched: (pattern: string) => `When a file matching ${pattern} arrives`,
  refreshPaused: (why: string | null) => (why ? `Paused: ${why}` : "Paused"),
  noSources: "No source is registered for this dataset yet.",
  noDataset: "This case loads into no dataset, so it has no sources.",
  unreadable: "The sources could not be read. Try again in a few minutes.",
  refusedWhat: "Reading the sources",
  notMarked: "not marked",
  noBasis: "not given",
} as const;

/** The file a source reads, as the screen names it: its location's last part (`sourceName`, `inspector/sourceLocator.ts`). */
export function fileOf(location: string): string {
  const parts = location.split(/[\\/]/);
  return parts.length > 1 ? parts[parts.length - 1] || location : location;
}

/** The source's marking: its handling's classification, which is the handling scheme's own word, or "not marked". */
export function markingOf(row: SourceRow): string {
  const c = row.handling["classification"];
  return typeof c === "string" && c !== "" ? c : SOURCES_WORDS.notMarked;
}

export function basisOf(row: SourceRow): string {
  return row.legal_basis !== null && row.legal_basis !== "" ? row.legal_basis : SOURCES_WORDS.noBasis;
}

const isText = (value: unknown): value is string => typeof value === "string";

/**
 * The answer as a list of sources, or `undefined` when it is not one whole: every source must carry every field the table draws, of
 * its kind, so no row is ever drawn in part (rule 2) and a missing field is never read as "not marked" or "not given".
 */
export function readSources(value: unknown): SourceRow[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const rows: SourceRow[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== "object" || item === null) return undefined;
    const s = item as Record<string, unknown>;
    if (!isText(s["id"]) || !isText(s["name"]) || !isText(s["location"])) return undefined;
    if (!("legal_basis" in s) || !(s["legal_basis"] === null || isText(s["legal_basis"]))) return undefined;
    if (typeof s["handling"] !== "object" || s["handling"] === null || Array.isArray(s["handling"])) return undefined;
    if (typeof s["version"] !== "number" || !Number.isInteger(s["version"])) return undefined;
    rows.push({
      id: s["id"],
      name: s["name"],
      location: s["location"],
      handling: s["handling"] as Record<string, unknown>,
      legal_basis: s["legal_basis"] as string | null,
      version: s["version"],
      ...(typeof s["refresh"] === "object" && s["refresh"] !== null && !Array.isArray(s["refresh"]) ? { refresh: s["refresh"] as NonNullable<SourceRow["refresh"]> } : {}),
    });
  }
  return rows;
}
