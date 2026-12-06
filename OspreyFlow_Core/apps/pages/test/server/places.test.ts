/**
 * A page names its own Studio place (and Admin section), and the frame reads the places of the pages its tree serves (slice F1;
 * `GOVUK_GAP.md` §7 F1; the owner's D295 and D297). `PLACES` (`views/studioWords.ts`) keeps the five ids and labels and no
 * path, so no Studio page edits it: a page that becomes a place says so on its own module, which rides on the union-merged
 * `pageList.ts`.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a tab that points at a path its tree does not serve (the place read from every tree)    -> P1, P3
 *  - a page's place that the frame does not follow (the path read from `PLACES`)              -> P2
 *  - a tab to the deleted workspace, or a place with no page not opening the Studio's own page -> P3
 *  - two pages that both claim a place                                                        -> P4
 *  - a place that is not one of the five                                                      -> P5
 *  - a place read that asks the Conduit anything, or changes what a refusal says (rules 3, 4) -> P7
 * Synthetic throughout (rule 9).
 */
import type { RequestHandler } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import { PageRegistrationError, placesOf } from "../../server/pages.js";
import type { PageModule } from "../../server/pages.js";
import { PLACES } from "../../server/views/studioWords.js";
import { build } from "../support/build.js";
import { CASE_ID, caseRow, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World, WorldOptions } from "../support/studioWorld.js";

const open: World[] = [];
async function make(me = person(), options: WorldOptions = {}): Promise<World> {
  const w = await world(me, [], options);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

/** Where a place with no page of its own opens (0.7.5, slice D5): the GOV.UK Studio's own page for the case. */
const STUDIO_HOME = `/studio?dataset=${DATASET}`;

const answers: RequestHandler = (_req, res) => {
  res.status(200).type("text/plain").send("a throw-away place");
};

/** The real pages less the GOV.UK tree's Runs page (slice IS5d1) and its promotions page (IS5d3a), for fixtures that take their ids. */
const PAGES_BUT_RUNS = PAGES.filter((p) => p.id !== "studio-runs" && p.id !== "studio-runs-promotions");

/** A throw-away page that names a place: a real FUNCTIONS.yaml row's id, a path no real page takes. */
function placePage(over: Partial<PageModule> & Pick<PageModule, "place">): PageModule {
  return { id: "studio-sources", path: "/_fixture/place", methods: ["GET"], handler: answers, ...over };
}

/** The strip's steps, in order (FE9: the five steps replaced the five place tabs): each one's label, `href` ("" while its page is not
 * served), and whether it asks the workspace to open Model. */
function tabsOf(html: string): { label: string; href: string; opensModel: boolean; current: boolean }[] {
  const nav = /<nav\b[^>]*aria-label="Load data, in order"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
  return [...nav.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => {
    const li = m[1] as string;
    const link = /<a ([^>]*)>([^<]*)<\/a>/.exec(li);
    const attrs = link?.[1] ?? "";
    return {
      label: link ? (link[2] as string) : (/<span class="app-steps__label">([^<]*)<\/span>/.exec(li)?.[1] ?? ""),
      href: /href="([^"]*)"/.exec(attrs)?.[1] ?? "",
      opensModel: attrs.includes("data-opens-model"),
      current: attrs.includes("aria-current"),
    };
  });
}

const STEPS = ["Domain model", "Sources and pipelines", "Runs, releases and lists", "Review submitted data", "Provenance report"];

