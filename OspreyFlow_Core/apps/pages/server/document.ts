/**
 * One document of a case in the reader, read-only, a page of the GOV.UK tree (slice GG3b; ADR-152 decisions 1, 4, 5, 6, 7 and 12;
 * FUNCTIONS row `documents`, its first part; scenario DR):
 *
 *   GET  /cases/document?case=<case id>&document=<document id>    `GET /v1/investigations/{case}/documents/{document}/reader`, once
 *
 * One page with the case and the document in its query, GR1a's form (the owner's ruling 3 (a) of 26 November 2026, until GR1a's
 * question 1 on the address is ruled): a page's path is a plain path and one page is one row in a tree (`pages.ts`, decision 6).
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's.
 * The Conduit authorises the read (rules 3 and 4): this page checks no level or right of its own, filters nothing after the answer and
 * counts nothing (decision 5). One render reads the document exactly once, so the Conduit's audit of the read is one row; a picture's or
 * a film's address is the forwarder's path for the file, which the browser loads as its own read (audited `read_document_file`).
 *
 * What the page answers (the owner's rulings of 26 November 2026 on GG3b's draft, D268):
 *  - the read refused for want of the right to investigate (the route's 403 `right_required`): a 403 naming the right and saying to ask
 *    an administrator (0.7.5, REQ-044);
 *  - the read otherwise refused (a 404: a document the reader may not see, one in another case, one that does not exist, the case's
 *    gate; any other 403): a 404 with the page of a path nothing serves, drawn from the same words and template, with none
 *    of the Conduit's words;
 *  - a `case` or a `document` missing, empty, repeated, a dot segment or not a plain value: the same 404, and nothing is asked;
 *  - a 401: the Studio's words, to sign in again (a 401);
 *  - any other 4xx (a 429, say), the Conduit failing, not answering, or answering what the page cannot draw from (the strict reader, `views/documentWords.ts`):
 *    could not be read (a 502), with no text, no mark, no table and no file (rule 2).
 *
 * It is the GOV.UK tree's alone for now: a service started for the Default tree answers `/cases/document` as a path nothing serves. Its id
 * is the `documents` row's, whose route stays empty until the function is whole (a node's Messages is a later slice's).
 *
 * ADDING A FILE (slice GG3e; Scenario DR, rows DR21 to DR36; the owner's word of 29 November 2026, every proposal (a), its question 3
 * answered (a) that day):
 *
 *   GET  /cases/document?case=<case id>&add=1    the form: `GET /v1/me/rights`, `GET /v1/investigations`, `GET /v1/me` and
 *                                                `GET /v1/handling-scheme`, each once
 *   POST /cases/document?case=<case id>          the form's post, `multipart/form-data`: one call, `POST /v1/investigations/{case}/documents`
 *
 * The form is offered to a reader holding `extract_files` and the Editor level or above on the case (the route's own right and gate);
 * to a reader without the right, a 403 naming it (0.7.5, REQ-044); to anyone else, and for any other query, it is the 404 page and nothing
 * more is asked. The reader page itself stays read-only.
 * The post is read by the one shared form translation the `/v1` forwarder also calls (`formUpload.ts`, `translateFormUpload`): the token
 * is the form's first part (`csrf.ts` leaves an upload page's multipart body to its own reader), every field comes before the file, the
 * fields become the route's query and the file's own name its `?name=`, and the file's bytes are streamed to the route as they arrive,
 * never held. Before the file's first byte the page checks its own fields (a marking, a legal basis, a file chosen, and no field the form
 * does not have), so a form it would refuse sends nothing. The page reads the route's answer itself: a document kept is a `303` to its
 * reader page, which says once that the file was added; a refusal of the route (403 or 404) is the 404 page; any other refusal is said
 * in words above the form again, with the marking and the legal basis kept; no answer is 502, a silence past the Conduit timeout 504.
 * It sends the person's bearer and nothing of the browser's: the headers are built here.
 */
import { request as httpRequest } from "node:http";
import type { ClientRequest } from "node:http";
import { request as httpsRequest } from "node:https";

