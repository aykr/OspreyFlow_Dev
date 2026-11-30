/**
 * A step's preview on the GOV.UK tree (slice PV1; ADR-140 decision 14 and Amendment 23; `spec/09_INGEST_STUDIO.md` §1.5, item 9;
 * Scenario PD, rows PD15 to PD26):
 *
 *   GET  /studio/pipelines?case=<case>&pipeline=<pipeline>&step=<step id>&view=preview   (or &item=<n> / &link=<n>)
 *
 * The drawer's Preview: the pipeline's own source as up to ten rows of its sample (`GET …/map/sample-rows/{i}`, one row a read,
 * stopping at the sample's last row), a staging step as the staging preview of that step (`POST …/staging-preview`), and a target
 * item or link, the map and the load as the dry run's report in tables (`POST …/preview-graph`, which needs the right to test
 * pipelines and marks nothing). Each row's id is a scenario row; `tests/glass_trees/test_govuk_pipeline_drawer_scenario.py` holds
 * the two in step.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - ten rows cut from more without the caption saying so, or more than ten read                                     -> PD15
 *  - a sample's end read as a failure, or a read past it                                                               -> PD16
 *  - the gate's refusals dropped from a staging step's preview                                                         -> PD17
 *  - the targets' counts taken from anything but the report                                                            -> PD18
 *  - the dry run asked for without the right, or its 403 shown                                                         -> PD19
 *  - a masked value filled in, or the masking not said                                                                 -> PD20
 *  - a row, count or column of a preview the reader may not have                                                       -> PD21
 *  - an unsaved expert step's SQL on the page                                                                          -> PD22
 *  - a failed preview drawn as an empty table                                                                          -> PD23
 *  - a Test or Deploy from the preview, or any route but the preview's                                                 -> PD24
 * The fake (`test/support/pipelineEditorConduit.ts`) refuses as the three routes do, in their order.
 */
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, ORDERS_GRAPH, PIPELINE_ID, deliveryRow, editor, editorCase, editorConduit, seedPreview, supplierOrders } from "../support/pipelineEditorConduit.js";
import type { PreviewSeed } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const open: World[] = [];
async function make(seed: PreviewSeed = {}, me: Person = editor()): Promise<World> {
  const w = await world(seedPreview(me, seed), [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PIPELINE = `/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}`;
const preview = (id: string): string => `${PIPELINE}&step=${encodeURIComponent(id)}&view=preview`;
const ROWS = (n: number): Record<string, string>[] => Array.from({ length: n }, (_, i) => deliveryRow(i));
const NOT_TEST = "A preview is not Test: nothing is marked tested and nothing is written.";
const UNREADABLE = "The preview could not be read just now. Try again in a few minutes.";
const REFUSED = "This preview is not available to you: it needs rights you do not hold, or the pipeline is no longer one of this dataset's.";

const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const asideOf = (html: string): string => /<aside class="pipeline-drawer"[\s\S]*?<\/aside>/.exec(html)?.[0] ?? "";
const strip = (s: string): string => decode(s.replace(/<[^>]+>/g, "")).trim();

interface Table {
  caption: string;
  headers: string[];
  rows: string[][];
}
/** Every table in the drawer, each with its caption, its column headers and its rows (the row's header first). */
function tablesOf(html: string): Table[] {
  return [...asideOf(html).matchAll(/<table class="govuk-table">([\s\S]*?)<\/table>/g)].map((m) => {
    const t = m[1] as string;
    return {
      caption: strip(/<caption[^>]*>([\s\S]*?)<\/caption>/.exec(t)?.[1] ?? ""),
      headers: [...(/<thead[\s\S]*?<\/thead>/.exec(t)?.[0] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((h) => strip(h[1] as string)),
      rows: [...(/<tbody[\s\S]*?<\/tbody>/.exec(t)?.[0] ?? "").matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
        [...(r[1] as string).matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => strip(c[1] as string)),
      ),
    };
  });
}
const previewCalls = (w: World): string[] =>
  w.conduit.calls.filter((c) => /\/(staging-preview|preview-graph|map\/sample-rows\/\d+)$/.test(c.path)).map((c) => `${c.method} ${c.path.replace(/^.*\/recipes\/[^/]+\//, "")}`);

// ------------------------------------------------------------------------------------------------ the checks (each planted below)

/** PD15, PD16: a sample table is the rows asked for, with the caption that says how many of the sample they are. */
function sampleProblems(html: string, shown: number, caption: string): string[] {
  const table = tablesOf(html)[0];
  if (table === undefined) return ["no table"];
  const found: string[] = [];
  if (table.caption !== caption) found.push(`the caption reads ${JSON.stringify(table.caption)}`);
  if (table.rows.length !== shown) found.push(`${table.rows.length} rows drawn`);
  if (table.headers.join() !== "Row,order_ref,supplier_code,quantity,status") found.push(`the headers are ${table.headers.join()}`);
  if (table.rows.some((r, i) => r[0] !== String(i + 1))) found.push("a row is not headed by its number");
  return found;
}

/** PD17: the gate's refusals stand above the table, in their own words. */
function problemsProblems(html: string, words: string[]): string[] {
  const aside = asideOf(html);
  const list = /<ul class="govuk-list govuk-list--bullet pipeline-preview__problems">([\s\S]*?)<\/ul>/.exec(aside)?.[1] ?? "";
  const said = [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => strip(m[1] as string));
  const found: string[] = said.join("|") === words.join("|") ? [] : [`the refusals read ${JSON.stringify(said)}`];
  if (aside.indexOf("pipeline-preview__problems") > aside.indexOf("<table")) found.push("the refusals are not above the table");
  return found;
}

/** PD18: the targets' tables are the report's counts. */
function graphProblems(html: string): string[] {
  const t = tablesOf(html);
  const found: string[] = [];
  const by = (caption: string) => t.find((x) => x.caption === caption)?.rows ?? [];
  if (JSON.stringify(by("Entities")) !== JSON.stringify([["Organisation", "2", "5"], ["Depot", "1", "0"]])) found.push(`entities ${JSON.stringify(by("Entities"))}`);
  if (JSON.stringify(by("Edges")) !== JSON.stringify([["SUPPLIES", "4"]])) found.push(`edges ${JSON.stringify(by("Edges"))}`);
  if (JSON.stringify(by("Rejected rows, by cause")) !== JSON.stringify([["the row has no supplier_code", "3", "row 3: ORD-1002"]])) found.push(`rejections ${JSON.stringify(by("Rejected rows, by cause"))}`);
  if (!textOf(asideOf(html)).includes("10 row(s) read — the source has more rows than were verified.")) found.push("the rows read are not said");
  return found;
}

/** PD22, PD24: nothing of a Test, a Deploy or an unsaved step's SQL in the drawer. */
function notTestProblems(html: string): string[] {
  const aside = asideOf(html);
  const found: string[] = [];
  if (!textOf(aside).includes(NOT_TEST)) found.push("the drawer does not say a preview is not Test");
  if (/<(form|button)\b/.test(aside) || />\s*(Run the test|Test this pipeline|Deploy[^<]*)\s*</.test(aside)) found.push("a Test or a Deploy from the preview");
  return found;
}

const REPORT = {
  rows_read: 10,
  rows_deduplicated: 0,
  sample_is_whole_source: false,
  values_masked: false,
  entities_by_type: { Organisation: { created: 2, referenced: 5 }, Depot: { created: 1, referenced: 0 } },
  edges_by_type: { SUPPLIES: { created: 4 } },
  rejections: [{ reason: "the row has no supplier_code", count: 3, samples: [{ row_index: 2, sample: "ORD-1002" }] }],
  nodes: [],
  edges: [],
  would_raise: [],
  checks_not_judged: [],
  checks_judged: 0,
};

// ------------------------------------------------------------------------------------------------ the cases

describe("a step's preview on the GOV.UK tree (Scenario PD, PV1)", () => {
  it("PD15: the pipeline's own source previews as the first ten rows of a forty-row sample, said so, with ten reads", async () => {
    const w = await make({ rows: ROWS(40) });
    const res = await w.get(preview("orders"));
    expect(res.status).toBe(200);
    expect(sampleProblems(res.text, 10, "The first 10 rows of the sample")).toEqual([]);
    expect(tablesOf(res.text)[0]?.rows[0]).toEqual(["1", "ORD-1000", "SUP-1", "1", "open"]);
    expect(previewCalls(w)).toEqual(Array.from({ length: 10 }, (_, i) => `GET map/sample-rows/${i}`));
    // The preview takes the settings' place: the drawer offers Settings, and the settings rows are not drawn.
    expect(asideOf(res.text)).toContain(">Settings</a>");
    expect(asideOf(res.text)).not.toContain("govuk-summary-list");
  });

  it("PD16: a four-row sample previews all four, said so, and no fifth row is asked for", async () => {
    const w = await make({ rows: ROWS(4) });
    expect(sampleProblems((await w.get(preview("orders"))).text, 4, "All 4 rows of the sample")).toEqual([]);
    expect(previewCalls(w)).toEqual(["GET map/sample-rows/0", "GET map/sample-rows/1", "GET map/sample-rows/2", "GET map/sample-rows/3"]);
    // An empty sample is said, with no table; another source than the pipeline's own is previewed where a step reads it.
    const none = await make({ rows: [] });
    const empty = await none.get(preview("orders"));
    expect(tablesOf(empty.text)).toEqual([]);
    expect(textOf(asideOf(empty.text))).toContain("The sample has no rows.");
    const other = await make({ rows: ROWS(4) });
    expect(textOf(asideOf((await other.get(preview("suppliers"))).text))).toContain("This source's rows are previewed in the steps that read it.");
    expect(previewCalls(other)).toEqual([]);
  });

  it("PD17: a staging step previews as the staging preview of that step, the gate's refusals above its table", async () => {
    const problems = ["the Filter Open orders reads a column its table does not have: stat"];
    const w = await make({
      rows: ROWS(40),
      staging: {
        filter_open: { step: "filter_open", problems, columns: ["order_ref", "status"], rows: [{ order_ref: "ORD-1000", status: "open" }, { order_ref: "ORD-1003", status: "open" }], values_masked: false, rows_sampled: 10, counts: [], rejections: [], profile: null },
      },
    });
    const res = await w.get(preview("filter_open"));
    expect(problemsProblems(res.text, problems)).toEqual([]);
    const table = tablesOf(res.text)[0];
    expect(table).toEqual({ caption: "The 2 rows this step gives from the first 10 rows of each source", headers: ["Row", "order_ref", "status"], rows: [["1", "ORD-1000", "open"], ["2", "ORD-1003", "open"]] });
    // The page sends the pipeline as it read it, and the step.
    const sent = w.conduit.calls.find((c) => c.path.endsWith("/staging-preview"));
    expect(JSON.parse(sent?.body ?? "{}")).toEqual({ pipeline: ORDERS_GRAPH, step: "filter_open" });
  });

  it("PD18: a target item, a link, the map and the load preview the dry run's report as tables, each count the report's", async () => {
    const w = await make({ graph: REPORT });
    for (const url of [`${PIPELINE}&item=1&view=preview`, `${PIPELINE}&link=1&view=preview`, preview("map"), preview("load")]) {
      expect(graphProblems((await w.get(url)).text), url).toEqual([]);
    }
    expect(previewCalls(w)).toEqual(["POST preview-graph", "POST preview-graph", "POST preview-graph", "POST preview-graph"]);
  });

  it("PD19: without the right to test pipelines, the targets' preview is the right's words, and the dry run is never asked for", async () => {
    const w = await make({ graph: REPORT }, editor({ rights: ALL_RIGHTS.filter((r) => r !== "verify_pipelines") }));
    const res = await w.get(`${PIPELINE}&item=1&view=preview`);
    expect(res.status).toBe(200);
    expect(textOf(asideOf(res.text))).toContain("A graph Preview runs Test's dry run, so it needs the right to test pipelines, which you do not hold.");
    expect(tablesOf(res.text)).toEqual([]);
    expect(previewCalls(w)).toEqual([]);
    expect(res.text).not.toContain("right_required");
  });

  it("PD20: a shape-masked sample is shown as sent and said, never filled in", async () => {
    const masked = ROWS(3).map(() => ({ order_ref: "AAA-0000", supplier_code: "AAA-0", quantity: "0", status: "aaaa" }));
    const w = await make({ rows: masked, masked: true });
    const res = await w.get(preview("orders"));
    expect(tablesOf(res.text)[0]?.rows).toEqual([["1", "AAA-0000", "AAA-0", "0", "aaaa"], ["2", "AAA-0000", "AAA-0", "0", "aaaa"], ["3", "AAA-0000", "AAA-0", "0", "aaaa"]]);
    expect(textOf(asideOf(res.text))).toContain("You are not cleared for this source's marking, so its values are shown shape-masked.");
    expect(res.text).not.toContain("ORD-100");
    // A staging preview withheld for the reader (masked, no rows) is said, with no table.
    const held = await make({ staging: { filter_open: { step: "filter_open", problems: [], columns: [], rows: [], values_masked: true, rows_sampled: 0 } } });
    const withheld = await held.get(preview("filter_open"));
    expect(tablesOf(withheld.text)).toEqual([]);
    expect(textOf(asideOf(withheld.text))).toContain("You may not view every row this step reads, so its preview is withheld.");
  });

  it("PD21: access control on each preview read: one sentence, no row, count or column name; the refusals alike", async () => {
    // Without Edit pipelines, or for another dataset's pipeline or none: the page of a path nothing serves, and no preview read.
    const without = await make({ rows: ROWS(40) }, editor({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") }));
    expect((await without.get(preview("orders"))).status).toBe(404);
    expect(previewCalls(without)).toEqual([]);
    const elsewhere = await make({ rows: ROWS(40) }, editor({ pipelines: [supplierOrders({ dataset_id: "another-dataset" })] }));
    const a = await elsewhere.get(preview("orders"));
    const b = await elsewhere.get(`/studio/pipelines?case=${CASE_ID}&pipeline=r-none&step=orders&view=preview`);
    expect([a.status, b.status]).toEqual([404, 404]);
    expect(a.text.replace(/nonce="[^"]*"/g, "")).toBe(b.text.replace(/nonce="[^"]*"/g, ""));
    expect(previewCalls(elsewhere)).toEqual([]);
    // A viewer of the case may read the table previews, but the dry run needs the editor's level: one sentence.
    const viewer = await make({ graph: REPORT, rows: ROWS(2) }, editor({ cases: [editorCase({ level: "viewer" })] }));
    const graph = await viewer.get(`${PIPELINE}&item=1&view=preview`);
    expect(textOf(asideOf(graph.text))).toContain(REFUSED);
    expect(tablesOf(graph.text)).toEqual([]);
    expect(sampleProblems((await viewer.get(preview("orders"))).text, 2, "All 2 rows of the sample")).toEqual([]);
    // A pipeline gone from the reader between the page's read and the preview's: the same sentence for each route, no row.
    const raced = await make({ rows: ROWS(40), graph: REPORT });
    for (const route of ["staging-preview", "preview-graph", "map/sample-rows/0"]) {
      raced.conduit.planted.set(`/v1/investigations/${CASE_ID}/ingest/recipes/${PIPELINE_ID}/${route}`, { status: 404, body: { error: "studio_recipe_not_found" } });
    }
    const said = await Promise.all([preview("orders"), preview("filter_open"), `${PIPELINE}&item=1&view=preview`].map(async (url) => textOf(asideOf((await raced.get(url)).text))));
    for (const text of said) {
      expect(text).toContain(REFUSED);
      for (const hidden of ["order_ref", "ORD-1000", "Organisation 2"]) expect(text).not.toContain(hidden);
    }
  });

  it("PD22: an expert step the saved pipeline does not hold, for a reader without write_sql_transforms, is the refusal's words, no SQL", async () => {
    const saved = { nodes: ORDERS_GRAPH.nodes.filter((n) => n.kind !== "sql"), edges: ORDERS_GRAPH.edges };
    const w = await make({ rows: ROWS(10), saved }, editor());
    const res = await w.get(preview("sql_late"));
    expect(textOf(asideOf(res.text))).toContain("This preview would run an expert step that is not saved, which needs the right to write SQL transforms.");
    expect(tablesOf(res.text)).toEqual([]);
    expect(res.text).not.toContain("days_late");
    // A holder of the right is shown the step's preview.
    const holder = await make({ rows: ROWS(10), saved }, editor({ rights: [...ALL_RIGHTS, "verify_pipelines", "write_sql_transforms"] }));
    expect(tablesOf((await holder.get(preview("sql_late"))).text)).toHaveLength(1);
  });

  it("PD23: a preview that failed, or an answer that is not a preview, is said in an alert, never an empty table", async () => {
    const cases: PreviewSeed[] = [
      { rows: ROWS(10), fail: { staging: { status: 500, body: { detail: "Internal Server Error" } } } },
      { rows: ROWS(10), staging: { filter_open: { oops: true } } },
      { rows: ROWS(10), fail: { sample: { status: 500, body: { detail: "Internal Server Error" } } } },
      { graph: { nothing: "here" } },
    ];
    const urls = [preview("filter_open"), preview("filter_open"), preview("orders"), `${PIPELINE}&item=1&view=preview`];
    for (const [at, seed] of cases.entries()) {
      const w = await make(seed);
      const aside = asideOf((await w.get(urls[at] as string)).text);
      expect(tablesOf(aside), String(at)).toEqual([]);
      expect(aside, String(at)).toMatch(new RegExp(`<p class="govuk-body" role="alert">${UNREADABLE.replace(/[.]/g, "\\.")}</p>`));
    }
  });

  it("PD24: a preview is not Test: it says so, offers no Test or Deploy, and sends only the preview's routes", async () => {
    const w = await make({ rows: ROWS(40), graph: REPORT });
    for (const url of [preview("orders"), preview("filter_open"), preview("load")]) expect(notTestProblems((await w.get(url)).text), url).toEqual([]);
    const sent = w.conduit.calls.map((c) => `${c.method} ${c.path}`).filter((c) => !c.startsWith("GET /v1/investigations") || /\/(verify|publish|run)$/.test(c));
    // The frame's two reads (FRM1: HM2, SB2) are each render's, not the preview's.
    expect(sent.filter((c) => !/^GET \/v1\/(me\/rights|handling-scheme)$/.test(c) && !/^POST .*\/(staging-preview|preview-graph)$/.test(c))).toEqual([]);
    expect(w.conduit.calls.some((c) => /\/(verify|publish|run|pipeline|row-template)$/.test(c.path))).toBe(false);
  });

  it("planted: each preview check is red against the real page with one thing changed (rule 15)", async () => {
    const w = await make({ rows: ROWS(40), graph: REPORT, staging: { filter_open: { step: "filter_open", problems: ["a refusal"], columns: ["order_ref"], rows: [{ order_ref: "ORD-1000" }], rows_sampled: 10 } } });
    const source = (await w.get(preview("orders"))).text;
    // The caption dropped while the rows are cut to ten.
    expect(sampleProblems(source.replace("The first 10 rows of the sample", "Rows"), 10, "The first 10 rows of the sample")).not.toEqual([]);
    const step = (await w.get(preview("filter_open"))).text;
    expect(problemsProblems(step.replace("<li>a refusal</li>", ""), ["a refusal"])).not.toEqual([]);
    const graph = (await w.get(`${PIPELINE}&item=1&view=preview`)).text;
    expect(graphProblems(graph.replace(">5<", ">1<"))).not.toEqual([]);
    expect(notTestProblems(graph.replace("</aside>", '<a href="/studio/verify">Test this pipeline</a></aside>'))).not.toEqual([]);
  });
});
