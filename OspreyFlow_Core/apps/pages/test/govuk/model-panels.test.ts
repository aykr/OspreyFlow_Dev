/**
 * The Model step as one view in three panels (batch 1, slice 15; the design of 16 November, §5.1 and M1; gaps rows 6, 10 and 13):
 * the starting point (the core, always on, and the packs as tick boxes), the entity and link types listed under the class each sits
 * in, with what is new in the draft marked in words, and the reference lists; See the impact and Make live, the versions and Show
 * YAML reached from it.
 *
 * Which test fails if it is broken (rule 12):
 *  - the three panels missing, out of order, or not each a labelled region                                         -> MP1
 *  - the core shown as a choice, a pinned pack not ticked, or the version it is pinned at not said                 -> MP2
 *  - a tick not keeping a pinned pack's version, a new pack pinned at anything but the deployment's own version,
 *    or the save dropping the draft's own types and lists or its version and revision                              -> MP3
 *  - a pack the deployment does not carry pinned on a guess                                                        -> MP4
 *  - a type under the wrong class, a pack's type shown when the pack is not in the model, "new in draft" only by
 *    colour or on a type already live                                                                              -> MP5
 *  - a types read that failed drawn as an empty model                                                              -> MP6
 *  - the reference lists not named, or their page not linked                                                       -> MP7
 *  - someone not the draft's holder offered the tick boxes                                                         -> MP8
 *  - See the impact and Make live or the versions not reached from the view                                        -> MP9
 *  - the form needing a script, or an every-page rule broken                                                       -> MP10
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

function ext(over: Record<string, unknown>): Record<string, unknown> {
  return { name: "Thing", kind: "entity_type", on_type: null, added_in: 1, retired_in: null, pole_class: null, identifiers: [], matching: null, value_type: null, indexed: false, ...over };
}
const BERTH = ext({ name: "Berth", pole_class: "location", identifiers: ["berth_code"] });
const VESSEL = ext({ name: "Vessel", added_in: 2, pole_class: "object", identifiers: ["imo_number"] });
const MOORED = ext({ name: "MOORED_AT", kind: "link_type", added_in: 2, from_type: "Vessel", to_type: "Berth" });

/** The deployment's ontology: the core's types, a NIEM type and a FIBO type, each pack at its own version. */
const ONTOLOGY = {
  version: 4,
  entity_types: [
    { name: "Person", pole_class: "person", channel: "indigo", shape: "circle", identifiers: [], properties: [] },
    { name: "Vehicle", pole_class: "object", channel: "jade", shape: "triangle", identifiers: [], properties: [] },
    { name: "Location", pole_class: "location", channel: "ochre", shape: "pin", identifiers: [], properties: [] },
    { name: "Incident", pole_class: "event", channel: "plum", shape: "square", identifiers: [], properties: [] },
    { name: "Offence", pole_class: "event", channel: "plum", shape: "square", identifiers: [], properties: [] },
    { name: "Account", pole_class: "object", channel: "jade", shape: "triangle", identifiers: [], properties: [] },
  ],
  edge_types: [
    { name: "VISITED", from: ["Person"], to: ["Location"], directed: true, temporal: false, system: false, basis: "direct" },
    { name: "CHARGED_WITH", from: ["Person"], to: ["Offence"], directed: true, temporal: false, system: false, basis: "direct" },
    { name: "SAME_AS", from: ["Person"], to: ["Person"], directed: false, temporal: false, system: true, basis: "probabilistic" },
  ],
  packs: { niem: 3, fibo: 2 },
  type_packs: { Offence: "niem", CHARGED_WITH: "niem", Account: "fibo" },
};

function draft(over: Partial<FakeModel> = {}): FakeModel {
  return {
    dataset_id: DATASET, version: 2, state: "draft", packs: { niem: 1 }, extensions: [BERTH, VESSEL, MOORED], reference_lists: ["Watched berths"], created_at: "2026-11-20T09:30:00Z",
    created_by: ME, made_live_at: null, made_live_by: null, reverted_from: null, revision: REV, ...over,
  };
}
const live = (): FakeModel => draft({ version: 1, state: "live", packs: { niem: 1 }, extensions: [ext({ ...BERTH })], reference_lists: [], made_live_at: "2026-11-01T10:00:00Z", made_live_by: "sys-1", revision: "rev-live" });

