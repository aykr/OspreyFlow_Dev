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
 *   GET   /admin?section=models&model=<name>                       a local model's own page (ADR-135 Amendment 18 decision 6)
 *   GET   /admin?section=models&ask=1                              Choose the default for Ask: the installed models that may answer
 *   GET   /admin?section=models&ask=1&model=<name>                 its confirm step; the model Ask runs on already is said, and a 303
 *   POST  /admin?section=models&ask=1&model=<name>                 PUT /v1/admin/models/ask {"model": name}, with confirm=yes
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
import {
  ADMIN_MODELS_WORDS,
  FORM_JOBS,
  askRunsOn,
  catalogueView,
  checkResultView,
  defaultChoices,
  engineView,
  heldChecksView,
  historyView,
  localModelPage,
  localModelsOf,
  modelsView,
  testResultView,
  usageView,
} from "../views/adminModelsWords.js";
import type { CatalogueView, EngineView } from "../views/adminModelsWords.js";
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

/** A sub-view's own heading (the 6 December prototype's frame one level down), from what it shows; none for the section's own page. */
function subTitle(view: Record<string, unknown>): string | undefined {
  const W = ADMIN_MODELS_WORDS;
  const label = (key: string): string => String(((view[key] ?? {}) as Record<string, unknown>)["label"] ?? "");
  switch (view["kind"]) {
    case "engine":
      return label("engine");
    case "edit":
      return W.editTitle(label("engine"));
    case "limits":
      return W.limitsTitle(label("engine"));
    case "remove-engine":
      return W.removeEngineTitle(label("engine"));
    case "remove":
      return W.removeTitle(label("engine"));
    case "new":
      return W.newTitle;
    case "new-form":
      return W.newFormTitle(label("entry"));
    case "checked":
      return W.checkPassedTitle;
    case "defaults":
      return W.defaults;
    case "local-model":
      return String(((view["page"] ?? {}) as Record<string, unknown> & { model?: { name?: string } }).model?.name ?? "");
    case "ask-pick":
      return W.pickTitle;
    case "ask-confirm":
      return W.confirmTitle(String(view["after"] ?? ""));
    default:
      return undefined;
  }
}

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  const own = subTitle(view);
  // One level down: its own heading, back to Models, "Models" its caption (the 6 December prototype).
  const down = own === undefined || own === "" ? {} : { title: own, parent: { label: ADMIN_MODELS_WORDS.modelsLabel, href: SECTION_HREF, caption: ADMIN_MODELS_WORDS.modelsLabel } };
  return { kind: "page", status, template: "admin/models", context: { title: ADMIN_MODELS_WORDS.title, page: "admin-models", words: ADMIN_MODELS_WORDS, view, ...down, ...extra }, frame };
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
  const query = queryOf(req);
  // A check's Add and Cancel are writes only: as pages they are no page.
  if (query === undefined || query.kind === "check") return { kind: "not-found" };
  if (query.kind === "engine") return engineGet(req, access, query);
  if (query.kind === "new") return newGet(access, query.provider);
  if (query.kind === "model") return localModelGet(access, query.name);
  if (query.kind === "ask") return askGet(req, access, query.model);
  if (query.kind === "defaults") {
    if ("failed" in access) return unreadable(access.failed);
    const view = await readView(access.conduit);
    if (viewStops(view)) return view;
    return defaultsForm(200, view.body);
  }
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
  // What an Add or a Cancel did, said once, by this view (slice AD3p2).
  const said = req.session.modelsSaid;
  if (said !== undefined) delete req.session.modelsSaid;
  const addable = (view.json as Record<string, unknown>)["local_only"] === false;
  return page(200, { kind: "models", ...drawn, usage: used, history: changes, said, addable, newHref: NEW_HREF, defaultsHref: DEFAULTS_HREF, askHref: ASK_HREF, modelHref: MODEL_HREF }, true);
}

// ------------------------------------------- a local model's page, and the default for Ask (ADR-135 Amendment 18 decision 6)

