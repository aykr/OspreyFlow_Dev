/**
 * Connection strength, a page of the GOV.UK tree (slice RM4a; ADR-139 decisions 1, 3 and 7 and Amendment 2; ADR-152 decisions 5, 6, 7
 * and 12; FUNCTIONS row `connection-strength`; scenario CN; the reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET  /connection-strength?case={case id}[&done=saved]   the influencers in force in the case, in words; the Author's override form
 *   POST /connection-strength?case={case id}                 the override changed (`PUT …/strength-influencers`), then a 303 back
 *
 * Reads, as the person: `GET /v1/investigations/{id}/strength-influencers` (`investigate`, a Viewer's level). Any refusal of it is the
 * unknown path's page. The override's form is drawn only where the route says the reader may override (`can_override`, the case's Author;
 * not a gate: the route decides). On a change, the page reads the case afresh and sends **the case's own added influencers back exactly as
 * read** (Q2 (a): the `PUT` replaces the whole override, so a switch-off never drops one; adding one is RM4b2's), with the influencers
 * switched off, the composition and why. A refused influencer is said against its row in the route's words; the level's refusal is the
 * page's own sentence. The page adds no access rule.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { COMPOSITIONS, SET_WORDS, STRENGTH_WORDS, readHistory, readStrength } from "./views/strengthWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const PATH = "/connection-strength";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const pageHref = (caseId: string, tail = ""): string => `${PATH}?case=${encodeURIComponent(caseId)}${tail}`;

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("connection-strength", { title: STRENGTH_WORDS.title, page: "connection-strength", words: STRENGTH_WORDS, view });
}

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function open(req: Request, res: Response, settings: Settings): Promise<Conduit | undefined> {
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    draw(res, 503, { kind: "unreadable" });
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    draw(res, 502, { kind: "unreadable" });
    return undefined;
  }
}

/** The case's influencers read as the person, or `undefined` once the page's own answer is sent. */
async function readCase(conduit: Conduit, caseId: string, res: Response, settings: Settings): Promise<ReturnType<typeof readStrength>> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "strength-influencers") });
  if (reply === undefined || reply.status >= 500) return void draw(res, 502, { kind: "unreadable" });
  if (reply.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (reply.status >= 400) return void notFound(res);
  const read = reply.status === 200 ? readStrength(reply.json) : undefined;
  if (read === undefined) {
    settings.log("pages: connection strength could not be read (502)");
    return void draw(res, 502, { kind: "unreadable" });
  }
  return read;
}

/** RM4b1: the installation set's history, for a holder of `manage_strength_influencers` alone (the route's own right; not a gate here). */
async function readSet(conduit: Conduit): Promise<ReturnType<typeof readHistory> | null> {
  const rights = await ask(conduit, { path: v1("me", "rights") });
  const held = rights?.status === 200 && typeof rights.json === "object" && rights.json !== null ? (rights.json as Record<string, unknown>)["rights"] : undefined;
  if (!Array.isArray(held) || !held.includes("manage_strength_influencers")) return null;
  const me = await ask(conduit, { path: v1("me") });
  const id = me?.status === 200 && typeof me.json === "object" && me.json !== null ? (me.json as Record<string, unknown>)["id"] : undefined;
  const history = await ask(conduit, { path: v1("strength-influencers") });
  if (history?.status !== 200) return null;
  return readHistory(history.json, typeof id === "string" ? id : undefined);
}

function drawCase(res: Response, status: number, caseId: string, read: NonNullable<ReturnType<typeof readStrength>>, more: Record<string, unknown>): void {
  const off = new Set(read.switchedOff);
  const composition = typeof read.override?.["composition"] === "string" ? (read.override["composition"] as string) : "";
  draw(res, status, {
    kind: "page",
    action: pageHref(caseId),
    influencers: read.influencers.map((i) => ({ ...i, off: off.has(i.id) })),
    // Switched off in this case: the installation's and the shipped influencers the legend no longer holds.
    offIds: read.switchedOff,
    said: read.said,
    canOverride: read.canOverride,
    choosable: read.influencers.filter((i) => i.layerKey !== "case").map((i) => ({ id: i.id, label: i.label, checked: off.has(i.id) })),
    compositions: COMPOSITIONS.map((c) => ({ ...c, checked: c.value === composition })),
    words: typeof read.override?.["words"] === "string" ? read.override["words"] : "",
    ...more,
  });
}

