/**
 * Admin › Maps, read-only, a section of the Admin page (slice AD3r; ADR-147; ADR-152 decisions 5 and 12; FUNCTIONS row `admin`;
 * scenario MG; the owner's key rules):
 *
 *   GET  /admin?section=maps   the providers (a key's state in words alone), the local basemap, the prefetch areas and schedule, history
 *
 * It reads as the person: `GET /v1/admin/maps`, then `GET /v1/admin/maps/history`, each behind the right to manage geospatial settings.
 * A refusal of either is the page of a path nothing serves, with nothing more asked. A 401 is the session's; any other failure, or a
 * body the page cannot draw, is "could not be read" (502) with no part of the section (rule 2). No map is drawn: an area is numbers. This
 * slice writes nothing; no key passes through it, and none is ever drawn.
 */
import type { Request } from "express";

import { v1 } from "../conduit.js";
import type { Reply } from "../conduit.js";
import { ADMIN_MAPS_WORDS, mapsHistoryView, mapsView } from "../views/adminMapsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/maps", context: { title: ADMIN_MAPS_WORDS.title, page: "admin-maps", words: ADMIN_MAPS_WORDS, view, ...extra }, frame };
}
const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });

function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  if (reply.status !== 200) return unreadable();
  return reply;
}
const stops = (r: SectionOutcome | Reply): r is SectionOutcome => "kind" in r;

async function mapsGet(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const view = judged(await ask(access.conduit, v1("admin", "maps")));
  if (stops(view)) return view;
  const history = judged(await ask(access.conduit, v1("admin", "maps", "history")));
  if (stops(history)) return history;
  const drawn = mapsView(view.json);
  const changes = mapsHistoryView(history.json);
  if (drawn === undefined || changes === undefined) return unreadable();
  return page(200, { kind: "maps", ...drawn, history: changes }, true);
}

export const maps: AdminSection = {
  id: "maps",
  label: "Maps",
  group: "Running",
  order: 4,
  right: "manage_geospatial",
  get: mapsGet,
};