async function localModelGet(access: Access, name: string): Promise<SectionOutcome> {
  if ("failed" in access) return unreadable(access.failed);
  const view = await readView(access.conduit);
  if (viewStops(view)) return view;
  const found = localModelPage(view.body, name);
  const drawn = modelsView(view.body);
  if (found === undefined || drawn === undefined) return unreadable();
  if (found === null) return { kind: "not-found" };
  // The section page's warning, where Make it the default leads to a first change too (landing M's S3).
  return page(200, { kind: "local-model", page: found, confirmHref: confirmHref(name), sectionHref: SECTION_HREF, keysWarning: drawn.keysWarning }, true);
}

const confirmHref = (name: string): string => ASK_HREF + "&model=" + encodeURIComponent(name);

type AskChoices = { body: unknown; offered: ReturnType<typeof localModelsOf> & object; runsOn: string; keysWarning: string | null };

/** The view, and the models Ask may run on, as the person: the outcome that stops the page, or both. */
async function askChoices(conduit: Conduit): Promise<SectionOutcome | AskChoices> {
  const view = await readView(conduit);
  if (viewStops(view)) return view;
  const models = localModelsOf(view.body);
  const runsOn = askRunsOn(view.body);
  const drawn = modelsView(view.body);
  if (models === undefined || runsOn === undefined || drawn === undefined) return unreadable();
  return { body: view.body, offered: models.filter((m) => m.mayAnswerAsk), runsOn, keysWarning: drawn.keysWarning };
}

/** The confirm step, with the section page's warning: it is where a first change is committed (landing M's S3). */
function confirmPage(status: number, choices: AskChoices, name: string, error?: string): SectionOutcome {
  const after = choices.offered.find((m) => m.name === name);
  const view = { kind: "ask-confirm", now: choices.runsOn, after: name, gpu: after?.gpu ?? null, action: confirmHref(name), sectionHref: SECTION_HREF, error, keysWarning: choices.keysWarning };
  return page(status, view, true, error === undefined ? {} : { errorTitle: true });
}

async function askGet(req: Request, access: Access, model: string | null): Promise<SectionOutcome> {
  if ("failed" in access) return unreadable(access.failed);
  const choices = await askChoices(access.conduit);
  if ("kind" in choices) return choices;
  if (model === null) {
    const items = choices.offered.map((m) => ({ value: m.name, text: m.name, hint: `${m.size}`, checked: m.name === choices.runsOn }));
    return page(200, { kind: "ask-pick", items, action: SECTION_HREF, sectionHref: SECTION_HREF }, true);
  }
  if (!choices.offered.some((m) => m.name === model)) return { kind: "not-found" };
  if (model === choices.runsOn) {
    // Choosing the model Ask runs on already sends nothing (the prototype).
    req.session.modelsSaid = ADMIN_MODELS_WORDS.alreadyDefault(model);
    return { kind: "see-other", location: SECTION_HREF };
  }
  return confirmPage(200, choices, model);
}

/** Make it the default: the view first, as the person; then `PUT /v1/admin/models/ask`, the model alone, once (Amendment 17). */
async function askDefault(req: Request, conduit: Conduit, model: string | null): Promise<SectionOutcome> {
  if (model === null || field(req.body, "confirm") !== "yes") return { kind: "not-found" };
  const choices = await askChoices(conduit);
  if ("kind" in choices) return choices;
  if (!choices.offered.some((m) => m.name === model)) return { kind: "not-found" };
  if (model === choices.runsOn) {
    // As the GET answers it: the model Ask runs on already is said, and nothing is sent or audited (review2's S2 of 5c).
    req.session.modelsSaid = ADMIN_MODELS_WORDS.alreadyDefault(model);
    return { kind: "see-other", location: SECTION_HREF };
  }
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "models", "ask"), json: { model } });
  if (reply === undefined) return confirmPage(502, choices, model, ADMIN_MODELS_WORDS.askNotKnown);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.modelsSaid = ADMIN_MODELS_WORDS.askDone(model);
    return { kind: "see-other", location: SECTION_HREF };
  }
  return confirmPage(statusOf(reply.status), choices, model, refusalWords(reply, undefined, ADMIN_MODELS_WORDS.askRefused));
}

// ------------------------------------------------------------------------------------------- an engine and its key (slice AD3p1)

