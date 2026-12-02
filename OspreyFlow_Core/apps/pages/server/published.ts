/**
 * Published packs, a page of the GOV.UK tree (slice GR6a1; ADR-152 decisions 5, 6, 7, 10 and 12; FUNCTIONS row `reports-published`;
 * scenario PB; the reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET /reports/published?case={case id}                  each pack's newest published version, a link in React's words
 *   GET /reports/published?case={case id}&pack={pack id}   one published version, read as a reader, read-only
 *
 * Its own row, `reports-published` (Q1 (a): one id is one page), under `/reports`, which the front proxy already sends here. It reads
 * through the same door a script's call takes (`conduit.ts`), as the person, and adds no access rule (decision 5): the list is
 * `GET /v1/investigations/{id}/published` and a version `GET …/packs/{pack_id}/published` (Q2 (a): the newest the route sends), each
 * asking the right to read reports and a Viewer's level. Any refusal is the unknown path's page, with none of the Conduit's words; a 401
 * the Studio's words to sign in again; a failure or a body the strict reader cannot read: "could not be read" (502). No form: `GET` is
 * the only method it answers. The Reports places' navigation (GR3c) is drawn above. The row's route stays empty until GR6a2 (export)
 * makes the function whole.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import type { Place } from "./views/alertMonitoringWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { EXPORT_WORDS, PUBLISHED_WORDS, publishedHref, readBlocked, readExport, readPublishedList, readPublishedPack } from "./views/publishedWords.js";
import { placesFor, rightsOf } from "./views/reportsNav.js";
import { refusalWords } from "./views/studioWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { packsHref } from "./views/packsWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function draw(res: Response, status: number, view: Record<string, unknown>, title: string = PUBLISHED_WORDS.title): void {
  res.status(status).render("published", { title, page: "published", words: PUBLISHED_WORDS, exportWords: EXPORT_WORDS, view });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const unreadable = (res: Response, status = 502): void => draw(res, status, { kind: "unreadable" });

/**
 * A refusal for want of a right, said with the right named and to ask an administrator (0.7.5 batch 4, REQ-044): the published routes ask
 * `read_reports`, and the export route `export`, in their decorators, before the case; the override is the person's own right. Each is
 * true of the person whatever the case, so saying it reveals nothing of a case or a pack (rule 3).
 */
const rightPage = (res: Response, right: string, doing: string, caseId: string): void =>
  draw(res, 403, { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, doing, { text: PUBLISHED_WORDS.toCase, href: `/cases?case=${encodeURIComponent(caseId)}` }) }, RIGHT_NEEDED_WORDS.title);

