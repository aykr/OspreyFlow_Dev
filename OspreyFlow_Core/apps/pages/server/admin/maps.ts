/**
 * Admin › Maps, a section of the Admin page (slice AD3r, read-only, and slice AD3s, providers and their keys; ADR-147; ADR-152 decisions 5
 * and 12; FUNCTIONS row `admin`; scenario MG; the owner's key rules and his O-A7 (a); O-A8 recorded only):
 *
 *   GET   /admin?section=maps                                          the providers, the local basemap, the areas and schedule, history
 *   GET   /admin?section=maps&provider=<id>                            a provider's own page: its key's state and the key's form
 *   GET   /admin?section=maps&add=1                                    the add form          (POST the same: POST …/maps/providers)
 *   GET   /admin?section=maps&provider=<id>&edit=1                     the edit form         (POST the same: PUT …/providers/{id})
 *   GET   /admin?section=maps&provider=<id>&action=remove|remove-key   the question first    (POST the same with confirm=yes: DELETE)
 *   POST  /admin?section=maps&provider=<id>&action=default             PUT /v1/admin/maps/default, {"default": id}
 *   POST  /admin?section=maps&add=1  way=approved, server=<id>          POST /v1/admin/maps/approved/{id}, no body (R105)
 *   GET   /admin?section=maps&area=new                                  the area form     (POST the same: PUT …/maps/areas, the whole list)
 *   GET   /admin?section=maps&area=<name>&action=remove                 the question      (POST the same with confirm=yes: the list without it)
 *   GET   /admin?section=maps&schedule=1                                the schedule      (POST the same: PUT …/maps/schedule)
 *   GET   /admin?section=maps&prefetch=1                                Fetch every area  (POST the same: POST …/maps/prefetch, its own page)
 *   GET   /admin?section=maps&verify=1                                  Verify            (POST the same: POST …/geospatial/verify, its page)
 *
 * The local basemap's build (AD3t) is the server's command, `ospreyflow map build`, said as text: it is a long stream a page without
 * scripts cannot follow, and this page never asks the Conduit to build.
 *
 * It reads as the person: `GET /v1/admin/maps` first (then, for the section's page, `…/history`), behind the right to manage geospatial
 * settings; a refusal is the page of a path nothing serves, with nothing more asked or sent. Any other failure, or a body the page
 * cannot draw, is "could not be read" (502) with no part of the section (rule 2). No map is drawn.
 *
 * **The map key's path (AD3s, O-A7 (a)): AD3p1's exactly.** One password field, never filled; the form body read by the service's 16 KB
 * reader with the anti-forgery check first (`app.ts`, `csrf.ts`); the view read first, so a refused person, an unknown provider, or a
 * provider that takes no key here (none needed, fetched by the browser, a ready-made profile) is refused with **nothing sent**; then
 * the one `key` field read, an empty or over-long key refused on the page, and the key sent **once** as the Conduit's own body
 * `{"key": …}` and dropped. It is never put in the session (only fixed words are), a log line, an address, a redirect or a page. An edit
 * never carries a key, and its form says first that a changed address removes the key held. A form refused is drawn again from what the
 * Conduit holds, never from what was typed. This module logs nothing.
 *
 * **R105 (ADR-147 Amendment 7): no key is entered here.** A map key is entered by the deployment's owner on the server
 * (`ospreyflow map key <id>`); the Conduit's key route refuses every caller, so this page draws no key field and a key posted to it is
 * the page of a path nothing serves, sent nowhere. Remove key stays. A tile server is added only from the deployment's approved list,
 * by its entry's id: the page never sends an address for one.
 */
import type { Request } from "express";

import { MAP_SCHEDULES } from "@ospreyflow/glass-shared";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_MAPS_WORDS, sitePlansView, areasOf, draftOf, fetchableOf, mapsHistoryView, mapsView, prefetchRunsView, providerView, verifyView } from "../views/adminMapsWords.js";
import type { AreaInput, MapsView, ProviderView } from "../views/adminMapsWords.js";
import { refusalWords as sessionWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What a Maps write did: said once, by the next view (slice AD3s). Fixed words only: never anything of a key. */
    mapsSaid?: string;
  }
}

const SECTION_HREF = "/admin?section=maps";
const ADD_HREF = SECTION_HREF + "&add=1";