/** An engine's name as the query may give it: one plain word of letters, digits, `.`, `_` and `-`; the view decides whether it is one. */
const ENGINE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
/** A catalogue entry's id and a held check's id, as the query or a form may give them; the view decides whether either is one. */
const PROVIDER_ID = /^[a-z][a-z0-9_-]{0,99}$/;
const CHECK_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ENGINE_KEYS = new Set(["section", "engine", "action", "edit", "limits"]);
const NEW_KEYS = new Set(["section", "new", "provider"]);
const CHECK_KEYS = new Set(["section", "action"]);
const DEFAULTS_KEYS = new Set(["section", "defaults"]);
const MODEL_KEYS = new Set(["section", "model"]);
const ASK_KEYS = new Set(["section", "ask", "model"]);
/** A local model's name as the query may give it: an Ollama tag or a Hugging Face id; the view decides whether it is one. */
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const ASK_HREF = SECTION_HREF + "&ask=1";
const MODEL_HREF = SECTION_HREF + "&model=";
const DEFAULTS_HREF = SECTION_HREF + "&defaults=1";
const NEW_HREF = SECTION_HREF + "&new=1";

interface EngineQuery {
  kind: "engine";
  name: string;
  action: "page" | "key" | "remove-key" | "edit" | "limits" | "remove-engine" | "test";
}
type Query =
  | { kind: "section" }
  | { kind: "defaults" }
  | EngineQuery
  | { kind: "new"; provider: string | null }
  | { kind: "check"; action: "add-check" | "cancel-check" }
  | { kind: "model"; name: string }
  | { kind: "ask"; model: string | null };

/** The page the query names, or `undefined` for one that is no page of this section (a value given twice is never one). */
function queryOf(req: Request): Query | undefined {
  const keys = Object.keys(req.query);
  const within = (allowed: Set<string>): boolean => keys.every((k) => allowed.has(k));
  if (keys.every((k) => k === "section")) return { kind: "section" };
  const action = req.query["action"];
  if (keys.includes("defaults")) return within(DEFAULTS_KEYS) && req.query["defaults"] === "1" ? { kind: "defaults" } : undefined;
  if (keys.includes("ask")) {
    const model = req.query["model"];
    if (!within(ASK_KEYS) || req.query["ask"] !== "1") return undefined;
    if (model === undefined) return { kind: "ask", model: null };
    return typeof model === "string" && MODEL_NAME.test(model) ? { kind: "ask", model } : undefined;
  }
  if (keys.includes("model")) {
    const model = req.query["model"];
    return within(MODEL_KEYS) && typeof model === "string" && MODEL_NAME.test(model) ? { kind: "model", name: model } : undefined;
  }
  if (keys.includes("engine")) {
    const name = req.query["engine"];
    const edit = req.query["edit"];
    const limits = req.query["limits"];
    if (!within(ENGINE_KEYS) || typeof name !== "string" || !ENGINE_NAME.test(name)) return undefined;
    if (edit !== undefined && limits !== undefined) return undefined;
    if (edit !== undefined) return edit === "1" && action === undefined ? { kind: "engine", name, action: "edit" } : undefined;
    if (limits !== undefined) return limits === "1" && action === undefined ? { kind: "engine", name, action: "limits" } : undefined;
    if (action === undefined) return { kind: "engine", name, action: "page" };
    if (action === "key" || action === "remove-key" || action === "remove-engine" || action === "test") return { kind: "engine", name, action };
    return undefined;
  }
  if (keys.includes("new")) {
    const provider = req.query["provider"];
    if (!within(NEW_KEYS) || req.query["new"] !== "1") return undefined;
    if (provider === undefined) return { kind: "new", provider: null };
    return typeof provider === "string" && PROVIDER_ID.test(provider) ? { kind: "new", provider } : undefined;
  }
  if (within(CHECK_KEYS) && (action === "add-check" || action === "cancel-check")) return { kind: "check", action };
  return undefined;
}

const engineHref = (name: string): string => SECTION_HREF + "&engine=" + encodeURIComponent(name);

