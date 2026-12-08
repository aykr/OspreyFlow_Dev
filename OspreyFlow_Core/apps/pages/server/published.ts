/**
 * Reports › Published, a page of the GOV.UK tree (FC12; the owner's rulings R98, R100 and R124; the final prototype's `published`
 * screen). Report packs are gone (R124, ADR-113 Amendment 6): what is published is a closed dossier's version (FS4) or a report's (FS6,
 * R99), listed together, newest first (Amendment 7 decision 5).
 *
 *   GET  /reports/published?case={case}                              the case's live publications this reader may read, newest first
 *   GET  /reports/published?case={case}&dossier={d}                   one, read as published: its newest live version, frozen, read-only
 *   GET  /reports/published?case={case}&report={r}                    the same for a report, its figures as this reader is shown them
 *   GET  /reports/published?case={case}&dossier={d}&withdraw={v}      the withdrawal's form: a reason, kept in the record (or &report=)
 *   POST /reports/published?case={case}&dossier={d}&withdraw={v}      the withdrawal, then a `303` back to the list, said once (or &report=)
 *
 * A report is read here, through `GET …/published/reports/{r}` (`read_reports`), and not on the canvas page: the canvas reads drafts,
 * which ask `investigate` (R100), so a Reports viewer sent there would be refused, and an investigator would be shown the draft, not
 * what was published.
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
import {
  PUBLISHED_WORDS, conclusionWords, publicationHref, publicationsOf, publishedHref, reportPublicationHref, reportPublicationsOf, reportWithdrawHref,
  withdrawHref,
} from "./views/publishedWords.js";
import type { Publication, ReportPublication } from "./views/publishedWords.js";
import { CANVAS_WORDS, reportOf } from "./views/reportCanvasWords.js";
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

/** What is published: a dossier or a report, by id. */
interface Target {
  kind: "dossier" | "report";
  id: string;
}

interface Where {
  caseId: string;
  target: Target | undefined;
  withdraw: number | undefined;
}

/** A withdrawal's address: the case, the dossier or report, and the version. */
interface Full {
  caseId: string;
  target: Target;
  withdraw: number;
}

/** The case, and the dossier or report and version where the address names them; `undefined` for an address that is not the page's
 * (both a dossier and a report named is one). */
function whereOf(req: Request): Where | undefined {
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined) return undefined;
  const named = (["dossier", "report"] as const).filter((k) => req.query[k] !== undefined);
  if (named.length > 1) return undefined;
  const kind = named[0];
  const id = kind === undefined ? undefined : identifier(req.query[kind]);
  if (kind !== undefined && id === undefined) return undefined;
  const target = kind === undefined || id === undefined ? undefined : { kind, id };
  const raw = req.query["withdraw"];
  if (raw === undefined) return { caseId, target, withdraw: undefined };
  if (target === undefined || typeof raw !== "string" || !/^[1-9][0-9]{0,5}$/.test(raw)) return undefined;
  return { caseId, target, withdraw: Number(raw) };
}

const listPath = (caseId: string, kind: Target["kind"]): string => v1("investigations", caseId, "published", kind === "dossier" ? "dossiers" : "reports");

/** One row of the list, a dossier's or a report's, as the template draws it. */
interface Row {
  kind: Target["kind"];
  id: string;
  version: number;
  title: string;
  href: string;
  detail: string;
  conclusion: string;
  by: string;
  day: string;
  at: string;
  withdrawHref: string | undefined;
}

const dossierRow = (caseId: string, p: Publication, mayWithdraw: boolean): Row => ({
  kind: "dossier", id: p.dossierId, version: p.version, title: p.hypothesis, href: publicationHref(caseId, p.dossierId),
  detail: W.detail(p.version, p.marking), conclusion: p.conclusion, by: p.by, day: p.day, at: p.at,
  withdrawHref: mayWithdraw ? withdrawHref(caseId, p.dossierId, p.version) : undefined,
});

const reportRow = (caseId: string, p: ReportPublication, mayWithdraw: boolean): Row => ({
  kind: "report", id: p.reportId, version: p.version, title: p.title, href: reportPublicationHref(caseId, p.reportId),
  detail: W.reportDetail(p.version, p.marking), conclusion: W.reportConclusion, by: p.by, day: p.day, at: p.at,
  withdrawHref: mayWithdraw ? reportWithdrawHref(caseId, p.reportId, p.version) : undefined,
});

/** Both lists, each read strictly, as rows, newest first (each is sent newest first; a tie keeps the dossier first). `undefined` when the
 * page has answered in their place: a refusal, or either list unreadable, which is the whole page's "could not be read", never half a
 * list (rule 2). */
