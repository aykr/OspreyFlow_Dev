/**
 * A case's assessment, a page of the GOV.UK tree (slices AE1 and AE2; ADR-152 decisions 1, 4, 5, 6, 7 and 12; FUNCTIONS row
 * `assessment-export`, its first two parts; scenario AS; the owner's answers E-1 (a) and E-2 of 29 November 2026):
 *
 *   GET  /cases/assessment?case=<id>[&view=<id>]   the case's judgements, then its gaps, then its assumptions, then the reader's rights;
 *                            for a holder of `record_assessment` the yardstick, and for a holder of it or of `export` the case's saved
 *                            views and, with a view chosen, that view opened: its nodes the forms' evidence, and the export's selection
 *   POST /cases/assessment?case=<id>[&view=<id>]   one of the three forms (`action` judgement, gap or assumption): the yardstick read to
 *                            check the band, then one save, then a `303` back to the page; or the export (`action` export, slice AE2):
 *                            the view opened, the threshold, for the report the lists, the yardstick and the cases' list, then one
 *                            `POST …/export`, whose `200` is answered with the file itself
 *
 * The address is the cases page's query form (`cases.ts`; the owner's ruling of 26 November 2026), not `/cases/{id}/assessment`: a page's
 * path is a plain path and one page is one row in a tree (`pages.ts`, decision 6). The view is in the query, never in a form's body: it
 * says where the evidence, and the export's selection, come from, and is no part of any save's body.
 *
 * It reads and writes through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the
 * browser's. The Conduit authorises every call and chooses what the reader is shown (rules 3 and 4): a judgement whose supporting
 * evidence the reader may not see is not sent (ADR-046), nor a gap's entity or an assumption's judgement they may not see, and a view
 * opened holds only what they may see. This page checks no level of its own, filters nothing after an answer, and counts nothing but
 * the lists it was sent. **The forms and the export are offers, never the control**: they are drawn for a holder of the right
 * (`GET /v1/me/rights`), and a write or an export is sent whoever posts it, the route deciding (its right, then the case's Editor gate,
 * then for an export its handling gate and the override's own right).
 *
 * **A write is post, then `303` to a `GET`**, so a reload sends nothing again; a plain form with no script. **An export is post, and its
 * answer is the file** (`Content-Disposition: attachment`), never a `303`: the export is one ledgered event, and no `GET` exports.
 * The anti-forgery check (`csrf.ts`) runs before this handler, and the form is never passed on: each call's body is built field by
 * field (`bodyOf`, `exportBodyOf`), and an export's items carry each `handling` exactly as the view route sent it. What was recorded is
 * held in the session for the page to say once, never in the address; the export's file is kept nowhere.
 *
 * What the page answers:
 *  - a `case` that is not a plain value named once, a `view` named but not a plain value named once, and on a post any other query
 *    value or a body that is none of the page's forms: the 404 page of a path nothing serves, and nothing is asked;
 *  - a refusal for want of a right (a route's 403 `right_required`, on a read, a save or an export): a 403 naming the right and saying
 *    to ask an administrator (0.7.5, REQ-044), true of the person whatever the case;
 *  - a read otherwise refused (any 4xx but a 401: no level, another unit and no such case are the route's one 404), a view the reader
 *    may not see, and a write or an export the Conduit refuses for a right, a level or the case (any
 *    4xx but a 401 or a 422, and the editor gate's 403 on a save): the same 404 page, with none of the Conduit's words and nothing said
 *    saved; an export refused by the editor gate says "Only an editor of this case can export." (a 403);
 *  - a 401 from any call: the Studio's words, to sign in again;
 *  - a form whose fields are wrong: the page again (a 422) with the GOV.UK error summary, each problem by its field, what was typed
 *    kept, and nothing sent; a save the route refuses for a citation or a link it cannot confirm: the same, said in the page's words;
 *    a blocked export: the page again (a 422) naming each blocked item and its reason, with the override's form for a holder of
 *    `export_override` when the originator's sign-off is all that blocks it; any other 422: the page's words for the whole form;
 *  - a save or an export that fails, or is not answered, or a read before it unread: nothing was saved, or exported (a 502);
 *  - rights that cannot be read: no form, and it is said; the yardstick, the views or the chosen view unread: no form, and it is said;
 *  - a view past the working-set cap: its figure and the three options in words, no evidence listed and nothing to export (rule 2);
 *  - the lists failing, not answered, or answered in a shape the page cannot read (the strict reader, `views/assessmentWords.ts`):
 *    could not be read (a 502), with no table and no form (rule 2).
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/assessment` as a path nothing serves. Its id is
 * the `assessment-export` row's, whose route stays empty until AE3's chart makes the function whole.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain, refused } from "./cases.js";
import { conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { exportFileOf } from "./views/assessmentExport.js";
import type { ReportInput } from "./views/assessmentExport.js";
import {
  ASSESSMENT_WORDS,
  EXPORT_KINDS,
  assessmentHref,
  bandsOf,
  blockedOf,
  bodyOf,
  caseEntryOf,
  evidenceOf,
  evidenceTooLarge,
  exportBodyOf,
  listsOf,
  offersOf,
  problemsOf,
  refusalOf,
  resultOf,
  selectionOf,
  thresholdOf,
  typedOf,
  viewChoices,
} from "./views/assessmentWords.js";
import type { Action, Blocked, Evidence, ExportKind, Lists, Problem, Typed, ViewChoice } from "./views/assessmentWords.js";
import { caseGraphHref, caseHref } from "./views/casesWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** What the assessment page's last form recorded, for the case it was recorded in (slice AE1): said once, then forgotten. */
    assessmentDone?: { caseId: string; done: Exclude<Action, "export"> };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** What a post brings to the page drawn again: its status, what was typed, what is wrong with it, and an export's blocked items. */
