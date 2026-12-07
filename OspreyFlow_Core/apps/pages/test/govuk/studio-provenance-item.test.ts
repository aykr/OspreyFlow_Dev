/**
 * FC15 part 1, the provenance report's "One item" (the owner's ruling of 6 December 2026, 08:01; B1's route answer of 08:20; ADR-110
 * Amendment 21): an item's history from FC4's route, `GET /v1/datasets/{dataset}/items/{item}/provenance`, the one source of truth for
 * it. Built now, switched off until FC4 lands: absent from the page while off (never drawn disabled). How a name or number becomes an item
 * is with the adviser, so the box is drawn only when a finder is given, and the history is reached by the item's id either way.
 *
 * The fixture Conduit refuses as B1's route will (rule 15): an item that is not one of the dataset's own, a dataset the reader may not
 * read and an item that does not exist are one 404 `no_such_item`.
 *
 * What would be wrong, and the case that fails for it:
 *  - the box, or the item route asked, while the switch is off (A landing before FC4)                     -> PR8
 *  - the entries out of revision order, a load given fields, a source the reader may not see named,
 *    or how much is withheld said                                                                            -> PR9
 *  - a hidden item told from a missing one (rule 3), or an answer the reader does not hold read as if it
 *    did (an unknown event, a load with fields): the report's own unreadable words                         -> PR10 (rules 3, 4, 15)
 *  - the box drawn with no finder, or a finder's one, none or many not said                                -> PR11
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ALL_PAGES } from "../../server/allPages.js";
import { ITEM_HISTORY } from "../../server/provenance.js";
import { ALL_RIGHTS, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const NOW = Date.now();
const iso = (daysAgo: number): string => new Date(NOW - daysAgo * 86_400_000).toISOString();

/** B1's answer, its entries out of order so the page's own order is tested. */
const VANCE = {
  item: { id: "n-vance", label: "Vance, Ryan", entity_type: "Person" },
  history: [
    { revision: 3, at: iso(1), event: "changed", run_id: null, pipeline: null, case: "Fenwick Moor throw-overs", by: "Priya Shah", fields: ["date_of_birth", "alias"] },
    { revision: 1, at: iso(20), event: "added", run_id: "run-a", pipeline: "Visit bookings", case: null, by: "the schedule" },
    { revision: 2, at: iso(9), event: "matched", run_id: "run-b", pipeline: null, case: null, by: null },
  ],
  withheld: true,
};

const open: World[] = [];
async function make(histories: Record<string, Record<string, unknown>> = { [DATASET]: { "n-vance": VANCE } }): Promise<World> {
  const w = await world(person({ rights: ALL_RIGHTS, itemHistories: histories }), [], { tree: "govuk", pages: ALL_PAGES });
  open.push(w);
  return w;
}
beforeEach(() => {
  ITEM_HISTORY.on = false;
  ITEM_HISTORY.find = undefined;
});
afterEach(async () => {
  ITEM_HISTORY.on = false;
  ITEM_HISTORY.find = undefined;
  while (open.length > 0) await open.pop()?.stop();
});

