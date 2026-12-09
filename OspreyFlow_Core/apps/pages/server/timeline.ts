/**
 * A case's timeline, read-only, a page of the GOV.UK tree (slice GG3c; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS row
 * `timeline-playback`, its first page; scenario TL):
 *
 *   GET  /cases/timeline?case=<case id>[&view=time]    the count over time: `POST /v1/analytics/histogram` by the day, then as below
 *   GET  /cases/timeline?case=<case id>&view=week      the weekday and hour grid: the same route once, `bucketing: weekday_hour`
 *   GET  /cases/timeline?case=<case id>&view=list[&page=<n>]
 *                                                      the List view (FC6 part 2): `POST /v1/analytics/events`, 50 from `(n - 1) * 50`
 *   any of them with `&event=<event id>`               the chosen event, first: the same route with `event_ids` and a limit of one
 *   any of them with `&from=…&to=…` seven days long     this week (FC6): the week's events, the same route once (the List view's own read
 *                                                      holds them), and Previous week and Next week, the window stepped by seven days
 *   any of them with `&kind=…` (each) and `&item=…`     FC6 part 4: every read narrowed by `edge_types` and `node_ids`; the item first read
 *                                                      by its events (`node_ids`, a limit of one), so an item not shown is the one 404
 *   and on every view that draws events                 the kinds' counts: `POST /v1/analytics/histogram`, `bucketing: categorical` by
 *                                                      `edge_type`, with the case, the window and the item (never the kinds chosen)
 *
 * One page with the case in its query, GR1a's form (a page's path is a plain path and one page is one row: `pages.ts`, decision 6).
 *
 * **The count over time** (the owner's word of 29 November 2026 on GG3c's draft, question 4 (a)): asked by the day; if every event is
 * on one day (one period), asked again by the hour (ADR-097 step 3, as the React strip does); if the answer has more than 400 periods,
 * asked again by 7 days, then by 30, then by 365, until it has 400 or fewer. A coarser period covers the same events, so nothing is cut
 * and the total does not change (rule 2); the page says how it counted. At most four reads a render, each the Conduit's own audited
 * read. If the last, by 365 days, still has more than 400 periods it is drawn whole: nothing is ever cut.
 * **A case with no events** (a total of 0) asks `GET /v1/investigations/{case}/events/holders` once, and says where its datasets' events
 * are in the React strip's words (`eventsElsewhereParts`, `packages/glass-shared`), each case named a link to its page; otherwise that it
 * has no dated events.
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's,
 * and sends the case alone in the filter: the route gates the case at Viewer, counts its own events alone and only those the reader may
 * see (rules 3 and 4). This page checks no level or right of its own and filters nothing after the answer (decision 5).
 *
 * What the page answers (as GG3b's reader, scenario DR):
 *  - a read refused for want of a right (the route's 403 `right_required`, the right to investigate): a 403 saying which right is needed
 *    and to ask an administrator (0.7.5, REQ-044), true of the person whatever the case, so it says nothing of the case;
 *  - a read otherwise refused (a 404: no level on the case, another unit's, no such case; any other 403): a 404 with the page of a path
 *    nothing serves, with none of the Conduit's words;
 *  - a `case` missing, empty, repeated, a dot segment or not a plain value, a `view` that is not `time`, `week` or `list` or is
 *    repeated, an `event` that is not one plain value, a `page` that is not one whole number from 1 (on the List view alone), a `kind`
 *    that is not a plain value or more than twenty of them, or an `item` that is not one plain value: the same 404, and nothing is asked;
 *  - an item the route gives the reader no event of (no such item, one above them, one only in events they may not see, another
 *    case's: rule 3, in the adapter's query): the same 404, after that one read;
 *  - an event the route does not give the reader (none of that id in the case, one above them, or with an end above them: rule 3, in
 *    the adapter's query), or a page past the last: the same 404, after that one read, and nothing else is asked;
 *  - a 401: the Studio's words, to sign in again (a 401);
 *  - any other answer, the Conduit failing or not answering, or a body the strict reader refuses (`views/timelineWords.ts`): could not
 *    be read (a 502), with no chart and no table (rule 2).
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/timeline` as a path nothing serves. GET is the
 * only method it answers. Its one form is the window's; where it offers week by week (FC6 part 3) it draws Play and Speed hidden, and the
 * timeline module (`modules/timeline.ts`) shows them and plays the same weeks. The brush, the second case and the graph's dimming are
 * the timeline module's, later (decision 6).
 */
