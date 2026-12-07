/**
 * Editing a pipeline by form on the GOV.UK tree (slice IS4c1; ADR-140 Amendments 12, 22 and 23; the owner's O7 (a);
 * `spec/09_INGEST_STUDIO.md` §1.5; Scenario PE):
 *
 *   GET  /studio/pipelines?dataset=<dataset>&pipeline=<pipeline>&view=edit   the editor, its working copy the stored pipeline
 *   POST /studio/pipelines   `_csrf`, `case`, `pipeline`, `working`, `base`, `changes`, `action`, and the action's own fields
 *
 * The working copy is a `PipelineGraph` carried in the page (`working`), re-judged by the Conduit and never trusted; each form posts
 * it with one edit, which the page applies with `glass-shared`'s `pipelineEdit.ts`, then asks the staging preview for what the save
 * gate would refuse. Save sends it with `PUT …/pipeline` once the stored pipeline is still `base`, the graph the editing began from.
 * The fake (`pipelineEditorConduit.ts`) refuses as the save, the staging preview, the sources list and the offered lists do.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a source added alone, without its branch                                                                          -> PE1
 *  - Map left reading the source once a step reads it                                                                  -> PE2
 *  - a condition with two tests                                                                                        -> PE3
 *  - a list or an adapter offered that the catalogue does not                                                          -> PE4
 *  - a setting another operation reads                                                                                 -> PE5
 *  - a save of anything but the working copy, or without a banner                                                      -> PE6
 *  - a refused save losing the copy                                                                                    -> PE7
 *  - a tampered copy sent on                                                                                           -> PE8
 *  - the root, or a source a step reads, removed                                                                       -> PE9
 *  - a source offered without the right to add files, or a count of them                                               -> PE10
 *  - an editor for a person the Conduit would refuse; a forged save not sent, or not said                              -> PE11
 *  - an edit taken without the anti-forgery token                                                                      -> PE12
 *  - a gate that could not be asked drawn as nothing to fix                                                            -> PE13
 *  - "recipe" in the words                                                                                             -> PE17
 *  - a save over a pipeline changed meanwhile                                                                          -> PE18
 */
import type * as Real from "@ospreyflow/glass-shared";
import { afterEach, describe, expect, it } from "vitest";

import type * as Stub from "../../server/types/glassShared.js";

import { CASE_ID, EMPTY_GRAPH, ORDERS_GRAPH, PIPELINE_ID, editor, editorCase, editorConduit, supplierOrders } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, DATASET, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const open: World[] = [];
async function make(me: Person = editor()): Promise<World> {
  const w = await world(me, [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PIPELINE = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`;
const EDIT = `${PIPELINE}&view=edit`;
const PUT_PATH = `/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}/pipeline`;
type Graph = { nodes: { id: string; kind: string; label: string; config?: Record<string, unknown> }[]; edges: { source: string; target: string }[] };

const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const editorOf = (html: string): string => /<section class="pipeline-editor" id="editor"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const hidden = (html: string, name: string): string | undefined => {
  const m = new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(editorOf(html));
  return m === null ? undefined : decode(m[1] as string);
};
const workingOf = (html: string): Graph => JSON.parse(hidden(html, "working") ?? "null") as Graph;
const edgeSet = (g: Graph): string[] => g.edges.map((e) => `${e.source}→${e.target}`).sort();
const puts = (w: World) => w.conduit.calls.filter((c) => c.method === "PUT" && c.path === PUT_PATH);
const stored = (w: World): unknown => (w.me.pipelines ?? [])[0]?.["pipeline"];

/** The fields the editor's form sends with its working copy, from a page: what a browser posts back. */
function carried(html: string): Record<string, string> {
  return { dataset: DATASET, pipeline: PIPELINE_ID, working: hidden(html, "working") ?? "", base: hidden(html, "base") ?? "", changes: hidden(html, "changes") ?? "" };
}
async function act(w: World, html: string, fields: Record<string, string>): Promise<{ status: number; text: string; location?: string }> {
  const res = await w.post("/studio/pipelines", { ...carried(html), ...fields });
  return { status: res.status, text: res.text, ...(res.headers["location"] ? { location: String(res.headers["location"]) } : {}) };
}
const gateOf = (html: string): string[] =>
  [...(/<ul class="govuk-list govuk-list--bullet pipeline-editor__gate">([\s\S]*?)<\/ul>/.exec(editorOf(html))?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => decode(m[1] as string));
// A choice among few is radios, among many a select (REQ-006; batch 1, slice 17): its choices either way, in order.
const optionsOf = (html: string, name: string): string[] => {
  const select = new RegExp(`<select class="govuk-select" id="[^"]*" name="${name}"[^>]*>([\\s\\S]*?)</select>`).exec(editorOf(html));
  if (select) return [...(select[1] ?? "").matchAll(/<option value="([^"]*)"/g)].map((m) => decode(m[1] as string));
  return [...editorOf(html).matchAll(new RegExp(`<input class="govuk-radios__input" id="[^"]*" name="${name}" type="radio" value="([^"]*)"`, "g"))].map((m) => decode(m[1] as string));
};

