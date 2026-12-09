/**
 * The Studio's frame on the GOV.UK tree (slice GS0; ADR-152 decisions 6, 7 and 12; FUNCTIONS row `studio-frame`; scenario S,
 * SF1 to SF11, whose Tree column says "Default, GOV.UK"). The same module as the Default tree's page (`studioFrame` names both
 * trees), so the same reads and refusals, drawn by `tree-govuk/studio/frame.njk` with GOV.UK markup and `studioWords.ts`' words.
 * `tests/glass_trees/test_studio_frame_scenarios.py` holds each SF row to a test of that id here and in the Default tree's file.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a page that shows another person's case, dataset or count                            -> SF11
 *  - a refusal worded differently for "not allowed" and "no such dataset"                 -> SF11
 *  - a refused pipelines read said as "try again", or a 403's detail shown                 -> SF11
 *  - a control that needs a right drawn as a live control (or a link) for someone without -> SF7 (on Releases:
 *    `studio-releases.test.ts`, since the frame alone has no such action)
 *  - a GOV.UK tab to a `/studio/…` path the GOV.UK tree does not serve                      -> SF6
 *  - a page that needs a script (a handler on the select, an inline script)               -> SF2, SF11
 * The fake Conduit is the Default tests' (`test/support/fakeConduit.ts`): it refuses as the real one does (rule 15).
 */
import { FRAME_PATHS } from "../support/frameRead.js";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { ALL_PAGES } from "../../server/allPages.js";
import { PAGES } from "../../server/pageList.js";
import type { PageModule } from "../../server/pages.js";
import { context, loadFrame, one } from "../../server/studio.js";
import { request } from "../support/http.js";
import { CASE_ID, DATASET, DATASET_NAME, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World, WorldOptions } from "../support/studioWorld.js";

const open: World[] = [];
async function make(me = person(), options: WorldOptions = {}, others: Parameters<typeof world>[1] = []): Promise<World> {
  const w = await world(me, others, { tree: "govuk", ...options });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const NO_DATASET = "Your unit has no dataset to load data into yet.";
const REFUSED_SWITCH = "You can't open that dataset, or it does not exist.";
const WORKSPACE = `/?investigation=${CASE_ID}&amp;from=case&amp;view=ingest`;
const other = (): ReturnType<typeof caseRow> =>
  caseRow({ id: "case-other", name: "Other work", datasets: ["Second dataset"], dataset_ids: ["second-ds"] });

/** The places nav's links, in order. */
/** The bar's crumbs (FE9: "Load data › {dataset}"), as words. */
function whereOf(html: string): string {
  return textOf(/<p class="app-context-bar__where">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "").replace(/\s+/g, " ");
}

/** The strip's steps (FE9): each one's words, its address (null when its page is not served) and whether it is the open page's. */
function stepsOf(html: string): { text: string; href: string | null; current: boolean }[] {
  const nav = /<nav\b[^>]*aria-label="Load data, in order"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
  return [...nav.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => {
    // Each step's caption and name; its status in words (R208 item 4) is `studio-seeded.test.ts`'s SS1 to SS4.
    const li = (m[1] as string).replace(/<span class="app-steps__status">[\s\S]*?<\/span>/, "");
    return {
      text: textOf(li).replace(/\s+/g, " ").trim(),
      href: /href="([^"]*)"/.exec(li)?.[1]?.replace(/&amp;/g, "&") ?? null,
      current: /aria-current="step"/.test(li),
    };
  });
}

/** The side navigation's groups and leaves (FE9). */
function leavesOf(html: string): { heading: string; items: { text: string; href: string | null; current: boolean }[] }[] {
  const nav = /<nav\b[^>]*aria-label="Load data(?:&#39;|')s pages"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
  // A group's name: a div since G4's frame work (the pack's sideNav), a p before it.
  const headings = [...nav.matchAll(/<(?:p|div) [^>]*id="side-nav-group-\d+">([^<]*)<\/(?:p|div)>/g)].map((m) => textOf(m[1] as string).trim());
  const lists = [...nav.matchAll(/<ul [^>]*>([\s\S]*?)<\/ul>/g)].map((m) => m[1] as string);
  return headings.map((heading, i) => ({
    heading,
    items: [...(lists[i] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => {
      const li = m[1] as string;
      // A leaf's name, without the ↗ some carry (SF17).
      return { text: textOf(li).replace(" ↗", "").trim(), href: /href="([^"]*)"/.exec(li)?.[1]?.replace(/&amp;/g, "&") ?? null, current: /aria-current="page"/.test(li) };
    }),
  }));
}

function tabsOf(html: string): { label: string; attrs: string; href: string }[] {
  const nav = /<nav aria-label="Load data places">([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
  return [...nav.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].map((m) => ({
    label: m[2] as string,
    attrs: m[1] as string,
    href: /href="([^"]*)"/.exec(m[1] as string)?.[1] ?? "",
  }));
}

