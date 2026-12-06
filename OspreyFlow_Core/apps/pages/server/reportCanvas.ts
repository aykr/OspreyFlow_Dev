/**
 * Reports › Reports, the report canvas, a page of the GOV.UK tree (FS6, FC12; the owner's rulings R99 and R100; the final prototype's
 * `reports` screen's Reports tab and its `reportcanvas` screen), drawn on the server and whole without a script. The prototype drags
 * blocks onto a grid; here every drag is a button or a form (R99: "every action also has a button"), and the grid is drawn as the
 * blocks' order, top to bottom.
 *
 *   GET  /reports/canvas?case=…                        the case's reports, View and, for an editor, Edit; Start a report
 *   GET  /reports/canvas?case=…&start=1                Start a report: its title
 *   GET  /reports/canvas?case=…&report=…[&edit=1]      one report read, each block's figures as this reader is shown them; with `edit`,
 *                                                       its forms for an editor: Add a block, Move up, Move down, Remove, Tidy, Publish
 *   POST /reports/canvas?case=…[&report=…]             one form (`action`), one call, then a 303 back to the report, said once
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, and adds no access rule (decision 5): the routes
 * ask `investigate` and a Viewer's level to read a draft, and `record_assessment` and an Editor's to change one. Forms are drawn for a
 * holder of both (`dossiers.ts`'s `offers`, as the route asks); a change posted by anyone else is the route's refusal, said. A refusal
 * for want of a right says the right (REQ-044); a report not in the case is the unknown path's page (rule 3); a failure or a body the
 * strict reader cannot read is "could not be read" (502), never an empty report (rule 2).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { offers } from "./dossiers.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { CANVAS_PATH, CANVAS_WORDS, VIEW_CHOICES, canvasHref, reportHref, reportOf, reportsOf } from "./views/reportCanvasWords.js";
import type { BlockView, Said } from "./views/reportCanvasWords.js";
import { RIGHT_HELP } from "./views/reportsNav.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";

declare module "express-session" {
  interface SessionData {
    /** The canvas's last change done, for the report it was done to: said once, then forgotten. */
    canvasSaid?: { reportId: string; said: Said };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const W = CANVAS_WORDS;
const plain = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

function draw(res: Response, status: number, view: Record<string, unknown>, title: string = W.title, extra: Record<string, unknown> = {}): void {
  res.status(status).render("report-canvas", { title, page: "report-canvas", words: W, viewChoices: VIEW_CHOICES, view, ...extra });
}

const rightPage = (res: Response, right: string, doing: string): void =>
  draw(res, 403, { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, doing, RIGHT_HELP) }, RIGHT_NEEDED_WORDS.title);

async function ask(conduit: Conduit, path: string, method: "GET" | "POST" | "PUT" | "DELETE" = "GET", json?: unknown): Promise<Reply | undefined> {
  try {
    return await conduit({ path, method, ...(json === undefined ? {} : { json }) });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function conduitAs(req: Request, res: Response): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    draw(res, 503, { kind: "unreadable" });
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: report canvas: the person's access could not be prepared (502)");
    draw(res, 502, { kind: "unreadable" });
    return undefined;
  }
}

