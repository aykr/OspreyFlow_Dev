/**
 * Load data opens on a dataset of the person's unit, not through a case (owner's ruling R102; FC14; ADR-140 Amendment 25 draft,
 * decision 2). Every Load data page is keyed by `?dataset=` (a form's `dataset` field on a POST), the datasets offered are the unit's
 * (`GET /v1/datasets`), and every pipeline read goes through the dataset's twin route (`/v1/datasets/{id}/ingest/…`), never a case.
 *
 * Which test fails if the invariant is broken (rules 4 and 12):
 *  - a Load data page that still reads a case (its list, or a case's pipeline route)              -> "a person holding no case"
 *  - a dataset not in the unit's list opened, or its data shown, or a refusal that tells another
 *    unit's dataset apart from one that does not exist                                            -> "another unit's dataset"
 *  - a switch that needs a script, or carries a case                                               -> "the dataset switch"
 * The fake Conduit refuses what the real one refuses (rule 15): a twin route of a dataset not of the person's unit is 404, after the
 * route's right, exactly as for a dataset that does not exist, and a case's pipeline route is not answered at all.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { DATASET, DATASET_NAME, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const open: World[] = [];
async function make(...args: Parameters<typeof world>): Promise<World> {
  const w = await world(args[0], args[1], { tree: "govuk", ...(args[2] ?? {}) });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const REFUSED = "You can't open that dataset, or it does not exist.";
const OTHER_UNITS = "eastern-extract";
const SECOND = { id: "second-ds", name: "Second dataset (synthetic)" };
const OURS = [{ recipe_id: "r-ours", label: "Wing phone calls", dataset_id: DATASET, status: "draft", version: 1 }];
const THEIRS = [{ recipe_id: "r-theirs", label: "Eastern ledger", dataset_id: OTHER_UNITS, status: "draft", version: 1 }];

/** The main content, with the nonce and the dataset id asked for taken out. */
function mainOf(html: string, asked: string): string {
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
  return main.replace(/nonce="[^"]*"/g, 'nonce="-"').split(asked).join("ID");
}

