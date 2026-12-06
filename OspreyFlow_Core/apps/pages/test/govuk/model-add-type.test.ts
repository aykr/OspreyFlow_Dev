/**
 * Adding an entity type on the Model step (batch 1, slice 1; the design of 16 November, S9 and S11; gaps row 8; ruling R8). The
 * draft's holder is offered a form that asks for the type's name, its class (one of the five), its identifiers and its rule for when
 * two records are the same; the page adds the type to the draft's extensions, in the draft's own version, and saves the draft with
 * the version and revision the person's copy was read at. Nothing that runs changes until the draft is made live.
 *
 * Which test fails if it is broken (rule 12):
 *  - the form not offered to the draft's holder, or offered to anyone else, or without a draft     -> AT1, AT5
 *  - the type not sent in the draft's extensions, or sent in another version, or the rest dropped  -> AT2
 *  - a missing name or class sent to the Conduit, or said without the field's own message          -> AT3
 *  - a name already in the draft, or a matching field that is no identifier, sent                  -> AT4
 *  - the Conduit's refusal lost, or what was typed lost with it                                    -> AT6
 *  - the form needing a script, or the page breaking an every-page rule                            -> AT7
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import type { FakeModel } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { worldPage } from "../support/worldPage.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";

const open: World[] = [];
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PATH = `/studio/model?dataset=${DATASET}`;
const ME = "alice-1";
const REV = "rev-seed";
const BUTTON = "Add the entity type";

function ext(over: Record<string, unknown>): Record<string, unknown> {
  return { name: "Thing", kind: "entity_type", on_type: null, added_in: 1, retired_in: null, pole_class: null, identifiers: [], matching: null, value_type: null, indexed: false, ...over };
}
const BERTH = ext({ name: "Berth", pole_class: "location", identifiers: ["berth_code"] });
const VESSEL = ext({ name: "Vessel", added_in: 2, pole_class: "object", identifiers: ["imo_number"], matching: { match_on: "imo_number", on_match: "reference" } });

function draft(over: Partial<FakeModel> = {}): FakeModel {
  return {
    dataset_id: DATASET, version: 2, state: "draft", packs: {}, extensions: [BERTH, VESSEL], reference_lists: [], created_at: "2026-11-20T09:30:00Z",
    created_by: ME, made_live_at: null, made_live_by: null, reverted_from: null, revision: REV, ...over,
  };
}
const live = (): FakeModel => draft({ version: 1, state: "live", extensions: [ext({ ...BERTH })], made_live_at: "2026-11-01T10:00:00Z", made_live_by: "sys-1", revision: "rev-live" });

async function make(id = ME, d: FakeModel | null = draft()): Promise<World> {
  const w = await world(person({ id }), [], { tree: "govuk" });
  open.push(w);
  w.conduit.models.set(DATASET, { live: live(), draft: d });
  return w;
}

/** The add form: its fields by name, and the words of its submit buttons; undefined when the page has none. */
function addForm(html: string): { fields: Map<string, string[]>; buttons: string[]; hidden: Record<string, string> } | undefined {
  const doc = new JSDOM(html).window.document;
  const form = Array.from(doc.querySelectorAll("form")).find((f) => f.querySelector("input[name='action'][value='add-entity-type']"));
  if (!form) return undefined;
  const fields = new Map<string, string[]>();
  const hidden: Record<string, string> = {};
  for (const el of Array.from(form.querySelectorAll("input, select, textarea"))) {
    const name = el.getAttribute("name") ?? "";
    if (el.getAttribute("type") === "hidden") hidden[name] = el.getAttribute("value") ?? "";
    else fields.set(name, [...(fields.get(name) ?? []), el.getAttribute("value") ?? ""]);
  }
  return { fields, hidden, buttons: Array.from(form.querySelectorAll("button")).map((b) => (b.textContent ?? "").trim()) };
}

const puts = (w: World) => w.conduit.calls.filter((c) => c.method === "PUT" && c.path === `/v1/datasets/${DATASET}/model/draft`).map((c) => JSON.parse(c.body ?? "{}") as Record<string, unknown>);

const VEHICLE = { type_name: "Vehicle", pole_class: "object", identifiers: "registration, vin", match_on: "registration", on_match: "reference" };

/** The link form: its fields by name (each a radio's values, a select's options, or a text field's value). */
function linkForm(html: string): { fields: Map<string, string[]>; buttons: string[] } | undefined {
  const doc = new JSDOM(html).window.document;
  const form = Array.from(doc.querySelectorAll("form")).find((f) => f.querySelector("input[name='action'][value='add-link-type']"));
  if (!form) return undefined;
  const fields = new Map<string, string[]>();
  for (const el of Array.from(form.querySelectorAll("input:not([type='hidden']), select"))) {
    const name = el.getAttribute("name") ?? "";
    const values = el.tagName === "SELECT" ? Array.from(el.querySelectorAll("option")).map((o) => o.getAttribute("value") ?? "").filter((v) => v !== "") : [el.getAttribute("value") ?? ""];
    fields.set(name, [...(fields.get(name) ?? []), ...values]);
  }
  return { fields, buttons: Array.from(form.querySelectorAll("button")).map((b) => (b.textContent ?? "").trim()) };
}

