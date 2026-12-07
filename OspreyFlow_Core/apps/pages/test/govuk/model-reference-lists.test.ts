/**
 * A dataset's reference lists on the GOV.UK Model page (slice IS2c2; scenario ML, ML22 to ML28; ADR-152 decision 11 row X6; the
 * owner's O9 (a), 29 November 2026): the Model page's own view, `GET /studio/model?case=…&view=lists`, *Add a list* (`action=add-list`,
 * sent on as `POST /v1/datasets/{id}/reference-lists`, with no Make live) and *Give it rows* (`action=list-rows`, sent on as
 * `POST …/reference-lists/{list_id}/import` with the location of one of the dataset's own files; never an upload).
 * `tests/glass_trees/test_govuk_model_live_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a deployment-wide list drawn in the table with its rows' version                      -> ML22
 *  - a list added with anything but its name and key column, or an empty one sent          -> ML23
 *  - the name sent again on a later import, or a file's path drawn in the page             -> ML24
 *  - a forged file imported, or its refusal in the page's words                            -> ML25
 *  - both forms drawn for a person with one right                                          -> ML26
 *  - a list named, counted or versioned to someone the Conduit refused                     -> ML27
 *  - a failed read drawn as "no lists"                                                     -> ML28
 * The fake Conduit refuses as the routes do, in their order (`test/support/modelLiveConduit.ts`, rule 15). Synthetic: depots.
 */
import { afterEach, describe, expect, it } from "vitest";

