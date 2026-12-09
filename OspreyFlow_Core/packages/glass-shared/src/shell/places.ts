// The four places (ADR-145 decisions 1 and N6, Amendment 4 decision 1; ADR-146 decision 2): the Glass,
// (Moved here from `apps/workspace/src/shell/` by slice HM2, so the React switcher and the GOV.UK tree's header read one table;
// plain TypeScript, no React.)
// the Ingest Studio, Rules and Monitoring and Admin, from the one table the Conduit's routes are
// checked against (`places.json`, read by the Conduit's place-routes test, `test_place_routes.py`).
// A place is offered to whoever holds one of its rights and every right it `needs`. Hiding is never
// the control: each hidden place's routes refuse the person anyway (Rules and Monitoring's by its
// own gate, `services/api/rules_place.py`).
import table from "./places.json" with { type: "json" };

export type PlaceId = "glass" | "ingest" | "rules" | "admin";

export interface PlaceEntry {
  id: PlaceId;
  /** As the switcher, Home and the banner name it. */
  name: string;
  /** Home's key for it (G, I, R, A). */
  key: string;
  /** What the place holds, in order (ADR-145 decision 1). */
  sections: string[];
  rights: string[];
  /** Rights its first screen's read also needs (Rules and Monitoring's queue, `read_alert_queue`):
   * offered only where it can be used (ADR-145 Amendment 1). */
  needs?: string[];
}

export const PLACES: readonly PlaceEntry[] = table.places as PlaceEntry[];

export const PLACE_NAME: Record<PlaceId, string> = Object.fromEntries(PLACES.map((p) => [p.id, p.name])) as Record<
  PlaceId,
  string
>;

/** The places a person's rights open, in the switcher's order. While the rights are not yet known,
 * or could not be read (`null`), none: a place is offered only on a right the Conduit has named. */
export function placesFor(rights: ReadonlySet<string> | null): PlaceId[] {
  if (rights === null) return [];
  return PLACES.filter(
    (place) => place.rights.some((right) => rights.has(right)) && (place.needs ?? []).every((right) => rights.has(right)),
  ).map((place) => place.id);
}

export const PLACE_KEY: Record<PlaceId, string> = Object.fromEntries(PLACES.map((p) => [p.id, p.key.toUpperCase()])) as Record<
  PlaceId,
  string
>;

/** The context banner's first words for each place (ADR-145 decision 2; `ContextBanner.tsx`'s, moved here by slice HM2 so both
 * front ends say them alike). */
export const YOU_ARE_IN: Record<PlaceId, string> = {
  // 0.7.5 (slice H1): the places carry task names (the glossary, `apps/pages/glossary/`): the banner says the task as it stands.
  glass: `You are in ${PLACE_NAME.glass}`,
  ingest: `You are in ${PLACE_NAME.ingest}`,
  rules: `You are in ${PLACE_NAME.rules}`,
  admin: `You are in ${PLACE_NAME.admin}`,
};

/** What Home's card says of each place, below its name (`apps/workspace/src/home/HomePage.tsx`'s, moved here by slice HM1 so both
 * front ends' Home say it alike). Load data's and Admin's sentences are the owner's sketch's (ruling R18, 2 December 2026). */
export const HOME_CARD_WORDS: Record<PlaceId, { who: string; what: string }> = {
  glass: { who: "For analysts",
           what: "Work a case on the graph, map and timeline. Record assessments with their evidence, build trends, and publish dossiers." },
  ingest: { who: "For data engineers",
            what: "Declare the domain model and the sources, then build pipelines on the dataset map. Each pipeline is tested before it loads." },
  rules: { who: "For analysts and rule authors",
           what: "Work the alerts that rules and watches raise, in one queue, and see what raises them." },
  admin: { who: "For administrators",
           what: "Manage people, roles and datasets, and watch the services." },
}; // prettier-ignore
