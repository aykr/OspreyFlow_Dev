/**
 * The case map's date strip (0.7.5 item 8, F04c): the case's events by day, as bars under the map, from one read as the person.
 *
 * The read is the graph timeline's own: `POST /v1/analytics/histogram` with `{filter: {investigation_scope}, bucketing: "fixed_interval",
 * interval_seconds: 86400}`, the case alone and no window, so the bars show the case's whole span and the dates chosen mark their days in
 * it. The route is behind `investigate` and its adapter filters in its own `WHERE` (rule 3): an event the person may not see is in no bar.
 * It is asked only while the heat gate is on (`MAP_HEAT.reads`), as the page's other histograms are. A read that fails or is refused draws
 * no bars and says so, never "no events" (rule 2), and never takes the map away; a 401 ends the session. A span past a year (`MOST_STRIP_DAYS`)
 * draws no bars and says why. The dates chosen are `caseMap.ts`'s own `from` and `to`; this file decides nothing about them.
 */
import { v1 } from "./conduit.js";
import type { Call, Reply } from "./conduit.js";
import { MAP_STRIP_WORDS, MOST_STRIP_DAYS } from "./views/caseMapStripWords.js";
import { rightName } from "./views/helpWords.js";
import { MAP_HEAT } from "./views/batch6MapWords.js";
import { dateWords, periodsOf } from "./views/timelineWords.js";
import type { DateWindow } from "./views/timelineWords.js";

export interface StripBar {
  /** The day, a plain date. */
  day: string;
  count: number;
  /** Whether the day is in the dates chosen. */
  on: boolean;
  /** The bar's height, 3 to 40 (a day with no events keeps a sliver, so every day is seen). */
  height: number;
}

export interface StripPart {
  /** "9 dated events, 8 March 2026 to 12 March 2026", or that the case has none; empty when the read was not made or failed. */
  says: string;
  /** The bars, one a day from the case's first day to its last; `undefined` where none are drawn (see `problem`, or `says` when there are no events). */
  bars?: StripBar[];
  /** Why no bars are drawn, when it is a failure or a limit. */
  problem?: string;
}

const DAY = 86_400_000;
const isoDay = (at: number): string => new Date(at).toISOString().slice(0, 10);

function rightOf(reply: Reply): string | undefined {
  const detail = (reply.json as { detail?: { error?: unknown; right?: unknown } } | null)?.detail;
  return reply.status === 403 && typeof detail === "object" && detail !== null && detail.error === "right_required" && typeof detail.right === "string" && /^[a-z][a-z_]*$/.test(detail.right)
    ? detail.right
    : undefined;
}

/** The strip's part: the bars, with `window`'s days marked, or why there are none. */
export async function stripPart(call: (what: Call) => Promise<Reply>, caseId: string, window: DateWindow | null, ended: () => never): Promise<StripPart> {
  if (!MAP_HEAT.reads) return { says: "", problem: MAP_STRIP_WORDS.notYet };
  const reply = await call({ method: "POST", path: v1("analytics", "histogram"), json: { filter: { investigation_scope: caseId }, bucketing: "fixed_interval", interval_seconds: 86_400 } });
  if (reply.status === 401) ended();
  const read = reply.status === 200 ? periodsOf(reply.json) : undefined;
  if (read === undefined) {
    const right = rightOf(reply);
    return { says: "", problem: right === undefined ? MAP_STRIP_WORDS.failed : MAP_STRIP_WORDS.rightNeeded(rightName(right)) };
  }
  if (read.total === 0 || read.periods.length === 0) return { says: MAP_STRIP_WORDS.none };
  // Each bucket belongs to the day it starts on (the route's day step is a day); a bucket the route widened still counts on its first day.
  const counts = new Map<string, number>();
  for (const p of read.periods) {
    const key = isoDay(p.start.getTime());
    counts.set(key, (counts.get(key) ?? 0) + p.count);
  }
  const firstAt = Date.parse(`${[...counts.keys()].sort()[0] as string}T00:00:00Z`);
  const lastAt = Date.parse(`${[...counts.keys()].sort().slice(-1)[0] as string}T00:00:00Z`);
  const says = MAP_STRIP_WORDS.says(read.total, dateWords(isoDay(firstAt)), dateWords(isoDay(lastAt)));
  const days = Math.round((lastAt - firstAt) / DAY) + 1;
  if (days > MOST_STRIP_DAYS) return { says, problem: MAP_STRIP_WORDS.tooWide };
  const most = Math.max(...counts.values());
  const bars: StripBar[] = [];
  for (let i = 0; i < days; i++) {
    const day = isoDay(firstAt + i * DAY);
    const count = counts.get(day) ?? 0;
    bars.push({ day, count, on: window !== null && day >= window.from && day <= window.to, height: Math.max(3, Math.round((40 * count) / most)) });
  }
  return { says, bars };
}