import { LIST_WORDS } from "../support/modelLiveConduit.js";
import type { FakeOwnList } from "../support/modelLiveConduit.js";
import { CASE_ID, DATASET, DATASET_NAME, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const open: World[] = [];
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const ME = "alice-1";
const MODEL = `/studio/model?dataset=${DATASET}`;
const VIEW = `/studio/model?dataset=${DATASET}&view=lists`;
const REFUSED = "The domain model is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const DEPOTS_FILE = `/ingest/uploaded/${DATASET}/depots.csv`;

function lists(): FakeOwnList[] {
  return [
    {
      id: "rl-suppliers", name: "Suppliers", key_column: "supplier_ref", version: 2, rows: "supplier_ref\nS1\nS2\nS3\n",
      changed_at: "2026-12-02T10:15:00Z", used_by: ["Orders with suppliers", "Supplier names"],
    },
    { id: "rl-depots", name: "Depots", key_column: "depot_code", version: null, used_by: ["Depot names"] },
  ];
}

async function make(over: Parameters<typeof person>[0] = {}, seed: { lists?: FakeOwnList[] } = {}): Promise<World> {
  const w = await world(person({ id: ME, ...over }), [], { tree: "govuk" });
  open.push(w);
  w.conduit.models.set(DATASET, { live: null, draft: null });
  w.conduit.lists.own.set(DATASET, seed.lists ?? lists());
  w.conduit.lists.subscribed.set(DATASET, [{ id: "dl-clients", name: "Client list", version: 7 }]);
  w.conduit.lists.files.set(DATASET, [
    { name: "depots.csv", source_location: DEPOTS_FILE, text: "depot_code,depot_name\nD1,North\nD2,South\n" },
    { name: "suppliers.csv", source_location: `/ingest/uploaded/${DATASET}/suppliers.csv`, text: "supplier_ref\nS1\n" },
  ]);
  return w;
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
function placeOf(html: string): string {
  const found = /<div class="studio-place">([\s\S]*?)<\/div>\s*<div class="studio-after">/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary" role="alert">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const creates = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && /\/reference-lists$/.test(c.path));
const imports = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && /\/reference-lists\/[^/]+\/import$/.test(c.path));
const addList = (w: World, fields: Record<string, string> = {}, csrf?: string | false) =>
  w.post("/studio/model", { dataset: DATASET, action: "add-list", name: "Vehicles", key_column: "vehicle_ref", ...fields }, csrf);
const giveRows = (w: World, fields: Record<string, string> = {}, csrf?: string | false) =>
  w.post("/studio/model", { dataset: DATASET, action: "list-rows", list: "rl-depots", file: "depots.csv", ...fields }, csrf);
const addFormOf = (html: string): string => /<form method="post" action="\/studio\/model" id="add-list"[\s\S]*?<\/form>/.exec(html)?.[0] ?? "";
const rowFormsOf = (html: string): string[] => [...html.matchAll(/<form method="post" action="\/studio\/model" class="list-rows"[\s\S]*?<\/form>/g)].map((m) => m[0]);

function tableOf(html: string): { caption: string; head: string[]; rows: { header: string; cells: string[] }[] } | null {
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

describe("a dataset's reference lists on the GOV.UK Model page (Scenario ML)", () => {
  it("ML22: the dataset's own lists are a GOV.UK table; the deployment-wide lists it subscribes to are only named", async () => {
    const w = await make();
    const model = await w.get(MODEL);
    // The Model step's Reference lists panel links to them (batch 1, slice 15).
    const link = /<a href="([^"]*)">Reference lists, and adding one from a file<\/a>/.exec(placeOf(model.text));
    expect(link?.[1]?.replace(/&amp;/g, "&")).toBe(VIEW);
    const res = await w.get(VIEW);
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    // The leaf's own heading, as the prototype draws it (the leaves review's S1, found in the pairs): Reference lists, once.
    expect(textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Reference lists");
    expect(res.text.match(/>\s*Reference lists\s*<\/h[1-6]>/g)).toHaveLength(1);
    const table = tableOf(place);
    expect(table?.caption).toBe("The dataset's own lists");
    // R125: the prototype's columns, List, Rows, Used by and Changed (the leaves review's S2).
    expect(table?.head).toEqual(["List", "Rows", "Used by", "Changed"]);
    expect(table?.rows).toEqual([
      { header: "Depots", cells: ["No rows yet", "1 pipeline: Depot names", "Not yet"] },
      { header: "Suppliers", cells: ["3", "2 pipelines: Orders with suppliers, Supplier names", "2 December 2026"] },
    ]);
    expect(textOf(place)).toContain("It also reads the deployment-wide lists it subscribes to: Client list.");
    expect(place).not.toMatch(/Client list[^<]*<\/th>|Version 7/);
  });

  it("ML23: Add a list sends exactly its name and key column, with no Make live, and the banner says so; an empty one is not sent", async () => {
    const w = await make();
    const form = addFormOf(placeOf((await w.get(VIEW)).text));
    expect(form).toContain('<input type="hidden" name="action" value="add-list">');
    expect(form).toMatch(/<label class="govuk-label" for="list-name">Name<\/label>/);
    expect(form).toContain('name="_csrf"');
    const res = await addList(w);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(VIEW);
    expect(creates(w).map((c) => JSON.parse(c.body))).toEqual([{ name: "Vehicles", key_column: "vehicle_ref" }]);
    expect(w.conduit.calls.some((c) => c.path.endsWith("/model/make-live"))).toBe(false);
    const after = await w.get(VIEW);
    expect(bannerOf(after.text)).toContain("Vehicles was added. Give it rows from one of the dataset's own files.");
    expect(tableOf(placeOf(after.text))?.rows.map((r) => r.header)).toContain("Vehicles");
    const empty = await addList(w, { name: "  ", key_column: "x" });
    expect(empty.status).toBe(422);
    expect(summaryOf(empty.text)).toContain("Give the list a name and a key column.");
    expect(creates(w)).toHaveLength(1);
    expect(addFormOf(placeOf(empty.text))).toContain('value="x"');
    // A name the dataset has: the Conduit's words, what was typed kept.
    const twice = await addList(w, { name: "depots", key_column: "code" });
    expect(twice.status).toBe(422);
    expect(summaryOf(twice.text)).toContain(LIST_WORDS.alreadyNamed("depots"));
    expect(addFormOf(placeOf(twice.text))).toContain('value="depots"');
  });

  it("ML24: Give it rows sends the chosen file's location, with the name and key on the first import only, and says the version", async () => {
    const w = await make();
    const forms = rowFormsOf(placeOf((await w.get(VIEW)).text));
    expect(forms).toHaveLength(2);
    expect(forms[0]).toContain('<input type="hidden" name="list" value="rl-depots">');
    expect(forms[0]).toContain('<option value="depots.csv">depots.csv</option>');
    expect(forms[0]).toContain("Give Depots its rows");
    expect(forms.join("")).not.toContain("/ingest/");
    const first = await giveRows(w);
    expect(first.status).toBe(303);
    expect(bannerOf((await w.get(VIEW)).text)).toContain(LIST_WORDS.updated("Depots", 1));
    const second = await giveRows(w, { list: "rl-suppliers", file: "depots.csv" });
    expect(second.status).toBe(303);
    expect(imports(w).map((c) => [c.path.split("/")[5], JSON.parse(c.body)])).toEqual([
      ["rl-depots", { location: DEPOTS_FILE, name: "Depots", key_column: "depot_code" }],
      ["rl-suppliers", { location: DEPOTS_FILE }],
    ]);
    expect(bannerOf((await w.get(VIEW)).text)).toContain(LIST_WORDS.updated("Suppliers", 3));
  });

  it("ML25: a file the listing does not offer is refused in the Conduit's words, and nothing is imported", async () => {
    const w = await make();
    const res = await giveRows(w, { file: "../../etc/passwd" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toContain(LIST_WORDS.notOffered);
    expect(w.conduit.lists.own.get(DATASET)?.find((l) => l.id === "rl-depots")?.version).toBeNull();
    const none = await giveRows(w, { file: "" });
    expect(none.status).toBe(422);
    expect(summaryOf(none.text)).toContain("Choose one of the dataset's files.");
  });

  it("a list id that is a dot segment is refused before any call, so the import's path cannot climb out of the list (catch-up, 29 November 2026)", async () => {
    const w = await make();
    for (const list of ["..", "."]) {
      const res = await giveRows(w, { list });
      expect(res.status).toBe(400);
    }
    expect(w.conduit.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("ML31 (R125, rule 3): Used by is withheld from a reader who may not read pipelines, said so, never 'no pipeline'", async () => {
    const w = await make({ rights: ["edit_target_model", "add_ingest_files"] });
    const table = tableOf(placeOf((await w.get(VIEW)).text));
    expect(table?.rows.map((r) => r.cells[1])).toEqual([
      "Not shown: reading pipelines needs the right to edit pipelines",
      "Not shown: reading pipelines needs the right to edit pipelines",
    ]);
    expect(placeOf((await w.get(VIEW)).text)).not.toMatch(/Depot names|Supplier names|Orders with suppliers/);
  });

  it("ML32 (R125): a list given its rows says how many and when, and a list no pipeline looks up says so", async () => {
    const w = await make({}, { lists: [{ id: "rl-depots", name: "Depots", key_column: "depot_code", version: null }] });
    await giveRows(w);
    const row = tableOf(placeOf((await w.get(VIEW)).text))?.rows[0];
    expect(row?.cells.slice(0, 2)).toEqual(["2", "No pipeline"]);
    expect(row?.cells[2]).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
  });

  it("ML26: a person who may add lists but not give them rows is offered Add a list alone, with a sentence for the other", async () => {
    const w = await make({ rights: ["edit_target_model", "edit_pipelines"] });
    const res = await w.get(VIEW);
    const place = placeOf(res.text);
    expect(addFormOf(place)).not.toBe("");
    expect(rowFormsOf(place)).toEqual([]);
    expect(textOf(place)).toContain("Giving a list its rows needs the right to add ingest files, which you do not hold.");
    expect(tableOf(place)?.rows).toHaveLength(2);
    // A forged import by that person is posted and refused by the Conduit.
    const forged = await giveRows(w);
    expect(imports(w)).toHaveLength(1);
    expect(textOf(placeOf(forged.text))).toContain(REFUSED);
  });

  it("ML27: each read and write as the person: refused in one sentence, no list named, counted or versioned", async () => {
    const noRight = await make({ rights: ["edit_pipelines", "add_ingest_files"] });
    const refused = await noRight.get(VIEW);
    expect(textOf(placeOf(refused.text))).toContain(REFUSED);
    expect(placeOf(refused.text)).not.toMatch(/Depots|Suppliers|Client list|<table|Version \d/);
    const forged = await addList(noRight);
    expect(creates(noRight)).toHaveLength(1);
    expect(textOf(placeOf(forged.text))).toContain(REFUSED);
    // Without edit_pipelines the subscriptions are not named, and a sentence says why.
    const noPipelines = await make({ rights: ["edit_target_model", "add_ingest_files"] });
    const page = textOf(placeOf((await noPipelines.get(VIEW)).text));
    expect(page).not.toContain("Client list");
    expect(page).toContain("The deployment-wide lists this dataset subscribes to are not shown: reading them needs the right to edit pipelines.");
    const denied = await make({ datasetsDenied: [DATASET] });
    const theirs = await denied.get(VIEW);
    const ghost = await make({ cases: [caseRow({ dataset_ids: ["no-such-ds"], datasets: [DATASET_NAME] })], datasetsDenied: ["no-such-ds"] });
    // (It asks for a dataset its unit's list holds, which the Conduit refuses: one not in the list is the frame's own refusal, R102.)
    const nowhere = await ghost.get(VIEW.replace(DATASET, "no-such-ds"));
    for (const one of [theirs, nowhere]) {
      expect(textOf(placeOf(one.text))).toContain(REFUSED);
      expect(placeOf(one.text)).not.toMatch(/Depots|<table/);
    }
    const plain = (html: string): string =>
      html
        .replace(/nonce="[^"]*"/g, "")
        .replace(/<meta name="csrf-token" content="[^"]*">/, "")
        .replace(/name="_csrf" value="[^"]*"/g, "")
        .split("no-such-ds")
        .join(DATASET);
    expect(plain(theirs.text)).toBe(plain(nowhere.text));
    const w = await make();
    expect((await addList(w, {}, false)).status).toBe(403);
    expect((await giveRows(w, {}, false)).status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
  });

  it("ML28: a lists read that failed is an alert, never 'no lists', and no form is offered", async () => {
    const w = await make();
    w.conduit.failing.add("/reference-lists");
    const res = await w.get(VIEW);
    expect(res.status).toBe(502);
    expect(summaryOf(res.text)).toContain("The reference lists could not be read just now. Try again in a few minutes.");
    expect(addFormOf(placeOf(res.text))).toBe("");
    expect(textOf(placeOf(res.text))).not.toContain("no lists of its own");
  });

});
