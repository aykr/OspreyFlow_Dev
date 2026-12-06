/**
 * External orchestration on the GOV.UK tree (slice IS5d5; FUNCTIONS row `studio-runs-external-orchestration`, page
 * `/studio/runs/external`; scenario XO, written from `apps/workspace/src/ingest/runs/ExternalOrchestration.tsx`, less its job file: the
 * owner's O1, answered (a)). `tests/glass_trees/test_govuk_studio_external_scenario.py` holds each row to a test of its id here.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the quota's day count drawn with no words, or drawn when the route withheld it (rule 7)      -> XO1, XO2
 *  - no quota not said                                                                             -> XO3
 *  - Mark owned externally's body not exactly `{"client_id": …}`                                   -> XO4
 *  - offered while scheduled, or a 409 not said in its words                                       -> XO5
 *  - a deployment's own client's 422 not said                                                      -> XO6
 *  - Take it back not one DELETE                                                                   -> XO7
 *  - a refused read or write drawn with what it refused; another unit's pipeline told apart          -> XO8
 *  - a job file offered or built                                                                   -> XO9
 *  - a write not checked for its anti-forgery token                                                -> XO10
 */
import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { DEPLOYMENT_CLIENT_WORDS, seedQuotas } from "./externalConduit.js";
import { draft, seedPublish } from "./publishConduit.js";

