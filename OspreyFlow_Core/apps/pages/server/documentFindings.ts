/**
 * A document's findings, by form (slice GG3f2; FC10 step 3: R94, "document findings and marked words become suggestions placed on the
 * board, never data"; the conductor's C-0529; ADR-094; ADR-098 decision 3; FUNCTIONS row `documents`; scenario DR's rows DR50 to DR65):
 *
 *   GET  /cases/document?case=<case>&document=<document>&findings=1                  the document's read (its text, once, for the quotes),
 *                                                                                    `GET /v1/me/rights`, `GET /v1/investigations`, then for
 *                                                                                    a holder of `extract_files` its findings, each once
 *   GET  …&findings=1&place=<finding>                                                 *Place on the board*: the person's own boards (`GET /v1/me`,
 *                                                                                    the case's boards) and what the board offers for the marking
 *                                                                                    and the grading (the first of them, opened)
 *   GET  …&findings=1&dismiss=<finding>                                               *Dismiss*: an optional reason
 *   POST /cases/document?case=<case>&document=<document>                             url-encoded, `action` findings-quick, findings-deep,
 *                                                                                    findings-place or findings-dismiss: one call, then a `303`
 *
 * In the reader page's own row and address, as the mark page is (`documentDesignate.ts`): the reader's page keeps its one read. A
 * finding is a **suggestion** (R94): it becomes data only by being placed on a board (`POST …/candidates/{id}/place`, drawn there as
 * Added with the document as its evidence), and the Conduit has closed the two accept routes, so this page offers neither (rule 5: nothing
 * here confirms). The findings are shown to a holder of `extract_files` (the list's own right); *Dismiss* is offered at the Editor level
 * or above and *Place on the board* also to a holder of `submit_data` (a drawing): offers, the routes deciding. The place form takes
 * three fields, all required and none defaulted: which of the person's **own** boards (the chooser's read of them, `boardsFromGraph.ts`),
 * and the marking and the grading as the board's own add form draws them (`boardsDraw.ts`'s `assertedFields`, from one opened board).
 * The board's own refusal (`refusalOf`, in the board's words) is said at the form with the choices kept. *Deep read* is a model's call: it
 * carries GA1b's own sixteen-minute bound (`Call.deadline`, `MODEL_DEADLINE_MS`), never the upstream bound, and its passing is said in
 * GA1b's words. Who placed or dismissed a finding is drawn by name; no account, board, item or finding id is drawn as words (rule 7).
 */
import type { Request, Response } from "express";

import { MODEL_DEADLINE_MS, MODEL_DEADLINE_WORDS } from "@ospreyflow/glass-shared";

import { SessionEnded } from "./accessToken.js";
import { refusalOf } from "./boardsDraw.js";
import type { Kept, Problem } from "./boardsDraw.js";
import { assertedFields } from "./boardsDraw.js";
import { ConduitDeadline, ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { BOARDS_WORDS, boardHref, boardRowsOf, boardView, boardsHref, meIdOf } from "./views/boardsWords.js";
import { documentHref } from "./views/documentWords.js";
import { FINDINGS_WORDS, MAX_REASON, editorOf, findingsOf, findingsPostOf, holdsRight, plainId, reasonLength, readerTextOf } from "./views/documentFindingsWords.js";
import type { FindingRow, FindingsPost } from "./views/documentFindingsWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** What the findings page's last form did, for its document (slice GG3f2): said once, then forgotten. */
    findingsDone?: { document: string; said: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** The bound a model's call waits: the runtime's timer, or a test's own (`app.locals["askDeadline"]`, GA1b's). */
type Deadline = (ms: number) => AbortSignal;

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
export const findingsHref = (caseId: string, documentId: string): string => `${documentHref(caseId, documentId)}&findings=1`;
const placeHref = (caseId: string, documentId: string, id: string): string => `${findingsHref(caseId, documentId)}&place=${encodeURIComponent(id)}`;
const dismissHref = (caseId: string, documentId: string, id: string): string => `${findingsHref(caseId, documentId)}&dismiss=${encodeURIComponent(id)}`;
const PARTS = ["source", "intelligence", "handling"] as const;

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    // A model's call past its own bound is said as such, never as a Conduit that could not be reached (it extends that error).
    if (error instanceof ConduitUnreachable && !(error instanceof ConduitDeadline)) return undefined;
    throw error;
  }
}

