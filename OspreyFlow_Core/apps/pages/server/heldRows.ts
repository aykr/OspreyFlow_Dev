/**
 * *Held rows*, on the Rules and Monitoring page of the GOV.UK tree (slice RM6; ADR-109 ruling 1, fail closed; ADR-152 decisions 5, 6, 7
 * and 12; FUNCTIONS row `alert-rules`, whose one page this is a view of; scenario RU from RU27; the brief's Q1 (a): on the rules page, as
 * React's tab):
 *
 *   GET  /rules?case={case id}&held=1[&done=…|&problem=…]   each load's held rows; for the case's Author, a reason and the decisions
 *   POST /rules?case={case id}&held=1                          action=release|reject, load, reason: first the question, naming the load
 *                                                              and its rows; then, with confirm=1 and the rows shown (`id`), the decision
 *                                                              and a 303 back with what the route said
 *
 * Reads, as the person: their rights and their level on the case (from the case list every case surface reads), only to draw the
 * decisions where React draws them (an Author holding `decide_held_rows`; *Release and load* only for one who may also run pipelines, the
 * release route's loader role) — not a gate: every route decides; then `GET …/held-rows`, which needs `read_held_rows` and an Editor's
 * level, and answers only the rows whose marking the reader may read (rule 3, in the store's own query). Any refusal of it is the unknown
 * path's page, with none of the route's words.
 *
 * **A decision is over exactly the rows the person was shown** (Q2 (a); `HeldRowDecision`, "one decision over exactly what was seen"):
 * the question carries that load's rows' ids from the read it was drawn from, and the confirmed form sends exactly those, checked first
 * against the person's own read (every id still held for them, all of the one load, at most 1,000), with the reason. A rejection with no
 * reason is said in an error summary, and nothing is sent. Each write's refusal is the page's own sentence, matched on the route's answer
 * (the level's or the loader role's 403, a source above the person's clearance, a row already decided, a composite case); any other 4xx is
 * the unknown path's page. The anti-forgery token is the service's own (`csrf.ts`).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { identifier } from "./plainName.js";
import { HELD_WORDS, MAX_IDS, MAX_REASON, readHeld, readReport } from "./views/heldRowsWords.js";
import type { LoadView } from "./views/heldRowsWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { answerRefusal } from "./rulesRefused.js";
import { RULES_PATH, rulesHref } from "./views/rulesWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

export const heldHref = (caseId: string, tail = ""): string => `${RULES_PATH}?case=${encodeURIComponent(caseId)}&held=1${tail}`;

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("held-rows", { title: HELD_WORDS.title, page: "rules", words: HELD_WORDS, view });
}

function unreadable(res: Response, settings: Settings, status = 502, message: string = HELD_WORDS.unreadable): void {
  settings.log(`pages: rules: held rows could not be read or decided (${status})`);
  draw(res, status, { kind: "unreadable", message });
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
    unreadable(res, settings, 503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    unreadable(res, settings);
    return undefined;
  }
}

const field = (body: unknown, name: string): unknown => (typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined);
const text = (body: unknown, name: string): string | undefined => {
  const value = field(body, name);
  return typeof value === "string" ? value : undefined;
};

/** The held rows read as the person, or `undefined` once the page's own answer is sent. */
async function readLoads(conduit: Conduit, caseId: string, res: Response, settings: Settings): Promise<LoadView[] | undefined> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "held-rows") });
  if (reply === undefined || reply.status >= 500) return void unreadable(res, settings);
  if (reply.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  // Batch 4, REQ-044: a refusal about the person is named; any other is the page of a path nothing serves (rule 3).
  if (reply.status >= 400) return void answerRefusal(res, reply.status, reply.json, { text: "Back to what raises alerts", href: rulesHref(caseId) });
  const loads = reply.status === 200 ? readHeld(reply.json) : undefined;
  if (loads === undefined) return void unreadable(res, settings);
  return loads;
}

/** What the person may decide, as React's panel draws it: an Author holding `decide_held_rows`, and the loader's right to release. */
async function mayDecide(conduit: Conduit, caseId: string): Promise<{ reject: boolean; release: boolean }> {
  const rights = await ask(conduit, { path: v1("me", "rights") });
  const held = rights?.status === 200 ? field(rights.json, "rights") : undefined;
  const cases = await ask(conduit, { path: v1("investigations") });
  const mine = cases?.status === 200 && Array.isArray(cases.json) ? (cases.json as unknown[]).find((c) => field(c, "id") === caseId) : undefined;
  const author = field(mine, "level") === "author" && Array.isArray(held) && held.includes("decide_held_rows");
  return { reject: author, release: author && Array.isArray(held) && held.includes("run_pipelines") };
}

