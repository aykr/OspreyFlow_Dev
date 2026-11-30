/**
 * Publish as a page of the GOV.UK tree (slice IS5e1; FUNCTIONS row `studio-publish`, page `/studio/publish`; scenario PB, written from
 * the React screen `apps/workspace/src/ingest/publish/PublishScreen.tsx`). `tests/glass_trees/test_govuk_studio_publish_scenario.py`
 * holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - Deploy said to run or schedule, a button missing                       -> PB1
 *  - a schedule the draft does not hold sent, or the draft's dropped          -> PB2
 *  - the run sent before the deploy's answer                                  -> PB3
 *  - a run sent after a refused deploy                                        -> PB4
 *  - another file sent to the run, an outcome in the address, a held load said as nothing -> PB5
 *  - a marking named                                                           -> PB6
 *  - a refusal said as "try again"                                             -> PB7
 *  - an action offered with one right of two, a post skipped on a guess, two refusals told apart -> PB8
 *  - an action not checked for its anti-forgery token                          -> PB9
 * The fake Conduit refuses as the routes do, in their order (`./publishConduit.ts`, rule 15).
 */
import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { COMPOSITE_CASE_WORDS, draft, report, seedPublish } from "./publishConduit.js";
import type { PublishSeed } from "./publishConduit.js";

const PIPELINES = [
  { recipe_id: "r1", version: 3, status: "draft", label: "Calls into events", dataset_id: DATASET },
  { recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET },
  { recipe_id: "r-other", version: 1, status: "draft", label: "Another dataset's pipeline", dataset_id: "second-ds" },
];

function SEED(): PublishSeed {
  return {
    drafts: [
      draft(),
      draft({ recipe_id: "r2", label: "Subscribers", version: 2, status: "published", git_path: "recipes/r2/v2.yaml", published_by: "dave-4" }),
      draft({ recipe_id: "r-sched", label: "Scheduled calls", version: 4, schedule_cron: "0 6 * * *", schedule_watch: "calls_*.csv", schedule_timezone: "Europe/London" }),
      draft({ recipe_id: "r-new", label: "Not tested", version: 1, verified_at: null }),
      draft({ recipe_id: "r-flag", label: "Needs attention", version: 5, status: "flagged" }),
    ],
  };
}

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, seed: PublishSeed = SEED()): Promise<World> {
  const w = await world(person({ pipelines: PIPELINES, ...over }), [], { tree: "govuk" });
  seedPublish(w.me, seed);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const LIST = `/studio/publish?case=${CASE_ID}`;
const page = (id: string): string => `${LIST}&pipeline=${id}`;
const REFUSED = "Reading this pipeline is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const NOT_TESTED = "This draft hasn't passed Test since its last edit — run Test again before deploying.";

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const buttonsOf = (html: string): string[] => [...placeOf(html).matchAll(/<button type="submit" class="govuk-button"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1] as string);
const writes = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && /\/ingest\/recipes\/[^/]+\/(publish|run)$/.test(c.path));
const act = (w: World, pipeline: string, action: string, csrf?: string | false) => w.post("/studio/publish", { case: CASE_ID, pipeline, action }, csrf);

