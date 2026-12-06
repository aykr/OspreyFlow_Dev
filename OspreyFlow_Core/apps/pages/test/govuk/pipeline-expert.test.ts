/**
 * Edit as SQL and the fuzzy match on the GOV.UK editor, for holders of `write_sql_transforms` only (slice IS4h; ADR-140
 * Amendment 22 item 2 and Amendment 23 point 6; the owner's O5 (a); `spec/09_INGEST_STUDIO.md` §1.5, item 11; Scenario PE, rows
 * PE46 to PE56).
 *
 * Edit as SQL is the SQL step's editor: on an SQL step it opens that step's form; on any other box it adds an SQL step reading that
 * box, its SELECT left for the person to write. It never writes SQL for the person and never translates a guided step. The right
 * decides what is offered; the Conduit decides what is saved, and a forged post is sent and its refusal said.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - Edit as SQL, a fuzzy match or an expert step's form offered to a person without the right                         -> PE46
 *  - a SELECT written for the person, or a guided step translated                                                      -> PE47
 *  - Check SQL that saves, or sends anything but the check                                                             -> PE48, PE49
 *  - an SQL step taken with no summary                                                                                  -> PE50
 *  - a fuzzy match's threshold sent as text, or its inferred link not said                                              -> PE51
 *  - a forged expert post refused by the page on its own, or not said                                                   -> PE53
 *  - the SQL in a field's value                                                                                         -> PE54
 */
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, ORDERS_GRAPH, PIPELINE_ID, editor, editorConduit } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, DATASET, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const HOLDER = [...ALL_RIGHTS, "verify_pipelines", "write_sql_transforms"];
const open: World[] = [];
async function make(me: Person = editor({ rights: HOLDER })): Promise<World> {
  const w = await world(me, [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const EDIT = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit`;
const CHECK_PATH = `/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}/sql-check`;
type Graph = { nodes: { id: string; kind: string; label: string; config?: Record<string, unknown> }[]; edges: { source: string; target: string }[] };

const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const editorOf = (html: string): string => /<section class="pipeline-editor" id="editor"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const hidden = (html: string, name: string): string => decode(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(editorOf(html))?.[1] ?? "");
const workingOf = (html: string): Graph => JSON.parse(hidden(html, "working") || "null") as Graph;
const carried = (html: string): Record<string, string> => ({
  dataset: DATASET,
  pipeline: PIPELINE_ID,
  working: hidden(html, "working"),
  base: hidden(html, "base"),
  template: hidden(html, "template"),
  baseTemplate: hidden(html, "baseTemplate"),
  changes: hidden(html, "changes"),
});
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
const nonGets = (w: World) => w.conduit.calls.filter((c) => c.method !== "GET" && !c.path.endsWith("/staging-preview")).map((c) => `${c.method} ${c.path}`);
const SQL = "SELECT supplier_code, _ref FROM filter_open";

/** A holder's SQL step reading the Filter, set with `select` and `summary`: the page after it. */
async function sqlStep(w: World, select: string, summary: string): Promise<{ page: string; id: string }> {
  const opened = (await act(w, (await w.get(EDIT)).text, { action: "open:filter_open" })).text;
  const added = (await act(w, opened, { action: "sql:filter_open" })).text;
  const id = workingOf(added).nodes.find((n) => n.kind === "sql" && n.id !== "sql_late")?.id as string;
  const page = (await act(w, added, { action: `apply:${id}`, s_label: "Codes", s_select: select, s_summary: summary, u_filter_open: "yes" })).text;
  return { page, id };
}

describe("Edit as SQL and the fuzzy match on the GOV.UK editor (Scenario PE, IS4h)", () => {
  it("PE46: test_a_person_without_write_sql_transforms_is_not_offered_edit_as_sql: no Edit as SQL, no fuzzy match, expert steps read-only", async () => {
    const w = await make(editor());
    const page = (await w.get(EDIT)).text;
    expect(optionsOf(page, "add")).not.toContain("step:fuzzy_match");
    expect(optionsOf(page, "add")).not.toContain("step:sql");
    for (const id of ["filter_open", "join_suppliers", "sql_late", "fuzzy_names"]) {
      const opened = (await act(w, page, { action: `open:${id}` })).text;
      expect(editorOf(opened), id).not.toContain("Edit as SQL");
    }
    const sql = (await act(w, page, { action: "open:sql_late" })).text;
    const drawer = /<aside class="pipeline-drawer"[\s\S]*?<\/aside>/.exec(editorOf(sql))?.[0] ?? "";
    expect(textOf(drawer)).toContain("Editing this step needs the right to write SQL transforms, which you do not hold.");
    expect(textOf(drawer)).toContain("Keeps the deliveries more than three days late.");
    expect(drawer).toContain("<pre class=\"pipeline-drawer__code\"><code>SELECT _ref, order_ref FROM dedupe_orders WHERE days_late &gt; 3</code></pre>");
    expect(drawer).not.toMatch(/<(textarea|input class="govuk-input"|select)\b/);
    expect(drawer).not.toContain("Remove from the canvas");
    expect(drawer).not.toContain("Apply step settings");
    const fuzzy = (await act(w, page, { action: "open:fuzzy_names" })).text;
    expect(textOf(editorOf(fuzzy))).toContain("supplier with supplier_name: Name similarity (Jaro-Winkler)");
    expect(textOf(editorOf(fuzzy))).toContain("0.85");
  });

  it("PE47: a holder's Edit as SQL on the Filter adds an SQL step reading it, its SELECT empty, its form open", async () => {
    const w = await make();
    const opened = (await act(w, (await w.get(EDIT)).text, { action: "open:filter_open" })).text;
    expect(editorOf(opened)).toContain('value="sql:filter_open">Edit as SQL</button>');
    const added = (await act(w, opened, { action: "sql:filter_open" })).text;
    const step = workingOf(added).nodes.find((n) => n.kind === "sql" && n.id !== "sql_late");
    expect(step?.config).toEqual({ inputs: ["filter_open"], select: "", summary: "" });
    // The Filter itself is unchanged: nothing of it is translated into SQL.
    expect(workingOf(added).nodes.find((n) => n.id === "filter_open")).toEqual(ORDERS_GRAPH.nodes.find((n) => n.id === "filter_open"));
    expect(editorOf(added)).toMatch(/<textarea class="govuk-textarea pipeline-editor__sql" id="f-s_select" name="s_select"[^>]*>\n<\/textarea>/);
    // On an SQL step it opens that step's form.
    const own = (await act(w, (await act(w, added, { action: "open:sql_late" })).text, { action: "sql:sql_late" })).text;
    expect(workingOf(own).nodes.filter((n) => n.kind === "sql")).toHaveLength(2);
    expect(editorOf(own)).toContain("SELECT _ref, order_ref FROM dedupe_orders WHERE days_late &gt; 3</textarea>");
  });

  it("PE48: Check SQL sends one check of the pipeline and the step, says the gate refuses nothing, and saves nothing", async () => {
    const w = await make();
    const { page, id } = await sqlStep(w, SQL, "The supplier codes of open orders.");
    w.conduit.calls.splice(0);
    const res = await act(w, page, { action: `sqlcheck:${id}`, s_label: "Codes", s_select: SQL, s_summary: "The supplier codes of open orders.", u_filter_open: "yes" });
    expect(nonGets(w)).toEqual([`POST ${CHECK_PATH}`]);
    const sent = JSON.parse(w.conduit.calls.find((c) => c.path === CHECK_PATH)?.body ?? "{}") as { pipeline: Graph; step: string };
    expect(sent.step).toBe(id);
    expect(sent.pipeline.nodes.find((n) => n.id === id)?.config).toMatchObject({ select: SQL });
    expect(textOf(editorOf(res.text))).toContain("The sandbox's gate refuses nothing in this SELECT.");
    expect((w.me.pipelines ?? [])[0]?.["pipeline"]).toEqual(ORDERS_GRAPH);
  });

  it("PE49: Check SQL on a SELECT that drops _ref shows the gate's words, the SELECT kept as typed", async () => {
    const w = await make();
    const dropped = "SELECT supplier_code FROM filter_open";
    const { page, id } = await sqlStep(w, SQL, "Codes.");
    const res = await act(w, page, { action: `sqlcheck:${id}`, s_label: "Codes", s_select: dropped, s_summary: "Codes.", u_filter_open: "yes" });
    expect(textOf(editorOf(res.text))).toContain("does not carry _ref: each row it gives must name the input rows it came from");
    expect(editorOf(res.text)).toContain(`${dropped}</textarea>`);
  });

  it("PE50: an SQL step with no summary is refused in words", async () => {
    const w = await make();
    const { page, id } = await sqlStep(w, SQL, "Codes.");
    const res = await act(w, page, { action: `apply:${id}`, s_label: "Codes", s_select: SQL, s_summary: "  ", u_filter_open: "yes" });
    expect(res.status).toBe(422);
    expect(textOf(editorOf(res.text))).toContain("A SQL step needs a summary in plain words of what it does.");
    expect(workingOf(res.text)).toEqual(workingOf(page));
  });

  it("PE51: a fuzzy match is held exactly so, the threshold a number, and the page says what it writes", async () => {
    const w = await make();
    const added = (await act(w, (await w.get(EDIT)).text, { action: "add", add: "step:fuzzy_match", reads: "sql_late", reads2: "suppliers" })).text;
    const id = workingOf(added).nodes.find((n) => n.kind === "fuzzy_match" && n.id !== "fuzzy_names")?.id as string;
    expect(textOf(editorOf(added))).toContain("A fuzzy match writes a scored SAME_AS link between the two items, marked inferred until a person confirms it, never a merge. Rows below the threshold are kept, unmatched, and counted.");
    expect(optionsOf(added, "s_same_left")).toEqual(["", "org", "depot"]);
    const set = (await act(w, added, { action: `apply:${id}`, s_label: "Listed suppliers", s_left: "sql_late", s_right: "suppliers", cmp1_left: "supplier", cmp1_right: "supplier_name", cmp1_method: "jaro_winkler", s_threshold: "0.85", a1_column: "code", s_same_left: "org", s_same_right: "depot" })).text;
    expect(workingOf(set).nodes.find((n) => n.id === id)?.config).toEqual({ left: "sql_late", right: "suppliers", compare: [{ left: "supplier", right: "supplier_name", method: "jaro_winkler" }], block_on: [], threshold: 0.85, add: [{ column: "code" }], same_as: { left: "org", right: "depot" } });
    for (const threshold of ["1", "0", "high", "1.5"]) {
      const res = await act(w, added, { action: `apply:${id}`, s_left: "sql_late", s_right: "suppliers", cmp1_left: "supplier", cmp1_right: "supplier_name", cmp1_method: "jaro_winkler", s_threshold: threshold, s_same_left: "org", s_same_right: "depot" });
      expect(res.status, threshold).toBe(422);
      expect(textOf(editorOf(res.text))).toContain("The threshold is a number between 0 and 1, not 0 or 1.");
    }
  });

  it("PE52: a fuzzy match that is not the last step is the gate's words", async () => {
    const w = await make();
    const page = (await act(w, (await w.get(EDIT)).text, { action: "add", add: "step:filter", reads: "fuzzy_names" })).text;
    expect(gateOf(page)).toContain("the fuzzy match 'Supplier names' must be the pipeline's last step: Map reads it");
  });

  it("PE53: a forged SQL step and a forged Check SQL, by a person without the right, are sent, refused by the Conduit and said", async () => {
    const holder = await make();
    const { page, id } = await sqlStep(holder, SQL, "Codes.");
    const w = await make(editor());
    // The forged settings: the copy holds the step; the gate (asked of the staging preview) is the Conduit's refusal, in its words.
    const forged = await w.post("/studio/pipelines", { ...carried(page), action: `apply:${id}`, s_label: "Codes", s_select: SQL, s_summary: "Codes.", u_filter_open: "yes" });
    expect(gateOf(forged.text)).toContain("Only a holder of write_sql_transforms may run an expert step.");
    // The forged check: sent, refused, said; nothing saved; the SQL not shown back to a person who may not edit it.
    w.conduit.calls.splice(0);
    const checked = await w.post("/studio/pipelines", { ...carried(page), action: `sqlcheck:${id}`, s_label: "Codes", s_select: SQL, s_summary: "Codes.", u_filter_open: "yes" });
    expect(nonGets(w)).toEqual([`POST ${CHECK_PATH}`]);
    expect(textOf(editorOf(checked.text))).toContain("Checking SQL needs the right to write SQL transforms, which you do not hold.");
    expect(editorOf(checked.text)).not.toMatch(/<textarea[^>]*>[^<]*supplier_code/);
    const saved = await w.post("/studio/pipelines", { ...carried(page), action: "save" });
    expect(textOf(editorOf(saved.text))).toContain("needs the right to write SQL transforms");
    expect((w.me.pipelines ?? [])[0]?.["pipeline"]).toEqual(ORDERS_GRAPH);
  });

  it("PE54: an expert step's SQL, read-only, is a block of code, escaped, never a field's value", async () => {
    const w = await make(editor());
    const page = (await act(w, (await w.get(EDIT)).text, { action: "open:sql_late" })).text;
    const shown = editorOf(page).replace(/<input type="hidden" name="(working|base|template|baseTemplate)" value="[^"]*">/g, "");
    expect(shown).not.toMatch(/value="[^"]*SELECT/);
    expect(shown).toContain("WHERE days_late &gt; 3</code></pre>");
  });
});