import type { Request, Response } from "express";

import { SessionEnded, accessTokenFor } from "./accessToken.js";
import { BodyStalled, untilStalled } from "./bodyStall.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { CSRF_REFUSED, csrfDeferred, formKind } from "./csrf.js";
import { FORM_UPLOAD_WORDS, translateFormUpload } from "./formUpload.js";
import { MultipartRefusal } from "./multipart.js";
import type { PageModule } from "./pages.js";
import { caseGraphHref } from "./views/casesWords.js";
import { ADD_RIGHT, ADD_WORDS, DOCUMENT_WORDS, addFormView, addedId, documentHref, documentView, fieldProblems, levelAdds, markingsOffered, mayAddFiles, refusalOf } from "./views/documentWords.js";
import type { AddProblem } from "./views/documentWords.js";
import { markGet, markPost } from "./documentDesignate.js";
import { findingsGet, findingsHref, findingsPost, isFindingsPost } from "./documentFindings.js";
import { FINDINGS_WORDS } from "./views/documentFindingsWords.js";
import { MARK_WORDS } from "./views/documentMarkWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** The document a file was just added as: its reader page says so once, at its next view (slice GG3e). */
    documentAdded?: string;
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
  bodyStallMs: number;
}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "document", words: DOCUMENT_WORDS, addWords: ADD_WORDS, view, ...extra };
}

