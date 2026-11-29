/**
 * Admin › Models, a section of the Admin page (slice AD3o, read-only, and slice AD3p1, an engine's key; ADR-135 and its amendments;
 * ADR-152 decisions 5 and 12; FUNCTIONS row `admin`; scenario MO; the owner's key rules and his O-A7 (a)):
 *
 *   GET   /admin?section=models                                    what the installer declared, the engines (a key's state in words
 *                                                                  alone), the engines being checked, each job's default, usage over
 *                                                                  the last 30 days and the history
 *   GET   /admin?section=models&engine=<name>                      the engine's own page: its key's state, and the key's form
 *   GET   /admin?section=models&engine=<name>&action=remove-key    the question before a key is removed
 *   POST  /admin?section=models&engine=<name>&action=key           PUT /v1/admin/models/engines/{name}/key, the body {"key": …} alone
 *   POST  /admin?section=models&engine=<name>&action=remove-key    DELETE /v1/admin/models/engines/{name}/key, with confirm=yes
 *
 * It reads as the person: `GET /v1/admin/models`, then `GET /v1/admin/models/usage` (the route's own period, the last 30 days), then
 * `GET /v1/admin/models/history`, each behind the right to manage models. A refusal of any is the page of a path nothing serves, with
 * nothing more asked. Usage the gateway cannot give (502 `model_usage_unavailable`) is a sentence in its place, and the rest is drawn; any
 * other failure, or a body the page cannot draw, is "could not be read" (502) with no part of the section (rule 2).
 *
 * **The key path (AD3p1, O-A7 (a)).** The form is one password field, never filled. Its body is read by the service's own 16 KB reader
 * (`app.ts`) and the anti-forgery check (`csrf.ts`) runs before this handler. The handler reads the view first, as the person, so that a
 * person the Conduit refuses, or an engine it does not list, is the page of a path nothing serves with **nothing sent**; then it reads
 * the one `key` field, refuses an empty or over-long key on the page, and sends it **once**, as the Conduit's own JSON body `{"key": …}`
 * with nothing in the address (`conduit.ts`: the bearer and the body only), and drops it. The key is never put in the session (only fixed
 * words are), a log line, an error, an address, a redirect or a page: a refusal draws the form again, empty, in the Conduit's fixed
 * words, or in a fixed sentence of the page's own should those words ever hold what was typed. This module logs nothing. The server
 * command (`ospreyflow models key <name>`, `remove-key`) stays a second route.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_MODELS_WORDS, engineView, historyView, modelsView, usageView } from "../views/adminModelsWords.js";
import type { EngineView } from "../views/adminModelsWords.js";
import { refusalWords as sessionWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What a key write did: said once, by the engine's next view (slice AD3p1). Fixed words only: never anything of a key. */
    modelsSaid?: string;
  }
}

const SECTION_HREF = "/admin?section=models";

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/models", context: { title: ADMIN_MODELS_WORDS.title, page: "admin-models", words: ADMIN_MODELS_WORDS, view, ...extra }, frame };
}
const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: sessionWords(401, undefined, "") });

function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  return reply;
}
const stops = (r: SectionOutcome | Reply): r is SectionOutcome => "kind" in r;

/** The usage route's own failure: the gateway could not give it. Its words are never shown. */
function usageUnavailable(reply: Reply): boolean {
  const detail = (reply.json as { detail?: unknown } | null | undefined)?.detail;
  return reply.status === 502 && typeof detail === "object" && detail !== null && (detail as Record<string, unknown>)["error"] === "model_usage_unavailable";
}

