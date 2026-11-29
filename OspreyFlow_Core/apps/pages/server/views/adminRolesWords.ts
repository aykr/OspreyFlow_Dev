/**
 * Admin › Roles, its words and strict readers (slice AD3f1; ADR-145 decision 7 and Amendment 5; ADR-112 Amendment 4; scenario AR): the
 * built-in roles and the *Super user* preset, copied and never edited; the custom roles, made, copied and edited by form; and each
 * custom role's versions. The words are the React Roles screen's (`apps/workspace/src/admin/sections/Roles.tsx`) where it has them; a
 * right is said by its name (`rightName`, the Help page's words), never its id. Who changed a role is read and never drawn: it is
 * Admin › Audit's (the drafts' convention 3).
 */
import { ADMINISTRATION_RIGHTS, ROLES, groupsFor, rightName, rightSays } from "@ospreyflow/glass-shared";

export const ADMIN_ROLES_WORDS = {
  title: "Admin: Roles",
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
} as const;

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
    custom.push({ id: r["id"], name: r["name"], version: r["version"] as number, rights: r["rights"], holders: holders as number });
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
    label: g.label,
    boxes: g.rights.map((right) => {
      const may = mayGive(right, giver);
      return { value: right, label: rightName(right), says: rightSays(right), checked: may && chosen.includes(right), withheld: may ? null : ADMIN_ROLES_WORDS.cannotGive(rightName(right)) };
    }),
  }));
}