/** The pages one level down (a map, its forms and questions, the areas, the schedule, the checks): back to Maps, "Maps" their caption. */
const ONE_DOWN = new Set(["remove-plan", "add-map", "provider", "provider-form", "remove", "remove-key", "area-form", "remove-area", "schedule", "operation", "add"]);

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  if (ONE_DOWN.has(view["kind"] as string) && extra["parent"] === undefined) {
    extra = { ...extra, parent: { label: ADMIN_MAPS_WORDS.mapsCaption, href: SECTION_HREF, caption: ADMIN_MAPS_WORDS.mapsCaption } };
  }
  return { kind: "page", status, template: "admin/maps", context: { title: ADMIN_MAPS_WORDS.title, page: "admin-maps", words: ADMIN_MAPS_WORDS, schedules: MAP_SCHEDULES, view, ...extra }, frame };
}
const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: sessionWords(401, undefined, "") });

function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  if (reply.status !== 200) return unreadable();
  return reply;
}
const stops = (r: SectionOutcome | Reply): r is SectionOutcome => "kind" in r;

// ----------------------------------------------------------------------------------------------------------- the query (AD3s)

/** A provider's id as the query may give it; the view decides whether it is one. */
const PROVIDER_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const PROVIDER_KEYS = new Set(["section", "provider", "action", "edit"]);
type Action = "page" | "edit" | "key" | "remove-key" | "remove" | "default";
type Query =
  | { kind: "section" }
  | { kind: "add" }
  | { kind: "provider"; id: string; action: Action }
  | { kind: "area"; name: string | null }
  | { kind: "schedule" }
  | { kind: "prefetch" }
  | { kind: "verify" }
  | { kind: "plan"; id: string };

/** An area's name as `PrefetchArea` allows it; `new` is the add form's own word. */
const AREA_NAME = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,79}$/;

function queryOf(req: Request): Query | undefined {
  const keys = Object.keys(req.query);
  if (keys.every((k) => k === "section")) return { kind: "section" };
  if (keys.includes("add")) return keys.every((k) => k === "section" || k === "add") && req.query["add"] === "1" ? { kind: "add" } : undefined;
  for (const one of ["schedule", "prefetch", "verify"] as const) {
    if (keys.includes(one)) return keys.every((k) => k === "section" || k === one) && req.query[one] === "1" ? { kind: one } : undefined;
  }
  // M2: a site plan's removal, its question first.
  if (keys.includes("plan")) {
    const id = req.query["plan"];
    if (!keys.every((k) => k === "section" || k === "plan" || k === "action") || typeof id !== "string" || !PROVIDER_ID.test(id)) return undefined;
    return req.query["action"] === "remove" ? { kind: "plan", id } : undefined;
  }
  if (keys.includes("area")) {
    const name = req.query["area"];
    const action = req.query["action"];
    if (!keys.every((k) => k === "section" || k === "area" || k === "action") || typeof name !== "string") return undefined;
    if (name === "new") return action === undefined ? { kind: "area", name: null } : undefined;
    return AREA_NAME.test(name) && action === "remove" ? { kind: "area", name } : undefined;
  }
  const id = req.query["provider"];
  if (!keys.every((k) => PROVIDER_KEYS.has(k)) || typeof id !== "string" || !PROVIDER_ID.test(id)) return undefined;
  const action = req.query["action"];
  const edit = req.query["edit"];
  if (edit !== undefined) return edit === "1" && action === undefined ? { kind: "provider", id, action: "edit" } : undefined;
  if (action === undefined) return { kind: "provider", id, action: "page" };
  if (action === "key" || action === "remove-key" || action === "remove" || action === "default") return { kind: "provider", id, action };
  return undefined;
}

const providerHref = (id: string): string => SECTION_HREF + "&provider=" + encodeURIComponent(id);

// ----------------------------------------------------------------------------------------------------------- the reads

/** M2: the site plans of the reader's units, as the person; `undefined` when they could not be read (said in their place). */
async function readPlans(conduit: Conduit): Promise<ReturnType<typeof sitePlansView>> {
  const reply = await ask(conduit, v1("admin", "maps", "site-plans"));
  return reply?.status === 200 ? sitePlansView(reply.json) : undefined;
}

const planHref = (id: string): string => SECTION_HREF + "&plan=" + encodeURIComponent(id) + "&action=remove";

