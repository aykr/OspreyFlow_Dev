/**
 * A pipeline step's drawer on the GOV.UK tree, read (slice IS4b, the first part of the editor chain; ADR-140 Amendments 22 and 23;
 * `spec/09_INGEST_STUDIO.md` §1.5; Scenario PD of `spec/08_ACCEPTANCE_SCENARIOS.md`):
 *
 *   GET  /studio/pipelines?dataset=<dataset>&pipeline=<pipeline>&step=<step id>   the pipeline, with that step's drawer beside its steps
 *   GET  /studio/pipelines?dataset=<dataset>&pipeline=<pipeline>&item=<n>         … with the drawer of the n-th item it makes
 *   GET  /studio/pipelines?dataset=<dataset>&pipeline=<pipeline>&link=<n>         … with the drawer of the n-th link it makes
 *
 * Each case's id is a scenario row, and `tests/glass_trees/test_govuk_pipeline_drawer_scenario.py` holds the two in step.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a key of a step drawn by its stored name, or its value left out, or a table it reads not named by its step        -> PD1, PD2
 *  - a kind with no drawer, a blank drawer for a kind the build does not know, an expert step's SQL left out          -> PD2
 *  - a target item's choice drawn as its stored value, or a link without its two items                                -> PD3
 *  - the load's dataset by id, or a load rules link where the tree has no such page                                   -> PD4
 *  - Close that does not return to the step's own place, or no Preview                                                -> PD5
 *  - a step the pipeline does not hold told apart from one of another pipeline, or naming it                          -> PD6
 *  - a drawer, a step or a label for a reader without the right, the case or the pipeline; an oracle in the refusals  -> PD7
 *  - an answer that is not a whole pipeline drawn as a drawer with blanks                                             -> PD8
 *  - a read per step, or any read but the page's three                                                                -> PD9
 *  - "recipe" or "YAML" in the page's words                                                                           -> PD10
 * Every planted fault is the real page with one thing changed, run through the same check that finds nothing in it (PD14).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import { request } from "../support/http.js";
import { CASE_ID, EDITOR_DATASET_NAME, PIPELINE_ID, STEPS, TEMPLATE, editor, editorCase, node, supplierOrders } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, DATASET, textOf, world } from "../support/studioWorld.js";
import type { World, WorldOptions } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const open: World[] = [];
async function make(me: Person = editor(), options: WorldOptions = {}): Promise<World> {
  const w = await world(me, [], { tree: "govuk", ...options });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PIPELINE = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`;
const stepUrl = (id: string): string => `${PIPELINE}&step=${encodeURIComponent(id)}`;

const NOT_IN_PIPELINE = "That step is not in this pipeline.";
const UNREADABLE = "This pipeline could not be read just now. Try again in a few minutes.";
const NOT_FOUND = "If you typed the web address, check it is correct.";
const PREVIEW_IS_NOT_TEST = "A preview is not Test: nothing is marked tested and nothing is written.";

// ------------------------------------------------------------------------------------------------ reading a page

const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce=""');
const decode = (s: string): string =>
  s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** The drawer's `<aside>`, or `""` when there is none. */
const asideOf = (html: string): string => /<aside class="pipeline-drawer"[\s\S]*?<\/aside>/.exec(html)?.[0] ?? "";

/** The drawer's title, its kind beside it, and each settings row as `label: value`, in order. */
function drawerOf(html: string): { title: string; kind: string; rows: [string, string][]; lines: string[] } | null {
  const aside = asideOf(html);
  if (aside === "") return null;
  const heading = /<h2 class="govuk-summary-card__title">([^<]*)<span class="govuk-caption-m">([^<]*)<\/span><\/h2>/.exec(aside);
  const rows = [...aside.matchAll(/<dt class="govuk-summary-list__key">([^<]*)<\/dt><dd class="govuk-summary-list__value">([\s\S]*?)<\/dd>/g)].map(
    (m) => [decode(m[1] as string), decode((m[2] as string).replace(/<[^>]+>/g, ""))] as [string, string],
  );
  const lines = [...aside.matchAll(/<p class="govuk-body">([^<]*)<\/p>/g)].map((m) => decode(m[1] as string));
  return { title: decode((heading?.[1] ?? "").trim()), kind: decode(heading?.[2] ?? ""), rows, lines };
}

