/**
 * The pipeline canvas drawn by the server on the GOV.UK tree (slice IS4g1; ADR-140 Amendment 23 points 1, 2 and 9;
 * `spec/09_INGEST_STUDIO.md` §1.5, item 2; Scenario PC, rows PC1 to PC12). Plain SVG in a `<figure>` above IS4a's list of steps,
 * laid out by `glass-shared`'s `canvasLayout`: each box an SVG link to its drawer, each line a path, colours by class from the
 * tokens. The list stays the canvas's twin and the keyboard's way: the drawing's links are not tab stops.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a column out of the owner's order, or a link drawn among the items                                               -> PC1
 *  - a folded node (the domain root, a profile, the map) drawn                                                         -> PC2
 *  - a box or a line that is only drawn                                                                                -> PC3
 *  - a box that is not a link to its drawer, or has no title                                                           -> PC4
 *  - an expert step drawn as any other                                                                                 -> PC5
 *  - no finish warning where the items would stand                                                                     -> PC6
 *  - part of a large pipeline drawn                                                                                    -> PC7
 *  - a colour that is not a token's                                                                                    -> PC8
 *  - a drawing for a pipeline the person may not open, or a read the page did not make                                 -> PC9
 *  - a script, a style attribute or a handler on the drawing                                                           -> PC10
 */
import { FRAME_PATHS } from "../support/frameRead.js";
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, ORDERS_GRAPH, PIPELINE_ID, editor, editorConduit, node, supplierOrders } from "../support/pipelineEditorConduit.js";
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
const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const figureOf = (html: string): string => /<figure class="pipeline-canvas"[\s\S]*?<\/figure>/.exec(html)?.[0] ?? "";

interface Box {
  key: string;
  href: string;
  title: string;
  x: number;
  y: number;
  classes: string;
  tabindex: string | null;
}
/** Each drawn box: its key, its link, its title, its place and its classes. */
function boxesOf(html: string): Box[] {
  return [...figureOf(html).matchAll(/<a class="([^"]*)" id="box-[^"]+" data-key="([^"]+)" href="([^"]*)"( tabindex="(-?\d+)")?[^>]*>\s*<title>([^<]*)<\/title>\s*<rect x="(\d+)" y="(\d+)"/g)].map((m) => ({
    classes: m[1] as string,
    key: decode(m[2] as string),
    href: decode(m[3] as string),
    tabindex: m[5] ?? null,
    title: decode(m[6] as string),
    x: Number(m[7]),
    y: Number(m[8]),
  }));
}
/** Each drawn line, by the boxes it joins (its `data-from` and `data-to`). */
const linesOf = (html: string): string[] => [...figureOf(html).matchAll(/<path class="pipeline-canvas__line" data-from="([^"]+)" data-to="([^"]+)"/g)].map((m) => `${decode(m[1] as string)}>${decode(m[2] as string)}`);
const columnOf = (html: string): Record<string, number> => {
  const xs = [...new Set(boxesOf(html).map((b) => b.x))].sort((a, b) => a - b);
  return Object.fromEntries(boxesOf(html).map((b) => [b.key, xs.indexOf(b.x)]));
};

// ------------------------------------------------------------------------------------------------ the checks (planted below)

