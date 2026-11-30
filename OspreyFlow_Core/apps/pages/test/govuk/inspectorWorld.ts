// The live graph's inspector's browser world (slice GG3d1), shared by `live-inspector.spec.ts` and `keyboard/inspector.spec.ts`: a
// snapshot of two email addresses with a link of emails between them, a supplier and its van, and the reader's inspector reads.
// Synthetic throughout (rule 9).
import { changeOf, contactOf, noteOf } from "./inspectorConduit.js";
import type { InspectorWorld } from "./inspectorConduit.js";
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

