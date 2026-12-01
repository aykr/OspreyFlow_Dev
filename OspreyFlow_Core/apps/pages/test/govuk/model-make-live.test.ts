/**
 * *Make live* on the GOV.UK Model page (slice IS2b; scenario ML, ML1 to ML11; FUNCTIONS row `studio-model-text`, whose page this
 * view is: `GET /studio/model?case=…&view=make-live`, and its form, `POST /studio/model` with `action=make-live`). There is no React
 * screen: each case is read from the Conduit's routes (`GET /v1/datasets/{id}/model/impact`, `POST …/model/make-live`).
 * `tests/glass_trees/test_govuk_model_live_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the pipelines drawn from the registry, not the impact                             -> ML1
 *  - owners sent on a later Make live, or the maker sent with no box to untick         -> ML2, ML3
 *  - a first Make live sent with no one named                                         -> ML4
 *  - a stale version taken silently, what was entered lost                             -> ML5
 *  - a form offered after a composite's refusal                                        -> ML6
 *  - a count of composites                                                             -> ML7
 *  - the impact read before the right, or a refused page that says anything            -> ML8
 *  - a Make live without its anti-forgery token                                        -> ML9
 *  - a failed impact read drawn as "nothing changes"                                   -> ML10
 * The fake Conduit refuses as the routes do, in their order (`test/support/modelLiveConduit.ts`, rule 15). Synthetic: suppliers.
 */
import { afterEach, describe, expect, it } from "vitest";