const empty = (): Person => editor({ pipelines: [supplierOrders({ pipeline: EMPTY_GRAPH, row_template: null })] });

describe("editing a pipeline by form on the GOV.UK tree (Scenario PE)", () => {
  it("PE1: adding a source to an empty draft adds React's whole branch, counts the change, and says what the gate would refuse", async () => {
    const w = await make(empty());
    const page = await w.get(EDIT);
    expect(page.status).toBe(200);
    expect(workingOf(page.text)).toEqual(EMPTY_GRAPH);
    const added = await act(w, page.text, { action: "add", add: "source:src-deliveries", reads: "" });
    expect(added.status).toBe(200);
    const g = workingOf(added.text);
    expect(g.nodes.map((n) => n.kind)).toEqual(["domain_model", "source", "profile", "map", "load"]);
    const source = g.nodes[1] as Graph["nodes"][number];
    expect(source).toMatchObject({ label: "Deliveries", config: { connector_profile: "csv", source_location: "deliveries.csv", source_id: "src-deliveries" } });
    expect(edgeSet(g)).toContain(`domain→${source.id}`);
    expect(textOf(editorOf(added.text))).toContain("Not saved yet: 1 change");
    // With no step, the gate cannot be asked without saving (the staging preview answers only for a step), and the page says so.
    expect(textOf(editorOf(added.text))).toContain("The save gate is asked once the pipeline has a transformation. Save the pipeline asks it too.");
    expect(puts(w)).toHaveLength(0);
  });

  it("PE2: adding a Filter reading the source makes it read the source, and Map then reads the Filter", async () => {
    const w = await make(empty());
    let page = (await act(w, (await w.get(EDIT)).text, { action: "add", add: "source:src-deliveries", reads: "" })).text;
    const source = workingOf(page).nodes[1]?.id as string;
    expect(optionsOf(page, "reads")).toContain(source);
    page = (await act(w, page, { action: "add", add: "step:filter", reads: source })).text;
    const g = workingOf(page);
    const filter = g.nodes.find((n) => n.kind === "filter");
    expect(filter?.config?.["input"]).toBe(source);
    const map = g.nodes.find((n) => n.kind === "map")?.id as string;
    expect(edgeSet(g)).toContain(`${filter?.id}→${map}`);
    expect(edgeSet(g)).not.toContain(`${source}-profile→${map}`);
    expect(textOf(editorOf(page))).toContain("Not saved yet: 2 changes");
    // Now there is a step, the gate is asked, and its words name what is not set.
    expect(gateOf(page)).toContain("step 'Filter': keep is not set");
  });

  it("PE3: a Filter set to keep status equals delivered holds exactly {field, equals}", async () => {
    const w = await make();
    let page = (await act(w, (await w.get(EDIT)).text, { action: "open:filter_open" })).text;
    expect(editorOf(page)).toContain("Apply step settings");
    page = (await act(w, page, { action: "apply:filter_open", s_label: "Delivered orders", s_input: "join_suppliers", c1_field: "status", c1_test: "equals", c1_value: "delivered", c2_field: "", c2_test: "not_null", c2_value: "x" })).text;
    const filter = workingOf(page).nodes.find((n) => n.id === "filter_open");
    expect(filter?.label).toBe("Delivered orders");
    expect(filter?.config).toEqual({ input: "join_suppliers", keep: [{ field: "status", equals: "delivered" }] });
    // "is one of" splits its values; "has a value" sends no value at all.
    page = (await act(w, page, { action: "apply:filter_open", s_label: "Delivered orders", s_input: "join_suppliers", c1_field: "status", c1_test: "in", c1_value: "delivered|returned", c2_field: "supplier", c2_test: "not_null", c2_value: "ignored" })).text;
    expect(workingOf(page).nodes.find((n) => n.id === "filter_open")?.config?.["keep"]).toEqual([{ field: "status", in: ["delivered", "returned"] }, { field: "supplier", is: "not_null" }]);
  });

  it("PE4: a Lookup's list is chosen from the offered lists alone, and its normalising from the text adapters alone", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:lookup_depot" })).text;
    expect(optionsOf(page, "s_list")).toEqual(["", "list-depots"]);
    expect(optionsOf(page, "s_normalise")).toEqual(["", "account_ref", "email", "iban", "imei", "imsi", "msisdn", "postcode"]);
    const set = (await act(w, page, { action: "apply:lookup_depot", s_label: "Depot names", s_input: "filter_open", s_list: "list-depots", s_on: "depot_code", s_normalise: "postcode", a1_column: "depot_name", a1_as: "" })).text;
    expect(workingOf(set).nodes.find((n) => n.id === "lookup_depot")?.config).toEqual({ input: "filter_open", list: "list-depots", on: "depot_code", normalise: "postcode", add: [{ column: "depot_name" }] });
    // A value outside the catalogue, forged, is not taken: the copy is unchanged and the words say why.
    for (const forged of [{ s_list: "list-of-another-dataset" }, { s_normalise: "grid_ref" }, { s_normalise: "split" }]) {
      const res = await act(w, set, { action: "apply:lookup_depot", s_label: "Depot names", s_input: "filter_open", s_list: "list-depots", s_on: "depot_code", s_normalise: "", a1_column: "depot_name", ...forged });
      expect(res.status, JSON.stringify(forged)).toBe(422);
      expect(workingOf(res.text)).toEqual(workingOf(set));
    }
  });

  it("PE5: a Derive's operation is chosen from Derive's catalogue, with that operation's own typed settings and no other", async () => {
    const w = await make();
    let page = (await act(w, (await w.get(EDIT)).text, { action: "open:derive_total" })).text;
    expect(optionsOf(page, "s_operation")).toEqual(["concat", "split", "substring", "date_parse", "arithmetic", "case_when", "normalise"]);
    page = (await act(w, page, { action: "apply:derive_total", s_label: "Full name", s_input: "lookup_depot", s_column: "full_name", s_operation: "concat", k1_column: "first", k2_column: "last", d_separator: " - ", d_op: "add", d_delimiter: "|" })).text;
    expect(workingOf(page).nodes.find((n) => n.id === "derive_total")?.config).toEqual({ input: "lookup_depot", column: "full_name", operation: "concat", columns: ["first", "last"], settings: { separator: " - " } });
    // The open drawer offers concat's own setting, and none of another operation's.
    expect(editorOf(page)).toContain('name="d_separator"');
    expect(editorOf(page)).not.toContain('name="d_delimiter"');
  });

  it("PE6: Save the pipeline sends one PUT of the working copy and goes back to the pipeline with a banner", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:dedupe_orders" })).text;
    const set = (await act(w, page, { action: "apply:dedupe_orders", s_label: "One row an order", s_input: "union_all", k1_column: "order_ref", k2_column: "supplier" })).text;
    const saved = await act(w, set, { action: "save" });
    expect([saved.status, saved.location]).toEqual([303, `${PIPELINE}&saved=1`]);
    expect(puts(w)).toHaveLength(1);
    expect(JSON.parse(puts(w)[0]?.body ?? "{}")).toEqual(workingOf(set));
    expect(stored(w)).toEqual(workingOf(set));
    expect(textOf((await w.get(`${PIPELINE}&saved=1`)).text)).toContain("The pipeline is saved.");
  });

  it("PE7: a save the gate refuses shows the gate's words, keeps the working copy, and saves nothing", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "add", add: "step:filter", reads: "orders" })).text;
    const refused = await act(w, page, { action: "save" });
    expect(refused.status).toBe(422);
    expect(textOf(editorOf(refused.text))).toContain("step 'Filter': keep is not set");
    expect(workingOf(refused.text)).toEqual(workingOf(page));
    expect(stored(w)).toEqual(ORDERS_GRAPH);
  });

  it("PE8: a tampered working copy is refused in words, and nothing is sent", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    const bad = [
      "not json",
      JSON.stringify({ nodes: [{ id: "x", kind: "teleport", label: "X", config: {} }], edges: [] }),
      JSON.stringify({ nodes: [{ id: "x", kind: "source", label: "X", config: {} }, { id: "x", kind: "source", label: "Y", config: {} }], edges: [] }),
      JSON.stringify({ ...ORDERS_GRAPH, nodes: [...ORDERS_GRAPH.nodes, { id: "pad", kind: "source", label: "x".repeat(300_000), config: {} }] }),
    ];
    for (const working of bad) {
      w.conduit.calls.splice(0);
      const res = await act(w, page, { working, action: "save" });
      expect(res.status, working.slice(0, 30)).toBe(400);
      expect(textOf(res.text)).toContain("The changes this page was holding could not be read, so nothing was changed. Discard them and edit the pipeline again.");
      expect(w.conduit.calls.filter((c) => c.method !== "GET")).toEqual([]);
    }
  });

  it("PE9: removing the root, or a source a step reads, is refused in words; removing a step redraws the lines", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    const root = await act(w, page, { action: "remove:domain" });
    expect(textOf(editorOf(root.text))).toContain("The domain model is the pipeline's root and cannot be removed.");
    expect(workingOf(root.text)).toEqual(ORDERS_GRAPH);
    const read = await act(w, page, { action: "remove:orders" });
    expect(textOf(editorOf(read.text))).toContain("Orders cannot be removed while a step reads it: change that step first.");
    expect(workingOf(read.text)).toEqual(ORDERS_GRAPH);
    const step = await act(w, page, { action: "remove:dedupe_orders" });
    const g = workingOf(step.text);
    expect(g.nodes.some((n) => n.id === "dedupe_orders")).toBe(false);
    expect(g.edges.some((e) => e.source === "dedupe_orders" || e.target === "dedupe_orders")).toBe(false);
    expect(textOf(editorOf(step.text))).toContain("Not saved yet: 1 change");
  });

  it("PE10: without the right to add files there is no Sources group, a sentence says why, and nothing is counted", async () => {
    const w = await make(editor({ rights: [...ALL_RIGHTS.filter((r) => r !== "add_ingest_files"), "verify_pipelines"] }));
    const page = (await w.get(EDIT)).text;
    expect(editorOf(page)).not.toContain('<optgroup label="Sources">');
    expect(textOf(editorOf(page))).toContain("Adding a source needs the right to add files, which you do not hold.");
    expect(w.conduit.calls.some((c) => c.path.endsWith("/sources"))).toBe(false);
    expect(textOf(editorOf(page))).not.toMatch(/\b\d+ sources?\b/);
    // With the right: the dataset's sources, by name; the reads are the person's own, of the case's own dataset.
    const holder = await make();
    const offered = (await holder.get(EDIT)).text;
    // (The domain model's items and links follow, since slice IS4c3: `pipeline-targets.test.ts` holds them.)
    expect(optionsOf(offered, "add").filter((v) => !v.startsWith("item:") && v !== "link")).toEqual(["source:src-deliveries", "source:src-suppliers", "step:lookup", "step:filter", "step:derive", "step:dedupe", "step:join", "step:union"]);
    const reads = holder.conduit.calls.map((c) => c.path).filter((p) => p.startsWith("/v1/datasets/"));
    expect(reads.every((p) => p.startsWith(`/v1/datasets/${editorCase().dataset_ids?.[0]}/`))).toBe(true);
    // A failed sources read is said, never an empty group.
    holder.conduit.planted.set(`/v1/datasets/${editorCase().dataset_ids?.[0]}/sources`, { status: 500, body: {} });
    expect(textOf(editorOf((await holder.get(EDIT)).text))).toContain("The dataset's sources could not be read just now, so none can be added. Try again in a few minutes.");
  });

  it("PE11: no editor where the Conduit would refuse; a forged save is sent, refused by the Conduit and said, and nothing is saved", async () => {
    // Through the dataset's own route no case level is asked (R102, FC14): a draft is offered for editing, a deployed pipeline is not.
    const deployed = await make(editor({ pipelines: [supplierOrders({ status: "published" })] }));
    expect(editorOf((await deployed.get(EDIT)).text)).toBe("");
    const without = await make(editor({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") }));
    expect((await without.get(EDIT)).status).toBe(404);
    // Forged saves, each sent and refused in the Conduit's words.
    // A save the Conduit refuses for a right (a role taken away since the page was drawn): sent, refused and said.
    const refusing = await make();
    const forged = (await refusing.get(EDIT)).text;
    refusing.conduit.planted.set(`/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}/pipeline`, { status: 403, body: { detail: { error: "right_required", right: "edit_pipelines" } } });
    const refusedSave = await refusing.post("/studio/pipelines", { ...carried(forged), action: "save" });
    expect(textOf(refusedSave.text)).toContain("You may not change this pipeline: it needs rights you do not hold.");
    expect(stored(refusing)).toEqual(ORDERS_GRAPH);
    const composite = await make(editor({ datasetKind: "composite" }));
    const c = await composite.post("/studio/pipelines", { ...carried((await composite.get(EDIT)).text), action: "save" });
    expect(textOf(c.text)).toContain("This case reads a composite dataset, which is read-only: nothing is loaded into it.");
    const sqlless = await make();
    const page = (await sqlless.get(EDIT)).text;
    const withSql = JSON.stringify({ ...ORDERS_GRAPH, nodes: [...ORDERS_GRAPH.nodes, { id: "sql_more", kind: "sql", label: "More", config: { inputs: ["dedupe_orders"], select: "SELECT _ref FROM dedupe_orders", summary: "All." } }] });
    const sql = await act(sqlless, page, { working: withSql, action: "save" });
    expect(puts(sqlless)).toHaveLength(1);
    expect(textOf(editorOf(sql.text))).toContain("The pipeline's other steps can be edited without it.");
    expect(stored(sqlless)).toEqual(ORDERS_GRAPH);
  });

  it("PE12: an editing form without the anti-forgery token is refused, and nothing is sent", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    // The editor's page asks the gate itself (a POST that writes nothing); what matters is that the refused form sends nothing.
    w.conduit.calls.splice(0);
    const res = await w.post("/studio/pipelines", { ...carried(page), action: "save" }, false);
    expect(res.status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
  });

  it("PE13: a gate that could not be asked is said in an alert, never as nothing to fix", async () => {
    const w = await make();
    w.conduit.planted.set(`/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}/staging-preview`, { status: 500, body: {} });
    const page = (await w.get(EDIT)).text;
    expect(editorOf(page)).toContain('<p class="govuk-body" role="alert">The save gate could not be asked just now, so what it would refuse is not known. Try again in a few minutes.</p>');
    expect(textOf(editorOf(page))).not.toContain("The save gate refuses nothing");
  });

  it("PE17: the words are Pipeline, never recipe, and the React editor's labels", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:filter_open" })).text;
    const text = textOf(editorOf(page));
    expect(text).not.toMatch(/\brecipe/i);
    for (const label of ["Add to the pipeline", "Apply step settings", "Remove from the canvas", "Save the pipeline", "Discard changes"]) expect(editorOf(page)).toContain(label);
  });

  it("PE18: a save of a pipeline someone changed since editing began is refused in words before anything is sent, the copy kept", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "remove:dedupe_orders" })).text;
    const record = (w.me.pipelines ?? [])[0] as Record<string, unknown>;
    record["pipeline"] = { ...ORDERS_GRAPH, nodes: ORDERS_GRAPH.nodes.map((n) => (n.id === "load" ? { ...n, label: "Load it" } : n)) };
    const res = await act(w, page, { action: "save" });
    expect(puts(w)).toHaveLength(0);
    expect(textOf(editorOf(res.text))).toContain("Someone changed this pipeline since you began editing it, so nothing was saved. Your changes are kept below: discard them to see the change.");
    expect(workingOf(res.text)).toEqual(workingOf(page));
  });
});

