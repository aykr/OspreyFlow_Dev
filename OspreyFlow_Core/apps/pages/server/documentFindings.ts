/**
 * A document's findings, by form (slice GG3f2; ADR-094; ADR-098 decision 3; ADR-108 ruling Q1; FUNCTIONS row `documents`; scenario DR's
 * rows DR50 to DR62):
 *
 *   GET  /cases/document?case=<case>&document=<document>&findings=1   the document's read, `GET /v1/me/rights`, `GET /v1/investigations`,
 *                                                                     then for a holder of `extract_files` its findings, each once
 *   POST /cases/document?case=<case>&document=<document>              url-encoded, `action` findings-quick, findings-deep, findings-accept,
 *                                                                     findings-reject or findings-accept-all: one call, then a `303` back
 *
 * In the reader page's own row and address, as the mark page is (`documentDesignate.ts`): the reader's page keeps its one read. The
 * findings are shown to a holder of `extract_files` (the list's own right) and its buttons offered at the Editor level or above (the
 * writes' gate): offers, the routes deciding. *Deep read* is a model's call: it carries GA1b's own sixteen-minute bound
 * (`Call.deadline`, `MODEL_DEADLINE_MS`), never the upstream bound, and its passing is said in GA1b's words. *Accept all* sends exactly
 * the ids the page drew as pending, in its hidden fields (ADR-108 Q1): never a filter, and never the list read again at post time.
 * Rule 5: an accepted finding is inferred, said so; nothing here confirms. Who made or reviewed a finding is never drawn.
 */
import type { Request, Response } from "express";

import { MODEL_DEADLINE_MS, MODEL_DEADLINE_WORDS } from "@ospreyflow/glass-shared";

import { SessionEnded } from "./accessToken.js";
import { ConduitDeadline, ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { documentHref } from "./views/documentWords.js";
import { FINDINGS_WORDS, bulkOf, editorOf, findingsOf, findingsPostOf, mayExtractFiles, refusalWhy } from "./views/documentFindingsWords.js";
import type { FindingsPost } from "./views/documentFindingsWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** What the findings page's last form did, for its document (slice GG3f2): said once, then forgotten. */
    findingsDone?: { document: string; said: string; refused?: { id: string; why: string }[] };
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

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    // A model's call past its own bound is said as such, never as a Conduit that could not be reached (it extends that error).
    if (error instanceof ConduitUnreachable && !(error instanceof ConduitDeadline)) return undefined;
    throw error;
  }
}

const context = (caseId: string, documentId: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  title: FINDINGS_WORDS.title,
  page: "document",
  words: FINDINGS_WORDS,
  documentHref: documentHref(caseId, documentId),
  formAction: documentHref(caseId, documentId),
  view,
  ...extra,
});

/** REQ-044: a refusal for want of a right, naming it, with the way back to the document; true of the person whatever the case. */
const needsRight = (res: Response, caseId: string, documentId: string, right: string): void =>
  void res.status(403).render(
    "document-findings",
    context(caseId, documentId, { kind: "right" }, { title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, FINDINGS_WORDS.rightDoing, { text: FINDINGS_WORDS.toDocument, href: documentHref(caseId, documentId) }) }),
  );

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

/** The findings page, read afresh: the document (its gate), the rights, the level, then the findings for a holder of the right. */
async function drawFindings(req: Request, res: Response, conduit: Conduit, caseId: string, documentId: string, over?: { status: number; problem: string }): Promise<void> {
  const render = (status: number, view: unknown, extra: Record<string, unknown> = {}): void => void res.status(status).render("document-findings", context(caseId, documentId, view, extra));
  const ended = (): void => render(401, { kind: "ended" }, { ended: refusalWords(401, undefined, "") });
  const read = await ask(conduit, { path: v1("investigations", caseId, "documents", documentId, "reader") });
  if (read?.status === 401) return ended();
  const right = read === undefined ? undefined : rightRequired(read.status, read.json);
  if (right !== undefined) return needsRight(res, caseId, documentId, right);
  if (read?.status === 403 || read?.status === 404) return notFound(res);
  const title = read?.status === 200 && typeof read.json === "object" && read.json !== null ? (read.json as Record<string, unknown>)["title"] : undefined;
  if (read?.status !== 200) return render(502, { kind: "unreadable" });
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended();
  const list = await ask(conduit, { path: v1("investigations") });
  if (list?.status === 401) return ended();
  const may = rights?.status === 200 ? mayExtractFiles(rights.json) : undefined;
  const edits = list?.status === 200 ? editorOf(list.json, caseId) : undefined;
  const named = typeof title === "string" && title.trim() !== "" ? title : undefined;
  if (may === undefined || edits === undefined) return render(200, { kind: "rights-unread", named });
  if (!may) return needsRight(res, caseId, documentId, "extract_files");
  const found = await ask(conduit, { path: v1("investigations", caseId, "ingest", "candidates"), query: { document_id: documentId } });
  if (found?.status === 401) return ended();
  const rows = found?.status === 200 ? findingsOf(found.json) : undefined;
  if (rows === undefined) return render(502, { kind: "list-unread", named });
  const done = req.session.findingsDone?.document === documentId ? req.session.findingsDone : undefined;
  if (done !== undefined && over === undefined) delete req.session.findingsDone;
  const pending = rows.filter((r) => r.pending);
  // A finding the route would not accept is named by the row drawn for it, with why in the page's words.
  const labelOf = (id: string): string => rows.find((r) => r.id === id)?.label ?? FINDINGS_WORDS.aFinding;
  const refused = over === undefined ? done?.refused?.map((r) => FINDINGS_WORDS.refusedOne(labelOf(r.id), r.why)) : undefined;
  render(over?.status ?? 200, { kind: "findings", named, rows, act: edits, pending: pending.map((r) => r.id), acceptAll: pending.length > 1 ? FINDINGS_WORDS.acceptAll(pending.length) : undefined }, {
    said: over === undefined ? done?.said : undefined,
    refused,
    conflict: over?.problem,
  });
}

