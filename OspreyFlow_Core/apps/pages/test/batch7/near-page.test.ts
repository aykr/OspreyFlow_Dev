/**
 * "Who was near" (0.7.5 batch 7, piece 4 builds piece 6's page; R30, R33, R37, R47; the sketch's Throw-overs step 2): the page
 * `/cases/map/near?case=…&view=…&boundary=…`, reached from a drawn boundary's result on the case map. Run with the kit against answers
 * recorded in the shapes the "near" lane published (`support/nearWorld.ts`), the 200 and every refusal of its table, with each request's
 * body kept so the test asserts what the page asked.
 *
 * Which test fails if it is broken (rule 12):
 *  - R47's 501 read as an error, as an empty answer, or drawn as results; "not available yet" not said             -> NR4
 *  - the tolerance not shown beside the results, or shown from the form rather than the answer's echo (R33)     -> NR1
 *  - "seen near an incident" shown without "Inferred" in words (the brief's section 4), or a non-inferred answer shown -> NR1, NR11
 *  - subjects out of the answer's order, named by id, or one outside the view not named in words                -> NR1
 *  - a match's place not named by the case place at that exact position (R37), or a camera not "a camera"       -> NR1
 *  - the rest not counted (total less those shown): a silent cut (rule 2)                                        -> NR1
 *  - a node id or a reference in the page (rule 7)                                                              -> NR1
 *  - the request: tolerance (15 by default), min_incidents (2 for "more than once"), the boundary's corners, both
 *    filters naming the case, the incidents' window and the reads' window widened by the tolerance                -> NR2
 *  - a 409 drawn as a part answer, or its options not said in words (rule 2)                                    -> NR5
 *  - a reader without `investigate` not told the right (REQ-044)                                                 -> NR6
 *  - a case the reader cannot see not the not-found page, or a different page from no case at all               -> NR7
 *  - a 422 not said, or drawn as results                                                                         -> NR8
 *  - a tolerance that is not one sent anyway, or not said at the field and in a summary (REQ-008)               -> NR9
 *  - no boundary, or a boundary that is not one, asked anyway                                                    -> NR10
 *  - a 401 not said as the session ended                                                                         -> NR12
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                       -> NR1, NR4 to NR10
 */
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { NEAR_WORDS } from "../../server/views/batch7NearWords.js";
import { rightName } from "../../server/views/helpWords.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { closeAll } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { switchReads } from "../support/analyticsSeam.js";
import { BOUNDARY, CASE, NEAR, NEAR_PATH, IDS, REFUSALS, answer200, closeNear, nearWorld, openNear } from "./support/nearWorld.js";

// The page asks its route only once A1 is in (`analyticsGates.ts`, `near`; batch 7 review M1 (b)): each case switches it on through the
// test seam, as A1 will in code, except AG4's, which proves that off, nothing is asked.
beforeEach(() => switchReads({}));

