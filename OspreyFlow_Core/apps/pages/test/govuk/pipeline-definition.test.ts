/**
 * A pipeline's definition on the GOV.UK tree (slice IS4d; ADR-140 decision 3 and Amendments 22 and 23; the owner's O6 (a);
 * `spec/09_INGEST_STUDIO.md` §1.5, item 10; Scenario PD, rows PD27 to PD37):
 *
 *   GET  /studio/pipelines?case=<case>&pipeline=<pipeline>&view=definition   the definition, as text; a form for whoever may save it
 *   POST /studio/pipelines                                                    `_csrf`, `case`, `pipeline`, `text`: the save
 *
 * Who may edit it is whoever the Conduit lets save the pipeline (O6 (a)): Edit pipelines, the editor's level on the case, a draft;
 * an expert step needs `write_sql_transforms`, which the Conduit alone judges. The fake (`pipelineEditorConduit.ts`) refuses as
 * `GET` and `PUT …/pipeline/yaml` do, in their order.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the text left out, or put in an attribute, or no caption                                                          -> PD27
 *  - a save that sends more than the text, or more than one PUT, or no banner                                          -> PD28
 *  - a refused save that loses what was typed, or hides the gate's words                                               -> PD29
 *  - the page refusing an expert change itself, from its own guess of the right                                        -> PD30
 *  - a form for a viewer or for a deployed pipeline                                                                    -> PD31
 *  - the text shown to a reader the Conduit refuses; a forged save not said                                            -> PD32
 *  - a save sent without the anti-forgery token                                                                        -> PD33
 *  - a failed read drawn as an empty block                                                                             -> PD34
 *  - "YAML" or "recipe" in the page's words                                                                            -> PD35
 */
import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import { MAX_FORM_BYTES, formLimitsOf } from "../../server/pages.js";
import type { PageModule } from "../../server/pages.js";

import { CASE_ID, ORDERS_GRAPH, PIPELINE_ID, definitionOf, editor, editorCase, editorConduit, node, supplierOrders } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, textOf, world } from "../support/studioWorld.js";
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

const PIPELINE = `/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}`;
const DEFINITION = `${PIPELINE}&view=definition`;
const YAML_PATH = `/v1/investigations/${CASE_ID}/ingest/recipes/${PIPELINE_ID}/pipeline/yaml`;
const SAVE = { case: CASE_ID, pipeline: PIPELINE_ID, base: definitionOf(ORDERS_GRAPH) };

const VIEWER = "To change this definition you need the editor's level on this case.";
const DEPLOYED = "This pipeline is deployed, so its definition is not changed here: open a new version of it to change it.";
const SAVED = "The definition is saved.";
const STALE = "Someone changed this pipeline since you opened its definition, so nothing was saved. Your text is kept below: open the definition again to see the change.";
const UNREADABLE = "The definition could not be read just now. Try again in a few minutes.";

const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const sectionOf = (html: string): string => /<section class="pipeline-definition" id="definition"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const preOf = (html: string): string | undefined => {
  const m = /<pre class="pipeline-definition__text"><code>([\s\S]*?)<\/code><\/pre>/.exec(sectionOf(html));
  return m === null ? undefined : decode(m[1] as string);
};
const textareaOf = (html: string): string | undefined => {
  const m = /<textarea class="govuk-textarea[^"]*" id="definition-text" name="text"[^>]*>([\s\S]*?)<\/textarea>/.exec(sectionOf(html));
  return m === null ? undefined : decode(m[1] as string).replace(/^\n/, "");
};
const puts = (w: World) => w.conduit.calls.filter((c) => c.method === "PUT" && c.path === YAML_PATH);
const stored = (w: World): unknown => (w.me.pipelines ?? [])[0]?.["pipeline"];

// ------------------------------------------------------------------------------------------------ the checks (planted below)

/** PD27: the text in its block, captioned. */
function readProblems(html: string, text: string): string[] {
  const found: string[] = [];
  if (preOf(html) !== text && textareaOf(html) !== text) found.push("the text is not the definition");
  if (!sectionOf(html).includes('<h2 class="govuk-heading-m" id="definition-heading">The definition of Supplier orders, version 2</h2>')) found.push("no caption naming the pipeline and its version");
  if (/="[^"]*"nodes"/.test(decode(sectionOf(html)))) found.push("the text is in an attribute");
  return found;
}

