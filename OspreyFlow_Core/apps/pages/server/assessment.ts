/**
 * A case's assessment, a page of the GOV.UK tree (slice AE1; ADR-152 decisions 1, 4, 5, 6, 7 and 12; FUNCTIONS row `assessment-export`,
 * its first part; scenario AS; the owner's answer E-1 (a) of 29 November 2026):
 *
 *   GET  /cases/assessment?case=<id>[&view=<id>]   the case's judgements, then its gaps, then its assumptions, then the reader's rights;
 *                            for a holder of `record_assessment`, the yardstick and the case's saved views, and, with a view chosen, that
 *                            view opened, its nodes the forms' evidence
 *   POST /cases/assessment?case=<id>[&view=<id>]   one of the three forms (`action` judgement, gap or assumption): the yardstick read to
 *                            check the band, then one save, then a `303` back to the page
 *
 * The address is the cases page's query form (`cases.ts`; the owner's ruling of 26 November 2026), not `/cases/{id}/assessment`: a page's
 * path is a plain path and one page is one row in a tree (`pages.ts`, decision 6). The view is in the query, never in a form's body: it
 * says where the evidence was listed from, and is no part of any save.
 *
 * It reads and writes through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the
 * browser's. The Conduit authorises every call and chooses what the reader is shown (rules 3 and 4): a judgement whose supporting
 * evidence the reader may not see is not sent (ADR-046), nor a gap's entity or an assumption's judgement they may not see, and a view
 * opened holds only what they may see. This page checks no level of its own, filters nothing after an answer, and counts nothing but
 * the lists it was sent. **The forms are an offer, never the control**: they are drawn for a holder of `record_assessment`
 * (`GET /v1/me/rights`), and a write is sent whoever posts it, the route deciding (its right, then the case's Editor gate).
 *
 * **A write is post, then `303` to a `GET`**, so a reload sends nothing again; a plain form with no script. The anti-forgery check
 * (`csrf.ts`) runs before this handler, and the form is never passed on: the save's body is built field by field (`bodyOf`). What was
 * recorded is held in the session for the page to say once, never in the address.
 *
 * What the page answers:
 *  - a `case` that is not a plain value named once, a `view` named but not a plain value named once, and on a post any other query
 *    value or a body that is none of the page's three forms: the 404 page of a path nothing serves, and nothing is asked;
 *  - a read of the lists refused (any 4xx but a 401: no level, another unit and no such case are the route's one 404; its 403 for want
 *    of the right to investigate), a view the reader may not see, and a write the Conduit refuses (any 4xx but a 401 or a 422: no
 *    `record_assessment`, below Editor): the same 404 page, with none of the Conduit's words and nothing said saved;
 *  - a 401 from any call: the Studio's words, to sign in again;
 *  - a form whose fields are wrong: the page again (a 422) with the GOV.UK error summary, each problem by its field, what was typed
 *    kept, and nothing sent; a save the route refuses for a citation or a link it cannot confirm: the same, said in the page's words;
 *    any other 422: the page's words for the whole form;
 *  - a save that fails, or is not answered, or the yardstick unread before it: "Nothing was saved" (a 502);
 *  - rights that cannot be read: no form, and it is said; the yardstick, the views or the chosen view unread: no form, and it is said;
 *  - a view past the working-set cap: its figure and the three options in words, and no evidence listed (rule 2);
 *  - the lists failing, not answered, or answered in a shape the page cannot read (the strict reader, `views/assessmentWords.ts`):
 *    could not be read (a 502), with no table and no form (rule 2).
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/assessment` as a path nothing serves. Its id is
 * the `assessment-export` row's, whose route stays empty until export (AE2, AE3) makes the function whole.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain, refused } from "./cases.js";
import { conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import {
  ASSESSMENT_WORDS,
  assessmentHref,
  bandsOf,
  bodyOf,
  evidenceOf,
  evidenceTooLarge,
  listsOf,
  mayRecord,
  problemsOf,
  refusalOf,
  typedOf,
  viewChoices,
} from "./views/assessmentWords.js";
import type { Action, Evidence, Lists, Problem, Typed, ViewChoice } from "./views/assessmentWords.js";
import { caseHref } from "./views/casesWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** What the assessment page's last form recorded, for the case it was recorded in (slice AE1): said once, then forgotten. */
    assessmentDone?: { caseId: string; done: Action };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** What a post brings to the page drawn again: its status, what was typed, and what is wrong with it. */
