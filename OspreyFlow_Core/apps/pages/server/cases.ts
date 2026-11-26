/**
 * The reader's cases and one case's page with its brief and its saved views, a page of the GOV.UK tree (slices GR1a and GR1d; ADR-152
 * decisions 1, 4, 5, 6, 7 and 12; ADR-144; FUNCTIONS row `cases-and-views`, its first two parts; scenario CS):
 *
 *   GET  /cases                          the cases the reader holds a level on (`GET /v1/investigations`), as a table
 *   GET  /cases?case=<id>                one case: `GET /v1/investigations/{id}`, then its brief, then the list (for the reader's level and
 *                                        its datasets), then its saved views (`GET /v1/investigations/{id}/views`) and `GET /v1/me` (whose
 *                                        views are the reader's own)
 *   GET  /cases?case=<id>&delete=<view>  the page that asks before a view is deleted: the case, its brief (the same gate as the case's
 *                                        page: CS7), its views and `GET /v1/me`
 *   POST /cases                          a saved views' form (`action` save, share or delete, with `case`, and `view` for a share or a
 *                                        delete), with the anti-forgery token (`csrf.ts`); one call, then a 303 back to the case's page
 *
 * One page with the case in its query, not `/cases/{case_id}`: a page's path is a plain path and one page is one row in a tree
 * (`pages.ts`, decision 6); the owner ruled the query form for these parts (GR1a's question 1 (a)). A view's own page is GG2b's,
 * `/cases/views?case=<id>&view=<id>` in the same form, not built yet: the views' links lead to a path nothing serves until it is.
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's.
 * The Conduit authorises every read and every write (rules 3 and 4): this page checks no level or right of its own, filters nothing after
 * the answer and counts nothing (decision 5). One render of a case's page reads each route exactly once, so the Conduit's audit of the
 * case's read is one row. Whether a view is the reader's own decides only which forms are drawn; the Conduit refuses a share or a delete
 * by anyone else all the same.
 *
 * What the page answers (the owner's rulings of 25 November 2026 on GR1a's draft, and of 26 November 2026 on GR1d's: every proposal (a)):
 *  - the case's read or the brief's refused (any 4xx but a 401: no level, another unit and no such case are the route's one 404; the
 *    brief's 403 for want of the right to investigate is the same to the reader), or the views' read refused: a 404 with the page of a
 *    path nothing serves, drawn from the same words and template, with none of the Conduit's words; nothing more is asked after a refusal;
 *  - a `case` (or a `delete`) that is empty, repeated, a dot segment or not a plain value: the same 404, and nothing is asked;
 *  - a 401 from any read or write: the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, or answering what the page cannot draw from (the strict readers, `views/casesWords.ts` and
 *    `views/caseViewsWords.ts`), or a list that does not hold the case: could not be read (a 502), with no table, no brief and no part of
 *    either (rule 2);
 *  - a form: one that is none of the views' (an unknown action, a field repeated, a case or a view missing, empty or a dot segment) is the
 *    same 404, and nothing is asked; a save whose fields are wrong is the case's page again with an error summary and what was typed,
 *    and nothing is sent; a write the Conduit refuses for no level, another unit, no such case, a missing right or a view the reader may
 *    not see is the same 404; a share or delete of another's shared view is said in the page's words (a 403); a 422 the page did not
 *    foresee is said in its words, never the Conduit's; a write that fails or is not answered says nothing has changed (a 502); a write
 *    done sends the reader back to the case's page (a 303), which says once what was done.
 *
 * It is the GOV.UK tree's alone for now: a service started for the Default tree answers `/cases` as a path nothing serves. Its id is the
 * `cases-and-views` row's, whose route stays empty until the function is whole (new case, settings, access and history are later slices').
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { CASES_WORDS, caseHref, caseView, listView } from "./views/casesWords.js";
import { VIEWS_WORDS, emptyForm, readSaveForm, viewsPart } from "./views/caseViewsWords.js";
import type { SaveForm } from "./views/caseViewsWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";

/** What was done, said once on the case's page the reader is sent back to (the session's, never the address's: a link cannot forge it). */
type Done = "saved" | "nowShared" | "deleted";
declare module "express-session" {
  interface SessionData {
    /** The saved views' last write done, for the case it was done in (slice GR1d): said once, then forgotten. */
    casesDone?: { caseId: string; done: Done };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "cases", words: CASES_WORDS, viewsWords: VIEWS_WORDS, view, ...extra };
}

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const refused = (reply: Reply): boolean => reply.status >= 400 && reply.status < 500 && reply.status !== 401;
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
/** A case or a view named once, as a plain value: `v1` encodes each segment, but a dot segment is one the address's parser folds away. */
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";

