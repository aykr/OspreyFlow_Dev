/**
 * Rules and alerts' places, named once for the place's pages (0.7.5 batch 4; the F1 look of 2 December 2026, finding 2): the alert
 * queue (where the frame's "Rules and alerts" opens, `server/places.ts`), what raises alerts, watches and hotlists, and the reports,
 * each with the case. A place is drawn when its page is served in this tree; the place the person is on is said and not linked.
 *
 * **Presentation only, never a gate.** Each place's route asks its own right, and a refusal about the person is said in words
 * (`server/rulesRefused.ts`, REQ-044). The person's rights are not read here: the place's pages are tested against the real Conduit's
 * recorded answers, and every place the links lead to names what a person lacks rather than failing silently (batch 4's reading).
 */
export interface RulesAndAlertsPlace {
  id: "alerts" | "rules" | "watches" | "reports";
  text: string;
  path: string;
}

export const RULES_AND_ALERTS_LABEL = "Rules and alerts";

export const RULES_AND_ALERTS_PLACES: readonly RulesAndAlertsPlace[] = [
  { id: "alerts", text: "Alerts", path: "/alert-queue" },
  { id: "rules", text: "What raises alerts", path: "/rules" },
  { id: "watches", text: "Watches and hotlists", path: "/watches" },
  { id: "reports", text: "Reports", path: "/reports" },
];

/** The places for a person on `current` in `caseId`: each whose page is served, the current one with no address. */
export function rulesAndAlertsPlaces(served: ReadonlySet<string>, caseId: string, current: RulesAndAlertsPlace["id"]): { text: string; href: string | null }[] {
  return RULES_AND_ALERTS_PLACES.filter((place) => place.id === current || served.has(place.path)).map((place) => ({
    text: place.text,
    href: place.id === current ? null : `${place.path}?case=${encodeURIComponent(caseId)}`,
  }));
}
