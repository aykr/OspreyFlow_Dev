/**
 * The graph layer's world (slice GG5f; scenario MP77 to MP91): synthetic depots on a ring, and the links between them, for the case map's
 * graph drawn over the map. Twelve depots are located; nine links join two of them; one more joins a depot to a driver who has no map
 * position (a Person, whose type has no place), so it is listed and never drawn; one link is marked above a lower reader's clearance.
 */
import type { Item, Link } from "./savedViewConduit.js";

/** The nine links among the located depots, as the view's read sends them, and the one to an unlocated end. */
export function ringLinks(prefix: string): Link[] {
  const links: Link[] = Array.from({ length: 9 }, (_, i): Link => ({ id: `${prefix}-l-${i}`, type: "SUPPLIES", source: `${prefix}-depot-${i}`, target: `${prefix}-depot-${i + 1}`, marking: "OFFICIAL" }));
  links.push({ id: `${prefix}-l-driver`, type: "DELIVERED_TO", source: `${prefix}-depot-0`, target: `${prefix}-person-1`, marking: "OFFICIAL" });
  return links;
}

/** A link above `OFFICIAL`, for the two-readers case. */
export const markedLink = (prefix: string): Link => ({ id: `${prefix}-l-marked`, type: "SUPPLIES", source: `${prefix}-depot-10`, target: `${prefix}-depot-11`, marking: "OFFICIAL-SENSITIVE" });

/** The link types the ontology names, with their labels. */
export const EDGE_TYPES = [
  { name: "SUPPLIES", label: "Supplies", from: ["Location"], to: ["Location"] },
  { name: "DELIVERED_TO", label: "Delivered to", from: ["Location"], to: ["Person"] },
];

export type { Item, Link };
