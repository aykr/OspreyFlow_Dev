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

const NO_CASE = "Open a case to load data: it works on the dataset the case loads into.";
const REFUSED_SWITCH = "None of your cases loads into that dataset, so the Studio cannot open on it.";
const WORKSPACE = `/?investigation=${CASE_ID}&amp;from=case&amp;view=ingest`;
const other = (): ReturnType<typeof caseRow> =>
  caseRow({ id: "case-other", name: "Other work", datasets: ["Second dataset"], dataset_ids: ["second-ds"] });

/** The places nav's links, in order. */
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
  it("SF1: with no case open the page says to open one, offers no dataset to choose, and asks the Conduit nothing", async () => {
    const w = await make();
    const res = await w.get("/studio");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<html lang="en-GB" class="govuk-template" data-tree="govuk" data-brand="govuk">/);
    expect(res.text).toMatch(/<h1[^>]*>Load data<\/h1>/);
    expect(textOf(res.text)).toContain(NO_CASE);
    expect(res.text).not.toContain("<select");
    expect(res.text).not.toContain('name="dataset"');
    // Nothing of the Studio's: the frame's own two reads (FRM1: HM2, SB2) are every render's.
    expect(w.conduit.calls.filter((c) => !(FRAME_PATHS as readonly string[]).includes(c.path))).toEqual([]);
  });

  it("SF2: the switch is a GET form with the datasets as radios (fewer than seven: REQ-006), the open case's first, and a grey button; a switch goes to the serving case by 303", async () => {
    const w = await make(person({ cases: [caseRow(), other()] }));
    const page = await w.get(`/studio?case=${CASE_ID}`);
    expect(page.status).toBe(200);
    const form = new JSDOM(page.text).window.document.querySelector("form#studio-switch");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/studio");
    expect(form?.querySelector("input[type='hidden'][name='case']")?.getAttribute("value")).toBe(CASE_ID);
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
    const switched = await w.get(`/studio?case=${CASE_ID}&dataset=second-ds`);
    expect(switched.status).toBe(303);
    expect(switched.headers["location"]).toBe("/studio?case=case-other");
  });

  it("SF2b: one dataset is named in the heading and offers no switch; seven or more are a select (REQ-006)", async () => {
    const one = await make();
    const page = await one.get(`/studio?case=${CASE_ID}`);
    expect(new JSDOM(page.text).window.document.querySelector("main h1")?.textContent?.trim()).toBe(`Load data · ${DATASET_NAME}`);
    expect(page.text).not.toContain('id="studio-switch"');
    const seven = Array.from({ length: 7 }, (_, n) => caseRow({ id: `case-${n}`, name: `Work ${n}`, datasets: [`Dataset ${n}`], dataset_ids: [`ds-${n}`] }));
    const many = await make(person({ cases: [caseRow(), ...seven] }));
    const form = new JSDOM((await many.get(`/studio?case=${CASE_ID}`)).text).window.document.querySelector("form#studio-switch");
    expect(form?.querySelectorAll("select[name='dataset'] option")).toHaveLength(8);
    expect(form?.querySelectorAll("input[type='radio']")).toHaveLength(0);
  });

  it("SF2: a dataset no case of the person's loads into is an error message tied to the select, and the page stays on the open case; a case that loads into none says so", async () => {
    const w = await make();
    const refused = await w.get(`/studio?case=${CASE_ID}&dataset=not-mine`);
    expect(refused.status).toBe(200);
    const doc = new JSDOM(refused.text).window.document;
    expect(doc.querySelector("#studio-dataset-error")?.textContent).toContain("None of your cases loads into that dataset");
    expect(doc.querySelector("form#studio-switch fieldset")?.getAttribute("aria-describedby") ?? "").toContain("studio-dataset-error");
    expect(doc.querySelector("input[name='dataset'][value='harbour-extract']")?.hasAttribute("checked")).toBe(true);
    const bare = await make(person({ cases: [caseRow({ datasets: [], dataset_ids: [] })] }));
    const none = await bare.get(`/studio?case=${CASE_ID}`);
    expect(textOf(none.text)).toContain("This case loads into no dataset");
    expect(none.text).not.toContain('name="dataset"');
  });

  it("SF3: the page says which case it works through and which dataset what loads goes into", async () => {
    const w = await make();
    const res = await w.get(`/studio?case=${CASE_ID}`);
    expect(textOf(res.text)).toContain(`Working through the case “Wing review”: what loads here goes into ${DATASET_NAME}.`);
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
    const res = await w.get(`/studio?case=${CASE_ID}`);
    const line = new JSDOM(res.text).window.document.querySelector("main p.studio-state");
    expect(line?.textContent?.replace(/\s+/g, " ").trim()).toBe(
      // The pipelines here write nothing, so none of the fake model's three types is mapped (slice 14's count; SF4b).
      "Domain model: POLE core + Crime case analysis (NIEM) · 1 source · 1 file not registered · 2 pipelines · 1 untested · last run 20 Nov 2026, 09:05 UTC, success · 0 of 3 types mapped",
    );
    expect(res.text).not.toContain("govuk-summary-list");
    expect(res.text).not.toMatch(/http-equiv="refresh"/i);
    const empty = await make(person({ pipelines: [] }));
    expect(textOf((await empty.get(`/studio?case=${CASE_ID}`)).text)).toContain("no run yet");
  });

  it("SF4b: the line ends with how many of the domain model's types are mapped, read once, only for a holder of Edit pipelines (slice 14)", async () => {
    const pipeline = { recipe_id: "r1", status: "published", dataset_id: "harbour-extract", source_location: "calls.csv", row_template: { entities: [{ ref: "p", type: "Location", pole_class: "location" }], edges: [] } };
    const w = await make(person({ pipelines: [pipeline] }));
    const res = await w.get(`/studio?case=${CASE_ID}`);
    const line = new JSDOM(res.text).window.document.querySelector("main p.studio-state")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    // The fake deployment's model holds Person, Vehicle and Location; the one pipeline writes Location.
    expect(line.endsWith("· 1 of 3 types mapped")).toBe(true);
    expect(w.conduit.calls.filter((c) => c.path === "/v1/datasets/harbour-extract/ontology")).toHaveLength(1);
    // The dataset map takes the frame's read: still one.
    const m = await make(person({ pipelines: [pipeline] }));
    await m.get(`/studio/dataset-map?case=${CASE_ID}`);
    expect(m.conduit.calls.filter((c) => c.path === "/v1/datasets/harbour-extract/ontology")).toHaveLength(1);
    // Without Edit pipelines there is no count and no read.
    const no = await make(person({ rights: ["edit_target_model"], pipelines: [pipeline] }));
    const plain = await no.get(`/studio?case=${CASE_ID}`);
    expect(textOf(plain.text)).not.toMatch(/types mapped/);
    expect(no.conduit.calls.filter((c) => c.path.endsWith("/ontology"))).toEqual([]);
  });

  it("SF4: a sources read that fails is said, never shown as no sources", async () => {
    const w = await make();
    w.conduit.failing.add("/sources");
    const res = await w.get(`/studio?case=${CASE_ID}`);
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
    const res = await w.get(`/studio?case=${CASE_ID}`);
    const inset = /<div class="studio-proposals-reminder">([\s\S]*?)<\/div>\s*<\/div>/.exec(res.text)?.[1] ?? "";
    expect(inset).toMatch(/<a href="[^"]*" aria-describedby="studio-proposals-tip">2 proposed link types wait for you on the Model tab\.<\/a>/);
    expect(inset).toContain('id="studio-proposals-tip" role="note">Analysts proposed new link types for this dataset.');
    expect(textOf(res.text)).toContain("1 Model · 2 proposed");
    // Another dataset's count is never summed in.
    expect(textOf(res.text)).not.toMatch(/\b7 proposed|\b5 proposed/);

    const broken = await make();
    broken.conduit.failing.add("/me/needs-you");
    const said = await broken.get(`/studio?case=${CASE_ID}`);
    expect(said.text).toContain('<p role="status">The proposed link types waiting for you could not be counted; the Model tab lists them.</p>');
    expect(said.text).not.toContain("studio-proposals-reminder");
  });

  it("SF6: the five places are links in order, the open one marked; on the GOV.UK tree a place goes to its GOV.UK page (Releases, since GS3; Sources, since IS5b1) and the others to the workspace's Studio", async () => {
    const w = await make();
    const res = await w.get(`/studio?case=${CASE_ID}&name=typed-text`);
    const tabs = tabsOf(res.text);
    expect(tabs.map((t) => t.label)).toEqual(["1 Model", "2 Sources", "3 Pipelines", "4 Runs", "5 Releases"]);
    // Model, Sources, Pipelines, Runs and Releases are GOV.UK pages (slices GS1, IS5b1, IS4a, IS5d1 and GS3).
    expect(tabs.map((t) => t.href)).toEqual([`/studio/model?case=${CASE_ID}`, `/studio/sources?case=${CASE_ID}`, `/studio/pipelines?case=${CASE_ID}`, `/studio/runs?case=${CASE_ID}`, `/studio/releases?case=${CASE_ID}`]);
    for (const tab of tabs) {
      expect(tab.attrs).toMatch(/^href="/);
      expect(tab.attrs).not.toContain("tabindex");
      expect(tab.attrs).not.toContain("typed-text");
    }
    // Model is a page of this tree, so no tab asks the workspace to open on it.
    expect(tabs.some((t) => t.attrs.includes("data-opens-model"))).toBe(false);
    // The frame alone has no place open.
    expect(tabs.some((t) => t.attrs.includes("aria-current"))).toBe(false);
    expect(textOf(res.text)).toContain("Choose a place to work in: Model, Sources, Pipelines, Runs or Releases.");
  });

  it("SF6: a place that is a GOV.UK page (a throw-away one here) is its tab, marked when open", async () => {
    const runsFixture: PageModule = {
      id: "studio-runs",
      path: "/_fixture/govuk-runs",
      methods: ["GET"],
      trees: ["govuk"],
      place: { area: "studio", id: "runs" },
      handler: async (req, res) => {
        const frame = await loadFrame(req, res, { path: "/_fixture/govuk-runs", place: "runs", caseId: one(req.query["case"]) });
        if (frame === "sent") return;
        res.render("studio/index", context(req, frame, { title: "Ingest Studio" }));
      },
    };
    // The real Runs page (slice IS5d1) is left out, so that the throw-away one may take its place and its id.
    const w = await make(person(), { pages: [...PAGES.filter((p) => p.id !== "studio-runs"), runsFixture] });
    const tabs = tabsOf((await w.get(`/_fixture/govuk-runs?case=${CASE_ID}`)).text);
    expect(tabs[3]?.href).toBe(`/_fixture/govuk-runs?case=${CASE_ID}`);
    expect(tabs[3]?.attrs).toContain('aria-current="page"');
    expect(tabs.filter((t) => t.attrs.includes("aria-current"))).toHaveLength(1);
  });

  it("SF8: the help is a GOV.UK details element in the page: it opens with no navigation and says the person's own roles and rights", async () => {
    const w = await make(person({ roles: ["data_engineer"] }));
    const res = await w.get(`/studio?case=${CASE_ID}`);
    const details = Array.from(new JSDOM(res.text).window.document.querySelectorAll("details")).find((d) => d.querySelector("summary")?.textContent?.trim() === "Roles, teams and Authors");
    expect(details).toBeDefined();
    const panel = details?.innerHTML ?? "";
    expect(textOf(panel)).toContain("data_engineer");
    expect(textOf(panel)).toContain("Edit domain model");
    expect(panel).not.toMatch(/<a [^>]*href="(?!#)/);
    expect(panel).not.toContain("<form");
    expect(res.text.match(/<html\b/g)).toHaveLength(1);
  });

  it("SF9: a Needs-you jump is read and shown; for another dataset it opens the case that serves it, and for none it says so", async () => {
    const w = await make(
      person({
        cases: [caseRow(), other()],
        proposals: [
          { dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 2 },
          { dataset_id: "second-ds", dataset_name: "Second dataset", to_decide: 1 },
        ],
      }),
    );
    const here = await w.get(`/studio?case=${CASE_ID}&opening=model&dataset=${DATASET}`);
    expect(here.status).toBe(200);
    const status = Array.from(new JSDOM(here.text).window.document.querySelectorAll("main [role='status']")).map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(status).toContain(`Needs you sent you here: 2 proposed link types to decide in ${DATASET_NAME}. They are on 1 Model.`);
    const elsewhere = await w.get(`/studio?case=${CASE_ID}&opening=model&dataset=second-ds`);
    expect(elsewhere.status).toBe(303);
    expect(elsewhere.headers["location"]).toBe("/studio?case=case-other&opening=model&dataset=second-ds");
    const none = await w.get(`/studio?case=${CASE_ID}&opening=model&dataset=not-mine`);
    expect(textOf(none.text)).toContain(REFUSED_SWITCH);
    expect(textOf(none.text)).not.toContain("Needs you sent you here");
  });

  it("SF10: a case list that cannot be read is an error, never an empty Studio", async () => {
    const w = await make();
    w.conduit.failing.add("/v1/investigations");
    const res = await w.get(`/studio?case=${CASE_ID}`);
    expect(res.status).toBe(200);
    expect(new JSDOM(res.text).window.document.querySelector("main [role='alert']")?.textContent).toContain("Your cases could not be read just now");
    expect(res.text).not.toContain('name="dataset"');
    expect(res.text).not.toContain('class="studio-state"');
  });
});

