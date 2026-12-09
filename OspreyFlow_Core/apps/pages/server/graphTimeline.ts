/**
 * The timeline on the graph page, read (batch 8, 0.7.5; the owner's R50 (D)): what `views/graphTimelineWords.ts` draws, from the reads a
 * case's timeline page already makes (`timeline.ts`), as the person, through the same door (`conduit.ts`), with the case alone in the
 * filter: the route gates the case, counts its own events alone and only those the reader may see (rules 3 and 4), and nothing is
 * filtered here after the answer.
 *
 *  - `POST /v1/analytics/histogram` by the day, for the whole case, never with the window (the strip shows the whole case, so the part
 *    outside the span can still be chosen, as 0.7.0's did); by the hour instead when every event is on one day and no case is compared
 *    (ADR-097 step 3); in 7-, 30- or 365-day periods when by the day it has more than 400 (as the timeline page counts: nothing is cut);
 *  - the same route by weekday and hour, for the weekly grid, once the case has events;
 *  - `GET /v1/investigations`, the person's own cases, to offer the cases to compare with and to refuse any other unread;
 *  - for a compared case, the histogram by the same period, that case alone in the filter;
 *  - `GET /v1/investigations/{case}/events/holders` once, for a case with no dated events (where its datasets' events are).
 *
 * What it answers: a 401 anywhere ends the session (`"ended"`); a refusal for want of a right names the right (REQ-044); any other
 * failure says the timeline could not be read, and the graph page is drawn all the same.
 */