afterEach(async () => {
  switchReads({});
  await closeNear();
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const results = (html: string): string => words(doc(html).getElementById("near-results"));
const rows = (html: string): string[][] => Array.from(doc(html).querySelectorAll("#near-results table tbody tr")).map((tr) => Array.from(tr.children).map(words));
const nearBodies = (sent: { request: string; body: unknown }[]): Record<string, unknown>[] => sent.filter((s) => s.request === NEAR).map((s) => s.body as Record<string, unknown>);

describe("who was near (batch 7, piece 6's page)", () => {
  it("NR1: the subjects most incidents first, each named as the case's graph names it, its places by the case's place there, the tolerance used beside them, and Inferred said", async () => {
    const { page } = await openNear(NEAR_PATH, nearWorld([answer200()]));
    expect(page.status).toBe(200);
    await checkPage(page);
    const said = results(page.html);
    // R33: the tolerance used, from the answer, beside the results.
    expect(said).toContain(NEAR_WORDS.tolerance(15));
    expect(said).toContain(NEAR_WORDS.inferred);
    expect(said).toContain(NEAR_WORDS.incidents(262));
    expect(rows(page.html)).toEqual([
      ["Grey van", NEAR_WORDS.near(14, 9), "Perimeter camera (2 times), Depot A, a camera"],
      ["White pickup", NEAR_WORDS.near(6, 5), "Depot A"],
      [NEAR_WORDS.notOnGraph, NEAR_WORDS.near(2, 2), "Perimeter camera"],
    ]);
    // The column and the caption say inferred too.
    expect(words(doc(page.html).querySelector("#near-results table caption"))).toContain("(inferred)");
    expect(words(doc(page.html).querySelector("#near-results table thead"))).toContain(NEAR_WORDS.headers.near);
    // Rule 2: the rest counted, never cut silently.
    expect(said).toContain(NEAR_WORDS.others(431, 1));
    // Rule 7: no id of any item, event or reference.
    for (const id of IDS) expect(page.html, id).not.toContain(id);
    // The tolerance shown is the answer's echo, not the form's: asked 15, told 25, the page says 25.
    const echoed = await openNear(NEAR_PATH, nearWorld([answer200({ tolerance_minutes: 25 })]));
    expect(results(echoed.page.html)).toContain(NEAR_WORDS.tolerance(25));
    expect(results(echoed.page.html)).not.toContain(NEAR_WORDS.tolerance(15));
  }, 30_000);

  it("NR2: the request names the case in both filters, sends the drawn corners and 15 minutes by default; the form asks for 30 minutes, more than once and a window", async () => {
    const { page, sent, unrecorded } = await openNear(NEAR_PATH, nearWorld([answer200()]));
    expect(unrecorded).toEqual([]);
    expect(nearBodies(sent)).toEqual([
      {
        incidents: { investigation_scope: CASE, edge_types: ["occurred_at"] },
        sightings: { investigation_scope: CASE, edge_types: ["present_at"] },
        boundary: BOUNDARY.split("\n").map((line) => {
          const [lat, lon] = line.split(",").map(Number);
          return { lat, lon };
        }),
        tolerance_minutes: 15,
        min_incidents: 1,
        offset: 0,
        limit: 50,
      },
    ]);
    const asked = await submit(page, { button: NEAR_WORDS.find }, { minutes: "30", more: "1", from: "2026-03-01", to: "2026-04-30" });
    expect(asked.status).toBe(200);
    await checkPage(asked);
    const second = nearBodies(sent)[1];
    expect(second).toMatchObject({
      incidents: { investigation_scope: CASE, edge_types: ["occurred_at"], window: { valid_from: "2026-03-01T00:00:00Z", valid_to: "2026-05-01T00:00:00Z" } },
      // A read can be near an incident of the window only within the tolerance of it.
      sightings: { investigation_scope: CASE, edge_types: ["present_at"], window: { valid_from: "2026-02-28T23:30:00Z", valid_to: "2026-05-01T00:30:00Z" } },
      tolerance_minutes: 30,
      min_incidents: 2,
    });
    expect(second?.["boundary"]).toEqual(nearBodies(sent)[0]?.["boundary"]);
    // The form keeps what was asked.
    const d = doc(asked.html);
    expect(d.querySelector<HTMLInputElement>("input[name='minutes']")?.value).toBe("30");
    expect(d.querySelector<HTMLInputElement>("input[name='more']")?.checked).toBe(true);
  }, 30_000);

  it("NR4 (R47): until security fix A1, the 501 is said as not available yet, in words: no results, no error summary, no alert", async () => {
    const { page } = await openNear(NEAR_PATH, nearWorld([REFUSALS.notYet]));
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(results(page.html)).toContain(NEAR_WORDS.notYet);
    const d = doc(page.html);
    expect(d.querySelector("#near-results table")).toBeNull();
    expect(d.querySelector(".govuk-error-summary")).toBeNull();
    expect(d.querySelector("[role='alert']")).toBeNull();
    expect(results(page.html)).not.toContain(NEAR_WORDS.nobody(15));
    expect(results(page.html)).not.toContain(NEAR_WORDS.unreadable);
    // The form stays, to ask again later.
    expect(d.querySelector("form#near-form")).not.toBeNull();
  }, 30_000);

  it("NR5 (rule 2): a 409 says how much there was and what to do, in words, and shows no part answer", async () => {
    const { page } = await openNear(NEAR_PATH, nearWorld([REFUSALS.limit]));
    expect(page.status).toBe(409);
    await checkPage(page);
    const said = results(page.html);
    expect(said).toContain(NEAR_WORDS.limit("reads", 312480, 200000));
    const options = Array.from(doc(page.html).querySelectorAll("#near-limit li")).map(words);
    expect(options).toEqual([NEAR_WORDS.options["narrow_the_window"], NEAR_WORDS.options["draw_a_smaller_boundary"], NEAR_WORDS.options["choose_fewer_incidents"]]);
    expect(doc(page.html).querySelector("#near-results table")).toBeNull();
  }, 30_000);

  it("NR6 (REQ-044): a reader without investigate is told the right, and what to do", async () => {
    const { page } = await openNear(NEAR_PATH, nearWorld([REFUSALS.right]));
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(page.text).toContain(`You need the right “${rightName("investigate")}” to ${NEAR_WORDS.rightDoing}.`);
    expect(page.text).toContain("Ask an administrator");
    expect(doc(page.html).querySelector("#near-results table")).toBeNull();
  }, 30_000);

  it("NR7: a case the reader cannot see is the not-found page, the same as no case at all", async () => {
    const refused = await openNear(NEAR_PATH, nearWorld([REFUSALS.notFound]));
    expect(refused.page.status).toBe(404);
    expect(refused.page.text).toContain(NOT_FOUND.title);
    const hidden = await openNear(NEAR_PATH, nearWorld([], { answers: [{ request: "GET /v1/investigations/k-depots/views/k-twelve", status: 404, body: { detail: { error: "investigation_not_found" } } }] }));
    expect(hidden.page.status).toBe(404);
    expect(nearBodies(hidden.sent)).toEqual([]);
    const none = await openNear("/cases/map/near?graph=now&boundary=1", nearWorld([]));
    expect(none.page.status).toBe(404);
    const main = (html: string): string => words(doc(html).querySelector("main"));
    expect(main(refused.page.html)).toBe(main(none.page.html));
    expect(main(hidden.page.html)).toBe(main(none.page.html));
  }, 30_000);

  it("NR8: a 422 is said in words, with no results", async () => {
    const { page } = await openNear(NEAR_PATH, nearWorld([REFUSALS.malformed]));
    expect(page.status).toBe(422);
    await checkPage(page);
    expect(results(page.html)).toContain(NEAR_WORDS.refused);
    expect(page.html).not.toContain("fewer than 3 different corners");
    expect(doc(page.html).querySelector("#near-results table")).toBeNull();
  }, 30_000);

  it("NR9 (REQ-008): a tolerance that is not whole minutes from 1 to 1440 is said at its field and in a summary, and nothing is asked", async () => {
    for (const typed of ["0", "1441", "abc", "15.5", ""]) {
      const { page, sent } = await openNear(`${NEAR_PATH}&minutes=${encodeURIComponent(typed)}`, nearWorld([answer200()]));
      expect(page.status, typed).toBe(200);
      await checkPage(page);
      const d = doc(page.html);
      expect(words(d.querySelector(".govuk-error-summary")), typed).toContain(NEAR_WORDS.minutesProblem);
      expect(words(d.getElementById("near-minutes-error")), typed).toContain(NEAR_WORDS.minutesProblem);
      expect(nearBodies(sent), typed).toEqual([]);
      expect(d.querySelector("#near-results table"), typed).toBeNull();
    }
  }, 60_000);

  it("NR10: with no boundary, or one that is not one, the page says to draw one on the map and asks nothing", async () => {
    for (const path of ["/cases/map/near?case=k-depots&graph=now", `/cases/map/near?case=k-depots&graph=now&boundary=${encodeURIComponent("51.42, -1.142\n51.44, -1.142")}`]) {
      const { page, sent } = await openNear(path, nearWorld([answer200()]));
      expect(page.status, path).toBe(200);
      await checkPage(page);
      expect(page.text, path).toContain(NEAR_WORDS.noBoundary);
      const link = Array.from(doc(page.html).querySelectorAll("a")).find((a) => words(a) === NEAR_WORDS.drawBoundary);
      expect(link?.getAttribute("href"), path).toBe("/cases/map?case=k-depots&graph=now#case-map-boundary");
      expect(nearBodies(sent), path).toEqual([]);
    }
  }, 30_000);

  it("NR11: an answer that does not say inferred, or is not the published shape, is not shown", async () => {
    for (const body of [{ state: "confirmed" }, { subjects: "none" }]) {
      const { page } = await openNear(NEAR_PATH, nearWorld([{ ...answer200(), body: { ...(answer200().body as object), ...body } }]));
      expect(page.status).toBe(502);
      expect(page.text).toContain(NEAR_WORDS.unreadable);
      expect(doc(page.html).querySelector("#near-results table")).toBeNull();
    }
  }, 30_000);

  it("NR12: a 401 says the session ended", async () => {
    const { page } = await openNear(NEAR_PATH, nearWorld([REFUSALS.ended]));
    expect(page.status).toBe(401);
    expect(page.text).toMatch(/sign in/i);
  }, 30_000);

  it("NR13: the form sent as served, its dates left empty, asks with no window (found by the browser proof: empty dates were refused)", async () => {
    const { page, sent } = await openNear(NEAR_PATH, nearWorld([answer200()]));
    const asked = await submit(page, { button: NEAR_WORDS.find }, { minutes: "20" });
    expect(asked.status).toBe(200);
    expect(doc(asked.html).querySelector(".govuk-error-summary")).toBeNull();
    const second = nearBodies(sent)[1];
    expect(second?.["tolerance_minutes"]).toBe(20);
    expect(second?.["incidents"]).toEqual({ investigation_scope: CASE, edge_types: ["occurred_at"] });
    expect(second?.["sightings"]).toEqual({ investigation_scope: CASE, edge_types: ["present_at"] });
  }, 30_000);

  it("NR14 (rule 2): a view past the working-set cap is the typed refusal's page, its options in words, and nothing more is asked", async () => {
    const cap = { request: "GET /v1/investigations/k-depots/views/k-twelve", status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 10, would_be: 19, options: ["filter", "promote_to_batch"] } };
    const { page, sent } = await openNear(NEAR_PATH, nearWorld([answer200()], { answers: [cap] }));
    expect(page.status).toBe(409);
    await checkPage(page);
    // The cap's two options (R146: no saved views, so no smaller view).
    expect(doc(page.html).querySelectorAll("main li").length).toBe(2);
    expect(nearBodies(sent)).toEqual([]);
  }, 30_000);
  it("AG4 (batch 7 review M1 (b)): with the near read off, as it was until A1, a whole form asks the route nothing and says not available yet, with no error and no results", async () => {
    switchReads({ near: false });
    const { page, sent } = await openNear(NEAR_PATH, nearWorld([answer200()]));
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(nearBodies(sent)).toEqual([]);
    expect(results(page.html)).toContain(NEAR_WORDS.notYet);
    expect(doc(page.html).querySelectorAll("#near-results table").length).toBe(0);
    expect(doc(page.html).querySelectorAll("[role='alert']").length).toBe(0);
  }, 30_000);
});