function enginePage(status: number, engine: EngineView, extra: { said?: string; error?: string; tested?: { ok: boolean; words: string } } = {}): SectionOutcome {
  const href = engineHref(engine.name);
  const view = {
    kind: "engine",
    engine,
    said: extra.said,
    error: extra.error,
    tested: extra.tested,
    keyAction: href + "&action=key",
    removeHref: href + "&action=remove-key",
    editHref: href + "&edit=1",
    limitsHref: href + "&limits=1",
    removeEngineHref: href + "&action=remove-engine",
    testAction: href + "&action=test",
    sectionHref: SECTION_HREF,
  };
  return page(status, view, true, extra.error === undefined ? {} : { errorTitle: true });
}

/** The view, as the person: the outcome that stops the page, or the view's body. */
async function readView(conduit: Conduit): Promise<SectionOutcome | { body: unknown }> {
  const view = judged(await ask(conduit, v1("admin", "models")));
  if (stops(view)) return view;
  if (view.status !== 200) return unreadable();
  return { body: view.json };
}
const viewStops = (r: SectionOutcome | { body: unknown }): r is SectionOutcome => "kind" in r;

/** The view, as the person, and the engine in it: the outcome that stops the page, or the engine. */
async function readEngine(conduit: Conduit, name: string): Promise<SectionOutcome | EngineView> {
  const view = await readView(conduit);
  if (viewStops(view)) return view;
  const engine = engineView(view.body, name);
  if (engine === undefined) return unreadable();
  if (engine === null) return { kind: "not-found" };
  return engine;
}
// An engine has a `kind` of its own (its provider kind), and a name; an outcome has no name.
const isOutcome = (r: SectionOutcome | EngineView): r is SectionOutcome => !("name" in r);

