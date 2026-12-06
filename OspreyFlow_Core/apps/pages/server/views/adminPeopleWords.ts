/**
 * The Admin People page's words and the view it is drawn from (slice AD3a; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `admin`;
 * scenario AP). Nothing here is a call or a right: a word, or a function from what the Conduit answered to the rows the template draws.
 *
 * What the page says of a right is the Help page's (`helpWords.ts`, which has the shared package's `roles.ts` bundled in): the name
 * of a right is imported and never written again here. A role is said by what the Conduit's own catalogue calls it
 * (`GET /v1/admin/roles`): a built-in role by its label, a custom role by its name. The identifier of a role or a right is never
 * drawn, and a grant the catalogue does not hold is said as an older grant, in those words and no others.
 *
 * The view keeps every person the Conduit sent, in the order it sent them: nothing here removes, cuts, sorts or counts (decision 5;
 * rule 3 stays with the Conduit and its adapters). The Filter and the name order (the 6 December prototype; the conductor's ruling of
 * 6 December, 11:07) are the Conduit's: the page sends the form's values (`filterQueryOf`) and draws what comes back. A list or a catalogue that is not the shape the page draws from is not a view
 * (`undefined`): a partial table is never drawn (rule 2). Plain words, British English.
 */
import { rightName } from "./helpWords.js";

export const ADMIN_PEOPLE_WORDS = {
  title: "Admin: People",
  lede: "The people the service lists, the roles each one holds and the state of each account. This page only shows them.",
  caption: "People and their roles",
  // The 6 December prototype's columns. It has "Last signed in" too, which no route answers yet.
  columns: ["Name", "Sign-in name", "Units", "Roles", "Clearance", "Status"],
  notSet: "Not set",
  sorted: "Sorted by name.",
  filter: "Filter",
  nameFilter: "Name or sign-in name",
  unitFilter: "Unit",
  anyUnit: "Any unit",
  roleFilter: "Role",
  anyRole: "Any role",
  statusFilter: "Status",
  anyStatus: "Any status",
  statuses: { active: "Active", invited: "Invited", disabled: "Disabled" },
  show: "Show",
  noneMatch: "No one matches these filters.",
  noRoles: "No roles",
  olderGrant: "Older grant",
  right: (name: string): string => `Right: ${name}`,
  enabled: "Active",
  disabled: "Disabled",
  invited: "Invited",
  organisation: "Signs in through the organisation",
  guest: "Guest: homed outside this organisation's Entra ID; signs in only while guest accounts are admitted",
  empty: "There are no people to list.",
  unreadable: "The people could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  help: "What each role and right lets a person do",
  back: "Back to Home",
} as const;

export interface PersonRow {
  /** The person's id, for the link to their page (slice AD3e1): only ever in an address, never in the page's text. */
  id: string;
  name: string;
  /** The prototype's columns: the sign-in name, the unit and the clearance, each said as "Not set" when the account holds none. */
  username: string;
  unit: string;
  clearance: string;
  roles: string[];
  state: string[];
}

export type PeopleView = { kind: "empty" } | { kind: "table"; rows: PersonRow[] };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";

/** `GET /v1/admin/roles`: the built-in roles' labels and the custom roles' names, by id; `undefined` when it is not a catalogue. */
export function catalogueOf(body: unknown): { builtIn: Map<string, string>; custom: Map<string, string> } | undefined {
  if (!isObject(body) || !Array.isArray(body["built_in"]) || !Array.isArray(body["custom"])) return undefined;
  const builtIn = new Map<string, string>();
  const custom = new Map<string, string>();
  for (const role of body["built_in"] as unknown[]) {
    if (!isObject(role) || !isText(role["id"]) || !isText(role["label"])) return undefined;
    builtIn.set(role["id"], role["label"]);
  }
  for (const role of body["custom"] as unknown[]) {
    if (!isObject(role) || !isText(role["id"]) || !isText(role["name"])) return undefined;
    custom.set(role["id"], role["name"]);
  }
  return { builtIn, custom };
}

/** One grant, in words: never its identifier. */
export function roleWords(role: string, catalogue: NonNullable<ReturnType<typeof catalogueOf>>): string {
  const built = catalogue.builtIn.get(role);
  if (built !== undefined) return built;
  if (role.startsWith("role:")) return catalogue.custom.get(role.substring("role:".length)) ?? ADMIN_PEOPLE_WORDS.olderGrant;
  if (role.startsWith("right:")) return ADMIN_PEOPLE_WORDS.right(rightName(role.substring("right:".length)));
  return ADMIN_PEOPLE_WORDS.olderGrant;
}

/** The status of an account in one word (the 6 December prototype; the Conduit's `status_of`, which the Status filter asks by):
 * Disabled whatever else, Invited while a password is to be set or they have not signed in yet, else Active; the organisation's sign-in
 * beside it and, for a guest (B2B) account, the mark that it signs in only while guest accounts are admitted (`PersonAccount.guest`,
 * ADR-148 Amendment 17). */
