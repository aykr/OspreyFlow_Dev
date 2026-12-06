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
 *  - the conversation's read refused (any 4xx but a 401: no level, another unit and no such case are the route's one 404): the same 404
 *    page, with none of the Conduit's words, and nothing more is asked; its 403 for want of the right to investigate names that right
 *    (0.7.5 slice A2, below);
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
 * **A saved view's own conversation** (slice GA1d; ADR-144 decision 4: a question asked in a view reads that view's documents alone,
 * "and the conversation is kept with it"). `GET /cases/ask?case=<id>&view=<id>`, reached by *Ask about this view* on each row of the
 * case's saved views (slice GR1d), is the same page for that view: the conversation is read with `GET .../questions?view_id=<id>`, never
 * the case's own; then one `GET .../views` (the list the case's page reads, never the heavy `GET .../views/{view_id}`) for the view's name,
 * the page's heading, and whether it is shared, said when it is not as the workspace says it; then the rights and the cases, as above.
 * Each post sends the view's id too: an ask's and a check's body (`view_id`), a review's query (`?view_id=`); each `303`s back to the
 * view's page. The forms have no address of their own, so they post to the view's page as they do to the case's. A view the reader may
 * not see (another's private view, another case's, none at all) is the route's one 404, and so the page of a path nothing serves, on the
 * read and on every post; so is a view deleted between the conversation's read and the list's (it is not in the list), never a page
 * drawn from the earlier read; a `view` that is not a plain value named once, or longer than the routes take (64 characters), is the same
 * page and nothing is asked. The view's id is in no words: only in the page's own address.
 *
 * **An answer's actions** (slice GA1e; v0.6.0 #5 and ADR-145 Amendment 17 as the workspace built them). Under each answer of the case's own
 * conversation whose markers stand for any item, *Show all on graph* (to a reader holding `investigate` at Editor or Author) and *Save as a
 * view* (to any reader holding `investigate`), each a form posting to the page's own address with `answer_id` alone, the answer's own id:
 *
 *   POST /cases/ask?case=<id>    `action` `show`, `answer_id`: the conversation read again (`GET .../questions`, once), the answer found
 *                                in it and its items worked out by the shared package's `answerIds`, then one `POST .../working-set/
 *                                add-by-ids` of exactly those `node_ids` and `link_ids`, and a `303` to the live graph,
 *                                `/cases/graph?case=<id>&answer=<id>`, whose banner (held in the session, so a link cannot forge it) says
 *                                how many are on the graph and, when the route counts any it could not show, how many, never which. Past
 *                                the cap (the route's `409 limit_exceeded`): the cap's sentence, nothing added, and three choices, *Save as
 *                                a view* first (the way to keep them all, rule 2), *Save a smaller view…* and the way back. The route's 403
 *                                (a Viewer's) is said in the add-by-list page's words.
 *   POST /cases/ask?case=<id>    `action` `save`, `answer_id`, `name`: the same read, then one `POST .../views` of exactly the name (its
 *                                spaces at either end taken off) and the answer's `node_ids`, and a `303` to `#answer-<n>`, where "Saved as a
 *                                view: <name>." is said once, with a link to the view's page. A name empty or over 200 characters, and an
 *                                answer of more than 10,000 nodes, are refused on the page with nothing sent, never cut (rule 2).
 *
 * **A marker chosen** (0.7.5 slice A3; REQ-004, REQ-025, REQ-028, REQ-032, REQ-070). Where *Show all on graph* is offered, each marker of
 * an answer (a graph fact, a record the search found) is a link:
 *
 *   GET  /cases/ask?case=<id>&answer=<id>&marker=<g1|s1…>   the page, with what that marker stands for drawn at its answer, what *Show on
 *                                the graph* would change, that button and *Close*; nothing is written. A marker not in the reader's
 *                                answer, standing for no item, in a saved view, for a reader not offered *Show all on graph*, or either
 *                                value named badly or alone: the page of a path nothing serves
 *   POST /cases/ask?case=<id>    `action` `show`, `answer_id`, `marker`: as *Show all on graph*, but with that marker's items alone, and
 *                                a `303` to the live graph with no answer named, whose message names the marker and how many were put
 *
 * **A refusal for want of a right** (0.7.5 slice A2; REQ-044): a 403 `right_required` from any of these calls is a 403 page naming the
 * right in words and saying to ask an administrator, never the page of a path nothing serves; the routes check the right before the case's
 * gate, so it reveals nothing of the case. Every other refusal is as above.
 *
 * No node's or link's id is ever on the page, so none can be forged into a write (rule 7). An answer not in this reader's conversation (one
 * the route leaves out for them included), one with no item, an id that is not a plain value named once, and a post naming a saved view (the
 * same actions inside a view are a later part) are the page of a path nothing serves, with nothing written. No answer from a write is a 502
 * that says it may or may not have been done and where to look first.
 *
 * It is the GOV.UK tree's alone for now, answers GET and POST alone, and has no script. Its id is the `ask-chat` row's, whose route stays
 * empty until the function is whole (the actions inside a saved view's conversation are a later part's).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain, refused } from "./cases.js";