async function planQuestion(conduit: Conduit, id: string): Promise<SectionOutcome> {
  const plans = await readPlans(conduit);
  if (plans === undefined) return unreadable();
  const plan = plans.find((p) => p.id === id);
  if (plan === undefined) return { kind: "not-found" };
  return page(200, { kind: "remove-plan", plan, action: planHref(id) }, true, { title: ADMIN_MAPS_WORDS.removePlanTitle(plan.label) });
}

async function removePlan(req: Request, conduit: Conduit, id: string): Promise<SectionOutcome> {
  const plans = await readPlans(conduit);
  if (plans === undefined) return unreadable();
  const plan = plans.find((p) => p.id === id);
  if (plan === undefined || field(req.body, "confirm") !== "yes") return { kind: "not-found" };
  const reply = await write(conduit, { method: "DELETE", path: v1("admin", "maps", "site-plans", id) });
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (reply.status !== 200) return { kind: "not-found" };
  req.session.mapsSaid = ADMIN_MAPS_WORDS.planRemoved(plan.label);
  return { kind: "see-other", location: SECTION_HREF };
}

/** The view, as the person: the outcome that stops the page, or its body. */
async function readView(conduit: Conduit): Promise<SectionOutcome | { body: unknown }> {
  const view = judged(await ask(conduit, v1("admin", "maps")));
  if (stops(view)) return view;
  return { body: view.json };
}
const viewStops = (r: SectionOutcome | { body: unknown }): r is SectionOutcome => "kind" in r;

async function readProvider(conduit: Conduit, id: string): Promise<SectionOutcome | ProviderView> {
  const view = await readView(conduit);
  if (viewStops(view)) return view;
  const provider = providerView(view.body, id);
  if (provider === undefined) return unreadable();
  if (provider === null) return { kind: "not-found" };
  return provider;
}
// A provider has an id; an outcome has none.
const isOutcome = (r: SectionOutcome | ProviderView): r is SectionOutcome => !("id" in r);

function providerPage(status: number, provider: ProviderView, extra: { said?: string; error?: string } = {}): SectionOutcome {
  const href = providerHref(provider.id);
  const view = {
    kind: "provider",
    provider,
    said: extra.said,
    error: extra.error,
    removeKeyHref: href + "&action=remove-key",
    removeHref: href + "&action=remove",
    defaultAction: href + "&action=default",
    editHref: href + "&edit=1",
    sectionHref: SECTION_HREF,
    verifyHref: SECTION_HREF + "&verify=1",
  };
  // A map's own page has its name as its heading (the 6 December prototype).
  return page(status, view, true, { title: provider.label, ...(extra.error === undefined ? {} : { errorTitle: true }) });
}

function providerForm(status: number, provider: ProviderView | null, error?: string): SectionOutcome {
  const view = {
    kind: "provider-form",
    provider,
    draft: provider === null ? draftOf(null) : provider.draft,
    error,
    action: provider === null ? ADD_HREF : providerHref(provider.id) + "&edit=1",
    backHref: provider === null ? SECTION_HREF : providerHref(provider.id),
  };
  return page(status, view, true, error === undefined ? {} : { errorTitle: true });
}

