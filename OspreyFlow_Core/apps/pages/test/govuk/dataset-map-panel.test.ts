/**
 * The dataset map's detail panel on the GOV.UK tree (slice DM2; ADR-140 Amendment 23 point 8; Amendment 22 item 7; Scenario DM, rows
 * DM39 to DM49). A box of the drawn map chosen (`&chosen=<kind>:<id>`) opens an `<aside>` beside the drawing: a pipeline's facts and
 * its actions (Test, Deploy as v{n}, Deploy and run now, the scenario's Load now), a source's pipelines, a type's class and
 * pipelines. The actions are IS4e's own (`pipelineActions.ts`'s `runAction`, which calls the Test and Deploy pages' own
 * functions), posted to the map as the person, offered by right, never for a pipeline that writes nothing; a forged post is sent
 * and the Conduit's refusal said. The panel reads nothing the map has not read.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a field read by a call of the panel's own, or a fact left out                                                     -> DM39
 *  - a hidden pipeline named or counted                                                                                -> DM40
 *  - Open the source drawn for a reader who may not read sources                                                       -> DM41
 *  - Test not the Test page's own call, or the report not drawn                                                        -> DM42
 *  - the run sent after a refused deploy                                                                               -> DM43
 *  - Test or Deploy offered for a pipeline that writes nothing                                                         -> DM44
 *  - a hidden pipeline named in the notice                                                                             -> DM45
 *  - an action offered without its right, or a forged post not sent                                                    -> DM46
 *  - an action taken without the anti-forgery token                                                                    -> DM47
 */
import { afterEach, describe, expect, it } from "vitest";

import { DEPOT_VISITS, SUPPLIER_ORDERS, reader, recipe } from "../support/datasetMapFixture.js";
import { editorConduit, refuseAction } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";
import { follow } from "../kit/scriptsOff.js";
import { checkPage } from "../kit/pageRules.js";
import { worldPage } from "../support/worldPage.js";

