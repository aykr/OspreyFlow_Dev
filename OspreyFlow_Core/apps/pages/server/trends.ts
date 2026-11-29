/**
 * Trends, a page of the GOV.UK tree (slice GR4d1; ADR-113 decision 1; ADR-126 decision 6; ADR-152 decisions 5, 6, 7, 10 and 12; FUNCTIONS
 * row `reports-trends`; scenario TB; the reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET  /reports/trends?case={case id}[&done=deleted]           the case's saved trends, each a link
 *   GET  /reports/trends?case={case id}&trend={trend id}         one trend's figures: a plain SVG chart and the table of the same figures
 *   GET  /reports/trends?case={case id}&trend={trend id}&delete=1  Delete's confirmation (Q1 (a))
 *   POST /reports/trends?case={case id}                          action=delete (`DELETE …/trends/{id}`) or action=add (`POST …/packs/{pack}/items`)
 *
 * Its own row, `reports-trends` (one id is one page), whose route stays empty until GR4d2 (building a trend) makes the function whole.
 * Every read is as the person (`conduit.ts`) and the page adds no access rule (decision 5): the list and the figures ask `run_analysis` and
 * a Viewer's level, and any refusal of them is the unknown path's page, with none of the Conduit's words. Delete and Add to pack are drawn
 * by `/v1/me/rights` (`run_analysis`, `record_assessment`: Q2 (a)), not a gate: each route asks its own right and an Editor's level, and its
 * 403 for the level is the page's own sentence. A trend past the analytics' bounds (409 `limit_exceeded`) is said in words with the limit,
 * with no chart and no table (rule 2). The Reports places' navigation (GR3c) is drawn above.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import type { Place } from "./views/alertMonitoringWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { placesFor, rightsOf } from "./views/reportsNav.js";
import { refusalWords } from "./views/studioWords.js";
import { TRENDS_WORDS, readFigures, readLimit, readPacks, readSaved } from "./views/trendsWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const PATH = "/reports/trends";
const listHref = (caseId: string, tail = ""): string => `${PATH}?case=${encodeURIComponent(caseId)}${tail}`;
const trendHref = (caseId: string, trendId: string, tail = ""): string => listHref(caseId, `&trend=${encodeURIComponent(trendId)}${tail}`);

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("trends", { title: TRENDS_WORDS.title, page: "trends", words: TRENDS_WORDS, view });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const unreadable = (res: Response, status = 502): void => draw(res, status, { kind: "unreadable" });

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

async function open(req: Request, res: Response): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return void unreadable(res, 503);
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: trends: the person's access could not be prepared (502)");
    return void unreadable(res);
  }
}

/** A read the page cannot do without: its body when 200, else the page's own answer is sent and `undefined` returned. */
async function needed(conduit: Conduit, res: Response, path: string): Promise<Reply | undefined> {
  const reply = await ask(conduit, { path });
  if (reply === undefined || reply.status >= 500) return void unreadable(res);
  if (reply.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (reply.status >= 400 && reply.status !== 409) return void notFound(res);
  return reply;
}

async function rightsAndPlaces(req: Request, conduit: Conduit, caseId: string): Promise<{ rights: ReadonlySet<string> | undefined; places: Place[] }> {
  const reply = await ask(conduit, { path: v1("me", "rights") });
  const rights = reply?.status === 200 ? rightsOf(reply.json) : undefined;
  return { rights, places: placesFor(servedPaths(req), rights, caseId, "trends") };
}

async function listGet(req: Request, res: Response, conduit: Conduit, caseId: string): Promise<void> {
  const reply = await needed(conduit, res, v1("investigations", caseId, "trends"));
  if (reply === undefined) return;
  const saved = reply.status === 200 ? readSaved(reply.json) : undefined;
  if (saved === undefined) return unreadable(res);
  const { places } = await rightsAndPlaces(req, conduit, caseId);
  draw(res, 200, {
    kind: "list",
    places,
    done: req.query["done"] === "deleted" ? TRENDS_WORDS.deleted : undefined,
    trends: saved.map((t) => ({ href: trendHref(caseId, t.id), title: t.title, outside: t.outside })),
  });
}

/** One trend: the list (its title, and whether it is outside the case's domains), then its figures, then the packs for Add to pack. */
async function trendGet(req: Request, res: Response, conduit: Conduit, caseId: string, trendId: string, status = 200, more: Record<string, unknown> = {}): Promise<void> {
  const listed = await needed(conduit, res, v1("investigations", caseId, "trends"));
  if (listed === undefined) return;
  const saved = listed.status === 200 ? readSaved(listed.json) : undefined;
  if (saved === undefined) return unreadable(res);
  const figures = await needed(conduit, res, v1("investigations", caseId, "trends", trendId, "figures"));
  if (figures === undefined) return;
  const named = saved.find((t) => t.id === trendId);
  const { rights, places } = await rightsAndPlaces(req, conduit, caseId);
  const base = { places, toList: listHref(caseId), trendId, action: listHref(caseId), outside: named?.outside === true, ...more };
  if (figures.status === 409) {
    const limit = readLimit(figures.json);
    if (limit === undefined || named === undefined) return unreadable(res);
    return draw(res, 409, { kind: "limit", ...base, title: named.title, limit: TRENDS_WORDS.limit(named.title, limit.kind, limit.wouldBe, limit.cap) });
  }
  const trend = figures.status === 200 ? readFigures(trendId, figures.json) : undefined;
  if (trend === undefined) return unreadable(res);
  if (req.query["delete"] === "1") return draw(res, 200, { kind: "confirm", ...base, title: trend.title, confirm: TRENDS_WORDS.confirmDelete(trend.title) });
  let packs: { id: string; title: string }[] | undefined;
  if (rights?.has("record_assessment") === true) {
    const reply = await ask(conduit, { path: v1("investigations", caseId, "packs") });
    packs = reply?.status === 200 ? readPacks(reply.json) : undefined;
  }
  draw(res, status, {
    kind: "trend",
    ...base,
    trend,
    canDelete: rights?.has("run_analysis") === true,
    deleteHref: trendHref(caseId, trendId, "&delete=1"),
    packs: packs?.map((p, n) => ({ ...p, checked: n === 0 })),
    packsHref: `/packs?case=${encodeURIComponent(caseId)}`,
  });
}

async function trendsGet(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const trendId = req.query["trend"] === undefined ? undefined : identifier(req.query["trend"]);
  if (caseId === undefined || (req.query["trend"] !== undefined && trendId === undefined)) return notFound(res);
  const conduit = await open(req, res);
  if (conduit === undefined) return;
  return trendId === undefined ? listGet(req, res, conduit, caseId) : trendGet(req, res, conduit, caseId, trendId);
}

const fieldOf = (body: unknown, name: string): string | undefined => {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
  return typeof value === "string" ? value : undefined;
};

async function trendsPost(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const action = fieldOf(req.body, "action");
  const trendId = identifier(fieldOf(req.body, "trend"));
  const packId = action === "add" ? identifier(fieldOf(req.body, "pack")) : undefined;
  if (caseId === undefined || trendId === undefined || (action !== "delete" && action !== "add") || (action === "add" && packId === undefined)) return notFound(res);
  const conduit = await open(req, res);
  if (conduit === undefined) return;
  const sent =
    action === "delete"
      ? await ask(conduit, { method: "DELETE", path: v1("investigations", caseId, "trends", trendId) })
      : await ask(conduit, { method: "POST", path: v1("investigations", caseId, "packs", packId as string, "items"), json: { kind: "trend", trend_id: trendId } });
  if (sent === undefined || sent.status >= 500) return unreadable(res);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (action === "delete" && sent.status === 204) return res.redirect(303, listHref(caseId, "&done=deleted"));
  if (action === "add" && (sent.status === 200 || sent.status === 201)) {
    return res.redirect(303, `/packs?case=${encodeURIComponent(caseId)}&pack=${encodeURIComponent(packId as string)}`);
  }
  // A right not held is the unknown path's page; the level not enough (the case's own 403, which names no right) the page's sentence.
  const detail = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>)["detail"] : undefined;
  const rightRefused = typeof detail === "object" && detail !== null && (detail as Record<string, unknown>)["error"] === "right_required";
  if (sent.status === 403 && !rightRefused) return draw(res, 403, { kind: "level", toList: listHref(caseId), level: action === "delete" ? TRENDS_WORDS.levelDelete : TRENDS_WORDS.levelAdd });
  return notFound(res);
}

async function trendsHandler(req: Request, res: Response): Promise<void> {
  return req.method === "POST" ? trendsPost(req, res) : trendsGet(req, res);
}

export const trendsPage: PageModule = {
  id: "reports-trends",
  path: PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: trendsHandler,
};
