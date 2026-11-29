/**
 * The dataset map drawn on the GOV.UK tree (slice DM1; ADR-140 Amendment 23 point 8; the owner's word of 29 November 2026, which
 * reverses his ruling of 20 November that the map's lines are an enhancement; `spec/09_INGEST_STUDIO.md` §1.2; Scenario DM, rows
 * DM25 to DM38). Above GS2's table, a figure in three columns: the files the dataset's pipelines read, the pipelines, and the
 * domain model's types they write, with a line from each source to each pipeline that reads it and from each pipeline to each type
 * it writes, drawn on the server as plain SVG; and beside it, a table of the same, its scripts-off twin. **No line joins two
 * pipelines** (O12 (a)). Every read is the person's: the registry the frame reads already, and, for a holder of
 * `add_ingest_files` alone, the dataset's sources once, for their registered names (O13 (a)).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a line from a type back to a pipeline, or a source or type left out                                              -> DM25
 *  - a type drawn twice                                                                                                -> DM26
 *  - a hidden pipeline, its type or a count drawn                                                                      -> DM27
 *  - a line only drawn                                                                                                 -> DM28
 *  - a "runs after" line drawn                                                                                         -> DM29
 *  - the sources read made without the right, or its refusal drawn as no sources                                       -> DM30
 *  - a read a source                                                                                                   -> DM31
 *  - an empty figure                                                                                                   -> DM32
 *  - a part of the drawing drawn past the cap                                                                          -> DM33
 *  - the drawing written before a refusal                                                                              -> DM34
 *  - an empty drawing for a failed read                                                                                -> DM35
 *  - a colour, a script, a style or a handler                                                                          -> DM36
 *  - "recipe" on the page                                                                                              -> DM38
 */