async function drawPage(req: Request, res: Response, caseId: string, conduit: Conduit, status: number, more: Record<string, unknown>): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const read = await readCase(conduit, caseId, res, settings);
  if (read === undefined) return;
  const set = await readSet(conduit);
  const done = typeof req.query["done"] === "string" ? req.query["done"] : undefined;
  const problem = typeof req.query["problem"] === "string" ? SET_WORDS.problems[req.query["problem"]] : undefined;
  drawCase(res, status, caseId, read, {
    done: done === "saved" ? STRENGTH_WORDS.saved : done !== undefined ? SET_WORDS.done[done] : undefined,
    problem,
    set: set ?? undefined,
    setWords: SET_WORDS,
    ...more,
  });
}

async function strengthGet(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  await drawPage(req, res, caseId, conduit, 200, {});
}

/** RM4b1: a waiting version approved (asked first) or sent back with words, by a holder of the right who did not propose it. */
async function setPost(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const action = fieldsOf(req.body, "action")[0];
  const versionText = fieldsOf(req.body, "version")[0] ?? "";
  if (!/^\d{1,6}$/.test(versionText)) return notFound(res);
  const version = Number(versionText);
  const confirmed = fieldsOf(req.body, "confirm")[0] === "1";
  const why = (fieldsOf(req.body, "words")[0] ?? "").trim();
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  if (action === "approve" && !confirmed) return drawPage(req, res, caseId, conduit, 200, { confirmVersion: version });
  if (action === "send-back" && (why === "" || why.length > 500)) return drawPage(req, res, caseId, conduit, 400, { errors: [SET_WORDS.whyNeeded] });
  const sent = await ask(conduit, {
    method: "POST",
    path: v1("strength-influencers", String(version), action === "approve" ? "approve" : "send-back"),
    ...(action === "send-back" ? { json: { words: why } } : {}),
  });
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200) return res.redirect(303, pageHref(caseId, action === "approve" ? "&done=approved" : "&done=sentBack"));
  const body = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>) : {};
  const detail = typeof body["detail"] === "object" && body["detail"] !== null ? (body["detail"] as Record<string, unknown>) : body;
  if (sent.status === 403 && detail["error"] === "own_change") return res.redirect(303, pageHref(caseId, "&problem=ownChange"));
  if (sent.status === 409) return res.redirect(303, pageHref(caseId, "&problem=notWaiting"));
  return notFound(res);
}

const fieldsOf = (body: unknown, name: string): string[] => {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : typeof value === "string" ? [value] : [];
};

async function strengthPost(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const action = fieldsOf(req.body, "action")[0];
  if (action === "approve" || action === "send-back") return setPost(req, res, caseId);
  if (action !== undefined) return notFound(res);
  const off = fieldsOf(req.body, "off").map((id) => identifier(id));
  const composition = fieldsOf(req.body, "composition")[0] ?? "";
  const why = (fieldsOf(req.body, "why")[0] ?? "").trim();
  if (off.some((id) => id === undefined) || !COMPOSITIONS.some((c) => c.value === composition)) return notFound(res);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const read = await readCase(conduit, caseId, res, settings);
  if (read === undefined) return;
  if (why.length > 500) return drawCase(res, 400, caseId, read, { errors: [STRENGTH_WORDS.whyTooLong] });
  // Q2 (a): the case's own added influencers, exactly as the route sent them.
  const added = Array.isArray(read.override?.["added"]) ? (read.override["added"] as unknown[]) : [];
  const body = { added, switched_off: off, composition: composition === "" ? null : composition, words: why };
  const sent = await ask(conduit, { method: "PUT", path: v1("investigations", caseId, "strength-influencers"), json: body });
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200) return res.redirect(303, pageHref(caseId, "&done=saved"));
  const refused = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>) : {};
  if (sent.status === 403) return draw(res, 403, { kind: "level" });
  if (sent.status === 422 && refused["error"] === "influencer_refused" && typeof refused["influencer"] === "string" && typeof refused["reason"] === "string") {
    const after = await readCase(conduit, caseId, res, settings);
    if (after === undefined) return;
    const named = added.find((a) => typeof a === "object" && a !== null && (a as Record<string, unknown>)["id"] === refused["influencer"]) as Record<string, unknown> | undefined;
    const label = typeof named?.["label"] === "string" ? named["label"] : STRENGTH_WORDS.someone;
    return drawCase(res, 422, caseId, after, { errors: [STRENGTH_WORDS.refused(label, refused["reason"])], refusedId: refused["influencer"] });
  }
  return notFound(res);
}

async function strengthHandler(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined) return notFound(res);
  return req.method === "POST" ? strengthPost(req, res, caseId) : strengthGet(req, res, caseId);
}

export const strengthPage: PageModule = {
  id: "connection-strength",
  path: "/connection-strength",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: strengthHandler,
};