/** The answers a render draws from: each `undefined` (not answered), a 401, a refusal or a failure stops it, said by `stop`. */
type Read = { ok: true; json: unknown } | { ok: false; send: (res: Response) => void };

/** The person's Conduit, or `undefined` when the page has already answered. */
async function conduitOf(req: Request, res: Response, title: string, kind: "unreadable-case" | "unreadable-list" = "unreadable-case"): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unreadable(res, title, kind, 503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: cases: the person's access could not be prepared (502)");
    unreadable(res, title, kind);
    return undefined;
  }
}

const unreadable = (res: Response, title: string, kind: "unreadable-case" | "unreadable-list", status = 502): void =>
  void res.status(status).render("cases", context(title, { kind }));
const ended = (res: Response, title: string): void => void res.status(401).render("cases", context(title, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));

/** One read of a case's page: a 200 is its body; a 401 ends the session; a refusal is the 404 page when `refusal` says so, else, like any
 * failure, could not be read. */
async function readOne(conduit: Conduit, path: string, title: string, refusal: "not-found" | "unreadable"): Promise<Read> {
  const reply = await ask(conduit, { path });
  if (reply === undefined) return { ok: false, send: (res) => unreadable(res, title, "unreadable-case") };
  if (reply.status === 401) return { ok: false, send: (res) => ended(res, title) };
  if (refused(reply) && refusal === "not-found") return { ok: false, send: notFound };
  if (reply.status !== 200) return { ok: false, send: (res) => unreadable(res, title, "unreadable-case") };
  return { ok: true, json: reply.json };
}

interface Over {
  status?: number;
  form?: SaveForm;
  /** A problem with the whole form, said in the error summary with no field to link to. */
  pageProblem?: string;
}

/** One case's page with its saved views, from five reads, each made once and in this order: the case's own read first, so the Conduit's
 * gate decides before anything else is asked. */
async function drawCase(req: Request, res: Response, conduit: Conduit, caseId: string, over: Over = {}): Promise<void> {
  const title = CASES_WORDS.about;
  const reads: [string, "not-found" | "unreadable"][] = [
    [v1("investigations", caseId), "not-found"],
    [v1("investigations", caseId, "brief"), "not-found"],
    [v1("investigations"), "unreadable"],
    [v1("investigations", caseId, "views"), "not-found"],
    [v1("me"), "unreadable"],
  ];
  const bodies: unknown[] = [];
  for (const [path, refusal] of reads) {
    const read = await readOne(conduit, path, title, refusal);
    if (!read.ok) return read.send(res);
    bodies.push(read.json);
  }
  const [investigation, brief, list, views, me] = bodies;
  const view = caseView(caseId, investigation, brief, list);
  const part = viewsPart(caseId, views, me);
  if (view === undefined || part === undefined) return unreadable(res, title, "unreadable-case");
  const form = over.form ?? emptyForm();
  const failed = form.problems.length > 0 || over.pageProblem !== undefined;
  // What was done, said once: taken from the session as it is drawn.
  const done = req.session.casesDone;
  let notice: string | null = null;
  if (done !== undefined && done.caseId === caseId && over.status === undefined) {
    notice = VIEWS_WORDS[done.done];
    delete req.session.casesDone;
  }
  res.status(over.status ?? 200).render(
    "cases",
    context(failed ? `${VIEWS_WORDS.errorPrefix} ${view.name}` : view.name, view, { caseId, viewsPart: part, form, pageProblem: over.pageProblem ?? null, notice }),
  );
}

/** The page that asks before a view is deleted: the case's read (its gate), its brief (refused to a reader without the right to
 * investigate, who is shown no case's page: CS7, CS26), its views and `GET /v1/me`, each once. */
async function drawAsking(res: Response, conduit: Conduit, caseId: string, viewId: string): Promise<void> {
  const title = VIEWS_WORDS.askTitle;
  const reads: [string, "not-found" | "unreadable"][] = [
    [v1("investigations", caseId), "not-found"],
    [v1("investigations", caseId, "brief"), "not-found"],
    [v1("investigations", caseId, "views"), "not-found"],
    [v1("me"), "unreadable"],
  ];
  const bodies: unknown[] = [];
  for (const [path, refusal] of reads) {
    const read = await readOne(conduit, path, title, refusal);
    if (!read.ok) return read.send(res);
    bodies.push(read.json);
  }
  const part = viewsPart(caseId, bodies[2], bodies[3]);
  if (part === undefined) return unreadable(res, title, "unreadable-case");
  // A view not in the list (another's private view, a board, one gone, another case's) or not the reader's to delete: not there.
  const row = part.rows.find((r) => r.id === viewId);
  if (row === undefined || !row.remove) return notFound(res);
  res.render("cases", context(title, { kind: "ask", name: row.name }, { caseId, viewId, caseHref: caseHref(caseId) }));
}