const PAGE = `/studio/provenance?dataset=${DATASET}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
/** The "One item" section: from its heading to the end of the place. */
const oneOf = (html: string): string => {
  const place = placeOf(html);
  const at = place.indexOf("<h2>One item</h2>");
  return at === -1 ? "" : place.slice(at);
};
const rowsOf = (html: string): string[][] =>
  [...(/<tbody[\s\S]*?<\/tbody>/.exec(html)?.[0] ?? "").matchAll(/<tr\b[\s\S]*?<\/tr>/g)].map((r) =>
    [...(r[0] as string).matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => textOf(c[1] as string).replace(/\s+/g, " ").trim()),
  );
const itemCalls = (w: World): string[] => w.conduit.calls.map((c) => c.path).filter((p) => p.includes("/items/"));

describe("FC15 part 1: One item, from FC4's route", () => {
  it("PR8: while the switch is off (A landing before FC4) there is no One item, no box, and the item route is never asked, even given an item", async () => {
    const w = await make();
    const html = (await w.get(`${PAGE}&item=n-vance`)).text;
    expect(placeOf(html)).not.toContain("One item");
    expect(placeOf(html)).not.toContain("Name or number");
    expect(placeOf(html)).not.toMatch(/disabled/);
    expect(itemCalls(w)).toEqual([]);
  });

  it("PR9: an item's history in revision order: what happened, through which load or case, by whom; a correction's fields by name, a load's none; withheld said without how much", async () => {
    ITEM_HISTORY.on = true;
    const w = await make();
    const res = await w.get(`${PAGE}&item=n-vance`);
    expect(res.status).toBe(200);
    expect(itemCalls(w)).toEqual([`/v1/datasets/${DATASET}/items/n-vance/provenance`]);
    const one = oneOf(res.text);
    expect(one).toContain("The history of Vance, Ryan (Person)");
    const rows = rowsOf(one);
    expect(rows.map((r) => [r[0], r[2], r[3], r[4], r[5]])).toEqual([
      ["1", "Created by a load", "Visit bookings", "The schedule", ""],
      ["2", "Matched by a load", "Another load", "", ""],
      ["3", "Corrected", "Fenwick Moor throw-overs", "Priya Shah", "date_of_birth, alias"],
    ]);
    expect(textOf(one)).toContain("Some of this item's history is above what you may see, and is not shown.");
    // Never how much is withheld (rule 7), and never a run's id.
    expect(textOf(one)).not.toMatch(/\b\d+ (entries|entry|revisions?) (withheld|hidden)/i);
    expect(one).not.toContain("run-a");
  });

  it("PR10: a missing item, an item not the dataset's own and a dataset the reader may not read are one answer (rule 3); an answer the page does not hold is its unreadable words (rule 15)", async () => {
    ITEM_HISTORY.on = true;
    // n-vance is another dataset's item here: the route's 404 is the same as for one that does not exist.
    const w = await make({ "elsewhere-dataset": { "n-vance": VANCE } });
    const hidden = await w.get(`${PAGE}&item=n-vance`);
    const missing = await w.get(`${PAGE}&item=n-nobody`);
    expect(hidden.status).toBe(404);
    expect(missing.status).toBe(hidden.status);
    const said = (html: string): string => textOf(oneOf(html)).replace(/n-(vance|nobody)/g, "ID");
    expect(said(hidden.text)).toBe(said(missing.text));
    expect(said(hidden.text)).toContain("That item is not in this dataset, or you may not see it.");
    expect(hidden.text).not.toContain("Vance, Ryan");
    for (const bad of [
      { ...VANCE, history: [{ ...VANCE.history[1], event: "renamed" }] },
      { ...VANCE, history: [{ ...VANCE.history[1], fields: ["status"] }] },
      { ...VANCE, withheld: 2 },
      { ...VANCE, history: [{ ...VANCE.history[1], revision: "1" }] },
    ]) {
      const odd = await make({ [DATASET]: { "n-vance": bad } });
      const page = await odd.get(`${PAGE}&item=n-vance`);
      expect(page.status, JSON.stringify(bad.history)).toBe(502);
      expect(textOf(oneOf(page.text))).toContain("The item's history could not be read just now. Try again in a few minutes.");
      expect(page.text).not.toContain("Vance, Ryan");
    }
  });

  it("PR11: the box is drawn only with a finder: Name or number and Show its provenance, a GET form; one match shows its history, none says so, several are links to each", async () => {
    ITEM_HISTORY.on = true;
    const w = await make();
    expect(oneOf((await w.get(PAGE)).text)).not.toContain("Name or number");
    ITEM_HISTORY.find = async (_conduit, dataset, text) =>
      dataset !== DATASET ? [] : text === "Vance" ? [{ id: "n-vance", label: "Vance, Ryan" }] : text === "V" ? [{ id: "n-vance", label: "Vance, Ryan" }, { id: "n-vale", label: "Vale, Sam" }] : [];
    const box = oneOf((await w.get(PAGE)).text);
    expect(box).toMatch(/<form\b[^>]*method="get"/i);
    expect(box).toMatch(/<label\b[^>]*for="find"[^>]*>\s*Name or number\s*<\/label>/);
    expect(box).toContain('name="find"');
    expect(box).toMatch(/<button\b[^>]*>\s*Show its provenance\s*<\/button>/);
    expect(box).toContain(`name="dataset" value="${DATASET}"`);
    const found = oneOf((await w.get(`${PAGE}&find=Vance`)).text);
    expect(found).toContain("The history of Vance, Ryan (Person)");
    expect(found).toContain('value="Vance"');
    expect(textOf(oneOf((await w.get(`${PAGE}&find=Zed`)).text))).toContain("No item in this dataset matches “Zed”.");
    const several = oneOf((await w.get(`${PAGE}&find=V`)).text);
    expect(several).toContain(`href="/studio/provenance?dataset=${DATASET}&amp;item=n-vance"`);
    expect(several).toContain(`href="/studio/provenance?dataset=${DATASET}&amp;item=n-vale"`);
  });
});