async function rowsOf(res: Response, conduit: Conduit, caseId: string, mayWithdraw: boolean): Promise<Row[] | undefined> {
  const dossierBody = await read(res, conduit, listPath(caseId, "dossier"));
  if (dossierBody === undefined) return undefined;
  const dossiers = publicationsOf(dossierBody);
  if (dossiers === undefined) return void unreadable(res);
  const reportBody = await read(res, conduit, listPath(caseId, "report"));
  if (reportBody === undefined) return undefined;
  const reports = reportPublicationsOf(reportBody);
  if (reports === undefined) return void unreadable(res);
  const rows = [...dossiers.map((p) => dossierRow(caseId, p, mayWithdraw)), ...reports.map((p) => reportRow(caseId, p, mayWithdraw))];
  return rows.map((r, i) => ({ r, i, t: new Date(r.at).getTime() })).sort((a, z) => z.t - a.t || a.i - z.i).map(({ r }) => r);
}

async function listPage(req: Request, res: Response, conduit: Conduit, caseId: string): Promise<void> {
  const rows = await rowsOf(res, conduit, caseId, (await offers(conduit, caseId)).change);
  if (rows === undefined) return;
  const rights = await rightsOf_(conduit);
  const places: Place = placesFor(servedPaths(req), rights, caseId, "published");
  const done = req.session.publishedDone;
  delete req.session.publishedDone;
  const said = done !== undefined && done.caseId === caseId ? W.withdrawn : undefined;
  draw(res, 200, { kind: "list", places, rows, dossiersHref: dossiersHref(caseId) }, W.title, { said });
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

/** One report read as published: its newest live version, frozen, each block's figures as the route computed them for this reader, and no
 * form. Drawn with the canvas's words for a block, so a block reads here as it does on the canvas. */
async function reportPage(res: Response, conduit: Conduit, caseId: string, reportId: string): Promise<void> {
  const body = await read(res, conduit, v1("investigations", caseId, "published", "reports", reportId));
  if (body === undefined) return;
  const report = reportOf(body);
  if (report === undefined) return unreadable(res);
  const marking = typeof (body as Record<string, unknown>)["marking"] === "string" ? String((body as Record<string, unknown>)["marking"]) : "";
  // The owner's R155, Published 2 (a): an editor who may read and change the draft is offered it on the canvas. Published itself still
  // reads only what was published (R100); the link is no gate, the canvas's routes decide.
  const may = await offers(conduit, caseId);
  const editHref = may.change && may.investigate
    ? `/reports/canvas?case=${encodeURIComponent(caseId)}&report=${encodeURIComponent(reportId)}&edit=1`
    : undefined;
  draw(res, 200, {
    kind: "report",
    title: report.title,
    editHref,
    line: W.reportFrozenLine(report.version),
    marking: W.marking(marking),
    blocks: report.blocks,
    toList: publishedHref(caseId),
  }, report.title, { canvasWords: CANVAS_WORDS });
}

/** The withdrawal's form, for a publication in the list this reader is sent; anything else is the unknown path's page. */
async function withdrawForm(res: Response, conduit: Conduit, where: Full, status = 200, typed = "", problem?: string): Promise<void> {
  const rows = await rowsOf(res, conduit, where.caseId, false);
  if (rows === undefined) return;
  const shown = rows.find((r) => r.kind === where.target.kind && r.id === where.target.id && r.version === where.withdraw);
  if (shown === undefined) return notFound(res);
  const action = where.target.kind === "dossier" ? withdrawHref(where.caseId, shown.id, shown.version) : reportWithdrawHref(where.caseId, shown.id, shown.version);
  draw(res, status, {
    kind: "withdraw",
    heading: W.withdrawTitle(shown.version, shown.title),
    action,
    cancel: publishedHref(where.caseId),
    version: shown.version,
    typed,
    problem,
  }, W.withdrawTitle(shown.version, shown.title));
}

async function publishedGet(req: Request, res: Response): Promise<void> {
  const where = whereOf(req);
  if (where === undefined) return notFound(res);
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (where.target === undefined) return listPage(req, res, conduit, where.caseId);
  if (where.withdraw === undefined) {
    return where.target.kind === "dossier" ? publicationPage(res, conduit, where.caseId, where.target.id) : reportPage(res, conduit, where.caseId, where.target.id);
  }
  return withdrawForm(res, conduit, { caseId: where.caseId, target: where.target, withdraw: where.withdraw });
}

async function publishedPost(req: Request, res: Response): Promise<void> {
  const where = whereOf(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (where === undefined || where.target === undefined || where.withdraw === undefined || body["action"] !== "withdraw") return notFound(res);
  const full: Full = { caseId: where.caseId, target: where.target, withdraw: where.withdraw };
  const reason = typeof body["reason"] === "string" ? body["reason"] : "";
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  // REQ-008: the problem said in the summary, linked to the field, and at the field; nothing is sent.
  if (reason.trim() === "") return withdrawForm(res, conduit, full, 400, reason, W.reasonMissing);
  if (reason.length > MAX_REASON) return withdrawForm(res, conduit, full, 400, reason, W.reasonLong);
  const family = full.target.kind === "dossier" ? "dossiers" : "canvas-reports";
  const sent = await ask(conduit, v1("investigations", full.caseId, family, full.target.id, "publications", String(full.withdraw), "withdraw"), { reason: reason.trim() });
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