async function casesGet(req: Request, res: Response): Promise<void> {
  const wanted = req.query["case"];
  const deleting = req.query["delete"];
  const oneCase = wanted !== undefined;
  // A case named once, as a plain value: anything else is a page that is not there, and nothing is asked.
  if (oneCase && !plain(wanted)) return notFound(res);
  if (deleting !== undefined && (!oneCase || !plain(deleting))) return notFound(res);
  const title = oneCase ? CASES_WORDS.about : CASES_WORDS.listTitle;
  const conduit = await conduitOf(req, res, title, oneCase ? "unreadable-case" : "unreadable-list");
  if (conduit === undefined) return;

  if (!oneCase) {
    const list = await ask(conduit, { path: v1("investigations") });
    if (list === undefined) return unreadable(res, title, "unreadable-list");
    if (list.status === 401) return ended(res, title);
    const view = list.status === 200 ? listView(list.json) : undefined;
    if (view === undefined) return unreadable(res, title, "unreadable-list");
    res.render("cases", context(title, view));
    return;
  }
  if (deleting !== undefined) return drawAsking(res, conduit, wanted as string, deleting as string);
  await drawCase(req, res, conduit, wanted as string);
}

/** The form's fields, each one string: a field sent twice (or any other shape) is not what the page's forms send. */
function fieldsOf(req: Request): Record<string, string> | undefined {
  const body: unknown = req.body;
  const fields: Record<string, string> = {};
  if (typeof body !== "object" || body === null) return fields;
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (typeof value !== "string") return undefined;
    if (key !== "_csrf") fields[key] = value;
  }
  return fields;
}

const WRITES: Record<string, Done> = { save: "saved", share: "nowShared", delete: "deleted" };

async function casesPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const caseId = fields?.["case"];
  const action = fields?.["action"];
  const viewId = fields?.["view"];
  // A form that is none of the views': not there, and nothing is asked.
  if (fields === undefined || !plain(caseId) || action === undefined || !["save", "share", "delete"].includes(action)) return notFound(res);
  if (action !== "save" && !plain(viewId)) return notFound(res);
  const writeFailed = (): void =>
    void res.status(502).render("cases", context(VIEWS_WORDS.writeFailedTitle, { kind: "write-failed" }, { caseHref: caseHref(caseId) }));
  // The person's access, prepared for the write: if it cannot be, nothing was sent and nothing has changed.
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return writeFailed();
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: cases: the person's access could not be prepared for a write (502)");
    return writeFailed();
  }

  let call: Call;
  let form: SaveForm | undefined;
  if (action === "save") {
    const read = readSaveForm(fields);
    form = read.form;
    // What was typed is wrong: the case's page again, the problems said against their fields, and nothing sent.
    if (read.input === undefined) return drawCase(req, res, conduit, caseId, { status: 422, form });
    call = { method: "POST", path: v1("investigations", caseId, "views"), json: read.input };
  } else if (action === "share") {
    call = { method: "POST", path: v1("investigations", caseId, "views", viewId as string, "share") };
  } else {
    call = { method: "DELETE", path: v1("investigations", caseId, "views", viewId as string) };
  }
  const reply = await ask(conduit, call);
  if (reply === undefined || reply.status >= 500) return writeFailed();
  if (reply.status === 401) return ended(res, CASES_WORDS.about);
  if (reply.status >= 200 && reply.status < 300) {
    req.session.casesDone = { caseId, done: WRITES[action] as Done };
    res.redirect(303, caseHref(caseId));
    return;
  }
  // Another's shared view: the reader can see it, so the page says why, in its own words.
  const said = reply.json as { error?: unknown } | undefined;
  if (reply.status === 403 && said?.error === "not_the_views_creator") return drawCase(req, res, conduit, caseId, { status: 403, pageProblem: VIEWS_WORDS.notYours });
  // A 422 the page's own checks did not foresee: its words, the form kept.
  if (reply.status === 422 && action === "save") return drawCase(req, res, conduit, caseId, { status: 422, form, pageProblem: VIEWS_WORDS.refusedSave });
  // No level, another unit, no such case, a missing right, a view the reader may not see or one gone: a page that is not there.
  return notFound(res);
}

export const casesPage: PageModule = {
  id: "cases-and-views",
  path: "/cases",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await casesPost(req, res);
    else await casesGet(req, res);
  },
};
