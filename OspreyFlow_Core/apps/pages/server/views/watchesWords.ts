/**
 * The words of the Watches page and its strict readers (slice RM3a; ADR-146 decision 4; FUNCTIONS row `alert-watches`; scenario WH).
 * React's words (`apps/workspace/src/watches/MonitorPanel.tsx`): each watch by its pattern's name; "Daily at 06:00, and as data loads",
 * "Weekly, and as data loads", "Only as data loads"; "Choose a saved pattern…". A watch whose pattern the reader can no longer read says
 * so, never its id (Q2 (a)). A stopped watch says why, in the route's words. Nothing here is a call or a right. Plain words, British English.
 */
import { formatDay } from "@ospreyflow/glass-shared";

import { isDay, isList, isNumber, isObject, isText, oneOf, optional } from "./packTrendsWords.js";

type Fields = Record<string, unknown>;
const COUNT = new Intl.NumberFormat("en-GB");

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const EVERY = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "never", label: "Never: only as data loads" },
] as const;

/** Batch 9 (R52): the page's two parts, each a leaf of the Alert rules tree; no part is Hotlists. */
export const WATCH_PARTS = ["hotlists", "several"] as const;
export type WatchPart = (typeof WATCH_PARTS)[number];

/** Batch 9 (R53): how a hotlist's value is matched, in the hotlist contract's codes, with the form's words and the table's. */
export const MATCHES = [
  { value: "exact", label: "Exactly this value", short: "Exactly" },
  { value: "starts_with", label: "Starts with this value", short: "Starts with" },
  { value: "contains", label: "Contains this value", short: "Contains" },
  { value: "pattern", label: "Matches a pattern (regular expression)", short: "Pattern" },
] as const;
export type Match = (typeof MATCHES)[number]["value"];
export const ANY_KIND = "any";