/** The page with what differs between two otherwise identical answers taken out: the nonce and the case id asked for. */
function same(html: string, ...ids: string[]): string {
  let out = html.replace(/nonce="[^"]*"/g, 'nonce="-"');
  for (const id of ids) out = out.split(id).join("ID");
  return out;
}

describe("the frame on the GOV.UK tree (Scenario S, frame)", () => {
  it("SF1: with no dataset named the page opens on the first of the unit's (R102, FC14); a unit with none says so, offers none to choose, and reads nothing of a dataset", async () => {
    const w = await make();
    const res = await w.get("/studio");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<html lang="en-GB" class="govuk-template" data-tree="govuk" data-brand="govuk">/);
    // FE9: the heading is Load data's own; the bar names the dataset open.
    expect(res.text).toMatch(/<h1[^>]*>Load data<\/h1>/);
    expect(whereOf(res.text)).toContain(DATASET_NAME);
    const none = await make(person({ cases: [], unitDatasets: [] }));
    const empty = await none.get("/studio");
    expect(empty.status).toBe(200);
    expect(empty.text).toMatch(/<h1[^>]*>Load data<\/h1>/);
    expect(textOf(empty.text)).toContain(NO_DATASET);
    expect(empty.text).not.toContain("<select");
    expect(empty.text).not.toContain('name="dataset"');
    // Nothing of a dataset's: the unit's list and the person's own reads, and the frame's own (FRM1: HM2, SB2).
    expect(none.conduit.calls.filter((c) => !(FRAME_PATHS as readonly string[]).includes(c.path) && !["/v1/datasets", "/v1/me", "/v1/me/needs-you"].includes(c.path))).toEqual([]);
  });

  it("SF2: the switch is a GET form with the unit's datasets as radios (fewer than seven: REQ-006), the open one checked, and a grey button; a switch is the dataset's own address", async () => {
    const w = await make(person({ cases: [caseRow(), other()] }));
    const page = await w.get(`/studio?dataset=${DATASET}`);
    expect(page.status).toBe(200);
    const form = new JSDOM(page.text).window.document.querySelector("form#studio-switch");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/studio");
    expect(form?.querySelector("input[name='case']")).toBeNull();
    expect(form?.querySelector("legend")?.textContent?.trim()).toBe("Dataset");
    const radios = Array.from(form?.querySelectorAll("input[type='radio'][name='dataset']") ?? []);
    expect(radios.map((r) => [r.getAttribute("value"), form?.querySelector(`label[for='${r.id}']`)?.textContent?.trim(), r.hasAttribute("checked")])).toEqual([
      [DATASET, DATASET_NAME, true],
      ["second-ds", "Second dataset", false],
    ]);
    expect(form?.querySelector("select")).toBeNull();
    const button = form?.querySelector("button");
    expect(button?.textContent?.trim()).toBe("Switch dataset");
    expect(button?.className).toContain("govuk-button--secondary");
    const switched = await w.get("/studio?dataset=second-ds");
    expect(switched.status).toBe(200);
    expect(new JSDOM(switched.text).window.document.querySelector("main h1")?.textContent?.trim()).toBe("Load data");
    expect(whereOf(switched.text)).toContain("Second dataset");
  });

  it("SF2b: one dataset is named in the heading and offers no switch; seven or more are a select (REQ-006)", async () => {
    const one = await make();
    const page = await one.get(`/studio?dataset=${DATASET}`);
    expect(new JSDOM(page.text).window.document.querySelector("main h1")?.textContent?.trim()).toBe("Load data");
    expect(whereOf(page.text)).toContain(DATASET_NAME);
    expect(page.text).not.toContain('id="studio-switch"');
    const seven = Array.from({ length: 7 }, (_, n) => caseRow({ id: `case-${n}`, name: `Work ${n}`, datasets: [`Dataset ${n}`], dataset_ids: [`ds-${n}`] }));
    const many = await make(person({ cases: [caseRow(), ...seven] }));
    const form = new JSDOM((await many.get(`/studio?dataset=${DATASET}`)).text).window.document.querySelector("form#studio-switch");
    expect(form?.querySelectorAll("select[name='dataset'] option")).toHaveLength(8);
    expect(form?.querySelectorAll("input[type='radio']")).toHaveLength(0);
  });

  it("SF2: a dataset not of the unit's is an error message tied to the switch, none checked and nothing of it read; a unit with no dataset says so", async () => {
    const w = await make();
    const refused = await w.get("/studio?dataset=not-mine");
    expect(refused.status).toBe(404);
    const doc = new JSDOM(refused.text).window.document;
    expect(doc.querySelector("#studio-dataset-error")?.textContent).toContain(REFUSED_SWITCH);
    expect(doc.querySelector("form#studio-switch fieldset")?.getAttribute("aria-describedby") ?? "").toContain("studio-dataset-error");
    expect(doc.querySelector("input[name='dataset'][value='harbour-extract']")?.hasAttribute("checked")).toBe(false);
    expect(w.conduit.calls.filter((c) => c.path.includes("not-mine"))).toEqual([]);
    const bare = await make(person({ cases: [caseRow({ datasets: [], dataset_ids: [] })] }));
    const none = await bare.get(`/studio?dataset=${DATASET}`);
    expect(textOf(none.text)).toContain(REFUSED_SWITCH);
    const empty = await bare.get("/studio");
    expect(textOf(empty.text)).toContain(NO_DATASET);
    expect(empty.text).not.toContain('name="dataset"');
  });

  it("SF3: the page names the dataset what loads goes into, and no case: Load data works on a dataset of the unit (R102, FC14)", async () => {
    const w = await make();
    const res = await w.get(`/studio?dataset=${DATASET}`);
    expect(new JSDOM(res.text).window.document.querySelector("main h1")?.textContent?.trim()).toBe("Load data");
    expect(whereOf(res.text)).toContain(DATASET_NAME);
    expect(textOf(res.text)).not.toContain("Wing review");
    expect(textOf(res.text)).not.toContain("Working through the case");
  });

  it("SF4: the dataset's state is one line under the heading, in words (the design's row 2), and is not live", async () => {
    const w = await make(
      person({
        pipelines: [
          { recipe_id: "r1", status: "published", source_location: "calls.csv" },
          { recipe_id: "r2", status: "draft", source_location: "visits.csv" },
          { recipe_id: "r0", status: "superseded", source_location: "old.csv" },
        ],
        sources: [{ id: "s1", location: "calls.csv", name: "Calls" }],
        runs: { r1: [{ run_id: "x", started_at: "2026-11-20T09:05:00Z", outcome: "success" }] },
      }),
    );
    // The packs are the dataset's live model's (the case's are not Load data's to read: R102, FC14).
    w.conduit.models.set(DATASET, { live: { dataset_id: DATASET, version: 1, state: "live", packs: { niem: 1 }, extensions: [], reference_lists: [], created_at: "2026-11-01T09:00:00Z", created_by: "analyst-1", made_live_at: "2026-11-01T09:00:00Z", made_live_by: "analyst-1", reverted_from: null, revision: "rev-live" }, draft: null });
    const res = await w.get(`/studio?dataset=${DATASET}`);
    const line = new JSDOM(res.text).window.document.querySelector("main p.studio-state");
    expect(line?.textContent?.replace(/\s+/g, " ").trim()).toBe(
      // The pipelines here write nothing, so none of the fake model's three types is mapped (slice 14's count; SF4b).
      "Domain model: POLE core + Crime case analysis (NIEM) · 1 source · 1 file not registered · 2 pipelines · 1 untested · last run 20 Nov 2026, 09:05 UTC, success · 0 of 3 types mapped",
    );
    expect(res.text).not.toContain("govuk-summary-list");
    expect(res.text).not.toMatch(/http-equiv="refresh"/i);
    const empty = await make(person({ pipelines: [] }));
    expect(textOf((await empty.get(`/studio?dataset=${DATASET}`)).text)).toContain("no run yet");
    // No live model yet: the POLE core alone. Without Edit domain model the packs are not read, and the line says where they are.
    expect(textOf((await empty.get(`/studio?dataset=${DATASET}`)).text)).toContain("Domain model: POLE core ·");
    const noModel = await make(person({ rights: ["edit_pipelines"] }));
    expect(textOf((await noModel.get(`/studio?dataset=${DATASET}`)).text)).toContain("Domain model: see the domain model ·");
    expect(noModel.conduit.calls.filter((c) => c.path.endsWith("/model"))).toEqual([]);
  });

  it("SF4b: the line ends with how many of the domain model's types are mapped, read once, only for a holder of Edit pipelines (slice 14)", async () => {
    const pipeline = { recipe_id: "r1", status: "published", dataset_id: "harbour-extract", source_location: "calls.csv", row_template: { entities: [{ ref: "p", type: "Location", pole_class: "location" }], edges: [] } };
    const w = await make(person({ pipelines: [pipeline] }));
    const res = await w.get(`/studio?dataset=${DATASET}`);
    const line = new JSDOM(res.text).window.document.querySelector("main p.studio-state")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    // The fake deployment's model holds Person, Vehicle and Location; the one pipeline writes Location.
    expect(line.endsWith("· 1 of 3 types mapped")).toBe(true);
    expect(w.conduit.calls.filter((c) => c.path === "/v1/datasets/harbour-extract/ontology")).toHaveLength(1);
    // The dataset map takes the frame's read: still one.
    const m = await make(person({ pipelines: [pipeline] }));
    await m.get(`/studio/dataset-map?dataset=${DATASET}`);
    expect(m.conduit.calls.filter((c) => c.path === "/v1/datasets/harbour-extract/ontology")).toHaveLength(1);
    // Without Edit pipelines there is no count and no read.
    const no = await make(person({ rights: ["edit_target_model"], pipelines: [pipeline] }));
    const plain = await no.get(`/studio?dataset=${DATASET}`);
    expect(textOf(plain.text)).not.toMatch(/types mapped/);
    expect(no.conduit.calls.filter((c) => c.path.endsWith("/ontology"))).toEqual([]);
  });

  it("SF4: a sources read that fails is said, never shown as no sources", async () => {
    const w = await make();
    w.conduit.failing.add("/sources");
    const res = await w.get(`/studio?dataset=${DATASET}`);
    expect(textOf(res.text)).toContain("sources could not be read");
    expect(textOf(res.text)).not.toMatch(/\b0 sources\b/);
  });

  it("SF5: proposed link types waiting show inset text with the link and its tip, for this dataset's count only; a count that cannot be read is said", async () => {
    const w = await make(
      person({
        proposals: [
          { dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 2 },
          { dataset_id: "elsewhere-ds", dataset_name: "Elsewhere", to_decide: 5 },
        ],
      }),
    );
    const res = await w.get(`/studio?dataset=${DATASET}`);
    const inset = /<div class="studio-proposals-reminder">([\s\S]*?)<\/div>\s*<\/div>/.exec(res.text)?.[1] ?? "";
    expect(inset).toMatch(/<a href="[^"]*" aria-describedby="studio-proposals-tip">2 proposed link types wait for you in Proposals and versions\.<\/a>/);
    expect(inset).toContain('id="studio-proposals-tip" role="note">Analysts proposed new link types for this dataset.');
    // Another dataset's count is never summed in.
    expect(textOf(res.text)).not.toMatch(/\b7 proposed|\b5 proposed/);

    const broken = await make();
    broken.conduit.failing.add("/me/needs-you");
    const said = await broken.get(`/studio?dataset=${DATASET}`);
    expect(said.text).toContain('<p role="status">The proposed link types waiting for you could not be counted; Proposals and versions lists them.</p>');
    expect(said.text).not.toContain("studio-proposals-reminder");
  });

  it("SF6: the five steps are the strip, in order, each its caption and its page on the same dataset; step 5 waits for its page; the open page's step is marked (FE9)", async () => {
    const w = await make();
    const frame = await w.get(`/studio?dataset=${DATASET}&name=typed-text`);
    const steps = stepsOf(frame.text);
    expect(steps.map((t) => t.text)).toEqual([
      "1. What a dataset holds Domain model",
      "2. Connect, map and test Sources and pipelines",
      "3. Load, undo, promote Runs, releases and lists",
      "4. From analysts' cases Review submitted data",
      "5. Where it all came from Provenance report",
    ]);
    expect(steps.map((t) => t.href)).toEqual([
      `/studio/model?dataset=${DATASET}`,
      `/studio/sources?dataset=${DATASET}`,
      `/studio/runs?dataset=${DATASET}`,
      `/studio/runs/promotions?dataset=${DATASET}`,
      null,
    ]);
    expect(frame.text).toContain("Load data, in order:");
    expect(frame.text).not.toContain("typed-text&");
    // The frame alone is no step; the old place tabs are gone.
    expect(steps.filter((t) => t.current)).toHaveLength(0);
    expect(frame.text).not.toContain('aria-label="Load data places"');
    const runs = stepsOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text);
    expect(runs.filter((t) => t.current).map((t) => t.text)).toEqual(["3. Load, undo, promote Runs, releases and lists"]);
  });

  it("SF12: the side navigation lists the pages this tree serves, in the prototype's groups, each on the same dataset; the open one marked and not linked; a page not served is not drawn (FE9)", async () => {
    // The service's own pages: the base list and every batch's (`allPages.ts`), as `start.ts` serves them.
    const w = await make(person(), { pages: ALL_PAGES });
    const leaves = leavesOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text);
    expect(leaves.map((g) => g.heading)).toEqual(["Domain model", "Sources", "Pipelines", "Runs", "Releases", "Lists", "This dataset", "From analysts' cases"]);
    expect(leaves.flatMap((g) => g.items.map((i) => i.text))).toEqual([
      "The model: draft and make live", "Proposals and versions",
      "Sources", "The dataset map", "Connect a source", "Cloud storage and other services",
      // R125: the prototype's two source leaves, views of one source's page.
      "A source and its settings", "Profile of a source",
      "Pipeline editor", "Test before loading", "Load rules", "Markings and handling codes", "Deploy and run now",
      "Runs", "Held rows",
      "Releases",
      "Reference lists", "Screening lists",
      // R125: the prototype's This dataset group.
      "Who can work on it",
      "Promotions from cases", "Drawn merges",
    ]);
    const all = leaves.flatMap((g) => g.items);
    expect(all.filter((i) => i.current).map((i) => i.text)).toEqual(["Runs"]);
    // Each on the same dataset; Reference lists the Model page's lists view (SF18).
    for (const item of all.filter((i) => !i.current)) expect(item.href, item.text).toMatch(new RegExp(`\\?dataset=${DATASET}(&view=(lists|settings|profile|markings|access))?$`));
    // A page this tree does not serve has no leaf.
    const fewer = await make(person(), { pages: ALL_PAGES.filter((p) => p.id !== "studio-checks") });
    const names = leavesOf((await fewer.get(`/studio/runs?dataset=${DATASET}`)).text).flatMap((g) => g.items.map((i) => i.text));
    expect(names).not.toContain("Load rules");
    expect(names).toContain("Test before loading");
  });

  it("SF20: the Sources group holds A source and its settings and Profile of a source, and Pipelines holds Markings and handling codes, each a view on the same dataset, the open one marked (R125)", async () => {
    const w = await make(person(), { pages: ALL_PAGES });
    const sources = leavesOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text).find((g) => g.heading === "Sources");
    expect(sources?.items.slice(-2).map((i) => [i.text, i.href])).toEqual([
      ["A source and its settings", `/studio/sources?dataset=${DATASET}&view=settings`],
      ["Profile of a source", `/studio/sources?dataset=${DATASET}&view=profile`],
    ]);
    const open = leavesOf((await w.get(`/studio/sources?dataset=${DATASET}&view=profile`)).text).flatMap((g) => g.items).filter((i) => i.current);
    expect(open.map((i) => i.text)).toEqual(["Profile of a source"]);
    // The Pipelines group's markings leaf, after Load rules: the source's own governance form (`&view=markings`).
    const pipelines = leavesOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text).find((g) => g.heading === "Pipelines");
    expect(pipelines?.items.map((i) => i.text)).toEqual(["Pipeline editor", "Test before loading", "Load rules", "Markings and handling codes", "Deploy and run now"]);
    expect(pipelines?.items.find((i) => i.text === "Markings and handling codes")?.href).toBe(`/studio/sources?dataset=${DATASET}&view=markings`);
  });

  it("SF21: This dataset, after Lists, holds Who can work on it, a view of Load data's page on the same dataset, marked open there (R125)", async () => {
    const w = await make(person(), { pages: ALL_PAGES });
    const groups = leavesOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text);
    const at = groups.findIndex((g) => g.heading === "This dataset");
    expect(groups[at - 1]?.heading).toBe("Lists");
    expect(groups[at]?.items.map((i) => [i.text, i.href])).toEqual([["Who can work on it", `/studio?dataset=${DATASET}&view=access`]]);
    const open = leavesOf((await w.get(`/studio?dataset=${DATASET}&view=access`)).text).flatMap((g) => g.items).filter((i) => i.current);
    expect(open.map((i) => i.text)).toEqual(["Who can work on it"]);
  });

  it("SF18: Reference lists is Lists' first leaf, the Model page's lists view on the same dataset, and is the open leaf there, the model's leaf not (the conductor's FE9 list)", async () => {
    const w = await make(person(), { pages: ALL_PAGES });
    const lists = leavesOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text).find((g) => g.heading === "Lists");
    expect(lists?.items.map((i) => [i.text, i.href])).toEqual([
      ["Reference lists", `/studio/model?dataset=${DATASET}&view=lists`],
      ["Screening lists", `/studio/screening-lists?dataset=${DATASET}`],
    ]);
    const open = leavesOf((await w.get(`/studio/model?dataset=${DATASET}&view=lists`)).text).flatMap((g) => g.items).filter((i) => i.current);
    expect(open.map((i) => i.text)).toEqual(["Reference lists"]);
    const model = leavesOf((await w.get(`/studio/model?dataset=${DATASET}`)).text).flatMap((g) => g.items).filter((i) => i.current);
    expect(model.map((i) => i.text)).toEqual(["The model: draft and make live"]);
  });

  it("SF19: (C-2314) one Dataset bar above the side navigation and the content, the window's width; the heading directly over the page's own content; the state line, the help and the Needs-you note after it", async () => {
    const w = await make(person({ cases: [caseRow(), other()], proposals: [{ dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 2 }] }));
    const html = (await w.get(`/studio/runs?dataset=${DATASET}`)).text;
    const main = html.slice(html.indexOf("<main"));
    const bar = main.indexOf('class="app-dataset-bar"');
    const nav = main.indexOf('aria-label="Load data&#39;s pages"');
    const column = main.indexOf('class="govuk-grid-column-three-quarters"');
    expect(bar, "the Dataset bar").toBeGreaterThan(-1);
    expect(main.indexOf('id="studio-switch"'), "the switch in the bar").toBeGreaterThan(bar);
    expect(nav, "the bar before the navigation").toBeGreaterThan(main.indexOf('id="studio-switch"'));
    expect(column).toBeGreaterThan(nav);
    // The window's width (the theme frame's rule for a working page, Load data named: `packages/themes/govuk/frame.njk`).
    expect(html).toContain("app-width-container--full");
    // The heading, then the page's own content, with nothing of the frame's between them.
    const h1 = main.indexOf("<h1");
    const place = main.indexOf('class="studio-place"');
    const after = main.indexOf('class="studio-after"');
    expect(h1).toBeGreaterThan(column);
    expect(place).toBeGreaterThan(h1);
    expect(textOf(main.slice(main.indexOf("</h1>", h1) + 5, main.lastIndexOf("<", place))).trim()).toBe("");
    expect(after, "the frame's own parts, after the content").toBeGreaterThan(place);
    for (const [part, at] of [
      ["the state line", main.indexOf('class="studio-state"')],
      ["the help", main.indexOf('id="studio-help"')],
      ["the Needs-you note", main.indexOf("studio-proposals-reminder")],
    ] as const) {
      expect(at, part).toBeGreaterThan(after);
    }
  });

  it("SF13: the dataset bar says whose datasets they are and that Load data works on a dataset directly, not through a case (FE9)", async () => {
    const w = await make(person({ cases: [caseRow(), other()] }));
    expect(textOf((await w.get(`/studio?dataset=${DATASET}`)).text).replace(/&#39;/g, "'")).toContain(
      "Your unit's datasets. Load data works on a dataset directly, not through a case.",
    );
  });

  it("SF14: the heading is the page's own title, and the bar says Load data › the dataset, Load data a link on the same dataset (FE9)", async () => {
    const w = await make();
    const runs = (await w.get(`/studio/runs?dataset=${DATASET}`)).text;
    expect(textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(runs)?.[1] ?? "").trim()).toBe("Runs");
    const where = /<p class="app-context-bar__where">([\s\S]*?)<\/p>/.exec(runs)?.[1] ?? "";
    expect(where).toMatch(/<a href="\/studio[^"]*">Load data<\/a>/);
    // The bar says "Load data › {dataset}"; a screen reader hears a comma between the crumbs (the bar's hidden ", ").
    expect(textOf(where).replace(/\s+/g, " ")).toContain(`Load data › , ${DATASET_NAME}`);
    // The frame alone is Load data itself.
    const frame = (await w.get(`/studio?dataset=${DATASET}`)).text;
    expect(textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(frame)?.[1] ?? "").trim()).toBe("Load data");
  });

  it("SF15: the strip is the window's width under the bar, before the main landmark, its title first (FE9)", async () => {
    const w = await make();
    const html = (await w.get(`/studio/runs?dataset=${DATASET}`)).text;
    const strip = html.indexOf('aria-label="Load data, in order"');
    expect(strip).toBeGreaterThan(html.indexOf('aria-label="Where you are"'));
    expect(strip).toBeLessThan(html.indexOf("<main"));
  });

  it("SF16: no words name the five tabs that are gone: no Model tab, no 1 Model, no Pipelines tab (FE9)", async () => {
    const w = await make();
    for (const path of [`/studio?dataset=${DATASET}`, `/studio/runs?dataset=${DATASET}`, `/studio/dataset-map?dataset=${DATASET}`]) {
      const said = textOf((await w.get(path)).text);
      expect(said, path).not.toMatch(/Model tab|\b1 Model\b|Pipelines tab|Runs tab|Sources tab/);
    }
  });

  it("SF17: the leaves the prototype marks ↗ (the model, the dataset map, the pipeline editor) carry the mark, hidden from a screen reader (FE9)", async () => {
    const w = await make(person(), { pages: ALL_PAGES });
    const html = (await w.get(`/studio/runs?dataset=${DATASET}`)).text;
    for (const leaf of ["The model: draft and make live", "The dataset map", "Pipeline editor"]) {
      expect(html, leaf).toMatch(new RegExp(`>${leaf}<span aria-hidden="true"> ↗</span></a>`));
    }
    expect(html).not.toMatch(/>Sources<span aria-hidden="true"> ↗/);
  });

  it("SF8: the help is a GOV.UK details element in the page: it opens with no navigation and says the person's own roles and rights", async () => {
    const w = await make(person({ roles: ["data_engineer"] }));
    const res = await w.get(`/studio?dataset=${DATASET}`);
    const details = Array.from(new JSDOM(res.text).window.document.querySelectorAll("details")).find((d) => d.querySelector("summary")?.textContent?.trim() === "Roles, teams and Authors");
    expect(details).toBeDefined();
    const panel = details?.innerHTML ?? "";
    expect(textOf(panel)).toContain("data_engineer");
    expect(textOf(panel)).toContain("Edit domain model");
    expect(panel).not.toMatch(/<a [^>]*href="(?!#)/);
    expect(panel).not.toContain("<form");
    expect(res.text.match(/<html\b/g)).toHaveLength(1);
  });

  it("SF9: a Needs-you jump is read and shown, on the dataset it names; for one not of the unit's it says so", async () => {
    const w = await make(
      person({
        cases: [caseRow(), other()],
        proposals: [
          { dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 2 },
          { dataset_id: "second-ds", dataset_name: "Second dataset", to_decide: 1 },
        ],
      }),
    );
    const here = await w.get(`/studio?dataset=${DATASET}&opening=model`);
    expect(here.status).toBe(200);
    const status = Array.from(new JSDOM(here.text).window.document.querySelectorAll("main [role='status']")).map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(status).toContain(`Needs you sent you here: 2 proposed link types to decide in ${DATASET_NAME}. They are in Proposals and versions.`);
    const elsewhere = await w.get("/studio?opening=model&dataset=second-ds");
    expect(elsewhere.status).toBe(200);
    expect(textOf(elsewhere.text)).toContain("Needs you sent you here: 1 proposed link type to decide in Second dataset. They are in Proposals and versions.");
    const none = await w.get("/studio?opening=model&dataset=not-mine");
    expect(textOf(none.text)).toContain(REFUSED_SWITCH);
    expect(textOf(none.text)).not.toContain("Needs you sent you here");
  });

  it("SF10: a list of the unit's datasets that cannot be read is an error, never an empty Studio", async () => {
    const w = await make();
    w.conduit.planted.set("/v1/datasets", { status: 500, body: { detail: "Internal Server Error" } });
    const res = await w.get(`/studio?dataset=${DATASET}`);
    expect(res.status).toBe(200);
    expect(new JSDOM(res.text).window.document.querySelector("main [role='alert']")?.textContent).toContain("Your unit's datasets could not be read just now");
    expect(res.text).not.toContain('name="dataset"');
    expect(res.text).not.toContain('class="studio-state"');
  });
});

