/**
 * Admin › Roles, its words and strict readers (slice AD3f1; ADR-145 decision 7 and Amendment 5; ADR-112 Amendment 4; scenario AR): the
 * built-in roles and the *Super user* preset, copied and never edited; the custom roles, made, copied and edited by form; and each
 * custom role's versions. The words are the React Roles screen's (`apps/workspace/src/admin/sections/Roles.tsx`) where it has them; a
 * right is said by its name (`rightName`, the Help page's words), never its id. Who changed a role is read and never drawn: it is
 * Admin › Audit's (the drafts' convention 3).
 *
 * Slice AD3f2 adds a custom role's own page and its team (ADR-112 Amendment 5 decisions 3 to 5): made a team with a name and a mailbox,
 * its lead named or handed over, its cover set until a day or ended. A member is said by their name, else "A member without a name",
 * never by their id (rule 7), which travels in a radio's value only.
 */
import { ADMINISTRATION_RIGHTS, ROLES, groupsFor, rightName, rightSays } from "@ospreyflow/glass-shared";
import { placeNamesOnThePages } from "./adminWords.js";

export const ADMIN_ROLES_WORDS = {
  title: "Admin: Roles and rights",
  intro:
    "A role is a set of rights: what a person may do, never what they may see. Built-in roles are copied, never edited. No role both proposes and approves the same kind of decision, and you cannot give an administration right you do not hold.",
  builtIn: "Built-in roles",
  custom: "Custom roles",
  builtInColumns: ["Role", "Rights", "Copy"],
  customColumns: ["Role", "Version", "Rights", "Held by", "Change"],
  noCustom: "No custom roles yet.",
  newRole: "New role",
  preset: (gives: string[]): string => `A preset: gives ${gives.join(", ")} together`,
  copyLink: (label: string): string => `Copy ${label} into a new role`,
  editLink: (name: string): string => `Edit ${name}`,
  versionsLink: (name: string): string => `Versions of ${name}`,
  version: (n: number): string => `v${n}`,
  holders: (n: number): string => `${n} ${n === 1 ? "person" : "people"}`,
  copyName: (label: string): string => `${label} (copy)`,
  editTitle: (name: string): string => `Admin: Edit ${name}`,
  newTitle: "Admin: New role",
  versionsTitle: (name: string): string => `Admin: Versions of ${name}`,
  roleName: "Role name",
  rights: "Rights",
  save: "Save",
  cancel: "Cancel",
  saved: (name: string, version: number): string => `${name} saved as v${version}.`,
  cannotGive: (right: string): string => `You cannot give ${right} here: you do not hold it.`,
  cannotChange: (right: string): string => `You cannot change this role: it gives ${right}, which you do not hold.`,
  versionColumns: ["Version", "Name", "Rights", "Date"],
  backToRoles: "Back to Roles",
  errorTitle: "There is a problem",
  nameMissing: "Enter a role name",
  nameLong: "Role name must be 60 characters or fewer",
  unreadable: "The roles could not be read just now. Try again in a few minutes.",
  rightsUnread: "Your own rights could not be read just now, so the form is not drawn. Try again in a few minutes.",
  notDone: "That could not be done just now. Nothing was changed. Try again in a few minutes.",
  // Teams (slice AD3f2): the React screen's words.
  teamLink: (name: string): string => `Team for ${name}`,
  roleTitle: (name: string): string => `Admin: ${name}`,
  roleSays: (version: string, holders: string): string => `${version}, held by ${holders}.`,
  team: "Team",
  teamSays: "A team is this role's holders. It can hold a level in a case and own a dataset; its mailbox is a contact, never a sign-in.",
  teamName: "Team name",
  teamMailbox: "Team mailbox",
  makeTeam: "Make a team",
  saveTeam: "Save team",
  madeTeam: "Made a team.",
  teamSaved: "Team saved.",
  notATeam: "This role is not a team yet. Make it one to name its lead and its cover.",
  teamNow: (lead: string, cover: { who: string; until: string } | null, acting: string): string =>
    `Lead: ${lead}${cover ? `; covering until ${cover.until}: ${cover.who}` : ""}. Acting today: ${acting}.`,
  nobody: "nobody",
  noName: "A member without a name",
  noMembers: "Nobody holds this role yet, so there is nobody to name its lead or cover.",
  lead: "Lead",
  nameLead: "Name",
  handOver: "Hand over",
  leadSaved: "Lead saved.",
  cover: "Cover",
  lastDay: "Last day",
  lastDayHint: "The last day the cover acts, for example 31 12 2026. After it the lead acts again.",
  day: "Day",
  month: "Month",
  year: "Year",
  saveCover: "Save cover",
  endCover: "End cover",
  coverSaved: "Cover saved.",
  coverEnded: "Cover ended.",
  nameMissingTeam: "Enter a team name",
  nameLongTeam: "Team name must be 80 characters or fewer",
  mailboxWrong: "Enter the team mailbox as an email address, like team@example.org",
  leadMissing: "Choose the member to lead the team",
  coverMissing: "Choose the member to cover",
  dateWrong: "Enter the cover's last day as a real date, its day, month and year",
} as const;