import { ConduitDeadline, ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { ACTION_WORDS, ASK_DEADLINE_MS, answerName, ASK_FORM_WORDS, ASK_WORDS, MARKER_CODE, MARKER_WORDS, MAX_VIEW_ID, MAX_VIEW_NODES, REVIEW_WORDS, RIGHT_WORDS, VIEW_WORDS, actionFields, answerNamed, askBody, askFields, askView, conduitWords, markerNamed, needsRightWords, notShownOf, offers, questionProblems, reviewFields, rightRequired, viewNameProblem, willReadLines } from "./views/askWords.js";
import type { ActionKind, AskView, Problem, RefusedFor } from "./views/askWords.js";
import { capOf } from "./views/batchWords.js";
import { savedViewOf, viewNamed } from "./views/caseViewsWords.js";
import { caseGraphHref, caseHref } from "./views/casesWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** The ask's signal for a bound in milliseconds: the runtime's own timer, or a test's clock (`app.locals["askDeadline"]`). */
type Deadline = (ms: number) => AbortSignal;
const realDeadline: Deadline = (ms) => AbortSignal.timeout(ms);

/** Where the page is: the case, and the saved view whose conversation it is (slice GA1d), or none for the case's own. */
interface At {
  caseId: string;
  viewId: string | undefined;
  /** A marker chosen in an answer (slice A3): the answer's own id and the marker's place in it, from the address of a read alone. */
  marker?: { answerId: string; code: string };
}

const askHref = (at: At): string =>
  `/cases/ask?case=${encodeURIComponent(at.caseId)}${at.viewId === undefined ? "" : `&view=${encodeURIComponent(at.viewId)}`}`;
/** A call's query: the view's id in a view (slice GA1d), nothing on the case's own page. */
const inView = (at: At): { query?: { view_id: string } } => (at.viewId === undefined ? {} : { query: { view_id: at.viewId } });

/** What the form is drawn with: offered, with what was typed, its problems and what a check said; or not offered, and why. */
type Offer =
  | { kind: "form"; typed: string; problems: Problem[]; beside: string | undefined; will: string[] | undefined }
  | { kind: "unread" }
  /** Not offered, and what it needs (slice A2, REQ-044): the right, the level, or both. */
  | { kind: "none"; needs: string[] };

interface Over {
  status?: number;
  typed?: string;
  problems?: Problem[];
  will?: string[];
  /** A problem with the whole page, said in the error summary with no field to link to (slice GA1c: reviewed meanwhile). */
  alert?: string;
  /** A view's name refused on the page (slice GA1e): the answer's position, what was typed, and why. */
  saving?: { at: number; typed: string; problem: string };
}

/** What a review did, said once on the conversation the reader is sent back to (the session's, never the address's: a link cannot
 * forge it; slice GA1c). */
type Reviewed = "accepted" | "rejected";

declare module "express-session" {
  interface SessionData {
    /** `viewId`: the saved view the review was made in (slice GA1d), so it is said on that view's page and no other. */
    askReviewed?: { caseId: string; viewId?: string; done: Reviewed };
    /** A view saved from an answer (slice GA1e), said once on the case's conversation: the sentence, and the view's page. */
    askSaved?: { caseId: string; says: string; href: string };
    /** An answer's items put on the case's graph (slice GA1e), said once on the live graph's page (`liveGraph.ts`). */
    answerShown?: { caseId: string; says: string };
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
  /** A saved view's page (slice GA1d): what the model reads, and the private sentence when the view is not shared. */
  inView?: { readsOnly: string; privateView: string | undefined };
  /** Which of an answer's actions are offered (slice GA1e): on the case's own conversation alone. */
  actions?: { show: boolean; save: boolean };
  /** A view's name refused on the page, kept in its field (slice GA1e). */
  saving?: { at: number; typed: string; problem: string };
  /** A view just saved, said once (slice GA1e). */
  saved?: { says: string; href: string };
  /** A marker chosen (slice A3): its answer's position and id, its place, its label and what it stands for. While it is open every form
   * posts to the page's own address without it (`formAction`), so any other action closes it (REQ-032). */
  marker?: { at: number; answerId: string; code: string; label: string; says: string };
  formAction?: string;
  /** "Back to the case": About this case unless said otherwise (the graph, on a refusal for want of a right). */
  caseHref?: string;
}

function render(res: Response, at: At, status: number, heading: string, view: AskView | { kind: string }, extra: Extra = {}): void {
  // A page with problems: its title says so first (the GOV.UK pattern).
  const failed = (extra.summary ?? []).length > 0;
  // In a saved view (slice GA1d) the page's own sentences say the view, not the case.
  const viewed = at.viewId !== undefined;
  res.status(status).render("ask", {
    title: failed ? `${ASK_FORM_WORDS.errorPrefix} ${heading}` : heading,
    heading,
    page: "ask",
    words: viewed ? { ...ASK_WORDS, lede: VIEW_WORDS.lede, noQuestions: VIEW_WORDS.noQuestions, unreadable: VIEW_WORDS.unreadable } : ASK_WORDS,
    formWords: viewed ? { ...ASK_FORM_WORDS, about: VIEW_WORDS.about, howItReads: VIEW_WORDS.howItReads, toConversation: VIEW_WORDS.toConversation, notAsked: VIEW_WORDS.notAsked } : ASK_FORM_WORDS,
    reviewWords: viewed ? { ...REVIEW_WORDS, notMade: VIEW_WORDS.notMade } : REVIEW_WORDS,
    actionWords: ACTION_WORDS,
    markerWords: MARKER_WORDS,
    summary: [],
    caseHref: caseHref(at.caseId),
    askHref: askHref(at),
    view,
    ...extra,
  });
}

const unreadable = (res: Response, at: At, status = 502): void => render(res, at, status, ASK_WORDS.title, { kind: "unreadable" });
const ended = (res: Response, at: At): void => render(res, at, 401, ASK_WORDS.title, { kind: "ended" }, { ended: refusalWords(401, undefined, "") });
const cannot = (res: Response, at: At): void => render(res, at, 403, ASK_FORM_WORDS.cannot, { kind: "cannot" });
const notAsked = (res: Response, at: At): void => render(res, at, 502, ASK_FORM_WORDS.notAskedTitle, { kind: "not-asked" });
const checkFailed = (res: Response, at: At): void => render(res, at, 502, ASK_FORM_WORDS.checkFailedTitle, { kind: "check-failed" });
const deadlineReached = (res: Response, at: At): void => render(res, at, 504, ASK_FORM_WORDS.deadlineTitle, { kind: "deadline" });
const cannotReview = (res: Response, at: At): void => render(res, at, 403, REVIEW_WORDS.cannot, { kind: "cannot-review" });
const notReviewed = (res: Response, at: At): void => render(res, at, 502, REVIEW_WORDS.notMadeTitle, { kind: "not-reviewed" });
// Slice GA1e: what an answer's two writes say when they are not done.
const liveHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;
const notAdded = (res: Response, at: At): void => render(res, at, 502, ACTION_WORDS.notAddedTitle, { kind: "not-added", toGraph: liveHref(at.caseId) } as { kind: string });
const notSaved = (res: Response, at: At): void => render(res, at, 502, ACTION_WORDS.notSavedTitle, { kind: "not-saved" });
const cannotAdd = (res: Response, at: At): void => render(res, at, 403, ACTION_WORDS.cannotAddTitle, { kind: "cannot-add" });
const cannotSave = (res: Response, at: At): void => render(res, at, 403, ACTION_WORDS.cannotSaveTitle, { kind: "cannot-save" });
/** A refusal for want of a right (slice A2; REQ-044): the right by its name and who gives it, never "Page not found". The routes check the
 * right before the case's gate, so this says nothing of whether the case exists. */
const needsRight = (res: Response, at: At, refused: RefusedFor, right: string): void =>
  // "Back to the case" opens the case's graph: About this case needs the right to investigate, often the one wanted here (the R54
  // fixes' review, N3).
  render(res, at, 403, RIGHT_WORDS[refused].title, { kind: "needs-right", ...needsRightWords(right, refused) } as { kind: string }, { caseHref: caseGraphHref(at.caseId) });
/** The right a reply's 403 names, in words, or `undefined`. */
const rightOf = (reply: Reply): string | undefined => (reply.status === 403 ? rightRequired(reply.json) : undefined);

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

/** The page: the conversation (the case's gate, and in a view the view's) first; in a view, the views' list for its name (slice GA1d);
 * then the rights and the cases, each once, to know what to offer. */
async function drawPage(req: Request, res: Response, conduit: Conduit, at: At, over: Over = {}): Promise<void> {
  const { caseId } = at;
  const reply = await ask(conduit, { path: v1("investigations", caseId, "questions"), ...inView(at) });
  if (reply === undefined) return unreadable(res, at);
  if (reply.status === 401) return ended(res, at);
  // Slice A2: a 403 for want of a right says the right; every other refusal is the page of a path nothing serves (rule 3).
  const readRight = rightOf(reply);
  if (readRight !== undefined) return needsRight(res, at, "read", readRight);
  if (refused(reply)) return notFound(res);
  const view = reply.status === 200 ? askView(reply.json) : undefined;
  if (view === undefined) return unreadable(res, at);

  // A saved view's name and whether it is shared: from the list the case's page reads. A view not in it (deleted since the
  // conversation was read, or never the reader's to see) is the page of a path nothing serves, never one drawn from the earlier read.
  let named: { name: string; shared: boolean } | undefined;
  if (at.viewId !== undefined) {
    const listed = await ask(conduit, { path: v1("investigations", caseId, "views") });
    if (listed === undefined) return unreadable(res, at);
    if (listed.status === 401) return ended(res, at);
    if (refused(listed)) return notFound(res);
    const found = listed.status === 200 ? viewNamed(caseId, listed.json, at.viewId) : undefined;
    if (found === undefined) return unreadable(res, at);
    if (found === null) return notFound(res);
    named = found;
  }

  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended(res, at);
  const cases = await ask(conduit, { path: v1("investigations") });
  if (cases?.status === 401) return ended(res, at);
  const offered = rights?.status === 200 && cases?.status === 200 ? offers(rights.json, cases.json, caseId) : undefined;
  const may = offered?.ask;
  const problems = over.problems ?? [];
  // A post's problems are said on the form: a reader who is offered none (the routes would refuse them) is told they cannot ask.
  if (problems.length > 0 && may !== true) return cannot(res, at);
  const offer: Offer =
    may === undefined
      ? { kind: "unread" }
      : may
        ? { kind: "form", typed: over.typed ?? "", problems, beside: problems.length > 0 && problems[0]?.href !== undefined ? problems[0].text : undefined, will: over.will }
        : { kind: "none", needs: offered?.askNeeds ?? [] };
  // What a review did, said once: taken from the session as the page is drawn (slice GA1c), on the page it was made on alone.
  const done = req.session.askReviewed;
  let banner: string | undefined;
  if (req.method === "GET" && done !== undefined && done.caseId === caseId && done.viewId === at.viewId) {
    banner = REVIEW_WORDS[done.done];
    delete req.session.askReviewed;
  }
  // A view saved from an answer (slice GA1e), said once, on the case's own conversation.
  const kept = req.session.askSaved;
  let saved: Extra["saved"];
  if (req.method === "GET" && at.viewId === undefined && kept !== undefined && kept.caseId === caseId) {
    saved = { says: kept.says, href: kept.href };
    delete req.session.askSaved;
  }
  const saving = over.saving;
  const summary = over.alert !== undefined ? [{ text: over.alert }] : saving !== undefined ? [{ href: `#view-name-${saving.at}`, text: saving.problem }] : problems;
  const inViewWords = named === undefined ? undefined : { readsOnly: VIEW_WORDS.readsOnly(named.name), privateView: named.shared ? undefined : VIEW_WORDS.privateView };
  // An answer's actions are offered on the case's own conversation alone (slice GA1e): in a saved view they are a later part.
  const actions = at.viewId === undefined && offered !== undefined ? { show: offered.show, save: offered.save } : undefined;
  // A marker chosen (slice A3), on a read alone: found in the conversation just read, by the answer's id and the marker's place. One not in
  // this reader's answer, standing for no item, or that this reader may not put on the graph (its link is not drawn for them) is not there.
  let marker: Extra["marker"];
  if (req.method === "GET" && at.marker !== undefined) {
    const found = markerNamed(reply.json, at.marker.answerId, at.marker.code);
    if (!found || actions?.show !== true) return notFound(res);
    marker = { at: found.at, answerId: at.marker.answerId, code: at.marker.code, label: found.label, says: found.says };
  }
  render(res, at, over.status ?? 200, named?.name ?? ASK_WORDS.title, view, { offer, review: offered?.review === true, summary, banner, ...(inViewWords ? { inView: inViewWords } : {}), ...(actions ? { actions } : {}), ...(saving ? { saving } : {}), ...(saved ? { saved } : {}), ...(marker ? { marker, formAction: askHref(at) } : {}) });
}

/** A review of one proposal (slice GA1c): one call, then a `303` back to its answer, by position (never an id). In a view, the view's
 * id is the call's query (slice GA1d). */
async function reviewPost(req: Request, res: Response, at: At, fields: { action: "accept" | "reject"; candidate: string; answer: number }): Promise<void> {
  const conduit = await conduitAs(req, () => notReviewed(res, at));
  if (conduit === undefined) return;
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", at.caseId, "questions", "candidates", fields.candidate, fields.action), ...inView(at) });
  if (reply === undefined) return notReviewed(res, at);
  if (reply.status === 200) {
    req.session.askReviewed = { caseId: at.caseId, ...(at.viewId === undefined ? {} : { viewId: at.viewId }), done: fields.action === "accept" ? "accepted" : "rejected" };
    return void res.redirect(303, `${askHref(at)}#answer-${fields.answer}`);
  }
  if (reply.status === 401) return ended(res, at);
  const reviewRight = rightOf(reply);
  if (reviewRight !== undefined) return needsRight(res, at, "review", reviewRight);
  if (reply.status === 403) return cannotReview(res, at);
  // Another unit's candidate is the route's same 404 as a missing one, and the page's the same as a path nothing serves; so is a view the
  // reader may not see, and a view's proposal reviewed without that view named (slice GA1d).
  if (reply.status === 404) return notFound(res);
  // Reviewed meanwhile: said in the page's words, and the conversation read again to show its state now.
  if (reply.status === 409) return drawPage(req, res, conduit, at, { status: 409, alert: REVIEW_WORDS.already });
  const words = conduitWords(reply.json);
  if (words !== undefined) return drawPage(req, res, conduit, at, { status: reply.status, alert: words });
  notReviewed(res, at);
}

/**
 * One of an answer's two actions (slice GA1e): the conversation read again, the answer found in it by its id and its items worked out by
 * the shared package, then one write, built here field by field. Never an id from the form but the answer's own.
 */
async function actionPost(req: Request, res: Response, at: At, fields: { action: ActionKind; answerId: string; name?: string; marker?: string }): Promise<void> {
  const failed = (): void => (fields.action === "show" ? notAdded(res, at) : notSaved(res, at));
  const conduit = await conduitAs(req, failed);
  if (conduit === undefined) return;
  const { caseId } = at;
  const read = await ask(conduit, { path: v1("investigations", caseId, "questions") });
  if (read === undefined) return unreadable(res, at);
  if (read.status === 401) return ended(res, at);
  const readRight = rightOf(read);
  if (readRight !== undefined) return needsRight(res, at, "read", readRight);
  if (refused(read)) return notFound(res);
  const found = read.status === 200 ? answerNamed(read.json, fields.answerId) : undefined;
  if (found === undefined) return unreadable(res, at);
  // Not in this reader's conversation (one the route leaves out for them, another case's, none at all), or an answer with no item:
  // not there, and nothing is written.
  if (found === null || found.ids.nodeIds.length + found.ids.linkIds.length === 0) return notFound(res);
  // Slice A3: one marker's items alone, worked out from the same read; a marker not in the answer, or standing for no item, is not there.
  const chosen = fields.marker === undefined ? undefined : markerNamed(read.json, fields.answerId, fields.marker);
  if (fields.marker !== undefined && !chosen) return notFound(res);
  const { nodeIds, linkIds } = chosen ? chosen.ids : found.ids;

  if (fields.action === "show") {
    const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "working-set", "add-by-ids"), json: { node_ids: nodeIds, link_ids: linkIds } });
    if (reply === undefined || reply.status >= 500) return notAdded(res, at);
    if (reply.status === 401) return ended(res, at);
    const notShown = reply.status === 200 ? notShownOf(reply.json) : undefined;
    if (notShown !== undefined) {
      const put = nodeIds.length + linkIds.length - notShown;
      // REQ-025: a marker's message names the marker and what it stands for, then how many items were put on the graph.
      const said = chosen ? MARKER_WORDS.put(chosen.link, put) : ACTION_WORDS.put(put);
      req.session.answerShown = { caseId, says: notShown === 0 ? said : `${said} ${ACTION_WORDS.notShown(notShown)}` };
      // A marker's items are not the answer's: the live graph's module selects an answer's items by `answer=`, so a marker's lands with
      // none named, and its message says what changed.
      return void res.redirect(303, chosen ? liveHref(caseId) : `${liveHref(caseId)}&answer=${encodeURIComponent(fields.answerId)}`);
    }
    if (reply.status === 200) return notAdded(res, at);
    // Past the working set's cap: nothing added, and the three choices, *Save as a view* first (rule 2).
    const cap = reply.status === 409 ? capOf(reply.json) : undefined;
    if (cap !== undefined) {
      const save = nodeIds.length > 0 ? { id: fields.answerId, at: found.at, name: answerName(found.question), forQuestion: ACTION_WORDS.forQuestion(found.question) } : undefined;
      return render(res, at, 409, ACTION_WORDS.capTitle, { kind: "cap", says: cap, save, saveSmaller: `/cases?case=${encodeURIComponent(caseId)}#saved-views` } as { kind: string });
    }
    const showRight = rightOf(reply);
    if (showRight !== undefined) return needsRight(res, at, "show", showRight);
    if (reply.status === 403) return cannotAdd(res, at);
    if (reply.status === 404) return notFound(res);
    return drawPage(req, res, conduit, at, { status: 422, alert: ACTION_WORDS.notAddedAsIs });
  }

  const typed = fields.name ?? "";
  const problem = viewNameProblem(typed);
  if (problem !== undefined) return drawPage(req, res, conduit, at, { status: 422, saving: { at: found.at, typed, problem } });
  if (nodeIds.length === 0) return notFound(res);
  // More than a view holds: refused here with the figure, and nothing sent (never the first 10,000).
  if (nodeIds.length > MAX_VIEW_NODES) return drawPage(req, res, conduit, at, { status: 422, alert: ACTION_WORDS.tooManyToSave(nodeIds.length) });
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "views"), json: { name: typed.trim(), node_ids: nodeIds } });
  if (reply === undefined || reply.status >= 500) return notSaved(res, at);
  if (reply.status === 401) return ended(res, at);
  const view = reply.status === 201 || reply.status === 200 ? savedViewOf(caseId, reply.json) : undefined;
  if (view !== undefined) {
    req.session.askSaved = { caseId, says: ACTION_WORDS.saved(view.name), href: view.href };
    return void res.redirect(303, `${askHref(at)}#answer-${found.at}`);
  }
  if (reply.status === 201 || reply.status === 200) return notSaved(res, at);
  const saveRight = rightOf(reply);
  if (saveRight !== undefined) return needsRight(res, at, "save", saveRight);
  if (reply.status === 403) return cannotSave(res, at);
  if (reply.status === 404) return notFound(res);
  drawPage(req, res, conduit, at, { status: 422, alert: ACTION_WORDS.notSavedAsIs });
}

