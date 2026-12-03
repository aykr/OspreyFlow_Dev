/**
 * The editor's window on the right for the chosen box (batch 1, slice 17; the design of 16 November, §5.4 "The window on the right"
 * and S11; gaps row 37): its settings, what is joined into it with a way to remove each join, a preview at that step, "Remove from
 * the canvas", and the pipeline's definition folded away beneath, all on one view.
 *
 * Which test fails if it is broken (rule 12):
 *  - settings, joins with Remove join, the preview, Remove from the canvas or the definition not in the one window         -> PW1
 *  - the preview of the saved pipeline instead of the working copy the person is editing                                   -> PW2
 *  - a preview refused or failed drawn as an empty table, or taking the settings with it                                    -> PW3
 *  - a source's window previewing anything but its own sample                                                              -> PW4
 *  - the window breaking an every-page rule                                                                                -> PW5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, PIPELINE_ID, deliveryRow, editor, editorConduit, seedPreview } from "../support/pipelineEditorConduit.js";
import type { PreviewSeed } from "../support/pipelineEditorConduit.js";
import { textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { worldPage } from "../support/worldPage.js";
import { checkPage } from "../kit/pageRules.js";

const open: World[] = [];
async function make(seed: PreviewSeed = { rows: [deliveryRow(0), deliveryRow(1), deliveryRow(2)] }): Promise<World> {
  const w = await world(seedPreview(editor(), seed), [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const EDIT = `/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}&view=edit`;
const STAGING = `/v1/investigations/${CASE_ID}/ingest/recipes/${PIPELINE_ID}/staging-preview`;
const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const editorOf = (html: string): string => /<section class="pipeline-editor" id="editor"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const hidden = (html: string, name: string): string => decode(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(editorOf(html))?.[1] ?? "");
const carried = (html: string): Record<string, string> => ({ case: CASE_ID, pipeline: PIPELINE_ID, working: hidden(html, "working"), base: hidden(html, "base"), changes: hidden(html, "changes") });
async function act(w: World, html: string, fields: Record<string, string>): Promise<string> {
  return (await w.post("/studio/pipelines", { ...carried(html), ...fields })).text;
}
const windowOf = (html: string): Element | null => new JSDOM(html).window.document.querySelector("aside.pipeline-drawer#drawer");
const stagingAsks = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && c.path === STAGING);

describe("the editor's window on the right (batch 1, slice 17; the design's §5.4 and S11)", () => {
  it("PW1: the chosen step's window holds its settings, each join with Remove join, its preview, Remove from the canvas, and the definition folded", async () => {
    const w = await make();
    const page = await act(w, (await w.get(EDIT)).text, { action: "open:join_suppliers" });
    const box = windowOf(page);
    expect(box).not.toBeNull();
    const headings = Array.from(box?.querySelectorAll("h4") ?? []).map((h) => textOf(h.innerHTML));
    expect(headings).toEqual(["Joined from", "Preview at this step"]);
    const buttons = Array.from(box?.querySelectorAll("button") ?? []).map((b) => textOf(b.innerHTML));
    expect(buttons).toContain("Apply step settings");
    expect(buttons.filter((b) => b.startsWith("Remove join"))).toHaveLength(2);
    expect(buttons).toContain("Remove from the canvas");
    // The preview's rows, as the staging preview gave them for this step, captioned with how many and of what.
    const table = box?.querySelector("table");
    expect(textOf(table?.querySelector("caption")?.innerHTML ?? "")).toMatch(/^The 3 rows this step gives from all 3 rows of each source$/);
    // The definition, folded away beneath: a details closed by default, linking to the definition's own view.
    const details = box?.querySelector("details");
    expect(details?.hasAttribute("open")).toBe(false);
    expect(textOf(details?.querySelector("summary")?.innerHTML ?? "")).toBe("Definition");
    expect(details?.querySelector("a")?.getAttribute("href")).toBe(`/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}&view=definition`);
    // Its order: settings, joins, preview, the buttons, then the definition.
    const all = Array.from(box?.querySelectorAll("*") ?? []);
    const at = (el: Element | null | undefined): number => (el ? all.indexOf(el) : -1);
    const settings = box?.querySelector("fieldset");
    const [joined, previewed] = Array.from(box?.querySelectorAll("h4") ?? []);
    const buttons2 = Array.from(box?.querySelectorAll(".govuk-button-group") ?? []).pop();
    const order = [at(settings), at(joined), at(previewed), at(table), at(buttons2), at(details)];
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("PW2: the preview is asked of the working copy, with the person's unsaved change, never of the saved pipeline", async () => {
    const w = await make();
    const first = await act(w, (await w.get(EDIT)).text, { action: "open:filter_open" });
    // An unsaved change elsewhere: a line removed into the Union.
    const changed = await act(w, first, { action: "unline:union_all:suppliers" });
    const reopened = await act(w, changed, { action: "open:filter_open" });
    // The window's own ask (other reads, a Join's key columns, ask the staging preview of other steps).
    const asked = stagingAsks(w).filter((c) => (JSON.parse(c.body) as { step?: string }).step === "filter_open").pop();
    expect(asked).toBeDefined();
    const sent = JSON.parse(asked?.body ?? "{}") as { pipeline: unknown; step: string };
    expect(sent.step).toBe("filter_open");
    expect(sent.pipeline).toEqual(JSON.parse(hidden(reopened, "working")));
    expect(JSON.stringify(sent.pipeline)).not.toContain('"source":"suppliers","target":"union_all"');
  });

  it("PW3: a preview the Conduit refuses or fails is said in words, never an empty table, and the settings stay", async () => {
    const failing = await make({ rows: [deliveryRow(0)], fail: { staging: { status: 500, body: { detail: "boom" } } } });
    const box = windowOf(await act(failing, (await failing.get(EDIT)).text, { action: "open:filter_open" }));
    expect(box?.querySelector("table")).toBeNull();
    expect(textOf(box?.innerHTML ?? "")).toContain("The preview could not be read just now. Try again in a few minutes.");
    expect(Array.from(box?.querySelectorAll("button") ?? []).map((b) => textOf(b.innerHTML))).toContain("Apply step settings");
    const refused = await make({ rows: [deliveryRow(0)], fail: { staging: { status: 404, body: { detail: "not_found" } } } });
    const box2 = windowOf(await act(refused, (await refused.get(EDIT)).text, { action: "open:filter_open" }));
    expect(textOf(box2?.innerHTML ?? "")).toContain("This preview is not available to you");
    expect(box2?.querySelector("table")).toBeNull();
  });

  it("PW4: the pipeline's own source previews its sample's rows; another source says where its rows are previewed", async () => {
    const w = await make();
    const own = windowOf(await act(w, (await w.get(EDIT)).text, { action: "open:orders" }));
    expect(textOf(own?.querySelector("table caption")?.innerHTML ?? "")).toBe("All 3 rows of the sample");
    expect(stagingAsks(w).filter((c) => (JSON.parse(c.body) as { step?: string }).step === "orders")).toHaveLength(0);
    const other = windowOf(await act(w, (await w.get(EDIT)).text, { action: "open:suppliers" }));
    expect(textOf(other?.innerHTML ?? "")).toContain("This source's rows are previewed in the steps that read it.");
  });

  it("PW5: the editor with a step's window open keeps every every-page rule", async () => {
    const w = await make();
    const html = await act(w, (await w.get(EDIT)).text, { action: "open:join_suppliers" });
    const page = await worldPage(w, EDIT);
    await checkPage({ ...page, html, text: textOf(html) });
  }, 30_000); // checkPage's every-page rules, past the 5 s default under load (the 1b review, W1)
});