async function mapsGet(req: Request, access: Access): Promise<SectionOutcome> {
  const query = queryOf(req);
  if (query === undefined) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const conduit = access.conduit;
  if (query.kind === "plan") return planQuestion(conduit, query.id);
  if (query.kind === "add") {
    const view = await readView(conduit);
    if (viewStops(view)) return view;
    const drawn = mapsView(view.body);
    if (drawn === undefined) return unreadable();
    return addMapPage(200, drawn, {});
  }
  if (query.kind === "area" || query.kind === "schedule" || query.kind === "prefetch" || query.kind === "verify") {
    const view = await readView(conduit);
    if (viewStops(view)) return view;
    const drawn = mapsView(view.body);
    if (drawn === undefined) return unreadable();
    if (query.kind === "schedule") return scheduleForm(200, view.body);
    if (query.kind === "prefetch") return drawn.areaNames.length === 0 ? { kind: "not-found" } : operationPage(200, "prefetch");
    if (query.kind === "verify") return operationPage(200, "verify");
    if (query.name === null) return drawn.fetchable ? areaForm(200, view.body) : { kind: "not-found" };
    if (!drawn.areaNames.includes(query.name)) return { kind: "not-found" };
    return page(200, { kind: "remove-area", name: query.name, action: areaHref(query.name), backHref: SECTION_HREF }, true);
  }
  if (query.kind === "provider") {
    // The key's form and Make the default live on the provider's page: as pages, their addresses are no page.
    if (query.action === "key" || query.action === "default") return { kind: "not-found" };
    const provider = await readProvider(conduit, query.id);
    if (isOutcome(provider)) return provider;
    if (query.action === "edit") return providerForm(200, provider);
    const href = providerHref(provider.id);
    if (query.action === "remove") {
      if (provider.isDefault) return { kind: "not-found" };
      return page(200, { kind: "remove", provider, action: href + "&action=remove", backHref: href }, true);
    }
    if (query.action === "remove-key") {
      if (provider.keyState !== "set") return { kind: "not-found" };
      return page(200, { kind: "remove-key", provider, action: href + "&action=remove-key", backHref: href }, true);
    }
    return providerPage(200, provider, said(req));
  }
  const view = judged(await ask(conduit, v1("admin", "maps")));
  if (stops(view)) return view;
  const history = judged(await ask(conduit, v1("admin", "maps", "history")));
  if (stops(history)) return history;
  const drawn = mapsView(view.json);
  const changes = mapsHistoryView(history.json);
  if (drawn === undefined || changes === undefined) return unreadable();
  const plans = await readPlans(conduit);
  const sitePlans = plans === undefined ? { plansUnread: true, plans: [] } : { plans: plans.map((p) => ({ ...p, removeHref: planHref(p.id) })) };
  const links = { addHref: ADD_HREF, newAreaHref: SECTION_HREF + "&area=new", scheduleHref: SECTION_HREF + "&schedule=1", prefetchHref: SECTION_HREF + "&prefetch=1", verifyHref: SECTION_HREF + "&verify=1" };
  return page(200, { kind: "maps", ...drawn, history: changes, ...sitePlans, ...links, ...said(req) }, true);
}

/** What the last write did, said once, and only by the next view. */
function said(req: Request): { said?: string } {
  const words = req.session.mapsSaid;
  if (words === undefined) return {};
  delete req.session.mapsSaid;
  return { said: words };
}

// ----------------------------------------------------------------------------------------------------------- the writes (AD3s)

/** A field of the posted form, as one string; anything else is no value. */
function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}
const text = (req: Request, name: string): string => (field(req.body, name) ?? "").trim();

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
 * The Conduit's own words for a refused write (`map_admin_refused`), which are fixed and name no key and no address (`MapAdminRefused`).
 * Words that are not words, or that hold what was typed as a key, are a fixed sentence instead.
 */
function refusalWords(reply: Reply, typed?: string): string {
  const detail = (reply.json as { detail?: unknown } | null | undefined)?.detail;
  const body = typeof detail === "object" && detail !== null && !Array.isArray(detail) ? (detail as Record<string, unknown>) : {};
  const words = body["detail"];
  if (body["error"] !== "map_admin_refused" || typeof words !== "string" || words === "") return typed === undefined ? ADMIN_MAPS_WORDS.refused : ADMIN_MAPS_WORDS.keyRefused;
  if (typed !== undefined && typed !== "" && words.includes(typed)) return ADMIN_MAPS_WORDS.keyRefused;
  return words;
}
const statusOf = (status: number): number => (status >= 400 && status < 500 ? status : 502);