async function modelsGet(req: Request, access: Access): Promise<SectionOutcome> {
  const query = engineQueryOf(req);
  if (query === undefined) return { kind: "not-found" };
  if (query !== null) return engineGet(req, access, query);
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const view = judged(await ask(access.conduit, v1("admin", "models")));
  if (stops(view)) return view;
  if (view.status !== 200) return unreadable();
  const usage = judged(await ask(access.conduit, v1("admin", "models", "usage")));
  if (stops(usage)) return usage;
  if (usage.status !== 200 && !usageUnavailable(usage)) return unreadable();
  const history = judged(await ask(access.conduit, v1("admin", "models", "history")));
  if (stops(history)) return history;
  if (history.status !== 200) return unreadable();
  const drawn = modelsView(view.json);
  const used = usage.status === 200 ? usageView(usage.json) : null;
  const changes = historyView(history.json);
  if (drawn === undefined || used === undefined || changes === undefined) return unreadable();
  return page(200, { kind: "models", ...drawn, usage: used, history: changes }, true);
}

// ------------------------------------------------------------------------------------------- an engine and its key (slice AD3p1)

/** An engine's name as the query may give it: one plain word of letters, digits, `.`, `_` and `-`; the view decides whether it is one. */
const ENGINE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const QUERY_KEYS = new Set(["section", "engine", "action"]);

interface EngineQuery {
  name: string;
  action: "page" | "key" | "remove-key";
}

/** The engine the query names: `null` for a query that names none, `undefined` for one that is no page of this section. */
function engineQueryOf(req: Request): EngineQuery | null | undefined {
  const keys = Object.keys(req.query);
  if (!keys.includes("engine")) return keys.includes("action") ? undefined : null;
  if (keys.some((k) => !QUERY_KEYS.has(k))) return undefined;
  const name = req.query["engine"];
  const action = req.query["action"];
  if (typeof name !== "string" || !ENGINE_NAME.test(name)) return undefined;
  if (action === undefined) return { name, action: "page" };
  if (action === "key" || action === "remove-key") return { name, action };
  return undefined;
}

const engineHref = (name: string): string => SECTION_HREF + "&engine=" + encodeURIComponent(name);

function enginePage(status: number, engine: EngineView, extra: { said?: string; error?: string } = {}): SectionOutcome {
  const href = engineHref(engine.name);
  const view = { kind: "engine", engine, said: extra.said, error: extra.error, keyAction: href + "&action=key", removeHref: href + "&action=remove-key", sectionHref: SECTION_HREF };
  return page(status, view, true, extra.error === undefined ? {} : { errorTitle: true });
}

/** The view, as the person, and the engine in it: the outcome that stops the page, or the engine. */
async function readEngine(conduit: Conduit, name: string): Promise<SectionOutcome | EngineView> {
  const view = judged(await ask(conduit, v1("admin", "models")));
  if (stops(view)) return view;
  if (view.status !== 200) return unreadable();
  const engine = engineView(view.json, name);
  if (engine === undefined) return unreadable();
  if (engine === null) return { kind: "not-found" };
  return engine;
}
const isOutcome = (r: SectionOutcome | EngineView): r is SectionOutcome => "kind" in r;

async function engineGet(req: Request, access: Access, query: EngineQuery): Promise<SectionOutcome> {
  // The key's form lives on the engine's page; `action=key` is only the address it posts to.
  if (query.action === "key") return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const engine = await readEngine(access.conduit, query.name);
  if (isOutcome(engine)) return engine;
  if (query.action === "remove-key") {
    if (!engine.removable) return { kind: "not-found" };
    const href = engineHref(engine.name);
    return page(200, { kind: "remove", engine, removeAction: href + "&action=remove-key", engineHref: href }, true);
  }
  const said = req.session.modelsSaid;
  if (said !== undefined) delete req.session.modelsSaid;
  return enginePage(200, engine, said === undefined ? {} : { said });
}

/** A field of the posted form, as one string; anything else is no value. */
function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

