/**
 * The domain model's version history on the GOV.UK Model page (slice IS2c1; scenario ML, ML14 to ML19; ADR-152 decision 11 row X6):
 * the Model page's own view, `GET /studio/model?case=…&view=versions`, and *Open a draft from this version*, `POST /studio/model`
 * with `action=revert`. It reads `GET /v1/datasets/{id}/model/versions` and `GET …/model`, and posts `POST …/model/revert`.
 * `tests/glass_trees/test_govuk_model_live_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the table without its caption, headers or row headers, or a draft listed as a version  -> ML14
 *  - a version from the page's own list sent, not the row's                                 -> ML15
 *  - the form drawn with a draft open, and the 409 left to say it                           -> ML16
 *  - the Conduit's refusal said in the page's words                                         -> ML17
 *  - a version, count or id shown to someone the Conduit refused                           -> ML18
 *  - a failed read drawn as "no versions"                                                   -> ML19
 * The fake Conduit refuses as the routes do, in their order (`test/support/modelLiveConduit.ts`, rule 15). Synthetic: suppliers.
 */
import { afterEach, describe, expect, it } from "vitest";

import type { FakeModel } from "../support/fakeConduit.js";
import { LIVE_WORDS } from "../support/modelLiveConduit.js";
import { CASE_ID, DATASET, DATASET_NAME, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const open: World[] = [];
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const ME = "alice-1";
const MODEL = `/studio/model?case=${CASE_ID}`;
const VIEW = `/studio/model?case=${CASE_ID}&view=versions`;
const REFUSED = "The domain model is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const UNREADABLE = "The version history could not be read just now. Try again in a few minutes.";

function ext(name: string): Record<string, unknown> {
  return { name, kind: "entity_type", on_type: null, added_in: 1, retired_in: null, pole_class: "organisation", identifiers: [], matching: null, value_type: null, indexed: false };
}
function version(over: Partial<FakeModel>): FakeModel {
  return {
    dataset_id: DATASET,
    version: 3,
    state: "live",
    packs: {},
    extensions: [ext("Supplier")],
    reference_lists: [],
    created_at: "2026-11-20T09:30:00Z",
    created_by: "bob-2",
    made_live_at: "2026-11-21T10:00:00Z",
    made_live_by: "bob-2",
    reverted_from: null,
    revision: "rev-1",
    ...over,
  };
}
const LIVE = (): FakeModel => version({ extensions: [ext("Supplier"), ext("Depot")], packs: { niem: 2 } });
const V2 = (): FakeModel => version({ version: 2, state: "previous", packs: { fibo: 1 }, made_live_at: "2026-11-10T10:00:00Z", made_live_by: "carol-3" });
const V1 = (): FakeModel => version({ version: 1, state: "previous", extensions: [], made_live_at: "2026-11-01T10:00:00Z", made_live_by: "sys-1" });

async function make(seed: { draft?: FakeModel | null; live?: FakeModel | null; previous?: FakeModel[] } = {}, over: Parameters<typeof person>[0] = {}): Promise<World> {
  const w = await world(person({ id: ME, ...over }), [], { tree: "govuk" });
  open.push(w);
  w.conduit.models.set(DATASET, { live: seed.live === undefined ? LIVE() : seed.live, draft: seed.draft ?? null });
  w.conduit.makeLive.previous.set(DATASET, seed.previous ?? [V2(), V1()]);
  return w;
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
function placeOf(html: string): string {
  const found = /<div class="studio-place">([\s\S]*?)<\/div>\s*(?:<\/main>|$)/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary" role="alert">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const reads = (w: World) => w.conduit.calls.filter((c) => c.method === "GET" && c.path.endsWith("/model/versions"));
const reverts = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/model/revert"));
const revert = (w: World, fields: Record<string, string> = {}, csrf?: string | false) => w.post("/studio/model", { case: CASE_ID, action: "revert", version: "2", ...fields }, csrf);
const formsOf = (html: string): string[] => [...html.matchAll(/<form method="post" action="\/studio\/model" class="revert"[\s\S]*?<\/form>/g)].map((m) => m[0]);

interface Table {
  caption: string;
  head: string[];
  rows: { header: string; cells: string[] }[];
}
function tableOf(html: string): Table | null {
  const t = /<table class="govuk-table">([\s\S]*?)<\/table>/.exec(html)?.[1];
  if (t === undefined) return null;
  return {
    caption: textOf(/<caption[^>]*>([\s\S]*?)<\/caption>/.exec(t)?.[1] ?? ""),
    head: [...(/<thead[^>]*>([\s\S]*?)<\/thead>/.exec(t)?.[1] ?? "").matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string)),
    rows: [...(/<tbody[^>]*>([\s\S]*?)<\/tbody>/.exec(t)?.[1] ?? "").matchAll(/<tr class="govuk-table__row">([\s\S]*?)<\/tr>/g)].map((m) => ({
      header: textOf(/<th scope="row"[^>]*>([\s\S]*?)<\/th>/.exec(m[1] as string)?.[1] ?? ""),
      cells: [...(m[1] as string).matchAll(/<td class="govuk-table__cell">([\s\S]*?)<\/td>/g)].map((c) => textOf(c[1] as string)),
    })),
  };
}

describe("the domain model's version history on the GOV.UK Model page (Scenario ML)", () => {
  it("ML14: the versions are a GOV.UK table, newest first, linked from the live model, and a draft is never one of them", async () => {
    const w = await make({ draft: version({ version: 4, state: "draft", made_live_at: null, made_live_by: null }) });
    const model = await w.get(MODEL);
    const link = /<a class="govuk-link" href="([^"]*)">See the version history<\/a>/.exec(placeOf(model.text));
    expect(link?.[1]?.replace(/&amp;/g, "&")).toBe(VIEW);
    const res = await w.get(VIEW);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<html lang="en-GB" class="govuk-template" data-tree="govuk">/);
    const table = tableOf(placeOf(res.text));
    expect(table?.caption).toBe("Versions of the domain model, newest first");
    expect(table?.head).toEqual(["Version", "State", "Made live by", "When", "What it holds"]);
    expect(table?.rows.map((r) => r.header)).toEqual(["Version 3", "Version 2", "Version 1"]);
    expect(table?.rows[0]?.cells.slice(0, 3)).toEqual(["Live", "bob-2", "21 November 2026 at 10:00 UTC"]);
    expect(table?.rows[0]?.cells[3]).toBe("Packs: niem 2. Types: Supplier, Depot.");
    expect(table?.rows[1]?.cells[0]).toBe("Previous version");
    expect(table?.rows[2]?.cells[3]).toBe("Packs: none, the POLE core alone. Types: none of its own.");
    expect(textOf(placeOf(res.text))).not.toContain("Version 4");
    expect(reads(w)).toHaveLength(1);
  });

  it("ML15: Open a draft from this version sends exactly that row's version, and the Model page's banner says what was opened", async () => {
    const w = await make();
    const view = await w.get(VIEW);
    const forms = formsOf(placeOf(view.text));
    expect(forms).toHaveLength(2);
    expect(forms[0]).toContain('<input type="hidden" name="action" value="revert">');
    expect(forms[0]).toContain('<input type="hidden" name="version" value="2">');
    expect(forms[0]).toContain("Open a draft from version 2");
    expect(forms[1]).toContain('<input type="hidden" name="version" value="1">');
    expect(forms.join("")).toContain('name="_csrf"');
    const res = await revert(w, { version: "1" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(MODEL);
    expect(reverts(w).map((c) => JSON.parse(c.body))).toEqual([{ version: 1 }]);
    expect(bannerOf((await w.get(MODEL)).text)).toContain("A draft was opened from version 1. It goes live as version 4 when made live.");
    expect(w.conduit.models.get(DATASET)?.draft?.reverted_from).toBe(1);
  });

  it("ML16: with a draft open no form is offered, and a sentence says why", async () => {
    const w = await make({ draft: version({ version: 4, state: "draft", made_live_at: null, made_live_by: null }) });
    const res = await w.get(VIEW);
    expect(formsOf(placeOf(res.text))).toEqual([]);
    expect(textOf(placeOf(res.text))).toContain("A draft is open (version 4): make it live or discard it before opening a draft from an earlier version.");
  });

  it("ML17: a revert the Conduit refuses is said in its words, and nothing is opened", async () => {
    // A draft opened meanwhile, after the page was read.
    const w = await make();
    await w.get(VIEW);
    w.conduit.models.set(DATASET, { live: LIVE(), draft: version({ version: 4, state: "draft" }) });
    const raced = await revert(w);
    expect(raced.status).toBe(409);
    expect(summaryOf(raced.text)).toContain(LIVE_WORDS.second(4));
    expect(formsOf(placeOf(raced.text))).toEqual([]);
    // A version that is not a previous one (forged).
    const forged = await make();
    const res = await revert(forged, { version: "3" });
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toContain(LIVE_WORDS.noEarlier(3));
    expect(forged.conduit.models.get(DATASET)?.draft).toBeNull();
    // No live model yet.
    const none = await make({ live: null, previous: [] });
    const first = await revert(none, { version: "1" });
    expect(first.status).toBe(409);
    expect(summaryOf(first.text)).toContain(LIVE_WORDS.noModelYet);
    expect(textOf(placeOf((await none.get(VIEW)).text))).toContain("No version of this domain model has been made live yet.");
  });

  it("ML18: without the right, for a dataset not theirs and for one that does not exist, one sentence and nothing else; a forged revert is refused by the Conduit", async () => {
    const noRight = await make({}, { rights: ["edit_pipelines"] });
    const refused = await noRight.get(VIEW);
    expect(textOf(placeOf(refused.text))).toContain(REFUSED);
    expect(placeOf(refused.text)).not.toMatch(/Version \d|Previous version|<table/);
    expect(refused.text).not.toContain("right_required");
    const forged = await revert(noRight);
    expect(reverts(noRight)).toHaveLength(1);
    expect(textOf(placeOf(forged.text))).toContain(REFUSED);
    expect(noRight.conduit.models.get(DATASET)?.draft).toBeNull();

    const denied = await make({}, { datasetsDenied: [DATASET] });
    const theirs = await denied.get(VIEW);
    const ghost = await make({}, { cases: [caseRow({ dataset_ids: ["no-such-ds"], datasets: [DATASET_NAME] })], datasetsDenied: ["no-such-ds"] });
    const nowhere = await ghost.get(VIEW);
    for (const page of [theirs, nowhere]) {
      expect(textOf(placeOf(page.text))).toContain(REFUSED);
      expect(placeOf(page.text)).not.toMatch(/Version \d|<table/);
    }
    const plain = (html: string): string =>
      html
        .replace(/nonce="[^"]*"/g, "")
        .replace(/<meta name="csrf-token" content="[^"]*">/, "")
        .replace(/name="_csrf" value="[^"]*"/g, "")
        .split("no-such-ds")
        .join(DATASET);
    expect(plain(theirs.text)).toBe(plain(nowhere.text));
    // No anti-forgery token: refused before the Conduit is asked.
    const w = await make();
    expect((await revert(w, {}, false)).status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
  });

  it("ML19: a versions read that failed is an alert, never 'no versions', and no form is offered", async () => {
    const w = await make();
    w.conduit.failing.add("/model/versions");
    const res = await w.get(VIEW);
    expect(res.status).toBe(502);
    expect(summaryOf(res.text)).toContain(UNREADABLE);
    expect(formsOf(placeOf(res.text))).toEqual([]);
    expect(textOf(placeOf(res.text))).not.toContain("No version of this domain model");
    const down = await make();
    down.conduit.failing.add("/model/revert");
    const failed = await revert(down);
    expect(failed.status).toBe(502);
    expect(summaryOf(failed.text)).toContain("No draft could be opened just now. Nothing was changed. Try again in a few minutes.");
  });

  it("the view is the GOV.UK tree's alone: the Default tree draws the Model page and refuses the action", async () => {
    const w = await world(person({ id: ME }), [], {});
    open.push(w);
    w.conduit.models.set(DATASET, { live: LIVE(), draft: null });
    const res = await w.get(VIEW);
    expect(res.text).not.toContain("Version history");
    expect(reads(w)).toEqual([]);
    expect((await revert(w)).status).toBe(400);
    expect(reverts(w)).toEqual([]);
  });
});
