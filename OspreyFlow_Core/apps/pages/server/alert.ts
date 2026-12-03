/**
 * An alert's own page on the GOV.UK tree (slice RM1c, read-only; slice RM1d1, worked; ADR-146 decision 6; ADR-152 decisions 1, 5, 6 and
 * 12; FUNCTIONS row `alert-detail`; scenario AL of `spec/08_ACCEPTANCE_SCENARIOS.md`):
 *
 *   GET  /alerts?alert=<id>   the alert, as the person may read it, with the forms they may use on it
 *   POST /alerts              one of Claim, Release or Give to, then a 303 back to the alert with what the route said
 *   GET  /alerts/<id>         its address (Home, a board, an email, the queue): a 303 to the page (`app.ts`, `alertAddress` below)
 *   GET  /alerts?alert=<id>&show=graph   batch 9 (R52): the same page, saying what *Show on the graph* would change, with its button
 *   POST /alerts              `action=show`: the items the alert matched put on the case's graph (`showPost` below), a 303 to the graph
 *
 * **The reads, all as the person, as React makes them** (`apps/workspace/src/alerts/address.ts`, then `explainAlert`): the alert's address,
 * `GET /v1/alerts/{id}`, which says which case it is worked in and refuses a missing alert and one the reader may not see in one way (404
 * `alert_not_found`), then its explanation in that case, `GET /v1/investigations/{case}/alert-queue/{id}`, for what the address's own
 * explanation does not carry (the suppressed mark, the lead's tools, *what fired it*, the hotlist's entry to its owner alone). Then who the
 * person is (`/v1/me`, for their own claim) and what they may do (`/v1/me/rights`, for which forms to draw: presentation, never a gate), and
 * a form's own list where one is drawn: the case's members (`…/alert-assignees`) or, for the team's lead, the team's (`…/alert-teams`).
 *
 * **Access control is the Conduit's, and this page adds none and takes none away** (rules 3, 4 and 7). Every refusal of a read, whatever its
 * reason, is one page: 404, "There is no alert at this address that you can see.". A write is sent only for an alert whose address the person
 * may read, in the case the address names: an alert of another case, or one they may not see, is that same 404 and nothing is written. What
 * a write's route refuses is said in the page's own words, matched (`views/alertWorkWords.ts`), never the Conduit's passed through.
 */
