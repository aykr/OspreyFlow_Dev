/**
 * The words of *Held rows*, a page of Load data's Runs (slice RM6, moved by WP-DS item 3 and Q1: held rows are the dataset's), and its
 * strict reader (ADR-109 ruling 1; FUNCTIONS row `studio-runs`; scenario RU from RU27). React's words (`apps/workspace/src/alerts/HeldRowsPanel.tsx`): each load's "{n} rows of {source},
 * held {when}", "Why: …", "Row {n}: {field} {value} · …", "Nothing is held for review.", "Reason (required to reject)", "Release and load",
 * "Reject", "Released and loaded: {n} link(s) made.", "Rejected {n} row(s); they will not be loaded." and the withheld sentence
 * (`apps/workspace/src/admin/Schedules.tsx`, `COUNTS_WITHHELD_REASON`). A source is named as React's `sourceName` names it (a file by its
 * file name, never the server's path); a row's number is counted from 1 (`rowNumber`). No load's, recipe's, rule's or row's id is drawn
 * as text (rule 7): a load's and its rows' ids are in a form's hidden fields alone. Times are the pages' own (`whenOf`). The refusals of a
 * write are the page's own sentences, matched on the route's answer, never the route's words passed through.
 */
import { isDay, isList, isNumber, isObject, isText, optional } from "./packTrendsWords.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n: number): string => String(n).padStart(2, "0");

/** A time as the pages say one (the alert queue's `whenOf`, said here so Load data's page reads none of a case's words): the day, the
 * month in words, the year and the time in UTC; `undefined` for what is not a time. */
function whenOf(value: unknown): { words: string } | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return undefined;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return undefined;
  return { words: `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] as string} ${at.getUTCFullYear()}, ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC` };
}

type Fields = Record<string, unknown>;

export const MAX_REASON = 2000;
export const MAX_IDS = 1000;
export const COUNTS_WITHHELD_REASON = "some of what it loaded is above your clearance or restricted to another unit";

export const HELD_WORDS = {
  title: "Held rows",
  lede:
    "Rows a check could not judge before its load committed, held out of the dataset's graph for a person to review. A release loads " +
    "them now, as they would have been; a rejection keeps them as the record of what was refused. Only rows at or below your marking " +
    "are listed.",
  nothing: "Nothing is held for review.",
  heading: (count: number, source: string, when: string): string => `${count} row${count === 1 ? "" : "s"} of ${source}, held ${when}`,
  why: (reason: string): string => `Why: ${reason}`,
  row: (n: number, fields: string): string => `Row ${n}: ${fields}`,
  reasonLabel: "Reason (required to reject)",
  release: "Release and load",
  reject: "Reject",
  confirmRelease: (heading: string): string => `Release and load ${heading}?`,
  confirmReleaseHint: "They are loaded now into this dataset, as they would have been; the load rules judge them again.",
  confirmReject: (count: number, source: string, when: string): string =>
    `Reject ${count} row${count === 1 ? "" : "s"} of ${source}, held ${when}? ${count === 1 ? "It" : "They"} will not be loaded.`,
  yesRelease: "Yes, release and load",
  yesReject: "Yes, reject",
  cancel: "Cancel",
  reasonGiven: (reason: string): string => `Your reason: ${reason}`,
  errorTitle: "There is a problem",
  reasonNeeded: "Enter why these rows are rejected",
  done: {
    released: (links: number): string => `Released and loaded: ${links} link(s) made.`,
    releasedWithheld: `Released and loaded. Counts withheld — ${COUNTS_WITHHELD_REASON}.`,
    rejected: (rows: number): string => `Rejected ${rows} row(s); they will not be loaded.`,
  },
  problems: {
    releaseRight: "Only someone who may decide held rows and load data can release held rows.",
    rejectRight: "Only someone who may decide held rows can reject them.",
    aboveClearance: "This load's file is marked above your clearance, so you cannot release it. A loader cleared for its marking must.",
    decided: "These rows were already released or rejected. The list below is as it stands now.",
    moved: "These rows are no longer held for you to review. The list below is as it stands now.",
    composite: "Held rows cannot be released or rejected in a dataset that is read, never loaded. Release them in the dataset that loaded them.",
  } as Record<string, string>,
  unreadable: "The held rows could not be read just now. Nothing is shown. Try again in a few minutes.",
  notConfirmed: "The decision could not be confirmed. Read the list again before you try once more.",
  /** What a refusal of the read names (`refusalWords`). */
  readWhat: "the held rows",
  back: "Back to runs",
  noDataset: "Choose a dataset to see the rows its runs held.",
} as const;

