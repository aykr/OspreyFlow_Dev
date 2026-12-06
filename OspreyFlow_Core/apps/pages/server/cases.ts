/**
 * The reader's cases, one case's page with its brief, its history and its saved views, New case, and a case's settings and access, a page
 * of the GOV.UK tree (slices GR1a, GR1e, GR1b, GR1d, GR1f1 and GR1f3; ADR-152 decisions 1, 4, 5, 6, 7 and 12; ADR-099 Amendment 12 item 6; ADR-126; ADR-144; FUNCTIONS row
 * `cases-and-views`, its first four parts; scenario CS):
 *
 *   GET  /cases              the cases the reader holds a level on (`GET /v1/investigations`), as a table, then the person's rights
 *                            (`GET /v1/me/rights`): *New case* when they hold `create_case`
 *   GET  /cases?case=<id>    one case: `GET /v1/investigations/{id}`, then its brief, then its history, then the list (for the reader's
 *                            level and its datasets), then its saved views (`GET /v1/investigations/{id}/views`) and `GET /v1/me`
 *                            (whose views are the reader's own), then `GET /v1/me/rights` (the Ownership page's link, slice GG4h)
 *   GET  /cases?case=<id>&delete=<view>  the page that asks before a view is deleted: the case, its brief (the same gate as the
 *                            case's page: CS7), its views and `GET /v1/me`
 *   GET  /cases?case=<id>&settings=1  the case's settings and access (slice GR1f1): the case (its gate, first), the list (the reader's
 *                            level), `GET /v1/investigations/{id}/datasets`, `GET /v1/investigations/{id}/access`, then `GET /v1/me/rights`
 *                            (slice GR1f3), each once, and `GET /v1/datasets` once when a change of what the case reads is offered; the
 *                            access read's 403 (no right to share cases) is the reader's own level and nothing about anyone else
 *   POST /cases              (`action` datasets, with `case` and `dataset`) the change of what the case reads (slice GR1f3): one
 *                            `PUT /v1/investigations/{id}/datasets`, then a `303` back to the settings page
 *   GET  /cases?new=1        the New case form: the rights, then the unit's datasets (`GET /v1/datasets`)
 *   POST /cases?new=1        one `POST /v1/investigations`, then a `303` to the new case's page
 *   POST /cases              a saved views' form (`action` save, share or delete, with `case`, and `view` for a share or a delete):
 *                            one call, then a `303` back to the case's page
 *
 * One page with the case in its query, not `/cases/{case_id}` (the owner's ruling of 26 November 2026: the query form, as GR4a's page
 * has), and New case a form on it, not a page of its own (his ruling on GR1b, until GR1c): a page's path is a plain path and one page is
 * one row in a tree (`pages.ts`, decision 6). A view's own page is GG2b's, `/cases/views?case=<id>&view=<id>` in the same form, not
 * built yet: the views' links lead to a path nothing serves until it is.
 *
 * It reads and writes through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the
 * browser's. The Conduit authorises every call (rules 3 and 4): this page checks no level of its own, filters nothing after an answer
 * and counts nothing (decision 5). What it offers is words only: the route refuses all the same, and a refusal is said. Whether a view
 * is the reader's own decides only which forms are drawn: the Conduit refuses a share or a delete by anyone else all the same. One
 * render of a case's page reads each route exactly once, so the Conduit's audit of the case's read, and of its history's, is one row
 * each. The history is a part of
 * the case's page (the owner's ruling of 26 November 2026 on GR1e's draft) until GR1c gives it a page of its own, and it restores
 * nothing: a restore changes the working set, which no GOV.UK page shows until GG2e.
 *
 * **A write is post, then `303` to a `GET`**, so a reload sends nothing again; it is a plain form with no script. The anti-forgery check
 * (`csrf.ts`) runs before this handler, and the form is never passed on: the create's call is built here, field by field
 * (`createCaseBody`), so the anti-forgery token never reaches the Conduit. One case made is one call, which the route audits once:
 * nothing is read back on the post. The made case's banner is held in the session for that case's page to say once, never in the
 * address, so no link can make a page say a case was made.
 *
 * What the page answers (the owner's rulings of 25 November 2026 on GR1a's draft, of 26 November on GR1b's, and of 26 and 28
 * November on GR1d's: every proposal (a)):
 *  - the case's read, the brief's, the history's or the views' refused (any 4xx but a 401: no level, another unit and no such case are the route's
 *    one 404; the brief's 403 for want of the right to investigate is the same to the reader): a 404 with the page of a path nothing
 *    serves, drawn from the same words and template, with none of the Conduit's words; nothing more is asked after a refusal;
 *  - a `case` (or a `delete`) that is empty, repeated, a dot segment, holding a slash or not a plain value, a `new` other than `1` or
 *    with a `case`, a post to any address but the two above, a New case post choosing neither new nor existing data, and a post to
 *    `/cases` that is none of the saved views' forms (an unknown action, a field repeated, a case or a view missing or not a plain
 *    value): the same 404, and nothing is asked;
 *  - a 401 from any call: the Studio's words, to sign in again (a 401);
 *  - a saved view's form whose fields are wrong: the case's page again (a 422) with an error summary and what was typed, and nothing
 *    sent; a write the Conduit refuses for no level, another unit, no such case, a missing right or a view the reader may not see: the
 *    same 404; a share or a delete of another's shared view: said in the page's words (a 403); a 422 the page did not foresee: said in
 *    its words, never the Conduit's; a write that fails or is not answered: the page says nothing has changed (a 502); a write done:
 *    a 303 back to the case's page, which says once what was done;
 *  - rights that cannot be read: the list offers nothing and says so; the form could not be read (a 502);
 *  - the form asked for by a person without `create_case`, and the create's 403: "You cannot make cases" (a 403);
 *  - the create's `422 dataset_refused`, which carries no detail: the form again (a 422), said by the branch the page sent, the person's
 *    words kept, with the GOV.UK error summary; the page never says which of the route's rules refused;
 *  - a create answered by anything else, or not at all: a 502 saying the case could not be made and nothing was made (the owner's
 *    ruling), with the way to the list. A `201` whose body cannot be read is a case made: the list shows what there is, with no banner;
 *  - the Conduit failing, not answering, or answering what the page cannot draw from (the strict reader, `views/casesWords.ts`), or a list
 *    that does not hold the case: could not be read (a 502), with no table, no brief, no history, no view, no form and no part of one
 *    (rule 2).
 *
 * **The settings page** (slice GR1f1; the owner's standing (a) on its draft) offers one change, what the case reads (slice GR1f3), to the
 * case's Author holding the right to share cases; none of who can open the case (GR1f2's), its domain models (the Conduit refuses those
 * through a case) or its name. Its access history, whose entries are account
 * ids with no names, is left out until the Conduit names them.
 *
 * It is the GOV.UK tree's alone for now: a service started for the Default tree answers `/cases` as a path nothing serves. GET and
 * POST are the only methods it answers, and it has no script. Its id is the `cases-and-views` row's, whose route stays empty until the
 * function is whole (settings, access and the history's own page are later slices').
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { briefGet, briefPost, isBriefPost } from "./caseBrief.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { ADD_WORDS, addHref, levelAdds, mayAddFiles } from "./views/documentWords.js";
import {
  BLANK_FIELDS,
  CASES_WORDS,
  NEW_CASE_HREF,
  caseGraphHref,
  caseOpenHref,
  opensOnReports,
  caseHref,
  caseView,
  createCaseBody,
  datasetsOf,
  isDatasetRefusal,
  listView,
  madeCaseId,
  mayMakeCases,
  newCaseFields,
  newCaseView,
} from "./views/casesWords.js";
import type { NewCaseFields } from "./views/casesWords.js";
import {
  CANNOT_BE_THE_AUTHOR,
  DATASET_REFUSED_CODE,
  HOME_CASE_KEPT,
  SETTINGS_WORDS,
  authorCandidatesOf,
  changeBody,
  changeRadios,
  handOverHref,
  holdsWorkCases,
  nowReadsOf,
  refusalCode,
  renameHref,
  settingsHref,
  settingsView,
} from "./views/caseSettingsWords.js";
import { VIEWS_WORDS, emptyForm, readSaveForm, viewsPart } from "./views/caseViewsWords.js";
import type { SaveForm } from "./views/caseViewsWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { CASE_PARTS_WORDS, casePartLinks } from "./views/casePartsWords.js";
import { OWNERSHIP_WORDS, mayTrace, ownershipHref } from "./views/ownershipWords.js";
import { investigates } from "./views/patternsWords.js";
import { STUDIO_HOME, refusalWords } from "./views/studioWords.js";

/** What a saved view's form did, said once on the case's page the reader is sent back to (the session's, never the address's: a link
 * cannot forge it). */