/** What every answer of this page is drawn with. */
interface Ctx {
  req: Request;
  res: Response;
  conduit: Conduit;
  caseId: string;
  documentId: string;
}

const context = (c: Pick<Ctx, "caseId" | "documentId">, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  title: FINDINGS_WORDS.title,
  page: "document",
  words: FINDINGS_WORDS,
  boardsWords: BOARDS_WORDS,
  documentHref: documentHref(c.caseId, c.documentId),
  findingsHref: findingsHref(c.caseId, c.documentId),
  formAction: documentHref(c.caseId, c.documentId),
  view,
  ...extra,
});

const draw = (c: Ctx, status: number, view: unknown, extra: Record<string, unknown> = {}): void => void c.res.status(status).render("document-findings", context(c, view, extra));
const ended = (c: Ctx): void => draw(c, 401, { kind: "ended" }, { ended: refusalWords(401, undefined, "") });

/** REQ-044: a refusal for want of a right, naming it, with the way back to the document; true of the person whatever the case. */
const needsRight = (c: Ctx, right: string, doing: string = FINDINGS_WORDS.rightDoing): void =>
  draw(c, 403, { kind: "right" }, { title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, doing, { text: FINDINGS_WORDS.toDocument, href: documentHref(c.caseId, c.documentId) }) });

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
    settings.log("pages: findings: the person's access could not be prepared (502)");
    unable();
    return undefined;
  }
}

/** What the findings page reads, once: the document (its gate and its text), the rights, the level, then the findings. */
interface Loaded {
  named: string | undefined;
  rows: FindingRow[];
  /** At the Editor level or above: Dismiss is offered. */
  act: boolean;
  /** Holds `submit_data`: Place on the board is offered. */
  submit: boolean;
}

