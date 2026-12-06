/**
 * The alert queue as a read-only page of the GOV.UK tree (slice RM1a; ADR-152 decisions 1, 4, 5, 6, 7 and 12; FUNCTIONS row
 * `alerts-rules-watches`; scenario AQ of `spec/08_ACCEPTANCE_SCENARIOS.md`):
 *
 *   GET  /alert-queue?case=<case>   the case's alert queue, one row for each alert the Conduit sends
 *   GET  /alert-queue               the cases the person holds, each a link to its queue
 *
 * One case at a time, because the Conduit's queue is the case's (`GET /v1/investigations/{id}/alert-queue`): there is no queue across
 * cases to read. The path is not `/alerts`, which is an alert's own address (`/alerts/<id>`, ADR-146 decision 6) and, under the front
 * proxy's rule of a path and everything under it, would carry that address here.
 *
 * **Access control is the Conduit's, and this page adds none and takes none away** (rules 3, 4 and 7). Every read is made as the person
 * (`conduit.ts`: their bearer and nothing the browser sent), and the Conduit leaves out an alert any of whose evidence the reader may not
 * see and does not count it. So this page:
 *  - draws every row it was sent, in the order sent, and filters, counts, sorts and cuts none (`views/alertQueueWords.ts` reads a row;
 *    a bare slice near a limit is a defect, rule 2);
 *  - states no count of its own, and names no alert it was not sent: there is nothing here that could tell a reader one was left out;
 *  - draws five things of an alert and never what it rests on (its entities, citations, evidence or ids);
 *  - answers every refusal (a right not held, the rows not offered, a case not held or not there, a level not enough, a token not
 *    known) as a path nothing serves, in the same words and with the same status, and never shows the Conduit's own words;
 *  - says a queue it could not read, in words, with no table: a failed read is never an empty queue.
 * It writes nothing, takes GET alone, and has no control but links.
 *
 * It is the GOV.UK tree's alone for now: a GOV.UK page may exist before its Default twin (the owner, 24 November 2026).
 */
import { safeReturnTo } from "./loginState.js";
import { refusalWords } from "./views/studioWords.js";
import { answerRefusal } from "./rulesRefused.js";
import { showRulesAndAlerts } from "./rulesAndAlerts.js";
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { ALERT_QUEUE_WORDS, QUEUE_PATH, caseLinks, caseList, nameOfCase, queueRows, readFilters } from "./views/alertQueueWords.js";
import type { CaseLink, Filters, QueueRow } from "./views/alertQueueWords.js";

/** What the app keeps for the pages that call the Conduit (`app.ts`: the Conduit's address and the log), settings and never a request's own. */
interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** What the template draws, and the status it is sent with. */
type View =
  | { kind: "table"; caption: string; caseName: string; rows: QueueRow[]; filters: FilterForm }
  | { kind: "cases"; cases: CaseLink[] }
  | { kind: "empty" | "unreadable" | "message"; message: string; filters?: FilterForm; next?: { text: string; href: string } }
  | { kind: "wrong"; filters: FilterForm };

/** RM1f: the filter form as the template draws it, a GET form to this page with the case and the chosen values. */
interface FilterForm {
  caseId: string;
  selects: Filters["selects"];
  olderThan: string;
  errors: string[];
}

/** The status of a read, and its body when it was 200 and JSON: 0 for a Conduit that could not be reached. */
async function readAs(conduit: Conduit, path: string, query?: Record<string, string>): Promise<{ status: number; json: unknown }> {
  try {
    const reply = await conduit(query === undefined ? { path } : { path, query });
    // Batch 4: a 403's body too, so a refusal about the person can be said (REQ-044).
    return { status: reply.status, json: reply.status === 200 || reply.status === 403 ? reply.json : undefined };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { status: 0, json: undefined };
    throw error;
  }
}

/** A refusal of any kind: the words and the status of a path nothing serves (`app.ts`), the page the same for every reason. */
function notFound(res: Response): void {
  res.status(404).render("error", ALERT_QUEUE_WORDS.notFound);
}

function draw(res: Response, status: number, view: View): void {
  // Batch 4: the template is `views/alert-queue.njk`, on the pack's components.
  res.status(status).render("alert-queue", { title: ALERT_QUEUE_WORDS.title, page: "alert-queue", words: ALERT_QUEUE_WORDS, q: view });
}