/** The provider as the form gives it, as React's `providerOf` makes it, keeping what the form does not show of the one held. */
function providerOf(req: Request, before: Record<string, unknown> | null): Record<string, unknown> {
  const blank = (v: string): string | null => (v === "" ? null : v);
  const wmts = text(req, "way") === "wmts";
  const address = text(req, "address");
  const days = Number.parseInt(text(req, "cache_days"), 10);
  const cache = before !== null && typeof before["cache"] === "object" && before["cache"] !== null ? (before["cache"] as Record<string, unknown>) : null;
  return {
    ...(before ?? {}),
    id: before !== null ? before["id"] : text(req, "id"),
    label: text(req, "label"),
    kind: text(req, "kind"),
    source: wmts ? null : blank(address),
    service: wmts ? "wmts" : null,
    endpoint: wmts ? blank(address) : null,
    layer: wmts ? blank(text(req, "layer")) : null,
    tile_matrix_set: wmts ? blank(text(req, "tile_matrix_set")) : null,
    format: wmts ? blank(text(req, "format")) : null,
    wmts_style: wmts ? blank(text(req, "wmts_style")) : null,
    credential_param: wmts ? blank(text(req, "credential_param")) : null,
    profile: null,
    proxy: text(req, "proxy"),
    cache: Number.isFinite(days) && days > 0 ? { ttl_days: days, prefetch_areas: Array.isArray(cache?.["prefetch_areas"]) ? cache["prefetch_areas"] : [] } : null,
    style: blank(text(req, "style")),
    attribution: text(req, "attribution"),
    licence: { id: text(req, "licence_id"), redistributable: field(req.body, "redistributable") === "yes", client_scope: text(req, "client_scope"), note: blank(text(req, "licence_note")) },
  };
}

/** A write that is not a key, judged: `"done"` for a 200, or the outcome that stops it (`reply` refused, drawn on `redraw`). */
function judgedWrite(reply: Reply | undefined, redraw: (status: number, error: string) => SectionOutcome): SectionOutcome | "done" {
  if (reply === undefined) return redraw(502, ADMIN_MAPS_WORDS.notKnown);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) return "done";
  return redraw(statusOf(reply.status), refusalWords(reply));
}

type AddDraft = Partial<Record<"label" | "file" | "attribution" | "licence_id", string>>;

/** Add a base map (the 6 December prototype; M1b): a tile file on this server, chosen from the map folder, its name, credit and
 * licence. A tile server comes from an approved list (M4), never a free address, so this page offers none until that list is set. */
function addMapPage(status: number, drawn: MapsView, draft: AddDraft, errors: { field?: string; text: string }[] = []): SectionOutcome {
  const files = drawn.files.map((f) => ({ value: f.source, label: f.usedBy === null ? f.name : ADMIN_MAPS_WORDS.fileUsed(f.name, f.usedBy) }));
  const approved = drawn.approved.map((a) => ({ value: a.id, label: ADMIN_MAPS_WORDS.approvedItem(a.label, a.attribution, a.licenceId) }));
  const view = { kind: "add-map", files, approved, draft, errors, errorOf: Object.fromEntries(errors.filter((e) => e.field).map((e) => [e.field, e.text])), action: ADD_HREF };
  return page(status, view, true, { title: ADMIN_MAPS_WORDS.addMapTitle, ...(errors.length > 0 ? { errorTitle: true } : {}) });
}

/** A base map's id from its name: its letters and digits, joined by a dash. */
const idOf = (label: string): string => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "map";

async function addBaseMap(req: Request, conduit: Conduit): Promise<SectionOutcome> {
  const view = await readView(conduit);
  if (viewStops(view)) return view;
  const drawn = mapsView(view.body);
  if (drawn === undefined) return unreadable();
  // R105: a tile server from the approved list, by its id alone; one the list does not offer is refused here, and nothing is sent.
  if (field(req.body, "way") === "approved") {
    const server = text(req, "server");
    const entry = drawn.approved.find((a) => a.id === server);
    if (entry === undefined) return addMapPage(400, drawn, {}, [{ field: "server", text: ADMIN_MAPS_WORDS.chooseServer }]);
    const added = await write(conduit, { method: "POST", path: v1("admin", "maps", "approved", entry.id) });
    const done = judgedWrite(added, (status, error) => addMapPage(status, drawn, {}, [{ text: error }]));
    if (done !== "done") return done;
    req.session.mapsSaid = ADMIN_MAPS_WORDS.checkedAndAdded(entry.label);
    return { kind: "see-other", location: SECTION_HREF };
  }
  const draft: AddDraft = { label: text(req, "label"), file: text(req, "file"), attribution: text(req, "attribution"), licence_id: text(req, "licence_id") };
  const missing = (Object.keys(ADMIN_MAPS_WORDS.addNeeds) as (keyof AddDraft)[]).filter((k) => !draft[k]);
  if (missing.length > 0) return addMapPage(400, drawn, draft, missing.map((k) => ({ field: k, text: ADMIN_MAPS_WORDS.addNeeds[k] as string })));
  const label = draft.label as string;
  const provider = {
    id: idOf(label), label, kind: "vector", source: draft.file, style: "bundled:osprey-dark", attribution: draft.attribution, proxy: "none",
    licence: { id: draft.licence_id, redistributable: false, client_scope: "per-deployment" },
  };
  const reply = await write(conduit, { method: "POST", path: v1("admin", "maps", "providers"), json: { provider } });
  const outcome = judgedWrite(reply, (status, error) => addMapPage(status, drawn, draft, [{ text: error }]));
  if (outcome !== "done") return outcome;
  req.session.mapsSaid = ADMIN_MAPS_WORDS.checkedAndAdded(label);
  return { kind: "see-other", location: SECTION_HREF };
}

