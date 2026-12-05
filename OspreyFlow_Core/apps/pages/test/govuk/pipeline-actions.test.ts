/**
 * Test, Load now and Deploy from the GOV.UK editor (slice IS4e; ADR-140 Amendment 22 item 7 and Amendment 23 point 4; ADR-152
 * X10, the owner's O3 (a); `spec/09_INGEST_STUDIO.md` §1.5, item 13; Scenario PE, rows PE57 to PE66):
 *
 *   POST /studio/pipelines   `_csrf`, `case`, `pipeline`, `action` = test | deploy | deploy-run
 *
 * The editor offers Test, Deploy as v{n} and Deploy and run now ("Load now", Amendment 22 item 7), each by its right, while the
 * pipeline holds no unsaved change and writes something. Each calls the Test and Deploy pages' own action (`verify.ts`'s
 * `testPipeline`, `publish.ts`'s `deployPipeline`): no action logic is written twice. The Conduit decides the rest.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the report fetched by a second read, or not shown                                                                 -> PE57
 *  - a run sent with Deploy, or after a refused deploy                                                                 -> PE58, PE59
 *  - Test or Deploy offered over unsaved changes, or a save made for the person                                       -> PE60
 *  - Test or Deploy offered while the pipeline writes nothing                                                          -> PE61
 *  - an action offered without its right, or a forged one refused by the page, not the Conduit                        -> PE62
 *  - a marking named above the reader's clearance                                                                      -> PE63
 *  - a press on the editor that differs from the same press on the Test or Deploy page                                -> PE64
 */
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, PIPELINE_ID, editor, editorConduit, refuseAction, supplierOrders } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, csrfFromPage, DATASET, textOf, world } from "../support/studioWorld.js";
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
const RECIPE = `/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}`;
const ALL = [...ALL_RIGHTS, "verify_pipelines"];
const verified = (over: Record<string, unknown> = {}): Person => editor({ pipelines: [supplierOrders({ verified_at: "2026-11-29T10:00:00Z", ...over })] });
const press = (w: World, action: string) => w.post("/studio/pipelines", { dataset: DATASET, pipeline: PIPELINE_ID, action });
const writes = (w: World): string[] => w.conduit.calls.filter((c) => c.method === "POST" && /\/(verify|publish|run)$/.test(c.path)).map((c) => `POST ${c.path.replace(RECIPE, "")}`);
const actionsOf = (html: string): string => /<div class="pipeline-actions" id="actions"[\s\S]*?<\/div>\s*<!-- actions -->/.exec(html)?.[0] ?? "";
const buttons = (html: string): string[] => [...actionsOf(html).matchAll(/<button[^>]*name="action" value="([^"]+)"/g)].map((m) => m[1] as string);

