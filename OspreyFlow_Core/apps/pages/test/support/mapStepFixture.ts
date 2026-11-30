// The Map step's fixture (slice IS4m1a; Scenario MF): "Supplier orders" reading `deliveries.csv`, with no step, so the source's rows
// are the one table every target reads; its profile, six sample rows and a row template. Synthetic deliveries throughout.
import { editor, edge, node, seedPreview, supplierOrders } from "./pipelineEditorConduit.js";
import type { Person } from "./fakeConduit.js";

/** A pipeline with no step: the source's rows are the one table every target reads. */
export const DELIVERIES_GRAPH = {
  nodes: [
    node("domain", "domain_model", "Domain model", { pack: "pole" }),
    node("deliveries", "source", "Deliveries", { connector_profile: "csv", source_location: "deliveries.csv", source_id: "src-deliveries" }),
    node("profile", "profile", "Profile"),
    node("map", "map", "Map"),
    node("load", "load", "Load", {}),
  ],
  edges: [edge("domain", "deliveries"), edge("deliveries", "profile"), edge("profile", "map"), edge("map", "load")],
};
export const COLUMNS = ["delivery_ref", "delivered_at", "driver", "contact_number", "letters", "easting", "northing", "depot_code", "notes"];
export const row = (n: number): Record<string, string> => ({
  delivery_ref: `DEL-${2000 + n}`,
  delivered_at: `2026-11-${10 + n}T09:00:00Z`,
  driver: `Driver ${n}`,
  contact_number: `07700 900${100 + n}`,
  letters: "TQ",
  easting: String(30000 + n),
  northing: String(80000 + n),
  depot_code: `DEP-${n % 3}`,
  notes: `Left with a neighbour ${n}`,
});
const column = (name: string, matches: { adapter: string; match_rate: number }[] = []) => ({
  name,
  sample_size: 6,
  null_count: 0,
  distinct_count: 6,
  inferred_type: name === "delivered_at" ? "datetime" : "string",
  type_confidence: 1,
  sample_values: [],
  pattern_matches: matches,
});
export const PROFILE = {
  rows_sampled: 6,
  sample_is_whole_source: true,
  values_masked: false,
  columns: COLUMNS.map((c) =>
    c === "delivered_at"
      ? column(c, [{ adapter: "datetime", match_rate: 1 }, { adapter: "msisdn", match_rate: 0 }])
      : c === "contact_number"
        ? column(c, [{ adapter: "msisdn", match_rate: 0.98 }])
        : column(c),
  ),
  anomalies: [],
};
export const TEMPLATE = {
  entities: [
    { ref: "delivery", pole_class: "Event", type: "Delivery", match_on: null, on_match: "create", properties: {} },
    { ref: "org", pole_class: "Organisation", type: "Organisation", match_on: "company_number", on_match: "reference", properties: {} },
  ],
  edges: [{ type: "SUPPLIED_BY", from: "delivery", to: "org", properties: {} }],
};
/** The editor over "Supplier orders" reading `deliveries.csv`, its profile and its six sample rows. */
export function mapper(
  over: { template?: unknown; masked?: boolean; fail?: Record<string, { status: number; body: unknown }>; person?: Partial<Person>; recipe?: Record<string, unknown>; profile?: unknown } = {},
): Person {
  const me = editor({ pipelines: [supplierOrders({ pipeline: DELIVERIES_GRAPH, row_template: over.template ?? TEMPLATE, source_location: "deliveries.csv", ...over.recipe })], ...over.person });
  const profile = (over.profile ?? PROFILE) as typeof PROFILE;
  return seedPreview(me, { rows: [0, 1, 2, 3, 4, 5].map(row), profile: { ...profile, values_masked: over.masked === true }, masked: over.masked === true, ...(over.fail ? { fail: over.fail } : {}) });
}

