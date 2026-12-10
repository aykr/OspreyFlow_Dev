/**
 * "Seen at the same camera" for two subjects (0.7.5 batch 7, piece 5; R33, R37, R47; the "near" lane's shapes,
 * `~/v075-reports/2026-12-03_0929_near-shape.md` §2 and its Revision 2). With two subjects chosen and the trail's reads on (A1), the page
 * asks `POST /v1/analytics/seen-together` with the slice, the two subjects and the person's tolerance (15 minutes unless changed, 1 to
 * 1440), and shows the tolerance the answer echoes beside the results, each pair's two times and its place named by position, and
 * "seen together" as inferred, in words. Until A1 the route refused every reader holding `investigate` with 501 `not_available_yet`
 * (R47), and the page says "not available yet" for it, never an error and never nothing found. Since A1 the route answers and no longer
 * sends that 501; the trail's Conduit (`support/trailWorld.ts`) still answers it by default only because the page's handling of it stays
 * until `ProximityNotAvailableBody` is removed after batch 7 lands (A1's report, section 4). Every case that needs an answer cans one.
 *
 * Reading recorded: while the trail's gate is off the page asks neither route (`trail-choose.test.ts` TC5); with it on, it asks this
 * route too and handles its 501, because A1 turns both on and the route's own refusal is not the page's safeguard.
 *
 * Which test fails if it is broken (rule 12):
 *  - the route's 501 read as an error, as nothing found, or a result drawn from it                                    -> TT1
 *  - the request not the slice, the two subjects in order and the tolerance; `node_ids` sent in its filter              -> TT1, TT2, TT3
 *  - the tolerance used not shown beside the results, or the typed value shown in place of the answer's echo            -> TT2, TT3
 *  - a pair's place not named by the case place at its position (R37), or a time missing                                -> TT2
 *  - "seen together" not said to be inferred                                                                             -> TT2
 *  - an item id in the page                                                                                              -> TT2
 *  - a 403 not naming the right; a 404 not the not-found page; a 409 without its options in words, or a part answer
 *    drawn (rule 2); a 422 or a failure or an answer that is not one drawn                                              -> TT4
 *  - one subject chosen and the route asked anyway                                                                       -> TT5
 *  - a page of pairs short of the total drawn as if whole (rule 2)                                                       -> TT6
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                               -> TT1, TT2, TT4
 * TT5 holds an absence (no call): shown red against a planted fault (the two-subject check removed), rule 15.
 */
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TRAIL_WORDS } from "../../server/views/batch7TrailWords.js";
import { closeAll } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { switchReads } from "../support/analyticsSeam.js";
import { CASE, CASE_NOT_FOUND, DOCK, HATCH, I_HATCH, I_VAN, KEEPER, NORTH, RIGHT_REFUSED, TOGETHER, VAN, afterCounts, answering, closeTrail, openTrail, trailPath, trailWorld } from "./support/trailWorld.js";

beforeEach(() => switchReads({}));
afterEach(async () => {
  switchReads({});
  await closeTrail();
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const sectionText = (html: string): string => (doc(html).querySelector("#case-map-together")?.textContent ?? "").replace(/\s+/g, " ").trim();
const cells = (html: string, id: string): string[][] =>
  Array.from(doc(html).querySelectorAll(`#${id} tbody tr`)).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim()));
const SLICE = { trail_from: "8 March 2026 07:00", trail_to: "8 March 2026 09:00" };
const WINDOW = { valid_from: "2026-03-08T07:00:00Z", valid_to: "2026-03-08T09:00:59Z" };
const TWO = { trail: [String(I_VAN), String(I_HATCH)], ...SLICE };
const togetherReads = (page: { reads: { request: string; body: unknown }[] }): unknown[] => page.reads.filter((r) => r.request === TOGETHER).map((r) => r.body);

/** The route's answer once A1 lands (§2): two pairs, the first at the dock and the second at North Parade. */
function answer(tolerance = 15, extra: Record<string, unknown> = {}): { request: string; status: number; body: unknown } {
  return {
    request: TOGETHER,
    status: 200,
    body: {
      state: "inferred",
      tolerance_minutes: tolerance,
      subjects: [VAN.id, HATCH.id],
      total: 2,
      together: [
        { first_at: "2026-03-08T07:36:00Z", second_at: "2026-03-08T07:33:00Z", lat: DOCK.lat, lon: DOCK.lon },
        { first_at: "2026-03-08T07:44:00Z", second_at: "2026-03-08T07:47:00Z", lat: NORTH.lat, lon: NORTH.lon },
      ],
      ...extra,
    },
  };
}

