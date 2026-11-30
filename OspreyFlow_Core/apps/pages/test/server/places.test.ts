/**
 * A page names its own Studio place (and Admin section), and the frame reads the places of the pages its tree serves (slice F1;
 * `GOVUK_GAP.md` §7 F1; the owner's D295 and D297). `PLACES` (`views/studioWords.ts`) keeps the five ids and labels and no
 * path, so no Studio page edits it: a page that becomes a place says so on its own module, which rides on the union-merged
 * `pageList.ts`.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a tab that points at a path its tree does not serve (the place read from every tree)    -> P1, P3
 *  - a page's place that the frame does not follow (the path read from `PLACES`)              -> P2
 *  - the workspace asked to open Model while Model is a page of this tree                    -> P3
 *  - two pages of one tree that both claim a place, or a Default and a GOV.UK twin refused    -> P4, P6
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
import { CASE_ID, caseRow, person, textOf, world } from "../support/studioWorld.js";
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

const WORKSPACE = `/?investigation=${CASE_ID}&amp;from=case&amp;view=ingest`;

const answers: RequestHandler = (_req, res) => {
  res.status(200).type("text/plain").send("a throw-away place");
};

/** The real pages less the GOV.UK tree's Runs page (slice IS5d1) and its promotions page (IS5d3a), for fixtures that take their ids. */
const PAGES_BUT_RUNS = PAGES.filter((p) => p.id !== "studio-runs" && p.id !== "studio-runs-promotions");

/** A throw-away page that names a place: a real FUNCTIONS.yaml row's id, a path no real page takes. */
function placePage(over: Partial<PageModule> & Pick<PageModule, "place">): PageModule {
  return { id: "studio-sources", path: "/_fixture/place", methods: ["GET"], handler: answers, ...over };
}

/** The places nav's links, in order: each one's label, `href` and whether it asks the workspace to open Model. */
function tabsOf(html: string): { label: string; href: string; opensModel: boolean; current: boolean }[] {
  const nav = /<nav aria-label="Ingest Studio places">([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
  return [...nav.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].map((m) => {
    const attrs = m[1] as string;
    return {
      label: m[2] as string,
      href: /href="([^"]*)"/.exec(attrs)?.[1] ?? "",
      opensModel: attrs.includes("data-opens-model"),
      current: attrs.includes("aria-current"),
    };
  });
}

