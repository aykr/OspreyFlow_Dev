/**
 * Admin › Dashboard identities, its words and strict readers (slice AD3g; ADR-111 decision 7 and Amendment 2; ADR-148 Amendment 10;
 * scenario DI): the report sync's identities, registered and removed. The words are the React Dashboards screen's
 * (`apps/workspace/src/admin/sections/Dashboards.tsx`) where it has them; how fresh a dashboard's figures are and the Entra ID words are
 * glass-shared's (`admin/dashboardWords.ts`, moved out of that screen); the refusals are glass-shared's admin client's own
 * (`packages/glass-shared/src/admin/api.ts`, `failure`).
 *
 * **A dashboard's secret is shown once** (the owner's ruling A-O-A9 (a), as A-O-A1 (a)): on the registration's own answer, a 200, never
 * in the session, the address, a log line or a hidden field. These words say so, and say what to do if it is lost: remove the dashboard
 * and register it again, since nothing here keeps a copy and nothing shows it back.
 */
export const ADMIN_DASHBOARDS_WORDS = {
  title: "Admin: Dashboards",
  /** A page one level down says its way back, and its caption, by the section's name (the 6 December prototype). */
  parent: "Dashboards",
  intro:
    "A dashboard shows a unit's figures to people who don't open cases. You choose which cases each dashboard reads; nobody gives it access one case at a time. It never reads above the clearance you give it.",
  caption: "Dashboard identities",
  columns: ["Dashboard", "Account", "Reads at", "Cases it reads", "Figures", "Actions"],
  // FE10: the cases a dashboard of the reader's unit reads, by name; another unit's says neither which nor how many.
  casesNone: "None yet",
  casesElsewhere: "Another unit's",
  noDashboards: "No dashboard is registered.",
  readsAt: (clearance: string | null, unit: string | null): string => `${clearance ?? "—"} · ${unit ?? "—"}`,
  removeLink: (id: string): string => `Remove ${id}`,
  // ADR-052 Amendment 14 (the owner's answer to the access lane's Q2 (c)): an administrator chooses the cases each dashboard pulls.
  casesLink: (id: string): string => `Choose cases for ${id}`,
  casesTitle: (id: string): string => `Which cases does ${id} read?`,
  casesLegend: "The cases this dashboard reads",
  casesHint: (unit: string | null, clearance: string | null): string =>
    `Cases of ${unit ?? "no unit"}. It reads their figures at ${clearance ?? "no clearance"} or below. Each change is audited.`,
  noCases: "The dashboard's unit has no open case to choose.",
  casesSave: "Save",
  casesSaved: (id: string): string => `The cases ${id} reads are saved.`,
  caseRefused: "A dashboard pulls only open cases of its own unit: choose among those listed.",
  casesUnread: "The cases this dashboard may pull could not be read just now. Nothing has changed. Try again in a few minutes.",
  casesProblem: "There is a problem",
  errorPrefix: "Error:",
  backToDashboards: "Back to Dashboard identities",
  registerLink: "Register a dashboard",
  // Registering
  registerTitle: "Admin: Register a dashboard",
  name: "Name",
  clearance: "Reads at clearance",
  unit: "Unit",
  applicationId: "Application id (its app registration in Entra ID)",
  register: "Register",
  cancel: "Cancel",
  nameMissing: "Give the dashboard a name",
  nameLong: "A dashboard's name is 60 characters or fewer",
  clearanceMissing: "Choose the clearance it reads at",
  unitMissing: "Give the unit it reads for",
  applicationMissing: "Give its application id",
  // The secret, shown once (A-O-A9 (a))
  registeredTitle: "Admin: Dashboard registered",
  secretShown: (id: string): string => `${id} is registered. Its secret is shown once — copy it into the dashboard's settings now:`,
  secretKept:
    "It is not kept anywhere here, and it is never shown again. If it is lost, remove this dashboard and register it again: that makes a new secret.",
  back: "Back to Dashboard identities",
  // Removing
  removeTitle: (id: string): string => `Admin: Remove ${id}`,
  removeSays: (id: string): string =>
    `Remove ${id}? Every case grant its account holds is revoked, its figures go from the reporting mart, and it can no longer sign in. This cannot be undone: to use it again, register it again.`,
  removeButton: (id: string): string => `Remove ${id}`,
  removed: (id: string): string => `${id} is removed.`,
  // Refusals, glass-shared's words
  aboveClearance: (clearance: string): string => `A dashboard cannot read above your own clearance (${clearance} asked).`,
  outsideUnit: (unit: string): string => `You can register a dashboard only for your own unit (${unit} asked).`,
  exists: "A dashboard of that name is already registered.",
  errorTitle: "There is a problem",
  unreadable: "The dashboard identities could not be read just now. Try again in a few minutes.",
  kindUnread: "How this deployment signs in could not be read just now, so the form is not drawn. Try again in a few minutes.",
  schemeUnread: "The deployment's clearances could not be read just now, so the form is not drawn. Try again in a few minutes.",
  notDone: "That could not be done just now. Nothing was changed. Try again in a few minutes.",
} as const;

export interface Identity {
  clientId: string;
  accountId: string;
  clearance: string | null;
  unit: string | null;
  /** The cases it reads, by name, for a dashboard of the reader's unit; null for another unit's (FE10). */
  casesRead: string[] | null;
  /** The Conduit's own object, for glass-shared's `feedFreshness`. */
  raw: Record<string, unknown>;
}

const isString = (v: unknown): v is string => typeof v === "string";
const maybe = (v: unknown): v is string | null | undefined => v === undefined || v === null || typeof v === "string";

export function identityOf(raw: unknown): Identity | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (!isString(r["client_id"]) || !isString(r["account_id"]) || !maybe(r["clearance"]) || !maybe(r["org_unit"])) return undefined;
  if (!maybe(r["last_pulled"]) || !maybe(r["last_failure"]) || !maybe(r["failed_at"]) || (r["cases_pulled"] !== undefined && typeof r["cases_pulled"] !== "number")) return undefined;
  const read = r["cases_read"];
  if (read !== undefined && read !== null && !(Array.isArray(read) && read.every(isString))) return undefined;
  return {
    clientId: r["client_id"],
    accountId: r["account_id"],
    clearance: (r["clearance"] as string | null) ?? null,
    unit: (r["org_unit"] as string | null) ?? null,
    casesRead: (read as string[] | null | undefined) ?? null,
    raw: r,
  };
}

/** `list[DashboardIdentity]`, whole or not at all (rule 2). */
export function identitiesOf(raw: unknown): Identity[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const rows = raw.map(identityOf);
  return rows.every((r): r is Identity => r !== undefined) ? rows : undefined;
}

/** `RegisteredDashboard`, strictly: the identity, and the secret (Keycloak) or none (Entra ID). */
export function registeredOf(raw: unknown): { identity: Identity; secret: string | null } | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const identity = identityOf(r["dashboard"]);
  const secret = r["secret"] ?? null;
  if (identity === undefined || (secret !== null && (!isString(secret) || secret === ""))) return undefined;
  return { identity, secret };
}
