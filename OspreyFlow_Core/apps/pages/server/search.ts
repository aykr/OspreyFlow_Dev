/**
 * The case's search panel, read-only, a page of the GOV.UK tree (slice GG3a; ADR-152 decisions 1, 3, 4, 5, 6, 7 and 12; ADR-149;
 * FUNCTIONS row `search`, its first part; scenario SP; the owner's rulings of 26 November 2026):
 *
 *   GET  /cases/search?case=<id>                                            the search form, nothing searched yet
 *   GET  /cases/search?case=<id>&q=<words>[&group=][&dataset=…][&from-day=&from-month=&from-year=][&to-…][&page=]
 *                                                                           the form and one page of results
 *
 * Each date of the filter is a day, a month and a year (REQ-013, 0.7.5), joined into the one date the route was always sent
 * (`dateOf` in `views/searchWords.ts`). An address of the old form, `from=` and `to=`, is not read: nothing but this page's own form
 * and pager ever wrote one.
 *
 * The case is in the query, the form of the cases page's address (`/cases?case=<id>`): a page's path is a plain path (`pages.ts`).
 * The form is a `GET`, since a search changes nothing: the result can be linked and the back button works. This server half turns one
 * such request into **exactly one** `POST /v1/investigations/{id}/search` (the Conduit audits every search, so one search is one audit
 * row), through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's. A
 * `GET` needs no anti-forgery token (I17 covers requests that change state). A first visit, with no `q`, asks the Conduit nothing and
 * draws the same empty form whatever case is named, so it says nothing of whether the case is there.
 *
 * The Conduit authorises the search (rules 3 and 4): this page checks no level or right of its own, filters nothing after the answer
 * and counts nothing (decision 5). What the page answers:
 *  - the search refused for want of a right (the route's 403 `right_required`, which `require_right` gives before the case is looked
 *    for, so the same for any case named): the page says the right in words and to ask an administrator for it (a 403; REQ-044, 0.7.5);
 *  - the search refused for the person otherwise (a 403 or a 404: no level, another unit, no such case; any other 4xx but a 401 and a
 *    422): a 404 with the page of a path nothing serves, drawn from the same words and template (rule 3);
 *  - a `case` that is empty, repeated, a dot segment or holding a slash, or any other field given twice: the same 404, nothing asked;
 *  - the search refused for what was asked (a 422): the form again, with what was typed kept, and the refusal in an error summary
 *    (a 422), never as no results;
 *  - a 401: the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, or answering what the strict reader cannot read (`views/searchWords.ts`): the results could
 *    not be read (a 502), with no table and no part of one (rule 2).
 *
 * The panel is marked up as PL8's frame with scripts off: open, in its normal state, with no control, and the hooks PL8's attach
 * function reads (`packages/glass-shared/src/layout/panelFrameAttach.ts`). No frame is mounted: there is no script here. PL8 has no
 * `search` panel yet, so what a mounted frame would do with this one is open (scenario SP). The page is the
 * GOV.UK tree's alone. Its id is the `search` row's, whose route stays empty until the function is whole (suggestions are a later
 * slice's).
 *
 * **Adding a hit to the case's graph (slice GG2f1b).** After a search with results, the page reads the case list once
 * (`GET /v1/investigations`, the reader's level as GR1a's page reads it) and, for a reader at Editor or above, draws on each hit a plain
 * `POST` form to this same address with the anti-forgery token and the hit's own node (the record it is named by). The post is
 * `graphSeed.ts`'s. A level that cannot be read offers no form; the results are drawn as they are. A Viewer is offered none, and the
 * route's own gate refuses a hand-made post all the same.
 *
 * **How are these connected? (FE5, R97).** Each result has a Choose box, and a GET form of its own sends 2 to 25 of them to the case's
 * graph (a 303, nothing asked here) or draws the search again with the choice refused in words and kept (`searchConnect.ts`).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import { caseNameIn } from "./places.js";
import type { Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { SEED_WORDS, searchAddress, seedPost, seedSaid } from "./graphSeed.js";
import { caseGraphHref } from "./views/casesWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { NOTHING_CHOSEN, SEARCH_WORDS, datePartNames, formOf, readResponse, refusalErrors, requestBody, resultsView, rightRequired } from "./views/searchWords.js";
import type { Chosen, DateParts, Form, SearchView } from "./views/searchWords.js";
import { refusalWords } from "./views/studioWords.js";
import { CONNECT_FORM, CONNECT_WORDS, chooseId, connectKeep, connectOf } from "./searchConnect.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

function draw(res: Response, status: number, view: SearchView, form: Form, extra: Record<string, unknown> = {}): void {
  // FE5: a refused choice of How are these connected? is an error on the page as a refused search is.
  const refusedForm = view.kind === "refused" || extra["connectError"] !== undefined;
  const title = refusedForm ? SEARCH_WORDS.errorTitle : SEARCH_WORDS.title;
  // The governing prototype (6 December 2026): the words are searched from the frame's Search, so a refusal of what was asked (not of
  // the reader: those are other pages) keeps the case's bar, whose box holds the words and says why they were refused.
  res.status(status).render("search", { title, page: "search", words: SEARCH_WORDS, view, form, caseHref: caseGraphHref(form.caseId), whereHere: SEARCH_WORDS.whereHere, ...(refusedForm ? { keepCaseBar: true } : {}), ...extra });
}

/** One value of the query, given at most once: absent is empty; given twice (or not as text) is `undefined`. */
function once(value: unknown): string | undefined {
  if (value === undefined) return "";
  return typeof value === "string" ? value : undefined;
}

