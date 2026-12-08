/**
 * Marking words in a document as an entity, by form (slice GG3f1; ADR-098 decision 5; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row
 * `documents`; scenario DR's rows DR37 to DR49; the owner's answer D1 (a) of 29 November 2026):
 *
 *   GET  /cases/document?case=<case>&document=<document>&mark=1   the form: the document's read, then `GET /v1/me/rights` and
 *                                                                 `GET /v1/investigations` (the reader's level), each once
 *   POST /cases/document?case=<case>&document=<document>          url-encoded, `action` `mark` (the words and the type) or `mark-place`
 *                                                                 (the same, and the place chosen): the document read again, the words'
 *                                                                 places found in that text, then one `POST …/designations` or the
 *                                                                 page that offers the places
 *
 * In the reader page's own row and address (`document.ts` hands it the `mark` query and every url-encoded post), never a path of its
 * own: a tree serves one page for each `FUNCTIONS.yaml` row. The reader's page itself still reads the document once and nothing else.
 *
 * **D1 (a): offsets are never taken from the browser.** The words are typed; the server finds each place they are in **its own read of
 * the text, made as the person, each time** (`placesIn`, counting code points as the route does); where there is more than one it offers
 * each with the words either side, and the post of the choice reads the text again and takes the place by its number. A hand-made post's
 * own `start` or `end` is never read. The call's body is built here, field by field: exactly `{entity_type, text, start, end}`.
 *
 * The form is an offer: drawn for a reader holding `extract_files` at the Editor level or above (the route's own right and gate); anyone
 * else is told so and drawn no form; a hand post asks the route all the same, whose 403 is that sentence. The document's read refused
 * (403, 404) is the page of a path nothing serves, on the form and on each post; the route's 404 likewise; its `designation_refused` its
 * own sentence, the words and the type kept; a 401 sign in again; a failure "Nothing was marked" (502). A marking made is a `303` back to the mark page (FC10, R94: the words are the person's own suggestion, kept with the document's findings, never a node:
 * the route answers `{suggestion_id}`), which says "<words> is a suggestion now" once (the session's, never the address's).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { findingsHref } from "./documentFindings.js";
import { caseHref, documentHref } from "./views/documentWords.js";
import { MARK_TYPES, MARK_WORDS, designationOf, editsCase, markPostOf, markProblems, mayExtract, placesIn, refusalSentence } from "./views/documentMarkWords.js";
import type { MarkPost, MarkProblem, Place } from "./views/documentMarkWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** The document words were just kept as a suggestion in, and the words: the mark page says so once (slice GG3f1; FC10). */
    documentMarked?: { document: string; words: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
/** REQ-044: a refusal for want of a right, naming it, with the way back to the document; true of the person whatever the case. */
const needsRight = (res: Response, caseId: string, documentId: string, right: string): void =>
  void res.status(403).render(
    "document-mark",
    context(caseId, documentId, { kind: "right" }, { title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, MARK_WORDS.rightDoing, { text: MARK_WORDS.toDocument, href: documentHref(caseId, documentId) }) }),
  );

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const context = (caseId: string, documentId: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  title: MARK_WORDS.title,
  page: "document",
  words: MARK_WORDS,
  types: MARK_TYPES.map((t, i) => ({ value: t, label: MARK_WORDS.types[t], id: `mark-type-${i + 1}` })),
  documentHref: documentHref(caseId, documentId),
  caseHref: caseHref(caseId),
  formAction: documentHref(caseId, documentId),
  view,
  ...extra,
});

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
    settings.log("pages: document: the person's access could not be prepared (502)");
    unable();
    return undefined;
  }
}

/** The document's text as the route sends it to this person now; `undefined` once the page has answered. */
async function textFor(res: Response, conduit: Conduit, caseId: string, documentId: string, unable: () => void, ended: () => void): Promise<string | undefined> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "documents", documentId, "reader") });
  if (reply?.status === 401) return void ended();
  const right = reply === undefined ? undefined : rightRequired(reply.status, reply.json);
  if (right !== undefined) return void needsRight(res, caseId, documentId, right);
  if (reply?.status === 403 || reply?.status === 404) return void notFound(res);
  const text = reply?.status === 200 && typeof reply.json === "object" && reply.json !== null ? (reply.json as Record<string, unknown>)["text"] : undefined;
  if (typeof text !== "string") return void unable();
  return text;
}

interface Kept {
  words: string;
  type: string;
  problems: MarkProblem[];
  status: number;
}

