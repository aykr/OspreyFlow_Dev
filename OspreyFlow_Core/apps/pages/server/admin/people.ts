/**
 * Admin › People, read-only, the first section of the Admin page (slice AD3a, moved into `/admin` by slice AD3c; ADR-152 decisions 1,
 * 4, 5, 6, 7 and 12; FUNCTIONS row `admin`; scenarios AP and AX):
 *
 *   GET  /admin?section=people   the people the Conduit lists, their roles in words and the state of each account
 *
 * It reads through the same door a script's call takes (`conduit.ts`): `GET /v1/admin/people`, then `GET /v1/admin/roles` for the
 * names of the roles, as the person, with their bearer and nothing of the browser's. The Conduit authorises each read behind the right
 * to manage people (rules 3 and 4); this section adds no access rule of its own, checks no right, filters nothing after the answer and
 * counts nothing (decision 5). It draws what the Conduit sent, whole and in the order sent (`views/adminPeopleWords.ts`).
 *
 * Who may see it, and what it answers (the owner's ruling of 24 November 2026: "a non-viewer gets 404, the same as a missing thing"):
 *  - the Conduit refuses (any 4xx but a 401: a person without the right is 403, and the others are the same): the page of a path
 *    nothing serves, so that the section's existence is not told to a person who may not read it, and none of the Conduit's words, the
 *    right's name or a number is shown. The roles are not asked of a person refused, and nor is the side navigation;
 *  - the Conduit's 401 (the session has outlived the person's token): the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, or answering what the page cannot draw from: the people could not be read (a 502), with no
 *    table and no part of one (rule 2).
 *
 * It has no write: the Admin page answers a POST to it as a path nothing serves.
 */
import type { Request } from "express";

import { v1 } from "../conduit.js";
import { ADMIN_PEOPLE_WORDS, peopleView } from "../views/adminPeopleWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

/** What the section's own words are made of: the title and the words, and the view the template draws. */
function page(status: number, view: unknown, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  const context = { title: ADMIN_PEOPLE_WORDS.title, page: "admin-people", words: ADMIN_PEOPLE_WORDS, view, ...extra };
  return { kind: "page", status, template: "admin/people", context, frame };
}

const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });

async function peopleGet(_req: Request, access: Access): Promise<SectionOutcome> {
  if ("failed" in access) return unreadable(access.failed);
  const conduit = access.conduit;
  // The people first: the Conduit's refusal decides before anything else is asked.
  const people = await ask(conduit, v1("admin", "people"));
  if (people === undefined) return unreadable();
  if (people.status === 401) return ended();
  if (refused(people)) return { kind: "not-found" };
  if (people.status !== 200) return unreadable();
  const roles = await ask(conduit, v1("admin", "roles"));
  if (roles === undefined) return unreadable();
  if (roles.status === 401) return ended();
  if (refused(roles)) return { kind: "not-found" };
  const view = roles.status === 200 ? peopleView(people.json, roles.json) : undefined;
  if (view === undefined) return unreadable();
  return page(200, view, true);
}

export const people: AdminSection = {
  id: "people",
  label: "People and roles",
  group: "People",
  order: 1,
  right: "manage_people",
  get: peopleGet,
};
