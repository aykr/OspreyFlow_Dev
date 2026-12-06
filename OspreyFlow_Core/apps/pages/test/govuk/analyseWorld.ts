// FC2: the Analyse panel's world for its walks (`keyboard/analyse.spec.ts`, `scripts-off/analyse.spec.ts`): the case's working set as
// its members route answers it, and the one route the paths route finds, Vance, Ryan to 07700 900418 by the seized handset.
const handling = { classification: "OFFICIAL", handling_code: null, caveats: [] };
const node = (id: string, name: string, type = "Person") => ({ id, type, properties: { name }, handling, datasets: ["ds-a"] });
const edge = (id: string, type: string, source: string, target: string) => ({ id, type, source, target, properties: {}, handling, datasets: ["ds-a"] });

const RYAN = node("n-ryan", "Vance, Ryan");
const CALLUM = node("n-callum", "Vance, Callum");
const HANDSET = node("n-handset", "Seized handset", "Device");
const PHONE = node("n-phone", "07700 900418", "Endpoint");

export const ANALYSE_WORLD = {
  members: {
    nodes: [RYAN, CALLUM, HANDSET, PHONE],
    edges: [edge("e-1", "USES", "n-ryan", "n-handset"), edge("e-2", "CALLED", "n-handset", "n-phone"), edge("e-3", "FAMILY_OF", "n-ryan", "n-callum")],
  },
  paths: {
    "n-ryan>n-phone": [{ nodes: [RYAN, HANDSET, PHONE], edges: [edge("e-1", "USES", "n-ryan", "n-handset"), edge("e-2", "CALLED", "n-handset", "n-phone")], length: 2 }],
  },
};