/** `sourceLocator.ts`'s `sourceName`: a file by its file name, never the server's path to it. */
export function sourceName(documentId: string): string {
  const parts = documentId.split(/[\\/]/);
  return parts.length > 1 ? parts[parts.length - 1] || documentId : documentId;
}

function isHandling(h: unknown): boolean {
  return isObject(h) && isText(h["classification"]);
}

function isHeld(r: unknown): r is Fields {
  return (
    isObject(r) &&
    isText(r["id"]) &&
    isText(r["dataset_id"]) &&
    isText(r["recipe_id"]) &&
    isNumber(r["recipe_version"]) &&
    isText(r["load_id"]) &&
    isText(r["source"]) &&
    isNumber(r["row_index"]) &&
    isObject(r["row"]) &&
    Object.values(r["row"]).every(isText) &&
    isText(r["rule_id"]) &&
    isText(r["reason"]) &&
    isHandling(r["handling"]) &&
    optional(r, "status", isText) &&
    isDay(r["held_at"]) &&
    optional(r, "decided_by", isText, true) &&
    optional(r, "decided_at", isDay, true) &&
    optional(r, "decision_reason", isText, true)
  );
}

/** One load's held rows as drawn: its key (in a hidden field alone), its words, its rows' ids (in hidden fields alone) and its recipe. */
export interface LoadView {
  load: string;
  recipe: string;
  heading: string;
  count: number;
  source: string;
  when: string;
  why: string;
  rows: string[];
  ids: string[];
}

/** `GET …/held-rows`'s `list[HeldRow]`, strictly, grouped by load in the order sent; `undefined` when it is not one. */
export function readHeld(body: unknown): LoadView[] | undefined {
  if (!isList(body) || !body.every(isHeld)) return undefined;
  const loads = new Map<string, Fields[]>();
  for (const row of body as Fields[]) loads.set(row["load_id"] as string, [...(loads.get(row["load_id"] as string) ?? []), row]);
  return [...loads].map(([load, rows]) => {
    const first = rows[0] as Fields;
    const source = sourceName(first["source"] as string);
    const when = whenOf(first["held_at"])?.words ?? "";
    return {
      load,
      recipe: first["recipe_id"] as string,
      heading: HELD_WORDS.heading(rows.length, source, when),
      count: rows.length,
      source,
      when,
      why: HELD_WORDS.why(first["reason"] as string),
      rows: rows.map((r) =>
        HELD_WORDS.row(
          (r["row_index"] as number) + 1,
          Object.entries(r["row"] as Record<string, string>)
            .map(([k, v]) => `${k} ${v}`)
            .join(" · "),
        ),
      ),
      ids: rows.map((r) => r["id"] as string),
    };
  });
}

/** The release's `LoadReportView`: its links made, or that its counts are withheld; `undefined` when it is not one. */
export function readReport(body: unknown): { withheld: boolean; links: number } | undefined {
  if (!isObject(body) || !isText(body["load_id"]) || !optional(body, "edges_created", isNumber) || !optional(body, "withheld", (v) => typeof v === "boolean")) {
    return undefined;
  }
  return { withheld: body["withheld"] === true, links: (body["edges_created"] as number | undefined) ?? 0 };
}