async function engineGet(req: Request, access: Access, query: EngineQuery): Promise<SectionOutcome> {
  // The key's form lives on the engine's page; `action=key` and `action=test` are only the addresses its forms post to.
  if (query.action === "key" || query.action === "test") return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const engine = await readEngine(access.conduit, query.name);
  if (isOutcome(engine)) return engine;
  if (query.action === "remove-key") {
    if (!engine.removable) return { kind: "not-found" };
    const href = engineHref(engine.name);
    return page(200, { kind: "remove", engine, removeAction: href + "&action=remove-key", engineHref: href }, true);
  }
  if (query.action === "edit") return editForm(200, engine);
  if (query.action === "limits") return limitsForm(200, engine);
  if (query.action === "remove-engine") {
    const href = engineHref(engine.name);
    return page(200, { kind: "remove-engine", engine, removeAction: href + "&action=remove-engine", engineHref: href }, true);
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

/**
 * The one place the key field is read (AD3p1 and AD3p2): a string, or nothing for a field left out or given twice. Every caller sends
 * it at most once, as the Conduit's own body, and drops it.
 */
function typedKey(req: Request): string | undefined {
  const key = field(req.body, "key");
  return key;
}

/** A body with the key only where one was typed: an empty field sends none (AD3p2, question 3 (a)). */
const withKey = (body: Record<string, unknown>, key: string | undefined): Record<string, unknown> => (key === undefined || key === "" ? body : { ...body, key });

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
function refusalWords(reply: Reply, typed: string | undefined, otherwise: string = ADMIN_MODELS_WORDS.keyRefused): string {
  const detail = (reply.json as { detail?: unknown } | null | undefined)?.detail;
  const body = typeof detail === "object" && detail !== null ? (detail as Record<string, unknown>) : {};
  const words = body["detail"];
  if ((body["error"] !== "model_admin_refused" && body["error"] !== "key_refused" && body["error"] !== "check_refused") || typeof words !== "string" || words === "") return otherwise;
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
  const key = typedKey(req);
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

// ------------------------------------------------------------------------- an engine edited; a new engine checked and added (AD3p2)

/** A field of the form, trimmed; an absent one is empty. */
const text = (req: Request, name: string): string => (field(req.body, name) ?? "").trim();

/**
 * The edit form, drawn from what the Conduit holds and never from what was typed (so nothing typed comes back, a key pasted into the
 * wrong field least of all). Its key field is drawn always: scripts off cannot show it only when the address changes.
 */
function editForm(status: number, engine: EngineView, error?: string): SectionOutcome {
  const href = engineHref(engine.name);
  const view = { kind: "edit", engine, error, jobs: FORM_JOBS, editAction: href + "&edit=1", engineHref: href };
  return page(status, view, true, error === undefined ? {} : { errorTitle: true });
}

/** The engine as the edit form gives it, as React's `providerOf` makes it: its name and kind are fixed, a job left empty is left out. */
function editedProvider(req: Request, engine: EngineView): Record<string, unknown> {
  const roles = Object.fromEntries(FORM_JOBS.map((j) => [j.role, text(req, `role_${j.role}`)] as const).filter(([, model]) => model !== ""));
  const contract = field(req.body, "privacy_contract") === "yes";
  // The field shows the address without the parts that can hold a key (slice A12; AD3o): sent back unchanged, it keeps the address
  // as the Conduit holds it; changed, it is the new address as typed.
  const typed = text(req, "api_base");
  const address = typed === engine.form.api_base ? engine.form.apiBaseHeld : typed;
  return {
    name: engine.name,
    label: text(req, "label") || null,
    roles,
    api_base: engine.kind === "bedrock" ? null : address || null,
    privacy_contract: contract,
    contract_reference: contract ? text(req, "contract_reference") || null : null,
    // A provider is sent as before ADR-135 Amendment 4; only the other two kinds name theirs, and how each signs in.
    ...(engine.kind === "provider" ? {} : { kind: engine.kind, auth: engine.kind === "bedrock" ? "iam_role" : "key" }),
  };
}

async function editEngine(req: Request, conduit: Conduit, engine: EngineView): Promise<SectionOutcome> {
  const key = typedKey(req);
  if (key !== undefined && key !== "") {
    if ([...key].length > 4096) return editForm(422, engine, ADMIN_MODELS_WORDS.keyTooLong);
    if (!engine.takesKey) return editForm(409, engine, ADMIN_MODELS_WORDS.keyIamRole(engine.label));
  }
  const provider = editedProvider(req, engine);
  // What the Conduit checks first (the owner's ruling 19): a moved address, a new model name, or a key changed with it.
  const moved = (provider["api_base"] ?? "") !== engine.form.apiBaseHeld;
  const held = new Set(Object.values(engine.form.roles));
  const checked = moved || (key !== undefined && key !== "") || Object.values(provider["roles"] as Record<string, string>).some((m) => !held.has(m));
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "models", "engines", engine.name), json: withKey({ provider }, key) });
  if (reply === undefined) return editForm(502, await engineNow(conduit, engine, 502), ADMIN_MODELS_WORDS.editNotKnown);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    const now = engineView(reply.json, engine.name);
    req.session.modelsSaid = ADMIN_MODELS_WORDS.engineSaved(now ? now.label : engine.name, checked);
    return { kind: "see-other", location: engineHref(engine.name) };
  }
  return editForm(statusOf(reply.status), await engineNow(conduit, engine, reply.status), refusalWords(reply, key));
}

function newList(status: number, body: unknown): SectionOutcome {
  const providers = catalogueView(body);
  if (providers === undefined) return unreadable();
  const localOnly = (body as Record<string, unknown>)["local_only"] !== false;
  return page(status, { kind: "new", providers: localOnly ? [] : providers, localOnly, newHref: NEW_HREF, sectionHref: SECTION_HREF }, true);
}

/**
 * A new engine's form, for one provider of the deployment's list: its label filled with the list's own, every other field empty, even
 * after a refusal (what was typed is never drawn back). `models` are a failed check's fixed words, by job.
 */
function newForm(status: number, entry: CatalogueView, error?: string, models: string[] = []): SectionOutcome {
  const view = { kind: "new-form", entry, error, models, action: NEW_HREF + "&provider=" + encodeURIComponent(entry.id), newHref: NEW_HREF };
  return page(status, view, true, error === undefined ? {} : { errorTitle: true });
}

