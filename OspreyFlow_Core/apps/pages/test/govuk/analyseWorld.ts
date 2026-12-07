// FC2: the Analyse panel's world for its walks (`keyboard/analyse.spec.ts`, `scripts-off/analyse.spec.ts`): the case's working set as
// its members route answers it, and the one route the paths route finds, Vance, Ryan to 07700 900418 by the seized handset.
// The live stream's snapshot (`ANALYSE_SNAPSHOT`) draws the same items on the canvas, so what the panel finds can be lit there.
import { edgeOf, nodeOf } from "./liveGraphServer.js";
const handling = { classification: "OFFICIAL", handling_code: null, caveats: [] };
const node = (id: string, name: string, type = "Person") => ({ id, type, properties: { name }, handling, datasets: ["ds-a"] });
const edge = (id: string, type: string, source: string, target: string) => ({ id, type, source, target, properties: {}, handling, datasets: ["ds-a"] });

const RYAN = node("n-ryan", "Vance, Ryan");
const CALLUM = node("n-callum", "Vance, Callum");
const HANDSET = node("n-handset", "Seized handset", "Device");
const PHONE = node("n-phone", "07700 900418", "Endpoint");
// FC1 (R96): an item the paths route finds that the case's graph does not hold, for Add them to the case.
const KESTREL = node("n-kestrel", "Kestrel Holdings", "Organisation");

export const ANALYSE_WORLD = {
  members: {
    nodes: [RYAN, CALLUM, HANDSET, PHONE],
    edges: [edge("e-1", "USES", "n-ryan", "n-handset"), edge("e-2", "CALLED", "n-handset", "n-phone"), edge("e-3", "FAMILY_OF", "n-ryan", "n-callum")],
  },
  paths: {
    "n-ryan>n-phone": [{ nodes: [RYAN, HANDSET, PHONE], edges: [edge("e-1", "USES", "n-ryan", "n-handset"), edge("e-2", "CALLED", "n-handset", "n-phone")], length: 2 }],
    "n-callum>n-phone": [{ nodes: [CALLUM, KESTREL, PHONE], edges: [edge("e-9", "DIRECTOR_OF", "n-callum", "n-kestrel"), edge("e-10", "PAID_BY", "n-kestrel", "n-phone")], length: 2 }],
  },
};

/** The same case as the stream draws it on the canvas: the members' items and links, in the stream's own form. */
export const ANALYSE_SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: ANALYSE_WORLD.members.nodes.map((n) => nodeOf(n.id, n.type, n.properties)),
  edges: ANALYSE_WORLD.members.edges.map((e) => ({ ...edgeOf(e.id, e.source, e.target), type: e.type })),
};
