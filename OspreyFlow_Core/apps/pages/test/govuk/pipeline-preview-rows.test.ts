/**
 * A target item's preview row by row (batch 1, slice 12; the design of 16 November, §5.5 "Target item"; gaps row 44; S12): the
 * item's Preview says, for each of the first rows Test read, the value the item is matched on and whether the store already holds
 * it, the load would make it, or the row would be held, from the dry run's own `row_outcomes` (the Conduit's, as the person
 * testing may read the store). Writes nothing; never Test.
 *
 * Which test fails if it is broken (rule 12):
 *  - an item's preview told by counts only, or another item's rows in it                     -> PR1
 *  - a held row not said as held, or a masked value filled in                                  -> PR2
 *  - the rows told as all the sample when they are its first few (rule 2)                      -> PR1
 *  - a report with no row outcomes drawn as "nothing found"                                   -> PR3
 *  - an item an earlier row of the sample made said as found, or without the row that made it   -> PR4 (the 1b review, M1)
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, PIPELINE_ID, editor, editorConduit, seedPreview } from "../support/pipelineEditorConduit.js";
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

const ITEM = (n: number) => `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&item=${n}&view=preview`;
const base = {
  rows_read: 10,
  rows_deduplicated: 0,
  sample_is_whole_source: false,
  values_masked: false,
  entities_by_type: { Organisation: { created: 1, referenced: 1 } },
  edges_by_type: {},
  rejections: [],
  nodes: [],
  edges: [],
  would_raise: [],
  checks_not_judged: [],
  checks_judged: 0,
};
const OUTCOMES = [
  { row_index: 0, item: "org", type: "Organisation", outcome: "found", value: "CO-0001" },
  { row_index: 0, item: "depot", type: "Depot", outcome: "created", value: null },
  { row_index: 1, item: "org", type: "Organisation", outcome: "created", value: "CO-0002" },
  { row_index: 2, item: "org", type: "Organisation", outcome: "held", value: "XX-9999" },
];
const rowsTable = (html: string): { caption: string; head: string[]; rows: string[][] } | null => {
  const doc = new JSDOM(html).window.document;
  const table = Array.from(doc.querySelectorAll("table")).find((t) => textOf(t.querySelector("caption")?.innerHTML ?? "").startsWith("Row by row"));
  if (!table) return null;
  return {
    caption: textOf(table.querySelector("caption")?.innerHTML ?? ""),
    head: Array.from(table.querySelectorAll("thead th")).map((h) => textOf(h.innerHTML)),
    rows: Array.from(table.querySelectorAll("tbody tr")).map((r) => Array.from(r.querySelectorAll("th, td")).map((c) => textOf(c.innerHTML))),
  };
};

describe("a target item's preview row by row (batch 1, slice 12; the design's §5.5)", () => {
  it("PR1: the item's preview says, for each of the first rows read, the value it is matched on and whether it is found or would be created; its own rows only", async () => {
    const w = await make({ graph: { ...base, row_outcomes: OUTCOMES, row_outcome_rows: 3 } });
    const table = rowsTable((await w.get(ITEM(1))).text);
    expect(table?.caption).toBe("Row by row: the first 3 of the 10 rows read");
    expect(table?.head).toEqual(["Row", "Matched on", "What the load would do"]);
    expect(table?.rows).toEqual([
      ["1", "CO-0001", "Found: the store already holds it"],
      ["2", "CO-0002", "Would be created"],
      ["3", "XX-9999", "Held: it is set to use it only, and it is not found"],
    ]);
  });

  it("PR2: a value the Conduit shape-masked is shown as sent, and the masking said; an item matched on nothing says so", async () => {
    const w = await make({ graph: { ...base, values_masked: true, row_outcomes: [{ row_index: 0, item: "org", type: "Organisation", outcome: "created", value: "XX-XXXX" }, { row_index: 1, item: "org", type: "Organisation", outcome: "created", value: null }], row_outcome_rows: 2 } });
    const html = (await w.get(ITEM(1))).text;
    expect(rowsTable(html)?.rows).toEqual([
      ["1", "XX-XXXX", "Would be created"],
      ["2", "Matched on nothing", "Would be created"],
    ]);
    expect(textOf(html)).toContain("You aren't cleared for this source's handling marking, so every value this run would create is shown shape-masked");
  });

  it("PR4: an item an earlier row of the sample made is said made by that row, never found", async () => {
    const outcomes = [
      { row_index: 0, item: "org", type: "Organisation", outcome: "created", value: "CO-0042" },
      { row_index: 1, item: "org", type: "Organisation", outcome: "created", value: "CO-0042", made_by_row: 0 },
    ];
    const w = await make({ graph: { ...base, row_outcomes: outcomes, row_outcome_rows: 2 } });
    expect(rowsTable((await w.get(ITEM(1))).text)?.rows).toEqual([
      ["1", "CO-0042", "Would be created"],
      ["2", "CO-0042", "Would be created by row 1 of this sample, and used here"],
    ]);
  });

  it("PR3: a report with no row outcomes draws no row-by-row table, and never says nothing was found", async () => {
    const w = await make({ graph: { ...base } });
    const html = (await w.get(ITEM(1))).text;
    expect(rowsTable(html)).toBeNull();
    expect(textOf(html)).not.toContain("Row by row");
  });
});