export function stateWords(enabled: boolean, mustSetPassword: boolean, organisationLinked: boolean, guest: boolean, signedIn = true): string[] {
  const first = !enabled ? ADMIN_PEOPLE_WORDS.disabled : mustSetPassword || !signedIn ? ADMIN_PEOPLE_WORDS.invited : ADMIN_PEOPLE_WORDS.enabled;
  const words = organisationLinked ? [first, ADMIN_PEOPLE_WORDS.organisation] : [first];
  return guest ? [...words, ADMIN_PEOPLE_WORDS.guest] : words;
}

/** What the page draws from the two answers, or `undefined` when either is not the shape the page draws from (said as a failure). */
export function peopleView(people: unknown, roles: unknown): PeopleView | undefined {
  const catalogue = catalogueOf(roles);
  if (catalogue === undefined || !Array.isArray(people)) return undefined;
  const rows: PersonRow[] = [];
  for (const person of people as unknown[]) {
    if (!isObject(person) || !isText(person["name"]) || !isText(person["username"]) || typeof person["enabled"] !== "boolean") return undefined;
    const held = person["roles"];
    if (!Array.isArray(held) || !(held as unknown[]).every(isText)) return undefined;
    const roleList = held as string[];
    rows.push({
      id: isText(person["id"]) ? person["id"] : "",
      name: person["name"].trim() === "" ? person["username"] : person["name"],
      username: person["username"],
      unit: isText(person["org_unit"]) && person["org_unit"] !== "" ? person["org_unit"] : ADMIN_PEOPLE_WORDS.notSet,
      clearance: isText(person["clearance"]) && person["clearance"] !== "" ? person["clearance"] : ADMIN_PEOPLE_WORDS.notSet,
      roles: roleList.length === 0 ? [ADMIN_PEOPLE_WORDS.noRoles] : roleList.map((role) => roleWords(role, catalogue)),
      state: stateWords(person["enabled"], person["must_set_password"] === true, person["organisation_linked"] === true, person["guest"] === true, person["signed_in"] !== false),
    });
  }
  return rows.length === 0 ? { kind: "empty" } : { kind: "table", rows };
}

/** The Filter's values as the browser sent them: each one string, trimmed, or empty; a value sent twice or as a structure is none of the
 * form's (`undefined`: the page of a path nothing serves). Nothing else the browser sent is read. */
export type PeopleFilter = { name: string; unit: string; role: string; status: string };
export function peopleFilterOf(query: Record<string, unknown>): PeopleFilter | undefined {
  const one = (key: string): string | undefined => {
    const value = query[key];
    return value === undefined ? "" : typeof value === "string" ? value.trim() : undefined;
  };
  const [name, unit, role, status] = [one("name"), one("unit"), one("role"), one("status")];
  if (name === undefined || unit === undefined || role === undefined || status === undefined) return undefined;
  return { name, unit, role, status };
}

/** A role's words back to the grant the Conduit holds (the select carries words, never an identifier): a built-in role by its label,
 * a custom role by its name as `role:<id>`; `undefined` when no role is called so. */
export function grantOfWords(words: string, catalogue: NonNullable<ReturnType<typeof catalogueOf>>): string | undefined {
  for (const [id, label] of catalogue.builtIn) if (label === words) return id;
  for (const [id, name] of catalogue.custom) if (name === words) return `role:${id}`;
  return undefined;
}

/** What the list asks the Conduit for: the Filter's values that are set, the role as its grant, and the name order. */
export function filterQueryOf(filter: PeopleFilter, grant: string): Record<string, string> {
  const query: Record<string, string> = {};
  if (filter.name !== "") query["name"] = filter.name;
  if (filter.unit !== "") query["unit"] = filter.unit;
  if (grant !== "") query["role"] = grant;
  if (filter.status !== "") query["status"] = filter.status;
  query["order"] = "name";
  return query;
}

type Choice = { value: string; text: string; chosen: boolean };

/** The Filter's choices, each select's first "Any", the one asked selected: the organisation's units (none when they cannot be read),
 * the roles in words (built-in, then custom), the three statuses. */
export function filterChoicesOf(filter: PeopleFilter, catalogue: NonNullable<ReturnType<typeof catalogueOf>>, units: string[] | undefined): { name: string; units: Choice[] | null; roles: Choice[]; statuses: Choice[] } {
  const W = ADMIN_PEOPLE_WORDS;
  const list = (any: string, chosen: string, values: [string, string][]): Choice[] => {
    const out: Choice[] = [{ value: "", text: any, chosen: chosen === "" }];
    for (const [value, text] of values) out.push({ value, text, chosen: value === chosen });
    return out;
  };
  const roleWordsList: [string, string][] = [];
  for (const label of catalogue.builtIn.values()) roleWordsList.push([label, label]);
  for (const name of catalogue.custom.values()) roleWordsList.push([name, name]);
  return {
    name: filter.name,
    // No Unit filter when the units cannot be read, or the organisation has none.
    units: units === undefined || units.length === 0 ? null : list(W.anyUnit, filter.unit, units.map((u) => [u, u])),
    roles: list(W.anyRole, filter.role, roleWordsList),
    statuses: list(W.anyStatus, filter.status, (["active", "invited", "disabled"] as const).map((k) => [k, W.statuses[k]])),
  };
}
