/**
 * R125's last leaf, **Who can work on this dataset** (the prototype's `loaddata`, its `rights` screen: the record pattern, read-only,
 * "Access is by unit and role, never one person at a time"), a view of Load data's own page (`/studio?dataset=…&view=access`), the leaf
 * of a group of its own, "This dataset". It reads `GET /v1/datasets/{id}/access` as the person.
 *
 * Which test fails if it is broken (rule 12):
 *  - the unit, or a kind of work, left out; a role's work not the Conduit's                                    -> DA1
 *  - a person named, or a count of people                                                                         -> DA1
 *  - anything of the dataset shown to a reader without Edit pipelines (a Reports viewer) or of another unit   -> DA2 (rule 4)
 *  - the leaf missing from This dataset, or not marked open on its page                                          -> DA4
 * The fake Conduit refuses as the route does, in its order (`../support/fakeConduit.ts`, rule 15).
 */
import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const open: World[] = [];
async function make(me = person({ rights: [...ALL_RIGHTS] })): Promise<World> {
  const w = await world(me, [], { tree: "govuk" });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PAGE = `/studio?dataset=${DATASET}&view=access`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
function recordOf(html: string): [string, string][] {
  const list = /<dl[^>]*id="dataset-access"[^>]*>([\s\S]*?)<\/dl>/.exec(html)?.[1] ?? "";
  return [...list.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [textOf(m[1] as string), textOf(m[2] as string)]);
}

describe("Who can work on this dataset (R125)", () => {
  it("DA1: the unit, then each kind of work and the roles that do it, by unit and role, never a person", async () => {
    const w = await make();
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    // The page's own name is its heading, the frame's (SF14), said once.
    expect(res.text).toMatch(/<h1[^>]*>\s*Who can work on this dataset\s*<\/h1>/);
    expect(res.text.match(/>\s*Who can work on this dataset\s*</g)).toHaveLength(1);
    expect(textOf(place)).toContain("Access is by unit and role, never one person at a time.");
    expect(recordOf(place)).toEqual([
      ["Unit", "unit-1"],
      ["Load and change it", "Every Data engineer in the unit"],
      ["Work cases on it", "Every Analyst or Data engineer in the unit"],
      ["Read its reports", "Every Analyst, Data engineer or Reports viewer in the unit"],
    ]);
    expect(textOf(place)).toContain("A role an administrator has made may open it too");
    // Never a person or a count of people.
    expect(textOf(place)).not.toMatch(/\d+ (people|person)/);
    expect(w.conduit.calls.filter((c) => c.path === `/v1/datasets/${DATASET}/access`)).toHaveLength(1);
  });

  it("DA2 (rule 4): a Reports viewer, a reader without Edit pipelines and one whose dataset it is not: one sentence, nothing of the dataset", async () => {
    const REPORTS_VIEWER = ["read_alert_queue", "read_cases", "read_data_feeds", "read_report_feed", "read_reports"];
    const readers = [
      await make(person({ rights: REPORTS_VIEWER, roles: ["reports_viewer"] })),
      await make(person({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") })),
      await make(person({ rights: [...ALL_RIGHTS], datasetsDenied: [DATASET] })),
    ];
    for (const w of readers) {
      const res = await w.get(PAGE);
      expect([403, 404]).toContain(res.status);
      const place = placeOf(res.text);
      expect(place).not.toContain("unit-1");
      expect(place).not.toContain("Load and change it");
      expect(place).not.toContain('id="dataset-access"');
    }
  });

  it("DA4: the leaf Who can work on it, in a group This dataset, on the same dataset, marked open on its page", async () => {
    const w = await make();
    const nav = (html: string): string => /<nav[^>]*aria-label="Load data(?:&#39;|')s pages"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
    const runs = nav((await w.get(`/studio/runs?dataset=${DATASET}`)).text);
    expect(runs).toContain("This dataset");
    expect(runs).toContain(`href="/studio?dataset=${DATASET}&amp;view=access"`);
    const opened = nav((await w.get(PAGE)).text);
    expect(textOf(/<strong[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/strong>/.exec(opened)?.[1] ?? "")).toBe("Who can work on it");
  });
});