export const WATCHES_WORDS = {
  /** RULE-ED part 5 (R113): a saved pattern saved as a rule of the case, through the rule editor. */
  ruleFromPattern: "Save a pattern as a rule",
  // Batch 9 (R52): the page is two leaves of the Alert rules tree, each with its own heading and one line saying what it is (REQ-057
  // is said once, at the place's first page; the tree is part T's).
  titles: { hotlists: "Hotlists", several: "Alert rules over several items" } as Record<WatchPart, string>,
  severalLede:
    "A rule over several items is drawn as a pattern: the items, their types and the links between them. Draw the pattern in the query builder, then save it here as a rule.",
  builder: "Draw the pattern in the query builder",
  tableTitle: "Your rules over several items",
  caption: "Your rules over several items",
  columns: ["Pattern", "When it runs", "State", "Schedule"],
  noWatches: "You have no rule over several items yet.",
  goneName: "A pattern you can no longer read",
  active: "Active",
  stopped: (why: string | undefined): string => (why ? `Stopped: ${why}` : "Stopped"),
  runs: (every: string, hour: number): string =>
    every === "daily" ? `Daily at ${String(hour).padStart(2, "0")}:00, and as data loads` : every === "weekly" ? "Weekly, and as data loads" : "Only as data loads",
  every: "How often it runs on its own",
  hour: "At",
  weekday: "On",
  weekdayChoose: "Choose a day",
  setSchedule: "Set the schedule",
  watchTitle: "Save a saved pattern as a rule",
  pattern: "Saved pattern",
  choose: "Choose a saved pattern…",
  noPatterns: "You have no saved pattern to save as a rule. Draw one in the query builder and save it first.",
  watch: "Save as a rule",
  /** Batch 4: a row's own button and fields, named for a screen reader by the pattern or number they change. */
  setScheduleFor: (name: string): string => `Set the schedule: ${name}`,
  everyFor: (name: string): string => `How often “${name}” runs on its own`,
  changeAudienceFor: (identifier: string): string => `Change who its alerts reach: ${identifier}`,
  audienceFor: (identifier: string): string => `Who alerts from ${identifier} reach`,
  errorTitle: "There is a problem",
  errors: {
    pattern: "Choose a saved pattern",
    identifier: "Enter the value",
    date: "Enter a real review date",
    future: "Enter a review date in the future",
    weekday: "Choose the day of the week it runs on",
    hour: "Choose the hour it runs at",
  } as Record<string, string>,
  done: {
    watched: "Saved as a rule. It runs as data loads, and every day at 06:00.",
    scheduled: "The schedule is set.",
    hotlist: "The value is on your hotlists. Its alerts reach whom you chose.",
    audience: "Alerts from that hotlist now reach whom you chose.",
  } as Record<string, string>,
  problems: {
    notYours: "That rule is not one of yours, so its schedule was not set.",
    noPattern: "That pattern is not one of yours, so it was not saved as a rule.",
    drawn: "A pattern cannot be saved as a rule over a drawn dataset until its drawn items are judged.",
    level: "Only an Editor of this case may save a rule here.",
    hotlistLevel: "Only an Editor of this case may add a value to a hotlist here.",
    audienceFixed: "This deployment fixes who a hotlist's alerts reach, so it was not changed.",
  } as Record<string, string>,
  // RM3b: hotlists (`apps/workspace/src/watches/HotlistPanel.tsx`); batch 9 (R53): any value, matched four ways, in any kind or one.
  hotlistsLede: "A hotlist raises an alert when a value you are watching appears in the case's data.",
  hotlistsCaption: "Your hotlists",
  hotlistColumns: ["Value", "Match", "Look in", "Who sees it", "Review date", "State"],
  noHotlists: "You keep no hotlist yet.",
  reach: { only_me: "Alerts reach only you.", team: "Alerts reach you and your team." } as Record<string, string>,
  audienceChoices: [
    { value: "only_me", label: "Only me" },
    { value: "team", label: "Me and my team" },
  ],
  audienceLegend: "Who its alerts reach",
  changeAudience: "Change who its alerts reach",
  audienceFixed: "This deployment fixes who a hotlist's alerts reach.",
  newHotlist: "Add a value to a hotlist",
  // Batch 4: REQ-058, no tool name ("MSISDN"); REQ-007, typed as text and checked by the service. Batch 9 (R53): any value; the hint
  // is the hotlist contract's own words for how each match compares it.
  identifier: "Value",
  identifierHint:
    "Exact and starts-with compare the value as the case stores it, so \"07700 900 418\" and \"+44 7700 900418\" are the same number. " +
    "Contains ignores case, spaces and dashes. A pattern runs on the value as the case stores it (a phone number as +447700900418), " +
    "case-sensitively unless it starts with (?i), at most 200 characters.",
  matchLegend: "How to match it",
  lookIn: "Look in",
  anyKind: "Any identifier",
  /** Batch 4, REQ-026: the value just added, said and pointed out. */
  added: (identifier: string): string => `${identifier} is on your hotlists. Its alerts reach whom you chose.`,
  addedLink: "See it in your hotlists",
  justAdded: "Just added",
  reviewDate: "Review date",
  reviewHint: "For example, 1 3 2027",
  day: "Day",
  month: "Month",
  year: "Year",
  keep: "Add to the hotlist",
  check: "Check what it matches",
  /** Batch 9 (R53): what *Check what it matches* found, said in an inset; a count the case was too large to finish is "at least"
   * (rule 2), and the values shown are said to be the first ones when there are more. */
  wouldMatch: (values: number, complete: boolean): string =>
    `Would match ${complete ? "" : "at least "}${COUNT.format(values)} value${values === 1 ? "" : "s"} in this case today.`,
  tooManyAny: (limit: number): string =>
    `The case holds more than ${COUNT.format(limit)} items to look through, so not all were counted: choose one kind in Look in to count them all.`,
  tooManyKind: (limit: number): string => `The case holds more than ${COUNT.format(limit)} items of this kind to look through, so not all were counted.`,
  nothingAdded: "Nothing has been added.",
  seeThem: "See them",
  firstOf: (shown: number): string => `The first ${COUNT.format(shown)} of them:`,
  shownValue: (value: string, kind: string): string => `${value} (${kind})`,
  unreadable: "Your watches could not be read just now. Nothing is shown. Try again in a few minutes.",
  back: "Back to all alert rules",
} as const;

