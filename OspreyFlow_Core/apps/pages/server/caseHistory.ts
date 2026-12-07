/**
 * A case's history, with a restore of one step by form, a page of the GOV.UK tree (slice GR1e2; ADR-128; ADR-152 decisions 1, 5, 6 and 12;
 * FUNCTIONS row `case-history`; scenario CS's rows CS111 to CS122):
 *
 *   GET  /cases/history?case=<id>              the case (`GET /v1/investigations/{id}`, its own gate, first), its history
 *                                              (`GET /v1/investigations/{id}/history`) and the list (`GET /v1/investigations`, the reader's
 *                                              level), each once, as the person: the steps in the route's order, each by its label and
 *                                              time, with *Restore* for a step the route sends as `restorable`, for a reader at Editor or above
 *   GET  /cases/history?case=<id>&step=<step>  the page that asks first, from the same three reads: the step's label and time, and a form
 *                                              whose button restores it, with *Cancel* a link back to the history
 *   POST /cases/history                        (`case` and `step`, with the anti-forgery token) one `POST /v1/investigations/{id}/history/{step}`
 *                                              with no body, then a `303` to the case's live graph (`/cases/graph?case=<id>`)
 *
 * The Conduit authorises every call (rules 3 and 4): the restore route stands behind the Editor level, and this page's offer of *Restore*
 * is words only, so a hand post is refused all the same and said in the page's words. A post asks nothing first: its one call is the
 * restore. What the page answers:
 *  - the case's read or the history's refused (any 4xx but a 401: no level, another unit, no such case, or the history's 403 for want of
 *    the right to investigate), a `case` or `step` empty, repeated, a dot segment or holding a slash, any other query, and a post that is
 *    not exactly `case` and `step` (with the token): the 404 page of a path nothing serves; nothing more is asked;
 *  - on the asking page and a post: a reader below Editor, a step that changed the brief and a step not in this case's history, each in
 *    the page's own sentence (a 403, a 409, a 404), with no form; on the asking page these are read from its own reads, before anything is
 *    sent, and in the route's order (its level gate, then the step);
 *  - a 401 from any call: the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, or answering what the page cannot read (the strict readers, `views/caseHistoryWords.ts`), or a
 *    list that does not hold the case: could not be read (a 502), never an empty history (rule 2); a restore that fails or is not
 *    answered: the graph could not be restored (a 502), with the way to the graph;
 *  - a restore past the working-set cap: the route's typed `409 limit_exceeded` (it writes nothing), said with its figures and its three
 *    options in words (a 409), never the 404 page (rule 2); a body the strict reader refuses: could not be restored (a 502).
 * The case page's History part (GR1e, `cases.ts`) holds no control and is unchanged (CS25); this page is reached from the live graph's
 * *History and restore* link (`liveGraph.ts`). GET and POST only; the GOV.UK tree's alone. Its id is the `case-history` row's, whose
 * route stays empty until I8.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain, refused } from "./cases.js";
import { conduitFor, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { HISTORY_WORDS, REFUSAL_WORDS, graphHref, historyHref, refusalOf, restoreLimitOf, restoresIn, rowsOf, stepsOf, stepWords } from "./views/caseHistoryWords.js";
import type { RestoreRefusal } from "./views/caseHistoryWords.js";
import { caseHref, investigationOf } from "./views/casesWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const LIST = "case-history";
const ASK = "case-history-ask";

function ended(res: Response): void {
  res.status(401).render(LIST, { title: HISTORY_WORDS.unreadable, words: HISTORY_WORDS, view: { kind: "ended" }, ended: refusalWords(401, undefined, "") });
}

function unreadable(res: Response, caseId: string, status = 502): void {
  res.status(status).render(LIST, { title: HISTORY_WORDS.unreadable, words: HISTORY_WORDS, view: { kind: "unreadable", toCase: caseHref(caseId) } });
}

/** A refusal said in the page's words, with the ways back and no form. */
function refusal(res: Response, caseId: string, said: Exclude<RestoreRefusal, "not-found">): void {
  const { status, text } = REFUSAL_WORDS[said];
  res.status(status).render(ASK, { title: HISTORY_WORDS.refusedTitle, words: HISTORY_WORDS, view: { kind: "refused", text, toHistory: historyHref(caseId), toGraph: graphHref(caseId) } });
}

/** The person's Conduit; `undefined` once the page has answered that it cannot ask it. */
async function conduitAs(req: Request, res: Response, caseId: string, failed: (status?: number) => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    failed(503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: case history: the person's access could not be prepared (502)");
    failed();
    return undefined;
  }
}

/** A query value named once, as a plain value; `undefined` when absent, `false` when it is there and not plain. */
function once(value: unknown): string | undefined | false {
  if (value === undefined) return undefined;
  return plain(value) ? value : false;
}

