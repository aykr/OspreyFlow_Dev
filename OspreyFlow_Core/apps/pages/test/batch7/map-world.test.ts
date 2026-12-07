/**
 * The case-map worlds answer the members route in its own words (the review of 6c53ba38c, S1; rule 15: a fixture models the real
 * route's refusals, not a view's). `mapWorld` turns a planted view refusal into the members route's refusal of the same kind; this holds
 * those words to the ones the fixture Conduit's members route sends (`caseMapConduit.ts`, itself modelled on `working_set_members` in
 * `services/api/app.py`: `investigate` refused, then the case's gate, then the cap).
 *
 * Which test fails if it is broken (rule 12):
 *  - a view's refusal copied word for word into the members answer (`view_not_found`, a bare `Forbidden`)            -> MW1
 *  - the world's refusal words drifting from the fixture route's                                                    -> MW1
 */
import { afterEach, describe, expect, it } from "vitest";

import { caseMapConduit } from "../govuk/caseMapConduit.js";
import type { CaseMapConduit, MapReader } from "../govuk/caseMapConduit.js";
import { CASE_NOT_FOUND_BODY, RIGHT_REQUIRED_BODY, mapWorld, memberRefusal } from "./support/mapWorld.js";

const conduits: CaseMapConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const MEMBERS = "GET /v1/investigations/k-depots/working-set/members";
const VIEW = "GET /v1/investigations/k-depots/views/k-twelve";

async function membersAs(reader: MapReader): Promise<{ status: number; body: unknown }> {
  const conduit = await caseMapConduit({
    readers: [reader],
    cases: [{ id: "k-depots", owning_unit: "supply-unit" }],
    views: [],
    items: [],
    links: [],
    ontology: {},
    geometries: [],
    providers: [],
    defaultProvider: "none",
  });
  conduits.push(conduit);
  const res = await fetch(`${conduit.url}/v1/investigations/k-depots/working-set/members`, { headers: { authorization: `Bearer ${reader.token}` } });
  return { status: res.status, body: await res.json() };
}

describe("the case-map worlds' members refusals (the review of 6c53ba38c, S1)", () => {
  it("MW1: a planted view refusal becomes the members route's own, in the fixture route's words, never the view's", async () => {
    const reader: MapReader = { token: "t-mw1", id: "acct-mw1", unit: "supply-unit", cases: ["k-depots"], clearance: "OFFICIAL", rights: ["investigate"] };
    // The fixture route's own refusals, asked for real.
    const unrighted = await membersAs({ ...reader, rights: [] });
    const outside = await membersAs({ ...reader, cases: [] });
    expect(unrighted).toEqual({ status: 403, body: RIGHT_REQUIRED_BODY });
    expect(outside).toEqual({ status: 404, body: CASE_NOT_FOUND_BODY });
    // The world's mapping gives the same words for each kind of view refusal.
    expect(memberRefusal(403, { detail: { error: "right_required", right: "investigate" } })).toEqual(unrighted);
    for (const body of [{ error: "view_not_found" }, { error: "investigation_not_found" }, { detail: { error: "investigation_not_found" } }]) {
      expect(memberRefusal(404, body), JSON.stringify(body)).toEqual(outside);
    }
    expect(memberRefusal(403, { detail: "Forbidden" })).toEqual(outside);
    const cap = { error: "limit_exceeded", cap_kind: "nodes", cap: 10, would_be: 19, options: ["save_as_view", "filter", "promote_to_batch"] };
    expect(memberRefusal(409, cap)).toEqual({ status: 409, body: cap });
    // And as a world builds it: a planted `view_not_found` never reaches the members answer.
    const world = mapWorld({ answers: [{ request: VIEW, status: 404, body: { error: "view_not_found" } }] });
    expect(world.answers.find((a) => a.request === MEMBERS)).toEqual({ request: MEMBERS, ...outside });
    expect(JSON.stringify(world.answers.filter((a) => a.request === MEMBERS))).not.toContain("view_not_found");
  }, 30_000);
});