import type { Request, Response } from "express";

import { eventsElsewhereParts } from "@ospreyflow/glass-shared";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { rightsOf } from "./views/reportsNav.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";
import {
  COARSER,
  DAY_SECONDS,
  HOUR_SECONDS,
  MOST_PERIODS,
  PAGE_SIZE,
  TIMELINE_WORDS,
  WEEKLY_PAST,
  pageOfPeriods,
  eventPanel,
  eventsOf,
  isNarrowed,
  kindsOf,
  kindsPanel,
  narrowFilter,
  NOT_NARROWED,
  trendSave,
  isWeek,
  listBody,
  plusDays,
  timelineHref,
  weekPanel,
  caseGraphHref,
  caseHref,
  cellsOf,
  densityBody,
  emptyBody,
  gridBody,
  holdersOf,
  periodsOf,
  intervalOf,
  timelineView,
  windowField,
  windowOf,
} from "./views/timelineWords.js";
import type { Body, CaseEvent, DateWindow, Narrow, TimelineChoice } from "./views/timelineWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** A value named once, as a plain value: `.` and `..` are refused too, as the reader page refuses them. */
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

/** What one read came to: the body, or how the page answers instead. */
type Outcome = { body: unknown } | "refused" | "ended" | "unreadable" | { right: string };

async function readOne(conduit: Conduit, call: Call): Promise<Outcome> {
  let reply: Reply;
  try {
    reply = await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return "unreadable";
    throw error;
  }
  if (reply.status === 401) return "ended";
  // REQ-044: a refusal for want of a right is said, naming the right; any other 403 or 404 is the page of a path nothing serves.
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return { right };
  if (reply.status === 403 || reply.status === 404) return "refused";
  return reply.status === 200 ? { body: reply.json } : "unreadable";
}

/** FC6 S1: the person's own rights (`GET /v1/me/rights`, as the person); `undefined` when they cannot be read (no answer, any status
 * but 200, or a body that is not the route's). */