// The compiled service is checked against `server/types/glassShared.d.ts`, not the package's source; this holds each of the
// pipeline editor's declarations to the package's own type (as `help.test.ts` holds the help words'), so a shape `pipelineEdit.ts`
// changes and the declaration still has as it was fails `npm run typecheck`.
type Conforms<Real, Stub> = Real extends Stub ? true : never;
export const EDIT_STUB_CONFORMS: [
  Conforms<typeof Real.pipelineEdit.addSourceChain, typeof Stub.pipelineEdit.addSourceChain>,
  Conforms<typeof Real.pipelineEdit.addStagingStep, typeof Stub.pipelineEdit.addStagingStep>,
  Conforms<typeof Real.pipelineEdit.removeNode, typeof Stub.pipelineEdit.removeNode>,
  Conforms<typeof Real.pipelineEdit.removeStagingStep, typeof Stub.pipelineEdit.removeStagingStep>,
  Conforms<typeof Real.pipelineEdit.rewireStaging, typeof Stub.pipelineEdit.rewireStaging>,
  Conforms<typeof Real.pipelineEdit.stepInputs, typeof Stub.pipelineEdit.stepInputs>,
  Conforms<typeof Real.pipelineEdit.withNodeConfig, typeof Stub.pipelineEdit.withNodeConfig>,
  Conforms<typeof Real.pipelineEdit.withStepRecord, typeof Stub.pipelineEdit.withStepRecord>,
  Conforms<typeof Real.pipelineEdit.STAGING_KIND_NAMES, typeof Stub.pipelineEdit.STAGING_KIND_NAMES>,
  Conforms<typeof Real.pipelineEdit.DERIVE_OPERATIONS, typeof Stub.pipelineEdit.DERIVE_OPERATIONS>,
  // Slice IS4c3's target edits.
  Conforms<typeof Real.pipelineEdit.linkTypesBetween, typeof Stub.pipelineEdit.linkTypesBetween>,
  Conforms<typeof Real.pipelineEdit.addItem, typeof Stub.pipelineEdit.addItem>,
  Conforms<typeof Real.pipelineEdit.addLink, typeof Stub.pipelineEdit.addLink>,
  Conforms<typeof Real.pipelineEdit.renameItem, typeof Stub.pipelineEdit.renameItem>,
  Conforms<typeof Real.pipelineEdit.withItem, typeof Stub.pipelineEdit.withItem>,
  Conforms<typeof Real.pipelineEdit.removeItem, typeof Stub.pipelineEdit.removeItem>,
  Conforms<typeof Real.pipelineEdit.removeLink, typeof Stub.pipelineEdit.removeLink>,
  Conforms<typeof Real.pipelineEdit.writesSomething, typeof Stub.pipelineEdit.writesSomething>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];

describe("back to the dataset map from the editor (batch 1, slice 8; gaps row 29; ruling R9)", () => {
  it("PE-B1: the editor links back to the map of the pipeline's own dataset, with the pipeline chosen", async () => {
    const w = await make();
    const html = (await w.get(EDIT)).text;
    const editorPart = /<section class="pipeline-editor" id="editor"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    const link = /<a[^>]*href="([^"]*)"[^>]*>Back to the dataset map<\/a>/.exec(editorPart);
    expect(link).not.toBeNull();
    const href = (link?.[1] ?? "").replace(/&amp;/g, "&");
    expect(href).toBe(`/studio/dataset-map?dataset=${DATASET}&chosen=pipeline%3A${PIPELINE_ID}#detail`);
  });
});