export interface WatchView {
  id: string;
  name: string;
  runs: string;
  state: string;
  note: string | undefined;
  every: string;
  hour: number;
  weekday: number | undefined;
}

function isMonitor(m: unknown): m is Fields {
  return (
    isObject(m) &&
    isText(m["id"]) &&
    isText(m["pattern_id"]) &&
    isText(m["owner_id"]) &&
    optional(m, "status", oneOf("active", "stopped")) &&
    optional(m, "status_detail", isText, true) &&
    optional(m, "stopped_why", isText, true) &&
    optional(m, "unreachable_in_a_row", isNumber) &&
    optional(m, "status_note", isText, true) &&
    isText(m["created_at"]) &&
    optional(m, "dataset_id", isText, true) &&
    optional(m, "every", oneOf("daily", "weekly", "never")) &&
    optional(m, "hour", isNumber) &&
    optional(m, "weekday", isNumber, true)
  );
}

/** `GET …/patterns`'s `SavedPatternList`, strictly, as `{pattern_id: name}` in the order sent; `undefined` when it is not one. */
export function readPatterns(body: unknown): { id: string; name: string }[] | undefined {
  if (!isObject(body) || !isList(body["patterns"])) return undefined;
  const out: { id: string; name: string }[] = [];
  for (const p of body["patterns"]) {
    if (!isObject(p) || !isText(p["pattern_id"]) || !isText(p["name"])) return undefined;
    out.push({ id: p["pattern_id"], name: p["name"] });
  }
  return out;
}

/** `GET …/monitors`'s `MonitorList`, strictly, each named by its pattern as the patterns read names it; `undefined` when it is not one. */
export function readMonitors(body: unknown, patterns: { id: string; name: string }[]): WatchView[] | undefined {
  if (!isObject(body) || !isList(body["monitors"]) || !body["monitors"].every(isMonitor)) return undefined;
  return (body["monitors"] as Fields[]).map((m) => {
    const every = isText(m["every"]) ? m["every"] : "daily";
    const hour = isNumber(m["hour"]) ? m["hour"] : 6;
    return {
      id: m["id"] as string,
      name: patterns.find((p) => p.id === m["pattern_id"])?.name ?? WATCHES_WORDS.goneName,
      runs: WATCHES_WORDS.runs(every, hour),
      state: m["status"] === "stopped" ? WATCHES_WORDS.stopped(isText(m["stopped_why"]) ? m["stopped_why"] : undefined) : WATCHES_WORDS.active,
      note: isText(m["status_note"]) ? m["status_note"] : undefined,
      every,
      hour,
      weekday: isNumber(m["weekday"]) ? m["weekday"] : undefined,
    };
  });
}

export interface HotlistView {
  id: string;
  identifier: string;
  review: string;
  state: string;
  audience: string;
  reach: string;
  /** Batch 9 (R53): how its value is matched, and where it looks, in words. */
  match: string;
  lookIn: string;
}

const MATCH_CODES = MATCHES.map((m) => m.value);
export const isMatch = (value: unknown): value is Match => isText(value) && (MATCH_CODES as readonly string[]).includes(value);

function isHotlist(h: unknown): h is Fields {
  return (
    isObject(h) &&
    isText(h["id"]) &&
    isText(h["identifier"]) &&
    optional(h, "identifier_typed", isText, true) &&
    isText(h["owner_id"]) &&
    isDay(h["review_date"]) &&
    optional(h, "status", oneOf("active", "stopped")) &&
    optional(h, "stopped_why", isText, true) &&
    isText(h["created_at"]) &&
    optional(h, "audience", oneOf("only_me", "team")) &&
    // Batch 9 (R53): the hotlist contract's two new fields; a row made before them is matched exactly, in any identifier.
    optional(h, "match", isMatch) &&
    optional(h, "look_in", isText)
  );
}