/** What the address asks for, or `undefined` when it is not an address of this page. */
function chosenOf(query: Request["query"]): Chosen | undefined {
  const q = once(query["q"]);
  const group = once(query["group"]);
  const from = dateIn(query, `from`);
  const to = dateIn(query, "to");
  const page = once(query["page"]);
  const dataset: unknown = query["dataset"] ?? [];
  const datasets: unknown[] = Array.isArray(dataset) ? (dataset as unknown[]) : [dataset];
  if (q === undefined || group === undefined || from === undefined || to === undefined || page === undefined) return undefined;
  if (!datasets.every((each): each is string => typeof each === "string")) return undefined;
  return { q, group, datasets, from, to, page };
}

/** A date of the filter as the address gives it (REQ-013): its day, month and year, each given at most once; `undefined` otherwise. */
function dateIn(query: Request["query"], end: "from" | "to"): DateParts | undefined {
  const names = datePartNames(end);
  const day = once(query[names.day]);
  const month = once(query[names.month]);
  const year = once(query[names.year]);
  return day === undefined || month === undefined || year === undefined ? undefined : { day, month, year };
}

async function searchGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  // A case named once, as a plain value, as the cases page reads it (`cases.ts`): `.`, `..` and a value holding a slash are refused,
  // since the Conduit's server decodes `%2F` before its router sees the path, so either could ask another route than this case's.
  if (typeof caseId !== "string" || caseId === "" || caseId === "." || caseId === ".." || caseId.includes("/")) return notFound(res);
  const chosen = chosenOf(req.query);
  if (chosen === undefined) return notFound(res);
  // FE5 (R97): How are these connected? 2 to 25 chosen go to the case's graph with nothing asked here; any other number is said below.
  const connect = connectOf(req.query, caseId);
  if (connect.kind === "notText") return notFound(res);
  if (connect.kind === "go") return void res.redirect(303, connect.href);
  // No words yet: nothing is searched and nothing is asked.
  if (req.query["q"] === undefined) return draw(res, 200, { kind: "form" }, formOf(caseId, NOTHING_CHOSEN));

  const kept = (): Form => formOf(caseId, chosen);
  const unreadable = (status = 502): void => draw(res, status, { kind: "unreadable" }, kept());
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let reply: Reply;
  try {
    const conduit = await conduitFor(settings.forward, auth, settings.log);
    // The one search of this request.
    reply = await conduit({ method: "POST", path: v1("investigations", caseId, "search"), json: requestBody(chosen) });
  } catch (error) {
    // The provider would not renew the token and the session is ended: the app answers with the sign-in redirect (`app.ts`).
    if (error instanceof SessionEnded) throw error;
    if (!(error instanceof ConduitUnreachable)) settings.log("pages: search: the person's access could not be prepared (502)");
    return unreadable();
  }

  if (reply.status === 401) return draw(res, 401, { kind: "ended" }, kept(), { ended: refusalWords(401, undefined, "") });
  if (reply.status === 422) {
    const errors = refusalErrors(reply.json);
    return draw(res, 422, { kind: "refused", errors }, formOf(caseId, chosen, undefined, errors));
  }
  // REQ-044: the want of a right, said; the route checks it before the case, so it tells nothing of the case (rule 3).
  const right = reply.status === 403 ? rightRequired(reply.json) : undefined;
  if (right !== undefined) return draw(res, 403, { kind: "needsRight", happened: SEARCH_WORDS.needsRight(right), todo: SEARCH_WORDS.askForRight(right) }, kept());
  if (reply.status >= 400 && reply.status < 500) return notFound(res);
  const response = reply.status === 200 ? readResponse(reply.json) : undefined;
  if (response === undefined) return unreadable();
  const view = resultsView(caseId, chosen, response);
  // GG2f1b: the reader's level on the case, once, only when there is a hit to offer: Editor or above is offered the add on each.
  const listed = view.rows.length > 0 ? await levelOf(req, settings, caseId) : undefined;
  const mayAdd = listed !== undefined && listed.level !== "viewer";
  const address = searchAddress(req);
  // REQ-028: what an add from this search's hits did, said once, by the name this answer gives the hit; any other page drops it.
  const added = req.session.searchSaid;
  const said = added !== undefined && added.address === address ? seedSaid(added, caseId, view.rows) : undefined;
  if (added !== undefined) delete req.session.searchSaid;
  // The case's name for "Where you are", from the case list read for the level (no read of its own for it: the frame review's S2).
  // FE5: each result's Choose box and How are these connected?, the search's fields kept on the form; a refused choice said and kept.
  const wrong = connect.kind === "wrong";
  const connectView = { form: CONNECT_FORM, errorId: `${CONNECT_FORM}-error`, keep: connectKeep(caseId, chosen), chosen: wrong ? connect.kept : [], words: CONNECT_WORDS };
  const connectError = wrong ? { text: CONNECT_WORDS.error, href: `#${chooseId(1)}` } : undefined;
  draw(res, wrong ? 422 : 200, { ...view, add: mayAdd ? { action: address } : undefined }, formOf(caseId, chosen, response), { seed: SEED_WORDS, seedSaid: said, connect: connectView, ...(connectError ? { connectError } : {}), ...(listed?.caseName ? { caseName: listed.caseName } : {}) });
}