interface Over {
  status: number;
  typed: Typed;
  problems: Problem[];
  /** A problem with the whole form, said in the error summary with no field to link to. */
  pageProblem?: string;
  blocked?: Blocked;
}

type Offers = { record: boolean; export: boolean; override: boolean };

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
/** REQ-044: a refusal for want of a right, naming it, with the way back to the case; true of the person whatever the case. */
const needsRight = (res: Response, caseId: string, right: string): void => {
  const doing = (ASSESSMENT_WORDS.rightDoing as Record<string, string>)[right] ?? ASSESSMENT_WORDS.rightDoingOther;
  res.status(403).render("assessment", context(caseId, { kind: "right" }, { title: RIGHT_NEEDED_WORDS.title, caseHref: caseGraphHref(caseId), needed: rightNeeded(right, doing, { text: ASSESSMENT_WORDS.toCase, href: caseGraphHref(caseId) }) }));
};
/** A refusal: the right named when it is one (REQ-044), otherwise the page of a path nothing serves. */
const refuse = (res: Response, caseId: string, reply: Reply): void => {
  const right = rightRequired(reply.status, reply.json);
  return right === undefined ? notFound(res) : needsRight(res, caseId, right);
};
/** A write, or an export, that was not carried out: said, with the way back to the page. */
const notDone = (res: Response, caseId: string, viewId: string | undefined, exporting: boolean, status = 502): void =>
  void res.status(status).render(
    "assessment",
    context(caseId, { kind: "write-failed", says: exporting ? ASSESSMENT_WORDS.exportFailed : ASSESSMENT_WORDS.writeFailed, heading: exporting ? ASSESSMENT_WORDS.exportFailedTitle : ASSESSMENT_WORDS.writeFailedTitle }, {
      title: exporting ? ASSESSMENT_WORDS.exportFailedTitle : ASSESSMENT_WORDS.writeFailedTitle,
      pageHref: assessmentHref(caseId, viewId),
    }),
  );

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

interface RecordForms {
  judgement: { statement: string; bands: Choice[]; supporting: Choice[]; contradicting: Choice[] };
  gap: { question: string; entities: Choice[] };
  assumption: { statement: string; ifFalse: string; judgements: Choice[] };
}

interface ExportPart {
  /** Why nothing can be exported yet (no view, an empty one, one past the cap); `undefined` when the form is drawn. */
  note: string | undefined;
  lede: string | undefined;
  kinds: Choice[];
  blocked: Blocked | undefined;
  /** The override's form for a holder of `export_override`; for anyone else its sentence; neither when nothing asks for it. */
  override: { kind: string; justification: string; reference: string } | "not-yours" | undefined;
}

type FormsView =
  | { kind: "not-offered" }
  | { kind: "rights-unread" }
  | { kind: "unread" }
  | {
      kind: "offered";
      action: string;
      chooser: { caseId: string; choices: (ViewChoice & { selected: boolean })[] };
      evidence: Evidence;
      record: RecordForms | undefined;
      exporting: ExportPart | undefined;
      /** Each field's problem, said beside it. */
      beside: Record<string, string>;
    };