const rowsOf = (html: string): Record<string, string> => Object.fromEntries(drawerOf(html)?.rows ?? []);

// ------------------------------------------------------------------------------------------------ the checks (PD14 plants in each)

/** PD1: the Join's drawer is exactly React's labels with the step's own values, each table it reads by its step's name. */
export const JOIN_DRAWER: Record<string, string> = {
  "Step name": "Orders with suppliers",
  "Left table": "Orders (Source)",
  "Right table": "Suppliers (Source)",
  "Left key column": "supplier_code",
  "Right key column": "code",
  "Normalise both keys with (optional)": "not set",
  Keep: "Every left row",
  "Columns to bring across": "supplier_name as supplier; region",
};
function joinProblems(html: string): string[] {
  const found: string[] = [];
  const d = drawerOf(html);
  if (d === null) return ["no drawer"];
  if (d.title !== "Orders with suppliers" || d.kind !== "Join") found.push(`the drawer is titled ${d.title} (${d.kind})`);
  if (JSON.stringify(Object.fromEntries(d.rows)) !== JSON.stringify(JOIN_DRAWER)) found.push(`the Join's rows are ${JSON.stringify(d.rows)}`);
  return found;
}

/** PD3: a target item's choice is said in Amendment 23's words, never as stored. */
function choiceProblems(html: string, words: string): string[] {
  const rows = rowsOf(html);
  const found: string[] = [];
  if (rows["On match"] !== words) found.push(`On match reads ${rows["On match"]}`);
  if (/>\s*(reference|reference_only)\s*</.test(asideOf(html))) found.push("a choice is drawn as its stored value");
  return found;
}

/** PD4: the load's dataset by name, and its load rules a link only where the tree serves that page. */
function loadProblems(html: string, linked: boolean): string[] {
  const found: string[] = [];
  const rows = rowsOf(html);
  if (rows["Dataset"] !== EDITOR_DATASET_NAME) found.push(`the dataset reads ${rows["Dataset"]}`);
  const link = asideOf(html).includes(`href="/studio/load-rules?dataset=${DATASET}&amp;pipeline=${PIPELINE_ID}"`);
  if (link !== linked) found.push(linked ? "no link to the load rules" : "a link to a load rules page the tree does not serve");
  if (!linked && rows["Load rules"] !== "Its load rules are set in the Studio in the workspace.") found.push("the load rules not said in words");
  return found;
}

/** PD5: Close returns to the step's own place, which holds the step's link; Preview names the step. */
function closeProblems(html: string, id: string): string[] {
  const aside = asideOf(html);
  const close = /<a class="govuk-link" href="([^"]*)" aria-label="Close the drawer">Close<\/a>/.exec(aside)?.[1];
  const found: string[] = [];
  const anchor = /#(step-\d+)$/.exec(decode(close ?? ""))?.[1];
  if (close === undefined || anchor === undefined || !decode(close).startsWith(PIPELINE)) return [`Close goes to ${close}`];
  const place = new RegExp(`<li class="pipeline-step-item" id="${anchor}" tabindex="-1">\\s*<a class="pipeline-step" href="[^"]*step=${id}#drawer"`).test(html);
  if (!place) found.push(`#${anchor} is not the step's own place`);
  if (!aside.includes(`href="${PIPELINE.replace(/&/g, "&amp;")}&amp;step=${id}&amp;view=preview#drawer">Preview</a>`)) found.push("no Preview of the step");
  return found;
}

/** PD6 and PD7: two refusals alike, byte for byte but for the nonce. */
const alikeProblems = (a: string, b: string): string[] => (withoutNonce(a) === withoutNonce(b) ? [] : ["the two answers differ"]);

/** PD7: nothing of the pipeline on a refused page. */
const LEAKS = ["Supplier orders", "Orders with suppliers", "orders.csv", "supplier_code", "Organisation"];
const leakProblems = (html: string): string[] => LEAKS.filter((word) => html.includes(word)).map((word) => `the refusal shows ${word}`);