describe("seen at the same camera (R33, R47)", () => {
  it("TT1: the route's 501 until A1 is said as not available yet: no result, no error, and the trail still shown", async () => {
    const page = await openTrail(trailPath(TWO));
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(togetherReads(page)).toEqual([{ sightings: { investigation_scope: CASE, window: WINDOW }, subjects: [VAN.id, HATCH.id], tolerance_minutes: 15, offset: 0, limit: 50 }]);
    const text = sectionText(page.html);
    expect(text).toContain(TRAIL_WORDS.togetherNotYet);
    expect(text).not.toContain(TRAIL_WORDS.togetherFailed);
    expect(text).not.toContain(TRAIL_WORDS.togetherNone(15));
    expect(doc(page.html).querySelector("#case-map-together [role=alert]")).toBeNull();
    expect(doc(page.html).querySelector("#case-map-together-pairs")).toBeNull();
    expect(doc(page.html).querySelector("#case-map-trail-sightings")).not.toBeNull();
  }, 30_000);

  it("TT2: once A1 lands, each pair's two times and its place, the tolerance used beside them, and 'seen together' said to be inferred", async () => {
    const page = await openTrail(trailPath(TWO), answering(trailWorld(), answer()));
    expect(page.status).toBe(200);
    await checkPage(page);
    const text = sectionText(page.html);
    expect(text).toContain(TRAIL_WORDS.togetherUsed(15, "ZZ26 VXA", "ZZ19 KPT"));
    expect(text).toContain(TRAIL_WORDS.inferred);
    expect(cells(page.html, "case-map-together-pairs")).toEqual([
      ["Dock Approach camera", "8 March 2026 at 07:36 UTC", "8 March 2026 at 07:33 UTC"],
      ["North Parade camera", "8 March 2026 at 07:44 UTC", "8 March 2026 at 07:47 UTC"],
    ]);
    const head = Array.from(doc(page.html).querySelectorAll("#case-map-together-pairs thead th")).map((th) => (th.textContent ?? "").trim());
    expect(head).toEqual(["Seen at", "ZZ26 VXA", "ZZ19 KPT"]);
    for (const id of [VAN.id, HATCH.id, KEEPER.id]) expect(page.html).not.toContain(id);
  }, 30_000);

  it("TT3: the person's tolerance is sent, and the value the answer echoes is the one shown; a tolerance out of range is said and nothing is read", async () => {
    const page = await openTrail(trailPath({ ...TWO, trail_tolerance: "30" }), answering(trailWorld(), answer(30)));
    expect((togetherReads(page)[0] as { tolerance_minutes: number }).tolerance_minutes).toBe(30);
    expect(sectionText(page.html)).toContain(TRAIL_WORDS.togetherUsed(30, "ZZ26 VXA", "ZZ19 KPT"));
    // The answer's echo, not the typed value, is what is shown.
    const echoed = await openTrail(trailPath({ ...TWO, trail_tolerance: "30" }), answering(trailWorld(), answer(20)));
    expect(sectionText(echoed.html)).toContain(TRAIL_WORDS.togetherUsed(20, "ZZ26 VXA", "ZZ19 KPT"));
    for (const bad of ["0", "1441", "ten", "1.5"]) {
      const refused = await openTrail(trailPath({ ...TWO, trail_tolerance: bad }));
      expect(doc(refused.html).querySelector(".govuk-error-summary")?.textContent).toContain(TRAIL_WORDS.badTolerance);
      expect(afterCounts(refused)).toEqual([]);
    }
  }, 60_000);

  it("TT4: a 403 names the right, a 404 is the not-found page, a 409 gives its options in words and no part answer, and a 422 or a failure is said", async () => {
    const right = await openTrail(trailPath(TWO), answering(trailWorld(), { request: TOGETHER, status: 403, body: RIGHT_REFUSED }));
    await checkPage(right);
    expect(sectionText(right.html)).toContain(TRAIL_WORDS.togetherRight("Investigate"));
    expect(doc(right.html).querySelector("#case-map-together-pairs")).toBeNull();

    const gone = await openTrail(trailPath(TWO), answering(trailWorld(), { request: TOGETHER, status: 404, body: CASE_NOT_FOUND }));
    expect(gone.status).toBe(404);

    const limit = { error: "limit_exceeded", cap_kind: "pairs", cap: 100000, would_be: 150000, options: ["narrow_the_window", "choose_a_smaller_tolerance"] };
    const many = await openTrail(trailPath(TWO), answering(trailWorld(), { request: TOGETHER, status: 409, body: limit }));
    await checkPage(many);
    const text = sectionText(many.html);
    expect(text).toContain(TRAIL_WORDS.togetherTooMany(150000, 100000));
    expect(text).toContain(TRAIL_WORDS.togetherOptions["narrow_the_window"]);
    expect(text).toContain(TRAIL_WORDS.togetherOptions["choose_a_smaller_tolerance"]);
    expect(doc(many.html).querySelector("#case-map-together-pairs")).toBeNull();

    const asked = await openTrail(trailPath(TWO), answering(trailWorld(), { request: TOGETHER, status: 422, body: { detail: [{ type: "value_error" }] } }));
    expect(sectionText(asked.html)).toContain(TRAIL_WORDS.togetherAsked);
    for (const failed of [
      { request: TOGETHER, status: 500, body: { detail: "boom" } },
      answer(15, { state: "asserted" }),
      answer(15, { subjects: [HATCH.id, VAN.id] }),
      answer(15, { total: 1 }),
      { request: TOGETHER, status: 409, body: { error: "limit_exceeded" } },
    ]) {
      const page = await openTrail(trailPath(TWO), answering(trailWorld(), failed));
      expect(sectionText(page.html)).toContain(TRAIL_WORDS.togetherFailed);
      expect(doc(page.html).querySelector("#case-map-together-pairs")).toBeNull();
    }
  }, 60_000);

  it("TT5: with one subject the route is not asked", async () => {
    const page = await openTrail(trailPath({ trail: String(I_VAN), ...SLICE }), answering(trailWorld(), answer()));
    expect(page.status).toBe(200);
    expect(togetherReads(page)).toEqual([]);
    expect(doc(page.html).querySelector("#case-map-together-pairs")).toBeNull();
  }, 30_000);

  it("TT6: a page of pairs short of the total says how many there are (rule 2)", async () => {
    const page = await openTrail(trailPath(TWO), answering(trailWorld(), answer(15, { total: 60 })));
    expect(sectionText(page.html)).toContain(TRAIL_WORDS.togetherMore(2, 60));
  }, 30_000);
});