describe("Publish on the GOV.UK tree (Scenario PB)", () => {
  it("PB1: a draft offers Deploy as vN and Deploy and run now; a deployed pipeline says deploying neither runs nor schedules, and offers Run now", async () => {
    const w = await make();
    const res = await w.get(page("r1"));
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    expect(place).toMatch(/<h2 class="govuk-heading-l">Deploy <span class="govuk-caption-m">Calls into events<\/span><\/h2>/);
    expect(place).toContain('<strong class="govuk-tag">Draft</strong>');
    expect(buttonsOf(res.text)).toEqual(["Deploy as v3", "Deploy and run now"]);
    expect(textOf(place)).not.toMatch(/schedul(e|ed) (it|now)|runs? it now/i);
    const deployed = await w.get(page("r2"));
    const dp = placeOf(deployed.text);
    expect(dp).toContain('<strong class="govuk-tag">Deployed</strong>');
    expect(textOf(dp)).toContain("Deploying commits a version; it does not run it or schedule it.");
    expect(textOf(dp)).toContain("Runs on the file Test checked. If that file has changed since, or the source is another file, Run says so and loads nothing: run Test again first.");
    // Run now, and the schedule's Update (slice IS5e2: the schedule is on a deployed pipeline's page).
    expect(buttonsOf(deployed.text)).toEqual(["Run now", "Update schedule"]);
    // Needing attention: React's words, and nothing to deploy or run here (Reopen is IS5e3's); its schedule may still be set (IS5e2).
    const flagged = await w.get(page("r-flag"));
    expect(textOf(placeOf(flagged.text))).toContain("This pipeline needs attention: the ontology has changed since it was deployed");
    expect(buttonsOf(flagged.text)).toEqual(["Update schedule"]);
    // With no pipeline chosen: the dataset's pipelines as links, none of another dataset.
    const list = await w.get(LIST);
    const links = [...placeOf(list.text).matchAll(/<li><a class="govuk-link" href="([^"]*)">([^<]*)<\/a><\/li>/g)].map((m) => [m[1], m[2]]);
    expect(links).toEqual([
      [`/studio/publish?case=${CASE_ID}&amp;pipeline=r1`, "Calls into events — draft (v3)"],
      [`/studio/publish?case=${CASE_ID}&amp;pipeline=r2`, "Subscribers — deployed (v2)"],
    ]);
    expect(list.text).toMatch(/aria-current="page">3 Pipelines<\/a>/);
  });

  it("PB2: Deploy posts one publish carrying the draft's own schedule and no other, then says the version deployed", async () => {
    const w = await make();
    const done = await act(w, "r1", "deploy");
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(`/studio/publish?case=${CASE_ID}&pipeline=r1`);
    expect(writes(w).map((c) => [c.path, JSON.parse(c.body)])).toEqual([
      [`/v1/investigations/${CASE_ID}/ingest/recipes/r1/publish`, { schedule_cron: null, schedule_watch: null, schedule_timezone: null }],
    ]);
    expect(writes(w)[0]?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
    const after = await w.get(page("r1"));
    expect(after.text).toMatch(/<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"/);
    expect(bannerOf(after.text)).toBe("Deployed as v3.");
    expect(placeOf(after.text)).toContain('<strong class="govuk-tag">Deployed</strong>');
    expect(bannerOf((await w.get(page("r1"))).text)).toBe("");
    // A draft that holds a schedule keeps it: the deploy carries it, as React's does.
    await act(w, "r-sched", "deploy");
    expect(JSON.parse(writes(w)[1]?.body ?? "{}")).toEqual({ schedule_cron: "0 6 * * *", schedule_watch: "calls_*.csv", schedule_timezone: "Europe/London" });
  });

  it("PB3: Deploy and run now posts the publish, then the run once it is answered, and one banner names both", async () => {
    const w = await make();
    const done = await act(w, "r1", "deploy-run");
    expect(done.status).toBe(303);
    expect(writes(w).map((c) => c.path.split("/").pop())).toEqual(["publish", "run"]);
    const after = bannerOf((await w.get(page("r1"))).text);
    expect(after).toContain("Deployed as v3, then run.");
    expect(after).toContain("Rows read: 120");
  });

  it("PB4: a deploy refused in Deploy and run now is said in the screen's words, naming the step, and no run is sent", async () => {
    const w = await make();
    const refused = await act(w, "r-new", "deploy-run");
    expect(refused.status).toBe(409);
    expect(summaryOf(refused.text)).toBe(`Deploying stopped, so nothing was run. ${NOT_TESTED}`);
    expect(writes(w).map((c) => c.path.split("/").pop())).toEqual(["publish"]);
    expect(textOf(refused.text)).not.toContain("Try again");
  });

  it("PB5: Run now posts one run on the file Test checked, and says the outcome in words; withheld counts are said to be", async () => {
    const w = await make();
    const done = await act(w, "r2", "run");
    expect(done.status).toBe(303);
    expect(writes(w).map((c) => [c.path, JSON.parse(c.body)])).toEqual([[`/v1/investigations/${CASE_ID}/ingest/recipes/r2/run`, { source_location: null }]]);
    expect(done.headers["location"]).toBe(`/studio/publish?case=${CASE_ID}&pipeline=r2`);
    const said = bannerOf((await w.get(page("r2"))).text);
    expect(said).toBe(
      "Ran: load load-7. Rows read: 120 Nodes created: 40 Nodes referenced: 12 Edges created: 75 Rows rejected: 1 Rows held for review: 2 — a reviewer releases or rejects them on the Runs tab or in Monitoring › Held rows Repeated caller held 2 rows for review.",
    );
    const withheld = await make({}, { ...SEED(), reports: { r2: report({ withheld: true, rows_read: 0, nodes_created: 0, edges_created: 0, rejections: [], rows_held: 0, rule_notes: [] }) } });
    await act(withheld, "r2", "run");
    expect(bannerOf((await withheld.get(page("r2"))).text)).toBe(
      "Ran: load load-7. Counts withheld — some of what it loaded is above your clearance or restricted to another unit",
    );
  });

  it("PB6: a run on a source above the reader's clearance is refused in the screen's words, naming no marking", async () => {
    const w = await make({}, { ...SEED(), aboveClearance: ["r2"] });
    const refused = await act(w, "r2", "run");
    expect(refused.status).toBe(403);
    expect(summaryOf(refused.text)).toBe("This source is marked above your clearance, so you can't load it. A loader cleared for its marking must run it.");
    for (const word of ["SECRET", "OFFICIAL-SENSITIVE", "TOP SECRET"]) expect(refused.text).not.toContain(word);
    // The pipeline's page is still drawn under it.
    expect(buttonsOf(refused.text)).toEqual(["Run now", "Update schedule"]);
  });

  it("PB7: each other refusal is said in the screen's or the Conduit's words, never as a fault to try again", async () => {
    const w = await make({}, {
      ...SEED(),
      refuseDeploy: {
        r1: { status: 422, body: { error: "recipe_not_mapped", detail: "Map has not been done on this pipeline yet: map its fields to the domain model, run Test, then deploy." } },
        "r-sched": { status: 422, body: { error: "pipeline_not_runnable", problems: ["The Join step has no second source.", "The Map step has no fields."] } },
      },
      refuseRun: { r2: { status: 409, body: { error: "source_changed_since_verify", detail: "The file has changed since Test checked it: run Test again." } } },
    });
    const cases: [string, string, number, string][] = [
      ["r1", "deploy", 422, "Map has not been done on this pipeline yet: map its fields to the domain model, run Test, then deploy."],
      ["r-sched", "deploy", 422, "The Join step has no second source.; The Map step has no fields."],
      ["r-new", "deploy", 409, NOT_TESTED],
      ["r2", "run", 409, "The file has changed since Test checked it: run Test again."],
    ];
    for (const [pipeline, action, status, words] of cases) {
      const res = await act(w, pipeline, action);
      expect(res.status, pipeline).toBe(status);
      expect(summaryOf(res.text), pipeline).toBe(words);
      expect(textOf(res.text), pipeline).not.toContain("Try again in a few minutes");
    }
    // A deployed pipeline posted to Deploy, and a draft posted to Run now: React's words.
    expect(summaryOf((await act(w, "r-flag", "deploy")).text)).toBe("This pipeline has already moved past draft — nothing to deploy here.");
    expect(summaryOf((await act(w, "r-flag", "run")).text)).toBe(
      "This pipeline isn't deployed — a draft, a previous version or one that needs attention can't be run.",
    );
    // A composite's case, in the Conduit's words.
    const composite = await make({ datasetKind: "composite" });
    const no = await act(composite, "r1", "deploy");
    expect(no.status).toBe(409);
    expect(summaryOf(no.text)).toBe(COMPOSITE_CASE_WORDS);
    // A Conduit that failed: nothing was changed, try again.
    const failing = await make();
    failing.conduit.failing.add("/publish");
    const failed = await act(failing, "r1", "deploy");
    expect(failed.status).toBe(502);
    expect(summaryOf(failed.text)).toBe("Deploying could not be carried out just now. Nothing was changed. Try again in a few minutes.");
    // A run the Conduit did not answer may still be running: never said to have changed nothing (IS5e1's question 1, (a)).
    const UNCONFIRMED =
      "The run could not be confirmed: it may still be running, or it may have stopped part of the way. The Runs place shows its outcome; do not run it again until it does.";
    const runFails = await make();
    runFails.conduit.failing.add("/run");
    const unconfirmed = await act(runFails, "r2", "run");
    expect(unconfirmed.status).toBe(502);
    expect(summaryOf(unconfirmed.text)).toBe(UNCONFIRMED);
    expect(textOf(unconfirmed.text)).not.toContain("Nothing was changed");
    const down = await make();
    await down.conduit.stop();
    expect(textOf((await act(down, "r2", "run")).text)).not.toContain("Nothing was changed");
    // In Deploy and run now, the deploy stands and the run is unconfirmed.
    const halfway = await make();
    halfway.conduit.failing.add("/run");
    const half = await act(halfway, "r1", "deploy-run");
    expect(half.status).toBe(502);
    expect(summaryOf(half.text)).toBe(UNCONFIRMED);
    expect(bannerOf(half.text)).toBe("Deployed as v3.");
  });

  it("PB8: the draft is read as the person; each action is posted whatever the page guesses; another unit's pipeline and none are one sentence", async () => {
    const noPublish = await make({ rights: ALL_RIGHTS.filter((r) => r !== "publish_pipelines") });
    const draftPage = await noPublish.get(page("r1"));
    expect(placeOf(draftPage.text)).toMatch(
      /<button type="submit" class="govuk-button" name="action" value="deploy" disabled aria-describedby="why-deploy">Deploy as v3<\/button>\s*<p id="why-deploy" class="govuk-hint" data-why-not>You need Publish pipelines\. Ask an administrator to give it to you\.<\/p>/,
    );
    expect(placeOf(draftPage.text)).toMatch(/value="deploy-run" disabled aria-describedby="why-deploy-run">Deploy and run now<\/button>/);
    const forged = await act(noPublish, "r1", "deploy");
    expect(writes(noPublish)).toHaveLength(1);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe("Deploying this pipeline is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    expect(forged.text).not.toContain("Missing right");
    // Without the right to run: Deploy and run now and Run now are disabled; Deploy is not.
    const noRun = await make({ rights: ALL_RIGHTS.filter((r) => r !== "run_pipelines") });
    expect(placeOf((await noRun.get(page("r1"))).text)).toMatch(/value="deploy-run" disabled aria-describedby="why-deploy-run">Deploy and run now<\/button>\s*<p id="why-deploy-run" class="govuk-hint" data-why-not>You need Run pipelines\./);
    expect(placeOf((await noRun.get(page("r1"))).text)).toMatch(/<button type="submit" class="govuk-button" name="action" value="deploy">Deploy as v3<\/button>/);
    expect(placeOf((await noRun.get(page("r2"))).text)).toMatch(/value="run" disabled aria-describedby="why-run">Run now<\/button>/);
    const forgedRun = await act(noRun, "r2", "run");
    expect(writes(noRun)).toHaveLength(1);
    expect(forgedRun.status).toBe(403);
    // Without the right to edit pipelines the draft is not read: one sentence, and nothing of it.
    const noEdit = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    const unread = await noEdit.get(page("r1"));
    expect(unread.status).toBe(403);
    expect(textOf(placeOf(unread.text))).toBe(REFUSED);
    expect(unread.text).not.toContain("Calls into events</span>");
    // Another unit's pipeline and none: alike byte for byte but for the nonce, the token and the id asked for.
    const both = await make();
    const elsewhere = await both.get(page("r-elsewhere"));
    const nowhere = await both.get(page("r-none"));
    for (const p of [elsewhere, nowhere]) {
      expect(p.status).toBe(404);
      expect(textOf(placeOf(p.text))).toBe(REFUSED);
      expect(p.text).not.toContain("studio_recipe_not_found");
    }
    const plain = (html: string): string =>
      html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "").split("r-elsewhere").join("r-none");
    expect(plain(elsewhere.text)).toBe(plain(nowhere.text));
    // A viewer of the case: the draft reads, and a deploy posted is refused by the Conduit.
    const viewer = await make({ cases: [caseRow({ level: "viewer" })] });
    const asViewer = await act(viewer, "r1", "deploy");
    expect(writes(viewer)).toHaveLength(1);
    expect(asViewer.status).toBe(403);
  });

  it("PB9: an action without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    for (const [pipeline, action] of [["r1", "deploy"], ["r1", "deploy-run"], ["r2", "run"]] as const) {
      expect((await act(w, pipeline, action, false)).status).toBe(403);
    }
    expect(writes(w)).toEqual([]);
  });
});
