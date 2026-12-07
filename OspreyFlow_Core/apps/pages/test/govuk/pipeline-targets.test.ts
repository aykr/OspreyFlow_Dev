/**
 * Target items and links on the GOV.UK editor (slice IS4c3; ADR-140 Amendment 23 points 2 to 5; ADR-152 X4, built by IS4f;
 * `spec/09_INGEST_STUDIO.md` §1.5, items 6 to 8; Scenario PE, rows PE31 to PE45). The working copy carries the pipeline's one row
 * template beside its graph (`template`, and `baseTemplate`, the stored one it began from). Save sends the graph, then the template
 * (`PUT …/row-template`) when it changed.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an item's choice sent as the page's words, or as another choice                                                   -> PE31, PE32
 *  - a choice ticked for the person, or an item applied with none                                                       -> PE33
 *  - a property offered to match on that the model does not index                                                      -> PE34
 *  - a probabilistic, system or SAME_AS link type offered                                                               -> PE35, PE36
 *  - a rename onto another item's name, or one that leaves a link naming the old                                        -> PE37
 *  - a line into the targets from any box but their table                                                               -> PE38
 *  - no warning while the pipeline writes nothing                                                                       -> PE39
 *  - "saved" said for both when the template was refused                                                                -> PE40
 *  - a read of the model or the template that is not the person's own                                                   -> PE41
 *  - a forged template save not sent, or its refusal not said                                                           -> PE42
 *  - "reference" or "recipe" on screen                                                                                  -> PE43
 */
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, ORDERS_GRAPH, PIPELINE_ID, TEMPLATE, editor, editorCase, editorConduit, supplierOrders } from "../support/pipelineEditorConduit.js";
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

const EDIT = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit`;
const PIPELINE = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`;
const TEMPLATE_PATH = `/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}/row-template`;
/** The dataset's own ontology (backlog B1; ADR-140 Amendment 24, draft, decision 4). */
const OWN_ONTOLOGY = `/v1/datasets/${DATASET}/ontology`;
const BERTH = { name: "Berth", pole_class: "location", channel: "ochre", shape: "pin", identifiers: ["berth_code"], properties: [{ name: "berth_code", type: "string", indexed: true }] };
type Template = { entities: Record<string, unknown>[]; edges: Record<string, unknown>[] };

const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const editorOf = (html: string): string => /<section class="pipeline-editor" id="editor"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const hidden = (html: string, name: string): string => decode(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(editorOf(html))?.[1] ?? "");
const templateOf = (html: string): Template => JSON.parse(hidden(html, "template") || "null") as Template;
const carried = (html: string): Record<string, string> => ({
  dataset: DATASET,
  pipeline: PIPELINE_ID,
  working: hidden(html, "working"),
  base: hidden(html, "base"),
  template: hidden(html, "template"),
  baseTemplate: hidden(html, "baseTemplate"),
  changes: hidden(html, "changes"),
});
async function act(w: World, html: string, fields: Record<string, string>): Promise<{ status: number; text: string; location?: string }> {
  const res = await w.post("/studio/pipelines", { ...carried(html), ...fields });
  return { status: res.status, text: res.text, ...(res.headers["location"] ? { location: String(res.headers["location"]) } : {}) };
}
// A choice among few is radios, among many a select (REQ-006; batch 1, slice 17): its choices either way, in order.
const optionsOf = (html: string, name: string): string[] => {
  const select = new RegExp(`<select class="govuk-select" id="[^"]*" name="${name}"[^>]*>([\\s\\S]*?)</select>`).exec(editorOf(html));
  if (select) return [...(select[1] ?? "").matchAll(/<option value="([^"]*)"/g)].map((m) => decode(m[1] as string));
  return [...editorOf(html).matchAll(new RegExp(`<input class="govuk-radios__input" id="[^"]*" name="${name}" type="radio" value="([^"]*)"`, "g"))].map((m) => decode(m[1] as string));
};
const radiosOf = (html: string, name: string): { value: string; checked: boolean }[] =>
  [...editorOf(html).matchAll(new RegExp(`<input class="govuk-radios__input" id="[^"]*" name="${name}" type="radio" value="([^"]*)"( checked)?[^>]*>`, "g"))].map((m) => ({ value: m[1] as string, checked: m[2] !== undefined }));
