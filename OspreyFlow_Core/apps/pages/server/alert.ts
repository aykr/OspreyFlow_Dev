/**
 * An alert's own page on the GOV.UK tree (slice RM1c, read-only; slice RM1d1, worked; ADR-146 decision 6; ADR-152 decisions 1, 5, 6 and
 * 12; FUNCTIONS row `alert-detail`; scenario AL of `spec/08_ACCEPTANCE_SCENARIOS.md`):
 *
 *   GET  /alerts?alert=<id>   the alert, as the person may read it, with the forms they may use on it
 *   POST /alerts              one of Claim, Release or Give to, then a 303 back to the alert with what the route said
 *   GET  /alerts/<id>         its address (Home, a board, an email, the queue): a 303 to the page (`app.ts`, `alertAddress` below)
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
import type { Call, Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { ALERT_PATH, ALERT_WORDS, alertView, caseOfAddress } from "./views/alertWords.js";
import type { AlertView } from "./views/alertWords.js";
import { WORK_WORDS, assigneesOf, assignmentProblem, isDone, isProblem, teamMembersOf } from "./views/alertWorkWords.js";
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
}

async function formsFor(conduit: Conduit, view: AlertView, caseId: string, rights: unknown): Promise<Forms> {
  const triage = typeof rights === "object" && rights !== null && Array.isArray((rights as Record<string, unknown>)["rights"]) &&
    ((rights as Record<string, unknown>)["rights"] as unknown[]).includes("triage_alerts");
  const w = view.work;
  const none: Forms = { claim: false, release: false, giveTo: undefined };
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
  return { claim: w.status === "open", release: w.status === "claimed" && w.mine, giveTo };
}

/** The alert as the person reads it now: the case and the view, or the answer to send (a refusal, or a read that failed). */
async function readAlert(conduit: Conduit, alertId: string): Promise<{ caseId: string; view: AlertView; rights: unknown } | "refused" | "failed"> {
  const address = await read(conduit, v1("alerts", alertId));
  if (address.status >= 400 && address.status < 500) return "refused";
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
  return view === undefined ? "failed" : { caseId, view, rights: rights.json };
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
  const forms = await formsFor(conduit, found.view, found.caseId, found.rights);
  const done: Done | undefined = isDone(req.query["done"]) ? req.query["done"] : undefined;
  const problem: Problem | undefined = isProblem(req.query["problem"]) ? req.query["problem"] : undefined;
  const banner =
    done === undefined ? undefined : done === "given" ? `${WORK_WORDS.done.given} ${found.view.work.assigneeName ?? WORK_WORDS.aMember}.` : WORK_WORDS.done[done];
  res.status(200).render("alert", {
    title: found.view.heading,
    page: "alert",
    words: ALERT_WORDS,
    work: WORK_WORDS,
    a: found.view,
    alertId,
    forms,
    banner,
    problem: problem === undefined ? undefined : WORK_WORDS.problems[problem],
    csrfToken: req.session.auth.csrfToken,
  });
}

const ACTIONS = ["claim", "release", "assign"] as const;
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
  // A form the page did not draw (no alert, an action it does not have, a person who is not a plain name) is a path nothing serves.
  if (alertId === undefined || !(ACTIONS as readonly string[]).includes(action ?? "") || (action === "assign" && assignee === undefined)) {
    noAlert(res);
    return;
  }
  const conduit = await conduitOf(req, res, settings);
  if (!conduit) return;
  // The case is the one the person's own read of the address names: an alert they may not see is refused here, and nothing is written.
  const address = await read(conduit, v1("alerts", alertId));
  if (address.status >= 400 && address.status < 500) return noAlert(res);
  const caseId = address.status === 200 ? caseOfAddress(address.json, identifier) : undefined;
  if (caseId === undefined) return unreadable(res, settings);
  const route = action as Action;
  const sent = await call(conduit, {
    method: "POST",
    path: v1("investigations", caseId, "alert-queue", alertId, route),
    ...(route === "assign" ? { json: { assignee } } : {}),
  });
  const back = (query: string): void => res.redirect(303, `${ALERT_PATH}?alert=${encodeURIComponent(alertId)}&${query}`);
  if (sent.status === 200) return back(`done=${route === "assign" ? "given" : route}`);
  if (sent.status === 409) return back("problem=moved");
  if (sent.status === 422) return back(`problem=${assignmentProblem(sent.json)}`);
  // The level's refusal is a 403 with a string `detail` (`InsufficientAccessError`); every other 4xx is the page's one refusal.
  const detail = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>)["detail"] : undefined;
  if (sent.status === 403 && typeof detail === "string") return back("problem=level");
  if (sent.status >= 400 && sent.status < 500) return noAlert(res);
  settings.log("pages: alert: a change could not be confirmed (502)");
  res.status(502).render("error", { title: ALERT_WORDS.unreadable.title, message: WORK_WORDS.problems.unconfirmed });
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
