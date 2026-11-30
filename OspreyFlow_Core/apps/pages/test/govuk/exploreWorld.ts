/**
 * The world of the Explore and Find connections page tests (slice GG4g; scenario EX): synthetic suppliers, depots, orders and
 * deliveries (rule 9), the real service started for the GOV.UK tree with the real page list, and the fixture Conduit that refuses what
 * the real routes refuse (`exploreConduit.ts`).
 *
 * Two cases of the reader's unit hold data: `c-depot`, the Explore case (3,204 entities the reader may see, one supplier above their
 * clearance), and `c-route`, the connections case (a handful of sites and a route through a yard above their clearance). Three more
 * are each one of the refusals: `c-unshared` (no level), `c-away` (another unit's), and `c-no-such-case` (none).
 */
import type { Express } from "express";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { exploreConduit } from "./exploreConduit.js";
import type { Canned, ExploreCase, ExploreConduit, ExploreConduitOptions, FixtureEdge, FixtureNode, Reader } from "./exploreConduit.js";

export const UNIT = "north-unit";
export const CASE = "c-depot";
export const ROUTE_CASE = "c-route";
export const CLEARANCE = 2;
export const NOWHERE = "/nothing-is-served-here";

// ------------------------------------------------------------------------------------------------ the Explore case

const node = (id: string, type: string, name: string, extra: Record<string, unknown> = {}, marking?: number): FixtureNode => ({ id, type, properties: { name, ...extra }, ...(marking === undefined ? {} : { marking }) });
const edge = (id: string, type: string, source: string, target: string, occurrences = 1, marking?: number): FixtureEdge => ({ id, type, source, target, occurrences, ...(marking === undefined ? {} : { marking }) });

/** 3,200 orders, each placed with one supplier and every other one delivered to the depot; two mailboxes that write to each other;
 * and a supplier above the reader's clearance that writes to one of them most of all. */
export function depotGraph(): { nodes: FixtureNode[]; edges: FixtureEdge[] } {
  const nodes: FixtureNode[] = [
    node("n-halloran", "Endpoint", "R. Halloran", { endpoint_kind: "email" }),
    node("n-clearwater", "Endpoint", "Clearwater Freight", { endpoint_kind: "email" }),
    node("n-northgate", "Site", "Northgate Depot"),
    node("n-supplier", "Supplier", "Ashby Packaging"),
    node("n-hidden", "Supplier", "Marlow Holdings", {}, 5),
  ];
  const edges: FixtureEdge[] = [
    edge("e-mail", "COMMUNICATED_WITH", "n-halloran", "n-clearwater", 50),
    edge("e-hidden-mail", "COMMUNICATED_WITH", "n-hidden", "n-halloran", 999),
    edge("e-supplies", "SUPPLIES", "n-supplier", "n-northgate", 7),
  ];
  for (let i = 1; i <= 3200; i += 1) {
    const id = `n-order-${String(i).padStart(4, "0")}`;
    nodes.push(node(id, "Order", `Order ${String(i).padStart(4, "0")}`));
    edges.push(edge(`e-placed-${i}`, "PLACED_WITH", id, "n-supplier"));
    if (i % 2 === 0) edges.push(edge(`e-delivered-${i}`, "DELIVERED_TO", id, "n-northgate"));
  }
  return { nodes, edges };
}

/** 12 busy days, one above the reader's clearance. */
export const DAYS = Array.from({ length: 12 }, (_, i) => ({ start: `2026-03-${String(i + 2).padStart(2, "0")}T00:00:00Z`, count: 40 - i * 3 })).concat([{ start: "2026-03-20T00:00:00Z", count: 500, marking: 5 } as { start: string; count: number; marking?: number }]);

export const GROUPS_ANSWER = (central: Record<string, unknown>, bridge: Record<string, unknown>): Canned => ({
  status: 200,
  body: {
    groups: [
      { id: "g-orders", size: 3669, dominant_type: "Order", central, central_links: 3200 },
      { id: "g-mail", size: 2, dominant_type: "Endpoint", central: bridge, central_links: 1 },
    ],
    total_groups: 14,
    not_shown_groups: 12,
    bridges: [{ node: bridge, groups_reached: 3, links: 40 }],
    total_bridges: 6,
    computed_at: "2026-03-04T09:05:00Z",
  },
});

/** 14 loads in all, the latest 10 sent; one written outside a load. */
export const LOADS = [
  { load_id: null, recipe_id: null, recipe_version: null, nodes: 3, links: 1, latest: "2026-03-04T08:00:00Z" },
  ...Array.from({ length: 9 }, (_, i) => ({ load_id: `load-${i + 1}`, recipe_id: "recipe-orders", recipe_version: 2, nodes: 300 - i, links: 450 - i, latest: `2026-03-0${3 - Math.floor(i / 4)}T0${i % 4}:30:00Z` })),
];

export function depotCase(over: Partial<ExploreCase> = {}): ExploreCase {
  const graph = depotGraph();
  return {
    id: CASE,
    name: "Depot deliveries",
    owning_unit: UNIT,
    ...graph,
    days: DAYS,
    news: {
      loads: LOADS,
      loads_total: 14,
      confirmed: [
        { node: "n-northgate", confirmed_at: "2026-03-04T07:15:00Z", confirmed_by: "acct-person-7" },
        { node: "n-hidden", confirmed_at: "2026-03-04T07:10:00Z", confirmed_by: "acct-person-8" },
        { node: "n-supplier", confirmed_at: "2026-03-03T16:00:00Z", confirmed_by: "acct-person-7" },
      ],
      marked: [{ node: "n-clearwater", marked_at: "2026-03-04T06:00:00Z", marked_by: "acct-person-9", reason: "A test mailbox" }],
    },
    ...over,
  };
}

