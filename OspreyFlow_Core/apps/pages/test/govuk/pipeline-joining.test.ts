/**
 * The join-two-sources step, Union and the line form on the GOV.UK tree (slice IS4c2; ADR-140 Amendments 12, 19, 22 and 23;
 * `spec/09_INGEST_STUDIO.md` §1.5, items 3 and 4; Scenario PE, rows PE19 to PE30). The editor is IS4c1's: a working copy carried
 * in the page, each action a form. This part adds Join and Union to Add to the pipeline, their settings, and the line form
 * (*Join two boxes*), the scripts-off twin of the drawn dots: a line sets what the step it runs into reads.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a Join key guessed, or a key not chosen from the side's columns                                                   -> PE19
 *  - a Join taken with no key or no choice of rows kept, or a choice ticked for the person                              -> PE20
 *  - the marking guard's refusal drawn as a failure                                                                     -> PE21
 *  - a Union of fewer than two tables                                                                                   -> PE22
 *  - a line that keeps the old input silently beside the new                                                            -> PE23
 *  - a cycle, a line into a source, or into a Join with no side, taken                                                  -> PE24
 *  - a removed line left in the step's record                                                                           -> PE25
 *  - a container drawn or named                                                                                         -> PE26
 *  - a column named for a box the person may not read, or a forged line taken                                          -> PE27
 *  - a forged save not sent, or its refusal not said                                                                    -> PE28
 */
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, ORDERS_GRAPH, PIPELINE_ID, deliveryRow, editor, editorCase, editorConduit, seedPreview } from "../support/pipelineEditorConduit.js";
import type { PreviewSeed } from "../support/pipelineEditorConduit.js";
import { DATASET, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const open: World[] = [];
async function make(seed: PreviewSeed = { rows: [deliveryRow(0), deliveryRow(1)] }, me: Person = editor()): Promise<World> {
  const w = await world(seedPreview(me, seed), [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const EDIT = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit`;
const PUT_PATH = `/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}/pipeline`;
type Graph = { nodes: { id: string; kind: string; label: string; config?: Record<string, unknown> }[]; edges: { source: string; target: string }[] };

const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const editorOf = (html: string): string => /<section class="pipeline-editor" id="editor"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const hidden = (html: string, name: string): string => decode(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(editorOf(html))?.[1] ?? "");
const workingOf = (html: string): Graph => JSON.parse(hidden(html, "working") || "null") as Graph;
const nodeOf = (html: string, id: string) => workingOf(html).nodes.find((n) => n.id === id);
const carried = (html: string): Record<string, string> => ({ dataset: DATASET, pipeline: PIPELINE_ID, working: hidden(html, "working"), base: hidden(html, "base"), changes: hidden(html, "changes") });
async function act(w: World, html: string, fields: Record<string, string>): Promise<{ status: number; text: string }> {
  const res = await w.post("/studio/pipelines", { ...carried(html), ...fields });
  return { status: res.status, text: res.text };
}
// A choice among few is radios, among many a select (REQ-006; batch 1, slice 17): its choices either way, in order.
const optionsOf = (html: string, name: string): string[] => {
  const select = new RegExp(`<select class="govuk-select" id="[^"]*" name="${name}"[^>]*>([\\s\\S]*?)</select>`).exec(editorOf(html));
  if (select) return [...(select[1] ?? "").matchAll(/<option value="([^"]*)"/g)].map((m) => decode(m[1] as string));
  return [...editorOf(html).matchAll(new RegExp(`<input class="govuk-radios__input" id="[^"]*" name="${name}" type="radio" value="([^"]*)"`, "g"))].map((m) => decode(m[1] as string));
};
const gateOf = (html: string): string[] =>
  [...(/<ul class="govuk-list govuk-list--bullet pipeline-editor__gate">([\s\S]*?)<\/ul>/.exec(editorOf(html))?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => decode(m[1] as string));
const puts = (w: World) => w.conduit.calls.filter((c) => c.method === "PUT" && c.path === PUT_PATH);
const JOIN_SET = { s_label: "Orders with suppliers", s_left: "orders", s_right: "suppliers", s_left_key: "supplier_code", s_right_key: "code", s_normalise: "", s_how: "left", a1_column: "supplier_name", a1_as: "" };

describe("Join, Union and the line form on the GOV.UK tree (Scenario PE, IS4c2)", () => {
  it("PE19: a Join holds exactly the keys chosen from its sides' columns, how: left, and the column brought across", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:join_suppliers" })).text;
    // The left key is chosen from the left box's columns, as the person may read them (the pipeline's own source: its sample).
    expect(optionsOf(page, "s_left_key")).toEqual(["", "order_ref", "supplier_code", "quantity", "status"]);
    const set = (await act(w, page, { action: "apply:join_suppliers", ...JOIN_SET })).text;
    expect(nodeOf(set, "join_suppliers")?.config).toEqual({ left: "orders", right: "suppliers", left_key: "supplier_code", right_key: "code", how: "left", add: [{ column: "supplier_name" }] });
    // A Join added fresh reads its two boxes, and no choice of rows is ticked for the person.
    const added = (await act(w, page, { action: "add", add: "step:join", reads: "orders", reads2: "suppliers" })).text;
    const join = workingOf(added).nodes.find((n) => n.kind === "join" && n.id !== "join_suppliers");
    expect(join?.config).toMatchObject({ left: "orders", right: "suppliers" });
    expect(join?.config?.["how"]).toBeUndefined();
    expect(editorOf(added)).not.toMatch(/name="s_how" type="radio" value="[a-z]+" checked/);
  });

  it("PE20: a Join with no key, or no choice of the rows it keeps, is refused in words with nothing changed", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:join_suppliers" })).text;
    const noKey = await act(w, page, { action: "apply:join_suppliers", ...JOIN_SET, s_right_key: "" });
    expect(noKey.status).toBe(422);
    expect(textOf(editorOf(noKey.text))).toContain("A Join joins on a declared key on each side, never a guessed one");
    expect(workingOf(noKey.text)).toEqual(workingOf(page));
    const { s_how: _how, ...noHow } = JOIN_SET;
    const unchosen = await act(w, page, { action: "apply:join_suppliers", ...noHow });
    expect(textOf(editorOf(unchosen.text))).toContain("Choose which rows a Join keeps: only rows that match, or every left row.");
    expect(workingOf(unchosen.text)).toEqual(workingOf(page));
  });

  it("PE21: a Join the marking guard refuses shows the gate's own words, never a failure", async () => {
    const guard = "the Join 'Supplier names' joins 'Late deliveries', which is unmarked, with 'Suppliers', which is marked: declare a default marking for the unmarked source (ADR-140 Amendment 19)";
    const w = await make({ rows: [deliveryRow(0)], staging: { fuzzy_names: { step: "fuzzy_names", problems: [guard], columns: [], rows: [], values_masked: false, rows_sampled: 0 } } });
    const page = (await w.get(EDIT)).text;
    expect(gateOf(page)).toEqual([guard]);
    expect(editorOf(page)).not.toContain("could not be asked");
  });

  it("PE22: a Union stacks two or more tables chosen by tick boxes; fewer is refused; different columns are the gate's words", async () => {
    const w = await make();
    const added = (await act(w, (await w.get(EDIT)).text, { action: "add", add: "step:union", reads: "orders", reads2: "suppliers" })).text;
    const union = workingOf(added).nodes.find((n) => n.kind === "union" && n.id !== "union_all");
    expect(union?.config).toEqual({ inputs: ["orders", "suppliers"] });
    const one = await act(w, added, { action: `apply:${union?.id ?? ""}`, s_label: "Union", u_orders: "yes" });
    expect(one.status).toBe(422);
    expect(textOf(editorOf(one.text))).toContain("A Union stacks two or more tables: tick at least two.");
    const three = (await act(w, added, { action: `apply:${union?.id ?? ""}`, s_label: "Stacked", u_orders: "yes", u_suppliers: "yes", u_filter_open: "yes" })).text;
    expect(nodeOf(three, union?.id ?? "")?.config).toEqual({ inputs: ["orders", "suppliers", "filter_open"] });
    const different = "the Union 'All deliveries' stacks tables whose columns differ: 'Order total' has total, 'Suppliers' has none";
    const seeded = await make({ rows: [deliveryRow(0)], staging: { fuzzy_names: { step: "fuzzy_names", problems: [different], columns: [], rows: [], values_masked: false, rows_sampled: 0 } } });
    expect(gateOf((await seeded.get(EDIT)).text)).toEqual([different]);
  });

  it("PE23: a line from the suppliers into the Filter makes the Filter read them, and says what it read before", async () => {
    const w = await make();
    const res = await act(w, (await w.get(EDIT)).text, { action: "line", from: "suppliers", to: "filter_open", side: "" });
    expect(res.status).toBe(200);
    expect(nodeOf(res.text, "filter_open")?.config?.["input"]).toBe("suppliers");
    expect(workingOf(res.text).edges).toContainEqual({ source: "suppliers", target: "filter_open" });
    expect(workingOf(res.text).edges).not.toContainEqual({ source: "join_suppliers", target: "filter_open" });
    expect(textOf(editorOf(res.text))).toContain("Open orders read Orders with suppliers; it now reads Suppliers.");
    expect(textOf(editorOf(res.text))).toContain("Not saved yet: 1 change");
  });

  it("PE24: a cycle, a line into a source, and a line into a Join with no side are refused in words naming both boxes", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    const cases: [Record<string, string>, string][] = [
      [{ from: "filter_open", to: "join_suppliers", side: "left" }, "A line from Open orders to Orders with suppliers is refused: Open orders already reads Orders with suppliers, so the line would make a cycle."],
      [{ from: "orders", to: "suppliers", side: "" }, "A line from Orders to Suppliers is refused: Suppliers is not a step, and only a step reads a box."],
      [{ from: "orders", to: "join_suppliers", side: "" }, "Orders with suppliers reads two boxes: choose its left or its right side for the line."],
    ];
    for (const [fields, words] of cases) {
      const res = await act(w, page, { action: "line", ...fields });
      expect(res.status, words).toBe(422);
      expect(textOf(editorOf(res.text))).toContain(words);
      expect(workingOf(res.text)).toEqual(ORDERS_GRAPH);
    }
    expect(puts(w)).toHaveLength(0);
  });

  it("PE25: Remove this line from a Join's left side leaves its left empty, and the gate's words say so", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:join_suppliers" })).text;
    expect(editorOf(page)).toContain('value="unline:join_suppliers:orders"');
    const res = (await act(w, page, { action: "unline:join_suppliers:orders" })).text;
    expect(nodeOf(res, "join_suppliers")?.config?.["left"]).toBe("");
    expect(workingOf(res).edges).not.toContainEqual({ source: "orders", target: "join_suppliers" });
    expect(gateOf(res)).toContain("step 'Orders with suppliers': left is not set");
  });

  it("PE26: no container: nothing on the page names or draws a group of steps", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:join_suppliers" })).text;
    expect(textOf(page)).not.toMatch(/\bcontainer\b/i);
    expect(page).not.toMatch(/class="[^"]*(staging-container|step-group)[^"]*"/);
  });

  it("PE27: a box the person may not read lists no column; a forged line naming a box of another pipeline is refused, nothing sent", async () => {
    const w = await make();
    w.conduit.planted.set(`/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}/map/sample-rows/0`, { status: 403, body: { detail: { error: "right_required" } } });
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:join_suppliers" })).text;
    expect(textOf(editorOf(page))).toContain("The columns of this box could not be read for you, so none is named here.");
    expect(optionsOf(page, "s_left_key")).toEqual([]);
    // No column of that box is offered (the step's own stored key, in the working copy, is the person's own setting, not a read).
    expect(editorOf(page)).not.toMatch(/<option value="(order_ref|quantity|status)"/);
    const forged = await act(w, page, { action: "line", from: "box_of_another_pipeline", to: "filter_open", side: "" });
    expect(textOf(editorOf(forged.text))).toContain("That box is not in this pipeline.");
    expect(workingOf(forged.text)).toEqual(ORDERS_GRAPH);
    expect(puts(w)).toHaveLength(0);
  });

  it("PE28: a Join saved in a composite dataset is sent, refused by the Conduit and said; nothing is saved", async () => {
    const editorWorld = await make();
    const page = (await act(editorWorld, (await editorWorld.get(EDIT)).text, { action: "open:join_suppliers" })).text;
    const set = (await act(editorWorld, page, { action: "apply:join_suppliers", ...JOIN_SET })).text;
    // Through the dataset's own route no case level is asked (R102, FC14): a viewer's level is not a refusal any more.
    for (const me of [editor({ datasetKind: "composite" })]) {
      const w = await make(undefined, me);
      const res = await w.post("/studio/pipelines", { ...carried(set), action: "save" });
      expect(puts(w)).toHaveLength(1);
      expect(textOf(editorOf(res.text))).toMatch(/To change this pipeline you need the editor's level on this case\.|This case reads a composite dataset/);
      expect((w.me.pipelines ?? [])[0]?.["pipeline"]).toEqual(ORDERS_GRAPH);
    }
  });
});