/** PD10: the page's words. */
function wordProblems(text: string): string[] {
  const found: string[] = [];
  if (/\brecipe/i.test(text)) found.push('the page says "recipe"');
  if (/\bYAML\b/.test(text)) found.push('the page says "YAML"');
  if (/\b(color|normalize|behavior)\b/i.test(text)) found.push("American spelling");
  return found;
}

// ------------------------------------------------------------------------------------------------ the cases

describe("a pipeline step's drawer on the GOV.UK tree (Scenario PD)", () => {
  it("PD1: the Join's drawer names the step, its kind, both tables by their steps' names, its keys, how it keeps rows and what it brings across, in React's words", async () => {
    const w = await make();
    const res = await w.get(stepUrl("join_suppliers"));
    expect(res.status).toBe(200);
    expect(joinProblems(res.text)).toEqual([]);
    // The drawer sits beside the steps: the pipeline is still drawn, and the chosen step is marked.
    expect(res.text).toMatch(/<a class="pipeline-step" href="[^"]*step=join_suppliers#drawer" aria-current="step">/);
    expect(res.text.match(/aria-current="step"/g)).toHaveLength(1);
    expect(drawerOf(res.text)?.lines).toContain("This drawer shows the step's settings. Nothing here changes the pipeline.");
  });

  it("PD2: each kind chosen in turn has its own drawer, its kind's name and its settings; an expert step read-only; a kind unknown shown as stored", async () => {
    const w = await make(editor({ pipelines: [supplierOrders()] }));
    const expected: Record<string, { kind: string; rows: Record<string, string> }> = {
      domain: { kind: "Domain model", rows: { "Domain pack": "pole" } },
      orders: { kind: "Source", rows: { "Connector profile": "csv", "Source location": "orders.csv", "Registered source": "src-orders" } },
      profile: { kind: "Profile", rows: {} },
      filter_open: { kind: "Filter", rows: { Reads: "Orders with suppliers (Join)", Conditions: "status equals open; supplier has a value" } },
      lookup_depot: {
        kind: "Lookup",
        rows: { Reads: "Open orders (Filter)", "Reference list": "depots", "Match on column": "depot_code", "Normalise the key with (optional)": "not set", "Columns to bring across": "depot_name" },
      },
      derive_total: {
        kind: "Derive",
        rows: { Reads: "Depot names (Lookup)", "New column": "total", Operation: "Add, subtract, multiply or divide", "Columns it reads": "quantity", Settings: "Arithmetic: Multiply; A number in place of a second column (optional): 4" },
      },
      union_all: { kind: "Union", rows: { "Tables to stack": "Order total (Derive); Suppliers (Source)" } },
      dedupe_orders: { kind: "Dedupe", rows: { Reads: "All deliveries (Union)", "Same row when this column matches": "order_ref" } },
      sql_late: {
        kind: "SQL transform",
        rows: { "Tables it reads": "One row an order (Dedupe)", "What it does, in plain words": "Keeps the deliveries more than three days late.", SELECT: "SELECT _ref, order_ref FROM dedupe_orders WHERE days_late > 3" },
      },
      fuzzy_names: {
        kind: "Fuzzy match",
        rows: {
          "Left table": "Late deliveries (SQL transform)",
          "Right table": "Suppliers (Source)",
          Comparisons: "supplier with supplier_name: Name similarity (Jaro-Winkler)",
          "Blocking keys": "region with region: the same value",
          "Threshold (between 0 and 1; part of the version)": "0.85",
          "Columns to bring across": "code",
          "The left row's element": "org",
          "The matched row's element": "org_matched",
        },
      },
      map: { kind: "Map", rows: {} },
      load: { kind: "Load", rows: { Dataset: EDITOR_DATASET_NAME, "Load rules": "Open load rules" } },
    };
    for (const [id, want] of Object.entries(expected)) {
      const html = (await w.get(stepUrl(id))).text;
      const d = drawerOf(html);
      expect(d?.kind, id).toBe(want.kind);
      const { "Step name": name, ...rest } = rowsOf(html);
      expect(name, id).toBeTruthy();
      expect(rest, id).toEqual(want.rows);
    }
    // The SQL step's SELECT is shown as written, read-only: in a block of code, with no field.
    const sql = asideOf((await w.get(stepUrl("sql_late"))).text);
    expect(sql).toContain('<pre class="pipeline-drawer__code"><code>SELECT _ref, order_ref FROM dedupe_orders WHERE days_late &gt; 3</code></pre>');
    expect(sql).not.toMatch(/<(form|input|textarea|select|button)\b/);
    // A kind this build does not know: named as stored, said in words, and its settings shown under their keys, never blank.
    const odd = await make(editor({ pipelines: [supplierOrders({ pipeline: { nodes: [STEPS.orders, STEPS.stranger], edges: [{ source: "orders", target: "stranger" }] } })] }));
    const html = (await odd.get(stepUrl("stranger"))).text;
    expect(drawerOf(html)?.kind).toBe("teleport");
    expect(drawerOf(html)?.lines).toContain("This build does not know this kind of step, so its settings are shown as stored.");
    expect(rowsOf(html)).toEqual({ "Step name": "Something new", "beam (shown as stored)": "up" });
  });

  it("PD3: a target item gives its type, class, match on and its choice in words; a target link its type and its two items", async () => {
    const w = await make();
    const first = (await w.get(`${PIPELINE}&item=1`)).text;
    expect(drawerOf(first)).toMatchObject({ title: "Organisation", kind: "Item" });
    expect(rowsOf(first)).toEqual({ "Entity type": "Organisation", "POLE class": "Organisation", "Match on": "identifier", "On match": "use it, or create" });
    expect(choiceProblems(first, "use it, or create")).toEqual([]);
    expect(choiceProblems((await w.get(`${PIPELINE}&item=2`)).text, "create")).toEqual([]);
    const only = await make(editor({ pipelines: [supplierOrders({ row_template: { ...TEMPLATE, entities: [{ ...TEMPLATE.entities[0], on_match: "reference_only" }] } })] }));
    expect(choiceProblems((await only.get(`${PIPELINE}&item=1`)).text, "use it only")).toEqual([]);
    const link = (await w.get(`${PIPELINE}&link=1`)).text;
    expect(drawerOf(link)).toMatchObject({ title: "SUPPLIES", kind: "Link" });
    expect(rowsOf(link)).toEqual({ "Link type for this link": "SUPPLIES", From: "Organisation", To: "Depot" });
    // What the pipeline makes is listed after its steps, each a link to its drawer.
    const page = (await w.get(PIPELINE)).text;
    expect(textOf(page)).toContain("What this pipeline makes");
    for (const href of ["&amp;item=1#drawer", "&amp;item=2#drawer", "&amp;link=1#drawer"]) expect(page).toContain(href);
  });

  it("PD4: the load names its dataset by name, and links to its load rules only where the tree serves that page", async () => {
    const w = await make();
    expect(loadProblems((await w.get(stepUrl("load"))).text, true)).toEqual([]);
    const without = await make(editor(), { pages: PAGES.filter((page) => page.id !== "studio-checks") });
    expect(loadProblems((await without.get(stepUrl("load"))).text, false)).toEqual([]);
  });

  it("PD5: Close returns to the pipeline at the step's own place; Preview names the step, and whose view offers Settings back", async () => {
    const w = await make();
    const html = (await w.get(stepUrl("join_suppliers"))).text;
    expect(closeProblems(html, "join_suppliers")).toEqual([]);
    const preview = await w.get(`${stepUrl("join_suppliers")}&view=preview`);
    expect(preview.status).toBe(200);
    // Since slice PV1 the Preview takes the settings' place, and offers Settings back.
    expect(drawerOf(preview.text)?.lines).toContain(PREVIEW_IS_NOT_TEST);
    expect(asideOf(preview.text)).toContain(`href="${PIPELINE.replace(/&/g, "&amp;")}&amp;step=join_suppliers#drawer">Settings</a>`);
    expect(drawerOf(html)?.lines).not.toContain(PREVIEW_IS_NOT_TEST);
    // An item's Close returns to the item's own place.
    expect(asideOf((await w.get(`${PIPELINE}&item=1`)).text)).toContain(`href="${PIPELINE.replace(/&/g, "&amp;")}#item-1"`);
  });

  it("PD6: a step the pipeline does not hold, one of another pipeline, and an item or link it does not make read alike: no drawer, one notice", async () => {
    const other = supplierOrders({ recipe_id: "r-deliveries", label: "OTHER-PIPELINE-NAME", pipeline: { nodes: [node("other_only", "source", "OTHER-STEP")], edges: [] } });
    const w = await make(editor({ pipelines: [supplierOrders(), other] }));
    const asked = [stepUrl("no_such_step"), stepUrl("other_only"), `${PIPELINE}&item=9`, `${PIPELINE}&link=9`, `${PIPELINE}&item=0`, `${PIPELINE}&step=a%2Fb`, `${stepUrl("join_suppliers")}&item=1`];
    const pages = await Promise.all(asked.map((url) => w.get(url)));
    for (const [at, res] of pages.entries()) {
      expect(res.status, asked[at]).toBe(200);
      expect(asideOf(res.text), asked[at]).toBe("");
      expect(textOf(res.text).split(NOT_IN_PIPELINE)).toHaveLength(2);
      expect(res.text).not.toContain("OTHER-");
      expect(alikeProblems(res.text, (pages[0] as typeof res).text), asked[at]).toEqual([]);
    }
  });

  it("PD7: access control on the recipe read: no right, a dataset the Conduit no longer opens, another dataset's and none at all are the page of a path nothing serves", async () => {
    const without = await make(editor({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") }));
    const noRight = await without.get(stepUrl("join_suppliers"));
    expect([noRight.status, textOf(noRight.text)]).toEqual([404, expect.stringContaining(NOT_FOUND)]);
    expect(leakProblems(noRight.text)).toEqual([]);

    const noCase = await make(editor({ datasetsDenied: [DATASET] }));
    const notTheirs = await noCase.get(stepUrl("join_suppliers"));
    expect(notTheirs.status).toBe(404);
    expect(leakProblems(notTheirs.text)).toEqual([]);
    // A dataset the Conduit no longer opens: its pipeline is never asked about.
    expect(noCase.conduit.calls.map((c) => c.path)).not.toContain(`/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}`);

    const elsewhere = await make(editor({ pipelines: [supplierOrders({ dataset_id: "another-dataset" })] }));
    const otherSet = await elsewhere.get(stepUrl("join_suppliers"));
    const missing = await elsewhere.get(`/studio/pipelines?dataset=${DATASET}&pipeline=r-none&step=join_suppliers`);
    expect([otherSet.status, missing.status]).toEqual([404, 404]);
    expect(leakProblems(otherSet.text)).toEqual([]);
    expect(alikeProblems(otherSet.text, missing.text)).toEqual([]);

    // Another unit's pipeline is another dataset's in all but name: refused alike.
    const unit = await make(editor({ pipelines: [supplierOrders({ owning_unit: "unit-9" })] }));
    const unitsNone = await unit.get(`/studio/pipelines?dataset=${DATASET}&pipeline=r-none&step=join_suppliers`);
    expect(alikeProblems((await unit.get(stepUrl("join_suppliers"))).text, unitsNone.text)).toEqual([]);

    // Signed out: the sign-in, with nothing of the pipeline.
    const out = await request(elsewhere.app).get(stepUrl("join_suppliers"));
    expect([out.status, out.headers["location"]]).toEqual([302, "/session/sign-in"]);
    // A viewer of the case reads the drawer (the read is at viewer level), and writes nothing.
    const viewer = await make(editor({ cases: [editorCase({ level: "viewer" })] }));
    expect(joinProblems((await viewer.get(stepUrl("join_suppliers"))).text)).toEqual([]);
    expect(viewer.conduit.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("PD8: an answer missing any required field of a pipeline is said in an alert, never drawn as a drawer with blanks", async () => {
    for (const field of ["recipe_id", "version", "status", "label", "owning_unit", "created_by", "created_at", "ready_for_profile"]) {
      const body = supplierOrders();
      delete body[field];
      // The list still holds it (the registry row is the whole pipeline but for the field), so its own read is what fails.
      const w = await make(editor({ pipelines: [field === "recipe_id" || field === "status" || field === "version" ? supplierOrders() : body] }));
      if (field === "recipe_id" || field === "status" || field === "version") w.conduit.planted.set(`/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}`, { status: 200, body });
      const res = await w.get(stepUrl("join_suppliers"));
      expect(res.status, field).toBe(502);
      expect(asideOf(res.text), field).toBe("");
      expect(res.text, field).toMatch(new RegExp(`<p role="alert">${UNREADABLE.replace(/[.]/g, "\\.")}</p>`));
    }
  });

  it("PD9: a page with a drawer reads the unit's datasets, the dataset's pipelines and the one pipeline, once each, and nothing per step", async () => {
    const w = await make();
    await w.get(stepUrl("join_suppliers"));
    const asked = w.conduit.calls.filter((c) => c.path.startsWith("/v1/investigations") || c.path.startsWith("/v1/datasets")).map((c) => `${c.method} ${c.path}`);
    expect(asked.sort()).toEqual(
      [`GET /v1/datasets`, `GET /v1/datasets/${DATASET}/ingest/recipe-registry`, `GET /v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}`].sort(),
    );
  });

  it("PD10: the words are Pipeline, never recipe, and never YAML, in every drawer; the words file says neither", async () => {
    const w = await make();
    for (const url of [PIPELINE, ...["domain", "orders", "join_suppliers", "sql_late", "fuzzy_names", "load"].map(stepUrl), `${PIPELINE}&item=1`, `${PIPELINE}&link=1`]) {
      expect(wordProblems(textOf((await w.get(url)).text)), url).toEqual([]);
    }
    const words = readFileSync(join(PAGES_DIR, "server", "views", "pipelineWords.ts"), "utf8");
    const literals = [...words.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").matchAll(/"([^"\n]*)"|`([^`\n]*)`/g)].map((m) => m[1] ?? m[2] ?? "");
    expect(literals.filter((l) => /\brecipe|\bYAML\b/i.test(l))).toEqual([]);
  });

  it("PD14: each check is red against the real page with one thing changed (rule 15)", async () => {
    const w = await make();
    const join = (await w.get(stepUrl("join_suppliers"))).text;
    // PD1: a key's label taken from its stored name.
    expect(joinProblems(join.replace(">Left key column<", ">left_key<"))).not.toEqual([]);
    expect(joinProblems(join.replace(">Every left row<", ">left<"))).not.toEqual([]);
    // PD3: the choice drawn as stored.
    const item = (await w.get(`${PIPELINE}&item=1`)).text;
    expect(choiceProblems(item.replace(">use it, or create<", ">reference<"), "use it, or create")).not.toEqual([]);
    // PD4: the link drawn where the tree has no page; the dataset by its id.
    const load = (await w.get(stepUrl("load"))).text;
    expect(loadProblems(load, false)).not.toEqual([]);
    expect(loadProblems(load.replace(`>${EDITOR_DATASET_NAME}<`, ">dataset-harbour<"), true)).not.toEqual([]);
    // PD5: Close that leaves focus at the top.
    expect(closeProblems(join.replace(/(href="[^"]*)#step-\d+(" aria-label="Close the drawer")/, "$1$2"), "join_suppliers")).not.toEqual([]);
    // PD6: the second notice naming its pipeline.
    const notice = (await w.get(stepUrl("no_such_step"))).text;
    expect(alikeProblems(notice, notice.replace(NOT_IN_PIPELINE, `${NOT_IN_PIPELINE} It is in OTHER-PIPELINE-NAME.`))).not.toEqual([]);
    // PD7: a label of the pipeline on a refusal.
    expect(leakProblems(`<p>${NOT_FOUND}</p><p>Orders with suppliers</p>`)).not.toEqual([]);
    // PD10: "recipe" planted in the words.
    expect(wordProblems(`${textOf(join)} Edit the recipe.`)).not.toEqual([]);
  });
});