const LINK = { link_name: "Registered to", from_type: "Vessel", to_type: "Person" };

describe("adding an entity type on the Model step (slice 1)", () => {
  it("AT1: the draft's holder is offered the form: name, the five classes as radios, identifiers and the matching rule", async () => {
    const w = await make();
    const form = addForm((await w.get(PATH)).text);
    expect(form).toBeDefined();
    expect(form?.buttons).toEqual([BUTTON]);
    expect(form?.fields.get("pole_class")).toEqual(["person", "object", "location", "event", "organisation"]);
    expect(form?.fields.get("on_match")).toEqual(["reference", "create"]);
    expect([...(form?.fields.keys() ?? [])]).toEqual(["type_name", "pole_class", "identifiers", "match_on", "on_match"]);
    expect(form?.hidden).toMatchObject({ dataset: DATASET, action: "add-entity-type", expected_version: "2", expected_revision: REV });
  });

  it("AT2: the type is added to the draft's extensions in the draft's own version, the rest of the draft kept, and the result announced", async () => {
    const w = await make();
    const res = await w.post("/studio/model", { dataset: DATASET, action: "add-entity-type", expected_version: "2", expected_revision: REV, ...VEHICLE });
    expect(res.status).toBe(200);
    const sent = puts(w);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      packs: {},
      reference_lists: [],
      expected_version: 2,
      expected_revision: REV,
      extensions: [BERTH, VESSEL, ext({ name: "Vehicle", added_in: 2, pole_class: "object", identifiers: ["registration", "vin"], matching: { match_on: "registration", on_match: "reference" } })],
    });
    expect(announced(res.text)).toContain("Vehicle is added to the draft, version 2. Nothing that runs changes until the draft is made live.");
    expect(textOf(res.text)).toContain("Vehicle");
  });

  it("AT3: a missing name or class is said in the summary and at its own field, and nothing is sent", async () => {
    const w = await make();
    const res = await w.post("/studio/model", { dataset: DATASET, action: "add-entity-type", expected_version: "2", expected_revision: REV, type_name: " ", identifiers: "", match_on: "", on_match: "reference" });
    expect(res.status).toBe(422);
    expect(puts(w)).toEqual([]);
    await checkPage({ html: res.text, url: PATH });
    const doc = new JSDOM(res.text).window.document;
    const summary = Array.from(doc.querySelectorAll(".govuk-error-summary a")).map((a) => [a.getAttribute("href"), (a.textContent ?? "").trim()]);
    expect(summary).toEqual([
      ["#type_name", "Enter the name of the entity type"],
      ["#pole_class", "Choose the class of the entity type"],
    ]);
  });

  it("AT4: a name already in the draft, or a matching field that is not one of its identifiers, is refused at its field and nothing is sent", async () => {
    const w = await make();
    const twice = await w.post("/studio/model", { dataset: DATASET, action: "add-entity-type", expected_version: "2", expected_revision: REV, ...VEHICLE, type_name: "Vessel" });
    expect(twice.status).toBe(422);
    expect(textOf(twice.text)).toContain("Vessel is already in the draft: choose another name");
    const unfindable = await w.post("/studio/model", { dataset: DATASET, action: "add-entity-type", expected_version: "2", expected_revision: REV, ...VEHICLE, match_on: "colour" });
    expect(unfindable.status).toBe(422);
    expect(textOf(unfindable.text)).toContain("A record can only be found by one of its identifiers: name one of registration, vin, or leave this empty");
    expect(puts(w)).toEqual([]);
  });

  it("AT5: no form for a person who does not hold the draft, nor when there is no draft", async () => {
    const other = await make("bob-2");
    expect(addForm((await other.get(PATH)).text)).toBeUndefined();
    const none = await make(ME, null);
    expect(addForm((await none.get(PATH)).text)).toBeUndefined();
  });

  it("AT6: the Conduit's refusal is said in its words, and what was typed stays in the form", async () => {
    const w = await make();
    w.conduit.nextModelRefusal = "Vehicle is a POLE core type: the core is always on and cannot be extended, removed or renamed";
    const res = await w.post("/studio/model", { dataset: DATASET, action: "add-entity-type", expected_version: "2", expected_revision: REV, ...VEHICLE });
    expect(res.status).toBe(409);

    expect(textOf(res.text)).toContain("Vehicle is a POLE core type");
    const doc = new JSDOM(res.text).window.document;
    expect(doc.querySelector<HTMLInputElement>("input[name='type_name']")?.getAttribute("value")).toBe("Vehicle");
    expect(doc.querySelector<HTMLInputElement>("input[name='identifiers']")?.getAttribute("value")).toBe("registration, vin");
    expect(doc.querySelector<HTMLInputElement>("input[name='pole_class'][value='object']")?.hasAttribute("checked")).toBe(true);
  });

  it("AT7: with scripts off the form is filled and sent as served, and the page keeps every every-page rule", async () => {
    const w = await make();
    const page = await worldPage(w, PATH);
    await checkPage(page);
    const after = await submit(page, { button: BUTTON }, VEHICLE);
    expect(after.status).toBe(200);
    expect(puts(w)).toHaveLength(1);
    expect(announced(after.html)).toContain("Vehicle is added to the draft");
  });
});

