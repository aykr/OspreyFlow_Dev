/**
 * The Map step's bindings by form, in the GOV.UK pipeline editor (slice IS4m1a; ADR-140 Amendment 23; `spec/09_INGEST_STUDIO.md`
 * §4 and §1.5; Scenario MF):
 *
 *   GET  /studio/pipelines?dataset=<dataset>&pipeline=<pipeline>&view=map&item=<ref>   the editor, its Map step open on that item
 *   POST /studio/pipelines   the editor's working copy and template, `map` (the item or link open), `row` (the sample row), `action`
 *
 * The Map step reads the pipeline's profile (`GET …/profile`), one sample row at a time (`GET …/map/sample-rows/{i}`) and the
 * Knowledge Adapter catalogue (`GET /v1/ingest/transforms`), each as the person; every binding goes into the working copy's
 * template, and Save the pipeline sends it (`PUT …/row-template`, with `unmapped_fields`). Each case presses a real button of the
 * page the service drew, with the fields its form holds, as a browser would.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the bare transform of a structured adapter sent, or a binding not held as chosen                                   -> MF1
 *  - an adapter's columns capped below its arity                                                                       -> MF2
 *  - a column offered for an adapter the profile found it does not fit                                                 -> MF3
 *  - a default time saved                                                                                              -> MF4
 *  - an ignored column dropped from the count without its note kept, or the note not sent                              -> MF5
 *  - the whole sample read, or a ▸ past the last row                                                                    -> MF6
 *  - a masked row drawn as anything but sent                                                                           -> MF7
 *  - the Conduit's refusal of a Document's file swallowed                                                              -> MF9
 *  - a text field that becomes a transform, or a forged adapter taken                                                  -> MF13
 *  - a column's name drawn after a refused read, from the stored template                                              -> MF14
 *  - a refused save said as saved                                                                                      -> MF15
 *  - a failed read drawn as an empty list                                                                              -> MF16
 *  - the handling preview not asked as the person, or the Conduit's refusal of a looser override swallowed             -> MF8
 *  - a suggestion bound before it is used, or saved as a binding                                                       -> MF10
 *  - a control that uses more than one suggestion                                                                      -> MF12
 */
import { afterEach, describe, expect, it } from "vitest";

