/**
 * Admin › Organisation and units, a section of the Admin page (the owner's ruling R89 of 5 December 2026; ADR-145 Amendment 21; the
 * prototype's screen, wave 2f):
 *
 *   GET   /admin?section=units                  GET /v1/admin/units: the organisation's name (the frame's, from Admin › Themes), the
 *                                               units with their people, datasets and cases counted, the people not on the list, Add
 *   GET   /admin?section=units&unit=<name>      the same read: one unit's counts, and Remove only when nothing belongs to it
 *   POST  /admin?section=units  action=add      POST /v1/admin/units with exactly {"name"}, then a 303 and a banner said once; offered to a
 *                                               holder of Manage the organisation alone (ADR-145 Amendment 25, R126)
 *   POST  /admin?section=units  action=remove   DELETE /v1/admin/units/{name}, then a 303 to the list and a banner said once
 *
 * The routes are behind `manage_people` (`test_org_units_route_store.py`); a refusal for want of it is the page of a path nothing serves.
 * Removing a unit is also behind Manage the organisation (C3; the owner's ruling R101): a unit's page offers Remove to its holders
 * alone, read from `GET /v1/me/rights`, and a removal the route refuses for want of it is said in the page's words
 * (the Admin page names the right, slice A11). The organisation's name is the appearance settings' (the access lane's Q7 default), shown
 * here with Change, which goes to Admin › Themes. A refusal is said in the page's words, never the Conduit's.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import type { FrameView } from "../frame.js";
import { ADMIN_UNITS_WORDS as W, THEMES_HREF, UNITS_SECTION_HREF, unitHref, unitsView } from "../views/adminUnitsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What an add or a removal did: said once, by the section's next view. Words only. */
    unitsSaid?: string;
  }
}

