/**
 * The case map's dates (0.7.5 group 4, the owner's point e, D): which of this render's places have events in the dates chosen, shared
 * with the graph. The dates are the graph timeline's own `from` and `to` (GG3h, `windowOf`: both or neither, plain days, not reversed),
 * carried by the Graph | Map switch both ways; the trail's own clock (`trail_from`, `trail_to`) is its own and unchanged.
 *
 * One read, as the person, after the places: the hotspot read (`caseMapHeat.ts`) asked again with the window, `POST
 * /v1/analytics/histogram` with `{filter: {investigation_scope, node_ids, window}, bucketing: "categorical", field: "target_id"}`. The
 * filter is the case and this render's own items (each id from this render's read, which holds only what the person may see); the window
 * is `intervalOf`'s, the first day's start to the start of the day after the last. The route is behind `investigate` and its adapter
 * filters in its own `WHERE` (rule 3): an event the person may not see, or one with an end they may not see, is in no bucket, so it lights
 * no place and changes no count (`tests/services/api/test_analytics_hidden_end_routes.py`, asked exactly as this file asks).
 *
 * A place is lit by its own bucket alone (a count above 0); a bucket for an item that is not a place lights nothing. A read that fails, or
 * is refused, dims nothing and says so: an unread answer is never shown as "no events" (rule 2).
 */
import { readCategorical } from "./caseMapHeat.js";
import { v1 } from "./conduit.js";
import type { Call, Reply } from "./conduit.js";
import { MAP_DATES_WORDS } from "./views/caseMapWords.js";
import type { DrawnLink, Place } from "./views/caseMapWords.js";
import { rightName } from "./views/helpWords.js";
import { dateWords, intervalOf } from "./views/timelineWords.js";
import type { DateWindow } from "./views/timelineWords.js";

export interface DatesPart {
  from: string;
  to: string;
  /** The indices of this render's places with events in the dates, in order; every index when the read failed. */
  lit: number[];
  /** The sentence for the Places list: how many of the places are lit, and that the graph uses the same dates. */
  says: string;
  /** The count under the title's part: "4 with events 8 March 2026 to 21 March 2026". */
  withEvents: string;
  /** Why nothing is dimmed, when the read failed or was refused. */
  problem?: string;
}

function rightOf(reply: Reply): string | undefined {
  const detail = (reply.json as { detail?: { error?: unknown; right?: unknown } } | null)?.detail;
  return reply.status === 403 && typeof detail === "object" && detail !== null && detail.error === "right_required" && typeof detail.right === "string" && /^[a-z][a-z_]*$/.test(detail.right)
    ? detail.right
    : undefined;
}

/** Which places have events in `window`; `undefined`, with nothing read, when no dates are chosen. */
export async function datesPart(
  call: (what: Call) => Promise<Reply>,
  caseId: string,
  nodeIds: readonly string[],
  places: readonly Place[],
  indexOf: ReadonlyMap<string, number>,
  window: DateWindow | null,
  ended: () => never,
): Promise<DatesPart | undefined> {
  if (window === null) return undefined;
  const filter = { investigation_scope: caseId, node_ids: [...new Set(nodeIds)].sort() };
  const reply = await call({ method: "POST", path: v1("analytics", "histogram"), json: { filter: { ...filter, window: intervalOf(window) }, bucketing: "categorical", field: "target_id" } });
  if (reply.status === 401) ended();
  const every = places.map((_, i) => i);
  const from = dateWords(window.from);
  const to = dateWords(window.to);
  const read = reply.status === 200 ? readCategorical(reply.json) : undefined;
  if (read === undefined) {
    const right = rightOf(reply);
    const problem = right === undefined ? MAP_DATES_WORDS.failed : MAP_DATES_WORDS.rightNeeded(rightName(right));
    return { from: window.from, to: window.to, lit: every, says: problem, withEvents: MAP_DATES_WORDS.withEvents(places.length, from, to), problem };
  }
  const lit = new Set<number>();
  for (const bucket of read.buckets) {
    const index = indexOf.get(bucket.label);
    if (index !== undefined && index < places.length && bucket.count > 0) lit.add(index);
  }
  const ordered = every.filter((i) => lit.has(i));
  return { from: window.from, to: window.to, lit: ordered, says: MAP_DATES_WORDS.says(ordered.length, places.length), withEvents: MAP_DATES_WORDS.withEvents(ordered.length, from, to) };
}

/** For each drawn link, whether it is dimmed: when either of its places is not lit. No dates, nothing dimmed. */
export function dimmedLinks(drawn: readonly DrawnLink[], lit: readonly number[] | undefined): boolean[] {
  if (lit === undefined) return drawn.map(() => false);
  const on = new Set(lit);
  return drawn.map((link) => !on.has(link.from) || !on.has(link.to));
}