const RIGHTS = [...ALL_RIGHTS, "schedule_pipelines"];
const PIPELINES = [
  { recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET, schedule_cron: null, schedule_watch: null },
  { recipe_id: "r-sched", version: 4, status: "published", label: "Scheduled calls", dataset_id: DATASET, schedule_cron: "0 6 * * *", schedule_watch: null },
  { recipe_id: "r-ext", version: 1, status: "published", label: "Run elsewhere", dataset_id: DATASET, schedule_cron: null, schedule_watch: null },
];

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, quota: { limit: number | null; today: number } = { limit: 4, today: 1 }): Promise<World> {
  const w = await world(person({ pipelines: PIPELINES, rights: RIGHTS, ...over }), [], { tree: "govuk" });
  seedPublish(w.me, {
    drafts: [
      draft({ recipe_id: "r2", label: "Subscribers", version: 2, status: "published" }),
      draft({ recipe_id: "r-sched", label: "Scheduled calls", version: 4, status: "published", schedule_cron: "0 6 * * *", schedule_timezone: "Europe/London" }),
      draft({ recipe_id: "r-ext", label: "Run elsewhere", version: 1, status: "published", owned_externally_by: "orchestrator-test" }),
    ],
  });
  seedQuotas(w.me, { [DATASET]: quota });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const page = (id: string): string => `/studio/runs/external?dataset=${DATASET}&pipeline=${id}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const quotaOf = (html: string): string => textOf(/<div class="studio-quota"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "");
const writes = (w: World) => w.conduit.calls.filter((c) => c.path.endsWith("/owned-externally") && c.method !== "GET");
const act = (w: World, pipeline: string, action: string, fields: Record<string, string> = {}, csrf?: string | false) =>
  w.post("/studio/runs/external", { dataset: DATASET, pipeline, action, ...fields }, csrf);
const REFUSED = "Reading this pipeline is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";

describe("External orchestration on the GOV.UK tree (Scenario XO)", () => {
  it("XO1: read by an administrator, today's runs against the quota are said in words", async () => {
    const w = await make({ rights: [...RIGHTS, "administer_system"] });
    const res = await w.get(page("r2"));
    expect(res.status).toBe(200);
    const p = placeOf(res.text);
    expect(p).toContain('<h2 class="govuk-heading-l">External orchestration and quota <span class="govuk-caption-m">Subscribers</span></h2>');
    expect(quotaOf(p)).toBe("Runs today against the dataset's quota: 1 of 4 runs a day");
    expect(textOf(p)).toContain("An orchestrator such as Airflow may trigger a deployed pipeline through OspreyFlow's run API.");
    // The Runs place links here for each deployed pipeline.
    expect(placeOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text)).toContain(`<a class="govuk-link" href="/studio/runs/external?dataset=${DATASET}&amp;pipeline=r2">External orchestration and quota for Subscribers</a>`);
  });

  it("XO2: read by anyone else, the quota is set or used, and no count of today's runs is anywhere", async () => {
    const w = await make();
    const res = await w.get(page("r2"));
    expect(quotaOf(placeOf(res.text))).toBe("This dataset's quota is 4 runs a day; it is not used today.");
    expect(textOf(placeOf(res.text))).not.toMatch(/\b1 of 4\b|runs today: \d/);
    const used = await make({}, { limit: 4, today: 4 });
    expect(quotaOf(placeOf((await used.get(page("r2"))).text))).toBe("This dataset's quota of 4 runs a day is used today; the next run may start after midnight.");
  });

  it("XO3: no quota is said in React's words", async () => {
    const w = await make({}, { limit: null, today: 3 });
    expect(quotaOf(placeOf((await w.get(page("r2"))).text))).toBe("No quota of runs a day is set for this dataset.");
  });

  it("XO4: Mark owned externally sends exactly {client_id}, then 303 and React's words", async () => {
    const w = await make();
    const p = placeOf((await w.get(page("r2"))).text);
    expect(p).toMatch(/<label class="govuk-label" for="external-client">The orchestrator&#39;s sign-in ID<\/label>/);
    expect(p).toMatch(/<button type="submit" class="govuk-button" name="action" value="mark">Mark owned externally<\/button>/);
    const done = await act(w, "r2", "mark", { client: "  orchestrator-test " });
    expect(done.status).toBe(303);
    expect(writes(w).map((c) => [c.method, JSON.parse(c.body)])).toEqual([["PUT", { client_id: "orchestrator-test" }]]);
    expect(bannerOf((await w.get(page("r2"))).text)).toBe("Subscribers is owned externally: only orchestrator-test may trigger it, and each run acts as you.");
    // A sign-in ID that is not one: said on the page, nothing sent.
    const bad = await act(w, "r-sched", "mark", { client: "has spaces in it" });
    expect(bad.status).toBe(400);
    expect(summaryOf(bad.text)).toBe("Give the orchestrator's sign-in ID: letters, digits, dots, dashes and underscores, starting with a letter or a digit.");
    expect(writes(w)).toHaveLength(1);
  });

  it("XO5: a scheduled pipeline's control is disabled with React's reason, and a forged post's 409 is said in its words", async () => {
    const w = await make();
    const p = placeOf((await w.get(page("r-sched"))).text);
    expect(p).toMatch(/value="mark" disabled aria-describedby="why-mark">Mark owned externally<\/button>\s*<p id="why-mark" class="govuk-hint" data-why-not>This pipeline has a schedule of its own: clear it first, so nobody sets both\.<\/p>/);
    const forged = await act(w, "r-sched", "mark", { client: "orchestrator-test" });
    expect(writes(w)).toHaveLength(1);
    expect(forged.status).toBe(409);
    expect(summaryOf(forged.text)).toBe("the pipeline has a schedule of its own: clear it first, so nobody sets both");
  });

  it("XO6: a deployment's own client is refused in the route's words", async () => {
    const w = await make();
    const res = await act(w, "r2", "mark", { client: "osprey-api" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe(DEPLOYMENT_CLIENT_WORDS);
  });

  it("XO7: an owned pipeline says by whom; Take it back is one DELETE, then 303 and React's words", async () => {
    const w = await make();
    const p = placeOf((await w.get(page("r-ext"))).text);
    expect(textOf(p)).toContain("Owned externally: only orchestrator-test may trigger it.");
    expect(p).toMatch(/<button type="submit" class="govuk-button govuk-button--secondary" name="action" value="clear">Take it back<\/button>/);
    expect(p).not.toContain('name="client"');
    const done = await act(w, "r-ext", "clear");
    expect(done.status).toBe(303);
    expect(writes(w).map((c) => [c.method, c.body])).toEqual([["DELETE", ""]]);
    expect(bannerOf((await w.get(page("r-ext"))).text)).toBe("Run elsewhere is no longer owned externally.");
  });

  it("XO8: every read and write is the person's: without the rights, nothing drawn of them; another unit's pipeline and none alike", async () => {
    // Without the right to schedule pipelines: React's sentence, nothing of who owns it, and a forged write refused in one sentence.
    const noSchedule = await make({ rights: ALL_RIGHTS });
    const p = placeOf((await noSchedule.get(page("r-ext"))).text);
    expect(textOf(p)).toContain("Handing a pipeline to an orchestrator needs Schedule pipelines.");
    expect(p).not.toContain("orchestrator-test");
    expect(noSchedule.conduit.calls.filter((c) => c.path.endsWith("/owned-externally"))).toEqual([]);
    const forged = await act(noSchedule, "r2", "mark", { client: "orchestrator-test" });
    expect(writes(noSchedule)).toHaveLength(1);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe("Handing this pipeline to an orchestrator is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    // Without the right to run pipelines: no quota.
    const noRun = await make({ rights: RIGHTS.filter((r) => r !== "run_pipelines") });
    expect(quotaOf(placeOf((await noRun.get(page("r2"))).text))).toBe("");
    // Another unit's pipeline and none: one sentence, alike byte for byte but for the id; nothing read of either.
    const w = await make();
    const plain = (html: string): string =>
      html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "").split("r-elsewhere").join("r-none");
    const elsewhere = await w.get(page("r-elsewhere"));
    const nowhere = await w.get(page("r-none"));
    for (const r of [elsewhere, nowhere]) {
      expect(r.status).toBe(404);
      expect(textOf(placeOf(r.text))).toBe(REFUSED);
    }
    expect(plain(elsewhere.text)).toBe(plain(nowhere.text));
    expect(w.conduit.calls.filter((c) => /\/(owned-externally|quota)$/.test(c.path))).toEqual([]);
    // A write forged for another unit's pipeline: sent, refused by the Conduit, one sentence.
    const forgedElsewhere = await act(w, "r-elsewhere", "clear");
    expect(forgedElsewhere.status).toBe(404);
    expect(textOf(placeOf(forgedElsewhere.text))).toBe("Handing this pipeline to an orchestrator is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
  });

  it("XO9: no job file: no download, and no generated file anywhere on the page", async () => {
    const w = await make({ rights: [...RIGHTS, "administer_system"] });
    for (const id of ["r2", "r-sched", "r-ext"]) {
      const html = (await w.get(page(id))).text;
      expect(html).not.toMatch(/download|\bDAG\b|airflow\.|\.py\b|from airflow|BashOperator|job file/i);
    }
  });

  it("XO10: a write without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    expect((await act(w, "r2", "mark", { client: "orchestrator-test" }, false)).status).toBe(403);
    expect((await act(w, "r-ext", "clear", {}, false)).status).toBe(403);
    expect(writes(w)).toEqual([]);
  });
});
