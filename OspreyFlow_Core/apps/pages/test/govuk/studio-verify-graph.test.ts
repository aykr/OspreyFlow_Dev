/**
 * Verify's graph on the GOV.UK tree (slice IS5g2; FUNCTIONS row `studio-verify`, page `/studio/verify`; scenario VF's rows VF12 and VF15
 * to VF19, written first; VF13 and VF14 are the keyboard's and scripts-off specs'). The dry run's nodes and links reach the page only as
 * the graph module's data block, in the Test's own response, and the module (`modules/graph/studio-verify.page.ts`) draws them read-only.
 * `tests/glass_trees/test_govuk_studio_verify_scenario.py` holds each row to a test of its id.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a node or link the tables do not count put in the block; an original id in the page; a block not in mountGraph's shape -> VF12
 *  - a module that asks the Conduit, expands, drags or writes; an action beyond reading offered                               -> VF15
 *  - a block or a graph drawn for a refused Test, or kept from an earlier render                                               -> VF16
 *  - Sigma outside the graph module's page entries; Verify's entry not in the production build                                -> VF17
 *  - a graph past the gate's measured size drawn, or drawn in part                                                             -> VF18
 *  - the row without its route, or the route listed other than once                                                            -> VF19
 * Each check is a function of what the page answered, run on the real answer and on it with one thing changed (rule 15); the faults at
 * the real call sites are in the slice's away report. Synthetic throughout (rule 9): suppliers and orders.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { FIXTURE_EDGE_COUNT, FIXTURE_NODE_COUNT } from "@ospreyflow/glass-shared";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { GRAPH_LIMIT, VERIFY_OFFERED_ACTIONS, VERIFY_WORDS, graphOf } from "../../server/views/verifyWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { draft, seedPublish } from "./publishConduit.js";
import { seedVerify, verifyReport } from "./verifyConduit.js";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODULE = join(PAGES, "modules", "graph", "studio-verify.page.ts");
const RIGHTS = [...ALL_RIGHTS, "verify_pipelines"];
const PIPELINES = [{ recipe_id: "r1", version: 3, status: "draft", label: "Supplier orders", dataset_id: DATASET }];

/** A sample's graph: four nodes and three links the tables count, and three things they do not. */
const SAMPLE = verifyReport({
  entities_by_type: { Supplier: { created: 2, referenced: 0 }, Order: { created: 2, referenced: 0 } },
  edges_by_type: { PLACED: { created: 3 } },
  nodes: [
    { id: "dry-node-a", type: "Supplier", properties: { name: "Northwind Supplies" } },
    { id: "dry-node-b", type: "Supplier", properties: { name: "Harbour Parts" } },
    { id: "dry-node-c", type: "Order", properties: { title: "Order 4471" } },
    { id: "dry-node-d", type: "Order", properties: {} },
    // Not counted by the tables: a type the Entities table has no row for.
    { id: "dry-node-x", type: "Invoice", properties: { name: "Uncounted invoice" } },
  ],
  edges: [
    { id: "dry-edge-1", type: "PLACED", source: "dry-node-a", target: "dry-node-c" },
    { id: "dry-edge-2", type: "PLACED", source: "dry-node-b", target: "dry-node-d" },
    { id: "dry-edge-3", type: "PLACED", source: "dry-node-a", target: "dry-node-d" },
    // Not counted: a type the Edges table has no row for, and a link to a node not drawn.
    { id: "dry-edge-y", type: "BILLED", source: "dry-node-a", target: "dry-node-b" },
    { id: "dry-edge-z", type: "PLACED", source: "dry-node-a", target: "dry-node-x" },
  ],
});
const ORIGINAL_IDS = ["dry-node-a", "dry-node-b", "dry-node-c", "dry-node-d", "dry-node-x", "dry-edge-1", "dry-edge-2", "dry-edge-3", "dry-edge-y", "dry-edge-z"];

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, reports: Record<string, unknown> = { r1: SAMPLE }): Promise<World> {
  const w = await world(person({ pipelines: PIPELINES, rights: RIGHTS, ...over }), [], { tree: "govuk" });
  seedPublish(w.me, { drafts: [draft({ recipe_id: "r1", label: "Supplier orders", verified_at: null })] });
  seedVerify(w.me, { reports });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const test = (w: World, pipeline = "r1") => w.post("/studio/verify", { dataset: DATASET, pipeline, action: "test" });

interface Block {
  page: string;
  graph: { nodes: { id: string; type: string; label: string }[]; edges: { id: string; source: string; target: string }[] };
  words: Record<string, string>;
}
/** The page's data block, when it is the graph's. */
function blockOf(html: string): Block | undefined {
  const raw = /<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (raw === undefined) return undefined;
  const data = JSON.parse(raw) as Block;
  return data.page === "studio-verify" ? data : undefined;
}
/** The region the graph is drawn in, when there is one. */
const regionOf = (html: string): string | undefined => /<section class="studio-verify-graph"[\s\S]*?<\/section>/.exec(html)?.[0];
/** What a person reads: the page's words, the data block left out. */
const wordsOf = (html: string): string => textOf(html.replace(/<script[\s\S]*?<\/script>/g, ""));

/** The block holds exactly the counted nodes and links, re-keyed, in mountGraph's shape. */
function blockProblems(block: Block | undefined): string[] {
  if (block === undefined) return ["no graph data block"];
  const found: string[] = [];
  const labels = block.graph.nodes.map((n) => `${n.type}: ${n.label}`).sort();
  const want = ["Order: An Order with no name", "Order: Order 4471", "Supplier: Harbour Parts", "Supplier: Northwind Supplies"];
  if (JSON.stringify(labels) !== JSON.stringify(want)) found.push(`the nodes are ${JSON.stringify(labels)}`);
  for (const node of block.graph.nodes) if (JSON.stringify(Object.keys(node).sort()) !== '["id","label","type"]') found.push(`a node has ${Object.keys(node).join(", ")}`);
  for (const edge of block.graph.edges) if (JSON.stringify(Object.keys(edge).sort()) !== '["id","source","target"]') found.push(`a link has ${Object.keys(edge).join(", ")}`);
  const ids = new Set(block.graph.nodes.map((n) => n.id));
  if (block.graph.edges.length !== 3) found.push(`${block.graph.edges.length} links, not 3`);
  for (const edge of block.graph.edges) if (!ids.has(edge.source) || !ids.has(edge.target)) found.push(`a link to a node not drawn: ${JSON.stringify(edge)}`);
  const byLabel = new Map(block.graph.nodes.map((n) => [n.id, n.label]));
  const ends = block.graph.edges.map((e) => `${byLabel.get(e.source)} > ${byLabel.get(e.target)}`).sort();
  if (JSON.stringify(ends) !== JSON.stringify(["Harbour Parts > An Order with no name", "Northwind Supplies > An Order with no name", "Northwind Supplies > Order 4471"])) found.push(`the links are ${JSON.stringify(ends)}`);
  return found;
}

describe("Verify's graph on the GOV.UK tree (Scenario VF, IS5g2)", () => {
  it("VF12: the data block holds exactly what the tables count, re-keyed, in mountGraph's shape, with one region above the tables", async () => {
    const w = await make();
    const res = await test(w);
    expect(res.status).toBe(200);
    const block = blockOf(res.text);
    expect(blockProblems(block)).toEqual([]);
    // No original id anywhere in the page, block included.
    for (const id of ORIGINAL_IDS) expect(res.text).not.toContain(id);
    // One region, with one canvas, before the Entities table.
    const region = regionOf(res.text) ?? "";
    expect(textOf(/<h3[^>]*>([\s\S]*?)<\/h3>/.exec(region)?.[1] ?? "")).toBe(VERIFY_WORDS.graphHeading);
    expect((region.match(/id="graph"/g) ?? []).length).toBe(1);
    expect(res.text.indexOf('class="studio-verify-graph"')).toBeLessThan(res.text.indexOf("<caption class=\"govuk-table__caption govuk-table__caption--m\">Entities"));
    // A report with no node the tables count: no region at all, no block, and the tables as before.
    const none = await make({}, { r1: { ...SAMPLE, nodes: [{ id: "dry-node-x", type: "Invoice", properties: {} }], edges: [] } });
    const bare = await test(none);
    expect(regionOf(bare.text)).toBeUndefined();
    expect(blockOf(bare.text)).toBeUndefined();
    expect(bare.text).toContain("<caption class=\"govuk-table__caption govuk-table__caption--m\">Entities");
    // Planted: the uncounted node and its link let in; an original id kept; a node carrying its properties.
    const planted = structuredClone(block) as Block;
    planted.graph.nodes.push({ id: "n9", type: "Invoice", label: "Uncounted invoice" });
    expect(blockProblems(planted)).not.toEqual([]);
    const withProps = structuredClone(block) as Block;
    (withProps.graph.nodes[0] as Record<string, unknown>)["properties"] = { name: "x" };
    expect(blockProblems(withProps)).not.toEqual([]);
    const dangling = structuredClone(block) as Block;
    dangling.graph.edges.push({ id: "e9", source: dangling.graph.nodes[0]!.id, target: "n-gone" });
    expect(blockProblems(dangling)).not.toEqual([]);
  });

  it("VF15: read-only: the module asks the Conduit nothing and mounts no expansion, drag or write; only the reading actions are offered", () => {
    const source = readFileSync(MODULE, "utf8");
    const problems = (text: string): string[] => {
      const found: string[] = [];
      if (/\bfetch\(|XMLHttpRequest|EventSource|WebSocket|sendBeacon/.test(text)) found.push("asks something over the network");
      if (/\.expand\(/.test(text)) found.push("expands the graph");
      if (/downNode|moveBody|mousemovebody|"upNode"|draggedNode/.test(text)) found.push("drags an item");
      if (/method:\s*"(POST|PUT|PATCH|DELETE)"/.test(text)) found.push("writes");
      return found;
    };
    expect(problems(source)).toEqual([]);
    // The read-only set: the saved view's but the selection ring's walk, which needs a selection Verify does not offer.
    expect([...VERIFY_OFFERED_ACTIONS].sort()).toEqual(["arrow-walk-backward", "arrow-walk-forward", "ctrl-shift-arrow-walks-every-node", "fit-to-view-by-keyboard", "focus-establishes-ring", "focused-node-is-announced", "tab-leaves-the-canvas", "zoom-in-and-out-by-keyboard"]);
    // Planted: the module's full action set (an expansion through the forwarder) mounted.
    expect(problems(`${source}\nvoid fetch("/v1/investigations/x/expand", { method: "POST" });\nhandle.expand({ nodes: [], edges: [] });\n`)).not.toEqual([]);
  });

  it("VF16: access control (rule 4): a refused Test, without the right or for another unit's pipeline, draws no block and no graph; nothing is kept between renders", async () => {
    const w = await make();
    const done = await test(w);
    expect(blockOf(done.text)).toBeDefined();
    // Without the right to verify pipelines, forged: the Conduit refuses, and nothing of a graph is drawn.
    const without = await make({ rights: ALL_RIGHTS.filter((r) => r !== "verify_pipelines") });
    const forged = await test(without);
    expect(forged.status).toBe(403);
    expect(blockOf(forged.text)).toBeUndefined();
    expect(regionOf(forged.text)).toBeUndefined();
    // Another unit's pipeline: the same.
    const elsewhere = await test(w, "r-elsewhere");
    expect(elsewhere.status).toBe(404);
    expect(blockOf(elsewhere.text)).toBeUndefined();
    expect(regionOf(elsewhere.text)).toBeUndefined();
    // The page itself, after a Test that answered: the GET draws no graph (nothing is held).
    const again = await w.get(`/studio/verify?dataset=${DATASET}&pipeline=r1`);
    expect(blockOf(again.text)).toBeUndefined();
    expect(regionOf(again.text)).toBeUndefined();
    // Planted: the earlier report's block left on the refused page.
    expect(blockOf(forged.text.replace("</main>", `</main>${/<script type="application\/json" id="page-data"[\s\S]*?<\/script>/.exec(done.text)?.[0]}`))).toBeDefined();
  });

  describe("VF17: Sigma only with the graph module's page entries", () => {
    let root = "";
    type Built = { manifest: Record<string, string>; outDir: string };
    let assets: { buildAssets: (options: { outDir: string; modulesDir?: string }) => Promise<Built> };
    beforeAll(async () => {
      root = mkdtempSync(join(tmpdir(), "pages-verify-graph-"));
      assets = (await import("../../scripts/assets.mjs")) as typeof assets;
    });
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it("VF17: the production build holds Verify's page entry with Sigma in it, and a Studio module importing Sigma is refused", async () => {
      const { manifest, outDir } = await assets.buildAssets({ outDir: join(root, "out") });
      expect(Object.keys(manifest)).toContain("modules/graph/studio-verify.page.ts");
      const entry = readFileSync(join(outDir, manifest["modules/graph/studio-verify.page.ts"] as string), "utf8");
      expect(entry).toContain("sigma-mouse");
      // No other bundle carries Sigma but the graph module's page entries and, since GG5f, the case map's (the graph over the map).
      const written = readdirSync(outDir, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
      const graphEntries = Object.keys(manifest).filter((key) => key.startsWith("modules/graph/") || key === "modules/map/case-map.page.ts").map((key) => manifest[key]);
      for (const name of written) if (readFileSync(join(outDir, name), "utf8").includes("sigma-mouse")) expect(graphEntries).toContain(name);
      // Planted: a Studio module (a `.ts` file directly in `modules/`, as `studio-frame.ts` is) importing Sigma.
      const modulesDir = join(root, "modules-studio");
      mkdirSync(modulesDir, { recursive: true });
      writeFileSync(join(modulesDir, "studio-verify-draw.ts"), 'import Sigma from "sigma";\ndocument.title = String(Sigma);\n');
      await expect(assets.buildAssets({ outDir: join(root, "out-planted"), modulesDir })).rejects.toThrow(/a drawing library is not bundled until a slice that draws allows it by name/);
    }, 120_000);
  });

  it("VF18: the graph is drawn only up to GG2a's measured gate, never in part; past it the region says so, with the tables", async () => {
    expect(GRAPH_LIMIT).toEqual({ nodes: FIXTURE_NODE_COUNT, edges: FIXTURE_EDGE_COUNT });
    const nodes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `big-${i}`, type: "Order", properties: {} }));
    const counted = { entities_by_type: { Order: { created: 1, referenced: 0 } }, edges_by_type: { PLACED: { created: 0 } } };
    const at = graphOf(verifyReport({ ...counted, nodes: nodes(GRAPH_LIMIT.nodes), edges: [] }));
    expect(at !== undefined && "nodes" in at && at.nodes.length).toBe(GRAPH_LIMIT.nodes);
    const over = graphOf(verifyReport({ ...counted, nodes: nodes(GRAPH_LIMIT.nodes + 1), edges: [] }));
    expect(over).toEqual({ tooLarge: true });
    // On the page: no block, the region's sentence, and the tables.
    const w = await make({}, { r1: verifyReport({ ...counted, nodes: nodes(GRAPH_LIMIT.nodes + 1), edges: [] }) });
    const res = await test(w);
    expect(res.status).toBe(200);
    expect(blockOf(res.text)).toBeUndefined();
    expect(wordsOf(regionOf(res.text) ?? "")).toContain(VERIFY_WORDS.graphTooLarge);
    expect(res.text).toContain("<caption class=\"govuk-table__caption govuk-table__caption--m\">Entities");
    // Planted: a cut to the limit, which draws part of the graph and says nothing.
    const cut = { nodes: nodes(GRAPH_LIMIT.nodes + 1).slice(0, GRAPH_LIMIT.nodes) };
    expect(cut.nodes.length).toBe(GRAPH_LIMIT.nodes);
    expect(over).not.toEqual({ nodes: cut.nodes });
  }, 60_000);

  it("VF19: the row: studio-verify's route is /studio/verify, listed once, and the row names VF1 to VF19", () => {
    const functions = readFileSync(join(PAGES, "FUNCTIONS.yaml"), "utf8");
    const row = /- id: studio-verify\n((?: {4}.*\n)+)/.exec(functions)?.[1] ?? "";
    expect(row).toContain('    route: "/studio/verify"\n');
    for (let n = 1; n <= 19; n += 1) expect(row).toMatch(new RegExp(`\\bVF${n}\\b`));
    const routes = readFileSync(join(PAGES, "tree-govuk", "routes.yaml"), "utf8").split("\n").filter((line) => line.trim() === "- /studio/verify");
    expect(routes.length).toBe(1);
  });
});