/** A post the Conduit refused, said as the page says it; `false` when it is a fault with no words, which the caller says. */
async function saidRefusal(res: Response, reply: Reply, at: At, again: (over: Over) => Promise<void>, typed: string): Promise<boolean> {
  if (reply.status === 401) ended(res, at);
  else if (rightOf(reply) !== undefined) needsRight(res, at, "ask", rightOf(reply) as string);
  else if (reply.status === 403) cannot(res, at);
  else if (reply.status === 404) notFound(res);
  else if (conduitWords(reply.json) !== undefined) await again({ status: reply.status, typed, problems: [{ text: conduitWords(reply.json) as string }] });
  else if (refused(reply)) await again({ status: 422, typed, problems: [{ text: ASK_FORM_WORDS.notAskedAsIs }] });
  else return false;
  return true;
}

/** Where the address says the page is: the case, and the view when one is named (slice GA1d); `undefined` for an address that names
 * either as anything but a plain value named once, or a view by an id longer than the routes take, which is no page's. */
function atOf(req: Request): At | undefined {
  const wanted = req.query["case"];
  if (!plain(wanted)) return undefined;
  const view = req.query["view"];
  // Slice A3: a marker chosen, named by its answer and its place, both once, on the case's own conversation alone (the answer's actions,
  // a marker's among them, are not offered in a saved view's). One without the other, or either named badly, is no page's.
  const answer = req.query["answer"];
  const marker = req.query["marker"];
  if (answer !== undefined || marker !== undefined) {
    if (view !== undefined || !plain(answer) || typeof marker !== "string" || !MARKER_CODE.test(marker)) return undefined;
    return { caseId: wanted, viewId: undefined, marker: { answerId: answer, code: marker } };
  }
  if (view === undefined) return { caseId: wanted, viewId: undefined };
  if (!plain(view) || [...view].length > MAX_VIEW_ID) return undefined;
  return { caseId: wanted, viewId: view };
}