type Done = "saved" | "nowShared" | "deleted";

declare module "express-session" {
  interface SessionData {
    /** The case just made: its page says so once, at its next view (slice GR1b). */
    caseMade?: { id: string; newDataset: boolean };
    /** The last case whose page was drawn for this person (ruling R18): Home's "Continue:" names it only while the person's own case
     * list still has it. An id alone, never the case's content. */
    lastCaseId?: string;
    /** The saved views' last write done, for the case it was done in (slice GR1d): said once, then forgotten. */
    casesDone?: { caseId: string; done: Done };
    /** What a change of what a case reads did, for that case's settings page (slice GR1f3): said once, then forgotten. */
    settingsDone?: { caseId: string; said: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "cases", words: CASES_WORDS, viewsWords: VIEWS_WORDS, settingsWords: SETTINGS_WORDS, view, newCaseHref: NEW_CASE_HREF, ...extra };
}

/** A call of the Conduit; `undefined` when it gave no answer. */
export async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** A refusal of a read of a case (any 4xx but a 401), and the one page every refusal is: the page of a path nothing serves. The Ask &
 * Chat page (`ask.ts`, slice GA1a) refuses by these two, and reads a case's id by `plain`, as this page does. */
export const refused = (reply: Reply): boolean => reply.status >= 400 && reply.status < 500 && reply.status !== 401;
export const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
/** A case's id, or a view's, as a plain value, named once: not empty, no dot segment, no slash. */
export const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");

const ended = (res: Response, title: string, body?: unknown): void => void res.status(401).render("cases", context(title, { kind: "ended" }, { ended: refusalWords(401, body, "") }));
const cannot = (res: Response): void => void res.status(403).render("cases", context(CASES_WORDS.cannot, { kind: "cannot" }));

/** The Conduit, asked as the person; `undefined` when the page has already answered that it cannot ask it. */
async function conduitAs(req: Request, unreadable: (status?: number) => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unreadable(503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: cases: the person's access could not be prepared (502)");
    unreadable();
    return undefined;
  }
}

/**
 * The New case form drawn with these fields, after reading the unit's datasets: blank, or again after the route refused the dataset
 * (`refused`, a 422). Datasets that cannot be read draw no form (`unreadable`): never a form that offers none.
 */
async function drawForm(res: Response, conduit: Conduit, fields: NewCaseFields, problem: "none" | "refused" | undefined, unreadable: () => void): Promise<void> {
  const title = problem !== undefined ? `${CASES_WORDS.errorPrefix} ${CASES_WORDS.newCase}` : CASES_WORDS.newCase;
  const datasets = await ask(conduit, { path: v1("datasets") });
  if (datasets === undefined) return unreadable();
  if (datasets.status === 401) return ended(res, CASES_WORDS.newCase, datasets.json);
  const offered = datasets.status === 200 ? datasetsOf(datasets.json) : undefined;
  if (offered === undefined) return unreadable();
  // Where you are ends with the page's own name (the final prototype: "Analyse networks › New case").
  res.status(problem !== undefined ? 422 : 200).render("cases", context(title, newCaseView(offered, fields, problem), { whereHere: CASES_WORDS.newCase }));
}

async function newCaseGet(req: Request, res: Response): Promise<void> {
  const unreadable = (status = 502): void => void res.status(status).render("cases", context(CASES_WORDS.newCase, { kind: "unreadable-form" }));
  const conduit = await conduitAs(req, unreadable);
  if (conduit === undefined) return;
  // The rights first: the form is offered to whoever may make a case, and the unit's datasets are asked only then.
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights === undefined) return unreadable();
  if (rights.status === 401) return ended(res, CASES_WORDS.newCase, rights.json);
  const may = rights.status === 200 ? mayMakeCases(rights.json) : undefined;
  if (may === undefined) return unreadable();
  if (!may) return cannot(res);
  await drawForm(res, conduit, BLANK_FIELDS, undefined, () => unreadable());
}

