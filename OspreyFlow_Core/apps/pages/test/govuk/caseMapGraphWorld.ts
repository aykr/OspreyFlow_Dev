/**
 * The graph layer's world (slice GG5f; scenario MP77 to MP91): synthetic depots on a ring, and the links between them, for the case map's
 * graph drawn over the map. Twelve depots are located; nine links join two of them; one more joins a depot to a driver who has no map
 * position (a Person, whose type has no place), so it is listed and never drawn; one link is marked above a lower reader's clearance.
 */
import type { Item, Link } from "./savedViewConduit.js";

/** The nine links among the located depots, as the view's read sends them, and the one to an unlocated end. */
export function ringLinks(prefix: string, padded = false): Link[] {
  // `padded`: the Playwright map world's depot ids are zero-padded (`caseMapServer.ts`; C-0154, Q3: the members route sorts by id).
  const depot = (i: number): string => `${prefix}-depot-${padded ? String(i).padStart(2, "0") : String(i)}`;
  const links: Link[] = Array.from({ length: 9 }, (_, i): Link => ({ id: `${prefix}-l-${i}`, type: "SUPPLIES", source: depot(i), target: depot(i + 1), marking: "OFFICIAL" }));
  links.push({ id: `${prefix}-l-driver`, type: "DELIVERED_TO", source: depot(0), target: `${prefix}-person-1`, marking: "OFFICIAL" });
  return links;
}

/** A link above `OFFICIAL`, for the two-readers case. */
export const markedLink = (prefix: string): Link => ({ id: `${prefix}-l-marked`, type: "SUPPLIES", source: `${prefix}-depot-10`, target: `${prefix}-depot-11`, marking: "OFFICIAL-SENSITIVE" });

export type { Item, Link };