function exportPart(evidence: Evidence, offers: Offers, over: Over | undefined): ExportPart {
  const typed = over?.typed.action === "export" ? over.typed : undefined;
  const kinds = choicesOf("export-kind", EXPORT_KINDS.map((k) => ({ value: k, label: ASSESSMENT_WORDS.kinds[k] })), typed ? [typed.text["kind"] ?? ""] : []);
  const note =
    evidence.kind === "none" ? ASSESSMENT_WORDS.exportNoView : evidence.kind === "too-large" ? ASSESSMENT_WORDS.exportTooLarge : evidence.nodes.length === 0 ? ASSESSMENT_WORDS.exportEmpty : undefined;
  const blocked = over?.blocked;
  // The override's form follows a block only the originator's sign-off makes, or its own fields sent wrong.
  const asked = blocked?.overridable === true || (typed?.override === true && (over?.problems.length ?? 0) > 0);
  const override = !asked || typed === undefined ? undefined : offers.override ? { kind: typed.text["kind"] ?? "", justification: typed.text["justification"] ?? "", reference: typed.text["originator_reference"] ?? "" } : "not-yours";
  return { note, lede: evidence.kind === "listed" ? ASSESSMENT_WORDS.exportLede(evidence.name) : undefined, kinds, blocked, override };
}

function offered(caseId: string, viewId: string | undefined, lists: Lists, bands: string[] | undefined, choices: ViewChoice[], evidence: Evidence, offers: Offers, over: Over | undefined): FormsView {
  // What was typed is kept only on the form it was typed in; the others are drawn blank.
  const typed = (action: Action): Typed | undefined => (over?.typed.action === action ? over.typed : undefined);
  const nodes = evidence.kind === "listed" ? evidence.nodes : [];
  const j = typed("judgement");
  const g = typed("gap");
  const a = typed("assumption");
  const beside: Record<string, string> = {};
  for (const problem of over?.problems ?? []) beside[problem.field] ??= problem.text;
  const record: RecordForms | undefined =
    offers.record && bands !== undefined
      ? {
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
        }
      : undefined;
  return {
    kind: "offered",
    action: assessmentHref(caseId, viewId),
    chooser: { caseId, choices: choices.map((c) => ({ ...c, selected: c.id === viewId })) },
    evidence,
    record,
    exporting: offers.export ? exportPart(evidence, offers, over) : undefined,
    beside,
  };
}

// ------------------------------------------------------------------------------------------------ the page

type Read = { body: unknown } | { answered: true };

/** One read: its body when it is a `200`; otherwise the page has answered (`ended`, the 404 page or `unable`) unless `soft`, when
 * `undefined` says the read gave nothing to draw from and the caller says so in its own place. */
async function readOne(res: Response, conduit: Conduit, caseId: string, path: string, soft = false, unable: () => void = () => unreadable(res, caseId)): Promise<Read | undefined> {
  const reply: Reply | undefined = await ask(conduit, { path });
  if (reply?.status === 200) return { body: reply.json };
  if (reply?.status === 401) {
    ended(res, caseId);
    return { answered: true };
  }
  if (reply !== undefined && refused(reply) && !soft) {
    refuse(res, caseId, reply);
    return { answered: true };
  }
  if (soft) return undefined;
  unable();
  return { answered: true };
}

/** The three lists, each read once, in order: the judgements' read first, so the Conduit's gate decides before anything else is asked. */
async function readLists(res: Response, conduit: Conduit, caseId: string, unable?: () => void): Promise<{ lists: Lists; bodies: unknown[] } | undefined> {
  const bodies: unknown[] = [];
  for (const what of ["judgements", "gaps", "assumptions"]) {
    const read = await readOne(res, conduit, caseId, v1("investigations", caseId, what), false, unable);
    if (read === undefined || "answered" in read) return undefined;
    bodies.push(read.body);
  }
  const lists = listsOf(bodies[0], bodies[1], bodies[2]);
  if (lists === undefined) {
    (unable ?? (() => unreadable(res, caseId)))();
    return undefined;
  }
  return { lists, bodies };
}