/** `GET …&findings=1`: `document.ts` has checked nothing but that `findings` is named. */
export async function findingsGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const documentId = req.query["document"];
  if (!plain(caseId) || !plain(documentId) || req.query["findings"] !== "1" || Object.keys(req.query).length !== 3) return notFound(res);
  const conduit = await conduitAs(req, (status) => void res.status(status ?? 502).render("document-findings", context(caseId, documentId, { kind: "unreadable" })));
  if (conduit === undefined) return;
  await drawFindings(req, res, conduit, caseId, documentId);
}

/** Whether a url-encoded post to the reader's address is a findings form's (its `action`), for `document.ts` to hand it here. */
export const isFindingsPost = (body: unknown): boolean =>
  typeof body === "object" && body !== null && typeof (body as Record<string, unknown>)["action"] === "string" && ((body as Record<string, unknown>)["action"] as string).startsWith("findings-");

function callOf(caseId: string, documentId: string, post: FindingsPost, deadline: Deadline): Call {
  const base = ["investigations", caseId, "documents", documentId];
  switch (post.action) {
    case "findings-quick":
      return { method: "POST", path: v1(...base, "extract"), json: { using: "recogniser" } };
    case "findings-deep":
      // A model's call: GA1b's own bound, never the page service's upstream one.
      return { method: "POST", path: v1(...base, "extract"), json: { using: "model" }, deadline: deadline(MODEL_DEADLINE_MS) };
    case "findings-accept":
      return { method: "POST", path: v1(...base, "candidates", post.candidates[0] as string, "accept") };
    case "findings-reject":
      return { method: "POST", path: v1(...base, "candidates", post.candidates[0] as string, "reject") };
    default:
      return { method: "POST", path: v1(...base, "candidates", "accept"), json: { candidate_ids: post.candidates } };
  }
}

export async function findingsPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const documentId = req.query["document"];
  const post = findingsPostOf(req.body);
  if (!plain(caseId) || !plain(documentId) || Object.keys(req.query).length !== 2 || post === undefined) return notFound(res);
  const render = (status: number, view: unknown, extra: Record<string, unknown> = {}): void => void res.status(status).render("document-findings", context(caseId, documentId, view, extra));
  const failed = (status = 502): void => render(status, { kind: "failed" }, { title: FINDINGS_WORDS.failedTitle });
  const conduit = await conduitAs(req, failed);
  if (conduit === undefined) return;
  const deadline = (req.app.locals["askDeadline"] as Deadline | undefined) ?? ((ms: number) => AbortSignal.timeout(ms));
  let reply: Reply | undefined;
  try {
    reply = await ask(conduit, callOf(caseId, documentId, post, deadline));
  } catch (error) {
    if (error instanceof ConduitDeadline) return render(504, { kind: "deadline" }, { deadlineWords: MODEL_DEADLINE_WORDS, title: FINDINGS_WORDS.failedTitle });
    throw error;
  }
  if (reply === undefined || reply.status >= 500) return failed();
  if (reply.status === 401) return render(401, { kind: "ended" }, { ended: refusalWords(401, undefined, "") });
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return needsRight(res, caseId, documentId, right);
  if (reply.status === 403) return render(403, { kind: "cannot-act" });
  if (reply.status === 409) return drawFindings(req, res, conduit, caseId, documentId, { status: 409, problem: FINDINGS_WORDS.notPending });
  if (reply.status === 404) return notFound(res);
  if (reply.status !== 200) return failed();
  let said: string;
  let refused: { id: string; why: string }[] | undefined;
  if (post.action === "findings-quick" || post.action === "findings-deep") said = FINDINGS_WORDS.done.scanned;
  else if (post.action === "findings-accept") said = FINDINGS_WORDS.done.accepted;
  else if (post.action === "findings-reject") said = FINDINGS_WORDS.done.rejected;
  else {
    const bulk = bulkOf(reply.json);
    if (bulk === undefined) return failed();
    said = FINDINGS_WORDS.done.acceptedAll(bulk.accepted);
    refused = bulk.refusals.length > 0 ? bulk.refusals.map((r) => ({ id: r.id, why: refusalWhy(r.words) })) : undefined;
  }
  req.session.findingsDone = { document: documentId, said, ...(refused === undefined ? {} : { refused }) };
  res.redirect(303, findingsHref(caseId, documentId));
}
