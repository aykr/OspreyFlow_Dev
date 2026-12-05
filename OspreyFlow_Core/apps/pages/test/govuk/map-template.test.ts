/**
 * The Map step's row template drawn (slice IS4m2a; ADR-140 Amendment 23 point 9; `spec/09_INGEST_STUDIO.md` §4 and §1.5; Scenario MF,
 * rows MF19 to MF27). With scripts on, the Map step gains "What one row becomes": the template's items and links for the current
 * sample row, drawn by the graph module's page entry (`modules/graph/map-template.page.ts`, Sigma through `mountGraph`) from the
 * page's data block. The data block holds what IS4m1's forms show and nothing else; Enter or a click on an element opens its fields
 * through the Map step's own action; with scripts off the region says so and the forms do the job.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a value in the data block the forms do not show, or an element left out                                          -> MF19
 *  - a fuzzy match's SAME_AS drawn as asserted                                                                         -> MF20
 *  - an unmasked value, or another field's, in the drawing                                                             -> MF21
 *  - an element opening anything but the Map step's own action                                                        -> MF22
 *  - the drawing not redrawn for the next row, or the sample read whole                                                -> MF23
 *  - a data block written before a refusal                                                                             -> MF24
 *  - a sigma import outside the graph module                                                                           -> MF25
 *  - no word for scripts off                                                                                           -> MF27
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { TEMPLATE, mapper, row } from "../support/mapStepFixture.js";
import { CASE_ID, PIPELINE_ID, editorConduit, node } from "../support/pipelineEditorConduit.js";
import { DATASET, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGES = join(HERE, "..", "..");
const open: World[] = [];
async function make(me: Person): Promise<World> {
  const w = await world(me, [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const MAP = (ref: string): string => `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=map&item=${ref}`;

interface Drawn {
  page: string;
  items: { id: string; ref: string; type: string; class: string; values: { field: string; value: string }[]; inferred: boolean; action: string }[];
  links: { id: string; from: string; to: string; type: string; inferred: boolean; action: string | null }[];
  row: number;
}
const dataOf = (html: string): Drawn | null => {
  const m = /<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (m === null) return null;
  const data = JSON.parse(m[1] as string) as Drawn;
  return data.page === "map-template" ? data : null;
};
const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** The values the columns table shows for this row, by column. */
const shownValues = (html: string): Map<string, string> =>
  new Map([...html.matchAll(/<tr class="govuk-table__row[^"]*"[^>]*><td class="govuk-table__cell"><code>([^<]*)<\/code><\/td><td class="govuk-table__cell">[^<]*<\/td><td class="govuk-table__cell">([^<]*)<\/td>/g)].map((m) => [decode(m[1] as string), decode(m[2] as string)]));
const JSDOM_NAME = "jsdom";
async function press(w: World, html: string, value: string, choices: Record<string, string> = {}): Promise<string> {
  const { JSDOM } = (await import(JSDOM_NAME)) as { JSDOM: new (h: string) => { window: Window & typeof globalThis } };
  const win = new JSDOM(html).window;
  const button = Array.from(win.document.querySelectorAll<HTMLButtonElement>("button[name='action']")).find((b) => b.value === value);
  if (!button?.form) throw new Error(`no button ${value}`);
  const fields: Record<string, string> = {};
  for (const el of Array.from(button.form.elements) as HTMLInputElement[]) if (el.name && el.tagName !== "BUTTON" && !(el.type === "radio" && !el.checked)) fields[el.name] = choices[el.name] ?? el.value;
  const all: Record<string, string> = { ...fields, action: value };
  const { _csrf: _ignored, ...rest } = all;
  return (await w.post("/studio/pipelines", rest)).text;
}

describe("the Map step's row template drawn (Scenario MF, rows MF19 to MF27)", () => {
  it("MF19: the template's items and links, and only the values the forms show", async () => {
    const w = await make(mapper());
    const opened = (await w.get(MAP("delivery"))).text;
    const bound = await press(w, await press(w, await press(w, opened, "mapfield:delivered_at"), "mapadapter:delivered_at", { m_adapter: "datetime" }), "bind:delivered_at", { m_col1: "delivered_at" });
    expect(textOf(bound)).toContain("What one row becomes");
    const data = dataOf(bound);
    expect(data).not.toBeNull();
    expect(data?.items.map((i) => [i.ref, i.type, i.class])).toEqual([
      ["delivery", "Delivery", "Event"],
      ["org", "Organisation", "Organisation"],
    ]);
    expect(data?.links.map((l) => [l.from, l.to, l.type, l.inferred])).toEqual([["item:delivery", "item:org", "SUPPLIED_BY", false]]);
    // The one value drawn is the bound field's, and it is the value the forms show for that column in this row.
    const shown = shownValues(bound);
    expect(data?.items[0]?.values).toEqual([{ field: "delivered_at", value: shown.get("delivered_at") }]);
    expect(shown.get("delivered_at")).toBe(row(0)["delivered_at"]);
    expect(data?.items[1]?.values).toEqual([]);
    // Nothing else of the row is in the block.
    const block = /<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(bound)?.[1] ?? "";
    for (const [column, value] of shown) if (column !== "delivered_at") expect(block).not.toContain(value);
  });

  it("MF20: a fuzzy match's SAME_AS between two items is drawn as an inferred link", async () => {
    const graph = {
      nodes: [node("domain", "domain_model", "Domain model"), node("deliveries", "source", "Deliveries", { source_location: "deliveries.csv" }), node("fuzzy", "fuzzy_match", "Supplier names", { left: "deliveries", right: "deliveries", same_as: { left: "delivery", right: "org" } }), node("map", "map", "Map"), node("load", "load", "Load")],
      edges: [{ source: "domain", target: "deliveries" }, { source: "deliveries", target: "fuzzy" }, { source: "fuzzy", target: "map" }, { source: "map", target: "load" }],
    };
    const w = await make(mapper({ recipe: { pipeline: graph } }));
    const data = dataOf((await w.get(MAP("delivery"))).text);
    expect(data?.links).toContainEqual(expect.objectContaining({ from: "item:delivery", to: "item:org", type: "SAME_AS", inferred: true, action: null }));
  });

  it("MF21: a masked row is drawn as the Conduit sent it, the forms' own values", async () => {
    const template = { ...TEMPLATE, entities: [{ ...TEMPLATE.entities[0], properties: { delivery_ref: { field: "delivery_ref" } } }, TEMPLATE.entities[1]] };
    const w = await make(mapper({ masked: true, template }));
    const html = (await w.get(MAP("delivery"))).text;
    const data = dataOf(html);
    expect(data?.items[0]?.values).toEqual([{ field: "delivery_ref", value: shownValues(html).get("delivery_ref") }]);
  });

  it("MF22: an element opens its fields through the Map step's own action, no second editor", async () => {
    const w = await make(mapper());
    const html = (await w.get(MAP("delivery"))).text;
    const data = dataOf(html);
    expect(data?.items.map((i) => i.action)).toEqual(["map:item:delivery", "map:item:org"]);
    expect(data?.links.map((l) => l.action)).toEqual(["map:link:0"]);
    // The action is the Map step's: posted with the working copy, it opens that element's fields.
    const { JSDOM } = (await import(JSDOM_NAME)) as { JSDOM: new (h: string) => { window: Window & typeof globalThis } };
    const form = new JSDOM(html).window.document.querySelector<HTMLFormElement>("#map form");
    expect(form).not.toBeNull();
    const fields: Record<string, string> = {};
    for (const el of Array.from(form?.elements ?? []) as HTMLInputElement[]) if (el.name && el.tagName !== "BUTTON") fields[el.name] = el.value;
    const all: Record<string, string> = { ...fields, action: "map:item:org" };
    const { _csrf: _ignored, ...rest } = all;
    const org = (await w.post("/studio/pipelines", rest)).text;
    expect(org).toContain("Map: org (Organisation)");
  });

  it("MF23: Next row redraws for the next row, from one sample-row read", async () => {
    const template = { ...TEMPLATE, entities: [{ ...TEMPLATE.entities[0], properties: { delivery_ref: { field: "delivery_ref" } } }, TEMPLATE.entities[1]] };
    const w = await make(mapper({ template }));
    const first = (await w.get(MAP("delivery"))).text;
    expect(dataOf(first)?.items[0]?.values).toEqual([{ field: "delivery_ref", value: row(0)["delivery_ref"] }]);
    const reads = w.conduit.calls.filter((c) => c.path.includes("/map/sample-rows/")).length;
    const next = await press(w, first, "maprow:1");
    expect(w.conduit.calls.filter((c) => c.path.includes("/map/sample-rows/")).length).toBe(reads + 1);
    expect(dataOf(next)?.row).toBe(1);
    expect(dataOf(next)?.items[0]?.values).toEqual([{ field: "delivery_ref", value: row(1)["delivery_ref"] }]);
  });

  it("MF24: a Map step whose reads are refused writes no data block and draws nothing", async () => {
    const w = await make(mapper({ fail: { profile: { status: 403, body: { detail: { error: "right_required", right: "edit_pipelines" } } } } }));
    const html = (await w.get(MAP("delivery"))).text;
    expect(dataOf(html)).toBeNull();
    expect(textOf(html)).not.toContain("What one row becomes");
    expect(html).not.toContain("map-template.page");
  });

  it("MF25: sigma only in the graph module: no file of the pages service outside modules/graph imports it", () => {
    const found: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          // The map module may import Sigma too since GG5f (the case map draws the graph over the map: `DRAWING_MODULES` in
          // `apps/pages/scripts/assets.mjs`), so both drawing modules are left out of the walk.
          if (["node_modules", "dist", "test"].includes(entry.name) || path === join(PAGES, "modules", "graph") || path === join(PAGES, "modules", "map")) continue;
          walk(path);
        } else if (/\.(ts|mjs|js)$/.test(entry.name) && /from\s+["']sigma["']|import\(\s*["']sigma["']\s*\)/.test(readFileSync(path, "utf8"))) found.push(path);
      }
    };
    walk(join(PAGES, "server"));
    walk(join(PAGES, "modules"));
    expect(found).toEqual([]);
    const entry = readFileSync(join(PAGES, "modules", "graph", "map-template.page.ts"), "utf8");
    expect(entry).toMatch(/from "\.\/index\.js"/);
    expect(entry).not.toMatch(/from\s+["']sigma["']/);
  });

  it("MF27: with scripts off the region says the drawing needs scripts, and the forms do the job", async () => {
    const w = await make(mapper());
    const html = (await w.get(MAP("delivery"))).text;
    expect(textOf(html)).toContain("The drawing needs scripts; the forms below do the same job.");
    expect(html).toMatch(/<script type="module" src="[^"]*map-template[^"]*"|map-template/);
  });
});

// ------------------------------------------------------------------------------------------------ binding by drag and keyboard (IS4m2b)

/** A drop, as the module sends it: the Map step's own form (its Close form, with the working copy), with the column held and the element. */
async function drop(w: World, html: string, element: string, column: string): Promise<string> {
  const { JSDOM } = (await import(JSDOM_NAME)) as { JSDOM: new (h: string) => { window: Window & typeof globalThis } };
  const form = new JSDOM(html).window.document.querySelector<HTMLButtonElement>("#map button[value='mapclose']")?.form;
  if (!form) throw new Error("no Map step form");
  const fields: Record<string, string> = {};
  for (const el of Array.from(form.elements) as HTMLInputElement[]) if (el.name && el.tagName !== "BUTTON") fields[el.name] = el.value;
  const all: Record<string, string> = { ...fields, mheld: column, action: `drop:${element}` };
  const { _csrf: _ignored, ...rest } = all;
  return (await w.post("/studio/pipelines", rest)).text;
}
const mapSection = (html: string): string => /<section class="pipeline-map" id="map"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const templateOf = (html: string): { entities: { ref: string; properties: Record<string, unknown> }[] } =>
  JSON.parse(decode(/<input type="hidden" name="template" value="([^"]*)">/.exec(html)?.[1] ?? "null"));
const alertOf = (html: string): string => textOf(/<div class="govuk-error-summary" role="alert">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");

describe("binding by drag and by keyboard on the drawn row template (Scenario MF, rows MF28 to MF37)", () => {
  it("MF28: delivered_at dropped on the Delivery, one field fitting, is bound through the step's own bind, with its adapter", async () => {
    const w = await make(mapper());
    const after = await drop(w, (await w.get(MAP("delivery"))).text, "item:delivery", "delivered_at");
    expect(templateOf(after).entities[0]?.properties["delivered_at"]).toEqual({ field: "delivered_at", transform: "datetime" });
    expect(textOf(mapSection(after))).not.toContain("delivered_at chosen");
  });

  it("MF29: driver dropped on the Organisation, several fields fitting: held, each fitting field offers Bind here, nothing bound", async () => {
    const w = await make(mapper());
    const after = await drop(w, (await w.get(MAP("delivery"))).text, "item:org", "driver");
    expect(mapSection(after)).toContain("Map: org (Organisation)");
    expect(textOf(mapSection(after))).toContain("driver chosen: choose the field it binds, or let it go.");
    const offered = [...mapSection(after).matchAll(/name="action" value="bindhere:([a-z_]+)"/g)].map((m) => m[1]);
    expect(offered).toEqual(["company_number", "name", "notes"]);
    expect(templateOf(after).entities[1]?.properties).toEqual({});
  });

  it("MF30: dropped on an element with no free field, it is said, and nothing changes", async () => {
    const full = { ...TEMPLATE, entities: [TEMPLATE.entities[0], { ...TEMPLATE.entities[1], properties: { company_number: { field: "delivery_ref" }, name: { field: "driver" }, notes: { field: "notes" } } }] };
    const w = await make(mapper({ template: full }));
    const page = (await w.get(MAP("org"))).text;
    const after = await drop(w, page, "item:org", "depot_code");
    expect(alertOf(after)).toContain("No field of org is free for depot_code: each is bound.");
    expect(templateOf(after)).toEqual(templateOf(page));
  });

  it("MF31: Choose holds a column, each fitting field offers Bind here, and that binds it", async () => {
    const w = await make(mapper());
    const held = await press(w, (await w.get(MAP("delivery"))).text, "choose:delivered_at");
    expect(textOf(mapSection(held))).toContain("delivered_at chosen: choose the field it binds, or let it go.");
    expect(mapSection(held)).toContain(">Bind delivered_at here<");
    const bound = await press(w, held, "bindhere:delivered_at");
    expect(templateOf(bound).entities[0]?.properties["delivered_at"]).toEqual({ field: "delivered_at", transform: "datetime" });
  });

  it("MF32: Let go lets the column go, and says so", async () => {
    const w = await make(mapper());
    const held = await press(w, (await w.get(MAP("delivery"))).text, "choose:notes");
    const gone = await press(w, held, "letgo");
    expect(textOf(mapSection(gone))).toContain("notes let go.");
    expect(mapSection(gone)).not.toContain("bindhere:");
  });

  it("MF33: a bound column is outlined and reads Bound, never faded", async () => {
    const w = await make(mapper());
    const bound = await press(w, await press(w, (await w.get(MAP("delivery"))).text, "choose:delivered_at"), "bindhere:delivered_at");
    const rowOf = /<tr class="govuk-table__row map-step__column--bound" data-column="delivered_at">[\s\S]*?<\/tr>/.exec(mapSection(bound))?.[0] ?? "";
    expect(textOf(rowOf)).toContain("Bound: delivery.delivered_at");
    const css = readFileSync(join(PAGES, "..", "..", "packages", "design", "primitives.css"), "utf8");
    const rule = /\.map-step__column--bound\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/outline:/);
    expect(rule).not.toMatch(/opacity|filter/);
  });

  it("MF34: a column forged that is not in the table is refused in words, and nothing is bound", async () => {
    const w = await make(mapper());
    const page = (await w.get(MAP("delivery"))).text;
    const after = await drop(w, page, "item:delivery", "a_column_of_another_dataset");
    expect(alertOf(after)).toContain("That column is not one of the table's.");
    expect(templateOf(after)).toEqual(templateOf(page));
  });

  it("MF35: the Map step's own route opens the pipeline's Map step and reads nothing itself", async () => {
    const w = await make(mapper());
    const before = w.conduit.calls.length;
    const res = await w.get(`/studio/pipelines/map?dataset=${DATASET}&pipeline=${PIPELINE_ID}&item=delivery`);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=map&item=delivery#map`);
    expect(w.conduit.calls.length).toBe(before);
    expect((await w.get(`/studio/pipelines/map?dataset=${DATASET}&pipeline=${PIPELINE_ID}`)).headers["location"]).toBe(`/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit#editor`);
    expect((await w.get("/studio/pipelines/map?case=..%2F&pipeline=x")).headers["location"]).toBe("/studio/pipelines");
  });

  it("MF37: no row is draggable in the page as the server draws it: the module alone makes them so", async () => {
    const w = await make(mapper());
    const html = (await w.get(MAP("delivery"))).text;
    expect(mapSection(html)).not.toMatch(/draggable=/);
    expect(mapSection(html)).toContain('value="choose:delivered_at"');
  });
});