// ------------------------------------------------------------------------------------------------ the connections case

/** R. Halloran reaches Clearwater Freight in two links through Northgate Depot (and, for a reader cleared to see it, through Marlow
 * Yard), in three through Pier Office and Quay Store; Lonely Shed is joined to nothing. */
export function routeCase(over: Partial<ExploreCase> = {}): ExploreCase {
  return {
    id: ROUTE_CASE,
    name: "Supplier routes",
    owning_unit: UNIT,
    nodes: [
      node("r-halloran", "Endpoint", "R. Halloran", { endpoint_kind: "email" }),
      node("r-northgate", "Site", "Northgate Depot"),
      node("r-clearwater", "Organisation", "Clearwater Freight"),
      node("r-pier", "Site", "Pier Office"),
      node("r-quay", "Site", "Quay Store"),
      node("r-hidden", "Site", "Marlow Yard", {}, 5),
      node("r-lonely", "Site", "Lonely Shed"),
      node("r-halloran-2", "Person", "Halloran Logistics"),
    ],
    edges: [
      edge("re-1", "COMMUNICATED_WITH", "r-halloran", "r-northgate"),
      edge("re-2", "SUPPLIES", "r-northgate", "r-clearwater"),
      edge("re-3", "DELIVERED_TO", "r-halloran", "r-pier"),
      edge("re-4", "DELIVERED_TO", "r-pier", "r-quay"),
      edge("re-5", "SUPPLIES", "r-quay", "r-clearwater"),
      edge("re-6", "DELIVERED_TO", "r-halloran", "r-hidden"),
      edge("re-7", "SUPPLIES", "r-hidden", "r-clearwater"),
    ],
    ...over,
  };
}

/** Twelve two-link routes from one end to the other, so the route sends 10 and `more`. */
export function manyCase(): ExploreCase {
  const nodes: FixtureNode[] = [node("m-from", "Site", "Western Gate"), node("m-to", "Site", "Eastern Gate")];
  const edges: FixtureEdge[] = [];
  for (let i = 1; i <= 12; i += 1) {
    nodes.push(node(`m-${String(i).padStart(2, "0")}`, "Site", `Halfway ${String(i).padStart(2, "0")}`));
    edges.push(edge(`me-a${String(i).padStart(2, "0")}`, "DELIVERED_TO", "m-from", `m-${String(i).padStart(2, "0")}`));
    edges.push(edge(`me-b${String(i).padStart(2, "0")}`, "DELIVERED_TO", `m-${String(i).padStart(2, "0")}`, "m-to"));
  }
  return { id: "c-many", name: "Many routes", owning_unit: UNIT, nodes, edges };
}

/** GG4g2's hidden hop: Ada Volkov reaches Pier Office in three links through Quay Store and Eastern Depot, and in two through Marlow Yard,
 * which only a reader cleared above the file's clearance may see. */
export function hopCase(): ExploreCase {
  return {
    id: "c-hop",
    name: "Pier deliveries",
    owning_unit: UNIT,
    nodes: [
      node("h-ada", "Person", "Ada Volkov"),
      node("h-quay", "Site", "Quay Store"),
      node("h-depot", "Site", "Eastern Depot"),
      node("h-pier", "Site", "Pier Office"),
      node("h-yard", "Site", "Marlow Yard", {}, 5),
    ],
    edges: [
      edge("he-1", "DELIVERED_TO", "h-ada", "h-quay"),
      edge("he-2", "SUPPLIES", "h-quay", "h-depot"),
      edge("he-3", "DELIVERED_TO", "h-depot", "h-pier"),
      edge("he-4", "DELIVERED_TO", "h-ada", "h-yard"),
      edge("he-5", "SUPPLIES", "h-yard", "h-pier"),
    ],
  };
}

export const OTHER_CASES = (): ExploreCase[] => [
  { id: "c-unshared", name: "Unshared", owning_unit: UNIT, ...depotGraph() },
  { id: "c-away", name: "Away", owning_unit: "south-unit", ...depotGraph() },
];
export const LEVELS: Reader["levels"] = { [CASE]: "viewer", [ROUTE_CASE]: "viewer", "c-many": "viewer", "c-hop": "viewer", "c-away": "author" };

// ------------------------------------------------------------------------------------------------ the world

export interface World {
  app: Express;
  conduit: ExploreConduit;
  fixture: ExploreConduitOptions;
  reader: Reader;
  cookie: string;
  csrf: string;
}

export interface WorldOptions extends Partial<Omit<ExploreConduitOptions, "readers">> {
  rights?: string[];
  levels?: Reader["levels"];
  clearance?: number;
  tree?: "govuk" | "default";
  conduitUrl?: string;
}

const conduits: ExploreConduit[] = [];
export async function stopAll(): Promise<void> {
  while (conduits.length > 0) await conduits.pop()?.stop();
}

export async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: options.rights ?? ["investigate"], levels: options.levels ?? LEVELS, clearance: options.clearance ?? CLEARANCE };
  const { rights: _r, levels: _l, clearance: _k, tree: _t, conduitUrl: _c, ...rest } = options;
  const fixture: ExploreConduitOptions = { readers: [reader], cases: options.cases ?? [depotCase(), routeCase(), manyCase(), hopCase(), ...OTHER_CASES()], ...rest };
  const conduit = await exploreConduit(fixture);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: options.tree ?? "govuk",
    forward: { conduitUrl: options.conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, fixture, reader, cookie, csrf: csrfFromPage(home.text) };
}

export const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** Each call as `METHOD url body`. */
export const calls = (c: ExploreConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}${call.body === "" ? "" : ` ${call.body}`}`);