/** The reads of the page, as the person; `undefined` once the page has answered (the 404 page, a right named, an ended session, a failure). */
async function load(c: Ctx): Promise<Loaded | undefined> {
  const read = await ask(c.conduit, { path: v1("investigations", c.caseId, "documents", c.documentId, "reader") });
  if (read?.status === 401) return void ended(c);
  const right = read === undefined ? undefined : rightRequired(read.status, read.json);
  if (right !== undefined) return void needsRight(c, right);
  if (read?.status === 403 || read?.status === 404) return void notFound(c.res);
  const title = read?.status === 200 && typeof read.json === "object" && read.json !== null ? (read.json as Record<string, unknown>)["title"] : undefined;
  if (read?.status !== 200) return void draw(c, 502, { kind: "unreadable" });
  const rights = await ask(c.conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return void ended(c);
  const list = await ask(c.conduit, { path: v1("investigations") });
  if (list?.status === 401) return void ended(c);
  const may = rights?.status === 200 ? holdsRight(rights.json, "extract_files") : undefined;
  const edits = list?.status === 200 ? editorOf(list.json, c.caseId) : undefined;
  const named = typeof title === "string" && title.trim() !== "" ? title : undefined;
  if (may === undefined || edits === undefined) return void draw(c, 200, { kind: "rights-unread", named });
  if (!may) return void needsRight(c, "extract_files");
  const found = await ask(c.conduit, { path: v1("investigations", c.caseId, "ingest", "candidates"), query: { document_id: c.documentId } });
  if (found?.status === 401) return void ended(c);
  // The document's text is read once, here, for every quote of the table: the person's own read of it.
  const rows = found?.status === 200 ? findingsOf(found.json, readerTextOf(read.json)) : undefined;
  if (rows === undefined) return void draw(c, 502, { kind: "list-unread", named });
  return { named, rows, act: edits, submit: holdsRight(rights?.json, "submit_data") === true };
}

/** The findings page, from what was read. A finding the route would not take is `over`'s (a 409), said with what to do. */
function drawList(c: Ctx, loaded: Loaded, over?: { status: number; problem: string; todo?: string }): void {
  const done = c.req.session.findingsDone?.document === c.documentId ? c.req.session.findingsDone : undefined;
  if (done !== undefined && over === undefined) delete c.req.session.findingsDone;
  const rows = loaded.rows.map((r) => {
    const open = loaded.act && r.kind === "suggestion";
    return {
      name: r.name,
      type: r.type,
      where: r.quote === undefined ? FINDINGS_WORDS.noQuote : "\u201C" + r.quote + "\u201D",
      state: r.state,
      placeHref: open && loaded.submit ? placeHref(c.caseId, c.documentId, r.id) : undefined,
      dismissHref: open ? dismissHref(c.caseId, c.documentId, r.id) : undefined,
      // *Show on the board*: the board's own address (`boards.ts`), the case and the board.
      showHref: r.kind === "placed" && r.board !== undefined ? boardHref(c.caseId, r.board) : undefined,
    };
  });
  draw(c, over?.status ?? 200, { kind: "findings", named: loaded.named, rows, act: loaded.act }, { said: over === undefined ? done?.said : undefined, conflict: over?.problem, conflictTodo: over?.todo });
}

async function drawFindings(c: Ctx, over?: { status: number; problem: string }): Promise<void> {
  const loaded = await load(c);
  if (loaded !== undefined) drawList(c, loaded, over);
}

// ------------------------------------------------------------------------------------------------ the forms

interface PlaceView {
  boards: { value: string; text: string; checked: boolean }[];
  boardError: string | undefined;
  fields: ReturnType<typeof assertedFields>;
  scheme: string;
}

/** The place form, from the person's own boards and one opened board's own markings and grades; `undefined` once the page has answered. */
async function placeForm(c: Ctx, loaded: Loaded, finding: FindingRow, kept: Kept, problems: Problem[], status: number): Promise<void> {
  const me = await ask(c.conduit, { path: v1("me") });
  const list = await ask(c.conduit, { path: v1("investigations", c.caseId, "boards") });
  if (me?.status === 401 || list?.status === 401) return ended(c);
  if (list !== undefined && list.status >= 400 && list.status < 500) return notFound(c.res);
  const id = me?.status === 200 ? meIdOf(me.json) : undefined;
  const rows = list?.status === 200 ? boardRowsOf(c.caseId, list.json) : undefined;
  if (id === undefined || rows === undefined) return draw(c, 502, { kind: "boards-unread" });
  // The person's own boards (only a board's creator draws on it), the one they opened last first, then in the list's order.
  const last = c.req.session.lastBoard?.[c.caseId];
  const own = rows.filter((b) => b.createdBy === id);
  const ordered = [...own.filter((b) => b.id === last), ...own.filter((b) => b.id !== last)];
  const first = ordered[0];
  if (first === undefined) return draw(c, 200, { kind: "no-boards", heading: FINDINGS_WORDS.placeTitle(finding.name), toBoards: boardsHref(c.caseId) }, { title: FINDINGS_WORDS.placeTitle(finding.name) });
  // What the board offers for the marking and the grading: one of the person's own boards, opened, as the board's own add form reads it.
  const opened = await ask(c.conduit, { path: v1("investigations", c.caseId, "boards", first.id) });
  if (opened?.status === 401) return ended(c);
  if (opened !== undefined && opened.status >= 400 && opened.status < 500) return notFound(c.res);
  const view = opened?.status === 200 ? boardView(c.caseId, first.id, opened.json) : undefined;
  const drawing = view?.draw;
  if (drawing === undefined || drawing.grades === undefined) return draw(c, 502, { kind: "boards-unread" });
  const fields = assertedFields("place", drawing, kept, drawing.markings, problems, "", "").filter((f) => f.kind === "radios" || f.kind === "grades");
  const said = (field: string): string | undefined => problems.find((p) => p.field === field)?.text;
  const at: Record<string, string> = { board: "#place-board", marking: "#place-marking", grade: "#place-grade-source" };
  const heading = FINDINGS_WORDS.placeTitle(finding.name);
  const view2: PlaceView & Record<string, unknown> = {
    kind: "place",
    heading,
    candidate: finding.id,
    scheme: drawing.grades.scheme,
    boards: ordered.map((b) => ({ value: b.id, text: b.name, checked: kept["board"] === b.id })),
    boardError: said("board"),
    fields,
    errors: problems.map((p) => ({ href: at[p.field] ?? "#place-board", text: p.text })),
  };
  draw(c, status, view2, { title: problems.length > 0 ? `${FINDINGS_WORDS.errorPrefix} ${heading}` : heading });
}

function dismissForm(c: Ctx, finding: FindingRow, reason: string, problems: Problem[], status: number): void {
  const heading = FINDINGS_WORDS.dismissTitle(finding.name);
  draw(c, status, { kind: "dismiss", heading, candidate: finding.id, reason, error: problems[0]?.text, errors: problems.map((p) => ({ href: "#dismiss-reason", text: p.text })) }, { title: problems.length > 0 ? `${FINDINGS_WORDS.errorPrefix} ${heading}` : heading });
}

/** The two forms' own pages, `GET …&findings=1&place=<finding>` and `&dismiss=<finding>`: the same reads as the list, then the form. */
async function formGet(c: Ctx, kind: "place" | "dismiss", id: string): Promise<void> {
  const loaded = await load(c);
  if (loaded === undefined) return;
  // A Viewer, or a finding the person may not see or that is not there: what is told of a path nothing serves (rules 3 and 4).
  const finding = loaded.rows.find((r) => r.id === id);
  if (!loaded.act || finding === undefined) return notFound(c.res);
  // Place is a drawing: it asks `submit_data`, named when it is not held.
  if (kind === "place" && !loaded.submit) return needsRight(c, "submit_data", FINDINGS_WORDS.rightDoingPlace);
  // The owner's ruling of 9 December: one already in the dataset offers no action, so neither form is drawn for it.
  if (finding.kind === "known") return drawList(c, loaded, { status: 409, problem: FINDINGS_WORDS.inDatasetTaken, todo: FINDINGS_WORDS.inDatasetTodo });
  if (finding.kind !== "suggestion") return drawList(c, loaded, { status: 409, problem: FINDINGS_WORDS.notPending });
  if (kind === "place") return placeForm(c, loaded, finding, {}, [], 200);
  dismissForm(c, finding, "", [], 200);
}

/** `GET …&findings=1…`: `document.ts` has checked nothing but that `findings` is named. */
export async function findingsGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const documentId = req.query["document"];
  if (!plain(caseId) || !plain(documentId) || req.query["findings"] !== "1") return notFound(res);
  const keys = Object.keys(req.query);
  const form = ((): { kind: "place" | "dismiss"; id: string } | null | undefined => {
    if (keys.length === 3) return null;
    if (keys.length !== 4) return undefined;
    const [kind, id] = keys.includes("place") ? ["place", req.query["place"]] : keys.includes("dismiss") ? ["dismiss", req.query["dismiss"]] : [undefined, undefined];
    return kind === undefined || !plainId(id) ? undefined : { kind: kind as "place" | "dismiss", id };
  })();
  if (form === undefined) return notFound(res);
  const failed = (status?: number): void => void res.status(status ?? 502).render("document-findings", context({ caseId, documentId }, { kind: "unreadable" }));
  const conduit = await conduitAs(req, failed);
  if (conduit === undefined) return;
  const c: Ctx = { req, res, conduit, caseId, documentId };
  if (form === null) return drawFindings(c);
  await formGet(c, form.kind, form.id);
}

