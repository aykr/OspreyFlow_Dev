/**
 * The words of the Watches page and its strict readers (slice RM3a; ADR-146 decision 4; FUNCTIONS row `alert-watches`; scenario WH).
 * React's words (`apps/workspace/src/watches/MonitorPanel.tsx`): each watch by its pattern's name; "Daily at 06:00, and as data loads",
 * "Weekly, and as data loads", "Only as data loads"; "Choose a saved pattern…". A watch whose pattern the reader can no longer read says
 * so, never its id (Q2 (a)). A stopped watch says why, in the route's words. Nothing here is a call or a right. Plain words, British English.
 */
import { formatDay } from "@ospreyflow/glass-shared";

import { isDay, isList, isNumber, isObject, isText, oneOf, optional } from "./packTrendsWords.js";

type Fields = Record<string, unknown>;

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const EVERY = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "never", label: "Never: only as data loads" },
] as const;

export const WATCHES_WORDS = {
  // Batch 4 (0.7.5): the page's name is the place's ("Watches and hotlists"), and its first words say what a watch is (REQ-057).
  title: "Watches and hotlists",
  lede:
    "A watch runs one of your saved patterns as new data loads into its dataset, and on a schedule if you set one, and raises an alert when it finds a match. A hotlist raises an alert when a phone number, email address or account number on it appears in new data. Only you see your watches and hotlists.",
  tableTitle: "Watched patterns",
  caption: "Your watched patterns",
  columns: ["Pattern", "When it runs", "State", "Schedule"],
  noWatches: "You watch no pattern yet.",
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
  watchTitle: "Watch a saved pattern",
  pattern: "Saved pattern",
  choose: "Choose a saved pattern…",
  noPatterns: "You have no saved pattern to watch. Save one in the Query builder first.",
  watch: "Watch it",
  /** Batch 4: a row's own button and fields, named for a screen reader by the pattern or number they change. */
  setScheduleFor: (name: string): string => `Set the schedule: ${name}`,
  everyFor: (name: string): string => `How often “${name}” runs on its own`,
  changeAudienceFor: (identifier: string): string => `Change who its alerts reach: ${identifier}`,
  audienceFor: (identifier: string): string => `Who alerts from ${identifier} reach`,
  errorTitle: "There is a problem",
  errors: {
    pattern: "Choose a saved pattern",
    identifier: "Enter the identifier",
    date: "Enter a real review date",
    future: "Enter a review date in the future",
    weekday: "Choose the day of the week it runs on",
    hour: "Choose the hour it runs at",
  } as Record<string, string>,
  done: {
    watched: "Watched. It runs as data loads, and every day at 06:00.",
    scheduled: "The schedule is set.",
    hotlist: "The hotlist is kept. Its alerts reach whom you chose.",
    audience: "Alerts from that hotlist now reach whom you chose.",
  } as Record<string, string>,
  problems: {
    notYours: "That watch is not one of yours, so its schedule was not set.",
    noPattern: "That pattern is not one of yours, so it was not watched.",
    drawn: "A pattern cannot be watched over a drawn dataset until its drawn items are judged.",
    level: "Only an Editor of this case may watch a pattern here.",
    audienceFixed: "This deployment fixes who a hotlist's alerts reach, so it was not changed.",
  } as Record<string, string>,
  // RM3b: hotlists (`apps/workspace/src/watches/HotlistPanel.tsx`).
  hotlistsTitle: "Hotlists",
  hotlistsLede: "A list of identifiers with an owner and a review date.",
  hotlistsCaption: "Your hotlists",
  hotlistColumns: ["Identifier", "Review date", "State", "Who its alerts reach"],
  noHotlists: "You keep no hotlist yet.",
  reach: { only_me: "Alerts reach only you.", team: "Alerts reach you and your team." } as Record<string, string>,
  audienceChoices: [
    { value: "only_me", label: "Only me" },
    { value: "team", label: "Me and my team" },
  ],
  audienceLegend: "Who its alerts reach",
  changeAudience: "Change who its alerts reach",
  audienceFixed: "This deployment fixes who a hotlist's alerts reach.",
  newHotlist: "A new hotlist",
  // Batch 4: REQ-058, no tool name ("MSISDN"); REQ-007, typed as text and checked by the service.
  identifier: "Phone number, email address or account number",
  identifierHint: "For example, 07700 900123. Type it as you have it: spaces and dashes are fine.",
  /** Batch 4, REQ-026: the number just added, said and pointed out. */
  added: (identifier: string): string => `${identifier} is on your hotlists. Its alerts reach whom you chose.`,
  addedLink: "See it in your hotlists",
  justAdded: "Just added",
  reviewDate: "Review date",
  reviewHint: "For example, 1 3 2027",
  day: "Day",
  month: "Month",
  year: "Year",
  keep: "Keep the hotlist",
  unreadable: "Your watches could not be read just now. Nothing is shown. Try again in a few minutes.",
  back: "Back to what raises alerts",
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
}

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
    optional(h, "audience", oneOf("only_me", "team"))
  );
}

/** `GET …/hotlists`'s `HotlistList`, strictly: the reader's own hotlists and whether the deployment lets them choose the audience. */
export function readHotlists(body: unknown): { hotlists: HotlistView[]; editable: boolean; byDefault: string } | undefined {
  if (!isObject(body) || !isList(body["hotlists"]) || !body["hotlists"].every(isHotlist)) return undefined;
  if (!oneOf("only_me", "team")(body["audience_default"]) || typeof body["audience_editable"] !== "boolean") return undefined;
  return {
    editable: body["audience_editable"],
    byDefault: body["audience_default"] as string,
    hotlists: (body["hotlists"] as Fields[]).map((h) => {
      const audience = isText(h["audience"]) ? h["audience"] : "only_me";
      return {
        id: h["id"] as string,
        identifier: isText(h["identifier_typed"]) ? h["identifier_typed"] : (h["identifier"] as string),
        review: formatDay(h["review_date"] as string),
        state: h["status"] === "stopped" ? WATCHES_WORDS.stopped(isText(h["stopped_why"]) ? h["stopped_why"] : undefined) : WATCHES_WORDS.active,
        audience,
        reach: WATCHES_WORDS.reach[audience] as string,
      };
    }),
  };
}