async function newCasePost(req: Request, res: Response): Promise<void> {
  const fields = newCaseFields(req.body);
  if (fields === undefined) return notFound(res);
  const notMade = (status = 502): void => void res.status(status).render("cases", context(CASES_WORDS.notMadeTitle, { kind: "not-made" }));
  const conduit = await conduitAs(req, notMade);
  if (conduit === undefined) return;
  // No dataset chosen (R86: the case reads one of the unit's): said, the person's words kept, and nothing sent.
  if (fields.datasetId === "") return drawForm(res, conduit, fields, "none", () => notMade());
  // The route judges the post, the right first: of the form, only the create's own fields go on.
  const reply = await ask(conduit, { method: "POST", path: v1("investigations"), json: createCaseBody(fields) });
  if (reply === undefined) return notMade();
  if (reply.status === 401) return ended(res, CASES_WORDS.newCase, reply.json);
  if (reply.status === 403) return cannot(res);
  if (reply.status === 422 && isDatasetRefusal(reply.json)) return drawForm(res, conduit, fields, "refused", () => notMade());
  if (reply.status !== 201) return notMade();
  // The case is made. One whose answer the page cannot read is found in the list, which shows what there is.
  const made = madeCaseId(reply.json);
  if (!plain(made)) {
    res.redirect(303, "/cases");
    return;
  }
  req.session.caseMade = { id: made, newDataset: false };
  res.redirect(303, caseHref(made));
}

// ------------------------------------------------------------------------------------------------ one case's page and its saved views

/** How a read's refusal is answered: `not-found`, any refusal is the 404 page; `gone`, a 404 alone is (the case's gate, met again after
 * the case's own read: slice GR1f1), any other refusal "could not be read"; `unreadable`, any refusal, like a failure, is "could not be
 * read". */
type Refusal = "not-found" | "gone" | "unreadable";

/** The reads a case's page, the page that asks before a delete, or the settings page is drawn from: each made once and in the order
 * given, the case's own read first, so the Conduit's gate decides before anything else is asked. `undefined` once the page has answered. */
async function readEach(res: Response, conduit: Conduit, title: string, reads: [string, Refusal][], unreadable: () => void): Promise<unknown[] | undefined> {
  const bodies: unknown[] = [];
  for (const [path, refusal] of reads) {
    const reply = await ask(conduit, { path });
    if (reply === undefined || reply.status !== 200) {
      if (reply?.status === 401) ended(res, title, reply.json);
      else if (reply !== undefined && refused(reply) && (refusal === "not-found" || (refusal === "gone" && reply.status === 404))) notFound(res);
      else unreadable();
      return undefined;
    }
    bodies.push(reply.json);
  }
  return bodies;
}

const unreadableCase = (res: Response, title: string, status = 502): void => void res.status(status).render("cases", context(title, { kind: "unreadable-case" }));

interface Over {
  status?: number;
  form?: SaveForm;
  /** A problem with the whole form, said in the error summary with no field to link to. */
  pageProblem?: string;
}

