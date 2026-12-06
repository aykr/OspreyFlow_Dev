/**
 * Load this dataset, on the GOV.UK tree (slice IS6b3; the owner's word of 29 November 2026; scenario DL, DL35 to DL48; the
 * keyboard and scripts-off walks are DL49 and DL50). The dataset map gains one action, a scripts-off form offered by right, and
 * the map's own path shows the load's report (`&load=`) and the dataset's loads (`&view=loads`). Synthetic throughout: the dataset "Supplier deliveries",
 * in case "Depot review", with the Pipelines Suppliers, Orders, Deliveries and Depot visits.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the form posting without the order's number, or offered without the right          -> DL35, DL36
 *  - an enabled button with nothing deployed                                            -> DL37
 *  - two starts, or anything of the browser's forwarded                                  -> DL38
 *  - an automatic refresh on a running report                                            -> DL39
 *  - a withheld count drawn as 0                                                          -> DL40
 *  - the page adding a name or count to the Conduit's refusal                             -> DL41, DL42
 *  - a hidden, missing or forbidden read told apart                                       -> DL43
 *  - "Load now", "recipe", "job" or a suggested order                                     -> DL44
 *  - a forged form sent                                                                   -> DL45
 *  - a bare page of 50                                                                    -> DL46
 *  - "no loads" drawn for a failing read                                                  -> DL47
 *  - a handler, a style attribute or an unlabelled control                                 -> DL48
 * The fake Conduit refuses what IS6b1's and IS6b2's routes refuse (`test/support/fakeConduit.ts`, rule 15).
 */
import { afterEach, describe, expect, it } from "vitest";

