/**
 * Admin › System, a section of the Admin page (slice AD3n; ADR-110 Amendment 1; ADR-135 decision 5; ADR-145 Amendment 4 decision 7;
 * ADR-152 decisions 5 and 12; FUNCTIONS row `admin`; scenario SY; the owner's O-A6 (a)):
 *
 *   GET   /admin?section=system                       each component asked now, the models, the engines, the version, the setting
 *   POST  /admin?section=system  action=owners         PUT /v1/admin/settings/dataset-owners, then a 303 and a banner said once
 *
 * It reads as the person: `GET /v1/admin/system` first, then `GET /v1/admin/settings/dataset-owners`, both behind the right to
 * administer the system; the Conduit decides (rules 3 and 4), and a refusal of either is the page of a path nothing serves, with nothing
 * more asked. A 401 is the session's; a failure or a body the page cannot draw is "could not be read" (502), with no part of the
 * section (rule 2). *Ask again* is a link to the same address: every view asks the components again. A component's own failure text
 * is never shown (O-A6 (a)). The write is one call built here (the form is never passed on), a value not of the three refused on the
 * page with nothing sent.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_SYSTEM_WORDS, OWNER_CHOICES, ownerSettingOf, systemView } from "../views/adminSystemWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What a System write did: said once, by the section's next view (slice AD3n). Words only. */
    systemSaid?: string;
  }
}

const SECTION_HREF = "/admin?section=system";

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  const context = { title: ADMIN_SYSTEM_WORDS.title, page: "admin-system", words: ADMIN_SYSTEM_WORDS, choices: OWNER_CHOICES, view, sectionHref: SECTION_HREF, ...extra };
  return { kind: "page", status, template: "admin/system", context, frame };
}
const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });
const message = (status: number, words: string): SectionOutcome => page(status, { kind: "message", words }, false);

function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  if (reply.status !== 200) return unreadable();
  return reply;
}
const stops = (r: SectionOutcome | Reply): r is SectionOutcome => "kind" in r;

async function systemGet(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const health = judged(await ask(access.conduit, v1("admin", "system")));
  if (stops(health)) return health;
  const setting = judged(await ask(access.conduit, v1("admin", "settings", "dataset-owners")));
  if (stops(setting)) return setting;
  const view = systemView(health.json);
  const owners = ownerSettingOf(setting.json);
  if (view === undefined || owners === undefined) return unreadable();
  const said = req.session.systemSaid;
  if (said !== undefined) delete req.session.systemSaid;
  return page(200, { kind: "system", ...view, owners, said }, true);
}

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function systemPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = req.body as Record<string, unknown> | undefined;
  if (body?.["action"] !== "owners") return { kind: "not-found" };
  const value = body["owners_may_be"];
  const choice = OWNER_CHOICES.find((o) => o.value === value);
  if (choice === undefined) return page(422, { kind: "owners-error" }, false, { errorTitle: true });
  if ("failed" in access) return message(access.failed, ADMIN_SYSTEM_WORDS.notDone);
  const reply = await write(access.conduit, { method: "PUT", path: v1("admin", "settings", "dataset-owners"), json: { owners_may_be: choice.value } });
  if (reply === undefined) return message(502, ADMIN_SYSTEM_WORDS.notDone);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  // The Conduit's own refusal of the value is said in the same words as the page's (the brief: "A 422 in words").
  if (reply.status === 422) return page(422, { kind: "owners-error" }, false, { errorTitle: true });
  if (reply.status !== 200) return message(502, ADMIN_SYSTEM_WORDS.notDone);
  const saved = OWNER_CHOICES.find((o) => o.value === ownerSettingOf(reply.json)) ?? choice;
  req.session.systemSaid = ADMIN_SYSTEM_WORDS.ownersSaved(saved.label);
  return { kind: "see-other", location: SECTION_HREF };
}

export const system: AdminSection = {
  id: "system",
  label: "System",
  group: "Running the service",
  order: 0,
  right: "administer_system",
  get: systemGet,
  post: systemPost,
};
