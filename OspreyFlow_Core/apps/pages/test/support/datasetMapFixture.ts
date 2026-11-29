// The dataset map's fixture (slices DM1 and DM2; Scenario DM, rows DM25 onward): "Supplier deliveries", synthetic, with two pipelines
// the reader may see and one, another unit's, that the Conduit keeps from them.
import { ALL_RIGHTS, DATASET, caseRow, person } from "./studioWorld.js";
import type { Person } from "./fakeConduit.js";

export type Node = { id: string; kind: string; label: string; config: Record<string, unknown> };
export const node = (id: string, kind: string, label: string, config: Record<string, unknown> = {}): Node => ({ id, kind, label, config });
export function chain(sources: { id: string; label: string; file: string }[]) {
  return {
    nodes: [node("domain", "domain_model", "Domain model"), ...sources.map((s) => node(s.id, "source", s.label, { source_location: s.file })), node("profile", "profile", "Profile"), node("map", "map", "Map"), node("load", "load", "Load")],
    edges: [...sources.map((s) => ({ source: "domain", target: s.id })), ...sources.map((s) => ({ source: s.id, target: "profile" })), { source: "profile", target: "map" }, { source: "map", target: "load" }],
  };
}
export const item = (ref: string, type: string, pole: string) => ({ ref, type, pole_class: pole, match_on: null, on_match: "create", properties: {} });
export function recipe(id: string, label: string, status: string, sources: { id: string; label: string; file: string }[], template: unknown, over: Record<string, unknown> = {}): Record<string, unknown> {
  return { recipe_id: id, version: 2, status, label, dataset_id: DATASET, owning_unit: "unit-1", created_by: "analyst-1", created_at: "2026-11-20T10:00:00Z", source_location: sources[0]?.file, pipeline: chain(sources), row_template: template, ...over };
}
export const SUPPLIER_ORDERS = recipe(
  "r-supplier-orders",
  "Supplier orders",
  "published",
  [
    { id: "orders", label: "Orders", file: "orders.csv" },
    { id: "suppliers", label: "Suppliers", file: "suppliers.csv" },
  ],
  { entities: [item("org", "Organisation", "Organisation"), item("delivery", "Delivery", "Event")], edges: [{ type: "SUPPLIED_BY", from: "delivery", to: "org", properties: {} }] },
);
export const DEPOT_VISITS = recipe("r-depot-visits", "Depot visits", "draft", [{ id: "visits", label: "Visits", file: "visits.csv" }], {
  entities: [item("depot", "Location", "Location"), item("visit", "Delivery", "Event")],
  edges: [{ type: "AT", from: "visit", to: "depot", properties: {} }],
});
/** Another unit's pipeline: the Conduit does not give it to this reader (the registry is read in the reader's own unit). */
export const HIDDEN_RETURNS = recipe("r-hidden-returns", "Hidden returns", "published", [{ id: "returns", label: "Returns", file: "returns.csv" }], {
  entities: [item("parcel", "Parcel", "Object")],
  edges: [{ type: "RETURNED_BY", from: "parcel", to: "parcel", properties: {} }],
}, { owning_unit: "unit-2" });

export const reader = (over: Partial<Person> = {}): Person =>
  person({ rights: ALL_RIGHTS.filter((r) => r !== "add_ingest_files"), cases: [caseRow({ datasets: ["Supplier deliveries (synthetic)"] })], pipelines: [SUPPLIER_ORDERS, DEPOT_VISITS, HIDDEN_RETURNS], ...over });

