/**
 * The Reports places, named once for every reports page of the GOV.UK tree (slice GR3c): Figures, Trends, Packs, Published and
 * Data feeds, in React's order and words (`apps/workspace/src/reports/ReportsPlace.tsx`), each with the case.
 *
 * **Presentation only, never a gate.** A place is drawn when its page is in the service's page list for this tree (so a later
 * part that adds a place's page adds no line here) **and** the person's rights (`GET /v1/me/rights`) hold the place's right, as
 * React's tabs do (`apps/workspace/src/rights/visibility.ts`: `canBuildTrends`, `canAssemblePacks`, `canReadPublished`,
 * `canReadDataFeeds`). Every place's route still asks its own right ("Not a gate", `services/api/app.py`, `my_rights_route`).
 * Figures is always drawn. Rights that cannot be read are no rights: Figures alone (the brief's question 3 (a)), where React
 * offers every tab while its rights are unknown; a page offers nothing it may be refused.
 */

import type { Place } from "./alertMonitoringWords.js";

export interface ReportsPlace {
  id: string;
  text: string;
  path: string;
  /** The right the place needs to be drawn; `null` for Figures, drawn for whoever can read the page. */
  right: string | null;
}

export const REPORTS_PLACES: readonly ReportsPlace[] = [
  { id: "figures", text: "Figures", path: "/reports", right: null },
  { id: "trends", text: "Trends", path: "/reports/trends", right: "run_analysis" },
  { id: "packs", text: "Packs", path: "/packs", right: "record_assessment" },
  { id: "published", text: "Published", path: "/reports/published", right: "read_reports" },
  { id: "feeds", text: "Data feeds", path: "/reports/data-feeds", right: "read_data_feeds" },
  { id: "dashboards", text: "Dashboards", path: "/reports/dashboards", right: "read_reports" },
];

/**
 * Where a refusal for want of a right sends the person (0.7.5 batch 4, REQ-044): Help's list of the rights, each with what it lets a person
 * do. A Reports page's refusal names the right and says to ask an administrator (`rightNeededWords.ts`); it links to no case, so it reads
 * the same whatever case was asked for (rule 3).
 */
export const RIGHT_HELP = { text: "See what each right lets you do", href: "/help#help-rights" } as const;

/** The rights of `GET /v1/me/rights`'s body, or `undefined` when it is not the route's (`{"rights": [<text>, ...]}`). */
export function rightsOf(body: unknown): ReadonlySet<string> | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const rights = (body as Record<string, unknown>)["rights"];
  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? new Set(rights as string[]) : undefined;
}

/**
 * The places for a person on `current`, for `caseId`: Figures always; each other place where its page is served (`served`, the
 * tree's page paths) and `rights` hold its right. `rights` `undefined` (not read) draws no place but Figures.
 */
export function placesFor(served: ReadonlySet<string>, rights: ReadonlySet<string> | undefined, caseId: string, current: string): Place[] {
  return REPORTS_PLACES.filter((place) => place.right === null || (served.has(place.path) && rights?.has(place.right) === true)).map((place) => ({
    text: place.text,
    href: place.id === current ? null : `${place.path}?case=${encodeURIComponent(caseId)}`,
  }));
}
