/**
 * Rules and alerts' tree on a page (0.7.5 batch 9, part T; R52): sets the response's `placeTree`, which the place's templates draw with
 * the pack's side navigation (`{% call sideNav(placeTree) %}`), the page's content beside it. For a page that reads no rights: every
 * served Reports leaf is drawn (a Reports page draws its own tree from the rights it reads, `views/reportsNav.ts`). Presentation only,
 * never a gate (`views/rulesAndAlertsNav.ts`).
 */
import type { Request, Response } from "express";

import { placeTree } from "./views/rulesAndAlertsNav.js";
import type { LeafId } from "./views/rulesAndAlertsNav.js";

/** `current`: the leaf the page is, or `null` for a page of the place that is no leaf of its own (an alert, a rule, a draft). */
export function showRulesAndAlerts(req: Request, res: Response, caseId: string | null, current: LeafId | null): void {
  const served = (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set<string>();
  res.locals["placeTree"] = placeTree(served, caseId, current);
  // R109: the case the page is in, for the frame (`places.ts`'s `chosenCaseOf`): an alert's page names the alert in its address, not the case.
  if (caseId !== null) res.locals["frameCase"] = caseId;
}