/** The provider the query names, in a view that offers it: the outcome that stops the page, or the entry. */
async function readEntry(conduit: Conduit, id: string): Promise<SectionOutcome | CatalogueView> {
  const view = await readView(conduit);
  if (viewStops(view)) return view;
  const providers = catalogueView(view.body);
  if (providers === undefined) return unreadable();
  if ((view.body as Record<string, unknown>)["local_only"] !== false) return { kind: "not-found" };
  return providers.find((p) => p.id === id) ?? { kind: "not-found" };
}
const entryStops = (r: SectionOutcome | CatalogueView): r is SectionOutcome => "kind" in r && !("id" in r);

async function newGet(access: Access, provider: string | null): Promise<SectionOutcome> {
  if ("failed" in access) return unreadable(access.failed);
  if (provider === null) {
    const view = await readView(access.conduit);
    if (viewStops(view)) return view;
    return newList(200, view.body);
  }
  const entry = await readEntry(access.conduit, provider);
  if (entryStops(entry)) return entry;
  return newForm(200, entry);
}

/** The engine as the add form gives it, as React's `AddEngineForm` makes it. */
function newProvider(req: Request, entry: CatalogueView): Record<string, unknown> {
  // The model as the provider names it: the list's prefix is taken off if typed, but not for your own gateway, whose names may hold it.
  const bare = (model: string): string => (entry.kind !== "gateway" && model.startsWith(entry.prefix + "/") ? model.slice(entry.prefix.length + 1) : model);
  const roles = Object.fromEntries(entry.jobs.map((j) => [j.role, bare(text(req, `role_${j.role}`))] as const).filter(([, model]) => model !== ""));
  const address = text(req, "api_base");
  const contract = field(req.body, "privacy_contract") === "yes";
  return {
    name: entry.id,
    label: text(req, "label") || entry.label,
    roles,
    // An address is sent where the provider asks one, or where one was typed to change its own (React's *Change*).
    api_base: entry.addressAsked || address !== "" ? address || null : null,
    privacy_contract: contract,
    contract_reference: contract ? text(req, "contract_reference") || null : null,
    ...(entry.kind === "provider" ? {} : { kind: entry.kind, auth: entry.key ? "key" : "iam_role" }),
  };
}

async function checkEngine(req: Request, conduit: Conduit, entry: CatalogueView): Promise<SectionOutcome> {
  const key = typedKey(req);
  if (entry.key) {
    if (key === undefined || key === "") return newForm(422, entry, ADMIN_MODELS_WORDS.keyEmpty);
    if ([...key].length > 4096) return newForm(422, entry, ADMIN_MODELS_WORDS.keyTooLong);
  } else if (key !== undefined && key !== "") {
    return newForm(409, entry, ADMIN_MODELS_WORDS.keyIamRole(entry.label));
  }
  const provider = newProvider(req, entry);
  const reply = await write(conduit, { method: "POST", path: v1("admin", "models", "checks"), json: withKey({ provider }, key) });
  if (reply === undefined) return newForm(502, entry, ADMIN_MODELS_WORDS.checkNotKnown);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status !== 200) return newForm(statusOf(reply.status), entry, refusalWords(reply, key));
  const result = checkResultView(reply.json);
  if (result === undefined) return newForm(502, entry, ADMIN_MODELS_WORDS.checkNotKnown);
  if (!result.ok || result.check === null || !CHECK_ID.test(result.check)) return newForm(422, entry, result.words, result.models);
  // The POST's own answer (question 2 (a)): the check's id only in the Add and Cancel forms' hidden fields, and no key.
  const view = { kind: "checked", words: result.words, models: result.models, check: result.check, addAction: SECTION_HREF + "&action=add-check", cancelAction: SECTION_HREF + "&action=cancel-check" };
  return page(200, view, true);
}

function message(status: number, words: string): SectionOutcome {
  return page(status, { kind: "message", words, sectionHref: SECTION_HREF }, true);
}

