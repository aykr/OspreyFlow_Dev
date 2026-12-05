/**
 * Show YAML on the Model step (batch 1, slice 6; the design of 16 November, S9; gaps row 12): the draft and the live version each
 * offer their domain model as YAML, read-only, folded away until opened (a details element: no script). Drawn from the model the page
 * already reads (`GET /v1/datasets/{id}/model`): no read of its own, and no Conduit route for it.
 *
 * Which test fails if it is broken (rule 12):
 *  - the YAML missing, or not the version's own packs and types                                   -> MY1
 *  - the YAML editable, or sent anywhere                                                          -> MY2
 *  - a read made for it, or a value that breaks out of its quotes                                 -> MY3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import type { FakeModel } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, person, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { checkPage } from "../kit/pageRules.js";
import { worldPage } from "../support/worldPage.js";

const open: World[] = [];
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PATH = `/studio/model?dataset=${DATASET}`;
const ext = (over: Record<string, unknown>) => ({ name: "Thing", kind: "entity_type", on_type: null, added_in: 1, retired_in: null, pole_class: null, identifiers: [], matching: null, value_type: null, indexed: false, ...over });
const model = (over: Partial<FakeModel>): FakeModel => ({
  dataset_id: DATASET, version: 2, state: "draft", packs: { niem: 3 }, extensions: [], reference_lists: [], created_at: "2026-11-20T09:30:00Z",
  created_by: "alice-1", made_live_at: null, made_live_by: null, reverted_from: null, revision: "rev-1", ...over,
});

async function make(draftExt: Record<string, unknown>[]): Promise<World> {
  const w = await world(person({ id: "alice-1" }), [], { tree: "govuk" });
  open.push(w);
  w.conduit.models.set(DATASET, {
    live: model({ version: 1, state: "live", packs: {}, extensions: [ext({ name: "Berth", pole_class: "location", identifiers: ["berth_code"] })], revision: "rev-live" }),
    draft: model({ extensions: draftExt }),
  });
  return w;
}

const yamlOf = (html: string, section: "draft" | "live"): string => {
  const doc = new JSDOM(html).window.document;
  const part = doc.querySelector(`section[aria-labelledby='${section}-heading']`);
  const details = Array.from(part?.querySelectorAll("details") ?? []).find((d) => (d.querySelector("summary")?.textContent ?? "").trim() === "Show YAML");
  return details?.querySelector("pre[data-raw]")?.textContent ?? "";
};

describe("Show YAML on the Model step (slice 6)", () => {
  it("MY1: the draft and the live version each show their own domain model as YAML", async () => {
    const w = await make([ext({ name: "Vessel", added_in: 2, pole_class: "object", identifiers: ["imo_number"], matching: { match_on: "imo_number", on_match: "reference" } })]);
    const html = (await w.get(PATH)).text;
    expect(yamlOf(html, "draft")).toBe(
      [
        "version: 2",
        "state: draft",
        "packs:",
        "  niem: 3",
        "extensions:",
        '  - name: "Vessel"',
        "    kind: entity_type",
        "    added_in: 2",
        "    pole_class: object",
        '    identifiers: ["imo_number"]',
        '    matching: { match_on: "imo_number", on_match: reference }',
        "reference_lists: []",
      ].join("\n"),
    );
    expect(yamlOf(html, "live")).toContain('  - name: "Berth"');
    expect(yamlOf(html, "live")).toContain("packs: {}");
  });

  it("MY2: the YAML is read-only: no field holds it and no form sends it; the page keeps every rule", async () => {
    const w = await make([]);
    const page = await worldPage(w, PATH);
    const doc = new JSDOM(page.html).window.document;
    for (const pre of Array.from(doc.querySelectorAll("pre[data-raw]"))) expect(pre.closest("form")).toBeNull();
    expect(doc.querySelectorAll("textarea")).toHaveLength(0);
    await checkPage(page);
  });

  it("MY3: no read of its own, and a name's quotes cannot be broken out of", async () => {
    const w = await make([ext({ name: 'Odd"\nname: injected', added_in: 2, pole_class: "object" })]);
    await w.get(PATH);
    const reads = w.conduit.calls.map((c) => c.path).filter((p) => p.includes("/model"));
    expect(reads).toEqual([`/v1/datasets/${DATASET}/model`]);
    const yaml = yamlOf((await w.get(PATH)).text, "draft");
    expect(yaml).toContain('  - name: "Odd\\"\\nname: injected"');
    expect(yaml.split("\n").filter((l) => l.startsWith("name:"))).toEqual([]);
  });
});