import type { NextFunction, Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import { answerRefusal } from "./rulesRefused.js";
import { showRulesAndAlerts } from "./rulesAndAlerts.js";
import { personRefusal } from "./views/rulesRefusedWords.js";
import type { Call, Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { ALERT_PATH, ALERT_WORDS, CLOSING_REASON_WORDS, alertView, caseOfAddress, matchedIdsOf } from "./views/alertWords.js";
import { capOf } from "./views/batchWords.js";
import { notShownOf } from "./views/askWords.js";
import type { AlertView } from "./views/alertWords.js";
import { WORK_WORDS, assigneesOf, assignmentProblem, closeProblem, dateOf, isDone, isProblem, suppressProblem, teamMembersOf, wordsOf } from "./views/alertWorkWords.js";
import type { Done, Person, Problem } from "./views/alertWorkWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** The status of a call, and its body when it answered JSON: 0 for a Conduit that could not be reached. */
async function call(conduit: Conduit, request: Call): Promise<{ status: number; json: unknown }> {
  try {
    const reply = await conduit(request);
    return { status: reply.status, json: reply.json };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { status: 0, json: undefined };
    throw error;
  }
}
const read = async (conduit: Conduit, path: string): Promise<{ status: number; json: unknown }> => {
  const answer = await call(conduit, { path });
  return answer.status === 200 ? answer : { status: answer.status, json: undefined };
};

function noAlert(res: Response): void {
  res.status(404).render("alert", { title: ALERT_WORDS.noAlert.title, page: "alert", words: ALERT_WORDS, refused: true });
}

function unreadable(res: Response, settings: Settings): void {
  settings.log("pages: alert: the alert could not be read (502)");
  res.status(502).render("error", ALERT_WORDS.unreadable);
}

/** The forms the person is offered on this alert, by its state and who holds it as the route will judge them (presentation only). */
interface Forms {
  claim: boolean;
  release: boolean;
  giveTo: { legend: string; people: Person[] } | undefined;
  /** RM1d2: the close, its reasons in the route's order with none chosen, and whether a second person decides (its button's words). */
  close: { button: string; reasons: { value: string; label: string; hint: string | undefined }[] } | undefined;
  /** RM1d2: a close waiting for a second person: the proposer's withdrawal, or another member's Approve and Send back. */
  decide: { proposer: boolean } | undefined;
  /** RM1e: *Suppress until…*, for the team's lead (the route's `lead`, never worked out here) on an alert not closed. */
  suppress: boolean;
}

const REASONS = Object.entries(CLOSING_REASON_WORDS).map(([value, label]) => ({
  value,
  label,
  // Rule 5: a true match is the human confirmation, so the page says what it does before the press (the brief's question 1 (a)).
  hint: value === "true_positive" ? WORK_WORDS.trueMatchHint : undefined,
}));

async function formsFor(conduit: Conduit, view: AlertView, caseId: string, rights: unknown): Promise<Forms> {
  const triage = typeof rights === "object" && rights !== null && Array.isArray((rights as Record<string, unknown>)["rights"]) &&
    ((rights as Record<string, unknown>)["rights"] as unknown[]).includes("triage_alerts");
  const w = view.work;
  const none: Forms = { claim: false, release: false, giveTo: undefined, close: undefined, decide: undefined, suppress: false };
  if (!triage) return none;
  const workable = w.status === "open" || w.status === "claimed";
  let giveTo: Forms["giveTo"];
  if (workable && w.routedTeam !== undefined && w.lead) {
    // ADR-146 Amendment 1: the team's lead gives one of the team's alerts to a member of the team who holds the case.
    const teams = await read(conduit, v1("investigations", caseId, "alert-teams"));
    const people = teams.status === 200 ? teamMembersOf(teams.json, w.routedTeam) : undefined;
    if (people && people.length > 0) giveTo = { legend: WORK_WORDS.giveToTeam, people };
  } else if (workable && w.routedTeam === undefined && w.audience === "case") {
    const assignees = await read(conduit, v1("investigations", caseId, "alert-assignees"));
    const people = assignees.status === 200 ? assigneesOf(assignees.json) : undefined;
    if (people && people.length > 0) giveTo = { legend: WORK_WORDS.giveToCase, people };
  }
  // `needs_second_person` (`services/api/alert_queue.py`): high severity, and someone other than its owner may read it.
  const second = w.severity === "high" && w.audience !== "owner";
  return {
    claim: w.status === "open",
    release: w.status === "claimed" && w.mine,
    giveTo,
    close: workable ? { button: second ? WORK_WORDS.proposeButton : WORK_WORDS.closeButton, reasons: REASONS } : undefined,
    decide: w.status === "closing" ? { proposer: w.proposedByMe } : undefined,
    suppress: w.lead && w.routedTeam !== undefined && w.status !== "closed",
  };
}

/** The alert as the person reads it now: the case, the view and the explanation as sent, or the answer to send (a refusal, or a read
 * that failed). */
async function readAlert(conduit: Conduit, alertId: string): Promise<{ caseId: string; view: AlertView; rights: unknown; explained: unknown } | "refused" | "failed" | { status: number; json: unknown }> {
  const address = await call(conduit, { path: v1("alerts", alertId) });
  // Batch 4, REQ-044: the address's refusal with its body, which says whether it is about the person (`rulesRefused.ts`).
  if (address.status >= 400 && address.status < 500) return { status: address.status, json: address.json };
  const caseId = address.status === 200 ? caseOfAddress(address.json, identifier) : undefined;
  if (caseId === undefined) return "failed";
  const [explained, me, rights] = await Promise.all([
    read(conduit, v1("investigations", caseId, "alert-queue", alertId)),
    read(conduit, v1("me")),
    read(conduit, v1("me", "rights")),
  ]);
  if (explained.status >= 400 && explained.status < 500) return "refused";
  const meId = typeof me.json === "object" && me.json !== null ? (me.json as Record<string, unknown>)["id"] : undefined;
  const view = explained.status === 200 ? alertView(explained.json, caseId, alertId, typeof meId === "string" ? meId : undefined) : undefined;
  return view === undefined ? "failed" : { caseId, view, rights: rights.json, explained: explained.json };
}

async function conduitOf(req: Request, res: Response, settings: Settings): Promise<Conduit | undefined> {
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    res.status(503).render("error", ALERT_WORDS.unavailable);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: alert: the person's access could not be prepared (502)");
    res.status(502).render("error", ALERT_WORDS.unavailable);
    return undefined;
  }
}

async function alertGet(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const alertId = identifier(req.query["alert"]);
  if (!req.session.auth || !settings.forward) {
    res.status(503).render("error", ALERT_WORDS.unavailable);
    return;
  }
  if (alertId === undefined) {
    noAlert(res);
    return;
  }
  const conduit = await conduitOf(req, res, settings);
  if (!conduit) return;
  const found = await readAlert(conduit, alertId);
  if (found === "refused") return noAlert(res);
  if (found === "failed") return unreadable(res, settings);
  if ("status" in found) {
    // Batch 4, REQ-044: a refusal about the person is named; any other is the alert page's own "no alert" (rule 3).
    if (personRefusal(found.status, found.json) === undefined) return noAlert(res);
    return answerRefusal(res, found.status, found.json, { text: "Back to Home", href: "/" });
  }
  const forms = await formsFor(conduit, found.view, found.caseId, found.rights);
  // Batch 9 (R52): *Show on the graph*, offered where the alert matched any item and the person may investigate (presentation only:
  // the add's route judges the level and each item); `show=graph` is the page that says what it would change, with its button.
  const showable = found.view.concerns.length > 0 && holds(found.rights, "investigate");
  const matched = {
    show: showable ? `${ALERT_PATH}?alert=${encodeURIComponent(alertId)}&show=graph#what-matched` : undefined,
    confirm: showable && req.query["show"] === "graph",
    back: `${ALERT_PATH}?alert=${encodeURIComponent(alertId)}`,
  };
  // Batch 9: Rules and alerts' tree, for the alert's case; an alert is no leaf of its own.
  showRulesAndAlerts(req, res, found.caseId, null);
  const done: Done | undefined = isDone(req.query["done"]) ? req.query["done"] : undefined;
  const problem: Problem | undefined = isProblem(req.query["problem"]) ? req.query["problem"] : undefined;
  const untilQuery = req.query["until"];
  const suppressedDay = typeof untilQuery === "string" && /^\d{4}-\d{2}-\d{2}$/.test(untilQuery) ? dayWords(untilQuery) : undefined;
  const as = req.query["as"];
  const label = typeof as === "string" && Object.hasOwn(CLOSING_REASON_WORDS, as) ? CLOSING_REASON_WORDS[as] : undefined;
  const banner =
    done === undefined
      ? undefined
      : done === "given"
        ? `${WORK_WORDS.done.given} ${found.view.work.assigneeName ?? WORK_WORDS.aMember}.`
        : done === "closed" && label
          ? `Closed as ${label}; what it found stays a suggestion.`
          : done === "proposed" && label
            ? `Close proposed as ${label}; it waits for a second person to approve it.`
            : done === "suppressed" && suppressedDay
              ? `${WORK_WORDS.suppressedUntil} ${suppressedDay}. ${WORK_WORDS.staysOpen}`
              : WORK_WORDS.done[done];
  res.status(200).render("alert", {
    title: found.view.heading,
    page: "alert",
    words: ALERT_WORDS,
    work: WORK_WORDS,
    a: found.view,
    alertId,
    forms,
    matched,
    banner,
    problem: problem === undefined ? undefined : WORK_WORDS.problems[problem],
    csrfToken: req.session.auth.csrfToken,
  });
}

const ACTIONS = ["claim", "release", "assign", "close", "approve", "send-back", "withdraw", "suppress"] as const;
/** Each action's route under `…/alert-queue/{id}/`. */
const ROUTE_OF: Record<(typeof ACTIONS)[number], string> = {
  claim: "claim",
  release: "release",
  assign: "assign",
  close: "disposition",
  approve: "approve-close",
  "send-back": "send-back",
  withdraw: "send-back",
  suppress: "suppress",
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayWords = (iso: string): string => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${iso.slice(0, 4)}`;
type Action = (typeof ACTIONS)[number];
const field = (body: unknown, name: string): string | undefined => {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
  return typeof value === "string" ? value : undefined;
};

async function alertPost(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const alertId = identifier(field(req.body, "alert"));
  const action = field(req.body, "action");
  const assignee = action === "assign" ? identifier(field(req.body, "assignee")) : undefined;
  if (!req.session.auth || !settings.forward) {
    res.status(503).render("error", ALERT_WORDS.unavailable);
    return;
  }
  if (alertId !== undefined && action === "show") return showPost(req, res, alertId);
  // A form the page did not draw (no alert, an action it does not have, a person who is not a plain name) is a path nothing serves.
  if (alertId === undefined || !(ACTIONS as readonly string[]).includes(action ?? "") || (action === "assign" && assignee === undefined)) {
    noAlert(res);
    return;
  }
  const back = (query: string): void => res.redirect(303, `${ALERT_PATH}?alert=${encodeURIComponent(alertId)}&${query}`);
  // A close's reason and words, and a send-back's words, are checked before anything is asked (the route's own bounds): what is missing is
  // said, and nothing is sent.
  const disposition = field(req.body, "disposition");
  const reason = wordsOf(field(req.body, "reason"), action === "close" ? 2000 : 1000);
  if (action === "close" && (disposition === undefined || !Object.hasOwn(CLOSING_REASON_WORDS, disposition) || reason === undefined)) return back("problem=closeNeeds");
  if ((action === "send-back" || action === "withdraw") && reason === undefined) return back("problem=sendBackNeeds");
  const until = action === "suppress" ? dateOf(field(req.body, "until-day"), field(req.body, "until-month"), field(req.body, "until-year")) : undefined;
  const suppressWhy = action === "suppress" ? wordsOf(field(req.body, "reason"), 2000) : undefined;
  if (action === "suppress" && (until === undefined || suppressWhy === undefined)) return back("problem=suppressNeeds");
  const conduit = await conduitOf(req, res, settings);
  if (!conduit) return;
  // The case is the one the person's own read of the address names: an alert they may not see is refused here, and nothing is written.
  const address = await read(conduit, v1("alerts", alertId));
  if (address.status >= 400 && address.status < 500) return noAlert(res);
  const caseId = address.status === 200 ? caseOfAddress(address.json, identifier) : undefined;
  if (caseId === undefined) return unreadable(res, settings);
  const route = action as Action;
  const json =
    route === "assign" ? { assignee }
    : route === "close" ? { disposition, reason }
    : route === "send-back" || route === "withdraw" ? { reason }
    : route === "suppress" ? { until, reason: suppressWhy }
    : undefined;
  const sent = await call(conduit, {
    method: "POST",
    path: v1("investigations", caseId, "alert-queue", alertId, ROUTE_OF[route]),
    ...(json === undefined ? {} : { json }),
  });
  if (sent.status === 200 && (route === "close" || route === "approve")) {
    // ADR-146 decision 6: "Closing opens the next alert in the person's queue": the first open one the queue sends, read as the person;
    // the queue itself when there is none.
    const status = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>)["status"] : undefined;
    const code = route === "approve" ? "approved" : status === "closing" ? "proposed" : disposition === "true_positive" ? "closedTrue" : "closed";
    const queue = await read(conduit, v1("investigations", caseId, "alert-queue"));
    const next = Array.isArray(queue.json)
      ? queue.json.map((row: unknown) => (typeof row === "object" && row !== null ? (row as Record<string, unknown>)["alert"] : undefined))
          .map((a) => (typeof a === "object" && a !== null ? (a as Record<string, unknown>) : {}))
          .map((a) => (a["status"] === "open" && a["id"] !== alertId ? identifier(a["id"]) : undefined))
          .reduce<string | undefined>((first, id) => first ?? id, undefined)
      : undefined;
    const tail = `done=${code}${disposition && route === "close" ? `&as=${encodeURIComponent(disposition)}` : ""}`;
    if (next === undefined) return res.redirect(303, `/alert-queue?case=${encodeURIComponent(caseId)}`);
    return res.redirect(303, `${ALERT_PATH}?alert=${encodeURIComponent(next)}&${tail}`);
  }
  if (sent.status === 200) {
    if (route === "suppress") return back(`done=suppressed&until=${until ?? ""}`);
    const code = route === "assign" ? "given" : route === "send-back" ? "sentBack" : route === "withdraw" ? "withdrawn" : route;
    return back(`done=${code}`);
  }
  if (sent.status === 409) return back("problem=moved");
  if (sent.status === 422) return back(`problem=${route === "suppress" ? suppressProblem(sent.json) : assignmentProblem(sent.json)}`);
  // The level's refusal is a 403 with a string `detail` (`InsufficientAccessError`); every other 4xx is the page's one refusal.
  const detail = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>)["detail"] : undefined;
  if (sent.status === 403 && typeof detail === "string") return back("problem=level");
  const refusedClose = sent.status === 403 ? closeProblem(sent.json) : undefined;
  if (refusedClose !== undefined) return back(`problem=${refusedClose}`);
  if (sent.status >= 400 && sent.status < 500) return noAlert(res);
  settings.log("pages: alert: a change could not be confirmed (502)");
  res.status(502).render("error", { title: ALERT_WORDS.unreadable.title, message: WORK_WORDS.problems.notKnown });
}

/** Whether the person's rights (`/v1/me/rights`, as read) hold `right`: what to offer, never a gate. */
function holds(rights: unknown, right: string): boolean {
  const list = typeof rights === "object" && rights !== null ? (rights as Record<string, unknown>)["rights"] : undefined;
  return Array.isArray(list) && list.includes(right);
}

/**
 * Batch 9 (R52): *Show on the graph* (Ask's marker, `ask.ts`, for an alert). The alert read again as the person, in the case its address
 * names, and the items it matched taken from that read (never from the form: the form carries the alert's id alone); then one
 * `POST …/working-set/add-by-ids` of exactly those ids and no link, and a `303` to the case's live graph, whose message (held in the
 * person's session, Ask's `answerShown`) says once how many were put on it, and how many could not be shown, never which. An alert the
 * person may not read, or that matched nothing, is the alert page's one refusal and nothing is written. Past the graph's limit (409
 * `limit_exceeded`): its sentence, and nothing added (rule 2); the route's 403, the add-by-list page's words on the alert.
 */
async function showPost(req: Request, res: Response, alertId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  if (!req.session.auth || !settings.forward) {
    res.status(503).render("error", ALERT_WORDS.unavailable);
    return;
  }
  const conduit = await conduitOf(req, res, settings);
  if (!conduit) return;
  const found = await readAlert(conduit, alertId);
  if (found === "refused" || (typeof found === "object" && "status" in found)) return noAlert(res);
  if (found === "failed") return unreadable(res, settings);
  const ids = matchedIdsOf(found.explained);
  if (ids === undefined) return unreadable(res, settings);
  if (ids.length === 0) return noAlert(res);
  const sent = await call(conduit, { method: "POST", path: v1("investigations", found.caseId, "working-set", "add-by-ids"), json: { node_ids: ids, link_ids: [] } });
  const notShown = sent.status === 200 ? notShownOf(sent.json) : undefined;
  if (notShown !== undefined) {
    const put = ALERT_WORDS.put(ids.length - notShown);
    req.session.answerShown = { caseId: found.caseId, says: notShown === 0 ? put : `${put} ${ALERT_WORDS.notShown(notShown)}` };
    return void res.redirect(303, `/cases/graph?case=${encodeURIComponent(found.caseId)}`);
  }
  const cap = sent.status === 409 ? capOf(sent.json) : undefined;
  if (cap !== undefined) return void res.status(409).render("error", { title: ALERT_WORDS.tooMany.title, message: `${cap} ${ALERT_WORDS.tooMany.nothingAdded}` });
  if (sent.status === 403) return void res.redirect(303, `${ALERT_PATH}?alert=${encodeURIComponent(alertId)}&problem=graphLevel`);
  if (sent.status === 404) return noAlert(res);
  settings.log("pages: alert: its items could not be put on the graph (502)");
  res.status(502).render("error", ALERT_WORDS.showNotKnown);
}

/**
 * The address `/alerts/<id>` (ADR-146 decision 6), which the front proxy sends here once `/alerts` is the page service's: a 303 to the page,
 * the id checked as a plain name first. Anything else under `/alerts/` falls through to the service's own 404, and nothing is asked.
 */
export function alertAddress(req: Request, res: Response, next: NextFunction): void {
  const id = identifier(req.params["id"]);
  if (id === undefined) {
    next();
    return;
  }
  res.redirect(303, `${ALERT_PATH}?alert=${encodeURIComponent(id)}`);
}

async function alertHandler(req: Request, res: Response): Promise<void> {
  if (req.method === "POST") return alertPost(req, res);
  return alertGet(req, res);
}

export const alertPage: PageModule = {
  id: "alert-detail",
  path: ALERT_PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: alertHandler,
};