async function checkWrite(req: Request, conduit: Conduit, action: "add-check" | "cancel-check"): Promise<SectionOutcome> {
  const id = field(req.body, "check");
  if (id === undefined || !CHECK_ID.test(id)) return { kind: "not-found" };
  // The view first, as the person: a refusal is the unknown path's page, and nothing is sent; a check it does not hold is gone.
  const view = await readView(conduit);
  if (viewStops(view)) return view;
  const checks = heldChecksView(view.body);
  if (checks === undefined) return unreadable();
  const held = checks.find((c) => c.id === id);
  if (held === undefined) return message(410, ADMIN_MODELS_WORDS.checkGone);
  // Add sends the check alone, never the key; Cancel removes it with its key.
  const call: Call = action === "add-check" ? { method: "POST", path: v1("admin", "models", "checks", id, "add") } : { method: "DELETE", path: v1("admin", "models", "checks", id) };
  const reply = await write(conduit, call);
  if (reply === undefined) return message(502, ADMIN_MODELS_WORDS.addNotKnown);
  if (reply.status === 401) return ended();
  if (reply.status === 403) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.modelsSaid = ADMIN_MODELS_WORDS.checkSaid(action === "add-check", held.label);
    return { kind: "see-other", location: SECTION_HREF };
  }
  return message(statusOf(reply.status), refusalWords(reply, undefined));
}

// ------------------------------------------------------------------- defaults, limits, removing and testing an engine (slice AD3q)

/** Each job's choice: this deployment's own model, or an engine that takes the job (embeddings are never a default). */
function defaultsForm(status: number, body: unknown, error?: string): SectionOutcome {
  const offered = defaultChoices(body);
  if (offered === undefined) return unreadable();
  const view = { kind: "defaults", jobs: offered, error, action: DEFAULTS_HREF, sectionHref: SECTION_HREF };
  return page(status, view, true, error === undefined ? {} : { errorTitle: true });
}

async function saveDefaults(req: Request, conduit: Conduit): Promise<SectionOutcome> {
  // The view first, as the person: a refusal is the unknown path's page, and nothing is sent.
  const view = await readView(conduit);
  if (viewStops(view)) return view;
  const offered = defaultChoices(view.body);
  if (offered === undefined) return unreadable();
  const defaults: Record<string, string> = {};
  for (const job of offered) {
    const chosen = field(req.body, `default_${job.role}`) ?? "local";
    if (!job.choices.some((c) => c.value === chosen)) return defaultsForm(422, view.body, ADMIN_MODELS_WORDS.defaultsWrong);
    // The non-local choices only, as React sends them: a job left out runs on this deployment's own model.
    if (chosen !== "local") defaults[job.role] = chosen;
  }
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "models", "defaults"), json: { defaults } });
  if (reply === undefined) return message(502, ADMIN_MODELS_WORDS.settingsNotKnown);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.modelsSaid = ADMIN_MODELS_WORDS.defaultsSaved;
    return { kind: "see-other", location: SECTION_HREF };
  }
  return defaultsForm(statusOf(reply.status), view.body, refusalWords(reply, undefined, ADMIN_MODELS_WORDS.settingsRefused));
}

function limitsForm(status: number, engine: EngineView, error?: string): SectionOutcome {
  const href = engineHref(engine.name);
  const view = { kind: "limits", engine, error, periods: ADMIN_MODELS_WORDS.periods, action: href + "&limits=1", engineHref: href };
  return page(status, view, true, error === undefined ? {} : { errorTitle: true });
}

const LIMIT_BOUNDS = { requests_per_minute: 1_000_000, tokens_per_minute: 1_000_000_000, budget_tokens: 1_000_000_000_000 } as const;

/** The limits as the form gives them, as React reads them: a blank field is no limit, commas and spaces in a number are taken out. */
function limitsOf(req: Request): Record<string, number | string | null> | "whole" | "together" {
  const limits: Record<string, number | string | null> = {};
  for (const [name, most] of Object.entries(LIMIT_BOUNDS)) {
    const typed = text(req, name).replace(/[,\s]/g, "");
    if (typed === "") {
      limits[name] = null;
      continue;
    }
    if (!/^\d{1,13}$/.test(typed) || Number(typed) < 1 || Number(typed) > most) return "whole";
    limits[name] = Number(typed);
  }
  const period = text(req, "budget_period");
  if (period !== "" && period !== "day" && period !== "month") return "whole";
  limits["budget_period"] = period === "" ? null : period;
  if ((limits["budget_tokens"] === null) !== (limits["budget_period"] === null)) return "together";
  return limits;
}

