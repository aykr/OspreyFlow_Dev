/**
 * Reports › Published, a page of the GOV.UK tree (FC12; the owner's rulings R98, R100 and R124; the final prototype's `published`
 * screen). Report packs are gone (R124, ADR-113 Amendment 6): what is published is a closed dossier's version (FS4).
 *
 *   GET  /reports/published?case={case}                              the case's live publications this reader may read, newest first
 *   GET  /reports/published?case={case}&dossier={d}                   one, read as published: its newest live version, frozen, read-only
 *   GET  /reports/published?case={case}&dossier={d}&withdraw={v}      the withdrawal's form: a reason, kept in the record
 *   POST /reports/published?case={case}&dossier={d}&withdraw={v}      the withdrawal, then a `303` back to the list, said once
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, and adds no access rule (decision 5): the list
 * and the read ask `read_reports` and a Viewer's level, the withdrawal `record_assessment` and an Editor's. A dossier the reader may not
 * read is not in the list, and its read is the same 404 as one never published or withdrawn: all three are the unknown path's page
 * (rules 3 and 7). Withdraw is drawn for a holder of `record_assessment` and an Editor's level on the case (`dossiers.ts`'s `offers`, as the route asks: review S1); it is not a gate: the route decides,
 * and a refusal for want of a right says the right by name (REQ-044). The Reports places' tab row is drawn above.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import type { Place } from "./views/alertMonitoringWords.js";
import { offers } from "./dossiers.js";
import { SIDE_WORDS, dossierOf, dossiersHref } from "./views/dossiersWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { PUBLISHED_PATH, PUBLISHED_WORDS, conclusionWords, publicationHref, publicationsOf, publishedHref, withdrawHref } from "./views/publishedWords.js";
import type { Publication } from "./views/publishedWords.js";
import { RIGHT_HELP, placesFor, rightsOf } from "./views/reportsNav.js";
import { refusalWords } from "./views/studioWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";

declare module "express-session" {
  interface SessionData {
    /** Published's last withdrawal, for the case it was done in: said once, then forgotten. */
    publishedDone?: { caseId: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const W = PUBLISHED_WORDS;
const MAX_REASON = 2000;

function draw(res: Response, status: number, view: Record<string, unknown>, title: string = W.title, extra: Record<string, unknown> = {}): void {
  res.status(status).render("published", { title, page: "published", words: W, view, ...extra });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const unreadable = (res: Response, status = 502): void => draw(res, status, { kind: "unreadable" });
const ended = (res: Response): void => draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });

/** A refusal for want of a right, said with the right named and to ask an administrator (REQ-044): true of the person whatever the
 * case, so saying it reveals nothing of a case or a dossier (rule 3). */
const rightPage = (res: Response, right: string, doing: string): void =>
  draw(res, 403, { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, doing, RIGHT_HELP) }, RIGHT_NEEDED_WORDS.title);