/** Whether a url-encoded post to the reader's address is a findings form's (its `action`), for `document.ts` to hand it here. */
export const isFindingsPost = (body: unknown): boolean =>
  typeof body === "object" && body !== null && typeof (body as Record<string, unknown>)["action"] === "string" && ((body as Record<string, unknown>)["action"] as string).startsWith("findings-");

// ------------------------------------------------------------------------------------------------ the posts

/** The refusals every write shares: a failure, an ended session, a right named, a level, a path nothing serves. `true` when answered. */
function refused(c: Ctx, reply: Reply | undefined, doing: string): boolean {
  if (reply === undefined || reply.status >= 500) {
    draw(c, 502, { kind: "failed" }, { title: FINDINGS_WORDS.failedTitle });
    return true;
  }
  if (reply.status === 401) {
    ended(c);
    return true;
  }
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) {
    needsRight(c, right, doing);
    return true;
  }
  if (reply.status === 403) {
    // Someone else's board: told what they are told of one that is not there. A level: the page's own words.
    const code = typeof reply.json === "object" && reply.json !== null ? (reply.json as Record<string, unknown>)["error"] : undefined;
    if (code === "not_the_boards_creator") notFound(c.res);
    else draw(c, 403, { kind: "cannot-act" });
    return true;
  }
  if (reply.status === 404) {
    notFound(c.res);
    return true;
  }
  return false;
}