async function addProvider(req: Request, conduit: Conduit): Promise<SectionOutcome> {
  const view = await readView(conduit);
  if (viewStops(view)) return view;
  const provider = providerOf(req, null);
  const reply = await write(conduit, { method: "POST", path: v1("admin", "maps", "providers"), json: { provider } });
  const outcome = judgedWrite(reply, (status, error) => providerForm(status, null, error));
  if (outcome !== "done") return outcome;
  req.session.mapsSaid = ADMIN_MAPS_WORDS.providerAdded(String(provider["label"] || provider["id"]));
  return { kind: "see-other", location: SECTION_HREF };
}

async function editProvider(req: Request, conduit: Conduit, held: ProviderView): Promise<SectionOutcome> {
  const provider = providerOf(req, held.held);
  // A changed address removes the key held for the old one (`edit_provider`): the banner says so, as React's does.
  const moved = (provider["service"] === "wmts" ? provider["endpoint"] : provider["source"]) !== (held.draft["address"] === "" ? null : held.draft["address"]);
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "maps", "providers", held.id), json: { provider } });
  const outcome = judgedWrite(reply, (status, error) => providerForm(status, held, error));
  if (outcome !== "done") return outcome;
  req.session.mapsSaid = ADMIN_MAPS_WORDS.providerSaved(String(provider["label"]), moved && held.keyState === "set");
  return { kind: "see-other", location: providerHref(held.id) };
}

async function removeProvider(req: Request, conduit: Conduit, held: ProviderView): Promise<SectionOutcome> {
  // Only the question's own form removes: it carries the confirmation; the default is offered no removal.
  if (field(req.body, "confirm") !== "yes" || held.isDefault) return { kind: "not-found" };
  const reply = await write(conduit, { method: "DELETE", path: v1("admin", "maps", "providers", held.id) });
  const outcome = judgedWrite(reply, (status, error) => providerPage(status, held, { error }));
  if (outcome !== "done") return outcome;
  req.session.mapsSaid = ADMIN_MAPS_WORDS.providerRemoved(held.label);
  return { kind: "see-other", location: SECTION_HREF };
}

async function makeDefault(req: Request, conduit: Conduit, held: ProviderView): Promise<SectionOutcome> {
  if (held.isDefault) return { kind: "not-found" };
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "maps", "default"), json: { default: held.id } });
  const outcome = judgedWrite(reply, (status, error) => providerPage(status, held, { error }));
  if (outcome !== "done") return outcome;
  req.session.mapsSaid = ADMIN_MAPS_WORDS.defaultSaid(held.label);
  return { kind: "see-other", location: providerHref(held.id) };
}

async function removeKey(req: Request, conduit: Conduit, held: ProviderView): Promise<SectionOutcome> {
  // Only the question's own form removes; a key from the installer's settings, or none, is not removed here.
  if (field(req.body, "confirm") !== "yes" || held.keyState !== "set") return { kind: "not-found" };
  const reply = await write(conduit, { method: "DELETE", path: v1("admin", "maps", "providers", held.id, "key") });
  const outcome = judgedWrite(reply, (status, error) => providerPage(status, held, { error }));
  if (outcome !== "done") return outcome;
  req.session.mapsSaid = ADMIN_MAPS_WORDS.keyRemovedSaid(held.label);
  return { kind: "see-other", location: providerHref(held.id) };
}

// ---------------------------------------------------------------------- areas, the schedule, prefetch and verify (slice AD3t)

const areaHref = (name: string): string => SECTION_HREF + "&area=" + encodeURIComponent(name) + "&action=remove";

