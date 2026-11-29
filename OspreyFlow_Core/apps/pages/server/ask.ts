/**
 * A case's Ask & Chat, a page of the GOV.UK tree (slices GA1a and GA1b; ADR-152 decisions 1, 4, 5, 6, 7 and 12; ADR-135 Amendment 13
 * (a); FUNCTIONS row `ask-chat`, its first two parts; scenario AC):
 *
 *   GET  /cases/ask?case=<id>    the case's own conversation (`GET /v1/investigations/{id}/questions`), oldest first, as sent; then the
 *                                person's rights (`GET /v1/me/rights`) and their cases (`GET /v1/investigations`, for their level on
 *                                this one), each once: the question's form when they hold `ask_model` at Editor or Author
 *   POST /cases/ask?case=<id>    the question's form (slice GA1b), `action` `check` or `ask`: one call of the Conduit each, over the
 *                                whole case. *Check what will be read* is `POST .../questions/will-read`, which asks no model, and the
 *                                page again with what it would read; *Ask* is `POST .../questions`, waited for, then a `303` to the page
 *   POST /cases/ask?case=<id>    a proposal's review (slice GA1c), `action` `accept` or `reject`, with `candidate` (a hidden field) and
 *                                `answer` (its answer's position): one `POST .../questions/candidates/{id}/accept` or `/reject`, then a
 *                                `303` to `#answer-<n>`, said once from the session. A reader who holds `extract_files` at Editor or
 *                                Author is offered the two buttons on each pending proposal; accepted reads "accepted, inferred", never
 *                                confirmed (rule 5). Reviewed meanwhile (the route's 409) is said in words and the conversation read
 *                                again; the route's 403 is "You cannot review the model's proposals in this case"; its 404 (another
 *                                unit's candidate, or none) the page of a path nothing serves; no answer a 502 that says the review may
 *                                or may not have been made
 *
 * The address is the cases page's query form (`cases.ts`; the owner's ruling of 26 November 2026), not `/cases/{case_id}/ask`: a
 * page's path is a plain path and one page is one row in a tree (`pages.ts`, decision 6). The form has no address of its own: it posts
 * to the page's, so the case's id is on the page once, in the link back to the case (AC12).
 *
 * It reads and writes through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the
 * browser's. The Conduit authorises every call and chooses what the reader is shown (rules 3 and 4): an answer that read a Document they
 * may not see, or drawn from graph facts outside their view, is left out by the route without a word, as in the workspace (the owner's
 * question 2 (b)). This page filters nothing after the answer, counts nothing, and names no view. Whether the form is offered is words
 * only: the routes refuse a post all the same, in their order (the right, the case's gate and level, the body), and a refusal is said.
 *
 * **Asking** (the owner's answers of 26 November 2026 on GA1b: Editor; Q3 (a); the rest the brief's (a)). Each post sends exactly the
 * question and `read_from: "case"`, built here (`askBody`): never the form, its anti-forgery token or anything of the browser's. The ask
 * waits: its call has its own bound, the shared package's 16 minutes (`MODEL_DEADLINE_MS`), in place of the page service's upstream
 * setting, and is sent so that nothing of the page service's own cuts it sooner (`conduit.ts`, `Call.deadline`); the Conduit's own bounds
 * (120 seconds for a hosted engine, 900 for the deployment's own model) are inside it and are said in the Conduit's words. A test may set
 * `app.locals["askDeadline"]` to its own clock: the page asks it for the signal, with the same 16 minutes. One press is one post, and a
 * `303` means a reload of the result sends nothing; a second press while the first waits is the browser's own second request, which a
 * page with no script cannot stop, so the form says to press Ask once (the brief's (a): no one-time token).
 *
 * What it answers:
 *  - no `case`, or one that is not a plain value named once (`plain`, the cases page's own check), or a post that is not the question's
 *    form (another field, a field twice, another action): the 404 page of a path nothing serves, and nothing is asked;
 *  - the conversation's read refused (any 4xx but a 401: no level, another unit and no such case are the route's one 404; its 403 for want
 *    of the right to investigate): the same 404 page, with none of the Conduit's words, and nothing more is asked;
 *  - a 401 from any call: the Studio's words, to sign in again;
 *  - the conversation failing, not answering, or answering what the page cannot draw from (the strict reader, `views/askWords.ts`):
 *    could not be read (a 502), never as an empty conversation (rule 2);
 *  - rights or cases that cannot be read: the conversation, no form, and why;
 *  - a question that is empty, spaces alone or over 2,000 characters: the page again (a 422) with the error summary and the words
 *    kept, and nothing sent;
 *  - a post refused for the right or the level (the routes' 403): "You cannot ask questions in this case" (a 403); for the case's gate
 *    (a 404): the 404 page; with the Conduit's own words (an engine refused or at its bound, material that may not leave, nothing to
 *    read): the page again with those words in the error summary, at the Conduit's status, the question kept; any other 4xx: the page
 *    again (a 422) in its own words, nothing sent to the model;
 *  - an ask not answered, or answered by a fault with no words: a 502 that says it may or may not have been asked and to look at the
 *    conversation first; its own bound reached: a 504 in the shared package's words, with the way to the conversation; a check not
 *    answered: a 502 saying nothing was sent to the model.
 *
 * It is the GOV.UK tree's alone for now, answers GET and POST alone, and has no script. Its id is the `ask-chat` row's, whose route stays
 * empty until the function is whole (reviewing a proposal and a view's conversation are later slices').
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain, refused } from "./cases.js";
import { ConduitDeadline, ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { ASK_DEADLINE_MS, ASK_FORM_WORDS, ASK_WORDS, REVIEW_WORDS, askBody, askFields, askView, conduitWords, offers, questionProblems, reviewFields, willReadLines } from "./views/askWords.js";
import type { AskView, Problem } from "./views/askWords.js";
import { caseHref } from "./views/casesWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** The ask's signal for a bound in milliseconds: the runtime's own timer, or a test's clock (`app.locals["askDeadline"]`). */
type Deadline = (ms: number) => AbortSignal;
const realDeadline: Deadline = (ms) => AbortSignal.timeout(ms);