/** `TeamInput.mailbox`'s own pattern (`EMAIL_PATTERN`, `packages/schemas/admin.py`). */
export const MAILBOX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface Team {
  displayName: string;
  mailbox: string;
  lead: string | null;
  cover: string | null;
  coverUntil: string | null;
  actingLead: string | null;
  members: { id: string; name: string | null }[];
}

/** A `Team`, read strictly, or `undefined`. */
function teamOf(t: unknown): Team | null | undefined {
  if (t === null || t === undefined) return null;
  if (!isObject(t) || typeof t["display_name"] !== "string" || typeof t["mailbox"] !== "string" || !Array.isArray(t["members"])) return undefined;
  const opt = (v: unknown): string | null | undefined => (v === null || v === undefined ? null : typeof v === "string" ? v : undefined);
  const lead = opt(t["lead"]);
  const cover = opt(t["cover"]);
  const coverUntil = opt(t["cover_until"]);
  const actingLead = opt(t["acting_lead"]);
  if (lead === undefined || cover === undefined || coverUntil === undefined || actingLead === undefined) return undefined;
  const members: { id: string; name: string | null }[] = [];
  for (const m of t["members"]) {
    if (!isObject(m) || typeof m["id"] !== "string") return undefined;
    const name = opt(m["name"]);
    if (name === undefined) return undefined;
    members.push({ id: m["id"], name });
  }
  return { displayName: t["display_name"], mailbox: t["mailbox"], lead, cover, coverUntil, actingLead, members };
}