import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const open: World[] = [];
async function make(me: Person): Promise<World> {
  const w = await world(me, [], { tree: "govuk" });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PATH = `/studio/dataset-map?case=${CASE_ID}`;
const REFUSED = "The dataset map is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const EMPTY = "No pipeline loads this dataset yet.";

// ------------------------------------------------------------------------------------------------ "Supplier deliveries", synthetic

type Node = { id: string; kind: string; label: string; config: Record<string, unknown> };
const node = (id: string, kind: string, label: string, config: Record<string, unknown> = {}): Node => ({ id, kind, label, config });
function chain(sources: { id: string; label: string; file: string }[]) {
  return {
    nodes: [node("domain", "domain_model", "Domain model"), ...sources.map((s) => node(s.id, "source", s.label, { source_location: s.file })), node("profile", "profile", "Profile"), node("map", "map", "Map"), node("load", "load", "Load")],
    edges: [...sources.map((s) => ({ source: "domain", target: s.id })), ...sources.map((s) => ({ source: s.id, target: "profile" })), { source: "profile", target: "map" }, { source: "map", target: "load" }],
  };
}
const item = (ref: string, type: string, pole: string) => ({ ref, type, pole_class: pole, match_on: null, on_match: "create", properties: {} });
function recipe(id: string, label: string, status: string, sources: { id: string; label: string; file: string }[], template: unknown, over: Record<string, unknown> = {}): Record<string, unknown> {
  return { recipe_id: id, version: 2, status, label, dataset_id: DATASET, owning_unit: "unit-1", created_by: "analyst-1", created_at: "2026-11-20T10:00:00Z", source_location: sources[0]?.file, pipeline: chain(sources), row_template: template, ...over };
}
const SUPPLIER_ORDERS = recipe(
  "r-supplier-orders",
  "Supplier orders",
  "published",
  [
    { id: "orders", label: "Orders", file: "orders.csv" },
    { id: "suppliers", label: "Suppliers", file: "suppliers.csv" },
  ],
  { entities: [item("org", "Organisation", "Organisation"), item("delivery", "Delivery", "Event")], edges: [{ type: "SUPPLIED_BY", from: "delivery", to: "org", properties: {} }] },
);
const DEPOT_VISITS = recipe("r-depot-visits", "Depot visits", "draft", [{ id: "visits", label: "Visits", file: "visits.csv" }], {
  entities: [item("depot", "Location", "Location"), item("visit", "Delivery", "Event")],
  edges: [{ type: "AT", from: "visit", to: "depot", properties: {} }],
});
/** Another unit's pipeline: the Conduit does not give it to this reader (the registry is read in the reader's own unit). */
const HIDDEN_RETURNS = recipe("r-hidden-returns", "Hidden returns", "published", [{ id: "returns", label: "Returns", file: "returns.csv" }], {
  entities: [item("parcel", "Parcel", "Object")],
  edges: [{ type: "RETURNED_BY", from: "parcel", to: "parcel", properties: {} }],
}, { owning_unit: "unit-2" });

const reader = (over: Partial<Person> = {}): Person =>
  person({ rights: ALL_RIGHTS.filter((r) => r !== "add_ingest_files"), cases: [caseRow({ datasets: ["Supplier deliveries (synthetic)"] })], pipelines: [SUPPLIER_ORDERS, DEPOT_VISITS, HIDDEN_RETURNS], ...over });

// ------------------------------------------------------------------------------------------------ reading the drawing

const figureOf = (html: string): string => /<figure class="dataset-map-drawing"[\s\S]*?<\/figure>/.exec(html)?.[0] ?? "";
const boxes = (html: string): { key: string; title: string; href: string; x: number }[] =>
  [...figureOf(html).matchAll(/<a class="[^"]*" data-key="([^"]+)" href="([^"]*)">\s*<title>([^<]*)<\/title>\s*<rect x="(\d+)"/g)].map((m) => ({ key: m[1] as string, href: (m[2] as string).replace(/&amp;/g, "&"), title: (m[3] as string).replace(/&#39;/g, "'"), x: Number(m[4]) }));
const lines = (html: string): string[] => [...figureOf(html).matchAll(/<path class="dataset-map-drawing__line" data-from="([^"]+)" data-to="([^"]+)"/g)].map((m) => `${m[1]} -> ${m[2]}`).sort();
const tableOf = (html: string): string => /<table class="govuk-table dataset-map-drawing__table">[\s\S]*?<\/table>/.exec(html)?.[0] ?? "";
const sourcesReads = (w: World) => w.conduit.calls.filter((c) => c.path === `/v1/datasets/${DATASET}/sources`);

describe("the dataset map drawn (Scenario DM, rows DM25 to DM38)", () => {
  it("DM25: three columns, lines from the sources to the pipelines and from the pipelines to the types, none back", async () => {
    const w = await make(reader());
    const html = (await w.get(PATH)).text;
    expect(textOf(figureOf(html))).toContain("Where this dataset's data comes from and where it goes");
    const drawn = boxes(html);
    const keys = drawn.map((b) => b.key);
    expect(keys).toEqual(expect.arrayContaining(["source:orders.csv", "source:suppliers.csv", "source:visits.csv", "pipeline:r-supplier-orders", "pipeline:r-depot-visits", "type:Organisation", "type:Delivery", "type:Location", "link:SUPPLIED_BY", "link:AT"]));
    // Three columns, left to right: every source left of every pipeline, every pipeline left of every type.
    const col = (prefix: string): number[] => drawn.filter((b) => b.key.startsWith(prefix)).map((b) => b.x);
    expect(Math.max(...col("source:"))).toBeLessThan(Math.min(...col("pipeline:")));
    expect(Math.max(...col("pipeline:"))).toBeLessThan(Math.min(...[...col("type:"), ...col("link:")]));
    expect(lines(html)).toEqual(
      [
        "source:orders.csv -> pipeline:r-supplier-orders",
        "source:suppliers.csv -> pipeline:r-supplier-orders",
        "source:visits.csv -> pipeline:r-depot-visits",
        "pipeline:r-supplier-orders -> type:Organisation",
        "pipeline:r-supplier-orders -> type:Delivery",
        "pipeline:r-supplier-orders -> link:SUPPLIED_BY",
        "pipeline:r-depot-visits -> type:Location",
        "pipeline:r-depot-visits -> type:Delivery",
        "pipeline:r-depot-visits -> link:AT",
      ].sort(),
    );
    // Each box is a link to the map with it chosen (DM2's panel), its title its kind and name.
    const orders = drawn.find((b) => b.key === "pipeline:r-supplier-orders");
    expect(orders?.title).toBe("Pipeline: Supplier orders (deployed)");
    expect(orders?.href).toBe(`/studio/dataset-map?case=${CASE_ID}&dataset=${DATASET}&chosen=pipeline:r-supplier-orders#detail`);
  });

  it("DM25b: a source with no file recorded is its pipeline's own box, said as not recorded: two are never drawn as one", async () => {
    const bare = (id: string, label: string) => ({ ...recipe(id, label, "draft", [], { entities: [], edges: [] }), source_location: null, pipeline: { nodes: [node("n0", "source", "n0"), node("load", "load", "Load")], edges: [{ source: "n0", target: "load" }] } });
    const w = await make(reader({ pipelines: [bare("r-a", "Alpha"), bare("r-b", "Beta")] }));
    const html = (await w.get(PATH)).text;
    const sources = boxes(html).filter((b) => b.key.startsWith("source:"));
    expect(sources.map((b) => b.title)).toEqual(["Source: File not recorded", "Source: File not recorded"]);
    expect(new Set(sources.map((b) => b.key)).size).toBe(2);
    expect(html).not.toContain(">n0<");
  });

  it("DM26: Delivery, written by both, is one box with a line from each", async () => {
    const w = await make(reader());
    const html = (await w.get(PATH)).text;
    expect(boxes(html).filter((b) => b.key === "type:Delivery")).toHaveLength(1);
    expect(lines(html).filter((l) => l.endsWith("-> type:Delivery"))).toHaveLength(2);
  });

  it("DM27: a pipeline the reader may not see is no box and no line, a type only it writes is not drawn, nothing is counted", async () => {
    const w = await make(reader());
    const html = (await w.get(PATH)).text;
    for (const hidden of ["Hidden returns", "returns.csv", "Parcel", "RETURNED_BY", "r-hidden-returns"]) expect(html).not.toContain(hidden);
    expect(textOf(figureOf(html))).not.toMatch(/\bmore\b|\b\d+ (pipelines|sources|types)\b/);
    // A pipeline of another of the case's datasets reaches the page; it is that dataset's map, not this one's.
    const elsewhere = recipe("r-elsewhere", "Elsewhere", "published", [{ id: "e", label: "E", file: "elsewhere.csv" }], { entities: [item("doc", "Document", "Object")], edges: [] }, { dataset_id: "other-dataset" });
    const v = await make(reader({ cases: [caseRow({ datasets: ["Supplier deliveries (synthetic)", "Other (synthetic)"], dataset_ids: [DATASET, "other-dataset"] })], pipelines: [SUPPLIER_ORDERS, elsewhere] }));
    const other = (await v.get(`${PATH}&dataset=${DATASET}`)).text;
    expect(boxes(other).map((b) => b.key)).toContain("pipeline:r-supplier-orders");
    for (const name of ["Elsewhere", "elsewhere.csv", "type:Document"]) expect(figureOf(other) + tableOf(other)).not.toContain(name);
  });

  it("DM28: the table beside it holds every line drawn, a row a pipeline, its name the row's header", async () => {
    const w = await make(reader());
    const html = (await w.get(PATH)).text;
    const table = tableOf(html);
    expect(table).toContain("What each pipeline reads and writes");
    const rows = [...table.matchAll(/<tr class="govuk-table__row"><th scope="row" class="govuk-table__header">([^<]*)<\/th><td class="govuk-table__cell">([\s\S]*?)<\/td><td class="govuk-table__cell">([\s\S]*?)<\/td><\/tr>/g)].map((m) => ({ name: m[1], reads: textOf(m[2] as string), writes: textOf(m[3] as string) }));
    expect(rows.map((r) => r.name)).toEqual(["Depot visits", "Supplier orders"]);
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    // Every line drawn is a cell entry: each source a pipeline reads, each type it writes.
    for (const l of lines(html)) {
      const [from, to] = l.split(" -> ") as [string, string];
      const pipeline = from.startsWith("pipeline:") ? from : to;
      const name = pipeline === "pipeline:r-supplier-orders" ? "Supplier orders" : "Depot visits";
      const other = (from.startsWith("pipeline:") ? to : from).replace(/^(source|type|link):/, "");
      expect(from.startsWith("pipeline:") ? byName[name]?.writes : byName[name]?.reads).toContain(other);
    }
  });

  it("DM29: with an order stored, no line joins two pipelines", async () => {
    const w = await make(reader());
    w.conduit.orders.set(DATASET, { version: 1, saved_by: "analyst-1", saved_at: "2026-11-25T09:00:00Z", runs_after: { "r-depot-visits": ["r-supplier-orders"] } });
    const html = (await w.get(PATH)).text;
    expect(html).toContain("Runs after");
    expect(lines(html).filter((l) => l.startsWith("pipeline:") && l.split(" -> ")[1]?.startsWith("pipeline:"))).toEqual([]);
  });

  it("DM30: without add_ingest_files the sources are the files the pipelines name; the map makes no sources read of its own", async () => {
    const w = await make(reader());
    const html = (await w.get(PATH)).text;
    // The one read is the Studio frame's readiness strip's, refused for this reader; the map adds none, and draws no name from it.
    expect(sourcesReads(w)).toHaveLength(1);
    expect(boxes(html).find((b) => b.key === "source:orders.csv")?.title).toBe("Source: orders.csv");
    expect(textOf(figureOf(html))).not.toMatch(/no sources|cannot be read/i);
  });

  it("DM31: with the right, each registered source's name beside its file, the sources read once", async () => {
    const w = await make(reader({ rights: ALL_RIGHTS, sources: [{ id: "src-orders", dataset_id: DATASET, name: "Orders from suppliers", location: "orders.csv", connector_profile: "csv" }] }));
    const html = (await w.get(PATH)).text;
    // Read once on the page (the frame's read, which the map takes), never once a source.
    expect(sourcesReads(w)).toHaveLength(1);
    expect(boxes(html).find((b) => b.key === "source:orders.csv")?.title).toBe("Source: Orders from suppliers (orders.csv)");
    expect(boxes(html).find((b) => b.key === "source:visits.csv")?.title).toBe("Source: visits.csv");
  });

  it("DM32: a dataset no pipeline loads is GS2's sentence and no figure", async () => {
    const w = await make(reader({ pipelines: [] }));
    const html = (await w.get(PATH)).text;
    expect(textOf(html)).toContain(EMPTY);
    expect(html).not.toContain("dataset-map-drawing");
  });

  it("DM33: past 60 boxes nothing is drawn, said, and the table shows every pipeline", async () => {
    const many = Array.from({ length: 31 }, (_, n) => recipe(`r-many-${n}`, `Pipeline ${String(n).padStart(2, "0")}`, "draft", [{ id: "s", label: "S", file: `file-${n}.csv` }], { entities: [], edges: [] }));
    const w = await make(reader({ pipelines: many }));
    const html = (await w.get(PATH)).text;
    expect(html).not.toContain('<figure class="dataset-map-drawing"');
    expect(textOf(html)).toContain("This map has more than 60 boxes, so it is not drawn: the tables below show every pipeline, what it reads and what it writes.");
    expect([...tableOf(html).matchAll(/<th scope="row"/g)]).toHaveLength(31);
  });

  it("DM34: every refusal is DM8's one sentence, with no box, no line and no name", async () => {
    for (const me of [reader({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") }), reader({ casesDenied: [CASE_ID] })]) {
      const w = await make(me);
      const html = (await w.get(PATH)).text;
      expect(textOf(html)).toContain(REFUSED);
      expect(html).not.toContain("dataset-map-drawing");
      for (const name of ["Supplier orders", "orders.csv", "Organisation"]) expect(html).not.toContain(name);
    }
    const w = await make(reader());
    for (const dataset of ["not-theirs", "no-such-dataset"]) {
      const html = (await w.get(`${PATH}&dataset=${dataset}`)).text;
      expect(textOf(html)).toContain(REFUSED);
      expect(html).not.toContain("dataset-map-drawing");
    }
  });

  it("DM35: a registry read that failed is the alert, and no drawing", async () => {
    const w = await make(reader());
    w.conduit.planted.set(`/v1/investigations/${CASE_ID}/ingest/recipe-registry`, { status: 503, body: { detail: "down" } });
    const html = (await w.get(PATH)).text;
    expect(html).toMatch(/role="alert"/);
    expect(html).not.toContain("dataset-map-drawing");
  });

  it("DM36: tokens alone, by class; no script, no style attribute, no handler", async () => {
    const w = await make(reader());
    const figure = figureOf((await w.get(PATH)).text);
    expect(figure).not.toBe("");
    expect(figure).not.toMatch(/<script\b|\sstyle\s*=|\son[a-z]+\s*=/i);
    expect(figure).not.toMatch(/#[0-9a-fA-F]{3,6}\b|rgb\(|hsl\(/);
    expect(figure).not.toMatch(/\b(fill|stroke)="(?!none|currentColor)/);
  });

  it("DM38: the Studio's words: Pipeline, the domain model, the status words; never recipe", async () => {
    const w = await make(reader());
    const text = textOf(figureOf((await w.get(PATH)).text) + tableOf((await w.get(PATH)).text));
    expect(text).toContain("Pipelines");
    expect(text).toContain("Domain model");
    expect(text).toMatch(/\bdeployed\b/);
    expect(text).toMatch(/\bdraft\b/);
    expect(text).not.toMatch(/recipe/i);
  });
});
