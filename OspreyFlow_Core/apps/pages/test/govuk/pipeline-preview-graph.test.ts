/**
 * The graph preview on the GOV.UK tree (slice PV2; ADR-140 Amendment 23 point 9; `spec/09_INGEST_STUDIO.md` §1.5; Scenario PD, rows
 * PD39 to PD46). A target's Preview (PV1's dry run, `POST …/preview-graph`, which marks nothing) gains a region, "The graph the first
 * rows would make", drawn read-only by the graph module's page entry (`modules/graph/preview-graph.page.ts`) from the page's data
 * block: the report's own nodes and links, type by type no more than its tables count, re-keyed so no identifier reaches the page.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a node drawn the tables do not count, or one they count left out                                                 -> PD39
 *  - a rejected row drawn                                                                                              -> PD40
 *  - a data block written without the right to test pipelines                                                         -> PD41
 *  - an identifier in the data block, or a type the tables do not list drawn                                          -> PD42
 *  - the page not mounting its module by its key (the shape I20's gate reads)                                          -> PD43
 *  - a sigma import outside the graph module                                                                           -> PD44
 *  - no word for scripts off                                                                                           -> PD46
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, PIPELINE_ID, editor, editorConduit, seedPreview } from "../support/pipelineEditorConduit.js";
import type { PreviewSeed } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, DATASET, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGES = join(HERE, "..", "..");
const open: World[] = [];
async function make(seed: PreviewSeed = {}, me: Person = editor()): Promise<World> {
  const w = await world(seedPreview(me, seed), [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const ITEM_PREVIEW = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&item=1&view=preview`;
const node = (id: string, type: string) => ({ id, type, properties: {}, provenance: {}, handling: {}, audit: {} });
const link = (id: string, type: string, source: string, target: string) => ({ id, type, source, target, properties: {} });
/** Two Organisations and a Delivery with its SUPPLIED_BY link, as the tables count them; and what the tables do not count. */
const REPORT = {
  rows_read: 10,
  rows_deduplicated: 0,
  sample_is_whole_source: false,
  values_masked: false,
  entities_by_type: { Organisation: { created: 2, referenced: 0 }, Delivery: { created: 1, referenced: 0 } },
  edges_by_type: { SUPPLIED_BY: { created: 1 } },
  rejections: [{ reason: "the row has no supplier_code", count: 3, samples: [{ row_index: 2, sample: "ORD-1002" }] }],
  nodes: [node("node-uuid-org-1", "Organisation"), node("node-uuid-org-2", "Organisation"), node("node-uuid-del-1", "Delivery"), node("node-uuid-org-3", "Organisation"), node("node-uuid-parcel", "Parcel")],
  edges: [link("edge-uuid-1", "SUPPLIED_BY", "node-uuid-del-1", "node-uuid-org-1"), link("edge-uuid-2", "AT", "node-uuid-del-1", "node-uuid-parcel")],
  would_raise: [],
  checks_not_judged: [],
  checks_judged: 0,
};

interface Drawn {
  page: string;
  nodes: { id: string; type: string; label: string }[];
  edges: { id: string; source: string; target: string; type: string; label: string }[];
}
const blockOf = (html: string): string => /<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
const dataOf = (html: string): Drawn | null => {
  const raw = blockOf(html);
  if (raw === "") return null;
  const data = JSON.parse(raw) as Drawn;
  return data.page === "preview-graph" ? data : null;
};
const countBy = (items: { type: string }[]): Record<string, number> => items.reduce<Record<string, number>>((acc, i) => ({ ...acc, [i.type]: (acc[i.type] ?? 0) + 1 }), {});

