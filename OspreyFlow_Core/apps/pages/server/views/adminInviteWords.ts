/**
 * Inviting a person: the form's words and the view it is drawn from (slice AD3d; ADR-114 Amendment 5; ADR-145 Amendment 5 and decision 13;
 * scenario AP, rows AP12 to AP24). Nothing here is a call or a right. What may be offered is the shared package's rule, kept once
 * (`packages/glass-shared/src/admin/inviter.ts` and `roleOffer.ts`, the React screen's): clearances up to the inviter's own, the codes
 * they hold, and the roles whose administration rights they hold. An offer only: the Conduit refuses all the same (rule 3). A refusal
 * is said in the React screen's mapped words (`packages/glass-shared/src/admin/api.ts`), never the Conduit's own detail. The words of
 * the email banner and of the one-time code are the React screen's (`People.tsx`'s `Delivered`). Plain words, British English.
 */
import { ROLES, WITHHELD_RULE, givableCodes, givableLevels, withheldRights, withheldWords } from "@ospreyflow/glass-shared";

import { rightName } from "./helpWords.js";

export const ADMIN_INVITE_WORDS = {
  // R89: the unit is chosen from the organisation's list.
  unitsUnread: "The organisation's units could not be read just now, so a person cannot be invited.",
  unitHint: "A person sees the datasets and cases of the unit they're in. Units are the list in Admin › Organisation and units.",
  unitNotOnTheList: "Choose one of the organisation's units: that unit is not on the list.",
  title: "Admin: Invite a person",
  // The 6 December prototype's green button.
  link: "Invite people",
  lede: "They are signed in by an emailed link when this deployment has a mail server and you give an address; otherwise you are shown a one-time code to give them in person. Nobody can be given more than you hold.",
  youHold: (clearance: string, codes: readonly string[]): string =>
    `You hold ${clearance}, so you can give that clearance or lower, and ${codes.length ? `the handling codes ${codes.join(", ")}` : "no handling code"}.`,
  cannotGiveAny: (clearance: string): string =>
    `You hold ${clearance}, which is not one of this deployment's classifications, so you cannot give any clearance and nobody can be invited by you.`,
  username: "Sign-in name",
  usernameHint: "Lower-case letters, digits, dots, hyphens and underscores, starting with a letter or a digit.",
  firstName: "First name",
  lastName: "Last name",
  email: "Email (optional)",
  clearance: "Clearance",
  unit: "Unit",
  codes: "Handling codes they may receive",
  noCodes: "You hold no handling code to give.",
  roles: "Roles",
  withheldRule: WITHHELD_RULE,
  invite: "Invite",
  backToPeople: "Back to People and roles",
  errorTitle: "There is a problem",
  usernameMissing: "Enter a sign-in name.",
  usernameWrong: "Enter a sign-in name of 2 to 63 characters: lower-case letters, digits, dots, hyphens and underscores, starting with a letter or a digit.",
  emailWrong: "Enter an email address in the correct format, like name@example.org.",
  clearanceMissing: "Choose a clearance.",
  unitMissing: "Enter a unit.",
  nameTooLong: "Enter a name of at most 60 characters.",
  tooManyCodes: "Choose at most 16 handling codes.",
  tooManyRoles: "Choose fewer roles.",
  aboveClearance: (asked: string): string => `You cannot give a clearance above your own (${asked} asked).`,
  codesNotHeld: (codes: readonly string[]): string => `You cannot give a handling code you do not hold yourself (${codes.join(", ")}).`,
  beyondRights: (rights: readonly string[]): string => `You cannot give ${listed(rights.map(rightName))}: only someone who holds a right can give it.`,
  personExists: "That sign-in name or email address is already held.",
  notOffered: "Something in the form is not one this deployment offers. Check each answer and try again.",
  emailed: (to: string): string => `An email with a link to set a password went to ${to}. They choose their own password there.`,
  codeTitle: "Admin: A one-time code",
  giveCode: (who: string): string => `Give this one-time code to ${who} in person. It is shown once, here; at first sign-in they choose their own password.`,
  invitedUnread: "The invitation was made, but its answer could not be read. Check People and roles before inviting again.",
  meUnread: "Your own clearance and handling codes could not be read",
  schemeUnread: "This deployment's classifications and handling codes could not be read",
  schemeEmpty: "This deployment's handling scheme has no classification levels",
  rolesUnread: "The roles this deployment offers could not be read",
  rightsUnread: "Your own rights could not be read",
  notDone: "That could not be done just now. Nothing has changed. Try again in a few minutes.",
} as const;

function listed(words: readonly string[]): string {
  return words.length === 1 ? (words[0] as string) : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1] as string}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText);

