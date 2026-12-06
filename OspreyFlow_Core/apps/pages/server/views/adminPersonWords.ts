/**
 * A person's page on Admin › People: its words and the views it is drawn from (slice AD3e1; ADR-145 Amendment 5; ADR-114 Amendment 5;
 * ADR-148 Amendment 15; scenario AP, rows AP25 to AP37). Nothing here is a call or a right. The page is drawn from the list's own row
 * for the person (`GET /v1/admin/people`): choosing one row of a list the reader may wholly read is not a filter on access (decision
 * 5). What the forms offer is the shared rule's (`packages/glass-shared/src/admin/roleOffer.ts` and `inviter.ts`), the React screen's,
 * decided over what the person holds now; a box already ticked is always offered, since unticking gives nothing. The other grants (single
 * rights, older roles) are kept as they are by every save. A refusal is said in the page's own words, never the Conduit's code or a
 * right's identifier. Plain words, British English.
 */
import { ROLES, SUPER_USER, givableCodes, givableLevels, withheldRights, withheldWords } from "@ospreyflow/glass-shared";

import { ADMIN_INVITE_WORDS } from "./adminInviteWords.js";
import type { Answers, FieldError } from "./adminInviteWords.js";
import { catalogueOf, roleWords, stateWords } from "./adminPeopleWords.js";

export const ADMIN_PERSON_WORDS = {
  title: (name: string): string => `Admin: ${name}`,
  signInName: (username: string): string => `Sign-in name: ${username}`,
  clearanceNow: (clearance: string | null): string => `Clearance: ${clearance ?? "none"}`,
  unitNow: (unit: string | null): string => `Unit: ${unit ?? "none"}`,
  roles: "Roles",
  roleFor: (label: string, name: string): string => `${label} for ${name}`,
  otherGrants: "Other grants (single rights, older roles) are kept as they are.",
  // 0.7.5 batch 5 (slice A7): the preset is a GOV.UK checkbox group of its own.
  presetLegend: "A preset",
  // 0.7.5 batch 5 (slice A12; AD3e1 point 3): the identity store's refusals of a save, in words.
  storeSetsThese: "This deployment's sign-in does not let these be set here: the organisation's identity service holds them.",
  storeHoldsAccount: "The organisation's identity service holds this account: change it there.",
  presetFor: (name: string): string => `Super user for ${name} (Analyst, Data Engineer and Rule author together)`,
  presetLabel: "the Super user preset",
  saveRoles: "Save roles",
  access: "Access",
  clearance: "Clearance",
  unit: "Unit",
  unitHint: "A person sees the datasets and cases of the unit they're in. Units are the list in Admin › Organisation and units.",
  unitOffList: (unit: string): string => `Their unit, "${unit}", is not on the organisation's list, so they can open nothing: choose one.`,
  // R90's "What <name> can reach", in place of any list of cases (the prototype's words).
  reachHeading: (name: string): string => `What ${name} can reach`,
  reachUnit: "Unit",
  reachNotOnList: (unit: string): string => `${unit} (not on the organisation's list: they open nothing)`,
  reachNoUnit: "None",
  reachDatasets: "The unit's datasets",
  reachNoDatasets: "None",
  reachCases: "Cases on them",
  reachWorks: "Works every case of the unit, as their role allows",
  reachReads: "Reads every case of the unit: its views and reports, changing nothing",
  reachNone: "None: their roles open no case",
  reachClearance: "Clearance",
  reachCodes: "Handling codes",
  reachNoCodes: "None",
  reachSays: "Within these, their clearance and handling codes decide, item by item, what they see.",
  reachUnread: "What this person can reach could not be read just now.",
  // The access pages review S2: the route's 404 is a person of another unit (or of none on the list) to this administrator.
  reachNotYours: (name: string): string => `${name} is not of your unit, so what they can reach is not shown here.`,
  codes: "Handling codes they may receive",
  noCodes: "You hold no handling code to give.",
  saveAccess: "Save access",
  saved: "Saved.",
  errorTitle: "There is a problem",
  presetShort: "The Super user preset gives Analyst, Data Engineer and Rule author together: tick all three, or untick the preset.",
  locksOut: "This would leave nobody able to manage people: keep Manage people with at least one enabled person who has signed in.",
  leadLeavesTeam: "They lead or cover a team whose role this would take away: hand the lead over, or end the cover, first.",
  serviceAccount: "A service account is never a team member.",
  clearanceMissing: ADMIN_INVITE_WORDS.clearanceMissing,
  unitMissing: ADMIN_INVITE_WORDS.unitMissing,
  backToPeople: "Back to People and roles",
  notDone: ADMIN_INVITE_WORDS.notDone,
  unreadable: "This person's page could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText);
const ID = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,254}$/;