describe("the graph preview (Scenario PD, rows PD39 to PD46)", () => {
  it("PD39: the report's own nodes and links, type by type those the tables count", async () => {
    const w = await make({ graph: REPORT });
    const html = (await w.get(ITEM_PREVIEW)).text;
    expect(textOf(html)).toContain("The graph the first rows would make");
    const data = dataOf(html);
    expect(countBy(data?.nodes ?? [])).toEqual({ Organisation: 2, Delivery: 1 });
    expect(countBy(data?.edges ?? [])).toEqual({ SUPPLIED_BY: 1 });
    // Each link joins two drawn nodes.
    const ids = new Set((data?.nodes ?? []).map((n) => n.id));
    for (const e of data?.edges ?? []) expect(ids.has(e.source) && ids.has(e.target)).toBe(true);
    expect((data?.nodes ?? []).map((n) => n.label)).toEqual(["Organisation 1", "Organisation 2", "Delivery 1"]);
  });

  it("PD40: rejected rows are in their table alone; nothing is drawn for them", async () => {
    const w = await make({ graph: REPORT });
    const html = (await w.get(ITEM_PREVIEW)).text;
    expect(textOf(html)).toContain("the row has no supplier_code");
    expect(blockOf(html)).not.toContain("supplier_code");
    expect(blockOf(html)).not.toContain("ORD-1002");
  });

  it("PD41: without the right to test pipelines there is no region and no data block", async () => {
    const w = await make({ graph: REPORT }, editor({ rights: ALL_RIGHTS.filter((r) => r !== "verify_pipelines") }));
    const html = (await w.get(ITEM_PREVIEW)).text;
    expect(dataOf(html)).toBeNull();
    expect(textOf(html)).not.toContain("The graph the first rows would make");
    expect(html).not.toContain("preview-graph.page");
    // PV1's own sentence, from the right read before the dry run is asked (the dry run is never asked without it).
    expect(textOf(html)).toContain("A graph Preview runs Test's dry run, so it needs the right to test pipelines, which you do not hold.");
    expect(w.conduit.calls.filter((c) => c.path.endsWith("/preview-graph"))).toHaveLength(0);
  });

  it("PD42: nothing beyond the tables' counts, nothing of a type they do not list, and no identifier in the page", async () => {
    const w = await make({ graph: REPORT });
    const html = (await w.get(ITEM_PREVIEW)).text;
    const block = blockOf(html);
    for (const id of ["node-uuid", "edge-uuid", "Parcel", "\"AT\""]) expect(block).not.toContain(id);
    expect(html).not.toContain("node-uuid");
  });

  it("PD43: the preview mounts the graph module's page entry by its key, the shape I20's gate reads", () => {
    const template = readFileSync(join(PAGES, "views", "studio", "pipeline-canvas-module.njk"), "utf8");
    expect(template).toContain("assetIfBuilt('modules/graph/preview-graph.page.ts')");
  });

  it("PD44: sigma only in the graph module: no file of the pages service outside modules/graph imports it", () => {
    const found: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          // The map module may import Sigma too since GG5f (the case map draws the graph over the map: `DRAWING_MODULES` in
          // `apps/pages/scripts/assets.mjs`), so both drawing modules are left out of the walk.
          if (["node_modules", "dist", "test"].includes(entry.name) || path === join(PAGES, "modules", "graph") || path === join(PAGES, "modules", "map")) continue;
          walk(path);
        } else if (/\.(ts|mjs|js)$/.test(entry.name) && /from\s+["']sigma["']/.test(readFileSync(path, "utf8"))) found.push(path);
      }
    };
    walk(join(PAGES, "server"));
    walk(join(PAGES, "modules"));
    expect(found).toEqual([]);
    const entry = readFileSync(join(PAGES, "modules", "graph", "preview-graph.page.ts"), "utf8");
    expect(entry).toMatch(/from "\.\/index\.js"/);
    expect(entry).not.toMatch(/from\s+["']sigma["']/);
  });

  it("with scripts off the region says the graph needs scripts, and the tables are there (the page half of PD46, which the scripts-off walk holds)", async () => {
    const w = await make({ graph: REPORT });
    const html = (await w.get(ITEM_PREVIEW)).text;
    expect(textOf(html)).toContain("The graph needs scripts; the tables below show the same rows.");
    expect(html).toMatch(/<table class="govuk-table">/);
  });
});