/** One case's page, with its brief, its history and its saved views. */
async function drawCase(req: Request, res: Response, conduit: Conduit, caseId: string, over: Over = {}): Promise<void> {
  const title = CASES_WORDS.about;
  const unreadable = (): void => unreadableCase(res, title);
  const reads: [string, "not-found" | "unreadable"][] = [
    [v1("investigations", caseId), "not-found"],
    [v1("investigations", caseId, "brief"), "not-found"],
    [v1("investigations", caseId, "history"), "not-found"],
    [v1("investigations"), "unreadable"],
    [v1("investigations", caseId, "views"), "not-found"],
    [v1("me"), "unreadable"],
  ];
  const bodies = await readEach(res, conduit, title, reads, unreadable);
  if (bodies === undefined) return;
  const [investigation, brief, history, list, views, me] = bodies;
  // "Add a file" (slice GG3e, question 7 (a)): offered to a reader holding the right to extract files at the Editor level or above, as
  // the route's own right and gate are; asked once the case is the reader's to see, with the other reads. Rights that cannot be read
  // offer nothing.
  const view = caseView(caseId, investigation, brief, history, list);
  const part = viewsPart(caseId, views, me);
  if (view === undefined || part === undefined) return unreadable();
  // Asked last, once the case's own reads are whole (slice GG4h's order), for both Add a file and the Ownership link.
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended(res, title);
  const addFile = rights?.status === 200 && mayAddFiles(rights.json) === true && levelAdds(list, caseId) === true ? addHref(caseId) : undefined;
  // The same rights read (slice GG4h): the Ownership page is linked only for `trace_ownership`, the routes' own right. Rights that cannot
  // be read link nothing, and the page says so; the routes still refuse whoever does not hold it.
  const mayOwn = rights?.status === 200 ? mayTrace(rights.json) : undefined;
  // Every page a case has (slice C1), from the pages this service serves: a part needing a right the person lacks says which.
  const held = rights?.status === 200 && mayOwn !== undefined ? ((rights.json as { rights: string[] }).rights) : undefined;
  const served = req.app.locals["pagePaths"] as ReadonlySet<string> | undefined;
  const partGroups = casePartLinks(caseId, served ?? new Set<string>(), held);
  const form = over.form ?? emptyForm();
  const failed = form.problems.length > 0 || over.pageProblem !== undefined;
  // The made case's banner: said once, by that case's page, and only when the page is drawn.
  const madeHeld = req.method === "GET" && req.session.caseMade?.id === caseId ? req.session.caseMade : undefined;
  if (madeHeld !== undefined) delete req.session.caseMade;
  const made = madeHeld === undefined ? undefined : { studio: madeHeld.newDataset ? STUDIO_HOME : undefined };
  // What a saved view's form did, said once: taken from the session as it is drawn.
  const done = req.session.casesDone;
  let notice: string | undefined;
  if (done !== undefined && done.caseId === caseId && over.status === undefined) {
    notice = VIEWS_WORDS[done.done];
    delete req.session.casesDone;
  }
  // Home's "Continue:" (ruling R18): the case whose page is drawn whole, for a GET, is the person's last case.
  if (req.method === "GET" && (over.status ?? 200) === 200) req.session.lastCaseId = caseId;
  res.status(over.status ?? 200).render(
    "cases",
    // Titled About this case (R54), with the case's name, so a tab or a history entry still says which case.
    context(failed ? `${VIEWS_WORDS.errorPrefix} ${CASES_WORDS.about}: ${view.name}` : `${CASES_WORDS.about}: ${view.name}`, view, {
      // Drawn only once the brief, which needs `investigate`, was read: the bar's About this case is offered with no read of its own.
      caseBar: { investigates: true },
      made,
      caseId,
      viewsPart: part,
      form,
      pageProblem: over.pageProblem,
      notice,
      addFile,
      addWords: ADD_WORDS,
      ownership: mayOwn === true ? ownershipHref(caseId) : undefined,
      ownershipUnread: mayOwn === undefined,
      ownershipWords: OWNERSHIP_WORDS,
      partGroups,
      partsWords: CASE_PARTS_WORDS,
      mapServed: served?.has("/cases/map") === true,
    }),
  );
}

/** The page that asks before a view is deleted: the case's read (its gate), its brief (refused to a reader without the right to
 * investigate, who is shown no case's page: CS7), its views and `GET /v1/me`, each once. */
async function drawAsking(res: Response, conduit: Conduit, caseId: string, viewId: string): Promise<void> {
  const title = VIEWS_WORDS.askTitle;
  const unreadable = (): void => unreadableCase(res, title);
  const reads: [string, "not-found" | "unreadable"][] = [
    [v1("investigations", caseId), "not-found"],
    [v1("investigations", caseId, "brief"), "not-found"],
    [v1("investigations", caseId, "views"), "not-found"],
    [v1("me"), "unreadable"],
  ];
  const bodies = await readEach(res, conduit, title, reads, unreadable);
  if (bodies === undefined) return;
  const part = viewsPart(caseId, bodies[2], bodies[3]);
  if (part === undefined) return unreadable();
  // A view not in the list (another's private view, a board, one gone, another case's) or not the reader's to delete: not there.
  const row = part.rows.find((r) => r.id === viewId);
  if (row === undefined || !row.remove) return notFound(res);
  res.render("cases", context(title, { kind: "ask", name: row.name }, { caseId, viewId, caseHref: caseHref(caseId) }));
}