/** A member's name in words: their name, else "A member without a name"; never their id. */
export const memberName = (members: Team["members"], id: string | null): string => {
  if (id === null) return ADMIN_ROLES_WORDS.nobody;
  const name = members.find((m) => m.id === id)?.name;
  return name && name.trim() !== "" ? name : ADMIN_ROLES_WORDS.noName;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** An ISO day as GOV.UK writes a date ("31 December 2026"); what was sent, unchanged, if it is not one. */
export const dayWords = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}` : iso;
};

/** `until-day`, `until-month` and `until-year` as an ISO date, or `undefined` when they are not a real date (the brief's question 1 (a)). */
export function dateOf(day: string, month: string, year: string): string | undefined {
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return undefined;
  const [d, m, y] = [Number(day), Number(month), Number(year)];
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return undefined;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");

export interface BuiltIn {
  id: string;
  label: string;
  rights: string[];
  gives: string[];
}
export interface Custom {
  id: string;
  name: string;
  version: number;
  rights: string[];
  holders: number;
  /** Slice AD3f2: the role's team, or `null` when it is not one. */
  team: Team | null;
}
export interface Catalogue {
  builtIn: BuiltIn[];
  custom: Custom[];
}

/** `RolesCatalogue`, read strictly, or `undefined`. `changed_by` and `changed_at` are not kept. */
export function catalogueOf(body: unknown): Catalogue | undefined {
  if (!isObject(body) || !Array.isArray(body["built_in"]) || !Array.isArray(body["custom"])) return undefined;
  const builtIn: BuiltIn[] = [];
  for (const r of body["built_in"]) {
    if (!isObject(r) || typeof r["id"] !== "string" || typeof r["label"] !== "string" || !strings(r["rights"])) return undefined;
    const gives = r["gives"] ?? [];
    if (!strings(gives)) return undefined;
    builtIn.push({ id: r["id"], label: r["label"], rights: r["rights"], gives });
  }
  const custom: Custom[] = [];
  for (const r of body["custom"]) {
    if (!isObject(r) || typeof r["id"] !== "string" || typeof r["name"] !== "string" || !Number.isInteger(r["version"]) || !strings(r["rights"])) return undefined;
    const holders = r["holders"] ?? 0;
    if (!Number.isInteger(holders)) return undefined;
    const team = teamOf(r["team"]);
    if (team === undefined) return undefined;
    custom.push({ id: r["id"], name: r["name"], version: r["version"] as number, rights: r["rights"], holders: holders as number, team });
  }
  return { builtIn, custom };
}

/** A saved `CustomRole`'s name and version, or `undefined`. */
export function savedOf(body: unknown): { name: string; version: number } | undefined {
  return isObject(body) && typeof body["name"] === "string" && Number.isInteger(body["version"]) ? { name: body["name"], version: body["version"] as number } : undefined;
}

export interface Version {
  version: number;
  name: string;
  rights: string[];
  at: string;
}

/** `list[CustomRoleVersion]`, read strictly and put in order of version, or `undefined`. `changed_by` is not kept. */
export function versionsOf(body: unknown): Version[] | undefined {
  if (!Array.isArray(body) || body.length === 0) return undefined;
  const out: Version[] = [];
  for (const v of body) {
    if (!isObject(v) || !Number.isInteger(v["version"]) || typeof v["name"] !== "string" || !strings(v["rights"]) || typeof v["changed_at"] !== "string") return undefined;
    out.push({ version: v["version"] as number, name: v["name"], rights: v["rights"], at: v["changed_at"] });
  }
  return out.sort((a, b) => a.version - b.version);
}

/** A right, or a list of them, in words. */
export const rightsInWords = (rights: readonly string[]): string => rights.map(rightName).join(", ");

/** A built-in role's id in words, for the preset's sentence: the role's own label. */
export const roleLabel = (id: string): string => ROLES.find((r) => r.id === id)?.label ?? rightName(id);

const ADMINISTRATION = new Set<string>(ADMINISTRATION_RIGHTS);

/** The giver's rule (`custom_roles.giver_may_give`): an administration right only by a holder of it, every other right freely. */
export const mayGive = (right: string, giver: ReadonlySet<string>): boolean => !ADMINISTRATION.has(right) || giver.has(right);

/** The 409 a role write is refused with (`_role_refused`: `{"detail": {"error", "message", …}}`), in its words with a capital and a full
 * stop, or `undefined` for any other answer. Only the words are drawn, never the code. */
export function roleRefusalWords(status: number, body: unknown): string | undefined {
  if (status !== 409 || !isObject(body) || !isObject(body["detail"])) return undefined;
  const message = body["detail"]["message"];
  if (typeof message !== "string" || message.trim() === "") return undefined;
  const words = message.trim();
  return `${words[0]?.toUpperCase() ?? ""}${words.slice(1)}${/[.!?]$/.test(words) ? "" : "."}`;
}

export interface Box {
  value: string;
  label: string;
  says: string;
  checked: boolean;
  /** The sentence when the giver cannot give it (drawn disabled), else `null`. */
  withheld: string | null;
}

/** The form's fieldsets: every right the built-in roles give, grouped by place, ticked from `chosen`, a right the giver cannot give
 * drawn disabled with its sentence. */
export function formGroups(catalogue: Catalogue, chosen: readonly string[], giver: ReadonlySet<string>): { label: string; boxes: Box[] }[] {
  const all = [...new Set(catalogue.builtIn.flatMap((r) => r.rights))].sort();
  return groupsFor(all).map((g) => ({
    // 0.7.5 batch 5: the group's place said by its task name (REQ-050).
    label: placeNamesOnThePages(g.label),
    boxes: g.rights.map((right) => {
      const may = mayGive(right, giver);
      return { value: right, label: rightName(right), says: rightSays(right), checked: may && chosen.includes(right), withheld: may ? null : ADMIN_ROLES_WORDS.cannotGive(rightName(right)) };
    }),
  }));
}