async function historyGet(req: Request, res: Response): Promise<void> {
  const keys = Object.keys(req.query);
  const caseId = once(req.query["case"]);
  const stepId = once(req.query["step"]);
  if (typeof caseId !== "string" || stepId === false || keys.some((key) => key !== "case" && key !== "step")) return notFound(res);
  const conduit = await conduitAs(req, res, caseId, (status) => unreadable(res, caseId, status));
  if (conduit === undefined) return;
  // The case's own read first, so its gate decides before anything else is asked; then the history, then the list.
  const bodies: unknown[] = [];
  for (const [path, refusalIs] of [
    [v1("investigations", caseId), "not-found"],
    [v1("investigations", caseId, "history"), "not-found"],
    [v1("investigations"), "unreadable"],
  ] as const) {
    const reply = await ask(conduit, { path });
    if (reply?.status === 401) return ended(res);
    if (reply !== undefined && refusalIs === "not-found" && refused(reply)) return notFound(res);
    if (reply === undefined || reply.status !== 200) return unreadable(res, caseId);
    bodies.push(reply.json);
  }
  const [investigation, history, list] = bodies;
  const found = investigationOf(investigation);
  const steps = stepsOf(history);
  const restores = restoresIn(caseId, list);
  if (found === undefined || found.id !== caseId || steps === undefined || restores === undefined) return unreadable(res, caseId);

  if (stepId === undefined) {
    const rows = rowsOf(caseId, steps, restores);
    res.render(LIST, {
      title: HISTORY_WORDS.title(found.name),
      words: HISTORY_WORDS,
      view: { kind: "steps", rows, restores, toGraph: graphHref(caseId), toCase: caseHref(caseId) },
    });
    return;
  }
  // The asking page, in the route's order: its level gate, then the step in this case's history, then whether it can be restored.
  if (!restores) return refusal(res, caseId, "needs-editor");
  const step = steps.find((s) => s.id === stepId);
  if (step === undefined) return refusal(res, caseId, "not-in-history");
  if (!step.restorable) return refusal(res, caseId, "not-restorable");
  res.render(ASK, {
    title: HISTORY_WORDS.askTitle,
    words: HISTORY_WORDS,
    view: { kind: "ask", text: HISTORY_WORDS.asks(stepWords(step.label), step.when), caseId, stepId: step.id, toHistory: historyHref(caseId) },
  });
}

/** The post's fields: exactly `case` and `step` (the anti-forgery token aside, which `csrf.ts` checked and nothing passes on), each once
 * and plain; `undefined` otherwise. */
function restoreFields(body: unknown): { caseId: string; stepId: string } | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "case" && key !== "step" && key !== "_csrf")) return undefined;
  const { case: caseId, step: stepId } = fields;
  return plain(caseId) && plain(stepId) ? { caseId, stepId } : undefined;
}

async function historyPost(req: Request, res: Response): Promise<void> {
  const fields = Object.keys(req.query).length === 0 ? restoreFields(req.body) : undefined;
  if (fields === undefined) return notFound(res);
  const { caseId, stepId } = fields;
  const failed = (status = 502): void =>
    void res.status(status).render(ASK, { title: HISTORY_WORDS.failed, words: HISTORY_WORDS, view: { kind: "failed", toGraph: graphHref(caseId), toHistory: historyHref(caseId) } });
  const conduit = await conduitAs(req, res, caseId, failed);
  if (conduit === undefined) return;
  // One call, with no body: the step is in the path, and the route reads nothing else.
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "history", stepId) });
  if (reply === undefined) return failed();
  if (reply.status === 401) return ended(res);
  if (reply.status >= 200 && reply.status < 300) {
    res.redirect(303, graphHref(caseId));
    return;
  }
  // Past the working-set cap the route refuses with its typed `limit_exceeded` and writes nothing (rule 2): said with its figures and its
  // two options (R146), never a 404 and never a restore done.
  if (reply.status === 409 && typeof reply.json === "object" && reply.json !== null && (reply.json as Record<string, unknown>)["error"] === "limit_exceeded") {
    const limit = restoreLimitOf(reply.json);
    if (limit === undefined) return failed();
    res.status(409).render(ASK, { title: HISTORY_WORDS.tooLargeTitle, words: HISTORY_WORDS, view: { kind: "too-large", ...limit, toGraph: graphHref(caseId), toHistory: historyHref(caseId) } });
    return;
  }
  if (!refused(reply)) return failed();
  const said = refusalOf(reply.status, reply.json);
  // The case's refusals (and the right's) are a 403 or a 404: the page of a path nothing serves. Any other refusal the page does not know
  // (a 409 of another kind) is said as a restore not done, never hidden as a page that is not there.
  if (said === "not-found") return reply.status === 403 || reply.status === 404 ? notFound(res) : failed();
  refusal(res, caseId, said);
}

export const caseHistoryPage: PageModule = {
  id: "case-history",
  path: "/cases/history",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await historyPost(req, res);
    else await historyGet(req, res);
  },
};