/** PD28: one PUT, of exactly the text. */
function sentProblems(w: World, text: string): string[] {
  const sent = puts(w);
  if (sent.length !== 1) return [`${sent.length} saves sent`];
  const body = JSON.parse(sent[0]?.body ?? "{}") as Record<string, unknown>;
  return JSON.stringify(body) === JSON.stringify({ text }) ? [] : [`the save sent ${JSON.stringify(Object.keys(body))}`];
}

/** PD29, PD30: the refusal's words in an error summary, the text kept. */
function refusedProblems(html: string, words: string, typed: string): string[] {
  const found: string[] = [];
  const summary = /<div class="govuk-error-summary"[\s\S]*?<\/div>\s*<\/div>/.exec(html)?.[0] ?? "";
  if (!textOf(summary).includes(words)) found.push("the refusal's words are not in an error summary");
  if (textareaOf(html) !== typed) found.push("what was typed is not kept");
  return found;
}

/** PD31: no form. */
const formProblems = (html: string): string[] => (/<form[^>]*action="\/studio\/pipelines"/.test(sectionOf(html)) ? ["a form to save the definition"] : []);

/** PD35: the page's words. */
const wordProblems = (text: string): string[] => [/\bYAML\b/.test(text) ? 'the page says "YAML"' : "", /\brecipe/i.test(text) ? 'the page says "recipe"' : ""].filter(Boolean);

// ------------------------------------------------------------------------------------------------ the cases

const EDITED = definitionOf({ ...ORDERS_GRAPH, nodes: ORDERS_GRAPH.nodes.map((n) => (n.id === "filter_open" ? { ...n, label: "Orders still open" } : n)) });
const CYCLE = definitionOf({ ...ORDERS_GRAPH, edges: [...ORDERS_GRAPH.edges, { source: "load", target: "domain" }] });
const WITH_SQL = definitionOf({ nodes: [...ORDERS_GRAPH.nodes, node("sql_more", "sql", "More", { inputs: ["dedupe_orders"], select: "SELECT _ref FROM dedupe_orders", summary: "All." })], edges: ORDERS_GRAPH.edges });

