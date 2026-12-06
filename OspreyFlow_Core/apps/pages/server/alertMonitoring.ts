/**
 * The alert monitoring figures, a page of the GOV.UK tree (slice GR3a; ADR-152 decisions 7, 8, 10 and 12; FUNCTIONS row
 * `reports-figures`; scenario AM):
 *
 *   GET  /reports?case=<case>[&weeks=<4, 12, 26 or 52>]   the case's alert monitoring figures, a table and a plain SVG chart of each
 *   GET  /reports?case=<case>&weeks=<…>&format=csv       the same figures as the feed's CSV, as an attachment (slice GR3c)
 *
 * The page makes one call to the Conduit, `GET /v1/investigations/{id}/reports`, as the person (`conduit.ts`: their bearer, the case
 * encoded as one piece), and draws only what that call sends. **It has no access rule of its own** (rules 3 and 4): the Conduit
 * counts every figure for the reader, leaves out an alert concerning anything the reader cannot see, sends held rows to Editors and
 * above, and refuses a report past its bound; this page adds up the rows it is sent and says them. It makes no new Conduit route
 * (decision 10) and never asks for the Superset list.
 *
 * **One page for every case the person cannot open.** A request that names no case, a case that is not there and a case the person
 * holds no level on (the Conduit answers it as one that is not there) are all answered 404 with the same page and the same words, so the
 * page says nothing of which it was (the owner's ruling of 24 November 2026). **A right not held is named** (REQ-044; the owner's ruling
 * R25 of 3 December 2026, ADR-152 invariant I15 amended): both routes ask their right in the decorator, before the case
 * (`services/api/app.py`, `require_right(Right.READ_REPORTS)` and `require_right(Right.READ_REPORT_FEED)`), so the Conduit's
 * `403 right_required` is true of the person whatever the case, and is said as the right, by name, and to ask an administrator (rule 3). A report past its bound is a page of words with the route's own 409; a Conduit that cannot
 * be reached, fails, or answers a body that is not the figures is a page of words with 502, and never a figure made from part of
 * what was sent (rule 2).
 *
 * GET is the only method it answers, and it adds no action beyond links, so its keyboard case is the tab order through it.
 *
 * **GR3c.** A drawn page also asks `GET /v1/me/rights`, once, for two things that are presentation and never a gate: the Reports
 * places (`views/reportsNav.ts`) and the *Download the figures (CSV)* link, drawn for a holder of `read_report_feed` (React's
 * `canDownloadFeed`). The link is the page's own address with `format=csv`: that request makes one call,
 * `GET /v1/investigations/{id}/reports/feed?weeks=…&format=csv`, as the person, and sends the route's CSV as it came, byte for byte,
 * named as React names it. The feed route asks its own right and level: a refusal for the right names it, one for the level is the page's
 * one 404, a report past its bound the
 * page's words for it, and a body that is not the route's CSV the 502 page; the page never makes a CSV of its own.
 *
 * **GR3d.** `rule=<label>:<typology>` chooses one of the reader's own rule groups among the rows the route sent (the route is asked as
 * before: the filter decides nothing about access); `from=<alert>`, a plain name, draws the inset and the way back to that alert's page;
 * and a drawn page reads the queue's rows once (`GET /v1/investigations/{id}/alert-queue`, as React's `fetchNewestAlerts`) for the
 * *Alerts* panel's five newest and the link to the whole queue. A 403 there (the rows are not offered to this reader) draws nothing of
 * them; a failed read says so, and the figures stand.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { safeReturnTo } from "./loginState.js";
import type { PageModule } from "./pages.js";
import { ALERT_MONITORING_WORDS, CSV_HEADER, csvName, limitView, monitoringView, periodOf, readLimit, readReport } from "./views/alertMonitoringWords.js";
import type { MonitoringView, Place } from "./views/alertMonitoringWords.js";
import { refusalWords } from "./views/studioWords.js";
import { RIGHT_HELP, placesFor, rightsOf } from "./views/reportsNav.js";
import { pageOpens } from "./navSections.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { identifier } from "./plainName.js";
import { queueRows } from "./views/alertQueueWords.js";
import { newestRowsOf } from "./views/alertMonitoringWords.js";
import { opensOnReports } from "./views/casesWords.js";
import type { Newest } from "./views/alertMonitoringWords.js";

const MAX_ID_CHARS = 200;

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const one = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** The one page for a case the person cannot open, whatever the reason. */
function notFound(res: Response): void {
  const words = ALERT_MONITORING_WORDS.notFound;
  res.status(404).render("error", { title: words.title, message: words.message });
}