/** `GET /rules?case=…&held=1`. */
export async function heldGet(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const may = await mayDecide(conduit, caseId);
  const loads = await readLoads(conduit, caseId, res, settings);
  if (loads === undefined) return;
  const done = req.query["done"];
  const count = (name: string): number | undefined => {
    const value = req.query[name];
    return typeof value === "string" && /^\d{1,6}$/.test(value) ? Number(value) : undefined;
  };
  const said =
    done === "released" && count("links") !== undefined ? HELD_WORDS.done.released(count("links") as number)
    : done === "releasedWithheld" ? HELD_WORDS.done.releasedWithheld
    : done === "rejected" && count("rows") !== undefined ? HELD_WORDS.done.rejected(count("rows") as number)
    : undefined;
  const problem = typeof req.query["problem"] === "string" && Object.hasOwn(HELD_WORDS.problems, req.query["problem"]) ? HELD_WORDS.problems[req.query["problem"]] : undefined;
  draw(res, 200, { kind: "list", caseId, action: heldHref(caseId), loads, may, said, problem, back: rulesHref(caseId) });
}

/** `POST /rules?case=…&held=1`: the question, then the decision. */
export async function heldPost(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const action = text(req.body, "action");
  const load = identifier(text(req.body, "load"));
  // A form the page did not draw is a path nothing serves.
  if ((action !== "release" && action !== "reject") || load === undefined) return notFound(res);
  const reasonText = (text(req.body, "reason") ?? "").trim();
  if (reasonText.length > MAX_REASON) return notFound(res);
  const reason = reasonText === "" ? null : reasonText;
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const back = (tail: string): void => res.redirect(303, heldHref(caseId, `&${tail}`));

  if (action === "reject" && reason === null) {
    // Said before anything is sent: the page drawn again as the person reads it, with the error summary.
    const may = await mayDecide(conduit, caseId);
    const loads = await readLoads(conduit, caseId, res, settings);
    if (loads === undefined) return;
    return draw(res, 400, { kind: "list", caseId, action: heldHref(caseId), loads, may, error: { load } });
  }

  const loads = await readLoads(conduit, caseId, res, settings);
  if (loads === undefined) return;
  const shown = loads.find((l) => l.load === load);

  if (text(req.body, "confirm") !== "1") {
    if (shown === undefined) return back("problem=moved");
    return draw(res, 200, { kind: "confirm", caseId, action: heldHref(caseId), decision: action, load: shown, reason, cancel: heldHref(caseId) });
  }

  // Exactly the rows the question showed: every id still held for this person, all of this one load.
  const posted = field(req.body, "id");
  const ids = (Array.isArray(posted) ? posted : posted === undefined ? [] : [posted]).map((id) => identifier(id));
  if (ids.length === 0 || ids.length > MAX_IDS || ids.some((id) => id === undefined)) return notFound(res);
  if (shown === undefined || ids.some((id) => !shown.ids.includes(id as string))) return back("problem=moved");
  const path =
    action === "release"
      ? v1("investigations", caseId, "ingest", "recipes", shown.recipe, "held-rows", "release")
      : v1("investigations", caseId, "held-rows", "reject");
  const sent = await ask(conduit, { method: "POST", path, json: { ids, reason } });
  if (sent === undefined || sent.status >= 500) return unreadable(res, settings, 502, HELD_WORDS.notConfirmed);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200) {
    if (action === "reject") return back(`done=rejected&rows=${Array.isArray(sent.json) ? sent.json.length : ids.length}`);
    const report = readReport(sent.json);
    if (report === undefined) return unreadable(res, settings, 502, HELD_WORDS.notConfirmed);
    return back(report.withheld ? "done=releasedWithheld" : `done=released&links=${report.links}`);
  }
  const error = field(sent.json, "error");
  const detail = field(sent.json, "detail");
  if (sent.status === 403 && error === "source_above_clearance") return back("problem=aboveClearance");
  // The level's refusal (`InsufficientAccessError`, a string `detail`) and the loader role's (`require_studio_role`, likewise).
  if (sent.status === 403 && typeof detail === "string") return back(`problem=${action === "release" ? "releaseLevel" : "rejectLevel"}`);
  if (sent.status === 422 && error === "release_refused") return back("problem=decided");
  if (sent.status === 409 || (sent.status === 422 && typeof error === "string" && error.includes("composite"))) return back("problem=composite");
  if (sent.status >= 400 && sent.status < 500) return notFound(res);
  return unreadable(res, settings, 502, HELD_WORDS.notConfirmed);
}