describe("Test, Load now and Deploy from the GOV.UK editor (Scenario PE, IS4e)", () => {
  it("PE57: Test sends one Test and shows its report as the Test page's tables", async () => {
    const w = await make();
    expect(buttons((await w.get(EDIT)).text)).toEqual(["test", "deploy", "deploy-run"]);
    w.conduit.calls.splice(0);
    const res = await press(w, "test");
    expect(res.status).toBe(200);
    expect(writes(w)).toEqual(["POST /verify"]);
    expect(w.conduit.calls.filter((c) => c.path === `${RECIPE}/verify`)).toHaveLength(1);
    const text = textOf(res.text);
    expect(text).toContain("Entities");
    expect(text).toMatch(/Organisation\s*3\s*2/);
    expect(text).toContain("10 row(s) read — the source has more rows than were verified.");
  });

  it("PE58: Deploy as v2 sends one deploy, says so, and sends no run", async () => {
    const w = await make(verified());
    expect(textOf(actionsOf((await w.get(EDIT)).text))).toContain("Deploy as v2");
    w.conduit.calls.splice(0);
    const res = await press(w, "deploy");
    expect(writes(w)).toEqual(["POST /publish"]);
    expect(textOf(res.text)).toContain("Deployed as v2.");
  });

  it("PE59: Deploy and run now, the deploy refused, says nothing was run and sends no run", async () => {
    const w = await make();
    w.conduit.calls.splice(0);
    const res = await press(w, "deploy-run");
    expect(writes(w)).toEqual(["POST /publish"]);
    expect(textOf(res.text)).toContain("Deploying stopped, so nothing was run.");
    // A deploy that is answered is followed by its run, and both are said.
    const ok = await make(verified());
    ok.conduit.calls.splice(0);
    const ran = await press(ok, "deploy-run");
    expect(writes(ok)).toEqual(["POST /publish", "POST /run"]);
    expect(textOf(ran.text)).toContain("Deployed as v2, then run.");
    expect(textOf(ran.text)).toContain("Ran: load load-0001.");
  });

  it("PE60: with unsaved changes, Test and Deploy are not offered and the page says to save first; nothing is saved", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    const field = (name: string) => decode(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(page)?.[1] ?? "");
    const edited = await w.post("/studio/pipelines", { dataset: DATASET, pipeline: PIPELINE_ID, working: field("working"), base: field("base"), template: field("template"), baseTemplate: field("baseTemplate"), changes: "0", action: "remove:dedupe_orders" });
    expect(buttons(edited.text)).toEqual([]);
    expect(textOf(actionsOf(edited.text))).toContain("Save the pipeline first: Test and Deploy use what is saved.");
    expect(w.conduit.calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("PE61: while the pipeline writes nothing, Test and Deploy are not offered, and the warning stands in their place", async () => {
    const w = await make(editor({ pipelines: [supplierOrders({ row_template: { entities: [], edges: [] } })] }));
    const page = (await w.get(EDIT)).text;
    expect(buttons(page)).toEqual([]);
    expect(textOf(actionsOf(page))).toContain("This pipeline writes nothing yet. A pipeline must finish in at least one item or link of the domain model.");
  });

  it("PE62: each action is offered by its right alone; a forged post of each is sent, refused by the Conduit and said", async () => {
    const cases: [string, string, string][] = [
      ["verify_pipelines", "test", "Test needs the right to test pipelines, which you do not hold."],
      ["publish_pipelines", "deploy", "Deploy needs the right to deploy pipelines, which you do not hold."],
      ["run_pipelines", "deploy-run", "Deploy and run now needs the rights to deploy and to run pipelines, which you do not hold."],
    ];
    for (const [right, action, words] of cases) {
      const w = await make(editor({ rights: ALL.filter((r) => r !== right), pipelines: [supplierOrders({ verified_at: "2026-11-29T10:00:00Z" })] }));
      const page = (await w.get(EDIT)).text;
      expect(buttons(page), right).not.toContain(action);
      expect(textOf(actionsOf(page)), right).toContain(words);
      w.conduit.calls.splice(0);
      const forged = await press(w, action);
      expect(writes(w).length, right).toBeGreaterThan(0);
      // A person who may deploy but not run is deployed, and the run is refused and said: the deploy stands, as the Deploy page says.
      if (right === "run_pipelines") expect(textOf(forged.text)).not.toContain("then run");
      else expect(textOf(forged.text), right).not.toContain("Deployed as");
      expect(textOf(forged.text), right).toMatch(/not available to you|needs rights you do not hold|could not/);
    }
    expect((await make()).me.pipelines?.[0]?.["status"]).toBe("draft");
  });

  it("PE63: a run refused as above the reader's clearance is said in the Deploy page's sentence, naming no marking", async () => {
    const me = refuseAction(verified(), { run: { status: 403, body: { error: "source_above_clearance", detail: "the source is marked SECRET" } } });
    const w = await make(me);
    const res = await press(w, "deploy-run");
    expect(textOf(res.text)).toContain("This source is marked above your clearance, so you can't load it.");
    expect(res.text).not.toContain("SECRET");
  });

  it("PE64: the same press on the editor and on the Deploy page sends the same calls", async () => {
    const fromEditor = await make(verified());
    fromEditor.conduit.calls.splice(0);
    await press(fromEditor, "deploy-run");
    const fromPage = await make(verified());
    const deployPage = await fromPage.get(`/studio/publish?dataset=${DATASET}&pipeline=${PIPELINE_ID}`);
    fromPage.conduit.calls.splice(0);
    await fromPage.post("/studio/publish", { dataset: DATASET, pipeline: PIPELINE_ID, action: "deploy-run" }, csrfFromPage(deployPage.text));
    // What the press writes, and its bodies: each page makes its own reads first (the editor its pipeline's, the Deploy page its frame's).
    const sent = (w: World) => w.conduit.calls.filter((c) => c.method !== "GET" && c.path.startsWith(RECIPE)).map((c) => `${c.method} ${c.path.replace(RECIPE, "")} ${c.body}`);
    expect(sent(fromEditor)).toEqual(sent(fromPage));
    expect(sent(fromEditor)).toEqual(expect.arrayContaining([expect.stringMatching(/^POST \/publish /), expect.stringMatching(/^POST \/run /)]));
  });
});

function decode(s: string): string {
  return s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