/** PC3: every drawn box is a list entry (a step link, or an item's or link's), and every drawn line is said in the list's words. */
function twinProblems(html: string): string[] {
  const found: string[] = [];
  const listed = new Set([...html.matchAll(/<a class="pipeline-step" href="[^"]*step=([^"#&]+)#drawer"/g)].map((m) => `step:${decode(m[1] as string)}`));
  for (const m of html.matchAll(/<li id="(item|link)-(\d+)" tabindex="-1">/g)) listed.add(`${m[1]}:${m[2]}`);
  for (const b of boxesOf(html)) {
    const key = b.key.startsWith("end:") ? `step:${b.key.slice(4)}` : b.key;
    if (!listed.has(key)) found.push(`${b.key} is only drawn`);
  }
  // Each line is said once in the figure's own words, by the names of the boxes it joins.
  const said = [...(/<ul class="govuk-list pipeline-canvas__said">([\s\S]*?)<\/ul>/.exec(figureOf(html))?.[1] ?? "").matchAll(/<li>([^<]*)<\/li>/g)].map((m) => decode(m[1] as string));
  const lines = linesOf(html);
  if (said.length !== lines.length) found.push(`${lines.length} lines drawn, ${said.length} said`);
  const nameOf = (key: string): string => {
    const title = boxesOf(html).find((b) => b.key === key)?.title ?? "";
    return title.slice(title.indexOf(": ") + 2);
  };
  for (const line of lines) {
    const [start, end] = line.split(">") as [string, string];
    if (!said.includes(`${nameOf(start)} feeds ${nameOf(end)}.`)) found.push(`the line ${line} is only drawn`);
  }
  return found;
}

/** PC10, PC8: nothing runs, no style, and no colour but a token's (classes only). */
function inertProblems(html: string): string[] {
  const fig = figureOf(html);
  const found: string[] = [];
  if (/<script\b|\son[a-z]+\s*=|\sstyle\s*=/.test(fig)) found.push("a script, a handler or a style attribute on the drawing");
  if (/\b(fill|stroke)="(?!none|currentColor)[^"]+"/.test(fig) || /#[0-9a-fA-F]{3,6}\b/.test(fig)) found.push("a colour that is not a token's");
  return found;
}

describe("the pipeline canvas drawn by the server (Scenario PC)", () => {
  it("PC1: Supplier orders is drawn left to right: sources, transformations by their longest feed, items, links, the end box", async () => {
    const w = await make();
    const html = (await w.get(PIPELINE)).text;
    const at = columnOf(html);
    expect(at["step:orders"]).toBe(0);
    expect(at["step:suppliers"]).toBe(0);
    expect(at["step:join_suppliers"]).toBe(1);
    expect(at["step:filter_open"]).toBe(2);
    // Then Lookup, Derive, Union, Dedupe and SQL, one column each (3 to 7): the fuzzy match last, at 8.
    expect(at["step:fuzzy_names"]).toBe(8);
    expect([at["item:1"], at["item:2"]]).toEqual([9, 9]);
    expect(at["link:1"]).toBe(10);
    expect(at["end:load"]).toBe(11);
    expect(textOf(figureOf(html))).toContain(`Loads into Supplier deliveries (synthetic)`);
  });

  it("PC2: the domain root, the profile and the map are not drawn, and their lines run past them", async () => {
    const w = await make();
    const html = (await w.get(PIPELINE)).text;
    const keys = boxesOf(html).map((b) => b.key);
    for (const folded of ["step:domain", "step:profile", "step:map"]) expect(keys).not.toContain(folded);
    expect(linesOf(html)).toContain("step:orders>step:join_suppliers");
  });

  it("PC3: every box and line drawn is in the list beside it, in words", async () => {
    const w = await make();
    const html = (await w.get(PIPELINE)).text;
    expect(boxesOf(html).length).toBeGreaterThan(10);
    expect(twinProblems(html)).toEqual([]);
  });

  it("PC4: each box is an SVG link to its drawer, with a title of its kind and name, and is not a tab stop of its own", async () => {
    const w = await make();
    const boxes = boxesOf((await w.get(PIPELINE)).text);
    const join = boxes.find((b) => b.key === "step:join_suppliers");
    expect(join?.href).toBe(`${PIPELINE}&step=join_suppliers#drawer`);
    expect(join?.title).toBe("Join: Orders with suppliers");
    expect(boxes.find((b) => b.key === "item:1")?.href).toBe(`${PIPELINE}&item=1#drawer`);
    expect(boxes.find((b) => b.key === "link:1")?.title).toBe("Link: SUPPLIES, Organisation to Depot");
    expect(boxes.every((b) => b.tabindex === "-1")).toBe(true);
    // The chosen box is outlined.
    const chosen = boxesOf((await w.get(`${PIPELINE}&step=join_suppliers`)).text).find((b) => b.key === "step:join_suppliers");
    expect(chosen?.classes).toContain("pipeline-canvas__box--chosen");
  });

  it("PC5: an expert step is drawn dashed and named an expert step", async () => {
    const w = await make();
    const sql = boxesOf((await w.get(PIPELINE)).text).find((b) => b.key === "step:sql_late");
    expect(sql?.classes).toContain("pipeline-canvas__box--expert");
    expect(sql?.title).toBe("Expert step, SQL transform: Late deliveries");
  });

  it("PC6: a pipeline that writes nothing has the finish rule's words where its items would stand", async () => {
    const w = await make(editor({ pipelines: [supplierOrders({ row_template: { entities: [], edges: [] } })] }));
    const fig = figureOf((await w.get(PIPELINE)).text);
    expect(textOf(fig)).toContain("This pipeline writes nothing yet.");
    expect(fig).toMatch(/<text class="pipeline-canvas__warning"/);
  });

  it("PC7: a pipeline of more than 60 boxes is not drawn, said, and listed whole", async () => {
    const many = (n: number) => ({
      nodes: [STEP_SOURCE, ...Array.from({ length: n }, (_, i) => node(`f${i}`, "filter", `Filter ${i}`, { input: i === 0 ? "orders" : `f${i - 1}`, keep: [] }))],
      edges: Array.from({ length: n }, (_, i) => ({ source: i === 0 ? "orders" : `f${i - 1}`, target: `f${i}` })),
    });
    const big = await make(editor({ pipelines: [supplierOrders({ pipeline: many(60), row_template: { entities: [], edges: [] } })] }));
    const html = (await big.get(PIPELINE)).text;
    expect(figureOf(html)).toBe("");
    expect(textOf(html)).toContain("This pipeline has more than 60 boxes, so it is not drawn: the list of its steps below shows it whole.");
    expect([...html.matchAll(/<li class="pipeline-step-item"/g)]).toHaveLength(61);
    // 60 boxes are drawn whole (the source and 59 filters), and the time to draw them is recorded in the report.
    const fits = await make(editor({ pipelines: [supplierOrders({ pipeline: many(59), row_template: { entities: [], edges: [] } })] }));
    const started = performance.now();
    const drawn = (await fits.get(PIPELINE)).text;
    const took = performance.now() - started;
    expect(boxesOf(drawn)).toHaveLength(60);
    expect(took).toBeLessThan(2000);
  });

  it("PC8, PC10: no script, style or handler, and no colour but a token's", async () => {
    const w = await make();
    expect(inertProblems((await w.get(PIPELINE)).text)).toEqual([]);
  });

  it("PC9: the drawing reads nothing the page did not, and a pipeline the person may not open is not drawn", async () => {
    const w = await make();
    await w.get(PIPELINE);
    expect(w.conduit.calls.map((c) => c.path).sort()).toEqual(["/v1/investigations", `/v1/investigations/${CASE_ID}/ingest/recipe-registry`, `/v1/investigations/${CASE_ID}/ingest/recipes/${PIPELINE_ID}`, ...FRAME_PATHS].sort());
    const without = await make(editor({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") }));
    const refused = await without.get(PIPELINE);
    expect(refused.status).toBe(404);
    expect(figureOf(refused.text)).toBe("");
    expect(refused.text).not.toContain("Orders with suppliers");
  });

  it("planted: each canvas check is red against the real page with one thing changed (rule 15)", async () => {
    const w = await make();
    const html = (await w.get(PIPELINE)).text;
    expect(twinProblems(html.replace(/(<a class="pipeline-step" href="[^"]*step=)join_suppliers#drawer"/, '$1gone#drawer"'))).not.toEqual([]);
    expect(inertProblems(html.replace("<figure class=\"pipeline-canvas\"", '<figure class="pipeline-canvas" style="color: red"'))).not.toEqual([]);
    expect(inertProblems(html.replace('<rect x="', '<rect fill="#ff0000" x="'))).not.toEqual([]);
    expect(ORDERS_GRAPH.nodes.length).toBe(14);
  });
});

const STEP_SOURCE = node("orders", "source", "Orders", { connector_profile: "csv", source_location: "orders.csv" });