function unreadable(res: Response): void {
  const words = ALERT_MONITORING_WORDS.unreadable;
  res.status(502).render("error", { title: words.title, message: words.message });
}

/**
 * The Conduit's own 401 (slice SI2, the frame catch-up of 29 November 2026): the tree's ended-session page with the shared words for
 * that 401 (a disabled account, an actionable refusal, or the session ended), never the 502 page and never the Conduit's own detail
 * beyond the words `refusalWords` admits. *Sign in again* returns to this page, as `safeReturnTo` allows.
 */
function ended(req: Request, res: Response, body: unknown): void {
  const back = req.originalUrl;
  const signInHref = safeReturnTo(back) === back && back !== "/" ? `/session/sign-in?returnTo=${encodeURIComponent(back)}` : "/session/sign-in";
  res.status(401).render("session-ended", { title: "Your session has ended", message: refusalWords(401, body, ""), signIn: "Sign in again", signInHref });
}

/**
 * A refusal for want of a right (REQ-044, R25): the Conduit's `403 right_required`, asked before the case, said with the right named and
 * to ask an administrator, with nothing of the case. `false` for any other answer, which the caller answers as before.
 */
function refusedForTheRight(res: Response, reply: Reply): boolean {
  const right = rightRequired(reply.status, reply.json);
  if (right === undefined) return false;
  const doing = right === "read_report_feed" ? ALERT_MONITORING_WORDS.feedRightDoing : ALERT_MONITORING_WORDS.rightDoing;
  res.status(403).render("alert-monitoring", {
    title: RIGHT_NEEDED_WORDS.title,
    page: "alert-monitoring",
    words: ALERT_MONITORING_WORDS,
    view: { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, doing, RIGHT_HELP) },
  });
  return true;
}

function draw(res: Response, status: number, caseId: string, view: MonitoringView): void {
  res.status(status).render("alert-monitoring", { title: ALERT_MONITORING_WORDS.title, page: "alert-monitoring", words: ALERT_MONITORING_WORDS, caseId, view });
}

const placesOf = (req: Request, rights: ReadonlySet<string> | undefined, caseId: string): Place => placesFor(servedPaths(req), rights, caseId, "figures");

/** The paths of the pages this service serves for its tree (`app.ts`), which decide the Reports places drawn. */
const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

/** The person's rights, once a render: `undefined` (no place but Figures, no link) when they cannot be read. */
async function rightsFor(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  try {
    const reply = await conduit({ path: v1("me", "rights") });
    return reply.status === 200 ? rightsOf(reply.json) : undefined;
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return undefined;
  }
}

/** The queue's rows for the newest few, once a render: a 403 is said as nothing, anything else that is not the rows as a failed read. */
async function newestFor(conduit: Conduit, caseId: string): Promise<Newest> {
  try {
    const reply = await conduit({ path: v1("investigations", caseId, "alert-queue") });
    if (reply.status === 403) return { kind: "refused" };
    const rows = reply.status === 200 ? newestRowsOf(reply.json, queueRows) : undefined;
    return rows === undefined ? { kind: "unread" } : { kind: "rows", rows };
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return { kind: "unread" };
  }
}