async function rightsRead(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  try {
    const reply = await conduit({ path: v1("me", "rights") });
    return reply.status === 200 ? rightsOf(reply.json) : undefined;
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** The filter of a read: the case, the window when one is asked (GG3h; never `window: null`), and the kinds and the item when chosen. */
const filterOf = (caseId: string, window: DateWindow | null, narrow: Narrow): Record<string, unknown> => ({
  investigation_scope: caseId,
  ...(window ? { window: intervalOf(window) } : {}),
  ...narrowFilter(narrow),
});

/** `POST /v1/analytics/histogram` with the case, and the window, the kinds and the item when set. */
const histogram = (caseId: string, bucketing: "fixed_interval" | "weekday_hour", interval?: number, window: DateWindow | null = null, narrow: Narrow = NOT_NARROWED): Call => {
  const filter = filterOf(caseId, window, narrow);
  return {
    method: "POST",
    path: v1("analytics", "histogram"),
    json: bucketing === "weekday_hour" ? { filter, bucketing } : { filter, bucketing, interval_seconds: interval },
  };
};

/** The count over time, asked as the module's comment says; a `Body`, or how the page answers instead. */
async function overTime(conduit: Conduit, caseId: string, window: DateWindow | null, narrow: Narrow): Promise<Body | Exclude<Outcome, { body: unknown }> | "empty"> {
  let interval = DAY_SECONDS;
  let outcome = await readOne(conduit, histogram(caseId, "fixed_interval", interval, window, narrow));
  if (typeof outcome === "string" || "right" in outcome) return outcome;
  let read = periodsOf(outcome.body);
  if (read === undefined) return "unreadable";
  if (read.total === 0) return "empty";
  // R208 (TL39): past 60 periods with events by the day, by 7 days, the route's own coarser step; on by 30 and 365 past 400, as before.
  const coarser = read.periods.length === 1 ? [HOUR_SECONDS] : read.periods.length > WEEKLY_PAST ? [...COARSER] : [];
  for (const next of coarser) {
    interval = next;
    outcome = await readOne(conduit, histogram(caseId, "fixed_interval", interval, window, narrow));
    if (typeof outcome === "string" || "right" in outcome) return outcome;
    read = periodsOf(outcome.body);
    if (read === undefined) return "unreadable";
    if (read.periods.length <= MOST_PERIODS) break;
  }
  return read.total === 0 ? "empty" : densityBody(read, interval);
}

/** The weekday and hour grid, asked once. */
async function byWeek(conduit: Conduit, caseId: string, window: DateWindow | null, narrow: Narrow): Promise<Body | Exclude<Outcome, { body: unknown }> | "empty"> {
  const outcome = await readOne(conduit, histogram(caseId, "weekday_hour", undefined, window, narrow));
  if (typeof outcome === "string" || "right" in outcome) return outcome;
  const read = cellsOf(outcome.body);
  if (read === undefined) return "unreadable";
  return read.total === 0 ? "empty" : gridBody(read);
}

/** `POST /v1/analytics/events` for the case: the window, the kinds and the item when set, an event's id when one is chosen. */
const events = (caseId: string, offset: number, limit: number, window: DateWindow | null, eventId?: string, narrow: Narrow = NOT_NARROWED): Call => ({
  method: "POST",
  path: v1("analytics", "events"),
  json: {
    filter: { ...filterOf(caseId, window, narrow), ...(eventId === undefined ? {} : { event_ids: [eventId] }) },
    offset,
    limit,
  },
});

/** FC6 part 4: the kinds' counts, by `edge_type`, of the case's events in the window and with the item: never narrowed by the kinds, so each
 * box says how many its kind holds. */
const kindCounts = (caseId: string, window: DateWindow | null, narrow: Narrow): Call => ({
  method: "POST",
  path: v1("analytics", "histogram"),
  json: { filter: filterOf(caseId, window, { kinds: [], item: narrow.item }), bucketing: "categorical", field: "edge_type" },
});

/** The kinds asked: each a plain value, the first of each kept in order, at most `most`; `undefined` for a query the page refuses. A
 * hand-made address may name twenty; the kinds' own form (`choose=kinds`) may send every kind the page drew, up to `MOST_FORM_KINDS`,
 * and is answered in words beyond twenty (review3's M1). */
const MOST_KINDS = 20;
const MOST_FORM_KINDS = 500;
function kindsAsked(value: unknown, most: number): string[] | undefined {
  const asked = value === undefined ? [] : Array.isArray(value) ? (value as unknown[]) : [value];
  if (asked.length > most || !asked.every(plain)) return undefined;
  return [...new Set(asked as string[])];
}

type Read = Exclude<Outcome, { body: unknown }>;
/** Whether a read came to something other than a page of events: how the page answers instead. */
const isRead = (value: unknown): value is Read => typeof value === "string" || (typeof value === "object" && value !== null && "right" in value);

/** A page of the case's events, read strictly; or how the page answers instead. */
async function eventPage(conduit: Conduit, call: Call, offset: number, limit: number): Promise<{ total: number; events: CaseEvent[] } | Read> {
  const outcome = await readOne(conduit, call);
  if (typeof outcome === "string" || "right" in outcome) return outcome;
  return eventsOf(outcome.body, offset, limit) ?? "unreadable";
}

/** A case with no events: where its datasets' events are, asked once. */
async function elsewhere(conduit: Conduit, caseId: string): Promise<Body | Exclude<Outcome, { body: unknown }>> {
  const outcome = await readOne(conduit, { path: v1("investigations", caseId, "events", "holders") });
  if (typeof outcome === "string" || "right" in outcome) return outcome;
  const read = holdersOf(outcome.body);
  if (read === undefined) return "unreadable";
  return emptyBody(eventsElsewhereParts(read));
}

/** What an empty view says: nothing matches what was chosen, nothing in the window, or the case has no dated events. */
const emptySentence = (window: DateWindow | null, narrow: Narrow): string =>
  isNarrowed(narrow) ? TIMELINE_WORDS.noEventsNarrowed : window === null ? TIMELINE_WORDS.noEvents : TIMELINE_WORDS.noEventsInWindow;

async function timelineGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const view = req.query["view"];
  if (!plain(caseId)) return notFound(res);
  if (view !== undefined && view !== "time" && view !== "week" && view !== "list") return notFound(res);
  const choice: TimelineChoice = view === "week" ? "week" : view === "list" ? "list" : "time";
  // FC6: the chosen event, one plain value; the List view's page, one whole number from 1, and on the List view alone.
  const eventId = req.query["event"];
  if (eventId !== undefined && !plain(eventId)) return notFound(res);
  const pageAsked = req.query["page"];
  // R208 (TL40): the count over time's table pages too; the grid has none.
  if (pageAsked !== undefined && (choice === "week" || typeof pageAsked !== "string" || !/^[1-9]\d{0,5}$/.test(pageAsked))) return notFound(res);
  const page = pageAsked === undefined ? 1 : Number(pageAsked);
  // FC6 part 4: the kinds and the item, as asked; a bad one is the page of a path nothing serves, and nothing is asked.
  const chooseAsked = req.query["choose"];
  if (chooseAsked !== undefined && chooseAsked !== "kinds") return notFound(res);
  const fromForm = chooseAsked === "kinds";
  const kinds = kindsAsked(req.query["kind"], fromForm ? MOST_FORM_KINDS : MOST_KINDS);
  const itemAsked = req.query["item"];
  if (kinds === undefined || (itemAsked !== undefined && !plain(itemAsked))) return notFound(res);
  const narrow: Narrow = { kinds, item: typeof itemAsked === "string" ? itemAsked : null };
  // GG3h: a window of whole days, both ends or neither, each once; a wrong one is said on the page and nothing is asked.
  const window = Array.isArray(req.query["from"]) || Array.isArray(req.query["to"]) ? { refused: TIMELINE_WORDS.windowBadDate } : windowOf(req.query["from"], req.query["to"]);
  const title = TIMELINE_WORDS.title;
  const context = (v: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ title, page: "timeline", words: TIMELINE_WORDS, view: v, whereHere: TIMELINE_WORDS.whereHere, ...extra });
  const unreadable = (status = 502): void => void res.status(status).render("timeline", context({ kind: "unreadable", caseHref: caseHref(caseId) }));
  const ended = (): void => void res.status(401).render("timeline", context({ kind: "ended" }, { ended: refusalWords(401, undefined, "") }));

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: timeline: the person's access could not be prepared (502)");
    return unreadable();
  }

  if (window !== null && "refused" in window) {
    const from = typeof req.query["from"] === "string" ? req.query["from"] : "";
    const to = typeof req.query["to"] === "string" ? req.query["to"] : "";
    const shown = timelineView(caseId, choice, { kind: "none", sentence: "" } as Body, null, narrow);
    const field = windowField(req.query["from"], req.query["to"], window.refused);
    res.status(400).render("timeline", context({ ...shown, body: { kind: "refused" }, window: { view: choice, from, to, refused: window.refused, field } }));
    return;
  }
  /** How the page answers a read that did not come to a view. */
  const answered = (outcome: Read): void => {
    if (outcome === "refused") return notFound(res);
    if (typeof outcome === "object") {
      const needed = rightNeeded(outcome.right, TIMELINE_WORDS.rightDoing, { text: TIMELINE_WORDS.toCase, href: caseGraphHref(caseId) });
      return void res.status(403).render("timeline", context({ kind: "right" }, { title: RIGHT_NEEDED_WORDS.title, needed }));
    }
    if (outcome === "ended") return ended();
    return unreadable();
  };
  // An address on this page that keeps the view, the window, the kinds, the item and the page, and chooses an event.
  const choose = (id: string): string => timelineHref(caseId, choice, window, { narrow, ...(choice === "list" && page > 1 ? { page } : {}), event: id });

  // FC6: the chosen event first, so an event the reader is not given is the one 404 and nothing else is asked (rule 3).
  let chosen: CaseEvent | undefined;
  if (typeof eventId === "string") {
    const read = await eventPage(conduit, events(caseId, 0, 1, null, eventId), 0, 1);
    if (isRead(read)) return answered(read);
    chosen = read.events[0];
    if (chosen === undefined) return notFound(res);
  }

  // FC6 part 4: the item next, by its own events: one the route gives the reader none of is the one 404, and nothing else is asked
  // (rule 3). Its name is the route's for the reader, from that event's end.
  let itemName: string | undefined;
  if (narrow.item !== null) {
    const read = await eventPage(conduit, events(caseId, 0, 1, null, undefined, { kinds: [], item: narrow.item }), 0, 1);
    if (isRead(read)) return answered(read);
    const first = read.events[0];
    if (first === undefined) return notFound(res);
    const end = first.source.id === narrow.item ? first.source : first.target.id === narrow.item ? first.target : undefined;
    // Review3's S2: an event of the item that names it at neither end (a node a successor replaced) is the route's own answer: said so.
    itemName = end === undefined ? TIMELINE_WORDS.itemChosen : end.label;
  }

  // Review3's M1: from the kinds' own form, the counts first. Every counted kind ticked is no narrowing: the address with no kind. More
  // than twenty really chosen is said at the form, and nothing else is asked.
  let counted: { label: string; count: number }[] | undefined;
  if (fromForm) {
    const outcome = await readOne(conduit, kindCounts(caseId, window, narrow));
    if (typeof outcome === "string" || "right" in outcome) return answered(outcome);
    const read = kindsOf(outcome.body);
    if (read === undefined) return unreadable();
    counted = read.kinds;
    const asked = new Set(narrow.kinds);
    const unnarrowed: Narrow = { kinds: [], item: narrow.item };
    if (read.kinds.length > 0 && read.kinds.every((k) => asked.has(k.label))) return void res.redirect(303, timelineHref(caseId, choice, window, { narrow: unnarrowed }));
    if (narrow.kinds.length > MOST_KINDS) {
      const panel = kindsPanel(caseId, choice, window, narrow, read.kinds);
      const shown = timelineView(caseId, choice, { kind: "none", sentence: "" } as Body, window, unnarrowed);
      const said = itemName === undefined ? {} : { item: { name: itemName, any: timelineHref(caseId, choice, window) } };
      res.status(400).render("timeline", context({ ...shown, body: { kind: "refused" }, ...said, kinds: { ...panel, refused: TIMELINE_WORDS.kindsTooMany } }));
      return;
    }
  }

  let body: Body | Read | "empty";
  // The List view's own read: with a week's window it is the week's events too, so the week asks nothing more.
  let listed: { total: number; events: CaseEvent[] } | undefined;
  if (choice === "list") {
    const offset = (page - 1) * PAGE_SIZE;
    const read = await eventPage(conduit, events(caseId, offset, PAGE_SIZE, window, undefined, narrow), offset, PAGE_SIZE);
    if (isRead(read)) return answered(read);
    // A page past the last holds nothing to show: the page of a path nothing serves.
    if (page > 1 && read.events.length === 0) return notFound(res);
    listed = read;
    body = read.total > 0 ? listBody(read, page, choose, (n) => timelineHref(caseId, "list", window, { narrow, page: n })) : { kind: "none", sentence: emptySentence(window, narrow) };
  } else {
    body = choice === "week" ? await byWeek(conduit, caseId, window, narrow) : await overTime(conduit, caseId, window, narrow);
    // Narrowed or windowed, an empty view says so; the whole case with none of its own says where its events are.
    if (body === "empty") body = window === null && !isNarrowed(narrow) ? await elsewhere(conduit, caseId) : { kind: "none", sentence: emptySentence(window, narrow) };
  }
  if (typeof body === "string" || "right" in body) return answered(body);
  // R208 (TL40): the count over time's table, 26 periods a page, which of how many said; every bar stays. A page past the last, or a
  // page of a view with no table of periods, is the page of a path nothing serves.
  if (choice === "time") {
    if (body.kind !== "density") {
      if (page > 1) return notFound(res);
    } else {
      const paged = pageOfPeriods(body.rows, page);
      if (paged === undefined) return notFound(res);
      const at = (n: number): string => timelineHref(caseId, "time", window, { narrow, page: n });
      body = {
        ...body,
        rows: paged.rows,
        ...(paged.pages > 1 ? { showing: TIMELINE_WORDS.periodsShowing(paged.first, paged.last, paged.of) } : {}),
        ...(page > 1 ? { previous: at(page - 1) } : {}),
        ...(page < paged.pages ? { next: at(page + 1) } : {}),
      };
    }
  }

  // FC6: this week. A window of seven days is said as a week, its events listed (on the List view, its own table holds them), with the
  // weeks either side; any other window, or the count over time with none, offers to start week by week from its first day.
  const extra: Record<string, unknown> = {};
  if (window !== null && isWeek(window)) {
    const stepHref = (from: string): string => timelineHref(caseId, choice, { from, to: plusDays(from, 6) }, { narrow });
    const moreHref = timelineHref(caseId, "list", window, { narrow, page: 2 });
    const read = listed ?? (await eventPage(conduit, events(caseId, 0, PAGE_SIZE, window, undefined, narrow), 0, PAGE_SIZE));
    if (isRead(read)) return answered(read);
    const panel = weekPanel(read, choose, stepHref, moreHref, window.from);
    extra["week"] = listed === undefined ? panel : { heading: panel.heading, lines: [], previousWeek: panel.previousWeek, nextWeek: panel.nextWeek };
  } else {
    const start = window !== null ? window.from : body.kind === "density" ? body.firstDay : undefined;
    const end = window !== null ? window.to : body.kind === "density" ? body.lastDay : undefined;
    if (start !== undefined) extra["weekByWeek"] = timelineHref(caseId, choice, { from: start, to: plusDays(start, 6) }, { narrow });
    // FC6 part 3: Play steps the same weeks, from the first (the page's own Show one week at a time link, so the data block holds no
    // address) to the one holding the last day: the window's, or the count's own (the route's, so of the events this reader may see
    // alone: rule 3). Nothing more is asked for it.
    if (start !== undefined && end !== undefined) extra["play"] = { end };
  }
  // FC6 part 4: a chosen event's items each offer their own events, keeping the view, the window and the kinds.
  if (chosen !== undefined) extra["event"] = eventPanel(caseId, chosen, (id) => timelineHref(caseId, choice, window, { narrow: { kinds: narrow.kinds, item: id } }));
  if (itemName !== undefined) extra["item"] = { name: itemName, any: timelineHref(caseId, choice, window, { narrow: { kinds: narrow.kinds, item: null } }) };
  // The kinds' counts, once, wherever the page draws events or a narrowed or windowed view of none (not for the whole case's holders).
  if (body.kind !== "elsewhere" && !(body.kind === "none" && body.sentence === TIMELINE_WORDS.noEvents)) {
    // From the kinds' form they were read first, above.
    if (counted === undefined) {
      const outcome = await readOne(conduit, kindCounts(caseId, window, narrow));
      if (typeof outcome === "string" || "right" in outcome) return answered(outcome);
      const read = kindsOf(outcome.body);
      if (read === undefined) return unreadable();
      counted = read.kinds;
    }
    const panel = kindsPanel(caseId, choice, window, narrow, counted);
    if (panel !== undefined) extra["kinds"] = panel;
    // FC6 part 5 (R135 (a)): Save as a trend, from what is already read: the kinds, and the window's length (or the count's span).
    const span = body.kind === "density" ? { from: body.firstDay, to: body.lastDay } : undefined;
    // FC6 S1: the trends page's save asks run_analysis (and an Editor's level, which the route says). The person's rights are read
    // once, here and only where the save would be drawn, as the trends page reads them for its own forms: presentation, not a gate.
    // A holder is offered the form; rights read without it, the right said instead; rights that cannot be read, no save at all.
    if (counted.length > 0 || narrow.kinds.length > 0) {
      const rights = await rightsRead(conduit);
      if (rights !== undefined) extra["trend"] = trendSave(caseId, window, span, narrow, counted, itemName, rights.has("run_analysis"));
    }
  }
  const play = extra["play"] as { end: string } | undefined;
  const pageData = play ? { pageData: JSON.stringify({ page: "timeline", play: { ...play, words: TIMELINE_WORDS.play } }).replace(/</g, "\\u003c") } : {};
  res.render("timeline", context({ ...timelineView(caseId, choice, body, window, narrow), ...extra }, { caseHeading: true, ...pageData }));
}

export const timelinePage: PageModule = {
  id: "timeline-playback",
  path: "/cases/timeline",
  methods: ["GET"],
  trees: ["govuk"],
  handler: timelineGet,
};
