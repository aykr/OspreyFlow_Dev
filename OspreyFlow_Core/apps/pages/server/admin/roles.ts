/**
 * Admin › Roles, a section of the Admin page (slice AD3f1; ADR-145 decision 7 and Amendment 5; ADR-112 Amendment 4; ADR-152 decisions
 * 5, 6 and 12; FUNCTIONS row `admin`; scenario AR):
 *
 *   GET   /admin?section=roles                          the built-in roles and the preset, and the custom roles
 *   GET   /admin?section=roles&role=new[&copy=<id>]     the form for a new role, or a copy of a built-in or custom one
 *   GET   /admin?section=roles&role=<id>&edit=1         the form for a custom role's next version
 *   GET   /admin?section=roles&role=<id>&versions=1     a custom role's versions, in order
 *   GET   /admin?section=roles&role=<id>                a custom role's own page: its rights and its team (slice AD3f2)
 *   POST  /admin?section=roles                          action=save: one `POST /v1/admin/roles` or `PUT /v1/admin/roles/{id}`;
 *                                                       action=team, lead, cover or end-cover (slice AD3f2): one `PUT` each
 *
 * It reads as the person, through the same door a script's call takes (`conduit.ts`). The Conduit authorises every read and write
 * behind the right to manage people (rules 3 and 4): this section checks no right itself. Its own read decides first (the catalogue,
 * or a role's versions): a refusal is the page of a path nothing serves and nothing more is asked; only then the frame's.
 *
 * The form draws every right the built-in roles give, grouped by the places they work in (`groupsFor`, moved to glass-shared), each by
 * its name and its sentence. A right the giver could not give (`giver_may_give`: an administration right they do not hold) is drawn
 * disabled with its sentence, read from `GET /v1/me/rights` (an offer: the Conduit's `role_refusal` refuses all the same, and a post
 * by hand is said in its words). A custom role that already gives such a right is not offered for editing at all (the brief's
 * question 3 (a)): the Conduit checks every right in the body, not only new ones, so the page says so rather than let the refusal
 * be met by surprise. The post builds `CustomRoleInput` field by field: exactly `{"name", "rights"}`. A save is a `303` back to the
 * roles, which say "{name} saved as v{n}." once; a refusal is the form again, the answers kept, the Conduit's words in an error summary.
 *
 * Who changed a role or a version is read and never drawn (the drafts' convention 3): Admin › Audit says it.
 *
 * Teams (slice AD3f2; ADR-112 Amendment 5 decisions 3 to 5). A custom role's own page draws three plain forms from the catalogue's own
 * `team`: *Make a team* or *Save team* (one `PUT /v1/admin/roles/{id}/team`, exactly `{"display_name", "mailbox"}`, the mailbox checked
 * on the page against `TeamInput`'s pattern first); the lead, a radio list of the members by name (one `PUT /v1/admin/teams/{id}/lead`,
 * exactly `{"lead"}`); and the cover, a member other than the lead and a GOV.UK date input checked as a real date on the page (one
 * `PUT …/cover`, exactly `{"cover", "until"}`), or *End cover* (exactly `{"cover": null}`). Each post reads the catalogue first, as the
 * person: a reader it refuses, a role it does not hold, or a lead or cover for a role that is no team, is the page of a path nothing
 * serves and nothing is written. A member is said by name, never by id; the id travels in a radio's value only. Then a `303` back to
 * the role's page, which says once what was saved; a refusal is that page again, the Conduit's words in its error summary.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ticked } from "../views/adminInviteWords.js";
import {
  ADMIN_ROLES_WORDS,
  MAILBOX,
  catalogueOf,
  dateOf,
  dayWords,
  memberName,
  formGroups,
  mayGive,
  rightsInWords,
  roleLabel,
  roleRefusalWords,
  savedOf,
  versionsOf,
} from "../views/adminRolesWords.js";
import type { Catalogue, Custom } from "../views/adminRolesWords.js";
import { refusalWords } from "../views/studioWords.js";
import { utcStampOf } from "@ospreyflow/glass-shared";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** That a role was saved, and as which version: said once, by the roles' next view (slice AD3f1). Words only. */
    rolesSaid?: string;
    /** What a role's page saved, said once by that role's page (slice AD3f2). Words and the role's id only. */
    roleSaid?: { id: string; words: string };
  }
}