async function ask(conduit: Conduit, path: string): Promise<Reply | undefined> {
  try {
    return await conduit({ path });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** A value named once, as a plain value. `.` and `..` are refused too: `v1` encodes each segment, but a dot segment is one the
 * address's own parser folds away, so it would ask another route than the reader's. */
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";
/** The route's refusals: 404 for a document or a case the reader may not see or that is not there, 403 for want of the right. Any other
 * 4xx (a 429, a 413) is not a refusal of this reader and says nothing of the document: it is "could not be read", never "not found". */
const refused = (reply: Reply): boolean => reply.status === 403 || reply.status === 404;
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
/** REQ-044: a refusal for want of a right, said with the right's name and what to do; true of the person whatever the case. */
const needsRight = (res: Response, caseId: string, right: string, doing: string): void =>
  void res.status(403).render("document", context(RIGHT_NEEDED_WORDS.title, { kind: "right" }, { needed: rightNeeded(right, doing, { text: DOCUMENT_WORDS.toCase, href: caseGraphHref(caseId) }) }));

async function documentGet(req: Request, res: Response): Promise<void> {
  if (req.query["add"] !== undefined) return addGet(req, res);
  // Marking words as an entity (slice GG3f1): its own page, in the reader's address.
  if (req.query["mark"] !== undefined) return markGet(req, res);
  // A document's findings (slice GG3f2): its own page, in the reader's address.
  if (req.query["findings"] !== undefined) return findingsGet(req, res);
  const caseId = req.query["case"];
  const documentId = req.query["document"];
  if (!plain(caseId) || !plain(documentId)) return notFound(res);
  const title = DOCUMENT_WORDS.about;
  const unreadable = (status = 502): void => void res.status(status).render("document", context(title, { kind: "unreadable", caseHref: caseGraphHref(caseId) }));
  const ended = (body?: unknown): void => void res.status(401).render("document", context(title, { kind: "ended" }, { ended: refusalWords(401, body, "") }));

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: document: the person's access could not be prepared (502)");
    return unreadable();
  }

  const reply = await ask(conduit, v1("investigations", caseId, "documents", documentId, "reader"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended(reply.json);
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return needsRight(res, caseId, right, DOCUMENT_WORDS.rightDoing);
  if (refused(reply)) return notFound(res);
  const view = reply.status === 200 ? documentView(caseId, documentId, reply.json) : undefined;
  if (view === undefined) return unreadable();
  // A file just added as this document, or words just marked in it: said once, as its page is drawn.
  const added = req.session.documentAdded === documentId;
  if (added) delete req.session.documentAdded;
  const marked = req.session.documentMarked?.document === documentId ? req.session.documentMarked : undefined;
  if (marked !== undefined) delete req.session.documentMarked;
  const notice = added ? ADD_WORDS.added : marked !== undefined ? MARK_WORDS.marked(marked.type) : undefined;
  // The way to mark words in it (slice GG3f1): an offer, for a document with text; the mark page says who may.
  // And its findings (slice GG3f2): an offer to every reader; the findings page says who may see them.
  const marking = { markHref: `${documentHref(caseId, documentId)}&mark=1`, markLink: MARK_WORDS.link, findingsHref: findingsHref(caseId, documentId), findingsLink: FINDINGS_WORDS.link };
  res.render("document", context(view.title, view, notice === undefined ? marking : { ...marking, notice }));
}

// ------------------------------------------------------------------------------------------------ adding a file (slice GG3e)

/** The form's own fields: any other is a form this page did not draw. */
const FORM_FIELDS = new Set(["classification", "legal_basis"]);

/** The form, offered or not: the reads that decide it, each once, and the markings offered; `undefined` once the page has answered. */
async function offer(req: Request, res: Response, conduit: Conduit, caseId: string): Promise<string[] | undefined> {
  const title = ADD_WORDS.title;
  const unreadable = (): void => void res.status(502).render("document", context(title, { kind: "add-unreadable", caseHref: caseGraphHref(caseId) }));
  const ended = (): void => void res.status(401).render("document", context(title, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
  const bodies: unknown[] = [];
  for (const path of [v1("me", "rights"), v1("investigations"), v1("me"), v1("handling-scheme")]) {
    const reply = await ask(conduit, path);
    if (reply?.status === 401) return void ended();
    if (reply === undefined || reply.status !== 200) return void unreadable();
    bodies.push(reply.json);
    // Not offered for want of the right: said, naming it (REQ-044), and nothing more is asked. Below the Editor level, or no level: the
    // 404 page, so a case the reader may not see is not revealed.
    if (bodies.length === 1 && mayAddFiles(reply.json) === false) return void needsRight(res, caseId, ADD_RIGHT, ADD_WORDS.rightDoing);
    if (bodies.length === 2 && levelAdds(reply.json, caseId) === false) return void notFound(res);
  }
  const [rights, list, me, scheme] = bodies;
  const offered = markingsOffered(scheme, me);
  if (mayAddFiles(rights) === undefined || levelAdds(list, caseId) === undefined || offered === undefined) return void unreadable();
  return offered;
}

function drawForm(res: Response, caseId: string, offered: readonly string[], kept: { classification?: string; legal?: string }, problems: AddProblem[], status = 200): void {
  const view = addFormView(caseId, offered, kept, problems);
  const title = problems.length > 0 ? `${ADD_WORDS.errorPrefix} ${ADD_WORDS.title}` : ADD_WORDS.title;
  res.status(status).render("document", context(title, view, { add: ADD_WORDS, noMarkings: offered.length === 0 }));
}

async function addGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId) || req.query["add"] !== "1" || req.query["document"] !== undefined) return notFound(res);
  const conduit = await conduitOf(req, res, caseId);
  if (conduit === undefined) return;
  const offered = await offer(req, res, conduit, caseId);
  if (offered === undefined) return;
  drawForm(res, caseId, offered, {}, []);
}

/** The person's Conduit, or the page has answered. */
async function conduitOf(req: Request, res: Response, caseId: string): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  const unreadable = (status = 502): void => void res.status(status).render("document", context(ADD_WORDS.title, { kind: "add-unreadable", caseHref: caseGraphHref(caseId) }));
  if (!auth || !settings.forward) return void unreadable(503);
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: document: the person's access could not be prepared (502)");
    return void unreadable();
  }
}

/** After a refusal before the body was read: take what the browser is still sending, up to a limit and a time, so it can read the answer. */
function drain(req: Request): void {
  let seen = 0;
  req.on("data", (chunk: Buffer) => {
    seen += chunk.length;
    if (seen > 1024 * 1024) req.destroy();
  });
  req.resume();
  const timer = setTimeout(() => req.destroy(), 5000);
  timer.unref();
  req.once("close", () => clearTimeout(timer));
}