import { COMPOSITE_WORDS } from "../support/fakeConduit.js";
import type { FakeModel } from "../support/fakeConduit.js";
import { LIVE_WORDS } from "../support/modelLiveConduit.js";
import type { FakeImpactSeed } from "../support/modelLiveConduit.js";
import { CASE_ID, DATASET, DATASET_NAME, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const open: World[] = [];
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const ME = "alice-1";
const ELSE = "bob-2";
const MODEL = `/studio/model?case=${CASE_ID}`;
const VIEW = `/studio/model?case=${CASE_ID}&view=make-live`;
const REFUSED = "The domain model is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const NEVER = "Loaded data is never rewritten: what is already in the graph stays as it was loaded.";
const NO_OWNER = "Name who answers for this dataset: tick yourself, or give a team.";
const UNREADABLE = "What making this draft live would change could not be read just now. Nothing was changed. Try again in a few minutes.";
const FAILED = "The draft could not be made live just now. Nothing was changed. Try again in a few minutes.";
const NO_DRAFT = "There is no draft to make live.";

function ext(over: Record<string, unknown>): Record<string, unknown> {
  return { name: "Thing", kind: "entity_type", on_type: null, added_in: 1, retired_in: null, pole_class: null, identifiers: [], matching: null, value_type: null, indexed: false, ...over };
}
const SUPPLIER = ext({ name: "Supplier", pole_class: "organisation", identifiers: ["supplier_ref"] });
const SUPPLIES = ext({ name: "SUPPLIES", kind: "link_type", added_in: 4 });

function version(over: Partial<FakeModel>): FakeModel {
  return {
    dataset_id: DATASET,
    version: 4,
    state: "draft",
    packs: {},
    extensions: [SUPPLIER, SUPPLIES],
    reference_lists: [],
    created_at: "2026-11-28T09:30:00Z",
    created_by: ELSE,
    made_live_at: null,
    made_live_by: null,
    reverted_from: null,
    revision: "rev-1",
    ...over,
  };
}
const DRAFT = (): FakeModel => version({});
const LIVE = (): FakeModel => version({ version: 3, state: "live", extensions: [SUPPLIER], made_live_at: "2026-11-01T10:00:00Z", made_live_by: "sys-1" });

const IMPACT: FakeImpactSeed = {
  pipelines: [{ recipe_id: "r-orders", label: "Supplier orders", writes: ["SUPPLIES"] }],
  cases: [{ investigation_id: CASE_ID, name: "Supplier checks" }],
  composites: ["Regional suppliers"],
  hiddenComposites: ["Restricted suppliers"],
};

interface Seed {
  draft?: FakeModel | null;
  live?: FakeModel | null;
  impact?: FakeImpactSeed;
  owned?: boolean;
}

/** A signed-in engineer with the right, a draft v4 over live v3 seeded, the dataset already owned. */
async function make(seed: Seed = {}, over: Parameters<typeof person>[0] = {}): Promise<World> {
  const w = await world(person({ id: ME, ...over }), [], { tree: "govuk" });
  open.push(w);
  w.conduit.models.set(DATASET, { live: seed.live === undefined ? LIVE() : seed.live, draft: seed.draft === undefined ? DRAFT() : seed.draft });
  w.conduit.makeLive.impacts.set(DATASET, seed.impact ?? IMPACT);
  if (seed.owned ?? true) w.conduit.makeLive.owned.add(DATASET);
  return w;
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
/** The Studio's place block: what this page draws beyond the frame. */
function placeOf(html: string): string {
  const found = /<div class="studio-place">([\s\S]*?)<\/div>\s*(?:<\/main>|$)/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary" role="alert">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const impactReads = (w: World) => w.conduit.calls.filter((c) => c.method === "GET" && c.path.endsWith("/model/impact"));
const makes = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/model/make-live"));
const formOf = (html: string): string => /<form method="post" action="\/studio\/model" id="make-live"[\s\S]*?<\/form>/.exec(html)?.[0] ?? "";
const makeLive = (w: World, fields: Record<string, string> = {}, csrf?: string | false) =>
  w.post("/studio/model", { case: CASE_ID, action: "make-live", version: "4", ...fields }, csrf);

/** The summary list's rows, as key and value. */
function listOf(html: string): Record<string, string> {
  const rows: Record<string, string> = {};
  for (const m of html.matchAll(/<div class="govuk-summary-list__row">\s*<dt class="govuk-summary-list__key">([\s\S]*?)<\/dt>\s*<dd class="govuk-summary-list__value">([\s\S]*?)<\/dd>/g)) {
    rows[textOf(m[1] as string)] = textOf(m[2] as string);
  }
  return rows;
}

describe("Make live on the GOV.UK Model page (Scenario ML)", () => {
  it("ML1: the impact is read first and said in words, the pipelines the impact's, never the registry's", async () => {
    const w = await make({}, { pipelines: [{ recipe_id: "r-depots", version: 2, status: "published", label: "Depot deliveries", dataset_id: DATASET, owning_unit: "unit-1", created_by: ME, created_at: "2026-11-02T10:00:00Z", source_location: "depots.csv" }] });
    const model = await w.get(MODEL);
    expect(model.status).toBe(200);
    const link = /<a class="govuk-link" href="([^"]*)">Make this draft live<\/a>/.exec(placeOf(model.text));
    expect(link?.[1]?.replace(/&amp;/g, "&")).toBe(VIEW);

    const res = await w.get(VIEW);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<html lang="en-GB" class="govuk-template" data-tree="govuk">/);
    const place = placeOf(res.text);
    const text = textOf(place);
    expect(text).toContain("Make version 4 live");
    expect(text).toContain("Version 4 becomes live; version 3 becomes a previous version.");
    expect(text).toContain(`The draft is version 4, opened by ${ELSE}`);
    expect(listOf(place)).toEqual({
      "Packs added": "None",
      "Packs removed": "None",
      "Packs pinned to another version": "None",
      "Types added": "SUPPLIES",
      "Types retired": "None",
      "Types in force again": "None",
      "Types whose definition changes": "SUPPLIES",
    });
    expect(place).toContain('<caption class="govuk-table__caption govuk-table__caption--s">Pipelines that will need attention</caption>');
    expect(place).toMatch(/<th scope="row" class="govuk-table__header">Supplier orders<\/th><td class="govuk-table__cell">SUPPLIES<\/td>/);
    expect(text).toContain(`It needs attention, and its schedule is paused: ${LIVE_WORDS.flagReason(4, ["SUPPLIES"])}.`);
    expect(text).not.toContain("Depot deliveries");
    expect(text).toContain("Supplier checks");
    expect(text).toContain("Regional suppliers");
    expect(text).toContain(NEVER);
    expect(impactReads(w)).toHaveLength(1);
    expect(makes(w)).toEqual([]);
  });

  it("ML2: Make live sends exactly the version read, and the Model page's banner names the version live and the pipelines that need attention", async () => {
    const w = await make();
    const view = await w.get(VIEW);
    const form = formOf(view.text);
    expect(form).toContain('<input type="hidden" name="action" value="make-live">');
    expect(form).toContain('<input type="hidden" name="version" value="4">');
    expect(form).toContain('name="_csrf"');
    expect(form).not.toContain("owner_me");
    const res = await makeLive(w);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(MODEL);
    expect(makes(w).map((c) => JSON.parse(c.body))).toEqual([{ version: 4 }]);
    const after = await w.get(MODEL);
    expect(bannerOf(after.text)).toContain("Version 4 is live; 1 pipeline needs attention.");
    // Once: the banner is the session's, never the address's.
    expect(bannerOf((await w.get(MODEL)).text)).toBe("");
    const none = await make({ impact: {} });
    await makeLive(none);
    expect(bannerOf((await none.get(MODEL)).text)).toContain("Version 4 is live; no pipeline needs attention.");
  });

  it("ML3: at the first Make live the person is proposed, ticked, and may untick; what is chosen is sent as the owners", async () => {
    const w = await make({ live: null, draft: version({ version: 1, created_by: ME }), owned: false });
    w.conduit.makeLive.teams.push("Supplier analysts");
    const view = await w.get(VIEW);
    const text = textOf(placeOf(view.text));
    expect(text).toContain("Version 1 becomes the dataset's first live domain model.");
    const form = formOf(view.text);
    expect(form).toContain("Who answers for this dataset");
    expect(form).toContain('<input type="hidden" name="owners_asked" value="1">');
    expect(form).toMatch(/<input class="govuk-checkboxes__input" id="owner-me" name="owner_me" type="checkbox" value="alice-1" checked>/);
    expect(form).toMatch(/<label class="govuk-label" for="owner-team">/);
    expect((await makeLive(w, { version: "1", owners_asked: "1", owner_me: ME })).status).toBe(303);
    expect(JSON.parse(makes(w)[0]?.body ?? "{}")).toEqual({ version: 1, owners: { people: [ME] } });

    const team = await make({ live: null, draft: version({ version: 1, created_by: ME }), owned: false });
    team.conduit.makeLive.teams.push("Supplier analysts");
    expect((await makeLive(team, { version: "1", owners_asked: "1", owner_team: "Supplier analysts" })).status).toBe(303);
    expect(JSON.parse(makes(team)[0]?.body ?? "{}")).toEqual({ version: 1, owners: { people: [], team: "Supplier analysts" } });
  });

  it("ML4: a first Make live that names no one is refused in words and nothing is sent", async () => {
    const w = await make({ live: null, draft: version({ version: 1 }), owned: false });
    const res = await makeLive(w, { version: "1", owners_asked: "1", owner_team: "  " });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toContain(NO_OWNER);
    expect(makes(w)).toEqual([]);
    const form = formOf(res.text);
    expect(form).toContain("Who answers for this dataset");
    expect(form).not.toMatch(/id="owner-me"[^>]*checked/);
  });

  it("ML5: a draft saved since it was read is refused in the Conduit's words, the impact read again and what was entered kept", async () => {
    const w = await make({ live: null, draft: version({ version: 5 }), owned: false });
    const res = await makeLive(w, { version: "4", owners_asked: "1", owner_team: "Supplier analysts" });
    // The owners are judged before the version: the team there is not is said first, in the Conduit's words.
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toContain(LIVE_WORDS.noTeam("Supplier analysts"));
    w.conduit.makeLive.teams.push("Supplier analysts");
    const stale = await makeLive(w, { version: "4", owners_asked: "1", owner_team: "Supplier analysts" });
    expect(stale.status).toBe(409);
    expect(summaryOf(stale.text)).toContain(LIVE_WORDS.stale(5, 4));
    expect(textOf(placeOf(stale.text))).toContain("Make version 5 live");
    expect(formOf(stale.text)).toContain('<input type="hidden" name="version" value="5">');
    expect(formOf(stale.text)).toContain('value="Supplier analysts"');
    expect(impactReads(w).length).toBeGreaterThanOrEqual(2);
    expect(w.conduit.models.get(DATASET)?.live).toBeNull();
    // The Conduit asks for owners the page did not know to ask for: said in its words, and the fieldset is offered.
    const asked = await make({ owned: false });
    const res2 = await makeLive(asked);
    expect(res2.status).toBe(409);
    expect(summaryOf(res2.text)).toContain(LIVE_WORDS.ownersAsked);
    expect(formOf(res2.text)).toContain("Who answers for this dataset");
    // And the other way: owners asked by the page (no live version yet) for a dataset that already has them. The Conduit's
    // words are said, the fieldset taken away, and the next Make live sends none and is carried out.
    const owned = await make({ live: null, draft: version({ version: 1 }), owned: true });
    const first = await makeLive(owned, { version: "1", owners_asked: "1", owner_me: ME });
    expect(first.status).toBe(409);
    expect(summaryOf(first.text)).toContain(LIVE_WORDS.alreadyOwned);
    expect(formOf(first.text)).not.toContain("Who answers for this dataset");
    expect(formOf(first.text)).not.toContain("owners_asked");
    expect((await makeLive(owned, { version: "1" })).status).toBe(303);
    expect(makes(owned).map((c) => JSON.parse(c.body))).toEqual([{ version: 1, owners: { people: [ME] } }, { version: 1 }]);
  });

  it("ML6: a composite's model is read-only: Make live is refused in its words and no form is offered after it", async () => {
    const w = await make({}, { datasetKind: "composite" });
    const res = await makeLive(w);
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toContain(COMPOSITE_WORDS);
    expect(formOf(res.text)).toBe("");
    expect(w.conduit.models.get(DATASET)?.draft?.version).toBe(4);
  });

  // Open (catch-up, 29 November 2026): the page learns a dataset is a composite only from the Conduit's refusal of the POST, so
  // the view draws the form first; the brief's ML6 says "no form". Expected to fail until the page reads the dataset's kind.
  it.fails("ML6, the view: a composite's Make live view offers no form before any POST (catch-up, 29 November 2026)", async () => {
    const w = await make({}, { datasetKind: "composite" });
    const res = await w.get(VIEW);
    expect(formOf(res.text)).toBe("");
  });

  it("ML7: a composite the reader may not read is neither named nor counted", async () => {
    const w = await make({ impact: { ...IMPACT, composites: ["Regional suppliers", "Northern suppliers"] } });
    const res = await w.get(VIEW);
    const text = textOf(placeOf(res.text));
    expect(text).toContain("Regional suppliers");
    expect(text).toContain("Northern suppliers");
    expect(res.text).not.toContain("Restricted suppliers");
    expect(text).not.toMatch(/\b(?:two|three|\d+) composites?\b/i);
    const none = await make({ impact: { hiddenComposites: ["Restricted suppliers"] } });
    const empty = textOf(placeOf((await none.get(VIEW)).text));
    expect(empty).toContain("No composite you can read includes this dataset.");
    expect(empty).not.toMatch(/\b\d+ composites?\b/);
  });

  it("ML8: without the right, for a dataset not theirs and for one that does not exist, one sentence and nothing else; a forged Make live is refused by the Conduit", async () => {
    const noRight = await make({}, { rights: ["edit_pipelines"] });
    const refused = await noRight.get(VIEW);
    expect(textOf(placeOf(refused.text))).toContain(REFUSED);
    expect(placeOf(refused.text)).not.toMatch(/SUPPLIES|Supplier orders|Regional suppliers|Make version/);
    expect(refused.text).not.toContain("right_required");
    const forged = await makeLive(noRight);
    expect(makes(noRight)).toHaveLength(1);
    expect(textOf(placeOf(forged.text))).toContain(REFUSED);
    expect(noRight.conduit.models.get(DATASET)?.draft?.version).toBe(4);

    const denied = await make({}, { datasetsDenied: [DATASET] });
    const theirs = await denied.get(VIEW);
    const ghost = await make({}, { cases: [caseRow({ dataset_ids: ["no-such-ds"], datasets: [DATASET_NAME] })], datasetsDenied: ["no-such-ds"] });
    const nowhere = await ghost.get(VIEW);
    for (const page of [theirs, nowhere]) {
      expect(textOf(placeOf(page.text))).toContain(REFUSED);
      expect(placeOf(page.text)).not.toMatch(/SUPPLIES|Make version/);
    }
    const plain = (html: string): string =>
      html
        .replace(/nonce="[^"]*"/g, "")
        .replace(/<meta name="csrf-token" content="[^"]*">/, "")
        .replace(/name="_csrf" value="[^"]*"/g, "")
        .split("no-such-ds")
        .join(DATASET);
    expect(plain(theirs.text)).toBe(plain(nowhere.text));
    const elsewhere = await makeLive(denied);
    expect(textOf(placeOf(elsewhere.text))).toContain(REFUSED);
  });

  it("ML9: a Make live without its anti-forgery token is refused, and nothing is sent", async () => {
    const w = await make();
    expect((await makeLive(w, {}, false)).status).toBe(403);
    expect((await makeLive(w, {}, "not-the-token")).status).toBe(403);
    expect(makes(w)).toEqual([]);
    expect(w.conduit.calls).toEqual([]);
  });

  it("ML10: an impact read that failed is an alert, never 'nothing changes', and no form is offered", async () => {
    const w = await make();
    w.conduit.failing.add("/model/impact");
    const res = await w.get(VIEW);
    expect(res.status).toBe(502);
    expect(summaryOf(res.text)).toContain(UNREADABLE);
    expect(formOf(res.text)).toBe("");
    expect(textOf(placeOf(res.text))).not.toMatch(/No pipeline needs attention|Types added/);
    // No draft: said, with no form.
    const bare = await make({ draft: null });
    const nothing = await bare.get(VIEW);
    expect(textOf(placeOf(nothing.text))).toContain(NO_DRAFT);
    expect(formOf(nothing.text)).toBe("");
    // A Make live whose Conduit failed: said, and nothing claimed.
    const down = await make();
    down.conduit.failing.add("/model/make-live");
    const failed = await makeLive(down);
    expect(failed.status).toBe(502);
    expect(summaryOf(failed.text)).toContain(FAILED);
  });

  it("ML11: the words say Pipeline, domain model, needs attention and previous version, never recipe or target model", async () => {
    const w = await make();
    const text = textOf(placeOf((await w.get(VIEW)).text));
    for (const word of ["Pipeline", "domain model", "need attention", "previous version"]) expect(text).toContain(word);
    expect(text).not.toMatch(/\brecipe|target model/i);
  });

  it("the view is the GOV.UK tree's alone: the Default tree draws the Model page and refuses the action", async () => {
    const w = await world(person({ id: ME }), [], {});
    open.push(w);
    w.conduit.models.set(DATASET, { live: LIVE(), draft: DRAFT() });
    const res = await w.get(VIEW);
    expect(res.text).not.toContain("Make version 4 live");
    expect(impactReads(w)).toEqual([]);
    expect((await makeLive(w)).status).toBe(400);
    expect(makes(w)).toEqual([]);
  });
});