const puts = (w: World, path: string) => w.conduit.calls.filter((c) => c.method === "PUT" && c.path === path);
const storedTemplate = (w: World): unknown => (w.me.pipelines ?? [])[0]?.["row_template"];

/** A new Organisation item, added by form and named "supplier": the page after both. */
async function supplier(w: World): Promise<string> {
  const added = (await act(w, (await w.get(EDIT)).text, { action: "add", add: "item:Organisation" })).text;
  const ref = (templateOf(added).entities.at(-1) as { ref: string }).ref;
  return (await act(w, added, { action: `apply-item:${ref}`, s_ref: "supplier", s_on_match: "reference", s_match_on: "company_number" })).text;
}

describe("target items and links on the GOV.UK editor (Scenario PE, IS4c3)", () => {
  it("PE31: an item set to use it, or create, on company_number is held exactly so in the template", async () => {
    const w = await make();
    const page = await supplier(w);
    expect(templateOf(page).entities.at(-1)).toEqual({ ref: "supplier", pole_class: "organisation", type: "Organisation", match_on: "company_number", on_match: "reference", properties: {} });
    expect(textOf(editorOf(page))).toContain("Not saved yet: 2 changes");
  });

  it("PE32: use it only is held as reference_only, and its sentence says what a miss does", async () => {
    const w = await make();
    const page = await supplier(w);
    const only = (await act(w, page, { action: "apply-item:supplier", s_ref: "supplier", s_on_match: "reference_only", s_match_on: "company_number" })).text;
    expect(templateOf(only).entities.at(-1)).toMatchObject({ on_match: "reference_only", match_on: "company_number" });
    expect(textOf(editorOf(only))).toContain("If it is not, the row writes nothing and is held for a person, with its reason.");
  });

  it("PE33: a new item has no choice ticked, and applying it with none is refused with nothing changed", async () => {
    const w = await make();
    const added = (await act(w, (await w.get(EDIT)).text, { action: "add", add: "item:Organisation" })).text;
    const ref = (templateOf(added).entities.at(-1) as { ref: string }).ref;
    expect(radiosOf(added, "s_on_match")).toEqual([{ value: "reference", checked: false }, { value: "reference_only", checked: false }, { value: "create", checked: false }]);
    const refused = await act(w, added, { action: `apply-item:${ref}`, s_ref: ref, s_match_on: "" });
    expect(refused.status).toBe(422);
    expect(textOf(editorOf(refused.text))).toContain("Choose what happens when a record matches: use it, or create; use it only; or create.");
    expect(templateOf(refused.text)).toEqual(templateOf(added));
    // And "use it, or create" with nothing to match on is refused the same way, before anything is sent.
    const unmatched = await act(w, added, { action: `apply-item:${ref}`, s_ref: ref, s_on_match: "reference", s_match_on: "" });
    expect(textOf(editorOf(unmatched.text))).toContain("Choose what the item is matched on");
  });

  it("PE34: Match on offers the type's identifiers and indexed properties, and nothing else", async () => {
    const w = await make();
    const page = await supplier(w);
    expect(optionsOf(page, "s_match_on")).toEqual(["", "company_number", "name"]);
    const forged = await act(w, page, { action: "apply-item:supplier", s_ref: "supplier", s_on_match: "reference", s_match_on: "notes" });
    expect(forged.status).toBe(422);
    expect(templateOf(forged.text)).toEqual(templateOf(page));
  });

  it("PE35: a link from a Delivery to the supplier offers only the types the model allows, never a probabilistic or system one", async () => {
    const w = await make();
    let page = await supplier(w);
    page = (await act(w, page, { action: "add", add: "item:Delivery" })).text;
    const delivery = (templateOf(page).entities.at(-1) as { ref: string }).ref;
    page = (await act(w, page, { action: "add", add: "link", link_from: delivery, link_to: "supplier" })).text;
    expect(radiosOf(page, "link_type").map((r) => r.value)).toEqual(["SUPPLIED_BY"]);
    expect(editorOf(page)).not.toMatch(/SAME_AS|LIKELY_SAME_SUPPLIER|RESOLVED_INTO/);
    const linked = (await act(w, page, { action: "addlink", link_from: delivery, link_to: "supplier", link_type: "SUPPLIED_BY" })).text;
    expect(templateOf(linked).edges.at(-1)).toEqual({ type: "SUPPLIED_BY", from: delivery, to: "supplier", properties: {} });
    // A forged type the model does not allow between them is refused, nothing changed.
    const forged = await act(w, page, { action: "addlink", link_from: delivery, link_to: "supplier", link_type: "SAME_AS" });
    expect(forged.status).toBe(422);
    expect(templateOf(forged.text)).toEqual(templateOf(page));
  });

  it("PE36: two items no link type joins are said in React's sentence, with no choice", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "add", add: "link", link_from: "depot", link_to: "org" })).text;
    expect(textOf(editorOf(page))).toContain("No ontology edge type connects these two entity types.");
    expect(radiosOf(page, "link_type")).toEqual([]);
  });

  it("PE37: a rename onto another item's name is refused; a free rename carries both of its links' ends", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:item:org" })).text;
    const taken = await act(w, page, { action: "apply-item:org", s_ref: "depot", s_on_match: "reference", s_match_on: "company_number" });
    expect(textOf(editorOf(taken.text))).toContain("Another item is already called depot.");
    expect(templateOf(taken.text)).toEqual(TEMPLATE);
    const renamed = (await act(w, page, { action: "apply-item:org", s_ref: "supplier", s_on_match: "reference", s_match_on: "company_number" })).text;
    expect(templateOf(renamed).edges).toEqual([{ type: "SUPPLIES", from: "supplier", to: "depot", properties: {} }]);
  });

  it("PE38: every item and link reads one table, named; a line into the targets from any other box is refused naming it", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    expect(textOf(editorOf(page))).toContain("Every item and link reads the table of Supplier names.");
    const refused = await act(w, page, { action: "line", from: "join_suppliers", to: "targets", side: "" });
    expect(refused.status).toBe(422);
    expect(textOf(editorOf(refused.text))).toContain("A line into the items and links comes from the table of Supplier names, which every item and link reads: Orders with suppliers is another box.");
    expect(hidden(refused.text, "working")).toBe(hidden(page, "working"));
  });

  it("PE39: a template with no item and no link is warned of, in the rule's words, and may still be saved", async () => {
    const w = await make(editor({ pipelines: [supplierOrders({ row_template: { entities: [], edges: [] } })] }));
    const words = "This pipeline writes nothing yet. A pipeline must finish in at least one item or link of the domain model.";
    expect(textOf((await w.get(PIPELINE)).text)).toContain(words);
    const page = (await w.get(EDIT)).text;
    expect(textOf(editorOf(page))).toContain(words);
    // Removing the last link, and then the last item, brings it back; the save goes through.
    const full = await make();
    let left = (await act(full, (await full.get(EDIT)).text, { action: "remove-link:0" })).text;
    for (const ref of ["org", "depot"]) left = (await act(full, left, { action: `remove-item:${ref}` })).text;
    expect(textOf(editorOf(left))).toContain(words);
    const saved = await act(full, left, { action: "save" });
    expect(saved.status).toBe(303);
    expect(storedTemplate(full)).toEqual({ entities: [], edges: [] });
  });

  it("PE40: steps accepted and items and links refused says exactly that, in the Conduit's words, the copy kept", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:item:org" })).text;
    // A forged match on an unindexed property, sent past the page by a hand-made copy: the Conduit's rule refuses it.
    const bad = { ...TEMPLATE, entities: [{ ...TEMPLATE.entities[0], match_on: "notes" }, TEMPLATE.entities[1]] };
    const res = await w.post("/studio/pipelines", { ...carried(page), template: JSON.stringify(bad), action: "save" });
    expect(res.status).toBe(422);
    expect(textOf(editorOf(res.text))).toContain("The pipeline's steps were saved; its items and links were not.");
    expect(textOf(editorOf(res.text))).toContain("Organisation cannot be found by notes");
    expect(textOf(editorOf(res.text))).not.toContain("The pipeline is saved.");
    expect(templateOf(res.text)).toEqual(bad);
    expect(storedTemplate(w)).toEqual(TEMPLATE);
    expect(puts(w, `/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}/pipeline`)).toHaveLength(1);
  });

  it("PE41: the model's types are the person's own read, and the template comes only through the pipeline's own read", async () => {
    const w = await make();
    await act(w, (await w.get(EDIT)).text, { action: "add", add: "item:Organisation" });
    const reads = w.conduit.calls.filter((c) => c.method === "GET").map((c) => c.path);
    // The dataset's own ontology (B1), never the deployment's.
    expect(reads).toContain(OWN_ONTOLOGY);
    expect(reads).not.toContain("/v1/ontology");
    expect(reads.filter((p) => p.includes("row-template"))).toEqual([]);
    expect(w.conduit.calls.filter((c) => c.path === OWN_ONTOLOGY).every((c) => String(c.headers["authorization"]).startsWith("Bearer "))).toBe(true);
    // A failed read of the model is said, and no type is offered.
    w.conduit.planted.set(OWN_ONTOLOGY, { status: 500, body: {} });
    const page = (await w.get(EDIT)).text;
    expect(optionsOf(page, "add").filter((v) => v.startsWith("item:"))).toEqual([]);
    expect(textOf(editorOf(page))).toContain("The domain model's types could not be read just now, so no item can be added. Try again in a few minutes.");
  });

  it("PE46 (B1): the dataset's own entity type is offered as a target in its editor, and saved; another dataset's is not offered", async () => {
    // A pipeline whose template holds nothing yet, so the save judges the new item alone.
    const w = await make(editor({ pipelines: [supplierOrders({ row_template: { entities: [], edges: [] } })], ownTypes: { [DATASET]: { entity_types: [BERTH], edge_types: [] } } }));
    const page = (await w.get(EDIT)).text;
    expect(optionsOf(page, "add")).toContain("item:Berth");
    const added = (await act(w, page, { action: "add", add: "item:Berth" })).text;
    const ref = (templateOf(added).entities.at(-1) as { ref: string; type: string }).ref;
    expect(templateOf(added).entities.at(-1)).toMatchObject({ type: "Berth", pole_class: "location" });
    const applied = (await act(w, added, { action: `apply-item:${ref}`, s_ref: "berth", s_on_match: "reference", s_match_on: "berth_code" })).text;
    const saved = await act(w, applied, { action: "save" });
    expect(saved.status, textOf(editorOf(saved.text)).slice(0, 600)).toBeLessThan(400);
    expect(puts(w, TEMPLATE_PATH)).toHaveLength(1);
    expect(JSON.stringify(storedTemplate(w))).toContain('"type":"Berth"');
    const other = await make(editor({ ownTypes: { "another-dataset": { entity_types: [BERTH], edge_types: [] } } }));
    expect(optionsOf((await other.get(EDIT)).text, "add")).not.toContain("item:Berth");
  });

  it("PE42: a template saved in a composite dataset, or without Edit pipelines, is refused by the Conduit and said", async () => {
    const own = await make();
    const edited = await supplier(own);
    // Through the dataset's own route no case level is asked (R102, FC14): a viewer's level is not a refusal any more.
    for (const me of [editor({ datasetKind: "composite" })]) {
      const w = await make(me);
      const res = await w.post("/studio/pipelines", { ...carried(edited), action: "save" });
      expect(textOf(editorOf(res.text))).toMatch(/To change this pipeline you need the editor's level on this case\.|This case reads a composite dataset/);
      expect(storedTemplate(w)).toEqual(TEMPLATE);
    }
    const without = await make(editor({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") }));
    expect((await without.post("/studio/pipelines", { ...carried(edited), action: "save" })).status).toBe(404);
    expect(storedTemplate(without)).toEqual(TEMPLATE);
  });

  it("PE43: the words are use it, or create; use it only; create; never reference or recipe on screen", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:item:org" })).text;
    const text = textOf(editorOf(page));
    for (const word of ["Use it, or create", "Use it only", "Create"]) expect(text).toContain(word);
    expect(text).not.toMatch(/\breference\b/i);
    expect(text).not.toMatch(/\brecipe/i);
    expect(ORDERS_GRAPH).toBeTruthy();
  });
});
