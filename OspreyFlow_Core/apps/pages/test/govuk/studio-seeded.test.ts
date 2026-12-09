/**
 * Load data and a demo seed's load (the owner's R208, B5 option (a), 9 December 2026; the visual sweep's F09b: the page said
 * "0 sources · 0 pipelines · no run yet" over a dataset the demo seed had loaded), and the five steps' status in words (R208 item 4;
 * the sweep's F09; scenario S, SF6; `spec/09_INGEST_STUDIO.md` section 1.2, "A demo seed's load").
 *
 * The seeds now write a record in the dataset's loads (`GET /v1/datasets/{id}/loads`, the Studio loads' own route, `edit_pipelines`).
 * The page reads it only for a holder of that right, every page of it (rule 2: never the first page alone), and says it in words
 * beside the state line. A reader without the right is asked nothing and sees the page as before. The steps say what the page read:
 * Done, Not started or Not known (a read refused or failed); "Loaded by the demo seed" for steps 2 and 3 in place of Not started when
 * the seed's record is there; steps 4 and 5 carry none.
 *
 * What a mistake would do, and the case that catches it:
 *  - a seeded dataset said as nothing loaded                                                                       -> LS1
 *  - two seed loads' counts summed (a seed run into a second case writes the same items again: the review's S5)    -> LS2
 *  - the loads read past its first page cut silently, a seed load on the second page missed                         -> LS3
 *  - a reader without Edit pipelines shown it, or the Conduit asked for it                                         -> LS4
 *  - a loads read that fails said as no seed, or as a seed                                                         -> LS5
 *  - counts the Conduit withheld (the reader may not view a marking the seed wrote at: the review's S1) said        -> LS6
 *  - a step's status claimed where it was not read, or one given to steps 4 and 5                                   -> SS1 to SS4
 * Synthetic throughout (rule 9).
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import type { FakeModelState } from "../support/fakeConduit.js";
import { DATASET, person, world } from "../support/studioWorld.js";
import type { World, WorldOptions } from "../support/studioWorld.js";

const open: World[] = [];
async function make(me = person(), options: WorldOptions = {}): Promise<World> {
  const w = await world(me, [], { tree: "govuk", ...options });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

/** A seed's load as the list answers it: its counts, or withheld (`items` and `links` null) for a reader below a marking it wrote. */
const seedLoad = (id: string, at: string, items: number | null, links: number | null) =>
  [
    id,
    {
      dataset: DATASET,
      hiddenFrom: new Set<string>(),
      report: {
        load_id: id, started_by: "hmp-seed-worker", started_at: at, finished_at: at, status: "finished", status_words: "Finished", ran: 0, failed: 0, not_run: 0,
        seed: { name: "Harbour extract", items, links, withheld: items === null },
      },
    },
  ] as const;
const personLoad = (id: string, at: string) =>
  [id, { dataset: DATASET, hiddenFrom: new Set<string>(), report: { load_id: id, started_by: "ash", started_at: at, finished_at: at, status: "finished", status_words: "Finished", ran: 1, failed: 0, not_run: 0, seed: null } }] as const;

const docOf = (html: string): Document => new JSDOM(html).window.document;
const seededOf = (html: string): string | null => docOf(html).querySelector("main p.studio-seeded")?.textContent?.replace(/\s+/g, " ").trim() ?? null;
/** Each step of the strip: its label and its status in words (none: `null`). */
function stepsOf(html: string): { label: string; status: string | null }[] {
  return [...docOf(html).querySelectorAll('nav[aria-label="Load data, in order"] li')].map((li) => ({
    label: (li.querySelector("a, .app-steps__label")?.textContent ?? "").trim(),
    status: li.querySelector(".app-steps__status")?.textContent?.trim() ?? null,
  }));
}
const LIVE: FakeModelState = { live: { dataset_id: DATASET, version: 1, state: "live", packs: { niem: 1 }, extensions: [], reference_lists: [], created_at: "2026-11-01T09:00:00Z", created_by: "a", made_live_at: "2026-11-01T09:00:00Z", made_live_by: "a", reverted_from: null, revision: "r" }, draft: null };