const askHref = (id: string): string => `/cases/ask?case=${encodeURIComponent(id)}`;

/** What the form is drawn with: offered, with what was typed, its problems and what a check said; or not offered, and why. */
type Offer =
  | { kind: "form"; typed: string; problems: Problem[]; beside: string | undefined; will: string[] | undefined }
  | { kind: "unread" }
  | { kind: "none" };

interface Over {
  status?: number;
  typed?: string;
  problems?: Problem[];
  will?: string[];
  /** A problem with the whole page, said in the error summary with no field to link to (slice GA1c: reviewed meanwhile). */
  alert?: string;
}

/** What a review did, said once on the conversation the reader is sent back to (the session's, never the address's: a link cannot
 * forge it; slice GA1c). */
type Reviewed = "accepted" | "rejected";

declare module "express-session" {
  interface SessionData {
    askReviewed?: { caseId: string; done: Reviewed };
  }
}

interface Extra {
  offer?: Offer;
  ended?: string;
  /** Whether the review forms are drawn on a pending proposal (slice GA1c). */
  review?: boolean;
  /** The error summary's items: a form's problems, or a problem with the whole page. */
  summary?: Problem[];
  banner?: string;
}

function render(res: Response, caseId: string, status: number, heading: string, view: AskView | { kind: string }, extra: Extra = {}): void {
  // A page with problems: its title says so first (the GOV.UK pattern).
  const failed = (extra.summary ?? []).length > 0;
  res.status(status).render("ask", {
    title: failed ? `${ASK_FORM_WORDS.errorPrefix} ${heading}` : heading,
    heading,
    page: "ask",
    words: ASK_WORDS,
    formWords: ASK_FORM_WORDS,
    reviewWords: REVIEW_WORDS,
    summary: [],
    caseHref: caseHref(caseId),
    askHref: askHref(caseId),
    view,
    ...extra,
  });
}

