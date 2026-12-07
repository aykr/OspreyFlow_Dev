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
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { DEPOT_VISITS, HIDDEN_RETURNS, SUPPLIER_ORDERS, item, node, reader, recipe } from "../support/datasetMapFixture.js";
import { ALL_RIGHTS, CASE_ID, DATASET, NOT_THE_UNITS, caseRow, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";
import { submit } from "../kit/scriptsOff.js";
import { checkPage } from "../kit/pageRules.js";
import { worldPage } from "../support/worldPage.js";

const open: World[] = [];
async function make(me: Person): Promise<World> {
  const w = await world(me, [], { tree: "govuk" });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PATH = `/studio/dataset-map?dataset=${DATASET}`;
const REFUSED = "The dataset map is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const EMPTY = "No pipeline loads this dataset yet.";

// ------------------------------------------------------------------------------------------------ reading the drawing

const figureOf = (html: string): string => /<figure class="dataset-map-drawing"[\s\S]*?<\/figure>/.exec(html)?.[0] ?? "";
const boxes = (html: string): { key: string; title: string; href: string; x: number }[] =>
  [...figureOf(html).matchAll(/<a class="[^"]*" id="box-[^"]*" data-key="([^"]+)" href="([^"]*)"[^>]*>\s*<title>([^<]*)<\/title>\s*<rect x="(\d+)"/g)].map((m) => ({ key: m[1] as string, href: (m[2] as string).replace(/&amp;/g, "&"), title: (m[3] as string).replace(/&#39;/g, "'"), x: Number(m[4]) }));
const lines = (html: string): string[] => [...figureOf(html).matchAll(/<path class="dataset-map-drawing__line[^"]*" data-from="([^"]+)" data-to="([^"]+)"/g)].map((m) => `${m[1]} -> ${m[2]}`).sort();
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
    // Deployed and never run: said so (batch 1, slice 16).
    expect(orders?.title).toBe("Pipeline: Supplier orders (deployed), not run");
    expect(orders?.href).toBe(`/studio/dataset-map?dataset=${DATASET}&chosen=pipeline:r-supplier-orders#detail`);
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
    const other = (await v.get(PATH)).text;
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
    // The frame does not ask for what the person's rights say the Conduit will refuse (the F1 look, finding 4).
    expect(sourcesReads(w)).toHaveLength(0);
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

  it("DM32: a dataset no pipeline loads is drawn all the same: its registered sources, its model's types and Add a pipeline (slice 3)", async () => {
    const w = await make(reader({ rights: ALL_RIGHTS, pipelines: [], sources: [{ id: "src-orders", dataset_id: DATASET, name: "Orders from suppliers", location: "orders.csv", connector_profile: "csv" }] }));
    const html = (await w.get(PATH)).text;
    expect(textOf(html)).toContain(EMPTY);
    const keys = boxes(html).map((b) => b.key);
    expect(keys).toEqual(expect.arrayContaining(["source:orders.csv", "type:Person", "type:Vehicle", "type:Location", "add:pipeline"]));
    expect(keys.filter((k) => k.startsWith("pipeline:"))).toEqual([]);
    expect(lines(html)).toEqual([]);
    expect(textOf(html)).toContain("0 of 3 types in the domain model are mapped.");
  });

  it("DM33: past 150 boxes nothing is drawn, said, and the table shows every pipeline (ruling R7)", async () => {
    // 76 pipelines, each reading its own file and writing nothing: 152 boxes, two past the limit.
    const many = Array.from({ length: 76 }, (_, n) => recipe(`r-many-${n}`, `Pipeline ${String(n).padStart(2, "0")}`, "draft", [{ id: "s", label: "S", file: `file-${n}.csv` }], { entities: [], edges: [] }));
    const w = await make(reader({ pipelines: many }));
    const html = (await w.get(PATH)).text;
    expect(html).not.toContain('<figure class="dataset-map-drawing"');
    expect(textOf(html)).toContain("This map has more than 150 boxes, so it is not drawn: the tables below show every pipeline, what it reads and what it writes.");
    expect([...tableOf(html).matchAll(/<th scope="row"/g)]).toHaveLength(76);
  });

  it("DM33b: the seeded dataset's shape (19 files, 19 pipelines, 8 item types, 19 link types: 65 boxes) is drawn whole (ruling R7)", async () => {
    const types = Array.from({ length: 8 }, (_, n) => `Type${n}`);
    const seeded = Array.from({ length: 19 }, (_, n) =>
      recipe(`r-seed-${n}`, `Seeded ${String(n).padStart(2, "0")}`, "published", [{ id: "s", label: "S", file: `seed-${n}.csv` }], {
        entities: [item("a", types[n % 8] as string, "Object"), item("b", types[(n + 1) % 8] as string, "Object")],
        edges: [{ type: `LINK_${n}`, from: "a", to: "b", properties: {} }],
      }),
    );
    const w = await make(reader({ pipelines: seeded }));
    const html = (await w.get(PATH)).text;
    expect(html).toContain('<figure class="dataset-map-drawing"');
    // The seeded shape's 65, and the fake deployment's three model types no seeded pipeline writes (slice 2: the whole model).
    // And Add a pipeline (slice 3).
    expect(boxes(html)).toHaveLength(69);
  });

  it("DM34: every refusal is DM8's one sentence, with no box, no line and no name", async () => {
    for (const me of [reader({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") }), reader({ datasetsDenied: [DATASET] })]) {
      const w = await make(me);
      const html = (await w.get(PATH)).text;
      expect(textOf(html)).toContain(REFUSED);
      expect(html).not.toContain("dataset-map-drawing");
      for (const name of ["Supplier orders", "orders.csv", "Organisation"]) expect(html).not.toContain(name);
    }
    const w = await make(reader());
    // A dataset not of the unit's is the frame's one refusal (R102, FC14), with no drawing.
    for (const dataset of ["not-theirs", "no-such-dataset"]) {
      const html = (await w.get(`/studio/dataset-map?dataset=${dataset}`)).text;
      expect(textOf(html)).toContain(NOT_THE_UNITS);
      expect(html).not.toContain("dataset-map-drawing");
    }
  });

  it("DM35: a registry read that failed is the alert, and no drawing", async () => {
    const w = await make(reader());
    w.conduit.planted.set(`/v1/datasets/${DATASET}/ingest/recipe-registry`, { status: 503, body: { detail: "down" } });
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

describe("the whole domain model on the map (batch 1, slice 2; gaps rows 16 and 17; ruling R9)", () => {
  /** The dataset's own types, as its live model adds them: a Wharf no pipeline writes, and a link to it. */
  const OWN = {
    entity_types: [{ name: "Wharf", pole_class: "location", channel: "ochre", shape: "pin", identifiers: [], properties: [] }],
    edge_types: [{ name: "MOORED_AT", from: ["Vehicle"], to: ["Wharf"], directed: true, basis: "direct" }],
  };
  const titleOf = (html: string, key: string): string => boxes(html).find((b) => b.key === key)?.title ?? "";
  const ontologyReads = (w: World) => w.conduit.calls.filter((c) => c.path === `/v1/datasets/${DATASET}/ontology`);

  it("DM50: every type of the dataset's model is drawn, each mapped or not mapped yet, and the map says how many are mapped", async () => {
    const w = await make(reader({ ownTypes: { [DATASET]: OWN } }));
    const html = (await w.get(PATH)).text;
    const keys = boxes(html).map((b) => b.key);
    // The model's types (the fake deployment's Person, Vehicle and Location, and the dataset's own Wharf and MOORED_AT) are drawn ...
    expect(keys).toEqual(expect.arrayContaining(["type:Person", "type:Vehicle", "type:Location", "type:Wharf", "link:MOORED_AT"]));
    // ... each said as mapped or not, in words.
    expect(titleOf(html, "type:Location")).toBe("Domain model item: Location (location), mapped");
    expect(titleOf(html, "type:Wharf")).toBe("Domain model item: Wharf (location), not mapped yet");
    expect(titleOf(html, "link:MOORED_AT")).toBe("Domain model link: MOORED_AT, not mapped yet");
    // Only Location of the model's five is written by a pipeline the reader sees.
    expect(textOf(html)).toContain("1 of 5 types in the domain model are mapped.");
    // No line runs to a type nothing writes.
    expect(lines(html).filter((l) => l.endsWith("type:Wharf") || l.endsWith("link:MOORED_AT"))).toEqual([]);
  });

  it("DM51: the model is read as the person, from the dataset's own ontology (R9: who may open the map may read its types)", async () => {
    const w = await make(reader({ ownTypes: { [DATASET]: OWN } }));
    await w.get(PATH);
    expect(ontologyReads(w)).toHaveLength(1);
    expect(ontologyReads(w).every((c) => String(c.headers["authorization"]).startsWith("Bearer "))).toBe(true);
    expect(w.conduit.calls.map((c) => c.path)).not.toContain("/v1/ontology");
  });

  it("DM52: a type only a pipeline the reader may not see writes is drawn as not mapped yet, with no line, and not counted as mapped", async () => {
    const parcel = { name: "Parcel", pole_class: "object", channel: "jade", shape: "triangle", identifiers: [], properties: [] };
    const w = await make(reader({ ownTypes: { [DATASET]: { entity_types: [parcel], edge_types: [] } } }));
    const html = (await w.get(PATH)).text;
    expect(titleOf(html, "type:Parcel")).toBe("Domain model item: Parcel (object), not mapped yet");
    expect(lines(html).filter((l) => l.endsWith("type:Parcel"))).toEqual([]);
    for (const hidden of ["Hidden returns", "returns.csv", "RETURNED_BY", "r-hidden-returns"]) expect(html).not.toContain(hidden);
    expect(textOf(html)).toContain("1 of 4 types in the domain model are mapped.");
  });

  it("DM53: a model that could not be read is said; the pipelines' own types are still drawn, and no count is given", async () => {
    const w = await make(reader());
    w.conduit.planted.set(`/v1/datasets/${DATASET}/ontology`, { status: 500, body: {} });
    const html = (await w.get(PATH)).text;
    expect(textOf(html)).toContain("The domain model's types could not be read just now, so only the types a pipeline writes are drawn. Try again in a few minutes.");
    expect(boxes(html).map((b) => b.key)).toEqual(expect.arrayContaining(["type:Location", "type:Delivery"]));
    expect(boxes(html).map((b) => b.key)).not.toContain("type:Person");
    expect(textOf(html)).not.toMatch(/types in the domain model are mapped/);
  });
});

describe("Add a pipeline on the map (batch 1, slice 3; gaps rows 18 and 20)", () => {
  const CONNECT = `/studio/connect?dataset=${DATASET}`;
  const addBox = (html: string) => boxes(html).find((b) => b.key === "add:pipeline");

  it("DM54: Add a pipeline closes the pipeline column, a link to a new pipeline's Connect form, said in words", async () => {
    const w = await make(reader());
    const html = (await w.get(PATH)).text;
    const add = addBox(html);
    expect(add?.title).toBe("Add a pipeline");
    expect(add?.href).toBe(CONNECT);
    // Below every pipeline, in the pipelines' column.
    const pipelines = boxes(html).filter((b) => b.key.startsWith("pipeline:"));
    expect(add?.x).toBe(pipelines[0]?.x);
    // The twin with scripts off and for a screen reader: a plain link under the drawing.
    expect(html).toMatch(new RegExp(`<a[^>]*href="${CONNECT.replace(/[?]/g, "\\?")}"[^>]*>Add a pipeline</a>`));
  });

  it("DM55: Add a pipeline is offered only to a holder of Edit pipelines", async () => {
    const w = await make(reader({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines" && r !== "add_ingest_files") }));
    const html = (await w.get(PATH)).text;
    expect(addBox(html)).toBeUndefined();
    // The map's own place offers no Connect; Load data's side navigation still names the Connect page, which says in words
    // what right it needs (presentation, never a gate: FE9, as Rules and alerts' tree).
    const place = /<div class="studio-place">([\s\S]*?)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
    expect(place).not.toContain(CONNECT);
  });

  it("DM56: a source chosen offers Add a pipeline from this source, which opens Connect with that file chosen", async () => {
    const w = await make(reader({ rights: ALL_RIGHTS, sources: [{ id: "src-orders", dataset_id: DATASET, name: "Orders from suppliers", location: "orders.csv", connector_profile: "csv" }] }));
    const html = (await w.get(`${PATH}&chosen=source:orders.csv`)).text;
    const href = `${CONNECT}&source=orders.csv`;
    expect(html).toContain(`href="${href.replace(/&/g, "&amp;")}"`);
    expect(textOf(html)).toContain("Add a pipeline from this source");
    const connect = (await w.get(href)).text;
    // Chosen as the file on the server when the case lists it, or typed as its path when it does not.
    const doc = new JSDOM(connect).window.document;
    const radio = doc.querySelector<HTMLInputElement>("input[name='source_file'][value='orders.csv']");
    const typed = doc.querySelector<HTMLInputElement>("input[name='source_typed']");
    expect(radio?.hasAttribute("checked") === true || typed?.getAttribute("value") === "orders.csv").toBe(true);
  });
});

describe("the drawing leads the map, its detail beside it (batch 1, slice 4; gaps rows 15, 19 and 20)", () => {
  const boxClass = (html: string, key: string): string => new RegExp(`<a class="([^"]*)" id="box-[^"]*" data-key="${key.replace(/[.:]/g, "\\$&")}"`).exec(figureOf(html))?.[1] ?? "";
  const lineClass = (html: string, from: string, to: string): string => new RegExp(`<path class="([^"]*)" data-from="${from.replace(/[.:]/g, "\\$&")}" data-to="${to.replace(/[.:]/g, "\\$&")}"`).exec(figureOf(html))?.[1] ?? "";

  it("DM57: the drawing comes first, before the table of pipelines, the order and the load", async () => {
    const w = await make(reader());
    const html = (await w.get(PATH)).text;
    const at = (needle: string): number => html.indexOf(needle);
    expect(at('<figure class="dataset-map-drawing"')).toBeGreaterThan(0);
    expect(at('<figure class="dataset-map-drawing"')).toBeLessThan(at("Pipelines loading"));
    expect(at('<figure class="dataset-map-drawing"')).toBeLessThan(at("Load this dataset"));
  });

  it("DM58: the chosen box's detail is beside the drawing; the box is marked, what it joins stays, the rest is faded", async () => {
    const w = await make(reader());
    const html = (await w.get(`${PATH}&chosen=pipeline:r-depot-visits`)).text;
    const layout = /<div class="dataset-map-layout">([\s\S]*?)<\/aside>/.exec(html)?.[1] ?? "";
    expect(layout).toContain('<figure class="dataset-map-drawing"');
    expect(layout).toContain('<aside class="dataset-map-panel" id="detail"');
    expect(boxClass(html, "pipeline:r-depot-visits")).toContain("dataset-map-drawing__box--chosen");
    // What it reads and writes stays; what it does not touch is faded.
    for (const joined of ["source:visits.csv", "type:Location", "type:Delivery", "link:AT"]) expect(boxClass(html, joined)).not.toContain("--faded");
    for (const apart of ["pipeline:r-supplier-orders", "source:orders.csv", "type:Organisation", "link:SUPPLIED_BY"]) expect(boxClass(html, apart)).toContain("dataset-map-drawing__box--faded");
    expect(lineClass(html, "pipeline:r-depot-visits", "type:Location")).not.toContain("--faded");
    expect(lineClass(html, "pipeline:r-supplier-orders", "type:Organisation")).toContain("dataset-map-drawing__line--faded");
    // Nothing is faded with no box chosen.
    expect((await w.get(PATH)).text).not.toContain("--faded");
  });

  it("DM59: a filter narrows the pipelines drawn and says what it leaves out; the table below still lists every pipeline", async () => {
    const w = await make(reader());
    const html = (await w.get(`${PATH}&pipelines=orders`)).text;
    const drawn = boxes(html).filter((b) => b.key.startsWith("pipeline:")).map((b) => b.key);
    expect(drawn).toEqual(["pipeline:r-supplier-orders"]);
    expect(textOf(html)).toContain("Showing 1 of the 2 pipelines you can see: those whose name holds “orders”.");
    expect(html).toMatch(/<a[^>]*href="[^"]*dataset-map\?dataset=[^"]*"[^>]*>Show every pipeline<\/a>/);
    expect([...tableOf(html).matchAll(/<th scope="row"/g)]).toHaveLength(2);
    // Unfiltered, nothing is said of a filter.
    expect(textOf((await w.get(PATH)).text)).not.toContain("Showing");
  });

  it("DM60: the filter works with scripts off, and the map keeps every every-page rule", async () => {
    const w = await make(reader());
    const page = await worldPage(w, PATH);
    await checkPage(page);
    const filtered = await submit(page, { button: "Filter the pipelines" }, { pipelines: "visits" });
    expect(boxes(filtered.html).filter((b) => b.key.startsWith("pipeline:")).map((b) => b.key)).toEqual(["pipeline:r-depot-visits"]);
    await checkPage(filtered);
    await checkPage(await worldPage(w, `${PATH}&chosen=pipeline:r-depot-visits`));
  }, 20_000); // Three passes of the accessibility check, each a full page.
});

describe("after a load, each pipeline says how it went (batch 1, slice 16; gaps row 27)", () => {
  const titleOf = (html: string, key: string): string => boxes(html).find((b) => b.key === key)?.title ?? "";

  it("DM68: a deployed pipeline's box says, in words, that its last run ran or failed; one not deployed says not run", async () => {
    const w = await make(reader({ runs: { "r-supplier-orders": [{ run_id: "x", started_at: "2026-12-02T09:05:00Z", outcome: "failed" }] } }));
    const html = (await w.get(PATH)).text;
    expect(titleOf(html, "pipeline:r-supplier-orders")).toBe("Pipeline: Supplier orders (deployed), last run failed");
    expect(titleOf(html, "pipeline:r-depot-visits")).toBe("Pipeline: Depot visits (draft), not run");
    const ok = await make(reader({ runs: { "r-supplier-orders": [{ run_id: "y", started_at: "2026-12-02T10:05:00Z", outcome: "succeeded" }] } }));
    expect(titleOf((await ok.get(PATH)).text, "pipeline:r-supplier-orders")).toBe("Pipeline: Supplier orders (deployed), last run ran");
  });

  it("DM69: a run the reader may not read is not said either way", async () => {
    const w = await make(reader({ runs: { "r-supplier-orders": [{ run_id: "x", started_at: "2026-12-02T09:05:00Z", outcome: "failed" }] } }));
    w.conduit.planted.set(`/v1/datasets/${DATASET}/ingest/recipes/r-supplier-orders/runs`, { status: 403, body: { detail: "Missing right" } });
    expect(titleOf((await w.get(PATH)).text, "pipeline:r-supplier-orders")).toBe("Pipeline: Supplier orders (deployed)");
  });
});