describe("Load data and a demo seed's load", () => {
  it("LS1: a dataset the demo seed loaded says so, with its date and counts, beside a state line of no sources or pipelines", async () => {
    const w = await make(person({ pipelines: [] }));
    w.conduit.loads.set(...seedLoad("load-s1", "2026-12-09T07:30:00Z", 1203, 2210));
    const html = (await w.get(`/studio?dataset=${DATASET}`)).text;
    expect(seededOf(html)).toBe("Loaded by the demo seed on 9 December 2026: 1,203 items and 2,210 links.");
  });

  it("LS2: two seed loads are said as two, with the last one's date and its own counts, never summed; a person's load is not a seed's", async () => {
    // The review's S5: Ledger seeded into a second case writes a second record with the full counts of items that exist once.
    const w = await make(person({ pipelines: [] }));
    w.conduit.loads.set(...seedLoad("load-s1", "2026-12-01T07:30:00Z", 1200, 2200));
    w.conduit.loads.set(...personLoad("load-p1", "2026-12-05T10:00:00Z"));
    w.conduit.loads.set(...seedLoad("load-s2", "2026-12-09T07:30:00Z", 1200, 2200));
    const html = (await w.get(`/studio?dataset=${DATASET}`)).text;
    expect(seededOf(html)).toBe("Loaded by the demo seed 2 times, last on 9 December 2026: 1,200 items and 2,200 links.");
  });

  it("LS3: every page of the loads is read: a seed load past the first page of 50 is found (rule 2)", async () => {
    const w = await make(person({ pipelines: [] }));
    w.conduit.loads.set(...seedLoad("load-s1", "2026-11-01T07:30:00Z", 1203, 2210));
    for (let i = 0; i < 55; i += 1) w.conduit.loads.set(...personLoad(`load-p${i}`, `2026-11-${String(2 + (i % 27)).padStart(2, "0")}T10:00:00Z`));
    const html = (await w.get(`/studio?dataset=${DATASET}`)).text;
    expect(seededOf(html)).toBe("Loaded by the demo seed on 1 November 2026: 1,203 items and 2,210 links.");
    expect(w.conduit.calls.filter((c) => c.path === `/v1/datasets/${DATASET}/loads`).length).toBe(2);
  });

  it("LS4: a reader without Edit pipelines is asked nothing of the loads and sees the page as before", async () => {
    const w = await make(person({ rights: ["add_ingest_files", "edit_target_model"], pipelines: [] }));
    w.conduit.loads.set(...seedLoad("load-s1", "2026-12-09T07:30:00Z", 1203, 2210));
    const html = (await w.get(`/studio?dataset=${DATASET}`)).text;
    expect(seededOf(html)).toBeNull();
    expect(w.conduit.calls.filter((c) => c.path.endsWith("/loads"))).toEqual([]);
  });

  it("LS5: a loads read that fails is neither a seed nor no seed: nothing is said of it, and steps 2 and 3 do not claim one", async () => {
    const w = await make(person({ pipelines: [] }));
    w.conduit.loads.set(...seedLoad("load-s1", "2026-12-09T07:30:00Z", 1203, 2210));
    w.conduit.failing.add("/loads");
    const html = (await w.get(`/studio?dataset=${DATASET}`)).text;
    expect(seededOf(html)).toBeNull();
    // Whether the seed loaded it is not known: neither the seed's words nor Not started.
    expect(stepsOf(html).map((s) => s.status).slice(1, 3)).toEqual(["Not known", "Not known"]);
  });
});

describe("a seed's counts withheld (the review's S1)", () => {
  it("LS6: counts the Conduit withheld are not said: the seed's load and its date are, with no number", async () => {
    const w = await make(person({ pipelines: [] }));
    w.conduit.loads.set(...seedLoad("load-s1", "2026-12-09T07:30:00Z", null, null));
    expect(seededOf((await w.get(`/studio?dataset=${DATASET}`)).text)).toBe("Loaded by the demo seed on 9 December 2026.");
    // Two, the last withheld: the times and the last date, no number.
    w.conduit.loads.set(...seedLoad("load-s0", "2026-12-01T07:30:00Z", 1200, 2200));
    expect(seededOf((await w.get(`/studio?dataset=${DATASET}`)).text)).toBe("Loaded by the demo seed 2 times, last on 9 December 2026.");
    // The steps still say the seed loaded it: that a load happened is the reader's to see, its counts are not.
    expect(stepsOf((await w.get(`/studio?dataset=${DATASET}`)).text).map((s) => s.status).slice(1, 3)).toEqual(["Loaded by the demo seed", "Loaded by the demo seed"]);
  });
});

describe("the five steps' status in words (SF6)", () => {
  it("SF6: SS1: a live model, a deployed pipeline and a run: steps 1 to 3 Done; steps 4 and 5 carry no status", async () => {
    const w = await make(
      person({
        pipelines: [{ recipe_id: "r1", status: "published", source_location: "calls.csv" }],
        sources: [{ id: "s1", location: "calls.csv", name: "Calls" }],
        runs: { r1: [{ run_id: "x", started_at: "2026-11-20T09:05:00Z", outcome: "success" }] },
      }),
    );
    w.conduit.models.set(DATASET, LIVE);
    const steps = stepsOf((await w.get(`/studio?dataset=${DATASET}`)).text);
    expect(steps.map((s) => s.status)).toEqual(["Done", "Done", "Done", null, null]);
  });

  it("SF6: SS2: nothing yet (no live model, no pipeline, no run): steps 1 to 3 Not started", async () => {
    const w = await make(person({ pipelines: [] }));
    const steps = stepsOf((await w.get(`/studio?dataset=${DATASET}`)).text);
    expect(steps.map((s) => s.status)).toEqual(["Not started", "Not started", "Not started", null, null]);
  });

  it("SF6: SS3: the demo seed's record, and nothing else: steps 2 and 3 say it was loaded by the demo seed", async () => {
    const w = await make(person({ pipelines: [] }));
    w.conduit.loads.set(...seedLoad("load-s1", "2026-12-09T07:30:00Z", 1203, 2210));
    const steps = stepsOf((await w.get(`/studio?dataset=${DATASET}`)).text);
    expect(steps.map((s) => s.status)).toEqual(["Not started", "Loaded by the demo seed", "Loaded by the demo seed", null, null]);
  });

  it("SF6: SS4: what was not read is Not known: no Edit pipelines and no Edit domain model, or a pipelines read that fails", async () => {
    const reader = await make(person({ rights: ["add_ingest_files"], pipelines: [] }));
    expect(stepsOf((await reader.get(`/studio?dataset=${DATASET}`)).text).map((s) => s.status)).toEqual(["Not known", "Not known", "Not known", null, null]);
    const failing = await make(person({ pipelines: [] }));
    failing.conduit.failing.add("/ingest/recipe-registry");
    expect(stepsOf((await failing.get(`/studio?dataset=${DATASET}`)).text).map((s) => s.status).slice(1, 3)).toEqual(["Not known", "Not known"]);
  });
});
