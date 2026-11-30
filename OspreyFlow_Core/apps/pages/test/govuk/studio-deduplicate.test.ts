/**
 * The deduplication key on Connect's form, on the GOV.UK tree (slice IS5f3; ADR-127 decision 5; FUNCTIONS row `studio-connect`, page
 * `/studio/connect`; scenario CN, rows CN23 to CN32, written from `apps/workspace/src/ingest/DeduplicateControl.tsx`).
 * `tests/glass_trees/test_govuk_studio_connect_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a key's body not React's bindings (a transform sent as ""); the page's copies drifting -> CN23
 *  - a key left untouched sent, clearing or replacing it                                       -> CN24
 *  - Clear the key not sending an empty key                                                    -> CN25
 *  - a binding the control does not author dropped or changed on save                         -> CN26
 *  - a refusal of the key not said on the form, or the rows lost                               -> CN27
 *  - the transforms read on a refused page; the fieldset offered without the right             -> CN28
 *  - the fieldset dropped when the transforms cannot be read                                   -> CN29
 *  - the row's route not the page's own path                                                   -> CN32
 */
import { readFileSync } from "node:fs";

import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { cleanBinding, describeBinding, oneColumnTransforms, singleColumn } from "../../server/views/dedupWords.js";
import { ALL_RIGHTS, CASE_ID, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { TRANSFORMS, connectWorldOf, draft, seedConnect } from "./connectConduit.js";

interface ReactDedup {
  cleanBinding(b: Record<string, unknown>): Record<string, unknown>;
  singleColumn(b: Record<string, unknown>): string | null;
  describeBinding(b: Record<string, unknown>): string;
  oneColumnTransforms(t: unknown[]): { value: string; label: string }[];
}
const REACT_DEDUP = new URL("../../../workspace/src/ingest/DeduplicateControl.tsx", import.meta.url).href;
let react: ReactDedup;
beforeAll(async () => {
  react = (await import(/* @vite-ignore */ REACT_DEDUP)) as ReactDedup;
});

const CONNECT = `/studio/connect?case=${CASE_ID}&pipeline=rcp-calls`;
const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, stored: Record<string, unknown> = draft()): Promise<World> {
  const w = await world(person({ rights: [...ALL_RIGHTS], ...over }), [], { tree: "govuk" });
  seedConnect(w.me, { files: [{ name: "calls_2026.csv", source_location: "ingest/calls_2026.csv", size_bytes: 2048 }], drafts: { "rcp-calls": stored }, columns: ["msisdn", "call_start", "duration_s"] });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const patches = (w: World) => w.conduit.calls.filter((c) => c.method === "PATCH").map((c) => JSON.parse(c.body) as Record<string, unknown>);
const FORM = {
  pipeline: "rcp-calls",
  label: "Carrier A calls",
  connector_profile: "comms-cdr-ipdr",
  source_kind: "file",
  source_file: "ingest/calls_2026.csv",
  classification: "OFFICIAL",
  legal_basis: "Synthetic test basis",
};
const post = (w: World, fields: Record<string, string>, csrf?: string | false) => w.post("/studio/connect", { case: CASE_ID, ...FORM, ...fields }, csrf);

describe("The deduplication key on Connect's form (Scenario CN)", () => {
  it("CN23: a key of two columns, one through a transform, is saved as React's bindings; the page's copies are React's", async () => {
    const bindings = [{ field: "a" }, { field: "b", transform: "uk_phone", literal: null }, { fields: ["x", "y"], transform: "bng" }, { literal: 7 }, { field: "m", map: { a: "b" } }];
    for (const b of bindings) {
      expect(cleanBinding(b)).toEqual(react.cleanBinding(b));
      expect(singleColumn(b)).toEqual(react.singleColumn(b));
      expect(describeBinding(b)).toEqual(react.describeBinding(b));
    }
    expect(oneColumnTransforms(TRANSFORMS)).toEqual(react.oneColumnTransforms(TRANSFORMS));
    const w = await make();
    const form = placeOf((await w.get(CONNECT)).text);
    expect(form).toContain("Skip rows this case has already loaded");
    expect([...form.matchAll(/name="key_0_transform">([\s\S]*?)<\/select>/g)][0]?.[1]).toContain('<option value="person_name(part=family)">person_name — family</option>');
    const res = await post(w, { op: "save", key_0_field: "msisdn", key_0_transform: "", key_1_field: "call_start", key_1_transform: "uk_datetime" });
    expect(res.status).toBe(303);
    expect(patches(w)[0]?.["deduplicate"]).toEqual({ key: [{ field: "msisdn" }, { field: "call_start", transform: "uk_datetime" }] });
  });

  it("CN24: a save with the key untouched sends no deduplicate, so the draft's own is kept", async () => {
    const w = await make({}, draft({ deduplicate: { key: [{ field: "msisdn" }] } }));
    const form = placeOf((await w.get(CONNECT)).text);
    expect(form).toMatch(/name="key_0_field" type="text" spellcheck="false" value="msisdn"/);
    await post(w, { op: "save", key_0_field: "msisdn", key_0_transform: "", legal_basis: "A new synthetic basis" });
    expect(patches(w)[0]).not.toHaveProperty("deduplicate");
    // A new draft with no key sends none either.
    const fresh = await make();
    await fresh.post("/studio/connect", { case: CASE_ID, ...FORM, pipeline: "", op: "save", key_0_field: "", key_0_transform: "" });
    expect(JSON.parse(fresh.conduit.calls.find((c) => c.method === "POST" && c.path.endsWith("/ingest/recipes"))?.body ?? "{}")).not.toHaveProperty("deduplicate");
  });

  it("CN25: Clear the key draws no key column and sends nothing; the save then sends an empty key", async () => {
    const w = await make({}, draft({ deduplicate: { key: [{ field: "msisdn" }] } }));
    const cleared = await post(w, { op: "clear-key", key_0_field: "msisdn", key_0_transform: "" });
    expect(cleared.status).toBe(200);
    expect(placeOf(cleared.text)).toMatch(/name="key_0_field" type="text" spellcheck="false" value=""/);
    expect(patches(w)).toHaveLength(0);
    await post(w, { op: "save", key_0_field: "", key_0_transform: "" });
    expect(patches(w)[0]?.["deduplicate"]).toEqual({ key: [] });
    // Add key column draws one more row, keeps the first, and sends nothing.
    const added = await post(w, { op: "add-key", key_0_field: "msisdn", key_0_transform: "" });
    expect(placeOf(added.text)).toMatch(/name="key_1_field" type="text" spellcheck="false" value=""/);
    expect(placeOf(added.text)).toMatch(/name="key_0_field" type="text" spellcheck="false" value="msisdn"/);
    expect(patches(w)).toHaveLength(1);
  });

  it("CN26: a several-column binding on the draft is shown in React's words and sent back unchanged", async () => {
    const kept = { fields: ["easting", "northing"], transform: "bng" };
    const w = await make({}, draft({ deduplicate: { key: [{ field: "msisdn" }, kept] } }));
    const form = placeOf((await w.get(CONNECT)).text);
    expect(textOf(form)).toContain("easting + northing (bng) (kept as it is: its columns are Map's to change)");
    const hidden = /name="key_1_kept" value="([^"]*)"/.exec(form)?.[1]?.replace(/&quot;/g, '"') ?? "";
    await post(w, { op: "save", key_0_field: "msisdn", key_0_transform: "uk_phone", key_1_kept: hidden });
    expect(patches(w)[0]?.["deduplicate"]).toEqual({ key: [{ field: "msisdn", transform: "uk_phone" }, kept] });
  });

  it("CN27: a column the source does not have is the route's words on the form, the rows kept", async () => {
    const w = await make();
    const res = await post(w, { op: "save", key_0_field: "msisdnx", key_0_transform: "" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe("deduplicate key 1 names 'msisdnx', which is not a column of the source");
    expect(res.text).toMatch(/name="key_0_field" type="text" spellcheck="false" value="msisdnx"/);
    // A column named twice is said in React's words, and nothing is sent.
    const twice = await post(w, { op: "save", key_0_field: "msisdn", key_0_transform: "", key_1_field: "msisdn", key_1_transform: "" });
    expect([twice.status, summaryOf(twice.text)]).toEqual([400, "msisdn is already in the key"]);
    expect(patches(w)).toHaveLength(1);
  });

  it("CN28: without the right to edit pipelines the fieldset is disabled with the reason; a forged save is refused and said; another unit's draft and none alike", async () => {
    const noEdit = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    const res = await noEdit.get(CONNECT);
    // The draft's own read needs the right, so the page is the one sentence, and no transform of the catalogue is drawn.
    expect(textOf(placeOf(res.text))).toBe("Connect is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    expect(res.text).not.toContain("person_name");
    const fresh = placeOf((await noEdit.get(`/studio/connect?case=${CASE_ID}`)).text);
    expect(fresh).toMatch(/<fieldset class="govuk-fieldset" aria-describedby="connect-key-hint" disabled>/);
    const forged = await post(noEdit, { op: "save", key_0_field: "msisdn", key_0_transform: "" });
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe("Saving the draft is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    const w = await make();
    connectWorldOf(w.me).drafts["rcp-other"] = draft({ recipe_id: "rcp-other", owning_unit: "unit-9" });
    const other = await post(w, { op: "save", pipeline: "rcp-other", key_0_field: "msisdn", key_0_transform: "" });
    const none = await post(w, { op: "save", pipeline: "rcp-none", key_0_field: "msisdn", key_0_transform: "" });
    expect([other.status, placeOf(other.text)]).toEqual([none.status, placeOf(none.text)]);
  });

  it("CN29: the transforms unreadable, the key is still offered without them, and said", async () => {
    const w = await make();
    w.conduit.failing.add("/v1/ingest/transforms");
    const form = placeOf((await w.get(CONNECT)).text);
    expect(form).toContain("Skip rows this case has already loaded");
    expect(textOf(form)).toContain("The transforms could not be read just now, so a key column is offered without one.");
    expect([...form.matchAll(/name="key_0_transform">([\s\S]*?)<\/select>/g)][0]?.[1]).toBe('<option value="">No transform</option>');
  });

  it("CN29: a stored transform the page cannot offer (the transforms unreadable, or not a one-column one) is kept on an untouched save", async () => {
    // Catch-up, 29 November 2026: the select drew no option for the stored transform, so the browser posted "" (its first option)
    // and an untouched save changed the key to a bare column. The post below is what a browser sends from the drawn form.
    const browserPost = (form: string): Record<string, string> => {
      const select = /name="key_0_transform">([\s\S]*?)<\/select>/.exec(form)?.[1] ?? "";
      const chosen = /<option value="([^"]*)" selected>/.exec(select)?.[1] ?? /<option value="([^"]*)"/.exec(select)?.[1] ?? "";
      return { op: "save", key_0_field: /name="key_0_field" type="text" spellcheck="false" value="([^"]*)"/.exec(form)?.[1] ?? "", key_0_transform: chosen };
    };
    for (const [stored, unreadable] of [["uk_phone", true], ["not_offered_here", false]] as const) {
      const w = await make({}, draft({ deduplicate: { key: [{ field: "msisdn", transform: stored }] } }));
      if (unreadable) w.conduit.failing.add("/v1/ingest/transforms");
      const form = placeOf((await w.get(CONNECT)).text);
      await post(w, browserPost(form));
      expect(patches(w)).toHaveLength(1);
      expect(patches(w)[0]?.["deduplicate"]).toBeUndefined();
    }
  });

  it("CN32: the row's route is the page's own path, listed once on the GOV.UK tree", async () => {
    const functions = readFileSync(new URL("../../FUNCTIONS.yaml", import.meta.url), "utf8");
    const row = /- id: studio-connect\n([\s\S]*?)\n {2}(?:- id: |# )/.exec(functions)?.[1] ?? "";
    expect(/\n {4}route: "([^"]*)"/.exec(row)?.[1]).toBe("/studio/connect");
    const routes = readFileSync(new URL("../../tree-govuk/routes.yaml", import.meta.url), "utf8");
    expect(routes.split("\n").filter((line) => line.trim() === "- /studio/connect")).toHaveLength(1);
  });
});