const codeOf = (reply: Reply): unknown => (typeof reply.json === "object" && reply.json !== null ? (reply.json as Record<string, unknown>)["error"] : undefined);

/** A finding's name, read again after what was done to it (the post carries none: a name is never taken from the browser). */
async function nameOf(c: Ctx, id: string): Promise<string> {
  const found = await ask(c.conduit, { path: v1("investigations", c.caseId, "ingest", "candidates"), query: { document_id: c.documentId } });
  const rows = found?.status === 200 ? findingsOf(found.json, undefined) : undefined;
  return rows?.find((r) => r.id === id)?.name ?? FINDINGS_WORDS.aFinding;
}

function done(c: Ctx, said: string): void {
  c.req.session.findingsDone = { document: c.documentId, said };
  c.res.redirect(303, findingsHref(c.caseId, c.documentId));
}

/** A place or a dismissal the route says is no longer a suggestion's: the list read again, said with what to do. */
const stale = (c: Ctx, reply: Reply): boolean => reply.status === 409 && codeOf(reply) === "candidate_not_pending";

async function placePost(c: Ctx, post: FindingsPost): Promise<void> {
  const id = post.candidate as string;
  const f = post.fields;
  const kept: Kept = { board: f["board"] ?? "", marking: f["marking"] ?? "", scheme: f["scheme"] ?? "" };
  for (const part of PARTS) kept[`grade.${part}`] = f[`grade.${part}`] ?? "";
  // Each of the three is the person's to choose: none is defaulted, and one missing is said before anything is sent.
  const problems: Problem[] = [];
  if (kept["board"] === "") problems.push({ field: "board", text: FINDINGS_WORDS.needsBoard });
  if (kept["marking"] === "") problems.push({ field: "marking", text: BOARDS_WORDS.needsMarking });
  if (PARTS.some((part) => kept[`grade.${part}`] === "")) problems.push({ field: "grade", text: BOARDS_WORDS.needsGrade });
  const again = async (found: Problem[], status: number): Promise<void> => {
    const loaded = await load(c);
    if (loaded === undefined) return;
    const finding = loaded.rows.find((r) => r.id === id);
    if (!loaded.act || finding === undefined) return notFound(c.res);
    await placeForm(c, loaded, finding, kept, found, status);
  };
  if (problems.length > 0) return again(problems, 422);
  const grading = { ...(kept["scheme"] === "" ? {} : { scheme: kept["scheme"] }), source: kept["grade.source"], intelligence: kept["grade.intelligence"], handling: kept["grade.handling"] };
  const reply = await ask(c.conduit, { method: "POST", path: v1("investigations", c.caseId, "documents", c.documentId, "candidates", id, "place"), json: { board_id: kept["board"], marking: kept["marking"], grading } });
  if (refused(c, reply, FINDINGS_WORDS.rightDoingPlace) || reply === undefined) return;
  if (stale(c, reply)) return drawFindings(c, { status: 409, problem: FINDINGS_WORDS.notPending });
  if (reply.status === 409 || reply.status === 422) {
    // The board's own refusal, in the board's own words, at the field it is about, the choices kept.
    const problem = refusalOf(reply.json);
    const field = problem.field === "marking" || problem.field === "grade" ? problem.field : "board";
    return again([{ field, text: problem.text }], reply.status);
  }
  if (reply.status !== 201) return draw(c, 502, { kind: "failed" }, { title: FINDINGS_WORDS.failedTitle });
  done(c, FINDINGS_WORDS.done.placed(await nameOf(c, id)));
}