/** The form, for a reader who may mark (said otherwise): the document's read first, then the rights and the level, each once. */
async function drawForm(req: Request, res: Response, conduit: Conduit, caseId: string, documentId: string, kept?: Kept): Promise<void> {
  const unable = (): void => void res.status(502).render("document-mark", context(caseId, documentId, { kind: "unreadable" }));
  const ended = (): void => void res.status(401).render("document-mark", context(caseId, documentId, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
  const text = await textFor(res, conduit, caseId, documentId, unable, ended);
  if (text === undefined) return;
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended();
  const list = await ask(conduit, { path: v1("investigations") });
  if (list?.status === 401) return ended();
  const extract = rights?.status === 200 ? mayExtract(rights.json) : undefined;
  const edits = list?.status === 200 ? editsCase(list.json, caseId) : undefined;
  if (extract === undefined || edits === undefined) return void res.render("document-mark", context(caseId, documentId, { kind: "rights-unread" }));
  // REQ-044: the right not held is named; below the Editor level is said apart from it.
  if (!extract) return needsRight(res, caseId, documentId, "extract_files");
  if (!edits) return void res.status(403).render("document-mark", context(caseId, documentId, { kind: "cannot" }));
  const problems = kept?.problems ?? [];
  // FC10: said once, on the page the person stayed on, that the words they marked are a suggestion now.
  const marked = req.session.documentMarked?.document === documentId && kept === undefined ? req.session.documentMarked : undefined;
  if (marked !== undefined) delete req.session.documentMarked;
  const beside: Record<string, string> = {};
  for (const p of problems) beside[p.field] ??= p.text;
  res.status(kept?.status ?? 200).render(
    "document-mark",
    context(caseId, documentId, { kind: "form", words: kept?.words ?? "", type: kept?.type ?? "" }, { problems, beside, said: marked === undefined ? undefined : MARK_WORDS.suggested(marked.words), findingsHref: findingsHref(caseId, documentId), title: problems.length > 0 ? `${MARK_WORDS.errorPrefix} ${MARK_WORDS.title}` : MARK_WORDS.title }),
  );
}

/** `GET …&mark=1`: `document.ts` has checked nothing but that `mark` is named; this checks the rest of the address. */
export async function markGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const documentId = req.query["document"];
  if (!plain(caseId) || !plain(documentId) || req.query["mark"] !== "1" || Object.keys(req.query).length !== 3) return notFound(res);
  const conduit = await conduitAs(req, (status) => void res.status(status ?? 502).render("document-mark", context(caseId, documentId, { kind: "unreadable" })));
  if (conduit === undefined) return;
  await drawForm(req, res, conduit, caseId, documentId);
}

/** A url-encoded post to the reader page's address: one of the mark forms, or none of the page's. */
export async function markPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const documentId = req.query["document"];
  const post = markPostOf(req.body);
  if (!plain(caseId) || !plain(documentId) || Object.keys(req.query).length !== 2 || post === undefined) return notFound(res);
  const failed = (status = 502): void => void res.status(status).render("document-mark", context(caseId, documentId, { kind: "failed" }, { title: MARK_WORDS.failedTitle }));
  const ended = (): void => void res.status(401).render("document-mark", context(caseId, documentId, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
  const conduit = await conduitAs(req, failed);
  if (conduit === undefined) return;
  const again = (problems: MarkProblem[], status = 422): Promise<void> => drawForm(req, res, conduit, caseId, documentId, { words: post.words, type: post.type, problems, status });

  // The words and the type, before anything is read.
  const problems = markProblems(post);
  if (problems.length > 0) return again(problems);
  // The places, in the person's own read of the text, now.
  const text = await textFor(res, conduit, caseId, documentId, () => failed(), ended);
  if (text === undefined) return;
  const places = placesIn(text, post.words);
  if (places.length === 0) return again([{ text: MARK_WORDS.notInText, field: "mark-words" }]);
  let place: Place | undefined;
  if (places.length === 1) place = places[0];
  else if (post.action === "mark-place" && post.place !== undefined) place = places[post.place - 1];
  if (place === undefined) return drawPlaces(res, caseId, documentId, post, places, post.action === "mark-place");
  await send(req, res, conduit, caseId, documentId, post, place, { failed, ended, again });
}

function drawPlaces(res: Response, caseId: string, documentId: string, post: MarkPost, places: Place[], wrong: boolean): void {
  const problems = wrong ? [{ text: MARK_WORDS.choosePlace, field: "mark-place" as const }] : [];
  res.status(wrong ? 422 : 200).render(
    "document-mark",
    context(
      caseId,
      documentId,
      { kind: "places", words: post.words, type: post.type, places: places.map((p, i) => ({ ...p, number: i + 1, id: `mark-place-${i + 1}` })) },
      { problems, beside: wrong ? { "mark-place": MARK_WORDS.choosePlace } : {}, title: wrong ? `${MARK_WORDS.errorPrefix} ${MARK_WORDS.placesTitle}` : MARK_WORDS.placesTitle },
    ),
  );
}

async function send(
  req: Request,
  res: Response,
  conduit: Conduit,
  caseId: string,
  documentId: string,
  post: MarkPost,
  place: Place,
  then: { failed: () => void; ended: () => void; again: (problems: MarkProblem[], status?: number) => Promise<void> },
): Promise<void> {
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "documents", documentId, "designations"), json: designationOf(post, place) });
  if (reply === undefined || reply.status >= 500) return then.failed();
  if (reply.status === 401) return then.ended();
  if (reply.status >= 200 && reply.status < 300) {
    // FC10 (R94): the person stays on the mark page, told the words are a suggestion now; nothing is marked in the document.
    req.session.documentMarked = { document: documentId, words: post.words };
    res.redirect(303, documentHref(caseId, documentId) + "&mark=1");
    return;
  }
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return needsRight(res, caseId, documentId, right);
  if (reply.status === 403) return void res.status(403).render("document-mark", context(caseId, documentId, { kind: "cannot" }));
  if (reply.status === 404) return notFound(res);
  const sentence = refusalSentence(reply.json);
  return then.again([{ text: sentence ?? MARK_WORDS.refused, field: "mark-words" }], 422);
}