const unreadable = (res: Response, caseId: string, status = 502): void => render(res, caseId, status, ASK_WORDS.title, { kind: "unreadable" });
const ended = (res: Response, caseId: string): void => render(res, caseId, 401, ASK_WORDS.title, { kind: "ended" }, { ended: refusalWords(401, undefined, "") });
const cannot = (res: Response, caseId: string): void => render(res, caseId, 403, ASK_FORM_WORDS.cannot, { kind: "cannot" });
const notAsked = (res: Response, caseId: string): void => render(res, caseId, 502, ASK_FORM_WORDS.notAskedTitle, { kind: "not-asked" });
const checkFailed = (res: Response, caseId: string): void => render(res, caseId, 502, ASK_FORM_WORDS.checkFailedTitle, { kind: "check-failed" });
const deadlineReached = (res: Response, caseId: string): void => render(res, caseId, 504, ASK_FORM_WORDS.deadlineTitle, { kind: "deadline" });
const cannotReview = (res: Response, caseId: string): void => render(res, caseId, 403, REVIEW_WORDS.cannot, { kind: "cannot-review" });
const notReviewed = (res: Response, caseId: string): void => render(res, caseId, 502, REVIEW_WORDS.notMadeTitle, { kind: "not-reviewed" });

/** The Conduit, asked as the person; `undefined` when the page has already answered that it cannot ask it. */
async function conduitAs(req: Request, fail: () => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    fail();
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: ask: the person's access could not be prepared (502)");
    fail();
    return undefined;
  }
}

/** The page: the conversation (the case's gate) first, then the rights and the cases, each once, to know what to offer. */
async function drawPage(req: Request, res: Response, conduit: Conduit, caseId: string, over: Over = {}): Promise<void> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "questions") });
  if (reply === undefined) return unreadable(res, caseId);
  if (reply.status === 401) return ended(res, caseId);
  if (refused(reply)) return notFound(res);
  const view = reply.status === 200 ? askView(reply.json) : undefined;
  if (view === undefined) return unreadable(res, caseId);

  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended(res, caseId);
  const cases = await ask(conduit, { path: v1("investigations") });
  if (cases?.status === 401) return ended(res, caseId);
  const offered = rights?.status === 200 && cases?.status === 200 ? offers(rights.json, cases.json, caseId) : undefined;
  const may = offered?.ask;
  const problems = over.problems ?? [];
  // A post's problems are said on the form: a reader who is offered none (the routes would refuse them) is told they cannot ask.
  if (problems.length > 0 && may !== true) return cannot(res, caseId);
  const offer: Offer =
    may === undefined
      ? { kind: "unread" }
      : may
        ? { kind: "form", typed: over.typed ?? "", problems, beside: problems.length > 0 && problems[0]?.href !== undefined ? problems[0].text : undefined, will: over.will }
        : { kind: "none" };
  // What a review did, said once: taken from the session as the page is drawn (slice GA1c).
  const done = req.session.askReviewed;
  let banner: string | undefined;
  if (req.method === "GET" && done !== undefined && done.caseId === caseId) {
    banner = REVIEW_WORDS[done.done];
    delete req.session.askReviewed;
  }
  const summary = over.alert !== undefined ? [{ text: over.alert }] : problems;
  render(res, caseId, over.status ?? 200, ASK_WORDS.title, view, { offer, review: offered?.review === true, summary, banner });
}

/** A review of one proposal (slice GA1c): one call, then a `303` back to its answer, by position (never an id). */
async function reviewPost(req: Request, res: Response, caseId: string, fields: { action: "accept" | "reject"; candidate: string; answer: number }): Promise<void> {
  const conduit = await conduitAs(req, () => notReviewed(res, caseId));
  if (conduit === undefined) return;
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "questions", "candidates", fields.candidate, fields.action) });
  if (reply === undefined) return notReviewed(res, caseId);
  if (reply.status === 200) {
    req.session.askReviewed = { caseId, done: fields.action === "accept" ? "accepted" : "rejected" };
    return void res.redirect(303, `${askHref(caseId)}#answer-${fields.answer}`);
  }
  if (reply.status === 401) return ended(res, caseId);
  if (reply.status === 403) return cannotReview(res, caseId);
  // Another unit's candidate is the route's same 404 as a missing one, and the page's the same as a path nothing serves.
  if (reply.status === 404) return notFound(res);
  // Reviewed meanwhile: said in the page's words, and the conversation read again to show its state now.
  if (reply.status === 409) return drawPage(req, res, conduit, caseId, { status: 409, alert: REVIEW_WORDS.already });
  const words = conduitWords(reply.json);
  if (words !== undefined) return drawPage(req, res, conduit, caseId, { status: reply.status, alert: words });
  notReviewed(res, caseId);
}