describe("Load data keyed by the dataset (FC14, R102)", () => {
  it("a person holding no case at all opens Load data on their unit's dataset and sees its pipelines: the page reads no case", async () => {
    const w = await make(person({ cases: [], unitDatasets: [{ id: DATASET, name: DATASET_NAME }], pipelines: OURS }));
    const frame = await w.get(`/studio?dataset=${DATASET}`);
    expect(frame.status).toBe(200);
    // FE9: the bar names the dataset open; the heading is Load data's own.
    expect(frame.text).toMatch(/<h1[^>]*>Load data<\/h1>/);
    expect(frame.text).toContain(`${DATASET_NAME}</p>`);
    expect(textOf(frame.text)).toContain("1 pipeline");
    const list = await w.get(`/studio/pipelines?dataset=${DATASET}`);
    expect(list.status).toBe(200);
    expect(textOf(list.text)).toContain("Wing phone calls");
    // With no dataset named, the frame opens on the first the unit's list gives.
    const bare = await w.get("/studio");
    expect(bare.text).toContain("Harbour prison extract (synthetic)</p>");
    // No case read: not the person's cases, and no case's route.
    expect(w.conduit.calls.filter((c) => c.path.startsWith("/v1/investigations"))).toEqual([]);
    expect(w.conduit.calls.some((c) => c.path === `/v1/datasets/${DATASET}/ingest/recipe-registry`)).toBe(true);
    expect(w.conduit.calls.some((c) => c.path === "/v1/datasets")).toBe(true);
  });

  it("another unit's dataset shows the refusal words and nothing of it, the same page as a dataset that does not exist", async () => {
    const theirs = person({ cases: [], unitDatasets: [{ id: OTHER_UNITS, name: "Eastern extract (synthetic)" }], pipelines: THEIRS });
    const w = await make(person({ cases: [], unitDatasets: [{ id: DATASET, name: DATASET_NAME }], pipelines: OURS }), [theirs]);
    for (const path of ["/studio", "/studio/pipelines", "/studio/sources", "/studio/model"]) {
      const refused = await w.get(`${path}?dataset=${OTHER_UNITS}`);
      const missing = await w.get(`${path}?dataset=no-such-dataset`);
      expect(textOf(refused.text)).toContain(REFUSED);
      expect(refused.status).toBe(missing.status);
      expect(mainOf(refused.text, OTHER_UNITS)).toBe(mainOf(missing.text, "no-such-dataset"));
      for (const shown of ["Eastern extract", "Eastern ledger", "Wing phone calls"]) expect(textOf(refused.text)).not.toContain(shown);
    }
    // Nothing of the other unit's dataset is asked of the Conduit: the page knows from the unit's list that it is not one of theirs.
    expect(w.conduit.calls.filter((c) => c.path.includes(OTHER_UNITS))).toEqual([]);
    expect(w.conduit.calls.filter((c) => c.path.startsWith("/v1/investigations"))).toEqual([]);
  });

  it("the dataset switch is a GET form of the unit's datasets with a button, carrying no case: a switch is its own address", async () => {
    const w = await make(person({ cases: [], unitDatasets: [{ id: DATASET, name: DATASET_NAME }, SECOND] }));
    // A page in Load data's frame (Sources; the Pipelines page stands on its own and lists the datasets as links).
    const page = await w.get(`/studio/sources?dataset=${DATASET}&case=case-harbour`);
    const form = new JSDOM(page.text).window.document.querySelector("form#studio-switch");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/studio/sources");
    expect(form?.querySelector('[name="case"]')).toBeNull();
    const choices = [...(form?.querySelectorAll('input[name="dataset"], select[name="dataset"] option') ?? [])].map((e) => e.getAttribute("value"));
    expect(choices).toEqual([DATASET, SECOND.id]);
    expect(form?.querySelector('button[type="submit"], button:not([type])')?.textContent?.trim()).toBe("Switch dataset");
    // The switch's own address opens on the dataset it names, with no redirect through a case.
    const switched = await w.get(`/studio/sources?dataset=${SECOND.id}`);
    expect(switched.status).toBe(200);
    expect(switched.text).toContain("Second dataset (synthetic)</p>");
    // The Pipelines page, with no dataset named, lists the unit's datasets, each a link keyed by the dataset.
    const chooser = await w.get("/studio/pipelines");
    expect(chooser.text).toContain(`href="/studio/pipelines?dataset=${SECOND.id}"`);
    // An old link's case is ignored: no case is read.
    expect(w.conduit.calls.filter((c) => c.path.startsWith("/v1/investigations"))).toEqual([]);
  });

  it("the fake refuses a twin route of another unit's dataset as one that does not exist, after the route's right (rule 15)", async () => {
    const w = await make(person({ cases: [], unitDatasets: [{ id: DATASET, name: DATASET_NAME }], pipelines: OURS }));
    const ask = async (path: string, token = w.me.token): Promise<{ status: number; body: unknown }> => {
      const res = await fetch(`${w.conduit.url}${path}`, { headers: { Authorization: `Bearer ${token}` } });
      return { status: res.status, body: await res.json() };
    };
    expect((await ask(`/v1/datasets/${DATASET}/ingest/recipe-registry`)).status).toBe(200);
    const theirs = await ask(`/v1/datasets/${OTHER_UNITS}/ingest/recipe-registry`);
    expect(theirs).toEqual({ status: 404, body: { detail: "not_found" } });
    expect(await ask("/v1/datasets/no-such-dataset/ingest/recipe-registry")).toEqual(theirs);
    // A case's pipeline route is answered by no page any more, and not by the fake.
    expect((await ask("/v1/investigations/case-harbour/ingest/recipe-registry")).status).toBe(404);
    // The right first: a person without it learns nothing of the dataset.
    const w2 = await make(person({ cases: [], unitDatasets: [{ id: DATASET, name: DATASET_NAME }], rights: ["edit_target_model"] }));
    const mine = await fetch(`${w2.conduit.url}/v1/datasets/${DATASET}/ingest/recipe-registry`, { headers: { Authorization: `Bearer ${w2.me.token}` } });
    expect(mine.status).toBe(403);
    expect(((await ask("/v1/datasets")).body as { id: string }[]).map((d) => d.id)).toEqual([DATASET]);
  });
});
