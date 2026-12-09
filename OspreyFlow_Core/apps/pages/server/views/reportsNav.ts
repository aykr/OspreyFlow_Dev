/**
 * The Reports pages' tree (slice GR3c; 0.7.5 batch 9, part T): every Reports page draws Rules and alerts' one tree
 * (`views/rulesAndAlertsNav.ts`), its own leaf current, its Reports leaves as FC12 draws the Reports places (relay 14:41, Q-F2):
 * Reports (the canvas list), Figures, Trends, Published, Data feeds and Dashboards, in the final prototype's order and words, each with
 * the case. No pack is named anywhere (R124: report packs are gone).
 *
 * **Presentation only, never a gate.** A Reports leaf is drawn when its page is in the service's page list for this tree (so a later
 * part that adds a place's page adds no line here) **and** the person's rights (`GET /v1/me/rights`) hold the place's right, as
 * React's tabs did (`apps/workspace/src/rights/visibility.ts`: `canBuildTrends`, `canReadPublished`, `canReadDataFeeds`); Reports
 * asks `investigate`, as its route does. Every place's route still asks its own right ("Not a gate", `services/api/app.py`, `my_rights_route`).
 * Figures is always drawn. Rights that cannot be read are no rights: Figures alone (the brief's question 3 (a)), where React
 * offers every tab while its rights are unknown; a page offers nothing it may be refused. The tree's Alert rules and Alerts leaves are
 * drawn where their pages are served, as on every page of the place.
 */

import { REPORTS_LEAVES, leafHref } from "./rulesAndAlertsNav.js";
import type { LeafId, PlaceTree } from "./rulesAndAlertsNav.js";

/** The Reports places: each leaf's id, words, path and the right it needs (`null` for Figures). */
export const REPORTS_PLACES = REPORTS_LEAVES;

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
 * The tree for a person on the Reports page `current`, for `caseId`: Figures always; each other Reports leaf where its page is served
 * (`served`, the tree's page paths) and `rights` hold its right. `rights` `undefined` (not read) draws no Reports leaf but Figures.
 */
/**
 * A case's Reports pages as a tab row (the final prototype's `reports` screen; owner, 5 December 2026, 14:55: Reports belongs to the case,
 * under Analyse networks, not to Rules and alerts): Figures always, and each other page where it is served and the person's rights hold its
 * right (rights unread: Figures alone); the current page always, said and not linked.
 */
export function placesFor(served: ReadonlySet<string>, rights: ReadonlySet<string> | undefined, caseId: string, current: LeafId): PlaceTree {
  const items = REPORTS_LEAVES.filter((l) => l.id === current || l.right === null || (served.has(l.path) && rights?.has(l.right) === true)).map((l) => ({
    text: l.text,
    href: l.id === current ? null : leafHref(l, caseId),
    current: l.id === current,
  }));
  return { label: "Reports", layout: "tabs", title: "", caption: "", groups: [{ heading: "Reports", items }] };
}