/** A post the Conduit refused, said as the page says it; `false` when it is a fault with no words, which the caller says. */
async function saidRefusal(res: Response, reply: Reply, caseId: string, again: (over: Over) => Promise<void>, typed: string): Promise<boolean> {
  if (reply.status === 401) ended(res, caseId);
  else if (reply.status === 403) cannot(res, caseId);
  else if (reply.status === 404) notFound(res);
  else if (conduitWords(reply.json) !== undefined) await again({ status: reply.status, typed, problems: [{ text: conduitWords(reply.json) as string }] });
  else if (refused(reply)) await again({ status: 422, typed, problems: [{ text: ASK_FORM_WORDS.notAskedAsIs }] });
  else return false;
  return true;
}

async function askGet(req: Request, res: Response): Promise<void> {
  const wanted = req.query["case"];
  if (!plain(wanted)) return notFound(res);
  const conduit = await conduitAs(req, () => unreadable(res, wanted, 503));
  if (conduit === undefined) return;
  await drawPage(req, res, conduit, wanted);
}

async function askPost(req: Request, res: Response): Promise<void> {
  const wanted = req.query["case"];
  if (!plain(wanted)) return notFound(res);
  const reviewing = reviewFields(req.body);
  if (reviewing !== undefined) return plain(reviewing.candidate) ? reviewPost(req, res, wanted, reviewing) : notFound(res);
  const fields = askFields(req.body);
  // Not the question's form nor a review's: not there, and nothing is asked.
  if (fields === undefined) return notFound(res);
  const { question, action } = fields;
  const conduit = await conduitAs(req, () => (action === "ask" ? notAsked(res, wanted) : checkFailed(res, wanted)));
  if (conduit === undefined) return;
  const again = (over: Over): Promise<void> => drawPage(req, res, conduit, wanted, over);

  // What was typed is wrong: the page again, the problem said against the field, and nothing sent.
  const problems = questionProblems(question);
  if (problems.length > 0) return again({ status: 422, typed: question, problems });

  if (action === "check") {
    const reply = await ask(conduit, { method: "POST", path: v1("investigations", wanted, "questions", "will-read"), json: askBody(question) });
    if (reply === undefined) return checkFailed(res, wanted);
    if (reply.status === 200) {
      const will = willReadLines(reply.json);
      if (will === undefined) return checkFailed(res, wanted);
      return again({ typed: question, will });
    }
    if (!(await saidRefusal(res, reply, wanted, again, question))) checkFailed(res, wanted);
    return;
  }

  const deadline = (req.app.locals["askDeadline"] as Deadline | undefined) ?? realDeadline;
  let reply: Reply;
  try {
    reply = await conduit({ method: "POST", path: v1("investigations", wanted, "questions"), json: askBody(question), deadline: deadline(ASK_DEADLINE_MS) });
  } catch (error) {
    if (error instanceof ConduitDeadline) return deadlineReached(res, wanted);
    if (error instanceof ConduitUnreachable) return notAsked(res, wanted);
    throw error;
  }
  // Asked: the conversation has it. Nothing is read back on the post; the page it returns to reads the conversation.
  if (reply.status === 200) return void res.redirect(303, askHref(wanted));
  if (!(await saidRefusal(res, reply, wanted, again, question))) notAsked(res, wanted);
}

export const askPage: PageModule = {
  id: "ask-chat",
  path: "/cases/ask",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await askPost(req, res);
    else await askGet(req, res);
  },
};