async function askGet(req: Request, res: Response): Promise<void> {
  const at = atOf(req);
  if (at === undefined) return notFound(res);
  const conduit = await conduitAs(req, () => unreadable(res, at, 503));
  if (conduit === undefined) return;
  await drawPage(req, res, conduit, at);
}

async function askPost(req: Request, res: Response): Promise<void> {
  const at = atOf(req);
  if (at === undefined) return notFound(res);
  const reviewing = reviewFields(req.body);
  if (reviewing !== undefined) return plain(reviewing.candidate) ? reviewPost(req, res, at, reviewing) : notFound(res);
  // An answer's actions (slice GA1e), on the case's own conversation alone.
  const acting = actionFields(req.body);
  if (acting !== undefined) return at.viewId === undefined && plain(acting.answerId) ? actionPost(req, res, at, acting) : notFound(res);
  const fields = askFields(req.body);
  // Not the question's form nor a review's: not there, and nothing is asked.
  if (fields === undefined) return notFound(res);
  const { question, action, back } = fields;
  const conduit = await conduitAs(req, () => (action === "ask" ? notAsked(res, at) : checkFailed(res, at)));
  if (conduit === undefined) return;
  const again = (over: Over): Promise<void> => drawPage(req, res, conduit, at, over);

  // What was typed is wrong: the page again, the problem said against the field, and nothing sent.
  const problems = questionProblems(question);
  if (problems.length > 0) return again({ status: 422, typed: question, problems });

  const { caseId, viewId } = at;
  if (action === "check") {
    const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "questions", "will-read"), json: askBody(question, viewId, back) });
    if (reply === undefined) return checkFailed(res, at);
    if (reply.status === 200) {
      const will = willReadLines(reply.json);
      if (will === undefined) return checkFailed(res, at);
      return again({ typed: question, will });
    }
    if (!(await saidRefusal(res, reply, at, again, question))) checkFailed(res, at);
    return;
  }

  const deadline = (req.app.locals["askDeadline"] as Deadline | undefined) ?? realDeadline;
  let reply: Reply;
  try {
    reply = await conduit({ method: "POST", path: v1("investigations", caseId, "questions"), json: askBody(question, viewId, back), deadline: deadline(ASK_DEADLINE_MS) });
  } catch (error) {
    if (error instanceof ConduitDeadline) return deadlineReached(res, at);
    if (error instanceof ConduitUnreachable) return notAsked(res, at);
    throw error;
  }
  // Asked: the conversation has it (the view's, in a view). Nothing is read back on the post; the page it returns to reads it.
  // Batch 8 (R50 B): asked beside the graph, the page it returns to is the graph, with Ask open there (the case's own conversation only).
  // PV-ASK: no `#graph-ask`: a page opened at a fragment runs no `autofocus`, and the question takes focus there (`graph-ask.njk`).
  if (reply.status === 200) return void res.redirect(303, back === "graph" && viewId === undefined ? `/cases/graph?case=${encodeURIComponent(caseId)}&ask=open` : askHref(at));
  if (!(await saidRefusal(res, reply, at, again, question))) notAsked(res, at);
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