/** What the settings page is drawn again with after a change it did not make (slice GR1f3, and R90's rename and Hand over). */
interface SettingsOver {
  status: number;
  /** The problem, said in the error summary; `field` also beside the control it is against, linked from the summary. */
  problem: { text: string; choice: boolean };
  /** The dataset the reader chose, checked again in place of the one the case reads. */
  chosen?: string;
  /** What was typed into the rename's or the Hand over's field, kept. */
  typed?: string;
}

/** Said in place of a refusal's sentence when its words need the case's unit, which the page reads with the case: "can't be the Author". */
const CANNOT_MARK = "cannot-be-the-author";

/** Which of the settings page's own pages is drawn: the page itself, or its page that changes the name or hands the case over (R90). */
type SettingsEdit = "name" | "author" | undefined;

/**
 * A case's settings (slice GR1f1; R90): the case's read (its gate), the list (the reader's level), its datasets, its access (its unit and
 * Author), its history, then the rights, each once. Every reader of the case may read these (R90: the access and history reads need the
 * case's level alone); the Author's changes (the name, a Hand over, the dataset) are offered to the case's Author holding `work_cases`,
 * which the routes ask for, and `GET /v1/datasets` is read once for the dataset's radios only then. Rights that cannot be read offer
 * nothing, and the Author is told so.
 */
async function drawSettings(req: Request, res: Response, conduit: Conduit, caseId: string, over?: SettingsOver, edit?: SettingsEdit): Promise<void> {
  const title = edit === "name" ? SETTINGS_WORDS.renameTitle : edit === "author" ? SETTINGS_WORDS.handTitle : SETTINGS_WORDS.title;
  const unreadable = (): void => void res.status(502).render("cases", context(title, { kind: "unreadable-settings" }, { caseHref: caseGraphHref(caseId) }));
  const bodies = await readEach(
    res,
    conduit,
    title,
    [
      [v1("investigations", caseId), "not-found"],
      [v1("investigations"), "unreadable"],
      [v1("investigations", caseId, "datasets"), "gone"],
      [v1("investigations", caseId, "access"), "gone"],
      [v1("investigations", caseId, "access", "history"), "gone"],
    ],
    unreadable,
  );
  if (bodies === undefined) return;
  const [investigation, list, datasets, access, history] = bodies;
  const view = settingsView(caseId, investigation, list, datasets, access, history);
  if (view === undefined) return unreadable();
  // Whether the Author's changes are offered: the rights, asked once the case's own reads are done. Rights that cannot be read offer nothing.
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended(res, title);
  const holds = rights?.status === 200 ? holdsWorkCases(rights.json) : undefined;
  const mayChange = view.author && holds === true;
  // An edit page for someone it is not offered to is a page that is not there.
  if (edit !== undefined && !mayChange) return notFound(res);
  // The Hand over's choice (the access pages review M1): the people who may be the Author, by account id, from the route.
  let candidates: { value: string; text: string; checked: boolean }[] | undefined;
  if (edit === "author") {
    const offered = await ask(conduit, { path: v1("investigations", caseId, "author-candidates") });
    if (offered?.status === 401) return ended(res, title);
    const people = offered?.status === 200 ? authorCandidatesOf(offered.json) : undefined;
    if (people === undefined) return unreadable();
    candidates = people.map((p) => ({ value: p.id, text: p.name, checked: p.id === over?.typed }));
  }
  let change: { radios: ReturnType<typeof changeRadios> } | undefined;
  if (mayChange && edit === undefined) {
    const offered = await ask(conduit, { path: v1("datasets") });
    if (offered?.status === 401) return ended(res, title);
    const radios = offered?.status === 200 ? changeRadios(offered.json, over?.chosen === undefined ? view.readIds : [over.chosen]) : undefined;
    if (radios === undefined) return unreadable();
    change = { radios };
  }
  // What a change did, said once, by its own case's settings page, and only when the page is drawn for a GET.
  let notice: string | undefined;
  const done = req.session.settingsDone;
  if (over === undefined && edit === undefined && done !== undefined && done.caseId === caseId) {
    notice = done.said;
    delete req.session.settingsDone;
  }
  res.status(over?.status ?? 200).render(
    "cases",
    context(over === undefined ? title : `${SETTINGS_WORDS.errorPrefix} ${title}`, edit === undefined ? view : { ...view, kind: `settings-${edit}` }, {
      caseId,
      // Where you are ends with the page's own name (the final prototype: "Analyse networks › ‹case› › Case settings").
      whereHere: SETTINGS_WORDS.title,
      change,
      mayChange,
      renameHref: renameHref(caseId),
      handOverHref: handOverHref(caseId),
      settingsHref: settingsHref(caseId),
      candidates,
      typed: over?.typed,
      // The settings need the case's level alone; About this case, in the bar, only for a holder of `investigate` (the R54 review's M1).
      caseBar: { investigates: rights?.status === 200 ? investigates(rights.json) : undefined },
      rightsUnread: view.author && holds === undefined,
      notice,
      problem: over?.problem.text === CANNOT_MARK ? { ...over.problem, text: SETTINGS_WORDS.cannotBeAuthor(view.unit) } : over?.problem,
    }),
  );
}

