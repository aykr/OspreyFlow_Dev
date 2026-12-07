/**
 * The words of R125's **Who can work on this dataset** (the prototype's `loaddata`, its `rights` screen), and the plain logic from
 * `GET /v1/datasets/{id}/access`'s answer to them. Access is by unit and role: no person is named or counted, by the route or here.
 */

export const DATASET_ACCESS_WORDS = {
  title: "Load data · Who can work on this dataset",
  heading: "Who can work on this dataset",
  lede: "Access is by unit and role, never one person at a time.",
  keys: { unit: "Unit", load: "Load and change it", cases: "Work cases on it", reports: "Read its reports" },
  noRole: "No built-in role",
  customRoles: "A role an administrator has made may open it too: Admin › Roles says what each role may do.",
  admin: "An administrator changes units and roles in Admin.",
  unreadable: "Who can work on this dataset could not be read just now. Try again in a few minutes.",
  refusedWhat: "Seeing who can work on this dataset",
} as const;

/** The built-in roles by their names on screen; a role this page does not know is said as the Conduit names it. */
const ROLE_NAMES: Record<string, string> = {
  analyst: "Analyst",
  data_engineer: "Data engineer",
  reports_viewer: "Reports viewer",
  "osprey-admin": "Administrator",
  rule_author: "Rule author",
};
export const roleName = (role: string): string => ROLE_NAMES[role] ?? role;

export type Work = "load" | "cases" | "reports";
export interface AccessRead {
  unit: string;
  roles: { role: string; works: Work[] }[];
}

/** `GET …/access`'s answer read whole, or `undefined` (rule 2): a part the page cannot read is never drawn as none. */
export function readAccess(json: unknown): AccessRead | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const { unit, roles } = json as { unit?: unknown; roles?: unknown };
  if (typeof unit !== "string" || !Array.isArray(roles)) return undefined;
  const read: AccessRead["roles"] = [];
  for (const r of roles) {
    const { role, works } = (r ?? {}) as { role?: unknown; works?: unknown };
    if (typeof role !== "string" || !Array.isArray(works) || works.some((w) => w !== "load" && w !== "cases" && w !== "reports")) return undefined;
    read.push({ role, works: works as Work[] });
  }
  return { unit, roles: read };
}

/** "Every Analyst, Data engineer or Reports viewer in the unit": the roles that do `work`, in the Conduit's order. */
export function whoDoes(access: AccessRead, work: Work): string {
  const names = access.roles.filter((r) => r.works.includes(work)).map((r) => roleName(r.role));
  if (names.length === 0) return DATASET_ACCESS_WORDS.noRole;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return `Every ${list} in the unit`;
}
