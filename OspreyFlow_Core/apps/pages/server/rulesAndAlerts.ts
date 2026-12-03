/**
 * Rules and alerts' places on a page (0.7.5 batch 4): sets the response's `raPlaces` and `raLabel`, which the place's templates draw
 * through `views/rules-and-alerts-nav.njk`. Presentation only (`views/rulesAndAlertsNav.ts`).
 */
import type { Request, Response } from "express";

import { RULES_AND_ALERTS_LABEL, rulesAndAlertsPlaces } from "./views/rulesAndAlertsNav.js";
import type { RulesAndAlertsPlace } from "./views/rulesAndAlertsNav.js";

export function showRulesAndAlerts(req: Request, res: Response, caseId: string, current: RulesAndAlertsPlace["id"]): void {
  const served = (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set<string>();
  res.locals["raPlaces"] = rulesAndAlertsPlaces(served, caseId, current);
  res.locals["raLabel"] = RULES_AND_ALERTS_LABEL;
}