/** A person's id as the query or the form gives it: one plain value, or `undefined`. */
export function personIdOf(value: unknown): string | undefined {
  return typeof value === "string" && ID.test(value) ? value : undefined;
}

export interface Person {
  id: string;
  name: string;
  username: string;
  enabled: boolean;
  roles: string[];
  clearance: string | null;
  org_unit: string | null;
  codes: string[];
  state: string[];
  /** An account OspreyFlow itself uses (slice AD3e2: never removed here). */
  system_account: boolean;
}

/** The list's row for `id`, read strictly: `null` when the list holds no such person, `undefined` when the list is not a list. */
export function personOf(list: unknown, id: string): Person | null | undefined {
  if (!Array.isArray(list)) return undefined;
  for (const p of list as unknown[]) {
    if (!isObject(p) || !isText(p["id"]) || !isText(p["username"]) || !isText(p["name"]) || typeof p["enabled"] !== "boolean" || !texts(p["roles"])) return undefined;
    if (p["id"] !== id) continue;
    return {
      id,
      name: p["name"].trim() === "" ? p["username"] : p["name"],
      username: p["username"],
      enabled: p["enabled"],
      roles: p["roles"],
      clearance: isText(p["clearance"]) ? p["clearance"] : null,
      org_unit: isText(p["org_unit"]) ? p["org_unit"] : null,
      codes: texts(p["receivable_handling_codes"]) ? p["receivable_handling_codes"] : [],
      state: stateWords(p["enabled"], p["must_set_password"] === true, p["organisation_linked"] === true, p["guest"] === true),
      system_account: p["system_account"] === true,
    };
  }
  return null;
}

type Offer = {
  inviter: { clearance: string; codes: string[] };
  scheme: { levels: string[]; codes: string[] };
  catalogue: { builtIn: Record<string, string[]>; custom: { id: string; rights: string[] }[] };
  giver: string[];
};

/** The roles the form offers, by id, in its order: the built-in roles, then each custom role. */
export function offeredRoles(rolesBody: unknown): { id: string; label: string }[] | undefined {
  const names = catalogueOf(rolesBody);
  if (names === undefined) return undefined;
  return [...ROLES, ...[...names.custom].map(([id, name]) => ({ id: `role:${id}`, label: name }))];
}

export interface RolesView {
  boxes: { value: string; label: string; checked: boolean; withheld: string | null }[];
  others: string[];
  preset: { label: string; checked: boolean; withheld: string | null };
}

/** The roles form for `person`, over what they hold now; `ticked` keeps a refused post's answers. */
export function rolesView(person: Person, rolesBody: unknown, offer: Offer, ticked: string[] | undefined, presetKept = false): RolesView | undefined {
  const offered = offeredRoles(rolesBody);
  const names = catalogueOf(rolesBody);
  if (offered === undefined || names === undefined) return undefined;
  const ids = new Set(offered.map((r) => r.id));
  const held = person.roles;
  const others = held.filter((r) => !ids.has(r));
  const ctx = { builtIn: offer.catalogue.builtIn, custom: offer.catalogue.custom, giver: new Set(offer.giver) };
  const chosen = ticked ?? held.filter((r) => ids.has(r));
  const boxes = offered.map((role) => {
    const withheld = held.includes(role.id) ? [] : withheldRights([...held, role.id], held, ctx);
    return { value: role.id, label: ADMIN_PERSON_WORDS.roleFor(role.label, person.name), checked: chosen.includes(role.id), withheld: withheld.length ? withheldWords(role.label, withheld) : null };
  });
  const presetWithheld = withheldRights([...chosen.filter((r) => !ROLES.some((b) => b.id === r)), ...SUPER_USER, ...others], held, ctx);
  return {
    boxes,
    others: others.map((r) => roleWords(r, names)),
    preset: {
      label: ADMIN_PERSON_WORDS.presetFor(person.name),
      checked: presetKept,
      withheld: presetWithheld.length ? withheldWords(ADMIN_PERSON_WORDS.presetLabel, presetWithheld) : null,
    },
  };
}