function areaForm(status: number, body: unknown, error?: string): SectionOutcome {
  const view = { kind: "area-form", providers: fetchableOf(body) ?? [], error, action: SECTION_HREF + "&area=new", backHref: SECTION_HREF };
  return page(status, view, true, error === undefined ? {} : { errorTitle: true });
}

function scheduleForm(status: number, body: unknown, error?: string): SectionOutcome {
  const every = ((body as Record<string, unknown>)["schedule"] as Record<string, unknown>)["every_hours"] ?? 0;
  const view = { kind: "schedule", every: String(every), error, action: SECTION_HREF + "&schedule=1", backHref: SECTION_HREF };
  return page(status, view, true, error === undefined ? {} : { errorTitle: true });
}

function operationPage(status: number, what: "prefetch" | "verify", extra: { error?: string; result?: { headline: string; lines: string[] } } = {}): SectionOutcome {
  const view = { kind: "operation", what, error: extra.error, result: extra.result, action: SECTION_HREF + (what === "prefetch" ? "&prefetch=1" : "&verify=1"), backHref: SECTION_HREF };
  return page(status, view, true, extra.error === undefined ? {} : { errorTitle: true });
}

const DECIMAL = /^-?\d{1,3}(?:\.\d{1,10})?$/;
const ZOOM = /^\d{1,2}$/;

/** The typed box, checked as `PrefetchArea` checks it, before anything is sent; `undefined` for one the route would refuse. */
function typedArea(req: Request, fetchable: { id: string }[]): AreaInput | undefined {
  const name = text(req, "name");
  const provider = text(req, "provider_id");
  const numbers = ["west", "south", "east", "north"].map((n) => text(req, n));
  const zooms = ["zoom_min", "zoom_max"].map((n) => text(req, n));
  if (!AREA_NAME.test(name) || (field(req.body, "name") ?? "") !== (field(req.body, "name") ?? "").trimStart() || !fetchable.some((p) => p.id === provider)) return undefined;
  if (!numbers.every((n) => DECIMAL.test(n)) || !zooms.every((z) => ZOOM.test(z))) return undefined;
  const [west, south, east, north] = numbers.map(Number) as [number, number, number, number];
  const [zoomMin, zoomMax] = zooms.map(Number) as [number, number];
  const lon = (v: number): boolean => v >= -180 && v <= 180;
  const lat = (v: number): boolean => v >= -85.0511 && v <= 85.0511;
  if (!lon(west) || !lon(east) || !lat(south) || !lat(north) || west >= east || south >= north) return undefined;
  if (zoomMax > 22 || zoomMin > zoomMax) return undefined;
  return { name, provider_id: provider, west, south, east, north, zoom_min: zoomMin, zoom_max: zoomMax };
}

/** The whole list (question 1 (a)): made from the view the page has just read, with the one change; sent as `PrefetchAreasInput`. */
async function sendAreas(req: Request, conduit: Conduit, areas: AreaInput[], change: { done: "added" | "removed"; name: string }, redraw: (status: number, error: string) => SectionOutcome): Promise<SectionOutcome> {
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "maps", "areas"), json: { areas } });
  const outcome = judgedWrite(reply, redraw);
  if (outcome !== "done") return outcome;
  req.session.mapsSaid = ADMIN_MAPS_WORDS.areaChanged(change.done, change.name);
  return { kind: "see-other", location: SECTION_HREF };
}

async function addArea(req: Request, conduit: Conduit, body: unknown): Promise<SectionOutcome> {
  const fetchable = fetchableOf(body);
  const held = areasOf(body);
  if (fetchable === undefined || held === undefined) return unreadable();
  if (fetchable.length === 0) return { kind: "not-found" };
  const area = typedArea(req, fetchable);
  if (area === undefined) return areaForm(422, body, ADMIN_MAPS_WORDS.areaWrong);
  return sendAreas(req, conduit, [...held, area], { done: "added", name: area.name }, (status, error) => areaForm(status, body, error));
}

async function removeArea(req: Request, conduit: Conduit, body: unknown, name: string): Promise<SectionOutcome> {
  const held = areasOf(body);
  if (held === undefined) return unreadable();
  // Only the question's own form removes; an area the view does not hold is no page.
  if (field(req.body, "confirm") !== "yes" || !held.some((a) => a.name === name)) return { kind: "not-found" };
  return sendAreas(req, conduit, held.filter((a) => a.name !== name), { done: "removed", name }, (status, error) => page(status, { kind: "message", words: error, backHref: SECTION_HREF }, true));
}