async function dismissPost(c: Ctx, post: FindingsPost): Promise<void> {
  const id = post.candidate as string;
  const typed = post.fields["reason"] ?? "";
  const reason = typed.trim();
  const again = async (found: Problem[], status: number): Promise<void> => {
    const loaded = await load(c);
    if (loaded === undefined) return;
    const finding = loaded.rows.find((r) => r.id === id);
    if (!loaded.act || finding === undefined) return notFound(c.res);
    dismissForm(c, finding, typed, found, status);
  };
  // Over what the route takes: said in words before anything is sent, and the words kept whole (rule 2), never cut.
  if (reasonLength(reason) > MAX_REASON) return again([{ field: "reason", text: FINDINGS_WORDS.reasonTooLong }], 422);
  const reply = await ask(c.conduit, { method: "POST", path: v1("investigations", c.caseId, "documents", c.documentId, "candidates", id, "reject"), ...(reason === "" ? {} : { json: { reason } }) });
  if (refused(c, reply, FINDINGS_WORDS.rightDoing) || reply === undefined) return;
  if (stale(c, reply)) return drawFindings(c, { status: 409, problem: FINDINGS_WORDS.notPending });
  if (reply.status === 422) return again([{ field: "reason", text: FINDINGS_WORDS.reasonTooLong }], 422);
  if (reply.status !== 200) return draw(c, 502, { kind: "failed" }, { title: FINDINGS_WORDS.failedTitle });
  done(c, FINDINGS_WORDS.done.dismissed(await nameOf(c, id)));
}

export async function findingsPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const documentId = req.query["document"];
  const post = findingsPostOf(req.body);
  if (!plain(caseId) || !plain(documentId) || Object.keys(req.query).length !== 2 || post === undefined) return notFound(res);
  const failed = (status = 502): void => void res.status(status).render("document-findings", context({ caseId, documentId }, { kind: "failed" }, { title: FINDINGS_WORDS.failedTitle }));
  const conduit = await conduitAs(req, failed);
  if (conduit === undefined) return;
  const c: Ctx = { req, res, conduit, caseId, documentId };
  if (post.action === "findings-place") return placePost(c, post);
  if (post.action === "findings-dismiss") return dismissPost(c, post);
  const deadline = (req.app.locals["askDeadline"] as Deadline | undefined) ?? ((ms: number) => AbortSignal.timeout(ms));
  const base = ["investigations", caseId, "documents", documentId];
  // A scan: *Quick scan* the recogniser, *Deep read* the model (a model's call: GA1b's own bound, never the page service's upstream one).
  const call: Call =
    post.action === "findings-quick"
      ? { method: "POST", path: v1(...base, "extract"), json: { using: "recogniser" } }
      : { method: "POST", path: v1(...base, "extract"), json: { using: "model" }, deadline: deadline(MODEL_DEADLINE_MS) };
  let reply: Reply | undefined;
  try {
    reply = await ask(conduit, call);
  } catch (error) {
    if (error instanceof ConduitDeadline) return draw(c, 504, { kind: "deadline" }, { deadlineWords: MODEL_DEADLINE_WORDS, title: FINDINGS_WORDS.failedTitle });
    throw error;
  }
  if (refused(c, reply, FINDINGS_WORDS.rightDoing) || reply === undefined) return;
  if (reply.status !== 200) return draw(c, 502, { kind: "failed" }, { title: FINDINGS_WORDS.failedTitle });
  done(c, FINDINGS_WORDS.done.scanned);
}