import { COLUMNS, PROFILE, TEMPLATE, mapper, row } from "../support/mapStepFixture.js";
import { CASE_ID, PIPELINE_ID, TRANSFORMS, editorCase, editorConduit } from "../support/pipelineEditorConduit.js";
import { DATASET, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const open: World[] = [];
async function make(me: Person): Promise<World> {
  const w = await world(me, [], { tree: "govuk", conduit: editorConduit });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PIPELINE = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`;
const MAP_ITEM = (ref: string): string => `${PIPELINE}&view=map&item=${ref}`;
const RECIPE = `/v1/datasets/${DATASET}/ingest/recipes/${PIPELINE_ID}`;

// ------------------------------------------------------------------------------------------------ pressing the page's own buttons

const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const JSDOM_NAME = "jsdom";
type Win = Window & typeof globalThis;
async function windowOf(html: string): Promise<Win> {
  const { JSDOM } = (await import(JSDOM_NAME)) as { JSDOM: new (html: string) => { window: Win } };
  return new JSDOM(html).window;
}
/** The fields the form holding the button `value` sends when that button is pressed, with `choices` made in its controls. */
async function fieldsOf(html: string, value: string, choices: Record<string, string> = {}): Promise<Record<string, string>> {
  const win = await windowOf(html);
  const button = Array.from(win.document.querySelectorAll<HTMLButtonElement>("button[name='action']")).find((b) => b.value === value);
  if (button === undefined || button.form === null) throw new Error(`no button ${value} on the page`);
  const out: Record<string, string> = {};
  for (const el of Array.from(button.form.elements) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
    if (!el.name || el.tagName === "BUTTON") continue;
    if (el instanceof win.HTMLInputElement && (el.type === "radio" || el.type === "checkbox")) {
      if (choices[el.name] !== undefined ? choices[el.name] === el.value : el.checked) out[el.name] = el.value;
      continue;
    }
    if (choices[el.name] !== undefined && el instanceof win.HTMLSelectElement && !Array.from(el.options).some((o) => o.value === choices[el.name])) {
      throw new Error(`${el.name} offers no ${choices[el.name]}`);
    }
    out[el.name] = choices[el.name] ?? el.value;
  }
  for (const name of Object.keys(choices)) if (!(name in out) && !Array.from(button.form.elements).some((e) => (e as HTMLInputElement).name === name)) throw new Error(`the form has no ${name}`);
  return { ...out, action: value };
}
async function press(w: World, html: string, value: string, choices: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  const { _csrf: _ignored, ...fields } = await fieldsOf(html, value, choices);
  const res = await w.post("/studio/pipelines", fields);
  return { status: res.status, text: res.text };
}
/** The options of a select named `name` on the page. */
async function optionsOf(html: string, name: string): Promise<string[]> {
  const win = await windowOf(html);
  const select = win.document.querySelector<HTMLSelectElement>(`select[name='${name}']`);
  return select === null ? [] : Array.from(select.options).map((o) => o.value);
}
const templateOf = (html: string): typeof TEMPLATE & { entities: { properties: Record<string, unknown> }[]; edges: { temporal?: unknown }[] } =>
  JSON.parse(decode(/<input type="hidden" name="template" value="([^"]*)">/.exec(html)?.[1] ?? "null"));
const mapOf = (html: string): string => /<section class="pipeline-map" id="map"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const alertOf = (html: string): string => textOf(/<div class="govuk-error-summary" role="alert">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const putsOf = (w: World) => w.conduit.calls.filter((c) => c.method === "PUT" && c.path === `${RECIPE}/row-template`);
const sampleReads = (w: World) => w.conduit.calls.filter((c) => c.path.startsWith(`${RECIPE}/map/sample-rows/`)).map((c) => c.path.slice(c.path.lastIndexOf("/") + 1));

async function bind(w: World, html: string, field: string, adapter: string, choices: Record<string, string>): Promise<{ status: number; text: string }> {
  const opened = await press(w, html, `mapfield:${field}`);
  const chosen = await press(w, opened.text, `mapadapter:${field}`, { m_adapter: adapter });
  return press(w, chosen.text, `bind:${field}`, choices);
}

describe("the Map step's bindings by form (Scenario MF)", () => {
  it("MF1: delivered_at through datetime, and a family name through person_name's part, held exactly so and saved", async () => {
    const w = await make(mapper());
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    expect(mapOf(page)).toContain("Map: delivery (Delivery)");
    // The type's identifiers, then its properties.
    const fields = [...mapOf(page).matchAll(/<th scope="row" class="govuk-table__header">([a-z_]+)<\/th>/g)].map((m) => m[1]);
    expect(fields).toEqual(expect.arrayContaining(["delivery_ref", "delivered_at", "grid_ref", "driver_family_name"]));
    expect(fields.indexOf("delivery_ref")).toBeLessThan(fields.indexOf("delivered_at"));
    const timed = await bind(w, page, "delivered_at", "datetime", { m_col1: "delivered_at" });
    expect(timed.status).toBe(200);
    expect(templateOf(timed.text).entities[0]?.properties["delivered_at"]).toEqual({ field: "delivered_at", transform: "datetime" });
    // A structured adapter is bound one part at a time: none chosen is refused, never the bare transform.
    const bare = await bind(w, timed.text, "driver_family_name", "person_name", { m_col1: "driver" });
    expect(bare.status).toBe(422);
    expect(alertOf(bare.text)).toContain("person_name is bound one part at a time: choose its part.");
    const named = await bind(w, timed.text, "driver_family_name", "person_name", { m_col1: "driver", m_part: "family" });
    expect(templateOf(named.text).entities[0]?.properties["driver_family_name"]).toEqual({ field: "driver", transform: "person_name(part=family)" });
    const saved = await press(w, named.text, "save");
    expect(saved.status).toBe(303);
    const sent = JSON.parse(putsOf(w).at(-1)?.body ?? "{}") as { row_template: typeof TEMPLATE & { entities: { properties: Record<string, unknown> }[] } };
    expect(sent.row_template.entities[0]?.properties).toEqual({ delivered_at: { field: "delivered_at", transform: "datetime" }, driver_family_name: { field: "driver", transform: "person_name(part=family)" } });
  });

  it("MF2: grid_ref takes three columns, and is given three; fewer is refused in words", async () => {
    const w = await make(mapper());
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    const opened = await press(w, page, "mapfield:grid_ref");
    const chosen = await press(w, opened.text, "mapadapter:grid_ref", { m_adapter: "grid_ref" });
    expect(await optionsOf(chosen.text, "m_col3")).toContain("northing");
    expect(await optionsOf(chosen.text, "m_col4")).toEqual([]);
    const short = await press(w, chosen.text, "bind:grid_ref", { m_col1: "letters", m_col2: "easting" });
    expect(short.status).toBe(422);
    expect(alertOf(short.text)).toContain("grid_ref takes 3 columns: choose all 3.");
    const whole = await press(w, chosen.text, "bind:grid_ref", { m_col1: "letters", m_col2: "easting", m_col3: "northing" });
    expect(templateOf(whole.text).entities[0]?.properties["grid_ref"]).toEqual({ fields: ["letters", "easting", "northing"], transform: "grid_ref" });
  });

  it("MF3: a column the profile found does not fit an adapter is not offered for it, and forged is refused", async () => {
    const w = await make(mapper());
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    const opened = await press(w, page, "mapfield:driver_family_name");
    const chosen = await press(w, opened.text, "mapadapter:driver_family_name", { m_adapter: "msisdn" });
    const offered = await optionsOf(chosen.text, "m_col1");
    expect(offered).toContain("contact_number");
    expect(offered).not.toContain("delivered_at");
    const fields: Record<string, string> = { ...(await fieldsOf(chosen.text, "bind:driver_family_name")), m_col1: "delivered_at" };
    const { _csrf: _ignored, ...rest } = fields;
    const forged = await w.post("/studio/pipelines", rest);
    expect(forged.status).toBe(422);
    expect(alertOf(forged.text)).toContain("msisdn does not fit delivered_at: the profile found none of its sampled values parse as msisdn.");
  });

  it("MF4: a link's time is Not recorded or From a column, saved only as chosen; neither chosen is refused", async () => {
    const w = await make(mapper());
    const page = (await w.get(`${PIPELINE}&view=map&link=1`)).text;
    expect(mapOf(page)).toContain("When it occurred");
    const neither = await press(w, page, "time");
    expect(neither.status).toBe(422);
    expect(alertOf(neither.text)).toContain("Choose when it occurred: Not recorded, or From a column.");
    expect(templateOf(neither.text)).toEqual(TEMPLATE);
    const fromColumn = await press(w, page, "time", { m_time: "column", m_time_column: "delivered_at" });
    expect(templateOf(fromColumn.text).edges[0]?.temporal).toEqual({ at: { field: "delivered_at" } });
    const notRecorded = await press(w, fromColumn.text, "time", { m_time: "none" });
    expect(templateOf(notRecorded.text).edges[0]?.temporal ?? null).toBeNull();
    // From a column with none chosen is refused too: nothing is assumed.
    const noColumn = await press(w, page, "time", { m_time: "column" });
    expect(noColumn.status).toBe(422);
  });

  it("MF5: unmapped columns are counted and named; Ignore with a note keeps it out of the count with its note, and the save sends it", async () => {
    const w = await make(mapper());
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    expect(textOf(mapOf(page))).toContain(`9 columns not mapped: ${COLUMNS.join(", ")}.`);
    const ignored = await press(w, page, "ignore:notes", { "m_note_notes": "Free text the drivers write; not needed." });
    expect(ignored.status).toBe(200);
    expect(textOf(mapOf(ignored.text))).toContain(`8 columns not mapped: ${COLUMNS.filter((c) => c !== "notes").join(", ")}.`);
    expect(textOf(mapOf(ignored.text))).toContain("Ignored: Free text the drivers write; not needed.");
    const bound = await bind(w, ignored.text, "delivered_at", "datetime", { m_col1: "delivered_at" });
    expect(textOf(mapOf(bound.text))).toContain("7 columns not mapped:");
    const saved = await press(w, bound.text, "save");
    expect(saved.status).toBe(303);
    const sent = JSON.parse(putsOf(w).at(-1)?.body ?? "{}") as { unmapped_fields: unknown };
    expect(sent.unmapped_fields).toEqual([{ field: "notes", action: "ignore", note: "Free text the drivers write; not needed." }]);
  });

  it("MF6: ▸ asks for one row, row 4, says Row 5 of the sample; the last row has no ▸", async () => {
    const w = await make(mapper());
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    expect(sampleReads(w)).toEqual(["0"]);
    expect(textOf(mapOf(page))).toContain("Row 1 of the sample");
    // Each ▸ is one read of one row, never the whole sample.
    let at = page;
    for (const n of [1, 2, 3, 4]) at = (await press(w, at, `maprow:${n}`)).text;
    const fifth = { text: at };
    expect(sampleReads(w)).toEqual(["0", "1", "2", "3", "4"]);
    expect(textOf(mapOf(fifth.text))).toContain("Row 5 of the sample");
    expect(mapOf(fifth.text)).toContain(row(4)["contact_number"] as string);
    const last = await press(w, fifth.text, "maprow:5");
    expect(mapOf(last.text)).not.toContain('value="maprow:6"');
    expect(mapOf(last.text)).toContain('value="maprow:4"');
  });

  it("MF7: a masked row is shown as sent, and said to be masked", async () => {
    const w = await make(mapper({ masked: true }));
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    expect(textOf(mapOf(page))).toContain("The values are shape-masked for you: they are shown as the Conduit sent them.");
    expect(mapOf(page)).toContain(row(0)["delivery_ref"] as string);
  });

  it("MF9: object_ref bound on a Document is the Conduit's refusal at the save, in its words; nothing is saved", async () => {
    const template = { entities: [...TEMPLATE.entities, { ref: "note", pole_class: "Object", type: "Document", match_on: null, on_match: "create", properties: {} }], edges: TEMPLATE.edges };
    const w = await make(mapper({ template }));
    const page = (await w.get(MAP_ITEM("note"))).text;
    const bound = await bind(w, page, "object_ref", "", { m_col1: "notes" });
    expect(templateOf(bound.text).entities[2]?.properties["object_ref"]).toEqual({ field: "notes" });
    const saved = await press(w, bound.text, "save");
    expect(saved.status).toBe(422);
    expect(alertOf(saved.text)).toContain("'note' is a Document, whose 'object_ref' the engine alone sets");
    expect((w.me.pipelines ?? [])[0]?.["row_template"]).toEqual(template);
  });

  it("MF13: no expression: the adapter is chosen from the catalogue alone, no field takes a transform as text, a forged adapter is refused", async () => {
    const w = await make(mapper());
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    const opened = await press(w, page, "mapfield:delivered_at");
    expect(await optionsOf(opened.text, "m_adapter")).toEqual(["", ...TRANSFORMS.map((t) => t.name)]);
    // No field the person types takes a transform, an adapter, a part or a column (a suggestion's own hidden fields are checked
    // when they arrive, as any form's are).
    expect(mapOf(opened.text).replace(/<input type="hidden"[^>]*>/g, "")).not.toMatch(/<(input|textarea)\b[^>]*name="m_(adapter|transform|part|col\d)"/);
    const fields: Record<string, string> = { ...(await fieldsOf(opened.text, "mapadapter:delivered_at")), m_adapter: "eval(open('x'))" };
    const { _csrf: _ignored, ...rest } = fields;
    const forged = await w.post("/studio/pipelines", rest);
    expect(forged.status).toBe(422);
    expect(alertOf(forged.text)).toContain("That adapter is not one the Studio offers.");
  });

  it("MF14: each read refused is one sentence, with no column's name, value or count, and no stored binding drawn", async () => {
    const stored = { ...TEMPLATE, entities: [{ ...TEMPLATE.entities[0], properties: { delivery_ref: { field: "ref_column_secret" } } }, TEMPLATE.entities[1]] };
    const sentence = "The source's columns cannot be shown to you here.";
    const fails: Record<string, { status: number; body: unknown }>[] = [
      { profile: { status: 403, body: { detail: { error: "right_required", right: "edit_pipelines" } } } },
      { profile: { status: 404, body: { error: "studio_recipe_not_found" } } },
      { sample: { status: 404, body: { error: "studio_recipe_not_found" } } },
    ];
    for (const fail of fails) {
      const w = await make(mapper({ template: stored, fail }));
      const map = mapOf((await w.get(MAP_ITEM("delivery"))).text);
      expect(textOf(map)).toContain(sentence);
      // What is drawn: no column, no count, no stored binding. (The working copy the forms carry back is the person's own
      // pipeline, read as they may read it, in hidden fields.)
      const drawn = textOf(map.replace(/<input type="hidden"[^>]*>/g, ""));
      for (const name of [...COLUMNS, "ref_column_secret", "columns not mapped", "Row 1"]) expect(drawn).not.toContain(name);
      expect(map).not.toContain("<table");
    }
    // The catalogue refused: the same sentence for the field's adapters, no adapter drawn.
    const w = await make(mapper());
    w.conduit.planted.set("/v1/ingest/transforms", { status: 403, body: { detail: "Not authorised" } });
    const opened = await press(w, (await w.get(MAP_ITEM("delivery"))).text, "mapfield:delivered_at");
    expect(textOf(mapOf(opened.text))).toContain("The adapters cannot be shown to you here.");
    expect(await optionsOf(opened.text, "m_adapter")).toEqual([]);
  });

  it("MF15: a save in a composite dataset, or forged for another pipeline, is refused by the Conduit; nothing saved", async () => {
    // Through the dataset's own route no case level is asked (R102, FC14): a viewer's level is not a refusal any more.
    for (const person of [{ datasetKind: "composite" as const }]) {
      const editorView = await make(mapper());
      const page = (await editorView.get(MAP_ITEM("delivery"))).text;
      const bound = await bind(editorView, page, "delivered_at", "datetime", { m_col1: "delivered_at" });
      const w = await make(mapper({ person }));
      const { _csrf: _ignored, ...fields } = await fieldsOf(bound.text, "save");
      const res = await w.post("/studio/pipelines", fields);
      expect(res.status).not.toBe(303);
      expect((w.me.pipelines ?? [])[0]?.["row_template"]).toEqual(TEMPLATE);
    }
    const w = await make(mapper());
    const bound = await bind(w, (await w.get(MAP_ITEM("delivery"))).text, "delivered_at", "datetime", { m_col1: "delivered_at" });
    const { _csrf: _ignored, ...fields } = await fieldsOf(bound.text, "save");
    const forged = await w.post("/studio/pipelines", { ...fields, pipeline: "r-another-units-pipeline" });
    expect(forged.status).toBe(404);
    expect((w.me.pipelines ?? [])[0]?.["row_template"]).toEqual(TEMPLATE);
  });

  it("MF16b: an address naming an item the pipeline does not hold says so, and draws nothing of the columns", async () => {
    const w = await make(mapper());
    const map = mapOf((await w.get(MAP_ITEM("no_such_item"))).text);
    expect(textOf(map)).toContain("That item or link is not in the pipeline you are editing.");
    expect(map).not.toContain("<table");
  });

  it("MF16: a read that failed is an alert, never an empty list of columns", async () => {
    const w = await make(mapper({ fail: { profile: { status: 502, body: { detail: "upstream" } } } }));
    const map = mapOf((await w.get(MAP_ITEM("delivery"))).text);
    expect(map).toMatch(/role="alert"[^>]*>The source&#39;s columns could not be read just now/);
    expect(map).not.toContain("<table");
    expect(map).not.toContain("columns not mapped");
  });

  it("MF8: Preview handling asks the Conduit for this row and shows the marking in words; a looser override is its refusal at the save", async () => {
    const w = await make(mapper({ recipe: { handling: { classification: "OFFICIAL-SENSITIVE" } } }));
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    const previewed = await press(w, page, "maphandling");
    expect(previewed.status).toBe(200);
    const asked = w.conduit.calls.filter((c) => c.method === "POST" && c.path === `${RECIPE}/map/handling-preview`);
    expect(asked).toHaveLength(1);
    expect(JSON.parse(asked[0]?.body ?? "{}")).toEqual({ row_index: 0, handling_override: null, provenance_override: null });
    expect(textOf(mapOf(previewed.text))).toContain("For row 1 of the sample, this item is marked OFFICIAL-SENSITIVE, handling code H1, owned by unit-1; its provenance is asserted.");
    // An override looser than the source's, held in the template, is refused at the save in the Conduit's words.
    const loose = { ...TEMPLATE, entities: [{ ...TEMPLATE.entities[0], handling: { classification: "OFFICIAL" } }, TEMPLATE.entities[1]] };
    const v = await make(mapper({ recipe: { handling: { classification: "OFFICIAL-SENSITIVE" } }, template: TEMPLATE }));
    const fields = await fieldsOf((await v.get(MAP_ITEM("delivery"))).text, "save");
    const { _csrf: _ignored, ...rest } = fields;
    const res = await v.post("/studio/pipelines", { ...rest, template: JSON.stringify(loose) });
    expect(res.status).toBe(422);
    expect(alertOf(res.text)).toContain("handling override classification 'OFFICIAL' is less restrictive than the source's own 'OFFICIAL-SENSITIVE'");
    expect((v.me.pipelines ?? [])[0]?.["row_template"]).toEqual(TEMPLATE);
    // A preview refused is one sentence.
    const refused = await make(mapper({ fail: { handling: { status: 403, body: { detail: { error: "right_required", right: "edit_pipelines" } } } } }));
    const no = await press(refused, (await refused.get(MAP_ITEM("delivery"))).text, "maphandling");
    expect(textOf(mapOf(no.text))).toContain("The handling cannot be shown to you here.");
  });

  it("MF10: contact_number recognised as msisdn at 98% is suggested for msisdn, and bound only when that one is used; never saved unused", async () => {
    const w = await make(mapper());
    const page = (await w.get(MAP_ITEM("delivery"))).text;
    expect(textOf(mapOf(page))).toContain("Suggested: contact_number (msisdn, 98%)");
    // Nothing is bound by the suggestion: the field is not bound, the column still not mapped.
    expect(templateOf(page).entities[0]?.properties["msisdn"]).toBeUndefined();
    expect(textOf(mapOf(page))).toContain("9 columns not mapped:");
    // Saved with the suggestion unused, the template holds no binding for it.
    const unused = await press(w, page, "save");
    expect(unused.status).toBe(303);
    expect(JSON.parse(putsOf(w).at(-1)?.body ?? "{\"row_template\":{\"entities\":[{}]}}").row_template?.entities?.[0]?.properties?.["msisdn"]).toBeUndefined();
    // Used, it is bound as a binding the person chose.
    const v = await make(mapper());
    const used = await press(v, (await v.get(MAP_ITEM("delivery"))).text, "use:msisdn", {});
    expect(used.status).toBe(200);
    expect(templateOf(used.text).entities[0]?.properties["msisdn"]).toEqual({ field: "contact_number", transform: "msisdn" });
    expect(textOf(mapOf(used.text))).not.toContain("Suggested: contact_number");
    // A field the person bound to another column is not suggested one, though a column that fits is still free.
    const other = await bind(v, (await v.get(MAP_ITEM("delivery"))).text, "msisdn", "", { m_col1: "driver" });
    expect(templateOf(other.text).entities[0]?.properties["msisdn"]).toEqual({ field: "driver" });
    expect(textOf(mapOf(other.text))).not.toContain("Suggested: contact_number");
    // A column recognised at 59% is no suggestion.
    const low = { ...PROFILE, columns: PROFILE.columns.map((c) => (c.name === "contact_number" ? { ...c, pattern_matches: [{ adapter: "msisdn", match_rate: 0.59 }] } : c)) };
    const x = await make(mapper({ profile: low }));
    expect(textOf(mapOf((await x.get(MAP_ITEM("delivery"))).text))).not.toContain("Suggested: contact_number");
  });

  it("MF12: no accept all: each suggestion has its own button, and no control uses more than one", async () => {
    const w = await make(mapper());
    const map = mapOf((await w.get(MAP_ITEM("delivery"))).text);
    const suggested = [...map.matchAll(/Suggested: /g)].length;
    expect(suggested).toBeGreaterThan(1);
    expect([...map.matchAll(/>Use this suggestion</g)]).toHaveLength(suggested);
    expect(textOf(map)).not.toMatch(/accept all|use all|all suggestions/i);
    // Each suggestion's form binds one field.
    for (const form of map.match(/<form\b[\s\S]*?<\/form>/g) ?? []) {
      if (!form.includes(">Use this suggestion<")) continue;
      expect([...form.matchAll(/name="action" value="use:/g)]).toHaveLength(1);
    }
  });
});