/** One write, as the person: the reply, or `undefined` when the Conduit could not be reached. */
async function write(conduit: Conduit, request: Call): Promise<Reply | undefined> {
  try {
    return await conduit(request);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/**
 * The Conduit's own words for a refused key write (`model_admin_refused`, `key_refused`), which are fixed and never hold a key
 * (`ModelAdminRefused`: "never a key"). Should they ever hold what was typed, a fixed sentence is said instead.
 */
function refusalWords(reply: Reply, typed: string | undefined): string {
  const detail = (reply.json as { detail?: unknown } | null | undefined)?.detail;
  const body = typeof detail === "object" && detail !== null ? (detail as Record<string, unknown>) : {};
  const words = body["detail"];
  if ((body["error"] !== "model_admin_refused" && body["error"] !== "key_refused") || typeof words !== "string" || words === "") return ADMIN_MODELS_WORDS.keyRefused;
  if (typed !== undefined && typed !== "" && words.includes(typed)) return ADMIN_MODELS_WORDS.keyRefused;
  return words;
}

/** After a 5xx the key's state may have changed (a key lost): the engine is read again so that its state is said truthfully. */
async function engineNow(conduit: Conduit, engine: EngineView, status: number): Promise<EngineView> {
  if (status < 500) return engine;
  const now = await readEngine(conduit, engine.name);
  return isOutcome(now) ? engine : now;
}

const statusOf = (status: number): number => (status >= 400 && status < 500 ? status : 502);

async function setKey(req: Request, conduit: Conduit, engine: EngineView): Promise<SectionOutcome> {
  const key = field(req.body, "key");
  if (key === undefined || key === "") return enginePage(422, engine, { error: ADMIN_MODELS_WORDS.keyEmpty });
  // `KeyInput`'s bound, counted as Python counts a string: by code point.
  if ([...key].length > 4096) return enginePage(422, engine, { error: ADMIN_MODELS_WORDS.keyTooLong });
  if (!engine.takesKey) return enginePage(409, engine, { error: ADMIN_MODELS_WORDS.keyIamRole(engine.label) });
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "models", "engines", engine.name, "key"), json: { key } });
  if (reply === undefined) return enginePage(502, await engineNow(conduit, engine, 502), { error: ADMIN_MODELS_WORDS.keyNotKnown });
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.modelsSaid = ADMIN_MODELS_WORDS.keySaid(engine.rotates ? "rotated" : "set");
    return { kind: "see-other", location: engineHref(engine.name) };
  }
  return enginePage(statusOf(reply.status), await engineNow(conduit, engine, reply.status), { error: refusalWords(reply, key) });
}

async function removeKey(req: Request, conduit: Conduit, engine: EngineView): Promise<SectionOutcome> {
  // Only the question's own form removes: it carries the confirmation; a key neither set nor lost has nothing to remove.
  if (field(req.body, "confirm") !== "yes" || !engine.removable) return { kind: "not-found" };
  const reply = await write(conduit, { method: "DELETE", path: v1("admin", "models", "engines", engine.name, "key") });
  if (reply === undefined) return enginePage(502, await engineNow(conduit, engine, 502), { error: ADMIN_MODELS_WORDS.removeNotKnown });
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.modelsSaid = ADMIN_MODELS_WORDS.keySaid("removed");
    return { kind: "see-other", location: engineHref(engine.name) };
  }
  return enginePage(statusOf(reply.status), await engineNow(conduit, engine, reply.status), { error: refusalWords(reply, undefined) });
}

async function modelsPost(req: Request, access: Access): Promise<SectionOutcome> {
  const query = engineQueryOf(req);
  if (query === undefined || query === null || query.action === "page") return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  // The view first, as the person: a refusal, or an engine it does not list, is the unknown path's page, and nothing is sent.
  const engine = await readEngine(access.conduit, query.name);
  if (isOutcome(engine)) return engine;
  return query.action === "key" ? setKey(req, access.conduit, engine) : removeKey(req, access.conduit, engine);
}

export const models: AdminSection = {
  id: "models",
  label: "Models",
  group: "Running",
  order: 3,
  right: "manage_models",
  get: modelsGet,
  post: modelsPost,
};