describe("the frame's places, from the pages its tree serves (F1)", () => {
  it("P1: the frame has the five steps, each a page of the GOV.UK tree, the one tree since slice D4; step 5 waits for its page (FE9)", async () => {
    const w = await make();
    const tabs = tabsOf((await w.get(`/studio?dataset=${DATASET}`)).text);
    expect(tabs.map((t) => [t.label, t.href])).toEqual([
      ["Domain model", `/studio/model?dataset=${DATASET}`],
      ["Sources and pipelines", `/studio/sources?dataset=${DATASET}`],
      ["Runs, releases and lists", `/studio/runs?dataset=${DATASET}`],
      ["Review submitted data", `/studio/runs/promotions?dataset=${DATASET}`],
      ["Provenance report", ""],
    ]);
    expect(tabs.some((t) => t.opensModel)).toBe(false);
    // The real pages say the places themselves.
    expect(placesOf(PAGES, "govuk", "studio")).toEqual(
      new Map([
        ["model", "/studio/model"],
        ["sources", "/studio/sources"],
        ["pipelines", "/studio/pipelines"],
        ["runs", "/studio/runs"],
        ["releases", "/studio/releases"],
      ]),
    );
    // Slice AD3c made Admin one page, `/admin`, its sections listed in `server/admin/sections.ts`: no page names an Admin place now.
    expect(placesOf(PAGES, "govuk", "admin").size).toBe(0);
    // An Admin section is not a Studio place, nor the other way about.
    expect(placesOf(PAGES, "govuk", "studio").has("people")).toBe(false);
  });

  it("P2: the Sources page at another path takes step 2 to its own path (FE9: by its FUNCTIONS id)", async () => {
    const pages = [...PAGES.filter((p) => p.id !== "studio-sources"), placePage({ place: { area: "studio", id: "sources" } })];
    const w = await make(person(), { pages });
    const tabs = tabsOf((await w.get(`/studio?dataset=${DATASET}`)).text);
    expect(tabs.map((t) => t.href)).toEqual([
      `/studio/model?dataset=${DATASET}`,
      `/_fixture/place?dataset=${DATASET}`,
      `/studio/runs?dataset=${DATASET}`,
      `/studio/runs/promotions?dataset=${DATASET}`,
      "",
    ]);
  });

  it("P3: the Model page is step 1; with no Model page the step opens the next of its pages served, and no step asks a workspace for anything (FE9)", async () => {
    const govukModel = placePage({ id: "studio-model-text", path: "/_fixture/govuk-model", trees: ["govuk"], place: { area: "studio", id: "model" } });
    const realModel = PAGES.find((p) => p.id === "studio-model-text") as PageModule;
    const pages = [...PAGES.filter((p) => p !== realModel), govukModel];

    const govuk = await make(person(), { pages });
    const onGovuk = tabsOf((await govuk.get(`/studio?dataset=${DATASET}`)).text);
    expect(onGovuk.map((t) => [t.label, t.href, t.opensModel])).toEqual([
      ["Domain model", `/_fixture/govuk-model?dataset=${DATASET}`, false],
      ["Sources and pipelines", `/studio/sources?dataset=${DATASET}`, false],
      ["Runs, releases and lists", `/studio/runs?dataset=${DATASET}`, false],
      ["Review submitted data", `/studio/runs/promotions?dataset=${DATASET}`, false],
      ["Provenance report", "", false],
    ]);

    // With no Model page, step 1 opens the next of its pages this tree serves, and no step asks anything of a workspace (slice D5).
    const bare = await make(person(), { pages: PAGES.filter((p) => p !== realModel) });
    const noModel = tabsOf((await bare.get(`/studio?dataset=${DATASET}`)).text);
    expect(noModel[0]).toMatchObject({ href: `/studio/model/proposals?dataset=${DATASET}`, opensModel: false });
    expect(noModel.some((t) => t.opensModel)).toBe(false);
  });

  it("P4: two pages claiming the Runs place stop the start, naming both pages and the place", () => {
    // The real Runs page (slice IS5d1) is left out, so that the fixture may take its id.
    const PAGES = PAGES_BUT_RUNS;
    const first = placePage({ id: "studio-runs", path: "/_fixture/runs-one", place: { area: "studio", id: "runs" } });
    const second = placePage({ id: "studio-runs-promotions", path: "/_fixture/runs-two", place: { area: "studio", id: "runs" } });
    const start = (): unknown => build({ pages: [...PAGES, first, second] });
    expect(start).toThrow(PageRegistrationError);
    expect(start).toThrow(/studio-runs\b.*studio-runs-promotions|studio-runs-promotions.*studio-runs\b/);
    expect(start).toThrow(/the Studio place "runs"/);
    // Two Admin pages claiming one section likewise.
    const people = placePage({ id: "admin-proposed-types", path: "/_fixture/people", trees: ["govuk"], place: { area: "admin", id: "people" } });
    const again = placePage({ id: "studio-runs", path: "/_fixture/people-again", trees: ["govuk"], place: { area: "admin", id: "people" } });
    expect(() => build({ pages: [...PAGES, people, again] })).toThrow(/the Admin section "people"/);
  });

  it("P5: a page claiming a Studio place that is not one of the five is refused in words", () => {
    // A FUNCTIONS row no real page of the list takes here (the real Runs page is left out), so the place is what is refused.
    const verify = placePage({ id: "studio-runs", place: { area: "studio", id: "verify" as never } });
    const start = (): unknown => build({ pages: [...PAGES_BUT_RUNS, verify] });
    expect(start).toThrow(PageRegistrationError);
    expect(start).toThrow(/"verify", which is not one of the Studio's places: model, sources, pipelines, runs or releases/);
    const area = placePage({ id: "studio-runs", place: { area: "settings", id: "model" } as never });
    expect(() => build({ pages: [...PAGES_BUT_RUNS, area] })).toThrow(/names the area "settings"/);
  });

  it("P7: access control (rule 4): deriving the places asks the Conduit nothing and changes no refusal, for a person without Edit pipelines and for a unit with no dataset", async () => {
    const FRAME_READS = [
      "/v1/datasets",
      // The live model's packs, for the state line (Edit domain model is held; R102, FC14).
      `/v1/datasets/${DATASET}/model`,
      "/v1/me/rights",
      "/v1/me",
      "/v1/me/needs-you",
      // The frame's marking scheme (FRM1: SB2), read on the GOV.UK tree.
      "/v1/handling-scheme",
      // Not the pipelines nor the sources: this person holds neither Edit pipelines nor Add ingest files, so the frame does not ask
      // what the Conduit would refuse (batch 1, the F1 look's finding 4; `studioStripRights.test.ts`).
    ].sort();
    const noEdit = await make(person({ rights: ["edit_target_model"] }));
    const page = await noEdit.get(`/studio/releases?dataset=${DATASET}`);
    expect(page.status).toBe(200);
    expect(tabsOf(page.text).map((t) => t.label)).toEqual(STEPS);
    // The refusal words are main's (SF7): Import needs Edit pipelines.
    expect(textOf(page.text)).toContain("You need Edit pipelines. Ask an administrator to give it to you.");
    const asked = [...new Set(noEdit.conduit.calls.map((c) => c.path))].filter((p) => !p.includes("/runs") && !p.includes("release"));
    expect(asked.sort()).toEqual(FRAME_READS);

    // A unit with no dataset: the words, no place (there is no dataset to work on), and nothing of a dataset read.
    const bare = await make(person({ cases: [caseRow({ datasets: [], dataset_ids: [] })] }));
    const none = await bare.get("/studio");
    expect(textOf(none.text)).toContain("Your unit has no dataset to load data into yet.");
    expect(tabsOf(none.text)).toEqual([]);
    expect([...new Set(bare.conduit.calls.map((c) => c.path))].sort()).toEqual(["/v1/datasets", "/v1/handling-scheme", "/v1/me", "/v1/me/needs-you", "/v1/me/rights"]);

    // Another unit's dataset reads exactly as one that does not exist, tabs and all (SF11).
    const w = await make();
    const missing = await w.get("/studio?dataset=ds-does-not-exist");
    const hidden = await w.get("/studio?dataset=ds-hidden");
    const strip = (html: string): string => textOf(html).replace(/ds-(?:does-not-exist|hidden)/g, "ds-x");
    expect(strip(hidden.text)).toBe(strip(missing.text));
  });
});