/** The roles a save sends: the boxes ticked, in the form's order, then the other grants kept as they are; `undefined` for a role the
 * form does not offer (a post the page did not draw). */
export function rolesToSend(person: Person, rolesBody: unknown, ticked: string[]): string[] | undefined {
  const offered = offeredRoles(rolesBody);
  if (offered === undefined) return undefined;
  const ids = new Set(offered.map((r) => r.id));
  if (!ticked.every((r) => ids.has(r))) return undefined;
  return [...offered.filter((r) => ticked.includes(r.id)).map((r) => r.id), ...person.roles.filter((r) => !ids.has(r))];
}

/** The preset ticked with one of its three roles left out: refused on the page. */
export function presetShort(preset: boolean, ticked: string[]): boolean {
  return preset && !SUPER_USER.every((r) => ticked.includes(r));
}

export type AccessField = "clearance" | "org_unit" | "handling_codes";

export interface AccessView {
  fields: AccessField[];
  levels: { value: string; checked: boolean }[];
  unit: string;
  codes: { value: string; checked: boolean }[];
}

/** The fields the access form draws: all three on Keycloak; on Entra ID only those the deployment sets (none: no form). */
export function accessFieldsOf(signIn: unknown): AccessField[] | undefined {
  if (!isObject(signIn) || (signIn["kind"] !== "keycloak" && signIn["kind"] !== "entra")) return undefined;
  if (signIn["kind"] === "keycloak") return ["clearance", "org_unit", "handling_codes"];
  const sets = texts(signIn["administrator_sets"]) ? signIn["administrator_sets"] : [];
  return (["clearance", "org_unit", "handling_codes"] as const).filter((f) => sets.includes(f));
}

export function accessView(person: Person, offer: Offer, fields: AccessField[], kept: Partial<Answers> | undefined): AccessView | undefined {
  if (fields.length === 0) return undefined;
  const levels = givableLevels(offer.scheme.levels, offer.inviter);
  const codes = givableCodes(offer.scheme.codes, offer.inviter);
  const clearance = kept?.clearance ?? person.clearance ?? "";
  const chosenCodes = kept?.codes ?? person.codes;
  return {
    fields,
    levels: levels.map((value) => ({ value, checked: value === clearance })),
    unit: kept?.org_unit ?? person.org_unit ?? "",
    codes: codes.map((value) => ({ value, checked: chosenCodes.includes(value) })),
  };
}

/** The unit's radios (R89: a unit is chosen from the organisation's list, never typed): one for each unit `GET /v1/admin/units` lists,
 * in its order, the one held (or chosen again) checked; `undefined` when the answer is not the route's. */
export function unitChoicesOf(body: unknown, held: string): { value: string; text: string; checked: boolean }[] | undefined {
  if (typeof body !== "object" || body === null || !Array.isArray((body as Record<string, unknown>)["units"])) return undefined;
  const out: { value: string; text: string; checked: boolean }[] = [];
  for (const row of (body as { units: unknown[] }).units) {
    const name = typeof row === "object" && row !== null ? (row as Record<string, unknown>)["name"] : undefined;
    if (typeof name !== "string") return undefined;
    out.push({ value: name, text: name, checked: name === held });
  }
  return out;
}

/** `GET /v1/admin/people/{id}/reach`, read strictly, as the summary's rows; `undefined` when it is not the route's answer. */
export function reachRowsOf(body: unknown): { key: string; value: string }[] | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const r = body as Record<string, unknown>;
  const datasets = r["datasets"];
  const codes = r["handling_codes"];
  if (!(r["unit"] === null || isText(r["unit"])) || typeof r["unit_on_the_list"] !== "boolean" || !Array.isArray(datasets) || !Array.isArray(codes)) return undefined;
  if (!(datasets as unknown[]).every((d) => typeof d === "object" && d !== null && isText((d as Record<string, unknown>)["name"]))) return undefined;
  if (!(codes as unknown[]).every(isText) || !(r["clearance"] === null || isText(r["clearance"]))) return undefined;
  const cases = r["cases"] === "works" ? W.reachWorks : r["cases"] === "reads" ? W.reachReads : r["cases"] === "none" ? W.reachNone : undefined;
  if (cases === undefined) return undefined;
  const unit = r["unit"] as string | null;
  const names = (datasets as { name: string }[]).map((d) => d.name);
  return [
    { key: W.reachUnit, value: unit === null ? W.reachNoUnit : r["unit_on_the_list"] ? unit : W.reachNotOnList(unit) },
    { key: W.reachDatasets, value: names.length > 0 ? names.join(", ") : W.reachNoDatasets },
    { key: W.reachCases, value: cases },
    { key: W.reachClearance, value: (r["clearance"] as string | null) ?? W.reachNoCodes },
    { key: W.reachCodes, value: (codes as string[]).length > 0 ? (codes as string[]).join(", ") : W.reachNoCodes },
  ];
}