/** A hotlist's Look in, in words: "Any identifier", or the kind's own name. */
export const lookInWords = (lookIn: unknown): string => (isText(lookIn) && lookIn !== ANY_KIND ? lookIn : WATCHES_WORDS.anyKind);

/** `GET …/hotlists`'s `HotlistList`, strictly: the reader's own hotlists, whether the deployment lets them choose the audience, and
 * (batch 9, R53) the kinds one may look in, in the order sent (none when the service names none). */
export function readHotlists(body: unknown): { hotlists: HotlistView[]; editable: boolean; byDefault: string; kinds: string[] } | undefined {
  if (!isObject(body) || !isList(body["hotlists"]) || !body["hotlists"].every(isHotlist)) return undefined;
  if (!oneOf("only_me", "team")(body["audience_default"]) || typeof body["audience_editable"] !== "boolean") return undefined;
  if (!optional(body, "kinds", (k) => isList(k) && k.every(isText))) return undefined;
  return {
    editable: body["audience_editable"],
    byDefault: body["audience_default"] as string,
    kinds: [...new Set((body["kinds"] as string[] | undefined) ?? [])].filter((k) => k !== ANY_KIND),
    hotlists: (body["hotlists"] as Fields[]).map((h) => {
      const audience = isText(h["audience"]) ? h["audience"] : "only_me";
      return {
        id: h["id"] as string,
        identifier: isText(h["identifier_typed"]) ? h["identifier_typed"] : (h["identifier"] as string),
        review: formatDay(h["review_date"] as string),
        state: h["status"] === "stopped" ? WATCHES_WORDS.stopped(isText(h["stopped_why"]) ? h["stopped_why"] : undefined) : WATCHES_WORDS.active,
        audience,
        reach: WATCHES_WORDS.reach[audience] as string,
        match: MATCHES.find((m) => m.value === (isMatch(h["match"]) ? h["match"] : "exact"))?.short as string,
        lookIn: lookInWords(h["look_in"]),
      };
    }),
  };
}

/** `POST …/hotlists/check`'s answer, strictly, as the inset says it; `undefined` when it is not one. */
export function readCheck(body: unknown, lookIn: string): { says: string; values: string[]; firstOf: string | undefined } | undefined {
  if (!isObject(body) || !isNumber(body["values"]) || typeof body["complete"] !== "boolean" || !isNumber(body["limit"]) || !isList(body["shown"])) return undefined;
  const shown = body["shown"];
  if (!shown.every((s) => isObject(s) && isText(s["value"]) && isText(s["kind"]))) return undefined;
  const values = body["values"];
  const complete = body["complete"];
  const parts = [WATCHES_WORDS.wouldMatch(values, complete)];
  if (!complete) parts.push(lookIn === ANY_KIND ? WATCHES_WORDS.tooManyAny(body["limit"]) : WATCHES_WORDS.tooManyKind(body["limit"]));
  parts.push(WATCHES_WORDS.nothingAdded);
  return {
    says: parts.join(" "),
    values: (shown as Fields[]).map((s) => WATCHES_WORDS.shownValue(s["value"] as string, s["kind"] as string)),
    // The values shown are said to be the first ones whenever the count is more than them, or not whole (rule 2).
    firstOf: shown.length < values || !complete ? WATCHES_WORDS.firstOf(shown.length) : undefined,
  };
}

/** A 422 `hotlist_value_refused`'s words for the person, or `undefined` for any other answer. */
export function valueRefused(status: number, body: unknown): string | undefined {
  if (status !== 422 || !isObject(body) || body["error"] !== "hotlist_value_refused" || !isText(body["detail"]) || body["detail"].trim() === "") return undefined;
  return body["detail"];
}