/** `GET /v1/me`: the inviter's own clearance and codes, or `undefined`. */
export function inviterOf(body: unknown): { clearance: string; codes: string[] } | undefined {
  if (!isObject(body) || !isText(body["clearance"]) || !texts(body["receivable_handling_codes"])) return undefined;
  return { clearance: body["clearance"], codes: body["receivable_handling_codes"] };
}

/** `GET /v1/handling-scheme`: its classifications, lowest first, and its handling codes, or `undefined`. */
export function schemeOf(body: unknown): { levels: string[]; codes: string[] } | undefined {
  if (!isObject(body) || !texts(body["classification"]) || !isObject(body["handling_codes"])) return undefined;
  return { levels: body["classification"], codes: Object.keys(body["handling_codes"]) };
}

/** `GET /v1/admin/roles`, as the offer reads it: each built-in role's rights and each custom role's. A catalogue that does not name
 * every role the form offers, each with its rights, is not read in full (as the React screen's `namesEveryRoleOffered`). */
export function offerCatalogueOf(body: unknown): { builtIn: Record<string, string[]>; custom: { id: string; rights: string[] }[] } | undefined {
  if (!isObject(body) || !Array.isArray(body["built_in"]) || !Array.isArray(body["custom"])) return undefined;
  const builtIn: Record<string, string[]> = {};
  for (const role of body["built_in"] as unknown[]) {
    if (!isObject(role) || !isText(role["id"]) || !texts(role["rights"])) return undefined;
    builtIn[role["id"]] = role["rights"];
  }
  if (!ROLES.every((r) => (builtIn[r.id] ?? []).length > 0)) return undefined;
  const custom: { id: string; rights: string[] }[] = [];
  for (const role of body["custom"] as unknown[]) {
    if (!isObject(role) || !isText(role["id"]) || !texts(role["rights"])) return undefined;
    custom.push({ id: role["id"], rights: role["rights"] });
  }
  return { builtIn, custom };
}

/** `GET /v1/me/rights`: the giver's own rights, or `undefined`. */
export function rightsOfBody(body: unknown): string[] | undefined {
  return isObject(body) && texts(body["rights"]) ? body["rights"] : undefined;
}

export interface Answers {
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  clearance: string;
  org_unit: string;
  codes: string[];
  roles: string[];
}

export interface InviteFormView {
  youHold: string;
  levels: { value: string; checked: boolean }[];
  codes: { value: string; checked: boolean }[];
  roles: { value: string; label: string; checked: boolean; withheld: string | null }[];
  anyWithheld: boolean;
}

/** The form, drawn from the four reads and the answers kept: the offer is the shared rule's alone. */
export function inviteFormView(
  inviter: { clearance: string; codes: string[] },
  scheme: { levels: string[]; codes: string[] },
  catalogue: { builtIn: Record<string, string[]>; custom: { id: string; rights: string[] }[] },
  giver: readonly string[],
  kept: Answers | undefined,
): InviteFormView | undefined {
  const levels = givableLevels(scheme.levels, inviter);
  if (levels.length === 0) return undefined;
  const codes = givableCodes(scheme.codes, inviter);
  const ctx = { builtIn: catalogue.builtIn, custom: catalogue.custom, giver: new Set(giver) };
  const roles = ROLES.map((role) => {
    const withheld = withheldRights([role.id], [], ctx);
    return { value: role.id, label: role.label, checked: withheld.length === 0 && (kept?.roles.includes(role.id) ?? false), withheld: withheld.length ? withheldWords(role.label, withheld) : null };
  });
  return {
    youHold: ADMIN_INVITE_WORDS.youHold(inviter.clearance, codes),
    levels: levels.map((value) => ({ value, checked: kept?.clearance === value })),
    codes: codes.map((value) => ({ value, checked: kept?.codes.includes(value) ?? false })),
    roles,
    anyWithheld: roles.some((r) => r.withheld !== null),
  };
}

export type FieldError = { field: keyof Answers | "form"; words: string };