/**
 * A change of what a case reads (slice GR1f3): one `PUT`, its body built here (`changeBody`: the one id chosen, nothing else of the
 * form), then a `303` back to the settings page, which says once what the case now reads, by the name the route's answer gives. No
 * choice, or two, is said and nothing is sent; every refusal is said in the page's words, on the settings page drawn again from its own
 * reads, so a refusal for a case the reader may not open is the 404 page of the case's own read.
 */
async function datasetsPost(req: Request, res: Response, body: Record<string, unknown>): Promise<void> {
  const caseId = body["case"];
  if (!plain(caseId)) return notFound(res);
  const chosen = body["dataset"];
  const writeFailed = (status = 502): void =>
    void res.status(status).render("cases", context(SETTINGS_WORDS.title, { kind: "change-failed" }, { caseHref: settingsHref(caseId) }));
  const conduit = await conduitAs(req, writeFailed);
  if (conduit === undefined) return;
  // One dataset, as a radio sends it: none, an empty one or two are said, and nothing is sent.
  if (typeof chosen !== "string" || chosen === "") return drawSettings(req, res, conduit, caseId, { status: 422, problem: { text: SETTINGS_WORDS.chooseOne, choice: true } });
  const reply = await ask(conduit, { method: "PUT", path: v1("investigations", caseId, "datasets"), json: changeBody(chosen) });
  if (reply === undefined || reply.status >= 500) return writeFailed();
  if (reply.status === 401) return ended(res, SETTINGS_WORDS.title);
  if (reply.status === 200) {
    const name = nowReadsOf(reply.json);
    req.session.settingsDone = { caseId, said: name === undefined ? SETTINGS_WORDS.changed : SETTINGS_WORDS.nowReads(name) };
    res.redirect(303, settingsHref(caseId));
    return;
  }
  if (reply.status === 404) return notFound(res);
  const code = refusalCode(reply.json);
  const again = (status: number, text: string, choice: boolean): Promise<void> => drawSettings(req, res, conduit, caseId, { status, problem: { text, choice }, chosen });
  if (reply.status === 403) return again(403, SETTINGS_WORDS.onlyAuthor, false);
  if (reply.status === 409 && code === HOME_CASE_KEPT) return again(409, SETTINGS_WORDS.homeCase, false);
  if (reply.status === 422 && code === DATASET_REFUSED_CODE) return again(422, SETTINGS_WORDS.refusedDataset, true);
  return again(reply.status, SETTINGS_WORDS.nothingChanged, false);
}

/** One text field of a settings form, as one string; `undefined` when it is not (sent twice, or not at all). */
const oneText = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/**
 * A change of the case's name (R90's Case settings): one `PATCH /v1/investigations/{id}` of exactly `{name}`, then a `303` back to the
 * settings page, which says once what the case is now called. An empty name is said and nothing is sent; every refusal is said in the
 * page's words on the rename page drawn again, the words typed kept.
 */
async function renamePost(req: Request, res: Response, body: Record<string, unknown>): Promise<void> {
  const caseId = body["case"];
  const typed = oneText(body["name"]);
  if (!plain(caseId) || typed === undefined) return notFound(res);
  const writeFailed = (status = 502): void =>
    void res.status(status).render("cases", context(SETTINGS_WORDS.renameTitle, { kind: "change-failed" }, { caseHref: settingsHref(caseId) }));
  const conduit = await conduitAs(req, writeFailed);
  if (conduit === undefined) return;
  const again = (status: number, text: string): Promise<void> => drawSettings(req, res, conduit, caseId, { status, problem: { text, choice: true }, typed }, "name");
  if (typed.trim() === "") return again(422, SETTINGS_WORDS.enterName);
  const reply = await ask(conduit, { method: "PATCH", path: v1("investigations", caseId), json: { name: typed.trim() } });
  if (reply === undefined || reply.status >= 500) return writeFailed();
  if (reply.status === 401) return ended(res, SETTINGS_WORDS.renameTitle);
  if (reply.status === 200) {
    req.session.settingsDone = { caseId, said: SETTINGS_WORDS.nowCalled(typed.trim()) };
    res.redirect(303, settingsHref(caseId));
    return;
  }
  if (reply.status === 404) return notFound(res);
  if (reply.status === 403) return again(403, SETTINGS_WORDS.onlyAuthor);
  if (reply.status === 422) return again(422, SETTINGS_WORDS.enterName);
  return again(reply.status, SETTINGS_WORDS.nothingChanged);
}

/**
 * A Hand over (R90): one `PUT /v1/investigations/{id}/author/{account}`, the account the name typed, and no body; then a `303` back to
 * the settings page, which says once who is now the Author. An empty name is said and nothing is sent; the route's refusals (someone
 * who cannot be the Author, a home case, not the Author) are said in the page's words on the Hand over page drawn again.
 */