describe("the GOV.UK frame's access control (rules 3 and 4)", () => {
  it("SF11: a signed-out request is sent to sign-in, and nothing is asked of the Conduit", async () => {
    const w = await make();
    for (const path of ["/studio", `/studio?case=${CASE_ID}`]) {
      const res = await request(w.app).get(path);
      expect(res.status, path).toBe(302);
      expect(res.headers["location"]).toBe("/session/sign-in");
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("SF11: every read is made as the person, with nothing of the browser's: the cases, rights, me, needs-you, registry, sources and each deployed pipeline's runs", async () => {
    const w = await make(
      person({
        pipelines: [{ recipe_id: "r1", status: "published", source_location: "calls.csv" }],
        runs: { r1: [{ run_id: "x", started_at: "2026-11-20T09:05:00Z", outcome: "success" }] },
      }),
    );
    await w.get(`/studio?case=${CASE_ID}`).set("X-CSRF-Token", w.signed.csrf).set("Origin", "https://evil.test");
    const paths = [...new Set(w.conduit.calls.map((c) => c.path))].sort();
    expect(paths).toEqual(
      [
        "/v1/investigations",
        "/v1/me",
        "/v1/me/needs-you",
        "/v1/me/rights",
        // The frame's marking scheme (FRM1: SB2).
        "/v1/handling-scheme",
        `/v1/investigations/${CASE_ID}/ingest/recipe-registry`,
        `/v1/investigations/${CASE_ID}/ingest/recipes/r1/runs`,
        `/v1/datasets/${DATASET}/sources`,
        // The model's types, for the state line's count (batch 1, slice 14), as the person.
        `/v1/datasets/${DATASET}/ontology`,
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

  it("SF11: a case the person may not open reads exactly as one that does not exist, byte for byte but for the nonce, and shows nothing of it", async () => {
    const hidden = caseRow({ id: "case-hidden", name: "Someone else's secret case", datasets: ["Hidden dataset"], dataset_ids: ["hidden-ds"] });
    const stranger = person({ cases: [hidden], proposals: [{ dataset_id: "hidden-ds", dataset_name: "Hidden dataset", to_decide: 7 }] });
    const w = await make(person(), {}, [stranger]);
    const missing = await w.get("/studio?case=case-does-not-exist");
    const refused = await w.get("/studio?case=case-hidden");
    expect(missing.status).toBe(200);
    expect(refused.status).toBe(missing.status);
    expect(same(refused.text, "case-hidden")).toBe(same(missing.text, "case-does-not-exist"));
    for (const page of [missing, refused]) {
      expect(page.text).not.toContain("Someone else's secret case");
      expect(page.text).not.toContain("Hidden dataset");
      expect(textOf(page.text)).not.toMatch(/\b7\b[^<]*proposed/);
    }
  });

  it("SF11: a dataset that is not the person's and one that does not exist give the same page, byte for byte but for the nonce", async () => {
    const stranger = person({ cases: [caseRow({ id: "case-x", name: "Not yours", datasets: ["Their dataset"], dataset_ids: ["their-ds"] })] });
    const w = await make(person(), {}, [stranger]);
    const theirs = await w.get(`/studio?case=${CASE_ID}&dataset=their-ds`);
    const nowhere = await w.get(`/studio?case=${CASE_ID}&dataset=no-such-ds`);
    expect(theirs.status).toBe(200);
    expect(same(theirs.text)).toBe(same(nowhere.text));
    expect(theirs.text).not.toContain("Their dataset");
  });

  it("SF11: a refused pipelines read is said as a refusal, never as “try again”, and the Conduit's 403 detail is never shown", async () => {
    // The person holds the right, and the Conduit refuses all the same (a person without it is not asked: studioStripRights.test.ts).
    const w = await make(person({ rights: ["edit_target_model", "edit_pipelines"], pipelines: [{ recipe_id: "r1", status: "draft" }] }));
    w.conduit.planted.set(`/v1/investigations/${CASE_ID}/ingest/recipe-registry`, { status: 403, body: { detail: "Missing right: edit_pipelines" } });
    const res = await w.get(`/studio?case=${CASE_ID}`);
    expect(res.text).toContain('<p role="note">Reading the pipelines is not available to you: it needs rights you do not hold, or the dataset is not one of yours.</p>');
    expect(res.text).not.toContain("Missing right");
    expect(res.text).not.toContain("edit_pipelines");
    expect(textOf(res.text)).not.toContain("Try again in a few minutes");
    expect(textOf(res.text)).toContain("pipelines could not be read");
  });

  it("SF11: GET only: a POST to the frame is not answered as a page", async () => {
    const w = await make();
    expect((await w.get(`/studio?case=${CASE_ID}`)).status).toBe(200);
    const before = w.conduit.calls.length;
    const res = await w.post(`/studio?case=${CASE_ID}`, {});
    expect(res.status).toBe(404);
    expect(w.conduit.calls.length).toBe(before);
  });

  it("SF11: the page needs no script: no handler, no inline script or style, no tab stop above 0, and every control labelled", async () => {
    const w = await make(person({ proposals: [{ dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 1 }] }));
    const res = await w.get(`/studio?case=${CASE_ID}`);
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