/** A read the page cannot do without; `undefined` when the page has answered in its place. */
async function read(res: Response, conduit: Conduit, path: string): Promise<unknown> {
  const reply = await ask(conduit, path);
  if (reply === undefined || reply.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (reply.status === 401) return draw(res, 401, { kind: "ended" });
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return rightPage(res, right, W.rightDoing);
  if (reply.status >= 400) return notFound(res);
  if (reply.status !== 200) return draw(res, 502, { kind: "unreadable" });
  return reply.json ?? null;
}

interface Where {
  caseId: string;
  reportId: string | undefined;
  edit: boolean;
  start: boolean;
}

function whereOf(req: Request): Where | undefined {
  const caseId = req.query["case"];
  const reportId = req.query["report"];
  const known = new Set(["case", "report", "edit", "start"]);
  if (!plain(caseId) || Object.keys(req.query).some((k) => !known.has(k))) return undefined;
  if (reportId !== undefined && !plain(reportId)) return undefined;
  return { caseId, reportId: reportId as string | undefined, edit: req.query["edit"] === "1", start: req.query["start"] === "1" };
}

/** Each block's Move up and Move down: the place it takes, just above or below its neighbour; none at an end. */
function moves(blocks: BlockView[]): { up?: BlockView["place"]; down?: BlockView["place"] }[] {
  return blocks.map((b, i) => {
    const above = blocks[i - 1];
    const below = blocks[i + 1];
    return {
      ...(above === undefined ? {} : { up: { ...b.place, x: above.place.x, y: Math.max(0, above.place.y - 1) } }),
      ...(below === undefined ? {} : { down: { ...b.place, x: below.place.x, y: below.place.y + 1 } }),
    };
  });
}

async function canvasGet(
  req: Request, res: Response, problem?: { status: number; field: string; text: string; typed: Record<string, string> },
  force: { start?: boolean; edit?: boolean } = {},
): Promise<void> {
  const found = whereOf(req);
  if (found === undefined) return notFound(res);
  // A problem redraws the form it came from (Express's query cannot be changed, so the caller says which).
  const where = { ...found, start: found.start || force.start === true, edit: found.edit || force.edit === true };
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (where.reportId === undefined) {
    const body = await read(res, conduit, v1("investigations", where.caseId, "canvas-reports"));
    if (body === undefined) return;
    const list = reportsOf(body);
    if (list === undefined) return draw(res, 502, { kind: "unreadable" });
    const mayChange = (await offers(conduit, where.caseId)).change;
    if (where.start) {
      if (!mayChange) return draw(res, 403, { kind: "cannot" });
      return draw(res, problem?.status ?? 200, { kind: "start", action: canvasHref(where.caseId), cancel: canvasHref(where.caseId), problem, typed: problem?.typed ?? {} },
        W.startTitle);
    }
    return draw(res, 200, {
      kind: "list", mayChange, startHref: canvasHref(where.caseId, "&start=1"),
      rows: list.map((r) => ({ ...r, href: reportHref(where.caseId, r.id), editHref: reportHref(where.caseId, r.id, "&edit=1") })),
    });
  }
  const body = await read(res, conduit, v1("investigations", where.caseId, "canvas-reports", where.reportId));
  if (body === undefined) return;
  const report = reportOf(body);
  if (report === undefined) return draw(res, 502, { kind: "unreadable" });
  const mayChange = where.edit && (await offers(conduit, where.caseId)).change;
  const done = req.session.canvasSaid;
  delete req.session.canvasSaid;
  const said = done !== undefined && done.reportId === report.id && problem === undefined ? W.said[done.said] : undefined;
  draw(res, problem?.status ?? 200, {
    kind: "report", report, mayChange, moves: moves(report.blocks), action: reportHref(where.caseId, report.id),
    editHref: reportHref(where.caseId, report.id, "&edit=1"), doneHref: reportHref(where.caseId, report.id), toList: canvasHref(where.caseId),
    problem, typed: problem?.typed ?? {},
  }, report.title, { said });
}

interface Call {
  method: "POST" | "PUT" | "DELETE";
  path: string;
  json?: unknown;
  said: Said;
  field: string;
}

const field = (body: Record<string, unknown>, name: string): string => (typeof body[name] === "string" ? (body[name] as string) : "");
const whole = (value: string): number | undefined => (/^[0-9]{1,4}$/.test(value) ? Number(value) : undefined);

/** The form's one call, or a problem said at its field (nothing sent), or `undefined` for a form that is not the page's. */
function callOf(where: Where, body: Record<string, unknown>): Call | { field: string; text: string } | undefined {
  const base = v1("investigations", where.caseId, "canvas-reports");
  const action = field(body, "action");
  if (action === "start") {
    const title = field(body, "title").trim();
    return title === "" ? { field: "title", text: W.titleMissing } : { method: "POST", path: base, json: { title }, said: "started", field: "title" };
  }
  if (where.reportId === undefined) return undefined;
  const one = `${base}/${encodeURIComponent(where.reportId)}`;
  const block = field(body, "block");
  if (action === "title") {
    const title = field(body, "title").trim();
    return title === "" ? { field: "title", text: W.titleMissing } : { method: "PUT", path: `${one}/title`, json: { title }, said: "titled", field: "title" };
  }
  if (action === "add") {
    const source = field(body, "source");
    const kind = field(body, "kind").trim();
    const view = field(body, "view");
    if (source !== "event" && source !== "item") return undefined;
    if (kind === "") return { field: "kind", text: W.kindMissing };
    if (!VIEW_CHOICES[source].some((v) => v.value === view)) return { field: "view", text: W.viewNotFor(source) };
    const optional = (name: string): string | null => (field(body, name).trim() === "" ? null : field(body, name).trim());
    return { method: "POST", path: `${one}/blocks`, said: "added", field: "kind",
      json: { source, kind, view, property: optional("property"), date_from: optional("date_from"), date_to: optional("date_to") } };
  }
  if (action === "move" && plain(block)) {
    const place = ["x", "y", "w", "h"].map((k) => whole(field(body, k)));
    if (place.some((v) => v === undefined)) return undefined;
    const [x, y, w, h] = place as number[];
    return { method: "PUT", path: `${one}/blocks/${encodeURIComponent(block)}/place`, json: { x, y, w, h }, said: "moved", field: "main-content" };
  }
  if (action === "remove" && plain(block)) return { method: "DELETE", path: `${one}/blocks/${encodeURIComponent(block)}`, said: "removed", field: "main-content" };
  if (action === "tidy") return { method: "POST", path: `${one}/tidy`, said: "tidied", field: "main-content" };
  if (action === "publish") return { method: "POST", path: `${one}/publish`, said: "published", field: "main-content" };
  return undefined;
}

async function canvasPost(req: Request, res: Response): Promise<void> {
  const where = whereOf(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (where === undefined) return notFound(res);
  const call = callOf(where, body);
  if (call === undefined) return notFound(res);
  const typed = Object.fromEntries(["title", "kind", "property", "date_from", "date_to"].map((k) => [k, field(body, k)]));
  if (!("method" in call)) {
    return canvasGet(req, res, { status: 400, field: call.field, text: call.text, typed }, { start: field(body, "action") === "start", edit: where.reportId !== undefined });
  }
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  const reply = await ask(conduit, call.path, call.method, call.json);
  if (reply === undefined || reply.status >= 500) return draw(res, 502, { kind: "write-failed" });
  if (reply.status === 401) return draw(res, 401, { kind: "ended" });
  if (reply.status >= 200 && reply.status < 300) {
    const madeId = call.said === "started" && typeof reply.json === "object" && reply.json !== null ? (reply.json as Record<string, unknown>)["id"] : where.reportId;
    if (!plain(madeId)) return draw(res, 502, { kind: "unreadable" });
    req.session.canvasSaid = { reportId: madeId, said: call.said };
    res.redirect(303, reportHref(where.caseId, madeId, "&edit=1"));
    return;
  }
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return rightPage(res, right, W.changeDoing);
  if (reply.status === 403) return draw(res, 403, { kind: "cannot" });
  if (reply.status === 404) return notFound(res);
  const detail = typeof reply.json === "object" && reply.json !== null ? (reply.json as Record<string, unknown>)["detail"] : undefined;
  return canvasGet(req, res, { status: 400, field: call.field, text: typeof detail === "string" ? detail : W.writeFailed, typed },
    { start: call.said === "started", edit: call.said !== "started" });
}

export const reportCanvasPage: PageModule = {
  id: "reports-canvas",
  path: CANVAS_PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: (req, res, next) => {
    (req.method === "POST" ? canvasPost(req, res) : canvasGet(req, res)).catch(next);
  },
};