async function ask(conduit: Conduit, path: string, json?: unknown): Promise<Reply | undefined> {
  try {
    return await conduit(json === undefined ? { path } : { method: "POST", path, json });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function conduitAs(req: Request, res: Response): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unreadable(res, 503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: published: the person's access could not be prepared (502)");
    unreadable(res);
    return undefined;
  }
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

async function rightsOf_(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  const reply = await ask(conduit, v1("me", "rights"));
  return reply?.status === 200 ? rightsOf(reply.json) : undefined;
}

/** A read answered by the page when it is not a 200 (the right named, the unknown path's page, or "could not be read"). */
async function read(res: Response, conduit: Conduit, path: string): Promise<unknown> {
  const reply = await ask(conduit, path);
  if (reply === undefined || reply.status >= 500) return unreadable(res);
  if (reply.status === 401) return ended(res);
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return rightPage(res, right, W.rightDoing);
  if (reply.status >= 400) return notFound(res);
  if (reply.status !== 200) return unreadable(res);
  return reply.json ?? null;
}

interface Where {
  caseId: string;
  dossierId: string | undefined;
  withdraw: number | undefined;
}

/** A withdrawal's address: the case, the dossier and the version. */
interface Full {
  caseId: string;
  dossierId: string;
  withdraw: number;
}

/** The case, and the dossier and version where the address names them; `undefined` for an address that is not the page's. */
function whereOf(req: Request): Where | undefined {
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined) return undefined;
  const dossierId = req.query["dossier"] === undefined ? undefined : identifier(req.query["dossier"]);
  if (req.query["dossier"] !== undefined && dossierId === undefined) return undefined;
  const raw = req.query["withdraw"];
  if (raw === undefined) return { caseId, dossierId, withdraw: undefined };
  if (dossierId === undefined || typeof raw !== "string" || !/^[1-9][0-9]{0,5}$/.test(raw)) return undefined;
  return { caseId, dossierId, withdraw: Number(raw) };
}

const listPath = (caseId: string): string => v1("investigations", caseId, "published", "dossiers");

/** The list's rows, as the template draws them. */
const rowsOf = (caseId: string, list: Publication[], mayWithdraw: boolean): Record<string, unknown>[] =>
  list.map((p) => ({
    ...p,
    href: publicationHref(caseId, p.dossierId),
    detail: W.detail(p.version, p.marking),
    withdrawHref: mayWithdraw ? withdrawHref(caseId, p.dossierId, p.version) : undefined,
  }));

async function listPage(req: Request, res: Response, conduit: Conduit, caseId: string): Promise<void> {
  const body = await read(res, conduit, listPath(caseId));
  if (body === undefined) return;
  const list = publicationsOf(body);
  if (list === undefined) return unreadable(res);
  const rights = await rightsOf_(conduit);
  const places: Place = placesFor(servedPaths(req), rights, caseId, "published");
  const done = req.session.publishedDone;
  delete req.session.publishedDone;
  const said = done !== undefined && done.caseId === caseId ? W.withdrawn : undefined;
  draw(res, 200, { kind: "list", places, rows: rowsOf(caseId, list, (await offers(conduit, caseId)).change), dossiersHref: dossiersHref(caseId) }, W.title, { said });
}

async function publicationPage(res: Response, conduit: Conduit, caseId: string, dossierId: string): Promise<void> {
  const body = await read(res, conduit, v1("investigations", caseId, "published", "dossiers", dossierId));
  if (body === undefined) return;
  const dossier = dossierOf(body);
  if (dossier === undefined) return unreadable(res);
  const sides = (["for", "against"] as const).map((side) => {
    const entries = dossier.entries.filter((e) => e.side === side);
    return { side, heading: W.evidence(side === "for" ? W.forWord : W.againstWord, entries.length), entries, label: SIDE_WORDS[side] };
  });
  draw(res, 200, {
    kind: "publication",
    hypothesis: dossier.hypothesis,
    line: W.frozenLine(dossier.version),
    marking: W.marking(dossier.marking),
    conclusion: dossier.conclusion === null ? undefined : { status: conclusionWords(dossier.status, dossier.conclusion.confidence), text: dossier.conclusion.text },
    sides,
    gaps: dossier.gaps,
    toList: publishedHref(caseId),
  }, dossier.hypothesis);
}

/** The withdrawal's form, for a publication in the list this reader is sent; anything else is the unknown path's page. */
async function withdrawForm(res: Response, conduit: Conduit, where: Full, status = 200, typed = "", problem?: string): Promise<void> {
  const body = await read(res, conduit, listPath(where.caseId));
  if (body === undefined) return;
  const list = publicationsOf(body);
  if (list === undefined) return unreadable(res);
  const shown = list.find((p) => p.dossierId === where.dossierId && p.version === where.withdraw);
  if (shown === undefined) return notFound(res);
  draw(res, status, {
    kind: "withdraw",
    heading: W.withdrawTitle(shown.version, shown.hypothesis),
    action: withdrawHref(where.caseId, where.dossierId, where.withdraw),
    cancel: publishedHref(where.caseId),
    version: shown.version,
    typed,
    problem,
  }, W.withdrawTitle(shown.version, shown.hypothesis));
}

async function publishedGet(req: Request, res: Response): Promise<void> {
  const where = whereOf(req);
  if (where === undefined) return notFound(res);
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (where.dossierId === undefined) return listPage(req, res, conduit, where.caseId);
  if (where.withdraw === undefined) return publicationPage(res, conduit, where.caseId, where.dossierId);
  return withdrawForm(res, conduit, { caseId: where.caseId, dossierId: where.dossierId, withdraw: where.withdraw });
}

async function publishedPost(req: Request, res: Response): Promise<void> {
  const where = whereOf(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (where === undefined || where.dossierId === undefined || where.withdraw === undefined || body["action"] !== "withdraw") return notFound(res);
  const full: Full = { caseId: where.caseId, dossierId: where.dossierId, withdraw: where.withdraw };
  const reason = typeof body["reason"] === "string" ? body["reason"] : "";
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  // REQ-008: the problem said in the summary, linked to the field, and at the field; nothing is sent.
  if (reason.trim() === "") return withdrawForm(res, conduit, full, 400, reason, W.reasonMissing);
  if (reason.length > MAX_REASON) return withdrawForm(res, conduit, full, 400, reason, W.reasonLong);
  const sent = await ask(conduit, v1("investigations", full.caseId, "dossiers", full.dossierId, "publications", String(full.withdraw), "withdraw"), { reason: reason.trim() });
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "write-failed" });
  if (sent.status === 401) return ended(res);
  if (sent.status >= 200 && sent.status < 300) {
    req.session.publishedDone = { caseId: full.caseId };
    res.redirect(303, publishedHref(full.caseId));
    return;
  }
  const right = rightRequired(sent.status, sent.json);
  if (right !== undefined) return rightPage(res, right, W.withdrawDoing);
  if (sent.status === 403) return draw(res, 403, { kind: "cannot" });
  if (sent.status === 422) {
    const detail = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>)["detail"] : undefined;
    return withdrawForm(res, conduit, full, 400, reason, typeof detail === "string" ? detail : W.reasonMissing);
  }
  return notFound(res);
}

export const publishedPage: PageModule = {
  id: "reports-published",
  path: "/reports/published",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: (req, res, next) => {
    (req.method === "POST" ? publishedPost(req, res) : publishedGet(req, res)).catch(next);
  },
};
