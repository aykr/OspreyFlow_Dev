/**
 * A case's timeline, read-only, a page of the GOV.UK tree (slice GG3c; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS row
 * `timeline-playback`, its first page; scenario TL):
 *
 *   GET  /cases/timeline?case=<case id>[&view=time]    the count over time: `POST /v1/analytics/histogram` by the day, then as below
 *   GET  /cases/timeline?case=<case id>&view=week      the weekday and hour grid: the same route once, `bucketing: weekday_hour`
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
 *  - a `case` missing, empty, repeated, a dot segment or not a plain value, a `view` that is neither `time` nor `week` or is repeated:
 *    the same 404, and nothing is asked;
 *  - a 401: the Studio's words, to sign in again (a 401);
 *  - any other answer, the Conduit failing or not answering, or a body the strict reader refuses (`views/timelineWords.ts`): could not
 *    be read (a 502), with no chart and no table (rule 2).
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/timeline` as a path nothing serves. GET is the
 * only method it answers, and it has no form, control or script. The brush, playback, the second case and the graph's dimming are the
 * timeline module's, later (decision 6).
 */
import type { Request, Response } from "express";

import { eventsElsewhereParts } from "@ospreyflow/glass-shared";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";
import {
  COARSER,
  DAY_SECONDS,
  HOUR_SECONDS,
  MOST_PERIODS,
  TIMELINE_WORDS,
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
import type { Body, DateWindow, TimelineChoice } from "./views/timelineWords.js";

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

/** `POST /v1/analytics/histogram` with the case alone in the filter, and the window when one is asked (GG3h); never `window: null`. */
const histogram = (caseId: string, bucketing: "fixed_interval" | "weekday_hour", interval?: number, window: DateWindow | null = null): Call => {
  const filter = window ? { investigation_scope: caseId, window: intervalOf(window) } : { investigation_scope: caseId };
  return {
    method: "POST",
    path: v1("analytics", "histogram"),
    json: bucketing === "weekday_hour" ? { filter, bucketing } : { filter, bucketing, interval_seconds: interval },
  };
};

/** The count over time, asked as the module's comment says; a `Body`, or how the page answers instead. */
async function overTime(conduit: Conduit, caseId: string, window: DateWindow | null): Promise<Body | Exclude<Outcome, { body: unknown }> | "empty"> {
  let interval = DAY_SECONDS;
  let outcome = await readOne(conduit, histogram(caseId, "fixed_interval", interval, window));
  if (typeof outcome === "string" || "right" in outcome) return outcome;
  let read = periodsOf(outcome.body);
  if (read === undefined) return "unreadable";
  if (read.total === 0) return "empty";
  const coarser = read.periods.length === 1 ? [HOUR_SECONDS] : read.periods.length > MOST_PERIODS ? [...COARSER] : [];
  for (const next of coarser) {
    interval = next;
    outcome = await readOne(conduit, histogram(caseId, "fixed_interval", interval, window));
    if (typeof outcome === "string" || "right" in outcome) return outcome;
    read = periodsOf(outcome.body);
    if (read === undefined) return "unreadable";
    if (read.periods.length <= MOST_PERIODS) break;
  }
  return read.total === 0 ? "empty" : densityBody(read, interval);
}

/** The weekday and hour grid, asked once. */
async function byWeek(conduit: Conduit, caseId: string, window: DateWindow | null): Promise<Body | Exclude<Outcome, { body: unknown }> | "empty"> {
  const outcome = await readOne(conduit, histogram(caseId, "weekday_hour", undefined, window));
  if (typeof outcome === "string" || "right" in outcome) return outcome;
  const read = cellsOf(outcome.body);
  if (read === undefined) return "unreadable";
  return read.total === 0 ? "empty" : gridBody(read);
}

/** A case with no events: where its datasets' events are, asked once. */
async function elsewhere(conduit: Conduit, caseId: string): Promise<Body | Exclude<Outcome, { body: unknown }>> {
  const outcome = await readOne(conduit, { path: v1("investigations", caseId, "events", "holders") });
  if (typeof outcome === "string" || "right" in outcome) return outcome;
  const read = holdersOf(outcome.body);
  if (read === undefined) return "unreadable";
  return emptyBody(eventsElsewhereParts(read));
}

async function timelineGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const view = req.query["view"];
  if (!plain(caseId)) return notFound(res);
  if (view !== undefined && view !== "time" && view !== "week") return notFound(res);
  const choice: TimelineChoice = view === "week" ? "week" : "time";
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
    const shown = timelineView(caseId, choice, { kind: "none", sentence: "" } as Body);
    const field = windowField(req.query["from"], req.query["to"], window.refused);
    res.status(400).render("timeline", context({ ...shown, body: { kind: "refused" }, window: { view: choice, from, to, refused: window.refused, field } }));
    return;
  }
  let body = choice === "week" ? await byWeek(conduit, caseId, window) : await overTime(conduit, caseId, window);
  if (body === "empty") body = window === null ? await elsewhere(conduit, caseId) : { kind: "none", sentence: TIMELINE_WORDS.noEventsInWindow };
  if (body === "refused") return notFound(res);
  if (typeof body === "object" && "right" in body) {
    const needed = rightNeeded(body.right, TIMELINE_WORDS.rightDoing, { text: TIMELINE_WORDS.toCase, href: caseGraphHref(caseId) });
    return void res.status(403).render("timeline", context({ kind: "right" }, { title: RIGHT_NEEDED_WORDS.title, needed }));
  }
  if (body === "ended") return ended();
  if (body === "unreadable") return unreadable();
  res.render("timeline", context(timelineView(caseId, choice, body, window), { caseHeading: true }));
}

export const timelinePage: PageModule = {
  id: "timeline-playback",
  path: "/cases/timeline",
  methods: ["GET"],
  trees: ["govuk"],
  handler: timelineGet,
};