/** The CSV branch: one feed read as the person, its body sent as it came, or one of the page's own answers. */
async function sendCsv(res: Response, settings: Settings, conduit: Conduit, asked: string, weeks: number): Promise<void> {
  let reply: Reply;
  try {
    reply = await conduit({ path: v1("investigations", asked, "reports", "feed"), query: { weeks, format: "csv" } });
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    unreadable(res);
    return;
  }
  if (reply.status === 200 && reply.json === undefined && reply.text.split("\n")[0]?.replace(/\r$/, "") === CSV_HEADER) {
    res.status(200);
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${csvName(weeks)}"`);
    res.send(reply.text);
    return;
  }
  if (reply.status === 409) {
    const limit = readLimit(reply.json);
    if (limit !== undefined) return draw(res, 409, asked, limitView(limit, asked, weeks));
  }
  // 403 `right_required` (no `read_report_feed`): the right named (R25). 404 (no level, no case) and any other 403: one page.
  if (refusedForTheRight(res, reply)) return;
  if (reply.status === 404 || reply.status === 403) return notFound(res);
  if (reply.status === 200) settings.log("pages: reports: the Conduit's answer was not the figures' CSV (502)");
  unreadable(res);
}

async function alertMonitoringGet(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings | undefined;
  const auth = req.session.auth;
  const asked = one(req.query["case"]);
  // No case named, or a name that cannot be one: the page for a case that cannot be opened, with no call made.
  if (asked === undefined || asked === "" || asked.length > MAX_ID_CHARS) {
    notFound(res);
    return;
  }
  if (!auth || !settings?.forward) {
    unreadable(res);
    return;
  }
  const weeks = periodOf(one(req.query["weeks"]));
  let reply: Reply;
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
    if (one(req.query["format"]) === "csv") {
      await sendCsv(res, settings, conduit, asked, weeks);
      return;
    }
    reply = await conduit({ path: v1("investigations", asked, "reports"), query: { weeks } });
  } catch (error) {
    // The provider would not renew the token and the session is ended: the app answers with the sign-in redirect (`app.ts`).
    if (error instanceof SessionEnded) throw error;
    if (!(error instanceof ConduitUnreachable)) settings.log("pages: reports: the person's access could not be prepared (502)");
    unreadable(res);
    return;
  }
  if (reply.status === 200) {
    const report = readReport(reply.json);
    if (report === undefined) {
      settings.log("pages: reports: the Conduit's answer was not the figures (502)");
      unreadable(res);
      return;
    }
    const rights = await rightsFor(conduit);
    // R121: a Reports viewer's case opens here, so drawing it counts as opening the case, as the graph does for anyone else (R54).
    if (opensOnReports(rights ?? null)) req.session.lastCaseId = asked;
    const newest = await newestFor(conduit, asked);
    draw(res, 200, asked, monitoringView(report, asked, {
      download: rights?.has("read_report_feed") === true,
      places: placesOf(req, rights, asked),
      rule: one(req.query["rule"]),
      from: identifier(req.query["from"]) ?? null,
      newest,
      opensAlerts: rights !== undefined && pageOpens(rights, "/alerts") === true,
    }));
    return;
  }
  if (reply.status === 409) {
    const limit = readLimit(reply.json);
    if (limit === undefined) {
      unreadable(res);
      return;
    }
    draw(res, 409, asked, limitView(limit, asked, weeks, placesOf(req, await rightsFor(conduit), asked)));
    return;
  }
  if (reply.status === 401) {
    ended(req, res, reply.json);
    return;
  }
  // 403 `right_required` (no `read_reports`, refused before the case): the right named (R25).
  if (refusedForTheRight(res, reply)) return;
  // 404 (a case the person holds no level on is answered as one that is not there) and any other 403: one page.
  if (reply.status === 404 || reply.status === 403) {
    notFound(res);
    return;
  }
  unreadable(res);
}

export const alertMonitoring: PageModule = {
  id: "reports-figures",
  path: "/reports",
  methods: ["GET"],
  trees: ["govuk"],
  handler: alertMonitoringGet,
};