/** The access a save sends: on Keycloak all three; on Entra ID only the fields the deployment sets. */
export function accessToSend(fields: AccessField[], answers: { clearance: string; org_unit: string; codes: string[] }): Record<string, unknown> {
  return {
    ...(fields.includes("clearance") ? { clearance: answers.clearance } : {}),
    ...(fields.includes("org_unit") ? { org_unit: answers.org_unit } : {}),
    ...(fields.includes("handling_codes") ? { receivable_handling_codes: answers.codes } : {}),
  };
}

/** What Keycloak requires together, and the person left empty: refused on the page, and nothing is sent. */
export function accessMissing(fields: AccessField[], answers: { clearance: string; org_unit: string }): FieldError[] {
  const found: (FieldError | null)[] = [
    fields.includes("clearance") && answers.clearance === "" ? { field: "clearance", words: ADMIN_PERSON_WORDS.clearanceMissing } : null,
    fields.includes("org_unit") && answers.org_unit === "" ? { field: "org_unit", words: ADMIN_PERSON_WORDS.unitMissing } : null,
  ];
  return found.filter((e): e is FieldError => e !== null);
}

/** A refusal of a roles or access save, in the page's words, on its field; `undefined` when it is not one the form says. */
export function personRefusalOf(status: number, body: unknown): FieldError[] | undefined {
  const top = isObject(body) ? body : {};
  const detail = top["detail"];
  // R89: a unit not on the organisation's list, said at the unit.
  if (status === 422 && isObject(detail) && detail["error"] === "unit_not_on_the_list") return [{ field: "org_unit", words: ADMIN_INVITE_WORDS.unitNotOnTheList }];
  if (status === 409 && isObject(detail)) {
    if (detail["error"] === "beyond_your_rights" && texts(detail["rights"])) return [{ field: "roles", words: ADMIN_INVITE_WORDS.beyondRights(detail["rights"]) }];
    if (detail["error"] === "locks_out_administrators") return [{ field: "roles", words: ADMIN_PERSON_WORDS.locksOut }];
    if (detail["error"] === "lead_leaves_team") return [{ field: "roles", words: ADMIN_PERSON_WORDS.leadLeavesTeam }];
    if (detail["error"] === "service_account") return [{ field: "roles", words: ADMIN_PERSON_WORDS.serviceAccount }];
    // 0.7.5 batch 5 (slice A12; AD3e1 point 3): the identity store's own refusals (`entra_people.py`), said, never the 404 page.
    if (detail["error"] === "entra_holds_accounts") return [{ field: "form", words: ADMIN_PERSON_WORDS.storeHoldsAccount }];
    return undefined;
  }
  if (status === 403 && isObject(detail) && detail["error"] === "setter_cannot_set") return [{ field: "form", words: ADMIN_PERSON_WORDS.storeSetsThese }];
  if (status === 403 && isObject(detail)) {
    if (detail["error"] === "above_your_clearance" && isText(detail["clearance"])) return [{ field: "clearance", words: ADMIN_INVITE_WORDS.aboveClearance(detail["clearance"]) }];
    if (detail["error"] === "handling_code_you_do_not_hold" && texts(detail["codes"])) return [{ field: "codes", words: ADMIN_INVITE_WORDS.codesNotHeld(detail["codes"]) }];
    return undefined;
  }
  if (status === 422) return [{ field: "form", words: ADMIN_INVITE_WORDS.notOffered }];
  return undefined;
}

const W = ADMIN_PERSON_WORDS;