async function handPost(req: Request, res: Response, body: Record<string, unknown>): Promise<void> {
  const caseId = body["case"];
  const typed = oneText(body["account"]);
  if (!plain(caseId) || typed === undefined) return notFound(res);
  const writeFailed = (status = 502): void =>
    void res.status(status).render("cases", context(SETTINGS_WORDS.handTitle, { kind: "change-failed" }, { caseHref: settingsHref(caseId) }));
  const conduit = await conduitAs(req, writeFailed);
  if (conduit === undefined) return;
  const again = (status: number, text: string): Promise<void> => drawSettings(req, res, conduit, caseId, { status, problem: { text, choice: true }, typed }, "author");
  const account = typed.trim();
  if (account === "" || account.includes("/") || account === "." || account === "..") return again(422, SETTINGS_WORDS.enterAuthor);
  // The chosen person's name, for the banner, from the same list the page offered (the access pages review M1).
  const listed = await ask(conduit, { path: v1("investigations", caseId, "author-candidates") });
  if (listed?.status === 401) return ended(res, SETTINGS_WORDS.handTitle);
  const named = listed?.status === 200 ? authorCandidatesOf(listed.json)?.find((p) => p.id === account)?.name : undefined;
  const reply = await ask(conduit, { method: "PUT", path: v1("investigations", caseId, "author", account) });
  if (reply === undefined || reply.status >= 500) return writeFailed();
  if (reply.status === 401) return ended(res, SETTINGS_WORDS.handTitle);
  if (reply.status === 200) {
    req.session.settingsDone = { caseId, said: SETTINGS_WORDS.nowAuthor(named ?? SETTINGS_WORDS.noName) };
    res.redirect(303, settingsHref(caseId));
    return;
  }
  if (reply.status === 404) return notFound(res);
  const code = refusalCode(reply.json);
  if (reply.status === 403) return again(403, SETTINGS_WORDS.onlyAuthor);
  if (reply.status === 409 && code === HOME_CASE_KEPT) return again(409, SETTINGS_WORDS.homeCaseAuthor);
  if (reply.status === 409 && code === CANNOT_BE_THE_AUTHOR) {
    // The unit is the settings page's own to say, read again with the page: the route's words are never drawn.
    return drawSettings(req, res, conduit, caseId, { status: 409, problem: { text: CANNOT_MARK, choice: true }, typed }, "author");
  }
  if (reply.status === 422) return again(422, SETTINGS_WORDS.enterAuthor);
  return again(reply.status, SETTINGS_WORDS.nothingChanged);
}

/** A views' form's fields, each one string: a field sent twice (or any other shape) is not what the page's forms send. */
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

const WRITES = { save: "saved", share: "nowShared", delete: "deleted" } as const;
const isAction = (value: unknown): value is keyof typeof WRITES => value === "save" || value === "share" || value === "delete";

/** One of the saved views' forms (slice GR1d): one call, built here field by field, then a `303` back to the case's page. */
async function viewsPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const caseId = fields?.["case"];
  const action = fields?.["action"];
  const viewId = fields?.["view"];
  // A form that is none of the views': not there, and nothing is asked.
  if (fields === undefined || !plain(caseId) || !isAction(action)) return notFound(res);
  if (action !== "save" && !plain(viewId)) return notFound(res);
  const writeFailed = (status = 502): void =>
    void res.status(status).render("cases", context(VIEWS_WORDS.writeFailedTitle, { kind: "write-failed" }, { caseHref: caseHref(caseId) }));
  // The person's access, prepared for the write: if it cannot be, nothing was sent and nothing has changed.
  const conduit = await conduitAs(req, writeFailed);
  if (conduit === undefined) return;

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
  if (reply.status === 401) return ended(res, CASES_WORDS.about, reply.json);
  if (reply.status >= 200 && reply.status < 300) {
    req.session.casesDone = { caseId, done: WRITES[action] };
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

// ------------------------------------------------------------------------------------------------ the page

async function casesPost(req: Request, res: Response): Promise<void> {
  // New case posts to its form's own address, the saved views' forms and the change of what a case reads to the page with no query.
  // Anything else is no write of this page.
  if (req.query["new"] !== undefined) return req.query["new"] === "1" && req.query["case"] === undefined ? newCasePost(req, res) : notFound(res);
  if (Object.keys(req.query).length > 0) return notFound(res);
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null && (body as Record<string, unknown>)["action"] === "datasets") return datasetsPost(req, res, body as Record<string, unknown>);
  // R90's Case settings: a rename, and a Hand over.
  if (typeof body === "object" && body !== null && (body as Record<string, unknown>)["action"] === "rename") return renamePost(req, res, body as Record<string, unknown>);
  if (typeof body === "object" && body !== null && (body as Record<string, unknown>)["action"] === "hand") return handPost(req, res, body as Record<string, unknown>);
  // The brief's forms (slice GR1g1): `caseBrief.ts`'s.
  if (isBriefPost(body)) return briefPost(req, res);
  await viewsPost(req, res);
}

/** The longest `q` the Conduit's case list takes (`services/api/app.py`, `CASE_SEARCH_MAX`). */
const CASE_SEARCH_MAX = 200;

