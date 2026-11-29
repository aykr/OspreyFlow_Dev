/**
 * The pipeline editor chain's test world (slice IS4b, the chain's first part; each later part extends this file, and none edits
 * `fakeConduit.ts`): a synthetic pipeline, "Supplier orders", with a step of every kind, the person who holds its case, and the
 * GOV.UK pages service started on the Studio's fake Conduit for the browser cases. The fake refuses what the real routes refuse,
 * in their order (`fakeConduit.ts`'s one-pipeline read: no bearer, then Edit pipelines, then the case, then the pipeline, which
 * another unit's, another dataset's and one that does not exist are all told does not exist). Synthetic throughout (rule 9):
 * suppliers, orders and deliveries.
 */
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import type { Assets, Govuk } from "../govuk/helpServer.js";
import { fakeConduit } from "./fakeConduit.js";
import type { CaseRow, Person } from "./fakeConduit.js";
import { generateSecret } from "./secret.js";
import { CASE_ID, DATASET, bearer, caseRow, person } from "./studioWorld.js";

export { CASE_ID, DATASET };
export const EDITOR_DATASET_NAME = "Supplier deliveries (synthetic)";
export const PIPELINE_ID = "r-supplier-orders";

export type Node = { id: string; kind: string; label: string; config: Record<string, unknown> };
export const node = (id: string, kind: string, label: string, config: Record<string, unknown> = {}): Node => ({ id, kind, label, config });
export const edge = (source: string, target: string) => ({ source, target });

/** Every kind of step, as the Conduit keeps them: the canonical stages and each staging step, its record its `config`. */
export const STEPS = {
  domain: node("domain", "domain_model", "Domain model", { pack: "pole" }),
  orders: node("orders", "source", "Orders", { connector_profile: "csv", source_location: "orders.csv", source_id: "src-orders" }),
  suppliers: node("suppliers", "source", "Suppliers", { connector_profile: "csv", source_location: "suppliers.csv" }),
  profile: node("profile", "profile", "Profile"),
  join: node("join_suppliers", "join", "Orders with suppliers", {
    left: "orders",
    right: "suppliers",
    left_key: "supplier_code",
    right_key: "code",
    how: "left",
    add: [{ column: "supplier_name", as: "supplier" }, { column: "region" }],
  }),
  filter: node("filter_open", "filter", "Open orders", { input: "join_suppliers", keep: [{ field: "status", equals: "open" }, { field: "supplier", is: "not_null" }] }),
  lookup: node("lookup_depot", "lookup", "Depot names", { input: "filter_open", list: "depots", on: "depot_code", add: [{ column: "depot_name" }] }),
  derive: node("derive_total", "derive", "Order total", { input: "lookup_depot", column: "total", operation: "arithmetic", columns: ["quantity"], settings: { op: "multiply", constant: "4" } }),
  union: node("union_all", "union", "All deliveries", { inputs: ["derive_total", "suppliers"] }),
  dedupe: node("dedupe_orders", "dedupe", "One row an order", { input: "union_all", on: ["order_ref"] }),
  sql: node("sql_late", "sql", "Late deliveries", { inputs: ["dedupe_orders"], select: "SELECT _ref, order_ref FROM dedupe_orders WHERE days_late > 3", summary: "Keeps the deliveries more than three days late." }),
  fuzzy: node("fuzzy_names", "fuzzy_match", "Supplier names", {
    left: "sql_late",
    right: "suppliers",
    compare: [{ left: "supplier", right: "supplier_name", method: "jaro_winkler" }],
    block_on: [{ left: "region", right: "region", method: "exact" }],
    threshold: 0.85,
    add: [{ column: "code" }],
    same_as: { left: "org", right: "org_matched" },
  }),
  map: node("map", "map", "Map"),
  load: node("load", "load", "Load", { dataset_id: DATASET }),
  stranger: node("stranger", "teleport", "Something new", { beam: "up" }),
};

const ORDER = ["domain", "orders", "suppliers", "profile", "join", "filter", "lookup", "derive", "union", "dedupe", "sql", "fuzzy", "map", "load"] as const;

/** "Supplier orders": orders joined with suppliers, filtered, looked up, derived, stacked, deduplicated, then expert steps, Map and load. */
export const ORDERS_GRAPH = {
  nodes: ORDER.map((key) => STEPS[key]),
  edges: [
    edge("domain", "orders"),
    edge("domain", "suppliers"),
    edge("orders", "profile"),
    edge("profile", "join_suppliers"),
    edge("suppliers", "join_suppliers"),
    edge("join_suppliers", "filter_open"),
    edge("filter_open", "lookup_depot"),
    edge("lookup_depot", "derive_total"),
    edge("derive_total", "union_all"),
    edge("suppliers", "union_all"),
    edge("union_all", "dedupe_orders"),
    edge("dedupe_orders", "sql_late"),
    edge("sql_late", "fuzzy_names"),
    edge("suppliers", "fuzzy_names"),
    edge("fuzzy_names", "map"),
    edge("map", "load"),
  ],
};

/** The row template: an Organisation used or created, matched on its code, a Location created, and the link between them. */
export const TEMPLATE = {
  entities: [
    { ref: "org", pole_class: "Organisation", type: "Organisation", match_on: "identifier", on_match: "reference", properties: {} },
    { ref: "depot", pole_class: "Location", type: "Depot", match_on: null, on_match: "create", properties: {} },
  ],
  edges: [{ type: "SUPPLIES", from: "org", to: "depot", properties: {} }],
};

/** One pipeline as `StudioRecipeDraft` serialises it, every required field present. */
export function supplierOrders(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    recipe_id: PIPELINE_ID,
    version: 2,
    status: "draft",
    label: "Supplier orders",
    dataset_id: DATASET,
    owning_unit: "unit-1",
    created_by: "analyst-1",
    created_at: "2026-11-20T10:00:00Z",
    ready_for_profile: true,
    source_location: "orders.csv",
    handling: {},
    legal_basis: "Synthetic basis",
    row_template: TEMPLATE,
    pipeline: ORDERS_GRAPH,
    ...over,
  };
}

export function editorCase(over: Partial<CaseRow> = {}): CaseRow {
  return caseRow({ datasets: [EDITOR_DATASET_NAME], ...over });
}

/** The person who edits pipelines: their case, and "Supplier orders" (or the pipelines given). */
export function editor(over: Partial<Person> = {}): Person {
  return person({ cases: [editorCase()], pipelines: [supplierOrders()], ...over });
}

/** The GOV.UK pages service on the fake Conduit, for the browser cases: `editor()` signed in, on a free port. */
export async function startEditorService(assets: Assets, me: Person = editor()): Promise<Govuk & { me: Person }> {
  const token = me.token || bearer();
  const conduit = await fakeConduit([{ ...me, token }]);
  const said: string[] = [];
  const io = { log: () => undefined, error: (message: string) => void said.push(message), exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://pages.example.org",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-editor-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error(`the pages server did not start: ${said.join(" ")}`);
  return {
    me,
    base: `http://127.0.0.1:${running.port}`,
    stop: async () => {
      await running.stop();
      await conduit.stop();
    },
  };
}