interface Over {
  status: number;
  typed: Typed;
  problems: Problem[];
  /** A problem with the whole form, said in the error summary with no field to link to. */
  pageProblem?: string;
}

/** The Conduit, asked as the person; `undefined` when the page has already answered that it cannot ask it. */
async function conduitAs(req: Request, unable: (status?: number) => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unable(503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: assessment: the person's access could not be prepared (502)");
    unable();
    return undefined;
  }
}

const context = (caseId: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  title: ASSESSMENT_WORDS.title,
  page: "assessment",
  words: ASSESSMENT_WORDS,
  caseHref: caseHref(caseId),
  view,
  ...extra,
});

const ended = (res: Response, caseId: string): void =>
  void res.status(401).render("assessment", context(caseId, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
const unreadable = (res: Response, caseId: string, status = 502): void => void res.status(status).render("assessment", context(caseId, { kind: "unreadable" }));
const writeFailed = (res: Response, caseId: string, viewId: string | undefined, status = 502): void =>
  void res
    .status(status)
    .render("assessment", context(caseId, { kind: "write-failed" }, { title: ASSESSMENT_WORDS.writeFailedTitle, pageHref: assessmentHref(caseId, viewId) }));

// ------------------------------------------------------------------------------------------------ the forms' view

interface Choice {
  value: string;
  label: string;
  id: string;
  checked: boolean;
}

/** Options as checkboxes or radios: ids from the field's own (`judgement-band-1`, …), ticked as typed. */
const choicesOf = (field: string, options: { value: string; label: string }[], ticked: readonly string[]): Choice[] =>
  options.map((o, i) => ({ value: o.value, label: o.label, id: `${field}-${i + 1}`, checked: ticked.includes(o.value) }));

type FormsView =
  | { kind: "not-offered" }
  | { kind: "rights-unread" }
  | { kind: "unread" }
  | {
      kind: "offered";
      action: string;
      chooser: { caseId: string; choices: (ViewChoice & { selected: boolean })[] };
      evidence: Evidence;
      judgement: { statement: string; bands: Choice[]; supporting: Choice[]; contradicting: Choice[] };
      gap: { question: string; entities: Choice[] };
      assumption: { statement: string; ifFalse: string; judgements: Choice[] };
      /** Each field's problem, said beside it. */
      beside: Record<string, string>;
    };

function offered(caseId: string, viewId: string | undefined, lists: Lists, bands: string[], choices: ViewChoice[], evidence: Evidence, over: Over | undefined): FormsView {
  // What was typed is kept only on the form it was typed in; the other two are drawn blank.
  const typed = (action: Action): Typed | undefined => (over?.typed.action === action ? over.typed : undefined);
  const nodes = evidence.kind === "listed" ? evidence.nodes : [];
  const j = typed("judgement");
  const g = typed("gap");
  const a = typed("assumption");
  const beside: Record<string, string> = {};
  for (const problem of over?.problems ?? []) beside[problem.field] ??= problem.text;
  return {
    kind: "offered",
    action: assessmentHref(caseId, viewId),
    chooser: { caseId, choices: choices.map((c) => ({ ...c, selected: c.id === viewId })) },
    evidence,
    judgement: {
      statement: j?.text["statement"] ?? "",
      bands: choicesOf("judgement-band", bands.map((b) => ({ value: b, label: b })), j ? [j.text["band"] ?? ""] : []),
      supporting: choicesOf("judgement-supporting", nodes, j?.ticked["supporting"] ?? []),
      contradicting: choicesOf("judgement-contradicting", nodes, j?.ticked["contradicting"] ?? []),
    },
    gap: { question: g?.text["question"] ?? "", entities: choicesOf("gap-entities", nodes, g?.ticked["entities"] ?? []) },
    assumption: {
      statement: a?.text["statement"] ?? "",
      ifFalse: a?.text["if_false"] ?? "",
      judgements: choicesOf("assumption-judgements", lists.shown.map((s) => ({ value: s.id, label: s.statement })), a?.ticked["judgements"] ?? []),
    },
    beside,
  };
}

// ------------------------------------------------------------------------------------------------ the page

type Read = { body: unknown } | { answered: true };

/** One read: its body when it is a `200`; otherwise the page has answered (`ended`, the 404 page or "could not be read") unless
 * `soft`, when `undefined` says the read gave nothing to draw from and the caller says so in its own place. */
async function readOne(res: Response, conduit: Conduit, caseId: string, path: string, soft = false): Promise<Read | undefined> {
  const reply: Reply | undefined = await ask(conduit, { path });
  if (reply?.status === 200) return { body: reply.json };
  if (reply?.status === 401) {
    ended(res, caseId);
    return { answered: true };
  }
  if (reply !== undefined && refused(reply) && !soft) {
    notFound(res);
    return { answered: true };
  }
  if (soft) return undefined;
  unreadable(res, caseId);
  return { answered: true };
}

/** The page, read afresh: the lists, the rights, and for a holder of `record_assessment` the forms and their evidence. */
async function drawPage(req: Request, res: Response, conduit: Conduit, caseId: string, viewId: string | undefined, over?: Over): Promise<void> {
  const bodies: unknown[] = [];
  for (const what of ["judgements", "gaps", "assumptions"]) {
    const read = await readOne(res, conduit, caseId, v1("investigations", caseId, what));
    if (read === undefined || "answered" in read) return;
    bodies.push(read.body);
  }
  const lists = listsOf(bodies[0], bodies[1], bodies[2]);
  if (lists === undefined) return unreadable(res, caseId);

  let forms: FormsView = { kind: "not-offered" };
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended(res, caseId);
  const may = rights?.status === 200 ? mayRecord(rights.json) : undefined;
  if (may === undefined) forms = { kind: "rights-unread" };
  else if (may) {
    forms = { kind: "unread" };
    const drawn = await formsOf(res, conduit, caseId, viewId, lists, over);
    if (drawn === "answered") return;
    if (drawn !== undefined) forms = drawn;
  }

  // What the last form recorded, said once: taken from the session as the page is drawn.
  const done = req.session.assessmentDone;
  let said: string | undefined;
  if (done !== undefined && done.caseId === caseId && over === undefined) {
    said = ASSESSMENT_WORDS.done[done.done];
    delete req.session.assessmentDone;
  }
  const problems = over === undefined ? [] : [...over.problems.map((p) => ({ text: p.text, href: p.href })), ...(over.pageProblem ? [{ text: over.pageProblem, href: "#record" }] : [])];
  res.status(over?.status ?? 200).render(
    "assessment",
    context(caseId, { kind: "page", lists, forms }, { said, problems, title: problems.length > 0 ? `${ASSESSMENT_WORDS.errorPrefix} ${ASSESSMENT_WORDS.title}` : ASSESSMENT_WORDS.title }),
  );
}

/** The forms, for a holder of `record_assessment`: the yardstick, the views, and the chosen view, each read once. `undefined` when one
 * of them gave nothing to draw from (said in the forms' place); `"answered"` when the page has answered. */
async function formsOf(res: Response, conduit: Conduit, caseId: string, viewId: string | undefined, lists: Lists, over: Over | undefined): Promise<FormsView | "answered" | undefined> {
  const yardstick = await readOne(res, conduit, caseId, v1("yardstick"), true);
  if (yardstick !== undefined && "answered" in yardstick) return "answered";
  const bands = yardstick === undefined ? undefined : bandsOf(yardstick.body);
  if (bands === undefined) return undefined;
  const listed = await readOne(res, conduit, caseId, v1("investigations", caseId, "views"), true);
  if (listed !== undefined && "answered" in listed) return "answered";
  const choices = listed === undefined ? undefined : viewChoices(caseId, listed.body);
  if (choices === undefined) return undefined;
  let evidence: Evidence = { kind: "none" };
  if (viewId !== undefined) {
    const reply = await ask(conduit, { path: v1("investigations", caseId, "views", viewId) });
    if (reply?.status === 401) {
      ended(res, caseId);
      return "answered";
    }
    if (reply?.status === 409) {
      const tooLarge = evidenceTooLarge(reply.json);
      if (tooLarge === undefined) return undefined;
      evidence = tooLarge;
    } else if (reply !== undefined && refused(reply)) {
      // A view the reader may not see, another case's, or none: not there.
      notFound(res);
      return "answered";
    } else {
      const opened = reply?.status === 200 ? evidenceOf(reply.json) : undefined;
      if (opened === undefined) return undefined;
      evidence = opened;
    }
  }
  return offered(caseId, viewId, lists, bands, choices, evidence, over);
}

/** The address's values: a case once, as a plain value, and a view, when named, the same; on a post nothing else. */
function addressOf(req: Request, strict: boolean): { caseId: string; viewId: string | undefined } | undefined {
  const caseId = req.query["case"];
  const viewId = req.query["view"];
  if (!plain(caseId)) return undefined;
  if (viewId !== undefined && !plain(viewId)) return undefined;
  if (strict && Object.keys(req.query).some((key) => key !== "case" && key !== "view")) return undefined;
  return { caseId, viewId: viewId as string | undefined };
}

async function assessmentGet(req: Request, res: Response): Promise<void> {
  const address = addressOf(req, false);
  if (address === undefined) return notFound(res);
  const conduit = await conduitAs(req, (status) => unreadable(res, address.caseId, status));
  if (conduit === undefined) return;
  await drawPage(req, res, conduit, address.caseId, address.viewId);
}

async function assessmentPost(req: Request, res: Response): Promise<void> {
  const address = addressOf(req, true);
  const typed = typedOf(req.body);
  // A post that is none of the page's forms: not there, and nothing is asked.
  if (address === undefined || typed === undefined) return notFound(res);
  const { caseId, viewId } = address;
  const conduit = await conduitAs(req, (status) => writeFailed(res, caseId, viewId, status));
  if (conduit === undefined) return;

  // The band is checked against the yardstick's own words before anything is sent: the route takes any text.
  let bands: string[] = [];
  if (typed.action === "judgement") {
    const yardstick = await ask(conduit, { path: v1("yardstick") });
    if (yardstick?.status === 401) return ended(res, caseId);
    const read = yardstick?.status === 200 ? bandsOf(yardstick.json) : undefined;
    if (read === undefined) return writeFailed(res, caseId, viewId);
    bands = read;
  }
  const problems = problemsOf(typed, bands);
  // What was typed is wrong: the page again, the problems said against their fields, and nothing sent.
  if (problems.length > 0) return drawPage(req, res, conduit, caseId, viewId, { status: 422, typed, problems });

  const call = bodyOf(caseId, typed);
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, call.path), json: call.json });
  if (reply === undefined || reply.status >= 500) return writeFailed(res, caseId, viewId);
  if (reply.status === 401) return ended(res, caseId);
  if (reply.status >= 200 && reply.status < 300) {
    req.session.assessmentDone = { caseId, done: typed.action };
    res.redirect(303, assessmentHref(caseId, viewId));
    return;
  }
  if (reply.status === 422) {
    const problem = refusalOf(typed, reply.json);
    return drawPage(req, res, conduit, caseId, viewId, problem === undefined ? { status: 422, typed, problems: [], pageProblem: ASSESSMENT_WORDS.refusedWrite } : { status: 422, typed, problems: [problem] });
  }
  // No right, below Editor, no level, another unit, no such case: a page that is not there, and nothing said saved.
  notFound(res);
}

export const assessmentPage: PageModule = {
  id: "assessment-export",
  path: "/cases/assessment",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await assessmentPost(req, res);
    else await assessmentGet(req, res);
  },
};