async function saveLimits(req: Request, conduit: Conduit, engine: EngineView): Promise<SectionOutcome> {
  const limits = limitsOf(req);
  if (limits === "whole") return limitsForm(422, engine, ADMIN_MODELS_WORDS.limitsWhole);
  if (limits === "together") return limitsForm(422, engine, ADMIN_MODELS_WORDS.limitsTogether);
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "models", "engines", engine.name, "limits"), json: { limits } });
  if (reply === undefined) return limitsForm(502, engine, ADMIN_MODELS_WORDS.settingsNotKnown);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.modelsSaid = ADMIN_MODELS_WORDS.limitsSaved(engine.label);
    return { kind: "see-other", location: engineHref(engine.name) };
  }
  return limitsForm(statusOf(reply.status), engine, refusalWords(reply, undefined, ADMIN_MODELS_WORDS.settingsRefused));
}

async function removeEngine(req: Request, conduit: Conduit, engine: EngineView): Promise<SectionOutcome> {
  // Only the question's own form removes: it carries the confirmation (question 1 (a)).
  if (field(req.body, "confirm") !== "yes") return { kind: "not-found" };
  const reply = await write(conduit, { method: "DELETE", path: v1("admin", "models", "engines", engine.name) });
  if (reply === undefined) return enginePage(502, await engineNow(conduit, engine, 502), { error: ADMIN_MODELS_WORDS.settingsNotKnown });
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.modelsSaid = ADMIN_MODELS_WORDS.engineRemoved(engine.label);
    return { kind: "see-other", location: SECTION_HREF };
  }
  return enginePage(statusOf(reply.status), await engineNow(conduit, engine, reply.status), { error: refusalWords(reply, undefined, ADMIN_MODELS_WORDS.settingsRefused) });
}

/** The test: one call to the engine's first model with the key the gateway holds; its answer is the engine's page (question 2 (a)). */
async function testEngine(conduit: Conduit, engine: EngineView): Promise<SectionOutcome> {
  const reply = await write(conduit, { method: "POST", path: v1("admin", "models", "engines", engine.name, "test") });
  if (reply === undefined) return enginePage(502, engine, { error: ADMIN_MODELS_WORDS.settingsNotKnown });
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    const result = testResultView(reply.json);
    if (result === undefined) return enginePage(502, engine, { error: ADMIN_MODELS_WORDS.settingsNotKnown });
    return enginePage(200, engine, { tested: result });
  }
  return enginePage(statusOf(reply.status), engine, { error: refusalWords(reply, undefined, ADMIN_MODELS_WORDS.settingsRefused) });
}

async function modelsPost(req: Request, access: Access): Promise<SectionOutcome> {
  const query = queryOf(req);
  if (query === undefined || query.kind === "section" || (query.kind === "engine" && query.action === "page") || (query.kind === "new" && query.provider === null)) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  if (query.kind === "defaults") return saveDefaults(req, access.conduit);
  if (query.kind === "check") return checkWrite(req, access.conduit, query.action);
  if (query.kind === "model") return { kind: "not-found" };
  if (query.kind === "ask") return askDefault(req, access.conduit, query.model);
  if (query.kind === "new") {
    // The view first, as the person: a refusal, or a provider it does not offer, is the unknown path's page, and nothing is sent.
    const entry = await readEntry(access.conduit, query.provider as string);
    if (entryStops(entry)) return entry;
    return checkEngine(req, access.conduit, entry);
  }
  // The view first, as the person: a refusal, or an engine it does not list, is the unknown path's page, and nothing is sent.
  const engine = await readEngine(access.conduit, query.name);
  if (isOutcome(engine)) return engine;
  if (query.action === "edit") return editEngine(req, access.conduit, engine);
  if (query.action === "limits") return saveLimits(req, access.conduit, engine);
  if (query.action === "remove-engine") return removeEngine(req, access.conduit, engine);
  if (query.action === "test") return testEngine(access.conduit, engine);
  return query.action === "key" ? setKey(req, access.conduit, engine) : removeKey(req, access.conduit, engine);
}

export const models: AdminSection = {
  id: "models",
  label: "Models",
  group: "Data",
  order: 3,
  right: "manage_models",
  get: modelsGet,
  post: modelsPost,
};
