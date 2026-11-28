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
 *  - a control that needs a right drawn as a live control (or a link) for someone without -> SF7
 *  - a GOV.UK tab to a `/studio/…` path the GOV.UK tree does not serve                      -> SF6
 *  - a page that needs a script (a handler on the select, an inline script)               -> SF2, SF11
 * The fake Conduit is the Default tests' (`test/support/fakeConduit.ts`): it refuses as the real one does (rule 15).
 */
import { fileURLToPath } from "node:url";

import type { RequestHandler } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import type { PageModule } from "../../server/pages.js";
import { context, loadFrame, one } from "../../server/studio.js";
import { whyNot } from "../../server/views/studioWords.js";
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

const NO_CASE = "Open a case to use the Ingest Studio: it works on the dataset the case loads into.";
const REFUSED_SWITCH = "None of your cases loads into that dataset, so the Studio cannot open on it.";
const WORKSPACE = `/?investigation=${CASE_ID}&amp;from=case&amp;view=ingest`;
const other = (): ReturnType<typeof caseRow> =>
  caseRow({ id: "case-other", name: "Other work", datasets: ["Second dataset"], dataset_ids: ["second-ds"] });

/** The places nav's links, in order. */
function tabsOf(html: string): { label: string; attrs: string; href: string }[] {
  const nav = /<nav aria-label="Ingest Studio places">([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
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
    expect(res.text).toMatch(/<html lang="en-GB" data-tree="govuk">/);
    expect(res.text).toMatch(/<h1 class="govuk-heading-l">Ingest Studio<\/h1>/);
    expect(textOf(res.text)).toContain(NO_CASE);
    expect(res.text).not.toContain("<select");
    expect(w.conduit.calls).toEqual([]);
  });

  it("SF2: the switch is a GET form with a labelled select (the open case's dataset first) and a button; a switch goes to the serving case by 303", async () => {
    const w = await make(person({ cases: [caseRow(), other()] }));
    const page = await w.get(`/studio?case=${CASE_ID}`);
    expect(page.status).toBe(200);
    const form = /<form method="get" action="\/studio" id="studio-switch"[^>]*>([\s\S]*?)<\/form>/.exec(page.text)?.[1] ?? "";
    expect(form).toContain(`<input type="hidden" name="case" value="${CASE_ID}">`);
    expect(form).toMatch(/<label class="govuk-label" for="studio-dataset">Dataset<\/label>/);
    expect(form).toMatch(/<select class="govuk-select" id="studio-dataset" name="dataset">/);
    const options = [...form.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);
    expect(options).toEqual([
      [DATASET, DATASET_NAME],
      ["second-ds", "Second dataset"],
    ]);
    expect(form).toMatch(/<option value="harbour-extract" selected>/);
    expect(form).toMatch(/<button type="submit" class="govuk-button govuk-button--secondary">Switch dataset<\/button>/);
    const switched = await w.get(`/studio?case=${CASE_ID}&dataset=second-ds`);
    expect(switched.status).toBe(303);
    expect(switched.headers["location"]).toBe("/studio?case=case-other");
  });

  it("SF2: a dataset no case of the person's loads into is an error message tied to the select, and the page stays on the open case; a case that loads into none says so", async () => {
    const w = await make();
    const refused = await w.get(`/studio?case=${CASE_ID}&dataset=not-mine`);
    expect(refused.status).toBe(200);
    expect(refused.text).toContain('<div class="govuk-form-group govuk-form-group--error">');
    expect(refused.text).toMatch(
      /<p id="studio-dataset-error" class="govuk-error-message" role="alert"><span class="govuk-visually-hidden">Error:<\/span> None of your cases loads into that dataset/,
    );
    expect(refused.text).toMatch(/<select [^>]*aria-describedby="studio-dataset-error"/);
    expect(refused.text).toMatch(/<option value="harbour-extract" selected>/);
    const bare = await make(person({ cases: [caseRow({ datasets: [], dataset_ids: [] })] }));
    const none = await bare.get(`/studio?case=${CASE_ID}`);
    expect(textOf(none.text)).toContain("This case loads into no dataset");
    expect(none.text).toMatch(/<select [^>]*disabled/);
  });

  it("SF3: the page says which case it works through and which dataset what loads goes into", async () => {
    const w = await make();
    const res = await w.get(`/studio?case=${CASE_ID}`);
    expect(res.text).toContain(`<p class="govuk-body">Working through the case “Wing review”: what loads here goes into ${DATASET_NAME}.</p>`);
  });

  it("SF4: the readiness strip is a summary list headed “Where this dataset stands”, in words, and is not live", async () => {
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
    expect(res.text).toContain('<h2 class="govuk-heading-m" id="studio-strip-title">Where this dataset stands</h2>');
    const list = /<dl class="govuk-summary-list" aria-labelledby="studio-strip-title">([\s\S]*?)<\/dl>/.exec(res.text)?.[1] ?? "";
    const rows = [...list.matchAll(/<dt class="govuk-summary-list__key">([^<]*)<\/dt><dd class="govuk-summary-list__value">([^<]*)<\/dd>/g)].map(
      (m) => [m[1], m[2]],
    );
    expect(rows).toEqual([
      ["Model", "POLE core + Crime case analysis (NIEM)"],
      ["Sources", "1 source · 1 file not registered"],
      ["Pipelines", "2 pipelines · 1 untested"],
      ["Last run", "last run 20 Nov 2026, 09:05 UTC, success"],
    ]);
    expect(res.text).not.toMatch(/http-equiv="refresh"/i);
    const empty = await make(person({ pipelines: [] }));
    expect(textOf((await empty.get(`/studio?case=${CASE_ID}`)).text)).toContain("no run yet");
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
    const inset = /<div class="govuk-inset-text studio-proposals-reminder">([\s\S]*?)<\/div>/.exec(res.text)?.[1] ?? "";
    expect(inset).toMatch(/<a class="govuk-link" href="[^"]*"[^>]*aria-describedby="studio-proposals-tip">2 proposed link types wait for you on the Model tab\.<\/a>/);
    expect(inset).toContain('id="studio-proposals-tip" role="note">Analysts proposed new link types for this dataset.');
    expect(textOf(res.text)).toContain("1 Model · 2 proposed");
    // Another dataset's count is never summed in.
    expect(textOf(res.text)).not.toMatch(/\b7 proposed|\b5 proposed/);

    const broken = await make();
    broken.conduit.failing.add("/me/needs-you");
    const said = await broken.get(`/studio?case=${CASE_ID}`);
    expect(said.text).toContain('<p class="govuk-body" role="status">The proposed link types waiting for you could not be counted; the Model tab lists them.</p>');
    expect(said.text).not.toContain("studio-proposals-reminder");
  });

  it("SF6: the five places are links in order, the open one marked; on the GOV.UK tree each goes to the workspace's Studio until its own GOV.UK page exists", async () => {
    const w = await make();
    const res = await w.get(`/studio?case=${CASE_ID}&name=typed-text`);
    const tabs = tabsOf(res.text);
    expect(tabs.map((t) => t.label)).toEqual(["1 Model", "2 Sources", "3 Pipelines", "4 Runs", "5 Releases"]);
    // No GOV.UK page of a place exists yet, so no tab points at a `/studio/…` path this tree does not serve.
    for (const tab of tabs) {
      expect(tab.href, tab.label).toBe(WORKSPACE);
      expect(tab.attrs).toContain('class="govuk-link"');
      expect(tab.attrs).not.toContain("tabindex");
      expect(tab.attrs).not.toContain("typed-text");
    }
    // Model goes to the workspace's Model while it is not a page of this tree, and asks it to open there.
    expect(tabs[0]?.attrs).toContain(`data-opens-model="${DATASET}"`);
    expect(tabs.slice(1).some((t) => t.attrs.includes("data-opens-model"))).toBe(false);
    // The frame alone has no place open.
    expect(tabs.some((t) => t.attrs.includes("aria-current"))).toBe(false);
    expect(textOf(res.text)).toContain("Choose a place to work in: Model, Sources, Pipelines, Runs or Releases.");
    // And the paths the Default tree serves are not this tree's: they answer as paths nothing serves.
    for (const path of ["/studio/model", "/studio/releases", "/studio/dataset-map"]) {
      expect((await w.get(`${path}?case=${CASE_ID}`)).status, path).toBe(404);
    }
  });

  it("SF6: a place that is a GOV.UK page (a throw-away one here) is its tab, marked when open", async () => {
    const releasesFixture: PageModule = {
      id: "studio-releases",
      path: "/_fixture/govuk-releases",
      methods: ["GET"],
      trees: ["govuk"],
      place: { area: "studio", id: "releases" },
      handler: async (req, res) => {
        const frame = await loadFrame(req, res, { path: "/_fixture/govuk-releases", place: "releases", caseId: one(req.query["case"]) });
        if (frame === "sent") return;
        res.render("studio/index", context(req, frame, { title: "Ingest Studio" }));
      },
    };
    const w = await make(person(), { pages: [...PAGES, releasesFixture] });
    const tabs = tabsOf((await w.get(`/_fixture/govuk-releases?case=${CASE_ID}`)).text);
    expect(tabs[4]?.href).toBe(`/_fixture/govuk-releases?case=${CASE_ID}`);
    expect(tabs[4]?.attrs).toContain('aria-current="page"');
    expect(tabs.filter((t) => t.attrs.includes("aria-current"))).toHaveLength(1);
  });

  it("SF7: an action that needs a right is a real disabled button with the reason as hint text tied to it; with rights unknown it is offered", async () => {
    // The frame alone has no such action (Releases' Export is GS3's): a throw-away place in the GOV.UK frame draws one with the
    // frame's own macro (`tree-govuk/studio/rights.njk`) from the rights the frame read.
    const gatedPlace: PageModule = {
      id: "studio-checks",
      path: "/_fixture/govuk-gated",
      methods: ["GET"],
      trees: ["govuk"],
      handler: (async (req, res) => {
        const frame = await loadFrame(req, res, { path: "/_fixture/govuk-gated", place: "releases", caseId: one(req.query["case"]) });
        if (frame === "sent") return;
        res.render("studio-gated", context(req, frame, { title: "Ingest Studio", why: whyNot(frame.rights, ["edit_target_model", "publish_pipelines"]) }));
      }) as RequestHandler,
    };
    const options = { pages: [...PAGES, gatedPlace], viewDirs: [fileURLToPath(new URL("../fixtures/views-govuk", import.meta.url))] };
    const w = await make(person({ rights: ["edit_pipelines"] }), options);
    const res = await w.get(`/_fixture/govuk-gated?case=${CASE_ID}`);
    const button = /<button\b[^>]*>Export<\/button>/.exec(res.text)?.[0] ?? "";
    expect(button).toMatch(/^<button type="submit" class="govuk-button" disabled aria-describedby="why-export">/);
    expect(res.text).toContain('<p id="why-export" class="govuk-hint" data-why-not>You need Edit domain model. Ask an administrator to give it to you.</p>');
    expect(res.text).not.toMatch(/<a [^>]*aria-disabled/);
    expect(res.text).not.toContain("edit_target_model");
    const unknown = await make(person(), options);
    unknown.conduit.failing.add("/me/rights");
    const offered = await unknown.get(`/_fixture/govuk-gated?case=${CASE_ID}`);
    expect(/<button\b[^>]*>Export<\/button>/.exec(offered.text)?.[0]).not.toMatch(/\bdisabled\b/);
    expect(offered.text).not.toContain("data-why-not");
  });

  it("SF8: the help is a GOV.UK details element in the page: it opens with no navigation and says the person's own roles and rights", async () => {
    const w = await make(person({ roles: ["data_engineer"] }));
    const res = await w.get(`/studio?case=${CASE_ID}`);
    const panel = /<details class="govuk-details" id="studio-help">([\s\S]*?)<\/details>/.exec(res.text)?.[1] ?? "";
    expect(panel).toContain('<summary class="govuk-details__summary"><span class="govuk-details__summary-text">Roles, teams and Authors</span></summary>');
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
    expect(here.text).toContain(
      `<div class="govuk-inset-text" role="status">Needs you sent you here: 2 proposed link types to decide in ${DATASET_NAME}. They are on 1 Model.</div>`,
    );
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
    expect(res.text).toMatch(/<div class="govuk-error-summary" role="alert">[\s\S]*Your cases could not be read just now/);
    expect(res.text).not.toContain("<select");
    expect(res.text).not.toContain("Where this dataset stands");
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
        `/v1/investigations/${CASE_ID}/ingest/recipe-registry`,
        `/v1/investigations/${CASE_ID}/ingest/recipes/r1/runs`,
        `/v1/datasets/${DATASET}/sources`,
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
    const w = await make(person({ rights: ["edit_target_model"], pipelines: [{ recipe_id: "r1", status: "draft" }] }));
    const res = await w.get(`/studio?case=${CASE_ID}`);
    expect(res.text).toContain('<p class="govuk-body" role="note">Reading the pipelines is not available to you: it needs rights you do not hold, or the dataset is not one of yours.</p>');
    expect(res.text).not.toContain("Missing right");
    expect(res.text).not.toContain("edit_pipelines");
    expect(textOf(res.text)).not.toContain("Try again in a few minutes");
    expect(textOf(res.text)).toContain("pipelines could not be read");
  });

  it("SF11: the Default tree's frame is still the Default tree's: its own layout and classes, and no GOV.UK markup", async () => {
    const w = await make(person({ proposals: [{ dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 1 }] }), { tree: "default" });
    const res = await w.get(`/studio?case=${CASE_ID}`);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('data-tree="govuk"');
    expect(res.text).not.toMatch(/class="[^"]*\bgovuk-/);
    expect(res.text).toContain('<ul aria-label="Where this dataset stands" class="studio-strip">');
    expect(res.text).toContain('<ul class="tabs">');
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
