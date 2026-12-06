/**
 * A transformation's preview (batch 1, slice 11; the design of 16 November, §5.5: "Transformation: the column going in and the
 * result beside it. Filter: the rows kept, and how many of how many"; gaps row 43). From the staging preview the Conduit already
 * gives (`StagingPreview`: the step's rows, and each step's `counts`, rows in and rows out): no new route.
 *
 * Which test fails if it is broken (rule 12):
 *  - a Derive's preview drawn with every column, or without the column going in beside the result      -> PT1
 *  - a Lookup's preview without the column it matches on beside what it adds                            -> PT1
 *  - a Filter's preview not saying how many rows of how many it kept, or a guess where none was counted  -> PT2
 *  - the editor's window and the pipeline's drawer saying different things                              -> PT3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, PIPELINE_ID, deliveryRow, editor, editorConduit, seedPreview } from "../support/pipelineEditorConduit.js";
import type { PreviewSeed } from "../support/pipelineEditorConduit.js";
import { DATASET, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const open: World[] = [];
async function make(seed: PreviewSeed): Promise<World> {
  const w = await world(seedPreview(editor(), seed), [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PIPELINE = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`;
const preview = (step: string): string => `${PIPELINE}&step=${step}&view=preview`;
const staged = (step: string, columns: string[], rows: Record<string, string>[], counts: { step: string; kind: string; rows_in: number; rows_out: number }[] = []) => ({
  step,
  problems: [],
  columns,
  rows,
  values_masked: false,
  rows_sampled: 10,
  counts: counts.map((c) => ({ ...c, rejected: [] })),
  rejections: [],
  profile: null,
});
const tableOf = (html: string): { head: string[]; rows: string[][] } | null => {
  const t = new JSDOM(html).window.document.querySelector("aside table");
  if (!t) return null;
  return {
    head: Array.from(t.querySelectorAll("thead th")).map((h) => textOf(h.innerHTML)),
    rows: Array.from(t.querySelectorAll("tbody tr")).map((r) => Array.from(r.querySelectorAll("th, td")).map((c) => textOf(c.innerHTML))),
  };
};
const ROW = (n: number, extra: Record<string, string>) => ({ ...deliveryRow(n), depot_code: "D1", depot_name: "North", ...extra });

describe("a transformation's preview (batch 1, slice 11; the design's §5.5)", () => {
  it("PT1: a Derive shows the column going in and the result beside it; a Lookup the column it matches on beside what it adds", async () => {
    const w = await make({
      rows: [deliveryRow(0)],
      staging: {
        derive_total: staged("derive_total", ["order_ref", "quantity", "status", "total"], [ROW(0, { total: "8" }), ROW(1, { total: "12" })]),
        lookup_depot: staged("lookup_depot", ["order_ref", "depot_code", "depot_name"], [ROW(0, {})]),
      },
    });
    const derive = (await w.get(preview("derive_total"))).text;
    expect(tableOf(derive)?.head).toEqual(["Row", "quantity", "total"]);
    expect(tableOf(derive)?.rows).toEqual([["1", "1", "8"], ["2", "2", "12"]]);
    expect(textOf(derive)).toContain("The column going in, and the result beside it.");
    const lookup = (await w.get(preview("lookup_depot"))).text;
    expect(tableOf(lookup)?.head).toEqual(["Row", "depot_code", "depot_name"]);
  });

  it("PT2: a Filter says how many rows of how many it kept, from the Conduit's own counts; with no count, nothing is guessed", async () => {
    const w = await make({
      rows: [deliveryRow(0)],
      staging: { filter_open: staged("filter_open", ["order_ref", "status"], [ROW(0, {})], [{ step: "filter_open", kind: "filter", rows_in: 10, rows_out: 3 }]) },
    });
    const html = (await w.get(preview("filter_open"))).text;
    expect(textOf(html)).toContain("Kept 3 of the 10 rows it read.");
    const none = await make({ rows: [deliveryRow(0)], staging: { filter_open: staged("filter_open", ["order_ref", "status"], [ROW(0, {})]) } });
    expect(textOf((await none.get(preview("filter_open"))).text)).not.toMatch(/Kept \d+ of/);
  });

  it("PT3: the editor's window says the same of the same step", async () => {
    const seed = { rows: [deliveryRow(0)], staging: { filter_open: staged("filter_open", ["order_ref", "status"], [ROW(0, {})], [{ step: "filter_open", kind: "filter", rows_in: 10, rows_out: 3 }]) } };
    const w = await make(seed);
    const page = (await w.get(`${PIPELINE}&view=edit`)).text;
    const hidden = (name: string): string =>
      (new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(page)?.[1] ?? "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    const opened = (await w.post("/studio/pipelines", { dataset: DATASET, pipeline: PIPELINE_ID, working: hidden("working"), base: hidden("base"), changes: hidden("changes"), action: "open:filter_open" })).text;
    expect(textOf(new JSDOM(opened).window.document.querySelector("aside.pipeline-drawer#drawer")?.innerHTML ?? "")).toContain("Kept 3 of the 10 rows it read.");
  });
});