describe("adding a link type on the Model step (slice 1; ruling R9: its name and its two ends)", () => {
  it("AT8: the draft's holder is offered the link form: a name, and the entity type it goes from and to, chosen from the model's and the draft's", async () => {
    const w = await make();
    const form = linkForm((await w.get(PATH)).text);
    expect(form?.buttons).toEqual(["Add the link type"]);
    // The deployment's entity types (the fake's: Person, Vehicle, Location) and the draft's own (Berth, Vessel), in name order.
    const ends = ["Berth", "Location", "Person", "Vehicle", "Vessel"];
    expect(form?.fields.get("from_type")).toEqual(ends);
    expect(form?.fields.get("to_type")).toEqual(ends);
    expect([...(form?.fields.keys() ?? [])]).toEqual(["link_name", "from_type", "to_type"]);
  });

  it("AT9: the link type is added with its ends, named as the store keeps a link (REGISTERED_TO), and the result announced", async () => {
    const w = await make();
    const res = await w.post("/studio/model", { dataset: DATASET, action: "add-link-type", expected_version: "2", expected_revision: REV, ...LINK });
    expect(res.status).toBe(200);
    const sent = puts(w);
    expect(sent).toHaveLength(1);
    expect((sent[0]?.["extensions"] as unknown[]).at(-1)).toEqual(
      ext({ name: "REGISTERED_TO", kind: "link_type", added_in: 2, from_type: "Vessel", to_type: "Person" }),
    );
    expect(announced(res.text)).toContain("REGISTERED_TO, from Vessel to Person, is added to the draft, version 2.");
  });

  it("AT10: a missing name or end is said at its own field and in the summary, and nothing is sent", async () => {
    const w = await make();
    const res = await w.post("/studio/model", { dataset: DATASET, action: "add-link-type", expected_version: "2", expected_revision: REV, link_name: "", from_type: "", to_type: "" });
    expect(res.status).toBe(422);
    expect(puts(w)).toEqual([]);
    await checkPage({ html: res.text, url: PATH });
    const summary = Array.from(new JSDOM(res.text).window.document.querySelectorAll(".govuk-error-summary a")).map((a) => [a.getAttribute("href"), (a.textContent ?? "").trim()]);
    expect(summary).toEqual([
      ["#link_name", "Enter the name of the link type"],
      ["#from_type", "Choose the entity type the link goes from"],
      ["#to_type", "Choose the entity type the link goes to"],
    ]);
  });

  it("AT11: an end the store does not know is refused in the store's words, and what was typed is kept", async () => {
    const w = await make();
    const res = await w.post("/studio/model", { dataset: DATASET, action: "add-link-type", expected_version: "2", expected_revision: REV, ...LINK, to_type: "Quay" });
    expect(res.status).toBe(409);
    expect(textOf(res.text)).toContain("REGISTERED_TO goes to Quay, which is no entity type in the core, the packs or this draft");
    expect(new JSDOM(res.text).window.document.querySelector<HTMLInputElement>("input[name='link_name']")?.getAttribute("value")).toBe("Registered to");
  });

  it("AT12: with scripts off the link form is sent as served, and a name already in the draft is refused at its field", async () => {
    const w = await make();
    const page = await worldPage(w, PATH);
    const after = await submit(page, { button: "Add the link type" }, LINK);
    expect(after.status).toBe(200);
    expect(puts(w)).toHaveLength(1);
    const twice = await w.post("/studio/model", { dataset: DATASET, action: "add-link-type", expected_version: "2", expected_revision: String(w.conduit.models.get(DATASET)?.draft?.revision), ...LINK });
    expect(twice.status).toBe(422);
    expect(textOf(twice.text)).toContain("REGISTERED_TO is already in the draft: choose another name");
  });
});
