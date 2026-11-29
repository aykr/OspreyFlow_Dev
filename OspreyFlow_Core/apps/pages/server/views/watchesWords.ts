/**
 * The words of the Watches page and its strict readers (slice RM3a; ADR-146 decision 4; FUNCTIONS row `alert-watches`; scenario WH).
 * React's words (`apps/workspace/src/watches/MonitorPanel.tsx`): each watch by its pattern's name; "Daily at 06:00, and as data loads",
 * "Weekly, and as data loads", "Only as data loads"; "Choose a saved pattern…". A watch whose pattern the reader can no longer read says
 * so, never its id (Q2 (a)). A stopped watch says why, in the route's words. Nothing here is a call or a right. Plain words, British English.
 */
import { isList, isNumber, isObject, isText, oneOf, optional } from "./packTrendsWords.js";

type Fields = Record<string, unknown>;

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const EVERY = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "never", label: "Never: only as data loads" },
] as const;

export const WATCHES_WORDS = {
  title: "Watches",
  lede: "Your watched patterns: each runs as data loads into its dataset, and on its own schedule. Only you see your watches.",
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
  errorTitle: "There is a problem",
  errors: {
    pattern: "Choose a saved pattern",
    weekday: "Choose the day of the week it runs on",
    hour: "Choose the hour it runs at",
  } as Record<string, string>,
  done: {
    watched: "Watched. It runs as data loads, and every day at 06:00.",
    scheduled: "The schedule is set.",
  } as Record<string, string>,
  problems: {
    notYours: "That watch is not one of yours, so its schedule was not set.",
    noPattern: "That pattern is not one of yours, so it was not watched.",
    drawn: "A pattern cannot be watched over a drawn dataset until its drawn items are judged.",
    level: "Only an Editor of this case may watch a pattern here.",
  } as Record<string, string>,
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