describe("the frame's places, from the pages its tree serves (F1)", () => {
  it("P1: the Default tree's frame has main's five tabs: Model, Pipelines (since IS4a) and Releases its own pages, the other two the workspace's", async () => {
    const w = await make();
    const tabs = tabsOf((await w.get(`/studio?case=${CASE_ID}`)).text);
    expect(tabs.map((t) => [t.label, t.href])).toEqual([
      ["1 Model", `/studio/model?case=${CASE_ID}`],
      ["2 Sources", WORKSPACE],
      ["3 Pipelines", `/studio/pipelines?case=${CASE_ID}`],
      ["4 Runs", WORKSPACE],
      ["5 Releases", `/studio/releases?case=${CASE_ID}`],
    ]);
    expect(tabs.some((t) => t.opensModel)).toBe(false);
    // The real pages say the places themselves.
    expect(placesOf(PAGES, "default", "studio")).toEqual(new Map([["model", "/studio/model"], ["pipelines", "/studio/pipelines"], ["releases", "/studio/releases"]]));
    // Slice AD3c made Admin one page, `/admin`, its sections listed in `server/admin/sections.ts`: no page names an Admin place now.
    expect(placesOf(PAGES, "govuk", "admin").size).toBe(0);
  });

  it("P1: a place served by the GOV.UK tree only is not a place of the Default tree", () => {
    const govukOnly = placePage({ trees: ["govuk"], place: { area: "studio", id: "sources" } });
    expect(placesOf([...PAGES, govukOnly], "default", "studio").has("sources")).toBe(false);
    expect(placesOf([...PAGES, govukOnly], "govuk", "studio").get("sources")).toBe("/_fixture/place");
    // An Admin section is not a Studio place, nor the other way about.
    expect(placesOf(PAGES, "govuk", "studio").has("people")).toBe(false);
    expect(placesOf(PAGES, "default", "admin").size).toBe(0);
  });

  it("P2: a page naming the Sources place for the Default tree takes the Sources tab to its own path", async () => {
    const w = await make(person(), { pages: [...PAGES, placePage({ place: { area: "studio", id: "sources" } })] });
    const tabs = tabsOf((await w.get(`/studio?case=${CASE_ID}`)).text);
    expect(tabs.map((t) => t.href)).toEqual([
      `/studio/model?case=${CASE_ID}`,
      `/_fixture/place?case=${CASE_ID}`,
      `/studio/pipelines?case=${CASE_ID}`,
      WORKSPACE,
      `/studio/releases?case=${CASE_ID}`,
    ]);
  });

  it("P3: a GOV.UK-only page naming Model leaves the Default Model tab alone, and on a GOV.UK app is the Model tab, which then asks the workspace for nothing", async () => {
    const govukModel = placePage({ id: "studio-model-text", path: "/_fixture/govuk-model", trees: ["govuk"], place: { area: "studio", id: "model" } });
    // The frame is both trees' since slice GS0, so the GOV.UK app draws its own frame. Model serves both trees since slice GS1, so
    // the fixture stands in for its GOV.UK half: the real page is the Default tree's alone here.
    const realModel = PAGES.find((p) => p.id === "studio-model-text") as PageModule;
    const pages = [...PAGES.filter((p) => p !== realModel), { ...realModel, trees: ["default"] as const }, govukModel];

    const onDefault = tabsOf((await (await make(person(), { pages })).get(`/studio?case=${CASE_ID}`)).text);
    expect(onDefault[0]).toMatchObject({ href: `/studio/model?case=${CASE_ID}`, opensModel: false });

    const govuk = await make(person(), { pages, tree: "govuk" });
    const onGovuk = tabsOf((await govuk.get(`/studio?case=${CASE_ID}`)).text);
    expect(onGovuk.map((t) => [t.label, t.href, t.opensModel])).toEqual([
      ["1 Model", `/_fixture/govuk-model?case=${CASE_ID}`, false],
      // Sources is a page of the GOV.UK tree since IS5b1.
      ["2 Sources", `/studio/sources?case=${CASE_ID}`, false],
      // Pipelines is a page of the GOV.UK tree since IS4a, and its tab since the owner's ruling of 30 November 2026.
      ["3 Pipelines", `/studio/pipelines?case=${CASE_ID}`, false],
      // Runs is a page of the GOV.UK tree since IS5d1.
      ["4 Runs", `/studio/runs?case=${CASE_ID}`, false],
      // Releases serves both trees since GS3.
      ["5 Releases", `/studio/releases?case=${CASE_ID}`, false],
    ]);

    // With no Model page in the GOV.UK tree, the tab goes to the workspace and asks it to open on Model: there only.
    const bare = await make(person(), { pages: PAGES.filter((p) => p !== realModel), tree: "govuk" });
    const noModel = tabsOf((await bare.get(`/studio?case=${CASE_ID}`)).text);
    expect(noModel[0]).toMatchObject({ href: WORKSPACE, opensModel: true });
    expect(noModel.slice(1).some((t) => t.opensModel)).toBe(false);
  });

  it("P4: two pages of one tree claiming the Runs place stop the start, naming both pages and the place", () => {
    // The real Runs page (slice IS5d1) is left out, so that the fixture may take its id.
    const PAGES = PAGES_BUT_RUNS;
    const first = placePage({ id: "studio-runs", path: "/_fixture/runs-one", place: { area: "studio", id: "runs" } });
    const second = placePage({ id: "studio-runs-promotions", path: "/_fixture/runs-two", place: { area: "studio", id: "runs" } });
    const start = (): unknown => build({ pages: [...PAGES, first, second] });
    expect(start).toThrow(PageRegistrationError);
    expect(start).toThrow(/studio-runs\b.*studio-runs-promotions|studio-runs-promotions.*studio-runs\b/);
    expect(start).toThrow(/the Studio place "runs"/);
    // The same pair in the GOV.UK tree is refused there too.
    const govuk = (): unknown => build({ pages: [...PAGES, { ...first, trees: ["govuk"] }, { ...second, trees: ["govuk"] }], tree: "govuk" });
    expect(govuk).toThrow(/the Studio place "runs"/);
    // Two Admin pages claiming one section likewise.
    const people = placePage({ id: "admin-proposed-types", path: "/_fixture/people", trees: ["govuk"], place: { area: "admin", id: "people" } });
    const again = placePage({ id: "studio-runs", path: "/_fixture/people-again", trees: ["govuk"], place: { area: "admin", id: "people" } });
    expect(() => build({ pages: [...PAGES, people, again], tree: "govuk" })).toThrow(/the Admin section "people"/);
  });

  it("P5: a page claiming a Studio place that is not one of the five is refused in words", () => {
    const verify = placePage({ id: "studio-verify", place: { area: "studio", id: "verify" as never } });
    const start = (): unknown => build({ pages: [...PAGES, verify] });
    expect(start).toThrow(PageRegistrationError);
    expect(start).toThrow(/"verify", which is not one of the Studio's places: model, sources, pipelines, runs or releases/);
    const area = placePage({ place: { area: "settings", id: "model" } as never });
    expect(() => build({ pages: [...PAGES, area] })).toThrow(/names the area "settings"/);
  });

  it("P6: a Default page and a GOV.UK page claiming the same place are allowed, one in each tree", () => {
    const PAGES = PAGES_BUT_RUNS;
    const defaultRuns = placePage({ id: "studio-runs", path: "/_fixture/runs", place: { area: "studio", id: "runs" } });
    const govukRuns = { ...defaultRuns, trees: ["govuk"] as const };
    expect(() => build({ pages: [...PAGES, defaultRuns, govukRuns] })).not.toThrow();
    expect(() => build({ pages: [...PAGES, defaultRuns, govukRuns], tree: "govuk" })).not.toThrow();
    // And one page serving both trees names its place once for each.
    const both = { ...defaultRuns, trees: ["default", "govuk"] as const };
    expect(placesOf([both], "default", "studio").get("runs")).toBe("/_fixture/runs");
    expect(placesOf([both], "govuk", "studio").get("runs")).toBe("/_fixture/runs");
  });

  it("P7: access control (rule 4): deriving the places asks the Conduit nothing and changes no refusal, for a person without Edit pipelines and for a case that loads into no dataset", async () => {
    const FRAME_READS = [
      "/v1/investigations",
      "/v1/me/rights",
      "/v1/me",
      "/v1/me/needs-you",
      `/v1/investigations/${CASE_ID}/ingest/recipe-registry`,
      "/v1/datasets/harbour-extract/sources",
    ].sort();
    const noEdit = await make(person({ rights: ["edit_target_model"] }));
    const page = await noEdit.get(`/studio/releases?case=${CASE_ID}`);
    expect(page.status).toBe(200);
    expect(tabsOf(page.text).map((t) => t.label)).toEqual(PLACES.map((p) => p.label));
    // The refusal words are main's (SF7): Import needs Edit pipelines.
    expect(textOf(page.text)).toContain("You need Edit pipelines. Ask an administrator to give it to you.");
    const asked = [...new Set(noEdit.conduit.calls.map((c) => c.path))].filter((p) => !p.includes("/runs") && !p.includes("release"));
    expect(asked.sort()).toEqual(FRAME_READS);

    const bare = await make(person({ cases: [caseRow({ datasets: [], dataset_ids: [] })] }));
    const none = await bare.get(`/studio?case=${CASE_ID}`);
    expect(textOf(none.text)).toContain("This case loads into no dataset");
    expect(tabsOf(none.text).map((t) => t.href)).toEqual([
      `/studio/model?case=${CASE_ID}`,
      WORKSPACE,
      `/studio/pipelines?case=${CASE_ID}`,
      WORKSPACE,
      `/studio/releases?case=${CASE_ID}`,
    ]);
    expect([...new Set(bare.conduit.calls.map((c) => c.path))].sort()).toEqual(["/v1/investigations", "/v1/me", "/v1/me/needs-you", "/v1/me/rights"]);

    // A case the person may not open reads exactly as one that does not exist, tabs and all (SF11).
    const w = await make();
    const missing = await w.get("/studio?case=case-does-not-exist");
    const hidden = await w.get("/studio?case=case-hidden");
    const strip = (html: string): string => textOf(html).replace(/case-(?:does-not-exist|hidden)/g, "case-x");
    expect(strip(hidden.text)).toBe(strip(missing.text));
  });
});