const SCHEDULE_HOURS: Record<string, 6 | 24 | 168 | null> = { "0": null, "6": 6, "24": 24, "168": 168 };

async function saveSchedule(req: Request, conduit: Conduit, body: unknown): Promise<SectionOutcome> {
  const chosen = field(req.body, "every_hours") ?? "";
  if (!(chosen in SCHEDULE_HOURS)) return scheduleForm(422, body, ADMIN_MAPS_WORDS.scheduleWrong);
  // By hand only is `null`, never 0 (`PrefetchSchedule`).
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "maps", "schedule"), json: { schedule: { every_hours: SCHEDULE_HOURS[chosen] } } });
  const outcome = judgedWrite(reply, (status, error) => scheduleForm(status, body, error));
  if (outcome !== "done") return outcome;
  req.session.mapsSaid = ADMIN_MAPS_WORDS.scheduleSaved;
  return { kind: "see-other", location: SECTION_HREF };
}

/** Prefetch and verify: one POST with no body, answered by its own page (question 2 (a)): the counts or the issues in words. */
async function operate(conduit: Conduit, what: "prefetch" | "verify"): Promise<SectionOutcome> {
  const path = what === "prefetch" ? v1("admin", "maps", "prefetch") : v1("admin", "geospatial", "verify");
  const reply = await write(conduit, { method: "POST", path });
  const outcome = judgedWrite(reply, (status, error) => operationPage(status, what, { error }));
  if (outcome !== "done") return outcome;
  const answered = reply as Reply;
  if (what === "prefetch") {
    const runs = prefetchRunsView(answered.json);
    if (runs === undefined) return operationPage(502, what, { error: ADMIN_MAPS_WORDS.notKnown });
    return operationPage(200, what, { result: { headline: runs.done ? ADMIN_MAPS_WORDS.prefetchDone : ADMIN_MAPS_WORDS.prefetchSome, lines: runs.lines } });
  }
  const verified = verifyView(answered.json);
  if (verified === undefined) return operationPage(502, what, { error: ADMIN_MAPS_WORDS.notKnown });
  return operationPage(200, what, { result: { headline: verified.passed ? ADMIN_MAPS_WORDS.verifyPassed : ADMIN_MAPS_WORDS.verifyFound, lines: verified.lines } });
}

async function mapsPost(req: Request, access: Access): Promise<SectionOutcome> {
  const query = queryOf(req);
  if (query === undefined || query.kind === "section" || (query.kind === "provider" && query.action === "page")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  if (query.kind === "plan") return removePlan(req, access.conduit, query.id);
  if (query.kind === "add") return addBaseMap(req, access.conduit);
  if (query.kind === "area" || query.kind === "schedule" || query.kind === "prefetch" || query.kind === "verify") {
    // The view first, as the person: a refusal is the unknown path's page, and nothing is sent. It is also the fresh read the whole
    // list of areas is made from.
    const view = await readView(access.conduit);
    if (viewStops(view)) return view;
    if (mapsView(view.body) === undefined) return unreadable();
    if (query.kind === "schedule") return saveSchedule(req, access.conduit, view.body);
    if (query.kind === "prefetch" || query.kind === "verify") return operate(access.conduit, query.kind);
    return query.name === null ? addArea(req, access.conduit, view.body) : removeArea(req, access.conduit, view.body, query.name);
  }
  // The view first, as the person: a refusal, or a provider it does not list, is the unknown path's page, and nothing is sent.
  const held = await readProvider(access.conduit, query.id);
  if (isOutcome(held)) return held;
  if (query.action === "edit") return editProvider(req, access.conduit, held);
  if (query.action === "remove") return removeProvider(req, access.conduit, held);
  if (query.action === "default") return makeDefault(req, access.conduit, held);
  if (query.action === "remove-key") return removeKey(req, access.conduit, held);
  // R105: no key is entered here (the owner's command on the server): a key posted is the page of a path nothing serves.
  return { kind: "not-found" };
}

export const maps: AdminSection = {
  id: "maps",
  label: "Maps",
  group: "Data",
  order: 4,
  right: "manage_geospatial",
  get: mapsGet,
  post: mapsPost,
};