import { eventsElsewhereParts } from "@ospreyflow/glass-shared";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import {
  DAY_KEYS,
  GRAPH_TIMELINE_WORDS as W,
  cellList,
  gridOf,
  keptFields,
  miniOf,
  stripOf,
  timelineHref,
} from "./views/graphTimelineWords.js";
import type { Chosen, Period, TimelineAsk } from "./views/graphTimelineWords.js";
import { rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { COARSER, DAY_SECONDS, HOUR_SECONDS, MOST_PERIODS, WEEKDAYS, caseGraphHref, caseHref, cellsOf, holdersOf, periodsOf } from "./views/timelineWords.js";

type Outcome = { body: unknown } | "ended" | "unreadable" | { right: string };

async function readOne(conduit: Conduit, call: Call): Promise<Outcome> {
  let reply: Reply;
  try {
    reply = await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return "unreadable";
    throw error;
  }
  if (reply.status === 401) return "ended";
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return { right };
  return reply.status === 200 ? { body: reply.json } : "unreadable";
}

const histogram = (caseId: string, bucketing: "fixed_interval" | "weekday_hour", interval?: number): Call => ({
  method: "POST",
  path: v1("analytics", "histogram"),
  json: bucketing === "weekday_hour" ? { filter: { investigation_scope: caseId }, bucketing } : { filter: { investigation_scope: caseId }, bucketing, interval_seconds: interval },
});

type Periods = { periods: Period[]; total: number };

/** The count over time by `interval`, or how it failed. */
async function periodsBy(conduit: Conduit, caseId: string, interval: number): Promise<Periods | Exclude<Outcome, { body: unknown }>> {
  const outcome = await readOne(conduit, histogram(caseId, "fixed_interval", interval));
  if (typeof outcome === "string" || "right" in outcome) return outcome;
  return periodsOf(outcome.body) ?? "unreadable";
}

const failed = (x: unknown): x is Exclude<Outcome, { body: unknown }> => typeof x === "string" || (typeof x === "object" && x !== null && "right" in x);

/** The person's own cases, by name, as the case list answers them; `undefined` when it cannot be read. */
function casesOf(body: unknown): { id: string; name: string }[] | undefined {
  const list = Array.isArray(body) ? body : Array.isArray((body as { items?: unknown } | null)?.items) ? (body as { items: unknown[] }).items : undefined;
  if (list === undefined) return undefined;
  return list
    .filter((c): c is { id: string; name?: unknown } => typeof c === "object" && c !== null && typeof (c as { id?: unknown }).id === "string")
    .map((c) => ({ id: c.id, name: typeof c.name === "string" && c.name !== "" ? c.name : c.id }));
}

export type GraphTimeline = "ended" | Record<string, unknown>;

/** The timeline's view for the graph page of `caseId`, as `ask` asks; `"ended"` when the session has ended. */
export async function readGraphTimeline(conduit: Conduit, caseId: string, ask: TimelineAsk, below: boolean): Promise<GraphTimeline> {
  // The frame of the view: the choices kept in every link, the two views, the fold open when anything was asked or refused.
  const framed = (compare: { id: string; name: string } | null, problem: TimelineAsk["problem"]) => {
    const chosen: Chosen = { view: ask.view, window: ask.window, cells: ask.cells, compare: compare?.id ?? null, below };
    const href = (change: Partial<Chosen>): string => timelineHref(caseId, { ...chosen, ...change });
    const views = (["time", "week"] as const).map((v) => ({ text: v === "time" ? W.overTime : W.byWeek, href: href({ view: v }), current: v === ask.view }));
    const base = { open: ask.asked || problem !== undefined, view: ask.view, views, words: W, problem: problem === undefined ? undefined : { text: problem.text, href: `#${fieldId(problem.field)}` } };
    return { chosen, href, base };
  };
  const tablesHref = (view: "time" | "week"): string => `/cases/timeline?case=${encodeURIComponent(caseId)}&view=${view}`;

  // The count over time, by the day, first: a right not held, a failed read or a case with no dated events needs nothing else.
  let interval = DAY_SECONDS;
  let own = await periodsBy(conduit, caseId, interval);
  if (own === "ended") return "ended";
  const early = framed(null, ask.problem?.field === "compare" ? undefined : ask.problem).base;
  if (typeof own === "object" && "right" in own) {
    // On the graph itself, the right named with no next link: "Back to the case" led to About this case, which needs the same right
    // (the R54 fixes' review, N1).
    const needed = { ...rightNeeded(own.right, W.rightDoing, { text: W.toCase, href: caseHref(caseId) }), next: undefined };
    return { ...early, state: "right", summary: W.summaryRight, needed, pageData: {} };
  }
  if (own === "unreadable") return { ...early, state: "unreadable", summary: W.summaryUnread, pageData: {} };
  let base = early;
  if (own.total === 0) {
    const holders = await readOne(conduit, { path: v1("investigations", caseId, "events", "holders") });
    if (holders === "ended") return "ended";
    const parts = failed(holders) ? null : eventsElsewhereParts(holdersOf(holders.body) ?? { has_events: false, held_by: [] });
    const elsewhere = parts === null ? undefined : { lead: parts.lead, cases: parts.cases.map((c) => ({ name: c.name, href: caseGraphHref(c.investigation_id), after: c.after })) };
    // F02 (the visual sweep): the count the summary says goes to the module too, so what playback says of the case is this answer's.
    return { ...base, state: "none", summary: W.summaryNone, elsewhere, loadHref: "/studio", pageData: { datedEvents: 0 } };
  }
  // The person's cases: what may be compared. A case not among them is refused before anything of it is read.
  const listed = await readOne(conduit, { path: v1("investigations") });
  if (listed === "ended") return "ended";
  const cases = !failed(listed) ? (casesOf(listed.body) ?? []) : [];
  const others = cases.filter((c) => c.id !== caseId).sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
  const compare = ask.compare === null ? null : (others.find((c) => c.id === ask.compare) ?? null);
  const problem = ask.problem ?? (ask.compare !== null && compare === null ? { text: W.compareRefused, field: "compare" as const } : undefined);
  const framedRead = framed(compare, problem);
  const { chosen, href } = framedRead;
  base = framedRead.base;
  const oneDay = new Set(own.periods.map((p) => p.start.toISOString().slice(0, 10))).size === 1;
  const coarser = oneDay && compare === null ? [HOUR_SECONDS] : own.periods.length > MOST_PERIODS ? [...COARSER] : [];
  for (const next of coarser) {
    const again = await periodsBy(conduit, caseId, next);
    if (again === "ended") return "ended";
    if (failed(again)) break;
    interval = next;
    own = again;
    if (own.periods.length <= MOST_PERIODS) break;
  }
  const ownRead = own;
  const first = ownRead.periods[0] as Period;
  const last = ownRead.periods[ownRead.periods.length - 1] as Period;
  const summary = W.summary(ownRead.total, first.start.toISOString().slice(0, 10), new Date(last.end.getTime() - 1).toISOString().slice(0, 10));

  // The compared case, by the same period.
  let otherRead: Periods | null = null;
  let comparedSaid: string | undefined;
  if (compare !== null) {
    const other = await periodsBy(conduit, compare.id, interval);
    if (other === "ended") return "ended";
    if (failed(other)) comparedSaid = W.comparedUnread(compare.name);
    else if (other.total === 0) comparedSaid = W.comparedNone(compare.name);
    else {
      otherRead = other;
      const of = other.periods[0] as Period;
      const ol = other.periods[other.periods.length - 1] as Period;
      comparedSaid = W.compared(compare.name, other.total, of.start.toISOString().slice(0, 10), new Date(ol.end.getTime() - 1).toISOString().slice(0, 10));
    }
  }

  // The weekly grid.
  const weekRead = await readOne(conduit, histogram(caseId, "weekday_hour"));
  if (weekRead === "ended") return "ended";
  const week = failed(weekRead) ? undefined : cellsOf(weekRead.body);

  const strip = stripOf(ownRead.periods, otherRead?.periods ?? null, ask.window, interval);
  const field = (name: string): string | false => (problem?.field === name ? problem.text : false);
  const hourItems = (chosenHour: string) => Array.from({ length: 24 }, (_, h) => ({ value: String(h), text: `${String(h).padStart(2, "0")}:00`, selected: chosenHour === String(h) }));
  const cellsTyped = ask.cells ?? null;
  const caseName = cases.find((c) => c.id === caseId)?.name ?? caseId;
  return {
    ...base,
    // R79 point 5 (G4 GRAPH d): open when the case has dated events, as it has here; folded when it has none, above.
    open: true,
    state: "read",
    summary,
    mini: miniOf(ownRead.periods),
    time: {
      strip,
      counted: interval < DAY_SECONDS ? W.byHour : interval > DAY_SECONDS ? W.byPeriod(interval / DAY_SECONDS) : undefined,
      shown: ask.window ? W.shown(ask.window.from, ask.window.to) : W.shownWhole,
      showWhole: ask.window ? href({ window: null }) : undefined,
      dates: {
        open: problem?.field === "from" || problem?.field === "to",
        kept: keptFields(caseId, chosen, ["from", "to"]),
        from: problem?.field === "from" || problem?.field === "to" ? ask.typed.from : (ask.window?.from ?? ""),
        to: problem?.field === "from" || problem?.field === "to" ? ask.typed.to : (ask.window?.to ?? ""),
        fromError: field("from"),
        toError: field("to"),
      },
      compare: {
        open: compare !== null || problem?.field === "compare",
        kept: keptFields(caseId, chosen, ["compare"]),
        noOther: others.length === 0,
        radios: others.length < 7,
        items: others.map((c) => ({ value: c.id, text: c.name, checked: c.id === compare?.id, selected: c.id === compare?.id })),
        error: field("compare"),
        said: comparedSaid,
        stop: compare !== null ? href({ compare: null }) : undefined,
        key: otherRead ? [W.keyThis(caseName), W.keyOther(compare?.name ?? "")] : undefined,
      },
      tablesHref: tablesHref("time"),
    },
    week: week
      ? {
          grid: gridOf(week.cells, ask.cells),
          said: ask.cells ? W.cellsChosen(ask.cells.days, ask.cells.from, ask.cells.to) : W.noCells,
          clear: ask.cells ? href({ cells: null }) : undefined,
          weekends: href({ cells: { days: [5, 6], from: 0, to: 23 }, view: "week" }),
          choose: {
            open: problem?.field === "day" || problem?.field === "hour-from" || problem?.field === "hour-to",
            kept: keptFields(caseId, chosen, ["day", "hour-from", "hour-to"]),
            days: DAY_KEYS.map((key, d) => ({ value: key, text: WEEKDAYS[d] as string, checked: problem?.field === "day" || problem?.field?.startsWith("hour") ? ask.typed.days.includes(key) : (cellsTyped?.days.includes(d) ?? false) })),
            // Left as they come, the hours are the whole day: 00 to 23, so ticking a day alone chooses all of it.
            hourFrom: hourItems(cellsTyped ? String(cellsTyped.from) : ask.typed.hourFrom || "0"),
            hourTo: hourItems(cellsTyped ? String(cellsTyped.to) : ask.typed.hourTo || "23"),
            dayError: field("day"),
            hourFromError: field("hour-from"),
            hourToError: field("hour-to"),
          },
          tablesHref: tablesHref("week"),
        }
      : undefined,
    pageData: {
      ...(ask.cells ? { cells: cellList(ask.cells) } : {}),
      // F02: the summary's own count (the case's, by the day, before any coarser period: the total is the same).
      datedEvents: ownRead.total,
      // The strip's axis, for the module's drag: a position along it is a moment between these two.
      timeline: {
        t0: new Date(strip.t0).toISOString(),
        t1: new Date(strip.t1).toISOString(),
        ...(ask.cells ? { litSays: W.litCells(ask.cells.days, ask.cells.from, ask.cells.to, ask.window) } : {}),
      },
    },
  };
}

/** The id of the field a problem is about, for the error summary's link (REQ-008). */
export function fieldId(field: string): string {
  return field === "compare" ? "graph-timeline-compare-case" : `graph-timeline-${field}`;
}