describe("the GOV.UK frame's access control (rules 3 and 4)", () => {
  it("SF11: a signed-out request is sent to sign-in, and nothing is asked of the Conduit", async () => {
    const w = await make();
    for (const path of ["/studio", `/studio?dataset=${DATASET}`]) {
      const res = await request(w.app).get(path);
      expect(res.status, path).toBe(302);
      expect(res.headers["location"]).toBe("/session/sign-in");
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("SF11: every read is made as the person, with nothing of the browser's: the unit's datasets, rights, me, needs-you, registry, sources, the live model and each deployed pipeline's runs", async () => {
    const w = await make(
      person({
        pipelines: [{ recipe_id: "r1", status: "published", source_location: "calls.csv" }],
        runs: { r1: [{ run_id: "x", started_at: "2026-11-20T09:05:00Z", outcome: "success" }] },
      }),
    );
    await w.get(`/studio?dataset=${DATASET}`).set("X-CSRF-Token", w.signed.csrf).set("Origin", "https://evil.test");
    const paths = [...new Set(w.conduit.calls.map((c) => c.path))].sort();
    expect(paths).toEqual(
      [
        "/v1/datasets",
        "/v1/me",
        "/v1/me/needs-you",
        "/v1/me/rights",
        // The frame's marking scheme (FRM1: SB2).
        "/v1/handling-scheme",
        `/v1/datasets/${DATASET}/ingest/recipe-registry`,
        `/v1/datasets/${DATASET}/ingest/recipes/r1/runs`,
        `/v1/datasets/${DATASET}/sources`,
        // The model's types, for the state line's count (batch 1, slice 14), as the person.
        `/v1/datasets/${DATASET}/ontology`,
        // The live model's packs, for the state line's model (R102, FC14: the case's are not read).
        `/v1/datasets/${DATASET}/model`,
        // R208 (B5 (a)): the dataset's loads, for the demo seed's record, as the person.
        `/v1/datasets/${DATASET}/loads`,
      ].sort(),
    );
    for (const call of w.conduit.calls) {
      expect(call.method, call.path).toBe("GET");
      expect(call.headers["authorization"], call.path).toBe(`Bearer ${w.me.token}`);
      expect(call.headers["cookie"]).toBeUndefined();
      expect(call.headers["x-csrf-token"]).toBeUndefined();
      expect(call.headers["origin"]).toBeUndefined();
      expect(call.url).not.toContain(w.me.token);
    }
  });

  it("SF11: another unit's dataset reads exactly as one that does not exist, byte for byte but for the nonce, and shows nothing of it", async () => {
    const hidden = caseRow({ id: "case-hidden", name: "Someone else's secret case", datasets: ["Hidden dataset"], dataset_ids: ["hidden-ds"] });
    const stranger = person({ cases: [hidden], proposals: [{ dataset_id: "hidden-ds", dataset_name: "Hidden dataset", to_decide: 7 }] });
    const w = await make(person(), {}, [stranger]);
    const missing = await w.get("/studio?dataset=ds-does-not-exist");
    const refused = await w.get("/studio?dataset=hidden-ds");
    expect(missing.status).toBe(404);
    expect(refused.status).toBe(missing.status);
    expect(same(refused.text, "hidden-ds")).toBe(same(missing.text, "ds-does-not-exist"));
    for (const page of [missing, refused]) {
      expect(page.text).not.toContain("Someone else's secret case");
      expect(page.text).not.toContain("Hidden dataset");
      expect(textOf(page.text)).not.toMatch(/\b7\b[^<]*proposed/);
    }
  });

  it("SF11: a dataset that is not the person's and one that does not exist give the same page, byte for byte but for the nonce", async () => {
    const stranger = person({ cases: [caseRow({ id: "case-x", name: "Not yours", datasets: ["Their dataset"], dataset_ids: ["their-ds"] })] });
    const w = await make(person(), {}, [stranger]);
    const theirs = await w.get("/studio?dataset=their-ds");
    const nowhere = await w.get("/studio?dataset=no-such-ds");
    expect(theirs.status).toBe(404);
    expect(same(theirs.text, "their-ds")).toBe(same(nowhere.text, "no-such-ds"));
    expect(theirs.text).not.toContain("Their dataset");
  });

  it("SF11: a refused pipelines read is said as a refusal, never as “try again”, and the Conduit's 403 detail is never shown", async () => {
    // The person holds the right, and the Conduit refuses all the same (a person without it is not asked: studioStripRights.test.ts).
    const w = await make(person({ rights: ["edit_target_model", "edit_pipelines"], pipelines: [{ recipe_id: "r1", status: "draft" }] }));
    w.conduit.planted.set(`/v1/datasets/${DATASET}/ingest/recipe-registry`, { status: 403, body: { detail: "Missing right: edit_pipelines" } });
    const res = await w.get(`/studio?dataset=${DATASET}`);
    expect(res.text).toContain('<p role="note">Reading the pipelines is not available to you: it needs rights you do not hold, or the dataset is not one of yours.</p>');
    expect(res.text).not.toContain("Missing right");
    expect(res.text).not.toContain("edit_pipelines");
    expect(textOf(res.text)).not.toContain("Try again in a few minutes");
    expect(textOf(res.text)).toContain("pipelines could not be read");
  });

  it("SF11: GET only: a POST to the frame is not answered as a page", async () => {
    const w = await make();
    expect((await w.get(`/studio?dataset=${DATASET}`)).status).toBe(200);
    const before = w.conduit.calls.length;
    const res = await w.post(`/studio?dataset=${DATASET}`, {});
    expect(res.status).toBe(404);
    expect(w.conduit.calls.length).toBe(before);
  });

  it("SF11: the page needs no script: no handler, no inline script or style, no tab stop above 0, and every control labelled", async () => {
    const w = await make(person({ proposals: [{ dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 1 }] }));
    const res = await w.get(`/studio?dataset=${DATASET}`);
    expect(res.status).toBe(200);
    expect(res.text).not.toMatch(/\son[a-z]+\s*=/i);
    expect(res.text).not.toMatch(/\sstyle\s*=/i);
    expect(res.text).not.toMatch(/javascript:/i);
    expect(res.text).not.toMatch(/tabindex="[1-9]/);
    // Every script is data, or a module file the build made: never inline code.
    for (const script of res.text.match(/<script\b[^>]*>[\s\S]*?<\/script>/g) ?? []) {
      expect(script).toMatch(/^<script type="application\/json"|^<script type="module" src="[^"]+"><\/script>$/);
    }
    for (const control of res.text.match(/<(?:select|input(?![^>]*type="hidden"))\b[^>]*>/g) ?? []) {
      const id = /id="([^"]+)"/.exec(control)?.[1];
      expect(id, control).toBeDefined();
      expect(res.text).toContain(`for="${id}"`);
    }
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.text).not.toMatch(/target model/i);
    expect(res.text).not.toMatch(/\brecipe/i);
  });
});
