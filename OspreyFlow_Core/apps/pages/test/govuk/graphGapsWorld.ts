// The Preview's graph gaps (the adviser's note of 6 December 2026, 16:00, items 2 to 7): a case drawn as the Preview's Prison
// Intelligence case draws it, with as many kinds of item and of link (fifteen types, thirteen link kinds), so the legend is as tall as the
// one the owner's print showed cut off, and the Inspector has an item with facts and links to show.
import { edgeOf, nodeOf } from "./liveGraphServer.js";

const n = nodeOf;
const e = (id: string, type: string, source: string, target: string) => ({ ...edgeOf(id, source, target), type });

/** How many kinds of link the world draws: each is one row of the legend. */
export const GAPS_LINK_KINDS = 13;

export const GAPS_SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    n("g-prison", "Establishment", { name: "Fenwick Moor Prison" }),
    n("g-wing", "Location", { name: "Wing F" }),
    n("g-yard3", "Location", { name: "Yard 03" }),
    n("g-yard4", "Location", { name: "Yard 04" }),
    n("g-throw", "Incident", { name: "Throw-over, Yard 04", when: "2026-03-12T06:52:00Z", what: "Package over the east wall" }),
    n("g-ryan", "Person", { family_name: "Vance", given_names: "Ryan" }),
    n("g-lee", "Person", { family_name: "Okafor", given_names: "Lee" }),
    n("g-dom", "Person", { family_name: "Fairlop", given_names: "Dominic" }),
    n("g-handset", "Device", { name: "Seized handset" }),
    n("g-phone", "Endpoint", { value_normalised: "07700 900418" }),
    n("g-gang", "Group", { name: "East wing crew" }),
    n("g-car", "Vehicle", { registration: "KX19 ABC" }),
    n("g-visit", "Visit", { name: "Social visit, 9 March" }),
    n("g-search", "Search", { name: "Cell search, Wing F" }),
    n("g-letter", "Document", { title: "Intercepted letter" }),
    n("g-account", "Account", { account_number: "12345678" }),
  ],
  edges: [
    e("ge1", "PART_OF", "g-wing", "g-prison"),
    e("ge2", "PART_OF", "g-yard3", "g-prison"),
    e("ge3", "PART_OF", "g-yard4", "g-prison"),
    e("ge4", "BESIDE", "g-yard4", "g-wing"),
    e("ge5", "BESIDE", "g-yard3", "g-wing"),
    e("ge6", "HAPPENED_AT", "g-throw", "g-yard4"),
    e("ge7", "HELD_AT", "g-ryan", "g-wing"),
    e("ge8", "HELD_AT", "g-lee", "g-wing"),
    e("ge9", "HELD_AT", "g-dom", "g-wing"),
    e("ge10", "FOUND_IN", "g-handset", "g-search"),
    e("ge11", "USED", "g-ryan", "g-handset"),
    e("ge12", "CALLED", "g-handset", "g-phone"),
    e("ge13", "NAMED_IN", "g-dom", "g-throw"),
    e("ge14", "MEMBER_OF", "g-ryan", "g-gang"),
    e("ge15", "MEMBER_OF", "g-lee", "g-gang"),
    e("ge16", "VISITED", "g-car", "g-visit"),
    e("ge17", "PRESENT_AT", "g-lee", "g-visit"),
    e("ge18", "MENTIONS", "g-letter", "g-ryan"),
    e("ge19", "PAID_FROM", "g-account", "g-phone"),
    e("ge20", "HAPPENED_AT", "g-search", "g-wing"),
  ],
};

/** The ontology's look for the types the world draws (`EntityTypeDef.channel` and `.shape`), as the owner's 17:08 look asks the canvas
 * to draw them (item 2). Visit, Search, Group, Account and Document are left out, so a type the ontology does not name is drawn too. */
export const GAPS_ENTITY_TYPES = [
  { name: "Establishment", pole_class: "location", channel: "azure", shape: "circle" },
  { name: "Location", pole_class: "location", channel: "ochre", shape: "pin" },
  { name: "Person", pole_class: "person", channel: "indigo", shape: "square" },
  { name: "Incident", pole_class: "event", channel: "rose", shape: "diamond" },
  { name: "Device", pole_class: "object", channel: "plum", shape: "square" },
  { name: "Endpoint", pole_class: "object", channel: "cyan", shape: "hexagon" },
  { name: "Vehicle", pole_class: "object", channel: "jade", shape: "triangle" },
];
