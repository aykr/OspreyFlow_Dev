/**
 * The account page's words and its strict reader of `GET /v1/me` (slice SI1; scenario SG). The page's own words are here; a built-in
 * role is said by the Help page's label (`ROLE_WORDS`, `packages/glass-shared/src/help/roles.ts`), never by its id, and a custom role
 * (`role:<id>`) as "A custom role" (question 2 (a): its name is behind `manage_people`, and no read is widened for it). The person's
 * id, their identity provider's subject, is read and never drawn (question 1 (a)).
 */
import { ROLE_WORDS } from "@ospreyflow/glass-shared";

export const ACCOUNT_PATH = "/account";

export const ACCOUNT_WORDS = {
  title: "Your account",
  link: "Your account",
  name: "Name",
  clearance: "Clearance",
  unit: "Unit",
  codes: "Handling codes you may receive",
  noCodes: "None",
  roles: "Roles",
  noRoles: "None",
  customRole: "A custom role",
  otherRole: "A role this page does not name",
  unreadable: { title: "Your account's details could not be read", message: "Your account's details could not be read. Try again in a few minutes." },
  ended: { title: "Your session has ended", message: "Your session has ended, or your access could not be checked. Sign in again." },
  // 0.7.5 batch 5 (slice B2; REQ-043): what an administrator changes, and how to ask: the deployment's own help with accounts
  // (`welcome.account_help`) when it names one, otherwise whom to ask.
  changeHeading: "Changing your account",
  setByAdministrator: "Your clearance, unit, handling codes and roles are set by an administrator.",
  askWith: "To ask for a change:",
  askWithout: "To ask for a change, ask the person who looks after accounts on this service.",
  helpLink: "Help with your account",
  whatRolesDo: "What each role lets you do",
} as const;

/** `MeResponse` (`packages/schemas/rights.py`): every field of the model, each of its type, or `undefined`. */
export interface Me {
  id: string;
  clearance: string;
  org_unit: string;
  roles: string[];
  receivable_handling_codes: string[];
}

const isText = (value: unknown): value is string => typeof value === "string";
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);

export function readMe(body: unknown): Me | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const { id, clearance, org_unit, roles, receivable_handling_codes } = body as Record<string, unknown>;
  if (!isText(id) || !isText(clearance) || clearance === "" || !isText(org_unit) || !isTexts(roles) || !isTexts(receivable_handling_codes)) return undefined;
  return { id, clearance, org_unit, roles, receivable_handling_codes };
}

/** A role as the page says it: the Help page's label for a built-in role, "A custom role" for `role:<id>`, never an id. */
export function roleSaid(role: string): string {
  if (role.startsWith("role:")) return ACCOUNT_WORDS.customRole;
  return ROLE_WORDS[role]?.name ?? ACCOUNT_WORDS.otherRole;
}

export interface AccountView {
  rows: { key: string; value: string }[];
}

export function accountView(displayName: string, me: Me): AccountView {
  const roles = me.roles.map(roleSaid);
  return {
    rows: [
      { key: ACCOUNT_WORDS.name, value: displayName },
      { key: ACCOUNT_WORDS.clearance, value: me.clearance },
      ...(me.org_unit === "" ? [] : [{ key: ACCOUNT_WORDS.unit, value: me.org_unit }]),
      { key: ACCOUNT_WORDS.codes, value: me.receivable_handling_codes.length === 0 ? ACCOUNT_WORDS.noCodes : me.receivable_handling_codes.join(", ") },
      { key: ACCOUNT_WORDS.roles, value: roles.length === 0 ? ACCOUNT_WORDS.noRoles : roles.join(", ") },
    ],
  };
}
