/**
 * Admin › Places and views, a section of the Admin page (0.7.5 batch 5, slice A13; REQ-075, "Proposed, owner to rule", built on the
 * batch's reading):
 *
 *   GET   /admin?section=places                 GET /v1/admin/places-shown: each place and view, shown or not
 *   POST  /admin?section=places  action=save    PUT /v1/admin/places-shown with exactly {"hidden": [ids]}, then a 303 and a banner said once
 *
 * The route is proposed, not built (the security batch's, with its access-control test; Administer system; the Conduit audits each change):
 * while it does not exist (404 or 405) the section says the choice is not available yet, with no form. A refusal for want of the right is
 * named by the Admin page (slice A11). Hiding a place in the frame and on Home is a later change: this page records the choice only.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_PLACES_WORDS as W, PLACES_SECTION_HREF, PLACE_NAMES, hiddenNames, placesView } from "../views/adminPlacesWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What a Places and views save did: said once, by the section's next view. Words only. */
    placesSaid?: string;
  }
}

const ROUTE = v1("admin", "places-shown");

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/places", context: { title: W.title, page: "admin-places", words: W, view, sectionHref: PLACES_SECTION_HREF, ...extra }, frame };
}
const message = (status: number, words: string): SectionOutcome => page(status, { kind: "message", words }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });

/** The route not there yet (404 or 405), told apart from a refusal (a 403) and a fault. */
const missing = (reply: Reply): boolean => reply.status === 405 || (reply.status === 404 && (reply.json as { detail?: unknown } | null | undefined)?.detail === "Not Found");

async function placesGet(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return message(access.failed, W.unreadable);
  const reply = await ask(access.conduit, ROUTE);
  if (reply === undefined) return message(502, W.unreadable);
  if (reply.status === 401) return ended();
  if (missing(reply)) return page(200, { kind: "not-yet" }, true);
  if (refused(reply)) return { kind: "not-found" };
  const view = reply.status === 200 ? placesView(reply.json) : undefined;
  if (view === undefined) return message(502, W.unreadable);
  const said = req.session.placesSaid;
  if (said !== undefined) delete req.session.placesSaid;
  return page(200, { kind: "form", ...view, said }, true);
}

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function placesPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = req.body as Record<string, unknown> | undefined;
  if (body?.["action"] !== "save") return { kind: "not-found" };
  const raw = body["shown"];
  const ticked = new Set((Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).filter((v): v is string => typeof v === "string"));
  if ("failed" in access) return message(access.failed, W.notDone);
  // Only what the Conduit holds now is offered and sent: read first, so a tick for an id it does not hold sends nothing of it.
  const now = await ask(access.conduit, ROUTE);
  if (now === undefined) return message(502, W.notDone);
  if (now.status === 401) return ended();
  if (missing(now) || refused(now)) return { kind: "not-found" };
  const held = now.status === 200 ? placesView(now.json) : undefined;
  if (held === undefined) return message(502, W.notDone);
  // What the page names, as ticked; what it does not name, as the Conduit holds it (the review of slice A13; PS5).
  const hidden = [...held.items.map((i) => i.value).filter((id) => !ticked.has(id)), ...held.unknownHidden];
  const reply = await write(access.conduit, { method: "PUT", path: ROUTE, json: { hidden } });
  if (reply === undefined) return message(502, W.notDone);
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  const names = reply.status === 200 ? hiddenNames(reply.json) : undefined;
  if (names === undefined) return message(502, W.notDone);
  req.session.placesSaid = W.saved(names);
  return { kind: "see-other", location: PLACES_SECTION_HREF };
}

export const places: AdminSection = {
  id: "places",
  label: "Places and views",
  group: "Running",
  order: 6,
  right: "administer_system",
  // Not offered in the side navigation until its Conduit route lands: `coming.ts` names it until then (one change flips both).
  offered: false,
  get: placesGet,
  post: placesPost,
};

/** Every place and view the page names, for the page's own test of its order. */
export const PLACES_NAMED = PLACE_NAMES.map((p) => p.id);