/** The reader's level on the case from the case list (`GET /v1/investigations`), or "viewer" when it cannot be read: no add is offered. */
/** The reader's level on the case, from their own case list, and the case's name there (for the frame's "Where you are"). */
async function levelOf(req: Request, settings: Settings, caseId: string): Promise<{ level: string; caseName: string | null }> {
  const none = { level: "viewer", caseName: null };
  const auth = req.session.auth;
  if (!auth || !settings.forward) return none;
  try {
    const conduit = await conduitFor(settings.forward, auth, settings.log);
    const reply = await conduit({ path: v1("investigations") });
    if (reply.status !== 200 || !Array.isArray(reply.json)) return none;
    const row = (reply.json as unknown[]).find((r) => typeof r === "object" && r !== null && (r as { id?: unknown }).id === caseId) as { level?: unknown } | undefined;
    const level = row?.level === "editor" || row?.level === "author" ? row.level : "viewer";
    return { level, caseName: caseNameIn(reply.json, caseId) };
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return none;
  }
}

async function searchPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (typeof caseId !== "string" || caseId === "" || caseId === "." || caseId === ".." || caseId.includes("/")) return notFound(res);
  if (chosenOf(req.query) === undefined) return notFound(res);
  await seedPost(req, res, caseId);
}

export const caseSearchPage: PageModule = {
  id: "search",
  path: "/cases/search",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await searchPost(req, res);
    else await searchGet(req, res);
  },
};
