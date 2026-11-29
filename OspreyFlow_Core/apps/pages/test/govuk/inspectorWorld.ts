// The live graph's inspector's browser world (slice GG3d1), shared by `live-inspector.spec.ts` and `keyboard/inspector.spec.ts`: a
// snapshot of two email addresses with a link of emails between them, a supplier and its van, and the reader's inspector reads.
// Synthetic throughout (rule 9).
import { changeOf, contactOf, noteOf } from "./inspectorConduit.js";
import type { InspectorWorld, LinkEdge } from "./inspectorConduit.js";
import { edgeOf, nodeOf } from "./liveGraphServer.js";

/** Two email addresses with a link of emails between them, a supplier, and its van. The first item is the first address. */
export const DEPOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf("ea", "Endpoint", { endpoint_kind: "email", email: "orders@harbour-freight.example" }),
    nodeOf("eb", "Endpoint", { endpoint_kind: "email", email: "deliveries@depot.example" }),
    nodeOf("sup", "Organisation", { name: "Harbour Freight Ltd", registered_number: "08812345", site_ref: "depot:north:7" }),
    nodeOf("van", "Vehicle", { name: "White van" }),
  ],
  edges: [
    { ...edgeOf("link-h", "ea", "eb"), type: "COMMUNICATED_WITH" },
    { ...edgeOf("link-x", "ea", "sup"), type: "SEEN_AT" },
    { ...edgeOf("link-o", "sup", "van"), type: "OWNS" },
  ],
};

export const THREE = [changeOf(3, "The order was re-dated", {}, { occurrences: 2 }, "2026-03-03T10:00:00Z"), changeOf(2, "Quantity corrected", { properties: { quantity: 4 } }, { properties: { quantity: 40 } }, "2026-03-02T10:00:00Z"), changeOf(1, "Supplier confirmed it", { type: "KNOWS" }, {}, "2026-03-01T10:00:00Z")];
export const DEPOT_WORLD: InspectorWorld = {
  // `link-x` is in the reader's canvas but, as the store would answer it after a change, not in their working set any more.
  links: [{ "link-h": { history: THREE, events: 312, notes: [noteOf("n1", "Delivery came late twice.", true, "Alex Example"), noteOf("n2", "Same driver both times.", false, "Dana Colleague")] }, "link-o": { history: [], events: 0, notes: [] } }],
  contacts: [{ sup: { OWNS: Array.from({ length: 12 }, (_, i) => contactOf(i, 20 - i)) } }],
};


// ------------------------------------------------------------------------------------------------ GG3d2: the writes' world

const marked = (edge: ReturnType<typeof edgeOf>, classification: string) => ({ ...edge, handling: { ...edge.handling, classification } });
/** A supplier with four links, each said differently by the live region (L steps through the store's own order, so a case reaches a link
 * by what is said of it): it supplies a depot (Probabilistic, changeable), delivers to it (drawn on a board), is the same as another
 * organisation, and supplies that one too (Direct, so its change asks what stands behind it). */
export const SAID = {
  supplies: "Supplies, from Harbour Freight Ltd to North depot",
  drawn: "Delivers to, from Harbour Freight Ltd to North depot",
  same: "Same as, from Harbour Freight Ltd to Harbour Freight Limited",
  direct: "Supplies, from Harbour Freight Ltd to Harbour Freight Limited",
} as const;
export const DEPOT_WRITE = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf("sup", "Organisation", { name: "Harbour Freight Ltd" }),
    nodeOf("depot", "Location", { name: "North depot" }),
    nodeOf("sup2", "Organisation", { name: "Harbour Freight Limited" }),
  ],
  edges: [
    // Probabilistic, so its change asks nothing of what stands behind it; `link-s2`, Direct, is the one that asks.
    { ...marked(edgeOf("link-s1", "sup", "depot"), "OFFICIAL-SENSITIVE"), type: "SUPPLIES", properties: {}, basis: "probabilistic" },
    { ...marked(edgeOf("link-d", "sup", "depot"), "OFFICIAL"), type: "DELIVERS_TO", provenance: { state: "asserted", sources: [], first_seen: "2026-01-01T00:00:00Z", drawn: { provenance_class: "analyst_drawn", item_id: "di-1", asserted_by: "acct-drawer", board_id: "", case_id: "k-harbour", label: "Drawn", grading: { scheme: "5x5x5", parts: ["B", "2", "1"] } } } },
    { ...marked(edgeOf("link-same", "sup", "sup2"), "OFFICIAL"), type: "SAME_AS" },
    { ...marked(edgeOf("link-s2", "sup", "sup2"), "OFFICIAL"), type: "SUPPLIES", properties: {}, basis: "direct" },
  ],
};

const writeEdge = (over: Partial<LinkEdge> = {}): LinkEdge => ({ type: "SUPPLIES", source: "sup", target: "depot", sourceType: "Organisation", targetType: "Location", properties: {}, interval: null, occurrences: 1, classification: "OFFICIAL-SENSITIVE", ...over });
/** Each reader's world for the writes: the reader's own note on the supplier's link, and a colleague's. */
export const writeWorld = (readers = 1): InspectorWorld => ({
  links: Array.from({ length: readers }, () => ({
    "link-s1": { history: [], events: 0, notes: [noteOf("note-1", "Delivery came late twice.", true, null), noteOf("note-2", "Checked against the depot's own log.", false, null)], edge: writeEdge() },
    "link-d": { history: [], events: 0, notes: [], edge: writeEdge({ type: "DELIVERS_TO", classification: "OFFICIAL", drawn: true }) },
    "link-same": { history: [], events: 0, notes: [], edge: writeEdge({ type: "SAME_AS", target: "sup2", targetType: "Organisation", classification: "OFFICIAL" }) },
    "link-s2": { history: [], events: 0, notes: [], edge: writeEdge({ classification: "OFFICIAL", target: "sup2", targetType: "Organisation" }) },
  })),
});