const open: World[] = [];
async function make(me: Person): Promise<World> {
  const w = await world(me, [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const MAP = `/studio/dataset-map?case=${CASE_ID}&dataset=${DATASET}`;
const RECIPES = `/v1/investigations/${CASE_ID}/ingest/recipes`;
const RIGHTS = [...ALL_RIGHTS.filter((r) => r !== "add_ingest_files"), "verify_pipelines"];
const actor = (over: Partial<Person> = {}): Person => reader({ rights: RIGHTS, ...over });

const panelOf = (html: string): string => /<aside class="dataset-map-panel"[\s\S]*?<\/aside>/.exec(html)?.[0] ?? "";
const factsOf = (html: string): Record<string, string> =>
  Object.fromEntries(
    [...panelOf(html).matchAll(/<dt class="govuk-summary-list__key">([\s\S]*?)<\/dt>\s*<dd class="govuk-summary-list__value">([\s\S]*?)<\/dd>/g)].map((m) => [textOf(m[1] as string), textOf(m[2] as string)]),
  );
const buttonsOf = (html: string): string[] => [...panelOf(html).matchAll(/<button[^>]*name="action" value="([^"]+)"/g)].map((m) => m[1] as string);
const callsTo = (w: World, method: string, tail: string) => w.conduit.calls.filter((c) => c.method === method && c.path.endsWith(tail));
const act = (w: World, pipeline: string, action: string) => w.post("/studio/dataset-map", { case: CASE_ID, dataset: DATASET, chosen: `pipeline:${pipeline}`, action });

describe("the dataset map's detail panel (Scenario DM, rows DM39 to DM49)", () => {
  it("DM39: Supplier orders chosen: its status, version, stages, reads, writes and last run, Open in the editor; no read of its own", async () => {
    const w = await make(actor());
    await w.get(MAP);
    const plain = w.conduit.calls.length;
    w.conduit.calls.length = 0;
    const html = (await w.get(`${MAP}&chosen=pipeline:r-supplier-orders`)).text;
    expect(w.conduit.calls.length).toBe(plain);
    expect(panelOf(html)).toContain("Supplier orders");
    const facts = factsOf(html);
    expect(facts).toMatchObject({ Status: "deployed", Version: "v2", Reads: "orders.csv, suppliers.csv", Writes: "Organisation, Delivery, SUPPLIED_BY", "Last run": "Not run yet" });
    expect(facts["Stages"]).toContain("Source");
    expect(panelOf(html)).toContain(`href="/studio/pipelines?case=${CASE_ID}&amp;pipeline=r-supplier-orders&amp;view=edit#editor"`);
    expect(textOf(panelOf(html))).toContain("Uses the saved pipeline");
  });

  it("DM40: Delivery chosen: its class and the two pipelines that write it, and none hidden", async () => {
    const w = await make(actor());
    const html = (await w.get(`${MAP}&chosen=type:Delivery`)).text;
    const facts = factsOf(html);
    // Exactly these facts: nothing counted besides.
    expect(facts).toEqual({ Class: "Event", "Written by": "Depot visits, Supplier orders" });
    expect(html).not.toContain("Hidden returns");
  });

  it("DM41: orders.csv chosen: the pipelines that read it, and no Open the source without the right", async () => {
    const w = await make(actor());
    const html = (await w.get(`${MAP}&chosen=source:orders.csv`)).text;
    expect(factsOf(html)).toMatchObject({ "Read by": "Supplier orders" });
    expect(textOf(panelOf(html))).not.toContain("Open the source");
  });

  it("DM42: Test on the map is IS4e's action, as the person, its report drawn in the panel", async () => {
    const w = await make(actor());
    const page = (await w.get(`${MAP}&chosen=pipeline:r-depot-visits`)).text;
    expect(buttonsOf(page)).toEqual(["test", "deploy", "deploy-run"]);
    const res = await act(w, "r-depot-visits", "test");
    expect(res.status).toBe(200);
    expect(callsTo(w, "POST", "/r-depot-visits/verify")).toHaveLength(1);
    expect(textOf(panelOf(res.text))).toContain("Test's report");
    expect(textOf(panelOf(res.text))).toContain("Uses the saved pipeline");
  });

  it("DM43: Deploy and run now with the deploy refused says the Conduit's words, and sends no run", async () => {
    const me = refuseAction(actor(), { publish: { status: 409, body: { error: "studio_recipe_not_verified", detail: "This draft has not been tested since it last changed." } } });
    const w = await make(me);
    const res = await act(w, "r-depot-visits", "deploy-run");
    expect(callsTo(w, "POST", "/r-depot-visits/publish")).toHaveLength(1);
    expect(callsTo(w, "POST", "/r-depot-visits/run")).toHaveLength(0);
    expect(panelOf(res.text)).toMatch(/role="alert"/);
  });

  it("DM44: a pipeline that writes nothing is offered neither Test nor Deploy, with the finish rule's words", async () => {
    const empty = recipe("r-empty", "Empty one", "draft", [{ id: "s", label: "S", file: "empty.csv" }], { entities: [], edges: [] });
    const w = await make(actor({ pipelines: [SUPPLIER_ORDERS, empty] }));
    const html = (await w.get(`${MAP}&chosen=pipeline:r-empty`)).text;
    expect(buttonsOf(html)).toEqual([]);
    expect(textOf(panelOf(html))).toContain("This pipeline writes nothing yet. A pipeline must finish in at least one item or link of the domain model.");
  });

  it("DM45: a box the map does not hold, and one it holds hidden, give the map, no panel, and the same notice", async () => {
    const w = await make(actor());
    const hidden = (await w.get(`${MAP}&chosen=pipeline:r-hidden-returns`)).text;
    const none = (await w.get(`${MAP}&chosen=pipeline:r-no-such-pipeline`)).text;
    for (const html of [hidden, none]) {
      expect(panelOf(html)).toBe("");
      expect(textOf(html)).toContain("That is not on this dataset's map.");
      expect(html).toContain('class="dataset-map-drawing"');
    }
    expect(hidden).not.toContain("Hidden returns");
    expect(textOf(hidden).replace(/r-hidden-returns|r-no-such-pipeline/g, "")).toBe(textOf(none).replace(/r-hidden-returns|r-no-such-pipeline/g, ""));
  });

  it("DM46: each action by its right; without it, at viewer level, in a composite case or forged, the post is sent and refused, nothing done", async () => {
    const noTest = await make(actor({ rights: RIGHTS.filter((r) => r !== "verify_pipelines") }));
    expect(buttonsOf((await noTest.get(`${MAP}&chosen=pipeline:r-depot-visits`)).text)).toEqual(["deploy", "deploy-run"]);
    const forced = await act(noTest, "r-depot-visits", "test");
    expect(callsTo(noTest, "POST", "/r-depot-visits/verify")).toHaveLength(1);
    expect(panelOf(forced.text)).toMatch(/role="alert"/);
    for (const over of [{ cases: [caseRow({ datasets: ["Supplier deliveries (synthetic)"], level: "viewer" })] }, { datasetKind: "composite" as const }]) {
      const w = await make(actor(over));
      const res = await act(w, "r-depot-visits", "deploy-run");
      expect(res.status).not.toBe(200);
      expect(callsTo(w, "POST", "/r-depot-visits/run")).toHaveLength(0);
      expect((w.me.pipelines ?? []).find((p) => p["recipe_id"] === "r-depot-visits")?.["status"]).toBe("draft");
    }
    // A post forged for another unit's pipeline is sent, as the person, and the Conduit's refusal said.
    const w = await make(actor());
    const forged = await act(w, "r-hidden-returns", "deploy");
    // IS4e's Deploy reads the draft first (for its schedule): the forged post reaches the Conduit as that read, which refuses it,
    // and nothing is published.
    expect(w.conduit.calls.filter((c) => c.path === `${RECIPES}/r-hidden-returns`)).toHaveLength(1);
    expect(callsTo(w, "POST", "/r-hidden-returns/publish")).toHaveLength(0);
    expect(forged.status).toBe(404);
    expect(forged.text).not.toContain("Hidden returns");
    void DEPOT_VISITS;
  });

  it("DM47: an action posted without the anti-forgery token is refused, and nothing is sent", async () => {
    const w = await make(actor());
    await w.get(MAP);
    const before = w.conduit.calls.length;
    const res = await w.post("/studio/dataset-map", { case: CASE_ID, dataset: DATASET, chosen: "pipeline:r-depot-visits", action: "test" }, false);
    expect(res.status).toBe(403);
    expect(w.conduit.calls.length).toBe(before);
    expect(callsTo(w, "POST", "/verify")).toHaveLength(0);
    void RECIPES;
  });
});

describe("the chosen pipeline's tabs on the map (batch 1, slice 5; gaps row 22)", () => {
  const tabsOf = (html: string): { label: string; href: string }[] =>
    [...panelOf(html).matchAll(/<a class="govuk-tabs__tab" href="([^"]+)">([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1] as string, label: textOf(m[2] as string) }));
  const tabPanel = (html: string, id: string): string => new RegExp(`<div class="govuk-tabs__panel[^"]*" id="${id}">([\\s\\S]*?)</div>`).exec(panelOf(html))?.[1] ?? "";
  const CHOSEN = `${MAP}&chosen=pipeline:r-supplier-orders`;

  it("DM61: a chosen pipeline's panel has the tabs Row template, Checks and Definition, each a link to its own panel, every panel there with scripts off", async () => {
    const w = await make(actor());
    const html = (await w.get(CHOSEN)).text;
    expect(tabsOf(html)).toEqual([
      { label: "Row template", href: "#pipeline-row-template" },
      { label: "Checks", href: "#pipeline-checks" },
      { label: "Definition", href: "#pipeline-definition" },
    ]);
    for (const id of ["pipeline-row-template", "pipeline-checks", "pipeline-definition"]) expect(tabPanel(html, id)).not.toBe("");
    // Database commands is offered only to a holder of read_store_commands (ADR-003 Amendment 2): this person holds it not.
    expect(panelOf(html)).not.toMatch(/Database commands|Gremlin|INSERT INTO/);
  });

  it("DM62: the Row template tab says each item and each link the pipeline writes, in words, from what the map already read", async () => {
    const w = await make(actor());
    await w.get(MAP);
    const plain = w.conduit.calls.length;
    w.conduit.calls.length = 0;
    const html = (await w.get(CHOSEN)).text;
    expect(w.conduit.calls.length).toBe(plain);
    const said = textOf(tabPanel(html, "pipeline-row-template"));
    expect(said).toContain("Organisation “org”: a new record for every row");
    expect(said).toContain("Delivery “delivery”: a new record for every row");
    expect(said).toContain("SUPPLIED_BY: from “delivery” to “org”");
  });

  it("DM63: the Checks tab leads to the pipeline's load rules, and the Definition tab to its definition", async () => {
    const w = await make(actor());
    const html = (await w.get(CHOSEN)).text;
    expect(tabPanel(html, "pipeline-checks")).toContain(`href="/studio/load-rules?case=${CASE_ID}&amp;pipeline=r-supplier-orders"`);
    expect(tabPanel(html, "pipeline-definition")).toContain(`href="/studio/pipelines?case=${CASE_ID}&amp;pipeline=r-supplier-orders&amp;view=definition"`);
  });
});

describe("the database commands tab (ADR-003 Amendment 2; the owner's rulings R6 and R22)", () => {
  const COMMANDS = `/v1/datasets/${DATASET}/pipelines/r-supplier-orders/store-commands`;
  const CHOSEN = `${MAP}&chosen=pipeline:r-supplier-orders`;
  const holder = (over: Partial<Person> = {}): Person => actor({ rights: [...RIGHTS, "read_store_commands"], ...over });
  const tabsOf = (html: string): string[] => [...panelOf(html).matchAll(/<a class="govuk-tabs__tab" href="[^"]+">([\s\S]*?)<\/a>/g)].map((m) => textOf(m[1] as string));
  const tabPanel = (html: string): string => /<div class="govuk-tabs__panel[^"]*" id="pipeline-database-commands">([\s\S]*?)<\/div>/.exec(panelOf(html))?.[1] ?? "";
  const reads = (w: World) => w.conduit.calls.filter((c) => c.path === COMMANDS);

  it("DM64: a holder of read_store_commands has the fourth tab, closed by default: no command drawn and none read", async () => {
    const w = await make(holder());
    const html = (await w.get(CHOSEN)).text;
    expect(tabsOf(html)).toEqual(["Row template", "Checks", "Definition", "Database commands"]);
    expect(textOf(tabPanel(html))).toContain("Hidden by default. For debugging: the Studio writes these commands, and they are never edited here.");
    expect(tabPanel(html)).not.toMatch(/INSERT INTO|addE/);
    expect(reads(w)).toEqual([]);
  });

  it("DM65: Show database commands, with scripts off, reads them as the person and draws them read-only; Hide closes them again", async () => {
    const w = await make(holder());
    const page = await worldPage(w, CHOSEN);
    const shown = await follow(page, "Show database commands");
    expect(reads(w)).toHaveLength(1);
    expect(String(reads(w)[0]?.headers["authorization"]).startsWith("Bearer ")).toBe(true);
    const panel = tabPanel(shown.html);
    expect(panel).toMatch(/<pre data-raw[^>]*>[\s\S]*INSERT INTO mx_Organisation SET id = :id/);
    expect(textOf(panel)).toContain("ArcadeDB SQL for items, Gremlin for links");
    expect(panel).not.toMatch(/<form|<textarea|<input(?![^>]*type="hidden")/);
    await checkPage(shown);
    const hidden = await follow(shown, "Hide database commands");
    expect(tabPanel(hidden.html)).not.toMatch(/INSERT INTO/);
    expect(reads(w)).toHaveLength(1);
  }, 20_000);

  it("DM66: without read_store_commands there is no fourth tab, and asking by the address draws nothing and reads nothing", async () => {
    const w = await make(actor());
    const html = (await w.get(`${CHOSEN}&commands=1`)).text;
    expect(tabsOf(html)).toEqual(["Row template", "Checks", "Definition"]);
    expect(panelOf(html)).not.toMatch(/Database commands|INSERT INTO/);
    expect(reads(w)).toEqual([]);
  });

  it("DM67: a store that cannot describe its commands is said so; a read refused is said as a refusal, never as the commands", async () => {
    const cannot = await make(holder({ storeCommands: { described: false, language: null, text: null } }));
    expect(textOf(tabPanel((await cannot.get(`${CHOSEN}&commands=1`)).text))).toContain("This store does not describe its commands.");
    const refused = await make(holder());
    refused.conduit.planted.set(COMMANDS, { status: 403, body: { detail: { error: "right_required", right: "read_store_commands" } } });
    const said = textOf(tabPanel((await refused.get(`${CHOSEN}&commands=1`)).text));
    expect(said).toContain("Reading the database commands needs Read store commands. Ask an administrator to give it to you.");
    expect(said).not.toMatch(/INSERT INTO/);
  });
});