/** The page, read afresh: the lists, the rights, and for a holder of a right its forms and their evidence. */
async function drawPage(req: Request, res: Response, conduit: Conduit, caseId: string, viewId: string | undefined, over?: Over): Promise<void> {
  const read = await readLists(res, conduit, caseId);
  if (read === undefined) return;
  const { lists } = read;

  let forms: FormsView = { kind: "not-offered" };
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended(res, caseId);
  const offers = rights?.status === 200 ? offersOf(rights.json) : undefined;
  if (offers === undefined) forms = { kind: "rights-unread" };
  else if (offers.record || offers.export) {
    forms = { kind: "unread" };
    const drawn = await formsOf(res, conduit, caseId, viewId, lists, offers, over);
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
  // The error summary links only to fields, each said at its field too (REQ-008). A problem with the whole form, and a blocked export,
  // are said above the page in plain words with what to do (0.7.5 batch 3, slice A1: they were summary lines linked to a heading).
  const problems = over === undefined ? [] : over.problems.map((p) => ({ text: p.text, href: p.href }));
  const formProblem = over?.pageProblem ?? over?.blocked?.intro;
  res.status(over?.status ?? 200).render(
    "assessment",
    context(caseId, { kind: "page", lists, forms }, { said, problems, formProblem, title: problems.length > 0 || formProblem !== undefined ? `${ASSESSMENT_WORDS.errorPrefix} ${ASSESSMENT_WORDS.title}` : ASSESSMENT_WORDS.title }),
  );
}

/** The forms, for a holder of `record_assessment` or `export`: the yardstick (for the forms alone), the views, and the chosen view, each
 * read once. `undefined` when one of them gave nothing to draw from (said in the forms' place); `"answered"` when the page has answered. */
async function formsOf(res: Response, conduit: Conduit, caseId: string, viewId: string | undefined, lists: Lists, offers: Offers, over: Over | undefined): Promise<FormsView | "answered" | undefined> {
  let bands: string[] | undefined;
  if (offers.record) {
    const yardstick = await readOne(res, conduit, caseId, v1("yardstick"), true);
    if (yardstick !== undefined && "answered" in yardstick) return "answered";
    bands = yardstick === undefined ? undefined : bandsOf(yardstick.body);
    if (bands === undefined) return undefined;
  }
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
  return offered(caseId, viewId, lists, bands, choices, evidence, offers, over);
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

/** One of the three forms (slice AE1): the band checked against the yardstick, one save, then a `303` back. */
async function recordPost(req: Request, res: Response, conduit: Conduit, caseId: string, viewId: string | undefined, typed: Typed): Promise<void> {
  // The band is checked against the yardstick's own words before anything is sent: the route takes any text.
  let bands: string[] = [];
  if (typed.action === "judgement") {
    const yardstick = await ask(conduit, { path: v1("yardstick") });
    if (yardstick?.status === 401) return ended(res, caseId);
    const read = yardstick?.status === 200 ? bandsOf(yardstick.json) : undefined;
    if (read === undefined) return notDone(res, caseId, viewId, false);
    bands = read;
  }
  const problems = problemsOf(typed, bands);
  // What was typed is wrong: the page again, the problems said against their fields, and nothing sent.
  if (problems.length > 0) return drawPage(req, res, conduit, caseId, viewId, { status: 422, typed, problems });

  const call = bodyOf(caseId, typed);
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, call.path), json: call.json });
  if (reply === undefined || reply.status >= 500) return notDone(res, caseId, viewId, false);
  if (reply.status === 401) return ended(res, caseId);
  if (reply.status >= 200 && reply.status < 300) {
    req.session.assessmentDone = { caseId, done: typed.action as Exclude<Action, "export"> };
    res.redirect(303, assessmentHref(caseId, viewId));
    return;
  }
  if (reply.status === 422) {
    const problem = refusalOf(typed, reply.json);
    return drawPage(req, res, conduit, caseId, viewId, problem === undefined ? { status: 422, typed, problems: [], pageProblem: ASSESSMENT_WORDS.refusedWrite } : { status: 422, typed, problems: [problem] });
  }
  // No right: named (REQ-044). Below Editor, no level, another unit, no such case: a page that is not there, and nothing said saved.
  refuse(res, caseId, reply);
}