async function ask(conduit: Conduit, path: string, json?: unknown): Promise<Reply | undefined> {
  try {
    return await conduit(json === undefined ? { path } : { method: "POST", path, json });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

async function rightsOf_(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  const reply = await ask(conduit, v1("me", "rights"));
  return reply?.status === 200 ? rightsOf(reply.json) : undefined;
}

async function placesOf(req: Request, conduit: Conduit, caseId: string, rights?: ReadonlySet<string>): Promise<Place[]> {
  return placesFor(servedPaths(req), rights ?? (await rightsOf_(conduit)), caseId, "published");
}

async function publishedGet(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const packId = req.query["pack"] === undefined ? undefined : identifier(req.query["pack"]);
  if (caseId === undefined || (req.query["pack"] !== undefined && packId === undefined)) return notFound(res);
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(res, 503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: published: the person's access could not be prepared (502)");
    return unreadable(res);
  }
  const path = packId === undefined ? v1("investigations", caseId, "published") : v1("investigations", caseId, "packs", packId, "published");
  const reply = await ask(conduit, path);
  if (reply === undefined || reply.status >= 500) return unreadable(res);
  if (reply.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return rightPage(res, right, PUBLISHED_WORDS.rightDoing, caseId);
  if (reply.status >= 400) return notFound(res);
  if (reply.status !== 200) return unreadable(res);
  if (packId === undefined) {
    const links = readPublishedList(caseId, reply.json);
    if (links === undefined) return unreadable(res);
    return draw(res, 200, { kind: "list", links, places: await placesOf(req, conduit, caseId), packsHref: packsHref(caseId) });
  }
  const version = readPublishedPack(reply.json);
  if (version === undefined) return unreadable(res);
  const rights = await rightsOf_(conduit);
  // GR6a2: Export PDF drawn for a holder of `export` (not a gate: the route asks it, and an Editor's level).
  draw(res, 200, { kind: "version", ...version, toList: publishedHref(caseId), places: await placesOf(req, conduit, caseId, rights),
                   exportAction: rights?.has("export") === true ? publishedHref(caseId, packId) : undefined }, version.title);
}

// ------------------------------------------------------------------------------------------------ Export PDF (slice GR6a2)
//
// The export is the answer to the form's POST, drawn at once (Q1 (a)): it writes the export ledger, so no 303 sends the browser to a GET
// that would export again, and the answer is not kept (`Cache-Control: no-store`). The page builds no PDF: it draws a print page, a cover
// and one page per item, each marking at its top and foot, and the browser's Print saves it. An item that asks its originator first is the
// route's 422, said in React's words; the override's fields are drawn only for a holder of `export_override` (`/v1/me/rights`), and an
// override posted by anyone else is the route's own refusal (SE4b, `refuse_override_without_the_right`), answered as the unknown path's.

/** The override's problems, each with the field it is about (REQ-008: in the summary, linked to the field, and said at the field). */
function exportErrors(justification: string, reference: string): { justification?: string; reference?: string } {
  const E = EXPORT_WORDS.errors;
  const errors: { justification?: string; reference?: string } = {};
  if (justification.trim() === "") errors.justification = E.justification;
  else if (justification.length > 2000) errors.justification = E.justificationLong;
  if (reference.trim() === "") errors.reference = E.reference;
  else if (reference.length > 200) errors.reference = E.referenceLong;
  return errors;
}

/** The summary's links, in the fields' order, each to its field's own id. */
const summaryOf = (errors: { justification?: string; reference?: string }): { text: string; href: string }[] => [
  ...(errors.justification === undefined ? [] : [{ text: errors.justification, href: "#export-justification" }]),
  ...(errors.reference === undefined ? [] : [{ text: errors.reference, href: "#export-reference" }]),
];

const textField = (body: unknown, name: string): string => {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
  return typeof value === "string" ? value : "";
};

async function exportPost(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const packId = identifier(req.query["pack"]);
  if (caseId === undefined || packId === undefined || textField(req.body, "action") !== "export") return notFound(res);
  const overriding = textField(req.body, "override") === "1";
  const justification = textField(req.body, "justification");
  const reference = textField(req.body, "originator_reference");
  const here = publishedHref(caseId, packId);
  const blockedSent = (() => {
    const value = typeof req.body === "object" && req.body !== null ? (req.body as Record<string, unknown>)["blocked"] : undefined;
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : typeof value === "string" ? [value] : [];
  })();
  const errors = overriding ? exportErrors(justification, reference) : {};
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(res, 503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return unreadable(res);
  }
  if (summaryOf(errors).length > 0) {
    // Catch-up, 29 November 2026: the override's fields are redrawn only for a holder of `export_override`, as on the 422; anyone else's
    // hand-posted override is refused as the route's own refusal of it is answered (PB20): since 0.7.5 batch 4 (REQ-044), with the right
    // named. Nothing is sent either way.
    const rights = await rightsOf_(conduit);
    if (rights?.has("export_override") !== true) return rightPage(res, "export_override", EXPORT_WORDS.overrideDoing, caseId);
    return drawExport(res, 400, { kind: "override", action: here, blocked: blockedSent, mayOverride: true, errors: summaryOf(errors), justificationError: errors.justification, referenceError: errors.reference, justification, reference });
  }
  const body = overriding ? { justification, originator_reference: reference } : {};
  const sent = await ask(conduit, v1("investigations", caseId, "packs", packId, "export"), body);
  if (sent === undefined || sent.status >= 500) return unreadable(res);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200) {
    const read = readExport(sent.json);
    if (read === undefined) return unreadable(res);
    res.set("Cache-Control", "no-store");
    return drawExport(res, 200, { kind: "print", ...read, toPack: here }, read.title);
  }
  const answer = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>) : {};
  if (sent.status === 422) {
    const blocked = readBlocked(sent.json);
    if (blocked === undefined) return unreadable(res);
    const rights = await rightsOf_(conduit);
    return drawExport(res, 422, { kind: "override", action: here, blocked, mayOverride: rights?.has("export_override") === true, errors: [] });
  }
  if (sent.status === 403 && answer["error"] === "export_refused") return drawExport(res, 403, { kind: "exportRefused", toPack: here });
  const refusedFor = rightRequired(sent.status, sent.json);
  if (refusedFor !== undefined) return rightPage(res, refusedFor, refusedFor === "export_override" ? EXPORT_WORDS.overrideDoing : EXPORT_WORDS.exportDoing, caseId);
  const detail = answer["detail"];
  if (sent.status === 403 && typeof detail === "string") return drawExport(res, 403, { kind: "exportLevel", toPack: here });
  return notFound(res);
}

function drawExport(res: Response, status: number, view: Record<string, unknown>, title: string = PUBLISHED_WORDS.title): void {
  res.status(status).render("published", { title, page: "published", words: PUBLISHED_WORDS, exportWords: EXPORT_WORDS, view });
}

async function publishedHandler(req: Request, res: Response): Promise<void> {
  return req.method === "POST" ? exportPost(req, res) : publishedGet(req, res);
}

export const publishedPage: PageModule = {
  id: "reports-published",
  path: "/reports/published",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: publishedHandler,
};