import { COMPOSITE_WORDS, DRAWN_WORDS, LOAD_REFUSALS } from "../support/fakeConduit.js";
import type { Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, NOT_THE_UNITS, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const CASE = "case-depot-review";
const DS = "ds-supplier-deliveries";
const DS_NAME = "Supplier deliveries";
const MAP = `/studio/dataset-map?dataset=${DS}`;
const LOADS = `/studio/dataset-map?dataset=${DS}&view=loads`;
const REPORT = (id: string): string => `/studio/dataset-map?dataset=${DS}&load=${id}`;

const W = {
  heading: "Load this dataset",
  sentence:
    "This runs each deployed Pipeline in the order above, one at a time, as you. A Pipeline that fails stops the Pipelines that run after it. The rest carry on.",
  button: "Load the dataset",
  noneDeployed: "No Pipeline in this dataset is deployed, so there is nothing to load.",
  loadsLink: "Loads of this dataset",
  refused: "The dataset map is not available to you: it needs rights you do not hold, or the dataset is not one of yours.",
  withheld: "Its counts are withheld: its run wrote rows at a marking you may not view.",
  unreadable: "The loads of this dataset could not be read just now. Try again in a few minutes.",
};

const open: World[] = [];
async function make(over: Partial<Person> = {}, others: Person[] = []): Promise<World> {
  const w = await world(ashLike(over), others, { tree: "govuk" });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const recipe = (id: string, label: string, status = "published"): Record<string, unknown> => ({
  recipe_id: id, version: 1, status, label, dataset_id: DS, owning_unit: "unit-1", created_by: "maker",
  created_at: "2026-11-02T10:00:00Z", pipeline: { nodes: [{ id: "s", kind: "source" }, { id: "l", kind: "load" }], edges: [{ source: "s", target: "l" }] },
});  // prettier-ignore

function ashLike(over: Partial<Person> = {}): Person {
  return person({
    id: "ash",
    cases: [caseRow({ id: CASE, name: "Depot review", level: "editor", datasets: [DS_NAME], dataset_ids: [DS], domains: [] })],
    proposals: [],
    pipelines: [recipe("p-suppliers", "Suppliers"), recipe("p-orders", "Orders"), recipe("p-deliveries", "Deliveries"), recipe("p-depot", "Depot visits")],
    ...over,
  });
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
function placeOf(html: string): string {
  const found = /<div class="studio-place">([\s\S]*?)<\/div>\s*<div class="studio-after">/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
/** The load section of the map: from its heading to the end of its section. */
function loadSection(html: string): string {
  const found = /<section[^>]*aria-labelledby="dataset-load-heading"[^>]*>([\s\S]*?)<\/section>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const hidden = (html: string, name: string): string | undefined =>
  new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(html)?.[1];

function rowsOf(html: string): string[][] {
  const table = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(strip(html));
  if (!table) return [];
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table[1] as string);
  return [...((body?.[1] as string) ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
    [...(r[1] as string).matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((c) => textOf(c[2] as string)),
  );
}

const starts = (w: World) => w.conduit.calls.filter((c) => c.method === "POST" && /\/loads$/.test(c.path));

function finishedReport(): Record<string, unknown> {
  const counts = (rows: number | null, withheld = false): Record<string, unknown> => ({
    run_id: "r", trigger: "dataset_load", started_at: "2026-11-29T09:00:00Z", outcome: "succeeded", run_as: "ash",
    withheld, rows_read: rows, rows_rejected: rows === null ? null : 1, rows_held: rows === null ? null : 0,
  });  // prettier-ignore
  return {
    load_id: "load-9", dataset_id: DS, started_by: "ash", started_at: "2026-11-29T09:00:00Z", finished_at: "2026-11-29T09:05:00Z",
    order_version: 2, order_stored: true, order_words: "The pipelines ran in version 2 of the run order.",
    status: "finished", status_words: "Finished", ran: 2, failed: 1, not_run: 1, summary_words: "2 ran, 1 failed, 1 not run",
    where_it_stopped: ["Orders failed, so these were not run: Deliveries."],
    steps: [
      { pipeline_id: "p-depot", label: "Depot visits", version: 1, outcome: "ran", outcome_words: "ran", counts: counts(null, true), counts_words: W.withheld },
      { pipeline_id: "p-suppliers", label: "Suppliers", version: 1, outcome: "ran", outcome_words: "ran", counts: counts(12), counts_words: null },
      { pipeline_id: "p-orders", label: "Orders", version: 1, outcome: "failed", outcome_words: "failed: the supplier file has no header row", counts: null, counts_words: null },
      { pipeline_id: "p-deliveries", label: "Deliveries", version: 1, outcome: "not_run", outcome_words: "not run: runs after Orders, which failed", counts: null, counts_words: null },
    ],
  };  // prettier-ignore
}

function putLoad(w: World, id: string, report: Record<string, unknown>, hiddenFrom: string[] = []): void {
  w.conduit.loads.set(id, { dataset: DS, report: { ...report, load_id: id }, hiddenFrom: new Set(hiddenFrom) });
}

const storeOrder = (w: World, version: number): void => {
  w.conduit.orders.set(DS, { version, saved_by: "ash", saved_at: "2026-11-28T10:00:00Z", runs_after: { "p-orders": ["p-suppliers"] } });
};

describe("the map's action", () => {
  it("DL35: Load this dataset under the order, one form carrying the order's number, and the link to the loads", async () => {
    const w = await make();
    storeOrder(w, 2);
    const page = await w.get(MAP);
    expect(page.status).toBe(200);
    const section = loadSection(page.text);
    expect(textOf(section)).toContain(W.heading);
    expect(textOf(section)).toContain(W.sentence);
    const forms = [...section.matchAll(/<form method="post" action="([^"]+)">([\s\S]*?)<\/form>/g)];
    expect(forms).toHaveLength(1);
    const [, action, form] = forms[0] as RegExpMatchArray;
    expect(action).toBe("/studio/dataset-map");
    expect(hidden(form as string, "action")).toBe("load");
    expect(hidden(form as string, "_csrf")).toBeTruthy();
    expect([hidden(form as string, "case"), hidden(form as string, "dataset"), hidden(form as string, "expected_order_version")]).toEqual([undefined, DS, "2"]);
    expect(textOf(form as string)).toBe(W.button);
    expect(section).toContain(`<a class="govuk-link" href="/studio/dataset-map?dataset=${DS}&amp;view=loads">${W.loadsLink}</a>`);
    // The section sits under the order: after the map's own table and its order form.
    expect(page.text.indexOf("dataset-load-heading")).toBeGreaterThan(page.text.indexOf("run-order-heading"));
  });

  it("DL35: with no order stored the number is 0", async () => {
    const w = await make();
    const section = loadSection((await w.get(MAP)).text);
    expect(hidden(section, "expected_order_version")).toBe("0");
  });

  it("DL36: a person who may read the map but not run pipelines is offered no form, and still the link", async () => {
    const w = await make({ rights: ALL_RIGHTS.filter((r) => r !== "run_pipelines") });
    const section = loadSection((await w.get(MAP)).text);
    expect(section).not.toContain("<form");
    expect(section).not.toContain(W.button);
    expect(section).toContain(W.loadsLink);
  });

  it("DL37: with no Pipeline deployed, a sentence and no button", async () => {
    const w = await make({ pipelines: [recipe("p-suppliers", "Suppliers", "draft"), recipe("p-orders", "Orders", "draft")] });
    const section = loadSection((await w.get(MAP)).text);
    expect(textOf(section)).toContain(W.noneDeployed);
    expect(section).not.toContain("<button");
  });
});

describe("the start", () => {
  it("DL38: Load the dataset sends the start once, as the person, and opens the report", async () => {
    const w = await make();
    storeOrder(w, 2);
    const answer = await w.post("/studio/dataset-map", { action: "load", dataset: DS, expected_order_version: "2" });
    expect(answer.status).toBe(303);
    expect(answer.headers["location"]).toBe(REPORT("load-1"));
    const sent = starts(w);
    expect(sent).toHaveLength(1);
    const call = sent[0];
    expect(call?.path).toBe(`/v1/datasets/${DS}/loads`);
    expect(JSON.parse(call?.body ?? "")).toEqual({ expected_order_version: 2 });
    expect(call?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
    expect(call?.headers["cookie"]).toBeUndefined();
    expect(call?.headers["x-csrf-token"]).toBeUndefined();
    expect(call?.headers["origin"]).toBeUndefined();
    expect(call?.headers["x-forwarded-for"]).toBeUndefined();
  });

  it("DL41: the hidden-pipeline refusal is the Conduit's one sentence on the map again, nothing added", async () => {
    const w = await make();
    w.conduit.nextLoadRefusal = { ...LOAD_REFUSALS.hidden };
    const answer = await w.post("/studio/dataset-map", { action: "load", dataset: DS, expected_order_version: "0" });
    expect(answer.status).toBe(409);
    const summary = /<div class="govuk-error-summary"[^>]*>([\s\S]*?)<\/div><\/div>/.exec(answer.text)?.[1] ?? "";
    expect(textOf(summary)).toBe(`There is a problem ${LOAD_REFUSALS.hidden.detail}`);
    const place = textOf(placeOf(answer.text));
    expect(place).toContain(`Pipelines loading ${DS_NAME}`);
    expect(place).not.toMatch(/hidden|\b\d+ pipelines?\b/i);
    expect(w.conduit.loads.size).toBe(0);
  });

  it("a composite's or a drawn dataset's refusal of the start is shown in the Conduit's words (catch-up, 29 November 2026)", async () => {
    for (const [kind, words] of [["composite", COMPOSITE_WORDS], ["drawn", DRAWN_WORDS]] as const) {
      const w = await make({ datasetKind: kind });
      const answer = await w.post("/studio/dataset-map", { action: "load", dataset: DS, expected_order_version: "0" });
      expect(answer.status).toBe(409);
      const summary = /<div class="govuk-error-summary"[^>]*>([\s\S]*?)<\/div><\/div>/.exec(answer.text)?.[1] ?? "";
      expect(textOf(summary)).toBe(`There is a problem ${words}`);
      expect(w.conduit.loads.size).toBe(0);
    }
  });

  it("DL42: a cycle, an order that moved on and a load already running, each in the Conduit's words", async () => {
    for (const refusal of [LOAD_REFUSALS.cycle, LOAD_REFUSALS.running]) {
      const w = await make();
      w.conduit.nextLoadRefusal = { ...refusal };
      const answer = await w.post("/studio/dataset-map", { action: "load", dataset: DS, expected_order_version: "0" });
      expect(answer.status).toBe(refusal.status);
      expect(textOf(answer.text)).toContain(refusal.detail);
    }
    const w = await make();
    storeOrder(w, 3);
    const moved = await w.post("/studio/dataset-map", { action: "load", dataset: DS, expected_order_version: "2" });
    expect(moved.status).toBe(409);
    const text = textOf(moved.text);
    expect(text).toContain("you meant version 2 of the run order, but it is now version 3: read it again before loading the dataset");
    // The map as it now is: its form carries the number as it is now, never the stale one drawn as saved.
    expect(hidden(loadSection(moved.text), "expected_order_version")).toBe("3");
    expect(w.conduit.loads.size).toBe(0);
  });
});

describe("the report", () => {
  it("DL39: a running load says so, has Check again to the same address, and no refresh or script", async () => {
    const w = await make();
    await w.post("/studio/dataset-map", { action: "load", dataset: DS, expected_order_version: "0" });
    const address = REPORT("load-1");
    const page = await w.get(address);
    expect(page.status).toBe(200);
    const place = placeOf(page.text);
    expect(textOf(place)).toContain("Running");
    expect(place).toContain(`<a class="govuk-link" href="${address.replace(/&/g, "&amp;")}">Check again</a>`);
    expect(page.text).not.toMatch(/http-equiv="refresh"/i);
    expect(place).not.toMatch(/<script|\son[a-z]+=/i);
  });

  it("DL40: where it stopped, the table in the order it ran, and withheld counts in the Conduit's words, never 0", async () => {
    const w = await make();
    putLoad(w, "load-9", finishedReport());
    const page = await w.get(REPORT("load-9"));
    const place = placeOf(page.text);
    const inset = /<div class="govuk-inset-text"[^>]*>([\s\S]*?)<\/div>/.exec(place)?.[1] ?? "";
    expect(textOf(inset)).toBe("Where it stopped Orders failed, so these were not run: Deliveries.");
    expect(/<caption[^>]*>([\s\S]*?)<\/caption>/.exec(place)?.[1]).toBe("What ran");
    const head = [...(/<thead[\s\S]*?<\/thead>/.exec(place)?.[0] ?? "").matchAll(/<th scope="col"[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(head).toEqual(["Pipeline", "Version", "Outcome", "Counts"]);
    const rows = rowsOf(place);
    expect(rows.map((r) => r[0])).toEqual(["Depot visits", "Suppliers", "Orders", "Deliveries"]);
    expect(rows[0]).toEqual(["Depot visits", "v1", "ran", W.withheld]);
    expect(rows[0]?.join(" ")).not.toMatch(/\b0\b/);
    expect(rows[1]?.[3]).toBe("12 rows read, 1 rejected, 0 held");
    expect(rows[2]?.[2]).toBe("failed: the supplier file has no header row");
    expect(rows[3]?.[2]).toBe("not run: runs after Orders, which failed");
    const summary = textOf(/<dl class="govuk-summary-list"[\s\S]*?<\/dl>/.exec(place)?.[0] ?? "");
    for (const said of ["Started by ash", "Started 29 November 2026 at 09:00 UTC", "Finished 29 November 2026 at 09:05 UTC", "Status Finished", "Run order The pipelines ran in version 2 of the run order.", "Outcome 2 ran, 1 failed, 1 not run"]) {
      expect(summary).toContain(said);
    }
    expect(place).not.toContain("Check again");
  });

  it("DL43: a load hidden from the reader and one that does not exist are one sentence", async () => {
    const w = await make();
    putLoad(w, "load-9", finishedReport(), [w.me.token]);
    const hiddenOne = await w.get(REPORT("load-9"));
    const missing = await w.get(REPORT("load-404"));
    expect(textOf(placeOf(hiddenOne.text))).toBe(W.refused);
    expect(placeOf(hiddenOne.text)).toBe(placeOf(missing.text));
    expect(hiddenOne.status).toBe(missing.status);
    expect(hiddenOne.text).not.toContain("Orders");
  });

  it("DL43: a dataset not theirs and a reader without the right read the same sentence", async () => {
    const w = await make();
    putLoad(w, "load-9", finishedReport());
    const other = await w.get(`/studio/dataset-map?dataset=ds-not-theirs&load=load-9`);
    // A dataset not of the unit's is the frame's one refusal, with nothing of it read (R102, FC14).
    expect(other.status).toBe(404);
    expect(textOf(other.text)).toContain(NOT_THE_UNITS);
    expect(other.text).not.toContain("Orders");
    const reader = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    putLoad(reader, "load-9", finishedReport());
    for (const address of [REPORT("load-9"), LOADS]) {
      const page = await reader.get(address);
      expect(textOf(placeOf(page.text))).toBe(W.refused);
      expect(page.text).not.toContain("Orders");
    }
    // The reads were made as the person, with their bearer alone.
    for (const call of reader.conduit.calls.filter((c) => c.path.includes("/loads"))) {
      expect(call.headers["authorization"]).toBe(`Bearer ${reader.me.token}`);
      expect(call.headers["cookie"]).toBeUndefined();
    }
  });

  it("DL43: a forged start for another dataset is refused before anything is sent, and one by a person without the right runs nothing", async () => {
    const w = await make();
    const forged = await w.post("/studio/dataset-map", { action: "load", dataset: "ds-not-theirs", expected_order_version: "0" });
    expect(forged.status).toBe(404);
    expect(textOf(forged.text)).toContain(NOT_THE_UNITS);
    expect(starts(w)).toHaveLength(0);
    const bea = await make({ rights: ALL_RIGHTS.filter((r) => r !== "run_pipelines") });
    const refused = await bea.post("/studio/dataset-map", { action: "load", dataset: DS, expected_order_version: "0" });
    expect(starts(bea)).toHaveLength(1);
    expect(textOf(placeOf(refused.text))).toBe(W.refused);
    expect(bea.conduit.loads.size).toBe(0);
  });
});

describe("the loads list", () => {
  it("DL46: of 60 loads, 50 and Older loads, which gives the other 10", async () => {
    const w = await make();
    for (let i = 1; i <= 60; i += 1) putLoad(w, `load-${i}`, { ...finishedReport(), started_at: `2026-11-29T09:${String(i % 60).padStart(2, "0")}:00Z` });
    const first = await w.get(LOADS);
    const rows = rowsOf(placeOf(first.text));
    expect(rows).toHaveLength(50);
    const older = /<a class="govuk-link" href="([^"]+)">Older loads<\/a>/.exec(first.text)?.[1];
    expect(older).toBe(`/studio/dataset-map?dataset=${DS}&amp;view=loads&amp;before=c50`);
    const second = await w.get((older as string).replace(/&amp;/g, "&"));
    expect(rowsOf(placeOf(second.text))).toHaveLength(10);
    expect(second.text).not.toContain("Older loads");
    expect(rows[0]?.slice(1)).toEqual(["ash", "Finished", "Open the load of 29 November 2026 at 09:00 UTC"]);
  });

  it("DL47: a read that failed is an alert, never an empty table or no loads", async () => {
    const w = await make();
    w.conduit.failing.add("/loads");
    for (const address of [LOADS, REPORT("load-1")]) {
      const page = await w.get(address);
      expect(page.status).toBe(502);
      const place = placeOf(page.text);
      expect(place).toContain('role="alert"');
      expect(textOf(place)).toContain(W.unreadable);
      expect(place).not.toContain("<table");
      expect(textOf(place)).not.toMatch(/no loads/i);
    }
  });

  it("DL47: an empty list says so in words, and only when the Conduit answered", async () => {
    const w = await make();
    const page = await w.get(LOADS);
    expect(textOf(placeOf(page.text))).toContain("This dataset has not been loaded as a whole yet.");
  });
});

describe("words and forms", () => {
  it("DL44: never Load now, recipe, job or a suggested order", async () => {
    const w = await make();
    putLoad(w, "load-9", finishedReport());
    for (const address of [MAP, LOADS, REPORT("load-9")]) {
      const text = textOf((await w.get(address)).text);
      expect(text).not.toMatch(/load now|recipe|\bjobs?\b|suggest/i);
    }
  });

  it("DL45: a form that is not the page's is refused and nothing is sent", async () => {
    const w = await make();
    const noToken = await w.post("/studio/dataset-map", { action: "load", dataset: DS, expected_order_version: "0" }, false);
    expect(noToken.status).toBe(403);
    for (const fields of [{ dataset: DS }, { dataset: DS, expected_order_version: "1.5" }, { dataset: DS, expected_order_version: "-1" }, { dataset: DS, expected_order_version: "two" }]) {
      const answer = await w.post("/studio/dataset-map", { action: "load", ...(fields as Record<string, string>) });
      expect(answer.status).toBe(400);
      expect(textOf(answer.text)).toContain("That request was not understood. Nothing was run.");
    }
    expect(starts(w)).toHaveLength(0);
  });

  it("DL48: no handler, no style attribute, no tab stop above 0, every control labelled", async () => {
    const w = await make();
    putLoad(w, "load-9", finishedReport());
    for (const address of [MAP, LOADS, REPORT("load-9")]) {
      const place = placeOf((await w.get(address)).text);
      expect(place).not.toMatch(/\son[a-z]+=|\sstyle=|<script|tabindex="[1-9]/i);
      for (const button of place.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) expect(textOf(button[1] as string)).not.toBe("");
      for (const link of place.matchAll(/<a\b([^>]*)>/g)) expect(link[1]).toMatch(/href="[^"]+"/);
    }
  });
});