class UpstreamTimeout extends Error {}

/** The route's answer to the upload, read whole (it is small), or why there is none. */
type Answer = { status: number; json: unknown } | "unreachable" | "timeout";

async function addPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const onlyTheCase = Object.keys(req.query).length === 1;
  // A post this page does not take: the 404 page, as a path nothing serves.
  if (!plain(caseId) || !onlyTheCase || formKind(req.headers["content-type"]) !== "multipart") {
    drain(req);
    return notFound(res);
  }
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    drain(req);
    return void res.status(503).render("document", context(ADD_WORDS.title, { kind: "add-unreadable", caseHref: caseGraphHref(caseId) }));
  }
  const forward = settings.forward;
  // The person's token is asked for in `open`, once the form's token has been checked (review M1): never before, so that a forgery
  // makes no exchange with the identity provider.

  // The call to the route: opened by the shared translation when the file part begins; its answer is read here, never passed through.
  const base = new URL(forward.conduitUrl);
  const transport = base.protocol === "https:" ? httpsRequest : httpRequest;
  let upstream: ClientRequest | undefined;
  let answered = false;
  let settle: (answer: Answer) => void = () => undefined;
  const answer = new Promise<Answer>((resolve) => (settle = resolve));
  const open = async (method: "POST" | "PUT", query: string): Promise<ClientRequest> => {
    const token = await accessTokenFor(auth);
    const created = transport({
      hostname: base.hostname.replace(/^\[|\]$/g, ""),
      port: base.port || undefined,
      method,
      path: `${v1("investigations", caseId as string, "documents")}?${query}`,
      // Built here, one by one: the person's bearer, and nothing of the browser's.
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/octet-stream" },
      agent: false,
      timeout: forward.upstreamTimeoutSeconds * 1000,
    });
    created.on("timeout", () => created.destroy(new UpstreamTimeout()));
    created.on("error", (error) => {
      answered = true;
      settle(error instanceof UpstreamTimeout ? "timeout" : "unreachable");
    });
    created.on("response", (reply) => {
      answered = true;
      const parts: Buffer[] = [];
      let size = 0;
      reply.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size <= 64 * 1024) parts.push(chunk);
      });
      reply.on("end", () => {
        let json: unknown;
        try {
          json = JSON.parse(Buffer.concat(parts).toString("utf8"));
        } catch {
          json = undefined;
        }
        settle({ status: reply.statusCode ?? 502, json });
      });
      reply.on("error", () => settle("unreachable"));
    });
    upstream = created;
    return created;
  };

  // What the form said, kept for the form drawn again; and the page's own problems with it, found before the file's first byte.
  let kept: { classification?: string; legal?: string } = {};
  let ownProblems: AddProblem[] = [];
  const declaredRaw = req.headers["content-length"];
  let outcome: Awaited<ReturnType<typeof translateFormUpload>>;
  try {
    outcome = await translateFormUpload({
      path: v1("investigations", caseId, "documents"),
      method: req.method,
      contentType: req.headers["content-type"],
      declared: declaredRaw !== undefined && /^\d+$/.test(declaredRaw) ? Number(declaredRaw) : undefined,
      pending: csrfDeferred(req),
      session: auth,
      maxBytes: forward.uploadMaxBytes,
      tooLarge: "That file is larger than the upload limit.",
      body: () => untilStalled(req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>, settings.bodyStallMs),
      beforeFile: (fields, filename) => {
        kept = { classification: fields.get("classification") ?? undefined, legal: fields.get("legal_basis") ?? undefined };
        if ([...fields.keys()].some((name) => !FORM_FIELDS.has(name)) || fields.getAll("classification").length > 1 || fields.getAll("legal_basis").length > 1) {
          return new MultipartRefusal(422, FORM_UPLOAD_WORDS.unreadable);
        }
        ownProblems = fieldProblems(fields, filename);
        return ownProblems.length > 0 ? new MultipartRefusal(422, "the form's own problems") : undefined;
      },
      open,
      settled: () => answered,
    });
  } catch (error) {
    // The person's token, asked for once the form's was checked, could not be had.
    upstream?.destroy();
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: document: the person's access could not be prepared (502)");
    drain(req);
    return void res.status(502).render("document", context(ADD_WORDS.title, { kind: "add-failed", caseHref: caseGraphHref(caseId) }));
  }

  const again = async (problems: AddProblem[], status: number): Promise<void> => {
    const conduit = await conduitOf(req, res, caseId);
    if (conduit === undefined) return;
    const offered = await offer(req, res, conduit, caseId);
    if (offered === undefined) return;
    drawForm(res, caseId, offered, kept, problems, status);
  };
  if (outcome.kind !== "sent") {
    upstream?.destroy();
    if (outcome.kind === "gone") return;
    if (outcome.kind === "stalled") {
      settings.log("pages: document: the browser stopped sending its file (408)");
      res.status(408).render("document", context(ADD_WORDS.title, { kind: "add-failed", caseHref: caseGraphHref(caseId) }, { failed: ADD_WORDS.stalled }));
      if (res.writableFinished) req.destroy();
      else res.once("finish", () => req.destroy());
      return;
    }
    drain(req);
    // The form's token refused: the anti-forgery page, as `csrf.ts` answers a page's form, and nothing is drawn of the form.
    if (outcome.status === 403 && outcome.detail === CSRF_REFUSED) {
      return void res.status(403).render("error", {
        title: "Request not carried out",
        message: "This request could not be checked, so it was not carried out. Go back, reload the page and try again.",
      });
    }
    if (ownProblems.length > 0) return again(ownProblems, 422);
    return again([{ text: outcome.detail, href: "#file-to-add" }], outcome.status);
  }
  if (!answered) upstream?.end();
  const got = await answer;
  if (got === "unreachable" || got === "timeout") {
    settings.log(`pages: document: the Conduit ${got === "timeout" ? "gave no answer in time (504)" : "could not be reached (502)"}`);
    return void res.status(got === "timeout" ? 504 : 502).render("document", context(ADD_WORDS.title, { kind: "add-failed", caseHref: caseGraphHref(caseId) }));
  }
  if (got.status === 401) return void res.status(401).render("document", context(ADD_WORDS.title, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
  // The route's right, said naming it (REQ-044); its gate: the very page of a path nothing serves.
  const right = rightRequired(got.status, got.json);
  if (right !== undefined) return needsRight(res, caseId, right, ADD_WORDS.rightDoing);
  if (got.status === 403 || got.status === 404) return notFound(res);
  if (got.status === 200) {
    const id = addedId(got.json);
    if (id === undefined) return void res.status(502).render("document", context(ADD_WORDS.title, { kind: "add-failed", caseHref: caseGraphHref(caseId) }));
    req.session.documentAdded = id;
    return res.redirect(303, documentHref(caseId, id));
  }
  const refusal = refusalOf(got.status, got.json);
  if (refusal === undefined) return void res.status(502).render("document", context(ADD_WORDS.title, { kind: "add-failed", caseHref: caseGraphHref(caseId) }));
  return again([refusal], got.status);
}

async function documentPost(req: Request, res: Response): Promise<void> {
  // A url-encoded post is a mark form's (slice GG3f1), its token checked by `csrf.ts` before this; a file's post is multipart.
  if (formKind(req.headers["content-type"]) === "urlencoded") return isFindingsPost(req.body) ? findingsPost(req, res) : markPost(req, res);
  await addPost(req, res);
}

export const documentPage: PageModule = {
  id: "documents",
  path: "/cases/document",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  // The add form's post is read by the shared form translation, which checks its token as the first part (`csrf.ts`).
  upload: true,
  handler: (req, res, next) => (req.method === "POST" ? documentPost(req, res) : documentGet(req, res)).catch(next),
};
