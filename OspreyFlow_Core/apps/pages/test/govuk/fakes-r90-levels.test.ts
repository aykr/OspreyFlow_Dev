/**
 * The fixture Conduits' levels against R90 (ADR-052 Amendment 13; rule 15): each level is derived from the reader's unit, role and the
 * case's Author grant as `InvestigationStore` derives it, and a world the real Conduit could not produce is refused.
 *
 *  - a same-unit holder of work_cases with no stated level: an Editor, as the real Conduit makes them          -> LV1
 *  - a same-unit holder of read_cases: a Viewer; neither right: none, the missing case's 404                     -> LV2
 *  - another unit's reader: none, whatever the world says; an Author grant on another unit's case refused        -> LV3
 *  - a stated level that is not the derived one (an Editor with no work_cases) refused                            -> LV4
 *  - the brief fake: the same derivation, and its outsider is another unit's                                      -> LV5
 *  - an Author's access answer lists them among the case's Authors: never "No Author" to its own Author          -> LV6
 */
import { describe, expect, it } from "vitest";

import { briefLevelOf, briefWorld } from "./caseBriefConduit.js";
import type { Case, Reader } from "./casesConduit.js";
import { accessOf, casesConduit, levelOf, refuseUnproducibleWorld } from "./casesConduit.js";

const CASE: Case = { id: "c-1", name: "One", created_at: "2026-11-01T09:00:00Z", created_by: "acct-a", owning_unit: "u-north", domains: [], datasets: [], brief: { priority: "", requirements: [] } };
const reader = (over: Partial<Reader>): Reader => ({ token: "t", unit: "u-north", rights: [], levels: {}, ...over });

async function listedLevel(r: Reader): Promise<unknown> {
  const fake = await casesConduit({ readers: [r], cases: [CASE] });
  try {
    const res = await fetch(`${fake.url}/v1/investigations/${CASE.id}`, { headers: { Authorization: `Bearer ${r.token}` } });
    const list = (await (await fetch(`${fake.url}/v1/investigations`, { headers: { Authorization: `Bearer ${r.token}` } })).json()) as { id: string; level: string }[];
    return { status: res.status, level: list.find((c) => c.id === CASE.id)?.level };
  } finally {
    await fake.stop();
  }
}

describe("the fixture Conduits' levels follow R90", () => {
  it("LV1: a same-unit holder of work_cases whom the world names nowhere is an Editor of the case, as the real Conduit makes them", async () => {
    expect(await listedLevel(reader({ rights: ["work_cases"] }))).toEqual({ status: 200, level: "editor" });
  });

  it("LV2: read_cases gives a Viewer; neither right gives none, the missing case's 404", async () => {
    expect(await listedLevel(reader({ rights: ["read_cases"] }))).toEqual({ status: 200, level: "viewer" });
    expect(await listedLevel(reader({ rights: ["investigate"] }))).toEqual({ status: 404, level: undefined });
  });

  it("LV3: another unit's reader holds none, and an Author grant on another unit's case is a world R90 cannot produce", async () => {
    expect(levelOf(reader({ unit: "u-south", rights: ["work_cases"] }), CASE)).toBeUndefined();
    expect(() => refuseUnproducibleWorld([reader({ unit: "u-south", rights: ["work_cases"], levels: { "c-1": "author" } })], [CASE])).toThrow(/another unit/);
  });

  it("LV4: a stated level that is not the derived one is refused before any test runs on the world", async () => {
    expect(() => refuseUnproducibleWorld([reader({ rights: ["investigate"], levels: { "c-1": "editor" } })], [CASE])).toThrow(/stated editor, derived none/);
    expect(() => refuseUnproducibleWorld([reader({ rights: ["work_cases"], levels: { "c-1": "viewer" } })], [CASE])).toThrow(/stated viewer, derived editor/);
    await expect(casesConduit({ readers: [reader({ rights: ["read_cases"], levels: { "c-1": "editor" } })], cases: [CASE] })).rejects.toThrow(/R90 cannot produce/);
  });

  it("LV5: the brief fake derives the same way: its Editor and Viewer by role, its outsider another unit's", () => {
    const w = briefWorld();
    const pier = w.cases.find((c) => c.id === "c-pier");
    if (pier === undefined) throw new Error("no c-pier");
    const levels = Object.fromEntries(Object.entries(w.readers).map(([k, r]) => [k, briefLevelOf(r, pier) ?? "none"]));
    expect(levels).toEqual({ author: "author", authorNoRight: "author", editor: "editor", viewer: "viewer", outsider: "none", elsewhere: "none", noInvestigate: "author" });
    // Every reader of the case's unit who holds work_cases is an Editor at least: no same-unit outsider.
    for (const r of Object.values(w.readers)) if (r.unit === pier.owning_unit && r.rights.includes("work_cases")) expect(briefLevelOf(r, pier)).not.toBeUndefined();
  });

  it("LV6: the case's access answer lists the asking Author among its Authors, as the real Conduit lists every Author grant", () => {
    const author = reader({ rights: ["work_cases"], levels: { "c-1": "author" }, account: "acct-avery" });
    expect((accessOf(CASE, "author", author) as { authors: string[] }).authors).toEqual(["acct-avery"]);
    const editor = reader({ rights: ["work_cases"], account: "acct-ed" });
    expect((accessOf(CASE, "editor", editor) as { authors: string[] }).authors).toEqual([]);
  });
});