describe("a pipeline's definition on the GOV.UK tree (Scenario PD, IS4d)", () => {
  it("PD27: the definition is shown as text in a block of its own, captioned with the pipeline's name and version", async () => {
    const viewer = await make(editor({ cases: [editorCase({ level: "viewer" })] }));
    const res = await viewer.get(DEFINITION);
    expect(res.status).toBe(200);
    expect(preOf(res.text)).toBe(definitionOf(ORDERS_GRAPH));
    expect(readProblems(res.text, definitionOf(ORDERS_GRAPH))).toEqual([]);
    // The pipeline page links to its definition.
    expect((await viewer.get(PIPELINE)).text).toContain(`href="${DEFINITION.replace(/&/g, "&amp;")}#definition">Definition</a>`);
  });

  it("PD28: a person the Conduit lets save it is given the text in a labelled field and saves it with one PUT of exactly the text", async () => {
    const w = await make();
    const page = await w.get(DEFINITION);
    expect(textareaOf(page.text)).toBe(definitionOf(ORDERS_GRAPH));
    expect(sectionOf(page.text)).toContain('<label class="govuk-label govuk-label--s" for="definition-text">The pipeline&#39;s definition</label>');
    expect(sectionOf(page.text)).toContain('<button type="submit" class="govuk-button" data-module="govuk-button">Save the definition</button>');
    const res = await w.post("/studio/pipelines", { ...SAVE, text: EDITED });
    expect([res.status, res.headers["location"]]).toEqual([303, `${DEFINITION}&saved=1#definition`]);
    expect(sentProblems(w, EDITED)).toEqual([]);
    const after = await w.get(`${DEFINITION}&saved=1`);
    expect(textOf(after.text)).toContain(SAVED);
    expect(textareaOf(after.text)).toBe(EDITED);
  });

  it("PD29: a save the gate refuses shows the gate's words, keeps the text as typed, and saves nothing", async () => {
    const w = await make();
    const cycle = await w.post("/studio/pipelines", { ...SAVE, text: CYCLE });
    expect(cycle.status).toBe(422);
    expect(refusedProblems(cycle.text, "the pipeline holds a cycle; data must flow one way", CYCLE)).toEqual([]);
    expect(stored(w)).toEqual(ORDERS_GRAPH);
    // A text that is not a pipeline: the Conduit's words, with "definition" for its "YAML".
    const garbled = await w.post("/studio/pipelines", { ...SAVE, text: "nodes: [" });
    expect(refusedProblems(garbled.text, "the definition cannot be read (line 1): expected a pipeline", "nodes: [")).toEqual([]);
    expect(wordProblems(textOf(garbled.text))).toEqual([]);
    expect(textOf(cycle.text)).not.toContain(SAVED);
  });

  it("PD30: an added SQL step, saved without write_sql_transforms, is the Conduit's refusal in its words; the page sends it first", async () => {
    const w = await make();
    const res = await w.post("/studio/pipelines", { ...SAVE, text: WITH_SQL });
    expect(puts(w)).toHaveLength(1);
    expect(refusedProblems(res.text, "The pipeline's other steps can be edited without it.", WITH_SQL)).toEqual([]);
    expect(stored(w)).toEqual(ORDERS_GRAPH);
    const holder = await make(editor({ rights: [...ALL_RIGHTS, "verify_pipelines", "write_sql_transforms"] }));
    expect((await holder.post("/studio/pipelines", { ...SAVE, text: WITH_SQL })).status).toBe(303);
  });

  it("PD31: a viewer, and a deployed pipeline, read with no form and the words for why; a composite case's save is its refusal's words", async () => {
    const viewer = await make(editor({ cases: [editorCase({ level: "viewer" })] }));
    const v = await viewer.get(DEFINITION);
    expect(formProblems(v.text)).toEqual([]);
    expect(textOf(sectionOf(v.text))).toContain(VIEWER);
    const deployed = await make(editor({ pipelines: [supplierOrders({ status: "published" })] }));
    const d = await deployed.get(DEFINITION);
    expect(formProblems(d.text)).toEqual([]);
    expect(textOf(sectionOf(d.text))).toContain(DEPLOYED);
    const composite = await make(editor({ datasetKind: "composite" }));
    const c = await composite.post("/studio/pipelines", { ...SAVE, text: EDITED });
    expect(refusedProblems(c.text, "This case reads a composite dataset, which is read-only: nothing is loaded into it.", EDITED)).toEqual([]);
  });

  it("PD32: access control on the read and the write: nothing of the text for a reader the Conduit refuses; a forged save is refused and said", async () => {
    const without = await make(editor({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") }));
    expect((await without.get(DEFINITION)).status).toBe(404);
    expect(without.conduit.calls.some((c) => c.path === YAML_PATH)).toBe(false);
    expect((await without.post("/studio/pipelines", { ...SAVE, text: EDITED })).status).toBe(404);
    expect(puts(without)).toHaveLength(0);
    const elsewhere = await make(editor({ pipelines: [supplierOrders({ dataset_id: "another-dataset" })] }));
    const a = await elsewhere.get(DEFINITION);
    const b = await elsewhere.get(`/studio/pipelines?case=${CASE_ID}&pipeline=r-none&view=definition`);
    expect([a.status, b.status]).toEqual([404, 404]);
    expect(a.text.replace(/nonce="[^"]*"/g, "")).toBe(b.text.replace(/nonce="[^"]*"/g, ""));
    expect(a.text).not.toContain("join_suppliers");
    // A viewer's forged save: sent, refused by the Conduit, said in the viewer's words, nothing saved.
    const viewer = await make(editor({ cases: [editorCase({ level: "viewer" })] }));
    const forged = await viewer.post("/studio/pipelines", { ...SAVE, text: EDITED });
    expect(puts(viewer)).toHaveLength(1);
    expect(refusedProblems(forged.text, VIEWER, EDITED)).toEqual([]);
    expect(stored(viewer)).toEqual(ORDERS_GRAPH);
  });

  it("PD33: a save without the anti-forgery token is refused, and nothing is sent", async () => {
    const w = await make();
    const res = await w.post("/studio/pipelines", { ...SAVE, text: EDITED }, false);
    expect(res.status).toBe(403);
    expect(w.conduit.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("PD34: a read of the definition that failed is said in an alert, never an empty block", async () => {
    const w = await make();
    w.conduit.planted.set(YAML_PATH, { status: 500, body: { detail: "Internal Server Error" } });
    const res = await w.get(DEFINITION);
    expect(preOf(res.text)).toBeUndefined();
    expect(textareaOf(res.text)).toBeUndefined();
    expect(sectionOf(res.text)).toContain(`<p class="govuk-body" role="alert">${UNREADABLE}</p>`);
    w.conduit.planted.set(YAML_PATH, { status: 200, body: { words: "not a definition" } });
    expect(sectionOf((await w.get(DEFINITION)).text)).toContain(`role="alert">${UNREADABLE}`);
  });

  it("PD35: the words say definition, never YAML or recipe, and nothing on the view runs", async () => {
    const w = await make();
    for (const url of [DEFINITION, `${DEFINITION}&saved=1`]) {
      const html = (await w.get(url)).text;
      expect(wordProblems(textOf(html)), url).toEqual([]);
      expect(sectionOf(html)).not.toMatch(/<script\b|\son[a-z]+=/);
    }
  });

  it("PD38: a save of a definition someone changed since it was opened is refused in words, before anything is sent, the text kept", async () => {
    const w = await make();
    const page = await w.get(DEFINITION);
    const base = decode(/<input type="hidden" name="base" value="([^"]*)">/.exec(page.text)?.[1] ?? "");
    expect(base).toBe(definitionOf(ORDERS_GRAPH));
    // Someone else saves meanwhile.
    const record = (w.me.pipelines ?? [])[0] as Record<string, unknown>;
    record["pipeline"] = { ...ORDERS_GRAPH, nodes: ORDERS_GRAPH.nodes.map((n) => (n.id === "load" ? { ...n, label: "Load it" } : n)) };
    const res = await w.post("/studio/pipelines", { ...SAVE, base, text: EDITED });
    expect(puts(w)).toHaveLength(0);
    expect(refusedProblems(res.text, STALE, EDITED)).toEqual([]);
    // A browser sends the base's line breaks as CR LF (the HTML form encoding): that is the same text, and saves.
    const fresh = await make();
    const crlf = await fresh.post("/studio/pipelines", { ...SAVE, base: definitionOf(ORDERS_GRAPH).replace(/\n/g, "\r\n"), text: EDITED.replace(/\n/g, "\r\n") });
    expect(crlf.status).toBe(303);
    // A save with no base is refused the same way: the page never saves a copy it cannot place.
    const none = await w.post("/studio/pipelines", { ...SAVE, text: EDITED });
    expect(puts(w)).toHaveLength(0);
    expect(refusedProblems(none.text, STALE, EDITED)).toEqual([]);
  });

  it("PD28: the definition's larger form is this page's alone: another page still refuses past 16 kB, and a page may ask for no more than 1 MiB", async () => {
    const w = await make();
    const big = `${definitionOf(ORDERS_GRAPH)}${" ".repeat(20_000)}`;
    // The pipeline page takes it (the gate reads the text; a trailing space changes nothing it declares).
    expect((await w.post("/studio/pipelines", { ...SAVE, text: big })).status).toBe(303);
    // Every other page keeps the 16 kB it had.
    expect((await w.post("/studio/model", { case: CASE_ID, note: " ".repeat(20_000) })).status).toBe(413);
    // Past the cap, or without POST, a page list does not start.
    const pipelinePage = PAGES.find((p) => p.id === "studio-pipelines-place" && p.trees?.includes("govuk")) as PageModule;
    expect(() => formLimitsOf([{ ...pipelinePage, formBytes: MAX_FORM_BYTES + 1 }])).toThrow(/at most 1048576/);
    expect(() => formLimitsOf([{ ...pipelinePage, methods: ["GET"] }])).toThrow(/only with POST/);
    // FC11's Review submitted data asks for a larger form too: a merge posts up to 500 items with their tokens (RV14, RV16).
    expect(formLimitsOf(PAGES)).toEqual(new Map([["/studio/pipelines", MAX_FORM_BYTES], ["/studio/review-submitted", 256 * 1024]]));
  });

  it("planted: each definition check is red against the real page with one thing changed (rule 15)", async () => {
    const w = await make();
    const page = (await w.get(DEFINITION)).text;
    expect(readProblems(page.replace(/<textarea([^>]*)>[\s\S]*?<\/textarea>/, '<textarea$1 data-text="{&quot;nodes&quot;"></textarea>'), definitionOf(ORDERS_GRAPH))).not.toEqual([]);
    expect(formProblems(page)).not.toEqual([]);
    const refused = (await w.post("/studio/pipelines", { ...SAVE, text: CYCLE })).text;
    expect(refusedProblems(refused.replace(/(<textarea[^>]*>)[\s\S]*?(<\/textarea>)/, `$1${definitionOf(ORDERS_GRAPH)}$2`), "the pipeline holds a cycle; data must flow one way", CYCLE)).not.toEqual([]);
    expect(wordProblems("Save the YAML")).not.toEqual([]);
  });
});
