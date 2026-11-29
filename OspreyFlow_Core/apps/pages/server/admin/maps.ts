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
 *   POST  /admin?section=maps&provider=<id>&action=key                 PUT …/providers/{id}/key, the body {"key": …} alone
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
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_MAPS_WORDS, draftOf, mapsHistoryView, mapsView, providerView } from "../views/adminMapsWords.js";
import type { ProviderView } from "../views/adminMapsWords.js";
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

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/maps", context: { title: ADMIN_MAPS_WORDS.title, page: "admin-maps", words: ADMIN_MAPS_WORDS, view, ...extra }, frame };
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
type Query = { kind: "section" } | { kind: "add" } | { kind: "provider"; id: string; action: Action };

function queryOf(req: Request): Query | undefined {
  const keys = Object.keys(req.query);
  if (keys.every((k) => k === "section")) return { kind: "section" };
  if (keys.includes("add")) return keys.every((k) => k === "section" || k === "add") && req.query["add"] === "1" ? { kind: "add" } : undefined;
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
    keyAction: href + "&action=key",
    removeKeyHref: href + "&action=remove-key",
    removeHref: href + "&action=remove",
    defaultAction: href + "&action=default",
    editHref: href + "&edit=1",
    sectionHref: SECTION_HREF,
  };
  return page(status, view, true, extra.error === undefined ? {} : { errorTitle: true });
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
  if (query.kind === "add") {
    const view = await readView(conduit);
    if (viewStops(view)) return view;
    if (mapsView(view.body) === undefined) return unreadable();
    return providerForm(200, null);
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
  return page(200, { kind: "maps", ...drawn, history: changes, addHref: ADD_HREF, ...said(req) }, true);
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

async function setKey(req: Request, conduit: Conduit, held: ProviderView): Promise<SectionOutcome> {
  const key = field(req.body, "key");
  if (key === undefined || key === "") return providerPage(422, held, { error: ADMIN_MAPS_WORDS.keyEmpty });
  // `MapKeyInput`'s bound, counted as Python counts a string: by code point.
  if ([...key].length > 4096) return providerPage(422, held, { error: ADMIN_MAPS_WORDS.keyTooLong });
  if (!held.offersKey) return providerPage(409, held, { error: ADMIN_MAPS_WORDS.keyNotTaken(held.label) });
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "maps", "providers", held.id, "key"), json: { key } });
  if (reply === undefined) return providerPage(502, held, { error: ADMIN_MAPS_WORDS.notKnown });
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.mapsSaid = ADMIN_MAPS_WORDS.keySaid(held.label);
    return { kind: "see-other", location: providerHref(held.id) };
  }
  return providerPage(statusOf(reply.status), held, { error: refusalWords(reply, key) });
}

async function mapsPost(req: Request, access: Access): Promise<SectionOutcome> {
  const query = queryOf(req);
  if (query === undefined || query.kind === "section" || (query.kind === "provider" && query.action === "page")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  if (query.kind === "add") return addProvider(req, access.conduit);
  // The view first, as the person: a refusal, or a provider it does not list, is the unknown path's page, and nothing is sent.
  const held = await readProvider(access.conduit, query.id);
  if (isOutcome(held)) return held;
  if (query.action === "edit") return editProvider(req, access.conduit, held);
  if (query.action === "remove") return removeProvider(req, access.conduit, held);
  if (query.action === "default") return makeDefault(req, access.conduit, held);
  if (query.action === "remove-key") return removeKey(req, access.conduit, held);
  return setKey(req, access.conduit, held);
}

export const maps: AdminSection = {
  id: "maps",
  label: "Maps",
  group: "Running",
  order: 4,
  right: "manage_geospatial",
  get: mapsGet,
  post: mapsPost,
};