async function casesGet(req: Request, res: Response): Promise<void> {
  const asked = req.query["new"];
  const wanted = req.query["case"];
  const deleting = req.query["delete"];
  const settings = req.query["settings"];
  const brief = req.query["brief"];
  // The context bar's Search outside a case (0.7.5 group 4, the owner's ruling (a)): `q`, named once, on the list alone, is the Conduit's own
  // filter of the person's list by name (`GET /v1/investigations?q=`; this page narrows nothing itself, ADR-152 decision 5). Anywhere else
  // under /cases, given twice, or longer than the route takes, it is a page that is not there, and nothing is asked.
  const searched = req.query["q"];
  if (searched !== undefined && (typeof searched !== "string" || wanted !== undefined || asked !== undefined || searched.length > CASE_SEARCH_MAX)) return notFound(res);
  const words = typeof searched === "string" ? searched.trim() : "";
  // `new=1`, named once and alone, is the New case form; any other `new` is a page that is not there, and nothing is asked.
  if (asked !== undefined) return asked === "1" && wanted === undefined && deleting === undefined && settings === undefined && brief === undefined ? newCaseGet(req, res) : notFound(res);
  const oneCase = wanted !== undefined;
  // A case named once, as a plain value: anything else is a page that is not there, and nothing is asked.
  // `.`, `..` and a value holding a slash are refused too: `v1` encodes each segment, but a dot segment is one the address's own parser
  // folds away, and the Conduit's server decodes `%2F` before its router sees the path (`<id>%2Fbrief` is the brief's route there),
  // so either would ask another route than the case's.
  if (oneCase && !plain(wanted)) return notFound(res);
  // The view the asking page is for is a plain value too, and is asked for only within a case.
  if (deleting !== undefined && (!oneCase || !plain(deleting))) return notFound(res);
  // `settings=1`, named once, within a case and with nothing else asked of it, is the case's settings page (slice GR1f1); with `edit`
  // `name` or `author`, its page that changes the name or hands the case over (R90). Any other `edit` is not there.
  if (settings !== undefined && (settings !== "1" || !oneCase || deleting !== undefined)) return notFound(res);
  const edit = req.query["edit"];
  if (edit !== undefined && (settings !== "1" || (edit !== "name" && edit !== "author"))) return notFound(res);
  // `brief=1`, named once, within a case and beside no other page of it, is the brief's page (slice GR1g1): `caseBrief.ts` checks the rest
  // of its address (`change` or `remove`, a requirement's own page) and draws it. A `change` or `remove` without it is not there.
  if (brief !== undefined && (brief !== "1" || !oneCase || deleting !== undefined || settings !== undefined)) return notFound(res);
  if (brief === undefined && (req.query["change"] !== undefined || req.query["remove"] !== undefined)) return notFound(res);
  if (brief === "1" && plain(wanted)) return briefGet(req, res, wanted);
  const title = oneCase ? CASES_WORDS.about : CASES_WORDS.listTitle;
  const unreadable = (status = 502): void => void res.status(status).render("cases", context(title, { kind: oneCase ? "unreadable-case" : "unreadable-list" }));
  const conduit = await conduitAs(req, unreadable);
  if (conduit === undefined) return;

  if (!plain(wanted)) {
    const list = await ask(conduit, { path: words === "" ? v1("investigations") : `${v1("investigations")}?q=${encodeURIComponent(words)}` });
    if (list === undefined) return unreadable();
    if (list.status === 401) return ended(res, title, list.json);
    if (list.status === 200 && listView(list.json) === undefined) return unreadable();
    // Asked once the list is read. Rights that cannot be read offer nothing, and the page says so.
    const rights = await ask(conduit, { path: v1("me", "rights") });
    if (rights?.status === 401) return ended(res, title, rights.json);
    // R121: a Reports viewer's case names open their reports; anyone else's, the graph (R54).
    const heldRights = rights?.status === 200 && Array.isArray((rights.json as { rights?: unknown } | null)?.rights) ? new Set((rights.json as { rights: string[] }).rights) : null;
    const view = list.status === 200 ? listView(list.json, heldRights) : undefined;
    if (view === undefined) return unreadable();
    const may = rights?.status === 200 ? mayMakeCases(rights.json) : undefined;
    // The review's M1 (R54): About this case, beside each case, only for a holder of `investigate`, which its page's brief needs (its
    // refusal is the 404 page: CS7). Without it, or with rights that cannot be read, no Details column, and the list says why.
    const about = rights?.status === 200 ? investigates(rights.json) : undefined;
    // REQ-064 (slice C3): the case this person last opened is marked in words, the list keeping the Conduit's order.
    const last = req.session.lastCaseId;
    res.render("cases", context(title, view, { offerNewCase: may === true, rightsUnread: may === undefined, offerAbout: about === true, aboutSays: about === false ? CASES_WORDS.aboutNeedsRight : about === undefined ? CASES_WORDS.aboutUnread : undefined, lastHref: last === undefined ? undefined : caseOpenHref(last, heldRights), ...(opensOnReports(heldRights) ? { words: { ...CASES_WORDS, lede: CASES_WORDS.ledeReports } } : {}), ...(words === "" ? {} : { searchedSaid: CASES_WORDS.searched(view.kind === "table" ? view.rows.length : 0, words), contextQ: words }) }));
    return;
  }

  if (settings === "1") return drawSettings(req, res, conduit, wanted, undefined, edit === "name" || edit === "author" ? edit : undefined);
  if (plain(deleting)) return drawAsking(res, conduit, wanted, deleting);
  await drawCase(req, res, conduit, wanted);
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
