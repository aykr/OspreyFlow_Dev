/**
 * *Reopen for editing* on the GOV.UK tree's Deploy page (slice IS5e3; FUNCTIONS row `studio-publish`, page `/studio/publish`; scenario
 * PB, rows PB23 to PB27, written from the React screen `apps/workspace/src/ingest/publish/PublishScreen.tsx`'s "Reopen for editing").
 * `tests/glass_trees/test_govuk_studio_publish_scenario.py` holds each row to a test of its id here.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a body sent, the banner saying the deployed version keeps running, the outcome in the address        -> PB23
 *  - Reopen offered on a draft                                                                             -> PB24
 *  - offered without the right or at Viewer level, a post skipped on a guess, two refusals told apart     -> PB25
 *  - the composite's refusal not in its words                                                              -> PB26
 *  - a reopening not checked for its anti-forgery token                                                    -> PB27
 *  - the row's route not written, or the page's path not listed once                                       -> PB30
 * The fake Conduit refuses as the route does, in its order (`./publishConduit.ts`, rule 15).
 */
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { COMPOSITE_CASE_WORDS, draft, seedPublish } from "./publishConduit.js";
import type { PublishSeed } from "./publishConduit.js";

const PIPELINES = [
  { recipe_id: "r1", version: 3, status: "draft", label: "Calls into events", dataset_id: DATASET },
  { recipe_id: "r2", version: 3, status: "published", label: "Subscribers", dataset_id: DATASET },
];