const ROLES_HREF = "/admin?section=roles";
const roleHref = (id: string): string => `${ROLES_HREF}&role=${encodeURIComponent(id)}`;
/** A role's id as the query and the form carry it: what the store makes, and never "new". */
const ROLE_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** `CustomRoleInput.name`: 1 to 60 characters. */
const NAME_MAX = 60;
const QUERY_KEYS = new Set(["section", "role", "copy", "edit", "versions"]);

function page(status: number, title: string, view: Record<string, unknown>, frame: boolean, rights?: readonly string[]): SectionOutcome {
  const context = { title, page: "admin-roles", words: ADMIN_ROLES_WORDS, view, action: ROLES_HREF, rolesHref: ROLES_HREF };
  return { kind: "page", status, template: "admin/roles", context, frame, ...(rights === undefined ? {} : { rights }) };
}
const unreadable = (status = 502): SectionOutcome => page(status, ADMIN_ROLES_WORDS.title, { kind: "message", words: ADMIN_ROLES_WORDS.unreadable }, false);
const notDone = (status = 502): SectionOutcome => page(status, ADMIN_ROLES_WORDS.title, { kind: "message", words: ADMIN_ROLES_WORDS.notDone }, false);
const ended = (body?: unknown): SectionOutcome => page(401, ADMIN_ROLES_WORDS.title, { kind: "message", words: refusalWords(401, body, "") }, false);
const stops = (r: unknown): r is SectionOutcome => typeof r === "object" && r !== null && "kind" in r && typeof (r as { kind: unknown }).kind === "string" && !Array.isArray(r);

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** `GET /v1/admin/roles`, as the person: the catalogue, or the outcome that stops the page. */
async function catalogueFor(conduit: Conduit): Promise<SectionOutcome | { catalogue: Catalogue }> {
  const reply = await ask(conduit, v1("admin", "roles"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended(reply.json);
  if (refused(reply)) return { kind: "not-found" };
  const catalogue = reply.status === 200 ? catalogueOf(reply.json) : undefined;
  return catalogue === undefined ? unreadable() : { catalogue };
}

/** `GET /v1/me/rights`: the giver's own rights (the rule's input, and the side navigation's), or the outcome that stops the form. */
async function giverFor(conduit: Conduit): Promise<SectionOutcome | { giver: string[] }> {
  const reply = await ask(conduit, v1("me", "rights"));
  if (reply?.status === 401) return ended(reply.json);
  if (reply !== undefined && refused(reply)) return { kind: "not-found" };
  const rights = reply?.status === 200 ? (reply.json as { rights?: unknown } | null)?.rights : undefined;
  if (!Array.isArray(rights) || !rights.every((r): r is string => typeof r === "string")) {
    return page(502, ADMIN_ROLES_WORDS.title, { kind: "message", words: ADMIN_ROLES_WORDS.rightsUnread }, false);
  }
  return { giver: rights };
}

const listed = (names: string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] as string}`);

// ------------------------------------------------------------------------------------------------ the catalogue

function catalogueView(req: Request, catalogue: Catalogue): SectionOutcome {
  const said = req.session.rolesSaid;
  if (said !== undefined) delete req.session.rolesSaid;
  const copyHref = (id: string): string => `${ROLES_HREF}&role=new&copy=${encodeURIComponent(id)}`;
  const view = {
    kind: "catalogue",
    said: said ?? null,
    newHref: `${ROLES_HREF}&role=new`,
    builtIn: catalogue.builtIn.map((r) => ({
      label: r.label,
      preset: r.gives.length > 0 ? ADMIN_ROLES_WORDS.preset(r.gives.map(roleLabel)) : null,
      rights: rightsInWords(r.rights),
      copy: { href: copyHref(r.id), words: ADMIN_ROLES_WORDS.copyLink(r.label) },
    })),
    custom: catalogue.custom.map((r) => ({
      name: r.name,
      version: ADMIN_ROLES_WORDS.version(r.version),
      rights: rightsInWords(r.rights),
      holders: ADMIN_ROLES_WORDS.holders(r.holders),
      links: [
        { href: `${ROLES_HREF}&role=${encodeURIComponent(r.id)}&edit=1`, words: ADMIN_ROLES_WORDS.editLink(r.name) },
        { href: copyHref(r.id), words: ADMIN_ROLES_WORDS.copyLink(r.name) },
        { href: `${ROLES_HREF}&role=${encodeURIComponent(r.id)}&versions=1`, words: ADMIN_ROLES_WORDS.versionsLink(r.name) },
        { href: roleHref(r.id), words: ADMIN_ROLES_WORDS.teamLink(r.name) },
      ],
    })),
  };
  return page(200, ADMIN_ROLES_WORDS.title, view, true);
}

// ------------------------------------------------------------------------------------------------ the form

interface Kept {
  name: string;
  rights: string[];
}

function formPage(status: number, catalogue: Catalogue, giver: string[], role: { id: string; name: string } | null, kept: Kept, errors: { field: string; words: string }[]): SectionOutcome {
  const held = new Set(giver);
  const view = {
    kind: "form",
    role: role?.id ?? null,
    name: kept.name,
    groups: formGroups(catalogue, kept.rights, held),
    errors,
    errorOn: Object.fromEntries(errors.map((e) => [e.field, e.words])),
  };
  return page(status, role ? ADMIN_ROLES_WORDS.editTitle(role.name) : ADMIN_ROLES_WORDS.newTitle, view, true, giver);
}

/** The rights of a custom role the giver could not give: the brief's question 3 (a), said in place of the form. */
const beyond = (rights: readonly string[], giver: readonly string[]): string[] => rights.filter((r) => !mayGive(r, new Set(giver)));

async function formGet(conduit: Conduit, roleId: string | null, copy: string | undefined): Promise<SectionOutcome> {
  const read = await catalogueFor(conduit);
  if (stops(read)) return read;
  const { catalogue } = read;
  let start: Kept = { name: "", rights: [] };
  let role: { id: string; name: string } | null = null;
  if (roleId !== null) {
    const found = catalogue.custom.find((r) => r.id === roleId);
    if (!found) return { kind: "not-found" };
    role = { id: found.id, name: found.name };
    start = { name: found.name, rights: found.rights };
  } else if (copy !== undefined) {
    const built = catalogue.builtIn.find((r) => r.id === copy);
    const custom = catalogue.custom.find((r) => r.id === copy);
    if (built) start = { name: ADMIN_ROLES_WORDS.copyName(built.label), rights: built.rights };
    else if (custom) start = { name: ADMIN_ROLES_WORDS.copyName(custom.name), rights: custom.rights };
    else return { kind: "not-found" };
  }
  const giverRead = await giverFor(conduit);
  if (stops(giverRead)) return giverRead;
  if (role !== null) {
    const cannot = beyond(start.rights, giverRead.giver);
    if (cannot.length > 0) {
      return page(200, ADMIN_ROLES_WORDS.editTitle(role.name), { kind: "cannot", words: ADMIN_ROLES_WORDS.cannotChange(listed(cannot.map((r) => rightsInWords([r])))) }, true, giverRead.giver);
    }
  }
  return formPage(200, catalogue, giverRead.giver, role, start, []);
}

async function savePost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const roleField = body["role"];
  if (roleField !== undefined && (typeof roleField !== "string" || !ROLE_ID.test(roleField) || roleField === "new")) return { kind: "not-found" };
  const roleId = typeof roleField === "string" ? roleField : null;
  // The catalogue first, as the person: a reader the Conduit refuses is the page of a path nothing serves, and nothing is written.
  const read = await catalogueFor(conduit);
  if (stops(read)) return read.kind === "page" ? notDone() : read;
  const { catalogue } = read;
  const found = roleId === null ? undefined : catalogue.custom.find((r) => r.id === roleId);
  if (roleId !== null && !found) return { kind: "not-found" };
  const role = found ? { id: found.id, name: found.name } : null;
  const kept: Kept = { name: typeof body["name"] === "string" ? body["name"].trim() : "", rights: ticked(body, "rights") };
  const again = async (status: number, errors: { field: string; words: string }[]): Promise<SectionOutcome> => {
    const giverRead = await giverFor(conduit);
    return stops(giverRead) ? giverRead : formPage(status, catalogue, giverRead.giver, role, kept, errors);
  };
  // What the model requires of the name, asked here first: refused on the page, and nothing is sent.
  if (kept.name === "") return again(422, [{ field: "name", words: ADMIN_ROLES_WORDS.nameMissing }]);
  if (kept.name.length > NAME_MAX) return again(422, [{ field: "name", words: ADMIN_ROLES_WORDS.nameLong }]);
  // `CustomRoleInput`, exactly: the name and the rights, and nothing else of the form.
  const json = { name: kept.name, rights: kept.rights };
  const reply = await write(conduit, role ? { method: "PUT", path: v1("admin", "roles", role.id), json } : { method: "POST", path: v1("admin", "roles"), json });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if ((role === null && reply.status === 201) || (role !== null && reply.status === 200)) {
    const saved = savedOf(reply.json);
    if (saved === undefined) return notDone();
    req.session.rolesSaid = ADMIN_ROLES_WORDS.saved(saved.name, saved.version);
    return { kind: "see-other", location: ROLES_HREF };
  }
  const words = roleRefusalWords(reply.status, reply.json);
  if (words !== undefined) return again(409, [{ field: "form", words }]);
  return notDone();
}

// ------------------------------------------------------------------------------------------------ the versions

async function versionsGet(conduit: Conduit, roleId: string): Promise<SectionOutcome> {
  // The versions' own read decides: a refusal, or a role the store does not hold (404 `no_such_role`), is the page of a path nothing serves.
  const reply = await ask(conduit, v1("admin", "roles", roleId, "versions"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended(reply.json);
  if (refused(reply)) return { kind: "not-found" };
  const versions = reply.status === 200 ? versionsOf(reply.json) : undefined;
  if (versions === undefined) return unreadable();
  const name = versions[versions.length - 1]?.name ?? "";
  const rows = versions.map((v) => ({ version: ADMIN_ROLES_WORDS.version(v.version), name: v.name, rights: rightsInWords(v.rights), at: utcStampOf(v.at) }));
  return page(200, ADMIN_ROLES_WORDS.versionsTitle(name), { kind: "versions", name, rows }, true);
}

// ------------------------------------------------------------------------------------------------ a role's page and its team (slice AD3f2)

type Errors = { field: string; words: string }[];
interface TeamKept {
  displayName?: string;
  mailbox?: string;
  lead?: string;
  cover?: string;
  day?: string;
  month?: string;
  year?: string;
}

function rolePage(req: Request, status: number, role: Custom, kept: TeamKept, errors: Errors): SectionOutcome {
  let said: string | null = null;
  if (req.session.roleSaid?.id === role.id) {
    said = req.session.roleSaid.words;
    delete req.session.roleSaid;
  }
  const team = role.team;
  const until = team?.coverUntil ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(team.coverUntil) : null;
  const members = (team?.members ?? []).map((m) => ({ id: m.id, name: memberName(team?.members ?? [], m.id) }));
  const view = {
    kind: "role",
    said,
    id: role.id,
    says: ADMIN_ROLES_WORDS.roleSays(ADMIN_ROLES_WORDS.version(role.version), ADMIN_ROLES_WORDS.holders(role.holders)),
    rights: rightsInWords(role.rights),
    editHref: `${roleHref(role.id)}&edit=1`,
    versionsHref: `${roleHref(role.id)}&versions=1`,
    editWords: ADMIN_ROLES_WORDS.editLink(role.name),
    versionsWords: ADMIN_ROLES_WORDS.versionsLink(role.name),
    teamForm: { displayName: kept.displayName ?? team?.displayName ?? role.name, mailbox: kept.mailbox ?? team?.mailbox ?? "", button: team ? ADMIN_ROLES_WORDS.saveTeam : ADMIN_ROLES_WORDS.makeTeam },
    team: team
      ? {
          now: ADMIN_ROLES_WORDS.teamNow(
            memberName(team.members, team.lead),
            team.cover && team.coverUntil ? { who: memberName(team.members, team.cover), until: dayWords(team.coverUntil) } : null,
            memberName(team.members, team.actingLead),
          ),
          leads: members.map((m) => ({ ...m, checked: (kept.lead ?? team.lead) === m.id })),
          leadButton: team.lead ? ADMIN_ROLES_WORDS.handOver : ADMIN_ROLES_WORDS.nameLead,
          covers: members.filter((m) => m.id !== team.lead).map((m) => ({ ...m, checked: (kept.cover ?? team.cover) === m.id })),
          until: { day: kept.day ?? (until ? String(Number(until[3])) : ""), month: kept.month ?? (until ? String(Number(until[2])) : ""), year: kept.year ?? (until?.[1] ?? "") },
          covering: team.cover !== null,
        }
      : null,
    errors,
    errorOn: Object.fromEntries(errors.map((e) => [e.field, e.words])),
  };
  return page(status, ADMIN_ROLES_WORDS.roleTitle(role.name), view, true);
}

async function roleGet(req: Request, conduit: Conduit, id: string): Promise<SectionOutcome> {
  const read = await catalogueFor(conduit);
  if (stops(read)) return read;
  const role = read.catalogue.custom.find((r) => r.id === id);
  return role ? rolePage(req, 200, role, {}, []) : { kind: "not-found" };
}

const field = (body: Record<string, unknown>, name: string): string => (typeof body[name] === "string" ? (body[name] as string).trim() : "");

async function teamPost(req: Request, conduit: Conduit, body: Record<string, unknown>, action: "team" | "lead" | "cover" | "end-cover"): Promise<SectionOutcome> {
  const roleField = body["role"];
  if (typeof roleField !== "string" || !ROLE_ID.test(roleField) || roleField === "new") return { kind: "not-found" };
  // The catalogue first, as the person: a refusal, a role it does not hold, or a team part of a role that is no team, writes nothing.
  const read = await catalogueFor(conduit);
  if (stops(read)) return read.kind === "page" ? notDone() : read;
  const role = read.catalogue.custom.find((r) => r.id === roleField);
  if (!role || (action !== "team" && role.team === null)) return { kind: "not-found" };
  let kept: TeamKept = {};
  let call: Call;
  let done: string;
  if (action === "team") {
    kept = { displayName: field(body, "display_name"), mailbox: field(body, "mailbox") };
    const errors: Errors = [];
    if (kept.displayName === "") errors.push({ field: "display_name", words: ADMIN_ROLES_WORDS.nameMissingTeam });
    else if ((kept.displayName ?? "").length > 80) errors.push({ field: "display_name", words: ADMIN_ROLES_WORDS.nameLongTeam });
    if (!MAILBOX.test(kept.mailbox ?? "") || (kept.mailbox ?? "").length > 254) errors.push({ field: "mailbox", words: ADMIN_ROLES_WORDS.mailboxWrong });
    if (errors.length > 0) return rolePage(req, 422, role, kept, errors);
    // `TeamInput`, exactly.
    call = { method: "PUT", path: v1("admin", "roles", role.id, "team"), json: { display_name: kept.displayName, mailbox: kept.mailbox } };
    done = role.team ? ADMIN_ROLES_WORDS.teamSaved : ADMIN_ROLES_WORDS.madeTeam;
  } else if (action === "lead") {
    kept = { lead: field(body, "lead") };
    if (kept.lead === "" || (kept.lead ?? "").length > 200) return rolePage(req, 422, role, kept, [{ field: "lead", words: ADMIN_ROLES_WORDS.leadMissing }]);
    call = { method: "PUT", path: v1("admin", "teams", role.id, "lead"), json: { lead: kept.lead } };
    done = ADMIN_ROLES_WORDS.leadSaved;
  } else if (action === "cover") {
    kept = { cover: field(body, "cover"), day: field(body, "until-day"), month: field(body, "until-month"), year: field(body, "until-year") };
    const errors: Errors = [];
    if (kept.cover === "" || (kept.cover ?? "").length > 200) errors.push({ field: "cover", words: ADMIN_ROLES_WORDS.coverMissing });
    const until = dateOf(kept.day ?? "", kept.month ?? "", kept.year ?? "");
    if (until === undefined) errors.push({ field: "until", words: ADMIN_ROLES_WORDS.dateWrong });
    if (errors.length > 0) return rolePage(req, 422, role, kept, errors);
    call = { method: "PUT", path: v1("admin", "teams", role.id, "cover"), json: { cover: kept.cover, until } };
    done = ADMIN_ROLES_WORDS.coverSaved;
  } else {
    call = { method: "PUT", path: v1("admin", "teams", role.id, "cover"), json: { cover: null } };
    done = ADMIN_ROLES_WORDS.coverEnded;
  }
  const reply = await write(conduit, call);
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    req.session.roleSaid = { id: role.id, words: done };
    return { kind: "see-other", location: roleHref(role.id) };
  }
  const words = roleRefusalWords(reply.status, reply.json);
  if (words !== undefined) return rolePage(req, 409, role, kept, [{ field: "form", words }]);
  return notDone();
}

// ------------------------------------------------------------------------------------------------ the section

async function rolesGet(req: Request, access: Access): Promise<SectionOutcome> {
  const keys = Object.keys(req.query);
  if (keys.some((k) => !QUERY_KEYS.has(k)) || keys.some((k) => typeof req.query[k] !== "string")) return { kind: "not-found" };
  const role = req.query["role"] as string | undefined;
  const copy = req.query["copy"] as string | undefined;
  const edit = req.query["edit"] as string | undefined;
  const versions = req.query["versions"] as string | undefined;
  if (role === undefined && (copy !== undefined || edit !== undefined || versions !== undefined)) return { kind: "not-found" };
  if (role !== undefined && role !== "new" && !ROLE_ID.test(role)) return { kind: "not-found" };
  if (copy !== undefined && (role !== "new" || !ROLE_ID.test(copy))) return { kind: "not-found" };
  if (role === "new" && (edit !== undefined || versions !== undefined)) return { kind: "not-found" };
  if (role !== undefined && role !== "new" && ((edit !== undefined && versions !== undefined) || (edit !== undefined && edit !== "1") || (versions !== undefined && versions !== "1"))) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  if (role === "new") return formGet(access.conduit, null, copy);
  if (role !== undefined && edit === "1") return formGet(access.conduit, role, undefined);
  if (role !== undefined && versions === "1") return versionsGet(access.conduit, role);
  if (role !== undefined) return roleGet(req, access.conduit, role);
  const read = await catalogueFor(access.conduit);
  return stops(read) ? read : catalogueView(req, read.catalogue);
}

async function rolesPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = (typeof req.body === "object" && req.body !== null ? req.body : {}) as Record<string, unknown>;
  const action = body["action"];
  if (action !== "save" && action !== "team" && action !== "lead" && action !== "cover" && action !== "end-cover") return { kind: "not-found" };
  if ("failed" in access) return notDone(access.failed);
  return action === "save" ? savePost(req, access.conduit, body) : teamPost(req, access.conduit, body, action);
}

export const roles: AdminSection = {
  id: "roles",
  label: "Roles and rights",
  group: "People and access",
  order: 2,
  right: "manage_people",
  get: rolesGet,
  post: rolesPost,
};