async function make(id = ME, d: FakeModel | null = draft(), ontology: unknown = ONTOLOGY): Promise<World> {
  const w = await world(person({ id }), [], { tree: "govuk" });
  open.push(w);
  w.conduit.models.set(DATASET, { live: live(), draft: d });
  if (ontology === "fails") w.conduit.planted.set("/v1/ontology", { status: 500, body: { detail: "boom" } });
  else w.conduit.planted.set("/v1/ontology", { status: 200, body: ontology });
  return w;
}

const doc = (html: string): Document => new JSDOM(html).window.document;
const region = (html: string, name: string): Element | undefined =>
  Array.from(doc(html).querySelectorAll("section[aria-labelledby]")).find((s) => textOf(s.ownerDocument.getElementById(s.getAttribute("aria-labelledby") ?? "")?.innerHTML ?? "") === name);
const puts = (w: World) => w.conduit.calls.filter((c) => c.method === "PUT" && c.path === `/v1/datasets/${DATASET}/model/draft`);

describe("the Model step as one view in three panels (batch 1, slice 15; the design's §5.1 and M1)", () => {
  it("MP1: three panels, each a region named by its heading, in the order starting point, types, reference lists", async () => {
    const w = await make();
    const html = (await w.get(PATH)).text;
    const panels = doc(html).querySelector(".studio-model-panels");
    expect(panels).not.toBeNull();
    const names = Array.from(panels?.querySelectorAll(":scope > section") ?? []).map((s) => textOf(s.querySelector("h3")?.innerHTML ?? ""));
    expect(names).toEqual(["Starting point", "Entity and link types", "Reference lists"]);
    for (const name of names) expect(region(html, name)).toBeDefined();
  });

  it("MP2: the core is said always on, never a choice; each pack a tick box, the draft's pinned pack ticked and its version said", async () => {
    const w = await make();
    const start = region((await w.get(PATH)).text, "Starting point");
    expect(textOf(start?.innerHTML ?? "")).toContain("The core model, always on");
    const boxes = Array.from(start?.querySelectorAll<HTMLInputElement>("input[type='checkbox'][name='packs']") ?? []);
    expect(boxes.map((b) => [b.value, b.checked])).toEqual([["fibo", false], ["niem", true], ["stix", false]]);
    const niem = boxes.find((b) => b.value === "niem");
    const hint = start?.querySelector(`#${niem?.getAttribute("aria-describedby")?.split(" ")[0] ?? "none"}`);
    expect(textOf(hint?.innerHTML ?? "")).toBe("Pinned at version 1");
    expect(start?.querySelector("button")?.textContent?.trim()).toBe("Save the starting point");
  });

  it("MP3: ticking FIBO pins it at the deployment's own version and keeps NIEM's pin; the draft's own types, lists, version and revision are sent as they are", async () => {
    const w = await make();
    const res = await w.post("/studio/model", { dataset: DATASET, action: "save-starting-point", packs: "fibo", expected_version: "2", expected_revision: REV });
    expect(res.status).toBe(200);
    // Only FIBO was ticked in that post: NIEM is left out.
    expect(puts(w).map((c) => JSON.parse(c.body))).toEqual([{ packs: { fibo: 2 }, extensions: [BERTH, VESSEL, MOORED], reference_lists: ["Watched berths"], expected_version: 2, expected_revision: REV }]);
    const w2 = await make();
    const page = await worldPage(w2, PATH);
    const after = await submit(page, { button: "Save the starting point" }, { packs: ["niem", "fibo"] });
    expect(after.status).toBe(200);
    expect(JSON.parse(puts(w2)[0]?.body ?? "{}").packs).toEqual({ niem: 1, fibo: 2 });
    expect(announced(after.html)).toContain("Draft saved as version 2");
  });

  it("MP4: a pack the deployment does not carry is said, and nothing is sent", async () => {
    const w = await make();
    const res = await w.post("/studio/model", { dataset: DATASET, action: "save-starting-point", packs: "stix", expected_version: "2", expected_revision: REV });
    expect(res.status).toBe(422);
    expect(puts(w)).toHaveLength(0);
    expect(textOf(res.text)).toContain("This deployment does not carry the Cyber threat analytics (STIX 2.1) pack, so it cannot be added to the starting point.");
    // The ontology unread: no pack is pinned on a guess either.
    const unread = await make(ME, draft(), "fails");
    const r2 = await unread.post("/studio/model", { dataset: DATASET, action: "save-starting-point", packs: "fibo", expected_version: "2", expected_revision: REV });
    expect(r2.status).toBe(502);
    expect(puts(unread)).toHaveLength(0);
  });

  it("MP5: types under their class; a pack's types only when the pack is in the model; the draft's own new types marked in words", async () => {
    const w = await make();
    const types = region((await w.get(PATH)).text, "Entity and link types");
    const columns = Object.fromEntries(
      Array.from(types?.querySelectorAll(".studio-model-class") ?? []).map((c) => [textOf(c.querySelector("h4")?.innerHTML ?? ""), Array.from(c.querySelectorAll("li")).map((li) => textOf(li.innerHTML))]),
    );
    expect(columns).toEqual({
      Person: ["Person"],
      Object: ["Vehicle", "Vessel (new in draft)"],
      Location: ["Berth", "Location"],
      Event: ["Incident", "Offence"],
      Organisation: [],
    });
    // FIBO's Account is not drawn: FIBO is not in the draft. NIEM's link type is; SAME_AS, a system link, is not.
    expect(textOf(types?.innerHTML ?? "")).not.toContain("Account");
    expect(Array.from(types?.querySelectorAll(".studio-model-links li") ?? []).map((li) => textOf(li.innerHTML))).toEqual(["CHARGED_WITH", "MOORED_AT (new in draft)", "VISITED"]);
    // With no draft, the live version's types, none new.
    const noDraft = await make(ME, null);
    const liveTypes = region((await noDraft.get(PATH)).text, "Entity and link types");
    expect(textOf(liveTypes?.innerHTML ?? "")).not.toContain("new in draft");
    expect(textOf(liveTypes?.innerHTML ?? "")).toContain("Berth");
  });

  it("MP6: an ontology read that failed is said in the types panel, never drawn as no types", async () => {
    const w = await make(ME, draft(), "fails");
    const types = region((await w.get(PATH)).text, "Entity and link types");
    expect(textOf(types?.innerHTML ?? "")).toContain("The types could not be read. Try again in a few minutes.");
    expect(types?.querySelectorAll(".studio-model-class")).toHaveLength(0);
  });

  it("MP7: the reference lists are named, and their page is linked", async () => {
    const w = await make();
    const lists = region((await w.get(PATH)).text, "Reference lists");
    expect(Array.from(lists?.querySelectorAll("li") ?? []).map((li) => textOf(li.innerHTML))).toEqual(["Watched berths"]);
    expect(lists?.querySelector("a")?.getAttribute("href")).toBe(`/studio/model?dataset=${DATASET}&view=lists`);
    const none = await make(ME, draft({ reference_lists: [] }));
    expect(textOf(region((await none.get(PATH)).text, "Reference lists")?.innerHTML ?? "")).toContain("This model has no reference lists yet.");
  });

  it("MP8: someone not the draft's holder sees the starting point in words, with no tick box", async () => {
    const w = await make("bob-2");
    const start = region((await w.get(PATH)).text, "Starting point");
    expect(start?.querySelectorAll("input[type='checkbox']")).toHaveLength(0);
    expect(Array.from(start?.querySelectorAll("li") ?? []).map((li) => textOf(li.innerHTML))).toEqual(["The core model, always on", "Crime case analysis (NIEM), version 1"]);
  });

  it("MP9: See the impact and Make live, and the versions, are reached from the view", async () => {
    const w = await make();
    const html = (await w.get(PATH)).text;
    const actions = doc(html).querySelector(".studio-model-actions");
    expect(Array.from(actions?.querySelectorAll("a") ?? []).map((a) => [textOf(a.innerHTML), a.getAttribute("href")])).toEqual([
      ["See the impact and make it live", `/studio/model?dataset=${DATASET}&view=make-live`],
      ["Versions, newest first", `/studio/model?dataset=${DATASET}&view=versions`],
    ]);
  });

  it("MP10: the view keeps every every-page rule", async () => {
    const w = await make();
    await checkPage(await worldPage(w, PATH));
    const other = await make("bob-2");
    await checkPage(await worldPage(other, PATH));
  });
});