/** The export (slice AE2): the selection and what the file needs read afresh, one `POST …/export`, and its `200` answered with the file. */
async function exportPost(req: Request, res: Response, conduit: Conduit, caseId: string, viewId: string | undefined, typed: Typed): Promise<void> {
  const failed = (): void => notDone(res, caseId, viewId, true);
  const problems = problemsOf(typed, []);
  if (viewId === undefined) return drawPage(req, res, conduit, caseId, viewId, { status: 422, typed, problems, pageProblem: ASSESSMENT_WORDS.exportNoView });
  if (problems.length > 0) return drawPage(req, res, conduit, caseId, viewId, { status: 422, typed, problems });
  const kind = typed.text["kind"] as ExportKind;

  // The selection: the chosen view as the route sends it now, every node and link of it.
  const opened = await ask(conduit, { path: v1("investigations", caseId, "views", viewId) });
  if (opened?.status === 401) return ended(res, caseId);
  if (opened?.status === 409) return drawPage(req, res, conduit, caseId, viewId, { status: 422, typed, problems: [], pageProblem: ASSESSMENT_WORDS.exportTooLarge });
  if (opened !== undefined && refused(opened)) return refuse(res, caseId, opened);
  const selection = opened?.status === 200 ? selectionOf(opened.json) : undefined;
  if (selection === undefined) return failed();
  if (selection.items.length === 0) return drawPage(req, res, conduit, caseId, viewId, { status: 422, typed, problems: [], pageProblem: ASSESSMENT_WORDS.exportEmpty });

  const threshold = await readOne(res, conduit, caseId, v1("investigations", caseId, "resolution", "threshold"), false, failed);
  if (threshold === undefined || "answered" in threshold) return;
  const resolution = thresholdOf(threshold.body);
  if (resolution === undefined) return failed();

  // For the report: the judgements (all of them go to the gate), the gaps, the assumptions and the yardstick, read afresh, and the case's
  // name from the reader's cases (a list that cannot be read names the report by the case's id, as the React panel does).
  let report: ReportInput | undefined;
  let judgementIds: string[] = [];
  if (kind === "report") {
    const read = await readLists(res, conduit, caseId, failed);
    if (read === undefined) return;
    const yardstick = await readOne(res, conduit, caseId, v1("yardstick"), false, failed);
    if (yardstick === undefined || "answered" in yardstick) return;
    if (bandsOf(yardstick.body) === undefined) return failed();
    const cases = await ask(conduit, { path: v1("investigations") });
    if (cases?.status === 401) return ended(res, caseId);
    const [judgements, gaps, assumptions] = read.bodies.map((body, i) => (body as Record<string, Record<string, unknown>[]>)[["judgements", "gaps", "assumptions"][i] as string] ?? []);
    judgementIds = read.lists.shown.map((s) => s.id);
    report = {
      judgements: judgements ?? [],
      gaps: gaps ?? [],
      assumptions: assumptions ?? [],
      yardstick: yardstick.body as ReportInput["yardstick"],
      caseEntry: cases?.status === 200 ? caseEntryOf(caseId, cases.json) : undefined,
    };
  }

  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "export"), json: exportBodyOf(typed, selection, judgementIds, resolution) });
  if (reply === undefined || reply.status >= 500) return failed();
  if (reply.status === 401) return ended(res, caseId);
  if (reply.status === 200) {
    const result = resultOf(reply.json);
    if (result === undefined) return failed();
    const file = exportFileOf(kind, result, selection, report);
    // The answer is the file, made once and kept nowhere: not in the session, not in a log, never sent again.
    res.status(200).set({ "Content-Type": file.type, "Content-Disposition": `attachment; filename="${file.name}"`, "Cache-Control": "no-store" }).send(file.bytes);
    return;
  }
  if (reply.status === 422) {
    const blocked = blockedOf(reply.json);
    return drawPage(req, res, conduit, caseId, viewId, blocked === undefined ? { status: 422, typed, problems: [], pageProblem: ASSESSMENT_WORDS.exportRefused } : { status: 422, typed, problems: [], blocked });
  }
  // The route's right (REQ-044): named.
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return needsRight(res, caseId, right);
  // The case's Editor gate (its 403 carries words, not a right): the reader may see the case, so the page says why.
  const detail = (reply.json as { detail?: unknown } | undefined)?.detail;
  if (reply.status === 403 && typeof detail === "string") {
    return void res.status(403).render("assessment", context(caseId, { kind: "editor-only" }, { title: ASSESSMENT_WORDS.editorOnlyTitle, pageHref: assessmentHref(caseId, viewId) }));
  }
  // Below Editor without words, no level, another unit, no such case: a page that is not there, and nothing exported.
  notFound(res);
}

async function assessmentPost(req: Request, res: Response): Promise<void> {
  const address = addressOf(req, true);
  const typed = typedOf(req.body);
  // A post that is none of the page's forms: not there, and nothing is asked.
  if (address === undefined || typed === undefined) return notFound(res);
  const { caseId, viewId } = address;
  const exporting = typed.action === "export";
  const conduit = await conduitAs(req, (status) => notDone(res, caseId, viewId, exporting, status));
  if (conduit === undefined) return;
  if (exporting) await exportPost(req, res, conduit, caseId, viewId, typed);
  else await recordPost(req, res, conduit, caseId, viewId, typed);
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
