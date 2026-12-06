/**
 * Admin › Menu, the rights by place, a section of the Admin page (0.7.5 lane B2, FC13; the owner's ruling R101):
 *
 *   GET   /admin?section=menu                        GET /v1/admin/menu: each row, each role's level, and the order
 *   POST  /admin?section=menu  action=save           PUT /v1/admin/menu with the custom roles' cells that changed, then a 303 and a
 *                                                     banner said once; a refusal is the page again (400) with the Conduit's words
 *                                                     linked to the choice, the person's choices kept
 *   POST  /admin?section=menu  action=up|down place  PUT /v1/admin/menu/order with the four places, that one moved, then a 303 and a banner
 *
 * The routes refuse a reader without their rights (Manage people; the order, Administer system): the page of a path nothing serves.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_MENU_WORDS as W, MENU_SECTION_HREF, cellName, menuOf, menuPage, moved } from "../views/adminMenuWords.js";
import type { MenuView } from "../views/adminMenuWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What a Menu save or move did: said once, by the section's next view. Words only. */
    menuSaid?: string;
  }
}

const ROUTE = v1("admin", "menu");
const ORDER_ROUTE = v1("admin", "menu", "order");

function page(status: number, view: Record<string, unknown>, frame: boolean): SectionOutcome {
  return { kind: "page", status, template: "admin/menu", context: { title: W.title, caption: W.caption, page: "admin-menu", words: W, view, sectionHref: MENU_SECTION_HREF }, frame };
}
const message = (status: number, words: string): SectionOutcome => page(status, { kind: "message", words }, false);
const ended = (): SectionOutcome => ({ kind: "page", status: 401, template: "admin/menu", context: { title: W.title, page: "admin-menu", words: W, view: { kind: "ended" }, ended: refusalWords(401, undefined, ""), sectionHref: MENU_SECTION_HREF }, frame: false });

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

type Read = { view: MenuView } | { outcome: SectionOutcome };

async function read(access: Access, failedWords: string): Promise<Read> {
  if ("failed" in access) return { outcome: message(access.failed, failedWords) };
  const reply = await ask(access.conduit, ROUTE);
  if (reply === undefined) return { outcome: message(502, failedWords) };
  if (reply.status === 401) return { outcome: ended() };
  if (refused(reply)) return { outcome: { kind: "not-found" } };
  const view = reply.status === 200 ? menuOf(reply.json) : undefined;
  return view === undefined ? { outcome: message(502, failedWords) } : { view };
}

async function menuGet(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const held = await read(access, W.unreadable);
  if ("outcome" in held) return held.outcome;
  const said = req.session.menuSaid;
  if (said !== undefined) delete req.session.menuSaid;
  return page(200, { kind: "menu", ...menuPage(held.view), said }, true);
}

async function menuPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = (req.body ?? {}) as Record<string, unknown>;
  const action = body["action"];
  if (action !== "save" && action !== "up" && action !== "down") return { kind: "not-found" };
  // What the Conduit holds now, first: only a custom role's cell it names is read from the form, and only one that changed is sent.
  const held = await read(access, W.notDone);
  if ("outcome" in held) return held.outcome;
  const conduit = (access as { conduit: Conduit }).conduit;
  if (action === "save") {
    const chosen: Record<string, string> = {};
    const changes: { role: string; row: string; level: string }[] = [];
    for (const role of held.view.roles.filter((r) => !r.builtIn)) {
      for (const row of held.view.rows) {
        const name = cellName(role.id, row.id);
        const asked = body[name];
        if (typeof asked !== "string" || !(row.levels as string[]).includes(asked)) continue;
        chosen[name] = asked;
        if (asked !== role.levels[row.id]) changes.push({ role: role.id, row: row.id, level: asked });
      }
    }
    if (changes.length === 0) {
      req.session.menuSaid = W.saved(0);
      return { kind: "see-other", location: MENU_SECTION_HREF };
    }
    const reply = await write(conduit, { method: "PUT", path: ROUTE, json: { changes } });
    if (reply === undefined) return message(502, W.notDone);
    if (reply.status === 401) return ended();
    if (reply.status === 403) return { kind: "not-found" };
    // A role the save named that the Conduit no longer holds (FC13 review S5): said, nothing changed, the choices kept.
    if (reply.status === 404) return page(400, { kind: "menu", ...menuPage(held.view, chosen), problem: { words: W.roleGone, href: "#menu-table" } }, true);
    if (reply.status === 409 || reply.status === 422) {
      const said = (reply.json as { detail?: { message?: unknown } } | null)?.detail?.message;
      const words = typeof said === "string" && said !== "" ? said : W.notDone;
      // The choice the refusal is about: Admin's, when that is what it names, else the first that changed.
      const about = changes.find((c) => c.row === "admin" && c.level === "work") ?? changes[0];
      const href = about ? `#${cellName(about.role, about.row)}` : "#menu-table";
      return page(400, { kind: "menu", ...menuPage(held.view, chosen), problem: { words, href } }, true);
    }
    const saved = reply.status === 200 ? (reply.json as { saved?: unknown } | null)?.saved : undefined;
    if (typeof saved !== "number") return message(502, W.notDone);
    req.session.menuSaid = W.saved(saved);
    return { kind: "see-other", location: MENU_SECTION_HREF };
  }
  const place = body["place"];
  if (typeof place !== "string" || !held.view.order.includes(place as never)) return { kind: "not-found" };
  const order = moved(held.view.order, place, action);
  const reply = await write(conduit, { method: "PUT", path: ORDER_ROUTE, json: { order } });
  if (reply === undefined) return message(502, W.notDone);
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  if (reply.status !== 200) return message(502, W.notDone);
  req.session.menuSaid = W.orderSaved;
  return { kind: "see-other", location: MENU_SECTION_HREF };
}

// Beside Roles: the same rights, shown by place (R101). Manage people opens it; the order below it asks Administer system.
export const menu: AdminSection = {
  id: "menu",
  label: "Menu",
  group: "What people see",
  order: 0,
  right: "manage_people",
  get: menuGet,
  post: menuPost,
};