function SEED(): PublishSeed {
  return {
    drafts: [
      draft(),
      draft({ recipe_id: "r2", label: "Subscribers", version: 3, status: "published", git_path: "recipes/r2/v3.yaml", schedule_cron: "0 6 * * *", schedule_timezone: "Europe/London" }),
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

const page = (id: string): string => `/studio/publish?case=${CASE_ID}&pipeline=${id}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const reopens = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/versions"));
const reopen = (w: World, pipeline: string, csrf?: string | false) => w.post("/studio/publish", { case: CASE_ID, pipeline, action: "reopen" }, csrf);
const BUTTON = /<button type="submit" class="govuk-button govuk-button--secondary" name="action" value="reopen"([^>]*)>Reopen for editing<\/button>/;
const REFUSED = "Reopening this pipeline is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";

describe("Reopen for editing on the GOV.UK tree (Scenario PB)", () => {
  it("PB23: a deployed v3 offers Reopen for editing; pressed, one POST with no body, 303 to v4's draft, and the banner says what it means", async () => {
    const w = await make();
    const before = placeOf((await w.get(page("r2"))).text);
    expect(BUTTON.exec(before)?.[1]).toBe("");
    const done = await reopen(w, "r2");
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(page("r2"));
    expect(reopens(w).map((c) => [c.path, c.body, c.headers["content-type"]])).toEqual([[`/v1/investigations/${CASE_ID}/ingest/recipes/r2/versions`, "", undefined]]);
    expect(reopens(w)[0]?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
    const after = await w.get(page("r2"));
    // The store supersedes the deployed version and the new draft holds no schedule (`studio_recipes.py` `create_new_version`): the
    // banner says so, and never that the deployed version keeps running.
    expect(bannerOf(after.text)).toBe(
      "v4 is open for editing. v3 is no longer deployed, so it does not run, by hand or on a schedule, until a version is deployed again. A schedule or folder watch is not carried to the new version: set it again once it is deployed.",
    );
    expect(textOf(after.text)).not.toMatch(/keeps running/);
    expect(placeOf(after.text)).toContain('<strong class="govuk-tag">Draft</strong>');
    expect(placeOf(after.text)).toContain(">Deploy as v4</button>");
    expect(done.headers["location"]).not.toContain("said");
    // A pipeline that needs attention is reopened the same way.
    expect(BUTTON.exec(placeOf((await w.get(page("r-flag"))).text))?.[1]).toBe("");
    expect((await reopen(w, "r-flag")).status).toBe(303);
  });

  it("PB24: a draft is not offered Reopen for editing", async () => {
    const w = await make();
    const p = placeOf((await w.get(page("r1"))).text);
    expect(p).not.toContain("Reopen for editing");
    // Posted all the same, the route's refusal in React's words.
    const forged = await reopen(w, "r1");
    expect(forged.status).toBe(409);
    expect(summaryOf(forged.text)).toBe("Only a deployed pipeline, or one that needs attention, can be reopened for a further edit.");
    expect(reopens(w)).toHaveLength(1);
  });

  it("PB25: offered only with the right and editor access; each post is sent whatever the page guesses; refusals are one sentence", async () => {
    // Without the right to edit pipelines the draft is not read at all (IS5e1's PB8): the post is still sent, and refused.
    const noEdit = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    const forged = await reopen(noEdit, "r2");
    expect(reopens(noEdit)).toHaveLength(1);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe(REFUSED);
    expect(forged.text).not.toContain("Missing right");
    // With rights unknown to the page but the right held: offered. With the right to read but at Viewer level: disabled, with the reason.
    const viewer = await make({ cases: [caseRow({ level: "viewer" })] });
    const v = placeOf((await viewer.get(page("r2"))).text);
    expect(BUTTON.exec(v)?.[1]).toBe(' disabled aria-describedby="why-reopen"');
    expect(v).toMatch(/<p id="why-reopen" class="govuk-hint" data-why-not>You can read this case but not change it: reopening a pipeline needs editor access to the case\.<\/p>/);
    const asViewer = await reopen(viewer, "r2");
    expect(reopens(viewer)).toHaveLength(1);
    expect(asViewer.status).toBe(403);
    expect(textOf(placeOf(asViewer.text))).toBe(REFUSED);
    // Another unit's pipeline and none: alike byte for byte but for the nonce, the token and the id.
    const both = await make();
    const elsewhere = await reopen(both, "r-elsewhere");
    const nowhere = await reopen(both, "r-none");
    for (const r of [elsewhere, nowhere]) {
      expect(r.status).toBe(404);
      expect(textOf(placeOf(r.text))).toBe(REFUSED);
      expect(r.text).not.toContain("studio_recipe_not_found");
    }
    const plain = (html: string): string =>
      html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "").split("r-elsewhere").join("r-none");
    expect(plain(elsewhere.text)).toBe(plain(nowhere.text));
    // And the refused page is the read's own refusal byte for byte, but for its sentence's subject.
    const readRefused = await both.get(page("r-none"));
    expect(plain(readRefused.text).replace("Reading this pipeline", "Reopening this pipeline")).toBe(plain(nowhere.text));
    // A failing Conduit: nothing was changed.
    const failing = await make();
    failing.conduit.failing.add("/versions");
    const failed = await reopen(failing, "r2");
    expect(failed.status).toBe(502);
    expect(summaryOf(failed.text)).toBe("Reopening could not be carried out just now. Nothing was changed. Try again in a few minutes.");
  });

  it("PB26: a composite's case is refused in the Conduit's words", async () => {
    const composite = await make({ datasetKind: "composite" });
    const no = await reopen(composite, "r2");
    expect(no.status).toBe(409);
    expect(summaryOf(no.text)).toBe(COMPOSITE_CASE_WORDS);
  });

  it("PB27: a reopening without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    expect((await reopen(w, "r2", false)).status).toBe(403);
    expect(reopens(w)).toEqual([]);
  });

  it("PB30: the row closes: studio-publish's route is the page's path, which the GOV.UK route list holds once", async () => {
    const functions = readFileSync(new URL("../../FUNCTIONS.yaml", import.meta.url), "utf8");
    const row = /\n  - id: studio-publish\n(?:    [^\n]*\n)*?    route: "([^"]*)"/.exec(functions);
    expect(row?.[1]).toBe("/studio/publish");
    const routes = readFileSync(new URL("../../tree-govuk/routes.yaml", import.meta.url), "utf8");
    expect(routes.split("\n").filter((line) => line.trim() === "- /studio/publish")).toHaveLength(1);
    const w = await make();
    expect((await w.get(`/studio/publish?case=${CASE_ID}`)).status).toBe(200);
  });
});