async function alertQueueGet(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    res.status(503).render("error", ALERT_QUEUE_WORDS.unavailable);
    return;
  }
  const asked: unknown = req.query["case"];
  // A case id is a plain name (`plainName.ts`, the rule `packTrends.ts` holds too), or the page is refused as a path nothing serves and the
  // Conduit is not asked: a slash (the Conduit decodes `%2F` before it routes) or a dot segment would send the read to another route of the
  // Conduit, such as `explain_alert`, which writes an audit row, as the person.
  const caseId = asked === undefined || asked === "" ? null : identifier(asked);
  if (caseId === undefined) {
    notFound(res);
    return;
  }
  // RM1f: the filters, read from the address; each value the route takes is sent to it as its own parameter, and the page filters nothing.
  const filters = readFilters(req.query as Record<string, unknown>);
  const form = (errors: string[] = []): FilterForm => ({ caseId: caseId ?? "", selects: filters.selects, olderThan: filters.olderThan, errors });
  // Batch 9: the tree's Alerts leaf follows the status filter (Open alerts by default, Closed alerts for closed; neither for all).
  // Group 4, gap row 12: the all-cases page, where the navigation lands, draws the tree too, Open alerts current.
  if (caseId === null) showRulesAndAlerts(req, res, null, filters.status === "closed" ? "alerts-closed" : "alerts-open");
  else showRulesAndAlerts(req, res, caseId, filters.status === "closed" ? "alerts-closed" : filters.status === "active" ? "alerts-open" : null);
  if (caseId !== null && filters.wrong) {
    // A day count typed out of range: said before any call (Q1 (a)), never the route's 422.
    draw(res, 400, { kind: "wrong", filters: form([ALERT_QUEUE_WORDS.filters.olderWrong]) });
    return;
  }
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    // The provider would not renew the token and the session is ended: the app answers with the sign-in redirect (`app.ts`).
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: alert queue: the person's access could not be prepared (502)");
    res.status(502).render("error", ALERT_QUEUE_WORDS.unavailable);
    return;
  }
  if (caseId === null) {
    // No queue is read: only the cases the Conduit says the person holds, as links.
    const reply = await readAs(conduit, v1("investigations"));
    if (reply.status === 401) return ended(req, res, reply.json);
    const cases = reply.status === 200 ? caseList(reply.json) : undefined;
    if (cases === undefined) draw(res, 502, { kind: "message", message: ALERT_QUEUE_WORDS.casesUnreadable });
    else if (cases.length === 0) draw(res, 200, { kind: "message", message: ALERT_QUEUE_WORDS.noCases });
    else draw(res, 200, { kind: "cases", cases: caseLinks(cases, filters.status === "closed") });
    return;
  }
  // The queue and the case's name, as the person, at once: the name is for the caption and the Case column and decides nothing.
  const [queue, cases] = await Promise.all([readAs(conduit, v1("investigations", caseId, "alert-queue"), filters.sent), readAs(conduit, v1("investigations"))]);
  if (queue.status === 401 || cases.status === 401) return ended(req, res, queue.status === 401 ? queue.json : cases.json);
  if (queue.status >= 400 && queue.status < 500) {
    // Batch 4, REQ-044: a refusal about the person is named; any other is the page of a path nothing serves (rule 3).
    answerRefusal(res, queue.status, queue.json, { text: ALERT_QUEUE_WORDS.allCases, href: QUEUE_PATH });
    return;
  }
  const rows = queue.status === 200 ? queueRows(queue.json) : undefined;
  if (rows === undefined) {
    // Batch 4, REQ-041: the filters are offered only where there is something to filter, or a filter to change.
    draw(res, 502, { kind: "unreadable", message: ALERT_QUEUE_WORDS.unreadable, ...(filters.filtered ? { filters: form() } : {}) });
    return;
  }
  if (rows.length === 0) {
    // React's sentence for a filtered queue with nothing in it; the queue's own when nothing was filtered.
    // Batch 4: REQ-041, no filter form on an empty queue with no filter set; REQ-040, the next step, linked.
    const queueHref = `${QUEUE_PATH}?case=${encodeURIComponent(caseId)}`;
    const rulesHref = `/rules?case=${encodeURIComponent(caseId)}`;
    draw(res, 200, filters.filtered
      ? { kind: "empty", message: ALERT_QUEUE_WORDS.filters.none, filters: form(), next: { text: ALERT_QUEUE_WORDS.showAll, href: queueHref } }
      : { kind: "empty", message: ALERT_QUEUE_WORDS.empty, next: { text: ALERT_QUEUE_WORDS.emptyNext, href: rulesHref } });
    return;
  }
  const name = nameOfCase(cases.status === 200 ? caseList(cases.json) : undefined, caseId);
  draw(res, 200, {
    kind: "table",
    caption: `${ALERT_QUEUE_WORDS.captions[filters.status] ?? ALERT_QUEUE_WORDS.captionFor} ${name ?? ALERT_QUEUE_WORDS.thisCaseLower}`,
    caseName: name ?? ALERT_QUEUE_WORDS.thisCase,
    rows,
    filters: form(),
  });
}

/**
 * A 401 from the Conduit is the session's words, as every page says it (0.7.5, slice A3; the line's backlog row 75, SI2: the queue drew
 * it as the 502 page, or as not found), with *Sign in again* returning to this page where `safeReturnTo` allows: the figures page's way.
 */
function ended(req: Request, res: Response, body: unknown): void {
  const back = req.originalUrl;
  const signInHref = safeReturnTo(back) === back && back !== "/" ? `/session/sign-in?returnTo=${encodeURIComponent(back)}` : "/session/sign-in";
  res.status(401).render("session-ended", { title: "Your session has ended", message: refusalWords(401, body, ""), signIn: "Sign in again", signInHref });
}

export const alertQueue: PageModule = {
  id: "alerts-rules-watches",
  path: QUEUE_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: alertQueueGet,
};