const ROUTE = v1("admin", "units");

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  return { kind: "page", status, template: "admin/units", context: { title: W.title, page: "admin-units", words: W, view, sectionHref: UNITS_SECTION_HREF, themesHref: THEMES_HREF, ...extra }, frame };
}
const message = (status: number, words: string): SectionOutcome => page(status, { kind: "message", words }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** C3 (R101): the right a unit's removal needs. */
const MANAGE_ORGANISATION = "manage_organisation";

const rightOf = (reply: Reply): string | undefined => {
  const detail = (reply.json as { detail?: { right?: unknown } } | null | undefined)?.detail;
  return typeof detail?.right === "string" ? detail.right : undefined;
};

/** `GET /v1/me/rights`'s answer, read strictly: `undefined` for any other shape. */
function rightsOf(body: unknown): string[] | undefined {
  const rights = (body as { rights?: unknown } | null | undefined)?.rights;
  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? (rights as string[]) : undefined;
}

const codeOf = (reply: Reply): string | undefined => {
  const detail = (reply.json as { detail?: { error?: unknown } } | null | undefined)?.detail;
  return typeof detail?.error === "string" ? detail.error : undefined;
};

/** The list, or one unit's page, drawn from one read; `over` draws it again after a refusal, the words typed kept. */
async function draw(req: Request, conduit: Conduit, unit: string | undefined, over?: { status: number; problem: string; typed?: string }): Promise<SectionOutcome> {
  const reply = await ask(conduit, ROUTE);
  if (reply === undefined) return message(502, W.unreadable);
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  const view = reply.status === 200 ? unitsView(reply.json) : undefined;
  if (view === undefined) return message(502, W.unreadable);
  const said = over === undefined ? req.session.unitsSaid : undefined;
  if (said !== undefined) delete req.session.unitsSaid;
  if (unit !== undefined) {
    const row = view.units.find((u) => u.name === unit);
    if (row === undefined) return { kind: "not-found" };
    const counted = row.people !== null && row.datasets !== null && row.cases !== null;
    const empty = row.people === 0 && row.datasets === 0 && row.cases === 0;
    // C3: Remove is offered to a holder of Manage the organisation alone; rights that cannot be read offer none.
    const mine = await ask(conduit, v1("me", "rights"));
    if (mine?.status === 401) return ended();
    const rights = mine?.status === 200 ? rightsOf(mine.json) : undefined;
    const mayRemove = rights?.includes(MANAGE_ORGANISATION) ?? false;
    const outcome = page(over?.status ?? 200, { kind: "unit", unit: row, counted, empty, mayRemove, problem: over?.problem }, true, {
      title: over ? `${W.errorPrefix} ${row.name}` : row.name,
      // One level down: back to Organisation and units, the caption "Units" (the 6 December prototype's unit page).
      parent: { label: W.title, href: UNITS_SECTION_HREF, caption: W.unitCaption },
    });
    return rights !== undefined && outcome.kind === "page" ? { ...outcome, rights } : outcome;
  }
  const frame = req.res?.locals["frame"] as FrameView | undefined;
  // ADR-145 Amendment 25 (R126): Add a unit is offered to a holder of Manage the organisation alone; rights that cannot be read
  // offer none, and the Conduit refuses anyone else all the same.
  const mine = await ask(conduit, v1("me", "rights"));
  if (mine?.status === 401) return ended();
  const rights = mine?.status === 200 ? rightsOf(mine.json) : undefined;
  const mayAdd = rights?.includes(MANAGE_ORGANISATION) ?? false;
  const outcome = page(over?.status ?? 200, { kind: "list", ...view, organisation: frame?.organisation ?? null, said, problem: over?.problem, typed: over?.typed ?? "", mayAdd }, true, {
    title: over ? `${W.errorPrefix} ${W.title}` : W.title,
  });
  return rights !== undefined && outcome.kind === "page" ? { ...outcome, rights } : outcome;
}

async function unitsGet(req: Request, access: Access): Promise<SectionOutcome> {
  const unit = req.query["unit"];
  if (Object.keys(req.query).some((k) => k !== "section" && k !== "unit")) return { kind: "not-found" };
  if (unit !== undefined && (typeof unit !== "string" || unit === "")) return { kind: "not-found" };
  if ("failed" in access) return message(access.failed, W.unreadable);
  return draw(req, access.conduit, unit);
}

async function unitsPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = req.body as Record<string, unknown> | undefined;
  const action = body?.["action"];
  if (action !== "add" && action !== "remove") return { kind: "not-found" };
  if ("failed" in access) return message(access.failed, W.notDone);
  if (action === "add") {
    const typed = body?.["name"];
    if (typeof typed !== "string") return { kind: "not-found" };
    if (typed.trim() === "") return draw(req, access.conduit, undefined, { status: 422, problem: W.enterName, typed });
    if ([...typed.trim()].length > 60) return draw(req, access.conduit, undefined, { status: 422, problem: W.tooLong, typed });
    const reply = await write(access.conduit, { method: "POST", path: ROUTE, json: { name: typed } });
    if (reply === undefined || reply.status >= 500) return message(502, W.notDone);
    if (reply.status === 401) return ended();
    if (reply.status === 201) {
      const name = (reply.json as { name?: unknown } | null)?.name;
      req.session.unitsSaid = W.added(typeof name === "string" ? name : typed.trim());
      return { kind: "see-other", location: UNITS_SECTION_HREF };
    }
    if (reply.status === 409 && codeOf(reply) === "unit_taken") return draw(req, access.conduit, undefined, { status: 409, problem: W.taken, typed });
    if (reply.status === 422) return draw(req, access.conduit, undefined, { status: 422, problem: W.enterName, typed });
    if (reply.status === 403 && rightOf(reply) === MANAGE_ORGANISATION) return draw(req, access.conduit, undefined, { status: 403, problem: W.onlyOrganisationAdds });
    return { kind: "not-found" };
  }
  const unit = body?.["unit"];
  if (typeof unit !== "string" || unit === "") return { kind: "not-found" };
  const reply = await write(access.conduit, { method: "DELETE", path: v1("admin", "units", unit) });
  if (reply === undefined || reply.status >= 500) return message(502, W.notDone);
  if (reply.status === 401) return ended();
  if (reply.status === 204) {
    req.session.unitsSaid = W.removed(unit);
    return { kind: "see-other", location: UNITS_SECTION_HREF };
  }
  if (reply.status === 409 && codeOf(reply) === "unit_not_empty") return draw(req, access.conduit, unit, { status: 409, problem: W.notEmpty });
  if (reply.status === 403 && rightOf(reply) === MANAGE_ORGANISATION) return draw(req, access.conduit, unit, { status: 403, problem: W.onlyOrganisation });
  return { kind: "not-found" };
}

export const units: AdminSection = {
  id: "units",
  label: "Organisation and units",
  group: "People and access",
  order: 0,
  right: "manage_people",
  get: unitsGet,
  post: unitsPost,
};

/** A unit's page's address, for the page's own tests. */
export { unitHref };