/** A refusal of the invite, in the React screen's words, on its field; `undefined` when it is not one the form says. */
export function refusalOf(status: number, body: unknown): FieldError[] | undefined {
  const top = isObject(body) ? body : {};
  const detail = top["detail"];
  if (status === 403 && isObject(detail)) {
    if (detail["error"] === "above_your_clearance" && isText(detail["clearance"])) return [{ field: "clearance", words: ADMIN_INVITE_WORDS.aboveClearance(detail["clearance"]) }];
    if (detail["error"] === "handling_code_you_do_not_hold" && texts(detail["codes"])) return [{ field: "codes", words: ADMIN_INVITE_WORDS.codesNotHeld(detail["codes"]) }];
    return undefined;
  }
  if (status === 409 && isObject(detail) && detail["error"] === "beyond_your_rights" && texts(detail["rights"])) return [{ field: "roles", words: ADMIN_INVITE_WORDS.beyondRights(detail["rights"]) }];
  if (status === 409 && top["error"] === "person_exists") return [{ field: "username", words: ADMIN_INVITE_WORDS.personExists }];
  if (status === 422 && top["error"] === "not_allowed") return [{ field: "form", words: ADMIN_INVITE_WORDS.notOffered }];
  // R89: a unit not on the organisation's list (`_unit_on_the_list`), said at the unit.
  if (status === 422 && isObject(detail) && detail["error"] === "unit_not_on_the_list") return [{ field: "org_unit", words: ADMIN_INVITE_WORDS.unitNotOnTheList }];
  if (status === 422 && Array.isArray(detail)) {
    const found: FieldError[] = [];
    for (const item of detail as unknown[]) {
      const where = isObject(item) && Array.isArray(item["loc"]) ? item["loc"][1] : undefined;
      if (where === "username") found.push({ field: "username", words: ADMIN_INVITE_WORDS.usernameWrong });
      else if (where === "email") found.push({ field: "email", words: ADMIN_INVITE_WORDS.emailWrong });
      else if (where === "clearance") found.push({ field: "clearance", words: ADMIN_INVITE_WORDS.clearanceMissing });
      else if (where === "org_unit") found.push({ field: "org_unit", words: ADMIN_INVITE_WORDS.unitMissing });
      else if (where === "first_name") found.push({ field: "first_name", words: ADMIN_INVITE_WORDS.nameTooLong });
      else if (where === "last_name") found.push({ field: "last_name", words: ADMIN_INVITE_WORDS.nameTooLong });
      else if (where === "receivable_handling_codes") found.push({ field: "codes", words: ADMIN_INVITE_WORDS.tooManyCodes });
      else if (where === "roles") found.push({ field: "roles", words: ADMIN_INVITE_WORDS.tooManyRoles });
      else found.push({ field: "form", words: ADMIN_INVITE_WORDS.notOffered });
    }
    return found.length ? found : undefined;
  }
  return undefined;
}

/** `SignInDelivery`: how the person signs in next, or `undefined` when the answer is not one. The code is read here and drawn once. */
export function deliveryOf(body: unknown): { who: string; email: string | null; code: string | null } | undefined {
  if (!isObject(body) || !isObject(body["person"])) return undefined;
  const person = body["person"];
  if (!isText(person["username"])) return undefined;
  const who = isText(person["name"]) && person["name"].trim() !== "" ? person["name"] : person["username"];
  if (body["delivery"] === "email") return { who, email: isText(person["email"]) ? person["email"] : null, code: null };
  if (body["delivery"] === "one_time_code" && isText(body["one_time_code"]) && body["one_time_code"] !== "") return { who, email: null, code: body["one_time_code"] };
  return undefined;
}

/** What could not be read for the form, in the React screen's sentences; none when all four were read. */
export function unreadSentences(inviter: unknown, scheme: { levels: string[] } | undefined, catalogue: unknown, giver: unknown): string[] {
  const said: (string | null)[] = [
    inviter === undefined ? ADMIN_INVITE_WORDS.meUnread : null,
    scheme === undefined ? ADMIN_INVITE_WORDS.schemeUnread : scheme.levels.length === 0 ? ADMIN_INVITE_WORDS.schemeEmpty : null,
    catalogue === undefined ? ADMIN_INVITE_WORDS.rolesUnread : null,
    giver === undefined ? ADMIN_INVITE_WORDS.rightsUnread : null,
  ];
  return said.filter((w): w is string => w !== null);
}

/** A field of the form as a list: each box ticked, once. */
export function ticked(body: Record<string, unknown>, name: string): string[] {
  const value = body[name];
  const list = typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  return [...new Set(list)];
}

/** What the route requires and the person left empty: refused on the page, and nothing is sent. */
export function missingAnswers(kept: Answers): FieldError[] {
  const found: (FieldError | null)[] = [
    kept.username === "" ? { field: "username" as const, words: ADMIN_INVITE_WORDS.usernameMissing } : null,
    kept.clearance === "" ? { field: "clearance" as const, words: ADMIN_INVITE_WORDS.clearanceMissing } : null,
    kept.org_unit === "" ? { field: "org_unit" as const, words: ADMIN_INVITE_WORDS.unitMissing } : null,
  ];
  return found.filter((e): e is FieldError => e !== null);
}
