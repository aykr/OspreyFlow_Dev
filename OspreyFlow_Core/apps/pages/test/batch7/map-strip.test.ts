/**
 * The case map's date strip (0.7.5 item 8, F04c; the binding prototype `…/client_prototype_2026-12-05/OspreyFlow_prototype_2026-12-10_mapsidecolumn.html`,
 * its `.dstrip` block and `dsDraw`, lines 100 and following of the built file): under the map and its side column, the case's events by
 * day as bars, the dates chosen marked, and the From and To boxes. The dates are the graph timeline's own `from` and `to` (see
 * `map-dates.test.ts`), so the strip's form is a plain GET of those two fields back to the map: whole with scripts off.
 *
 * Which test fails if it is broken (rule 12):
 *  - the bars not one read of the case's events by day (`fixed_interval`, 86,400 s, the case alone, no window), or a day with no events not
 *    drawn as a bar of its own; a bar's count wrong                                                                          -> MS1
 *  - the dates chosen not marking exactly the days in them                                                                  -> MS1
 *  - a read that fails drawn as "no events", a refused read not naming its right, a 401 not ending the session               -> MS2
 *  - a span past a year drawn as a bar a day anyway, or dropped without a word (rule 2)                                      -> MS3
 *  - a case with no dated events drawn as an empty chart                                                                    -> MS3
 *  - the strip drawn inside the side column or before the map's layout; the form carrying the old dates; Clear shown with
 *    none chosen, or keeping them                                                                                           -> MS4
 *  - the strip missing with scripts off                                                                                     -> MS4 (the page is read as the server sends it)
 *  - the strip's read made when the heat gate is off, or its failure taking the map away                                    -> MS5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import type { Call, Reply } from "../../server/conduit.js";
import { stripPart } from "../../server/caseMapStrip.js";
import { closeAll, openPage } from "../kit/page.js";
import { switchReads } from "../support/analyticsSeam.js";
import { MAP, mapWorld } from "./support/mapWorld.js";

afterEach(async () => {
  switchReads({});
  await closeAll();
});

const ended = (): never => {
  throw new Error("ended");
};
const ok = (body: unknown): Reply => ({ status: 200, json: body }) as Reply;
function stub(answer: (what: Call) => Reply): { call: (what: Call) => Promise<Reply>; calls: Call[] } {
  const calls: Call[] = [];
  return { calls, call: async (what) => (calls.push(what), answer(what)) };
}
const day = (iso: string, count: number): { start: string; end: string; weekday: null; hour: null; label: null; count: number } => ({
  start: `${iso}T00:00:00Z`,
  end: `${new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 19)}Z`,
  weekday: null,
  hour: null,
  label: null,
  count,
});
const histogram = (days: [string, number][]): unknown => ({ bucketing: "fixed_interval", buckets: days.map(([d, n]) => day(d, n)), total: days.reduce((a, [, n]) => a + n, 0) });
const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("the strip's data side", () => {
  it("MS1: one read, by the day, over the case; a day between the first and last with no events is a bar of its own; the dates chosen mark their days", async () => {
    const conduit = stub(() => ok(histogram([["2026-03-08", 3], ["2026-03-10", 5], ["2026-03-12", 1]])));
    const part = await stripPart(conduit.call, "case-1", { from: "2026-03-09", to: "2026-03-10" }, ended);
    expect(conduit.calls).toEqual([
      { method: "POST", path: "/v1/analytics/histogram", json: { filter: { investigation_scope: "case-1" }, bucketing: "fixed_interval", interval_seconds: 86_400 } },
    ]);
    expect(part.bars?.map((b) => [b.day, b.count, b.on])).toEqual([
      ["2026-03-08", 3, false],
      ["2026-03-09", 0, true],
      ["2026-03-10", 5, true],
      ["2026-03-11", 0, false],
      ["2026-03-12", 1, false],
    ]);
    expect(part.says).toBe("9 dated events, 8 March 2026 to 12 March 2026");
    expect(part.problem).toBeUndefined();
  });

  it("MS2: a read that fails is said, never drawn as no events; a 403 names the right; a 401 ends the session", async () => {
    const failed = await stripPart(stub(() => ({ status: 502, json: {} }) as Reply).call, "case-1", null, ended);
    expect(failed.bars).toBeUndefined();
    expect(failed.problem).toBe("The events by day could not be read just now, so the bars are not drawn. You can still choose dates in the boxes.");
    const bad = await stripPart(stub(() => ok({ bucketing: "categorical", buckets: [], total: 0 })).call, "case-1", null, ended);
    expect(bad.problem).toBe(failed.problem);
    const refused = await stripPart(stub(() => ({ status: 403, json: { detail: { error: "right_required", right: "investigate" } } }) as Reply).call, "case-1", null, ended);
    expect(refused.problem).toBe("You need the right “Investigate” to see the events by day, so the bars are not drawn. You can still choose dates in the boxes.");
    await expect(stripPart(stub(() => ({ status: 401, json: {} }) as Reply).call, "case-1", null, ended)).rejects.toThrow("ended");
  });

  it("MS3: a span past a year draws no bars and says so; a case with no dated events says that", async () => {
    const wide = await stripPart(stub(() => ok(histogram([["2024-01-01", 2], ["2026-03-08", 1]]))).call, "case-1", null, ended);
    expect(wide.bars).toBeUndefined();
    expect(wide.problem).toBe("The case's events run over more than a year, so the bars are not drawn. Choose dates in the boxes.");
    expect(wide.says).toBe("3 dated events, 1 January 2024 to 8 March 2026");
    const none = await stripPart(stub(() => ok({ bucketing: "fixed_interval", buckets: [], total: 0 })).call, "case-1", null, ended);
    expect(none.bars).toBeUndefined();
    expect(none.says).toBe("The case has no dated events.");
    expect(none.problem).toBeUndefined();
  });
});

/** The depots world with the day-by-day answer put first: the world's own histogram answer is for the hotspot read and stays. */
function world(days: [string, number][] = [["2026-03-08", 3], ["2026-03-10", 5], ["2026-03-12", 1]], answer?: { status: number; body: unknown }) {
  const w = mapWorld();
  w.answers.unshift({ request: "POST /v1/analytics/histogram", when: { bucketing: "fixed_interval" }, status: answer?.status ?? 200, body: answer?.body ?? histogram(days) });
  return w;
}
const before = (a: Element, b: Element): boolean => Boolean(a.compareDocumentPosition(b) & 4);

describe("the strip on the page", () => {
  it("MS4: under the map's layout and outside the side column; its form sends from and to alone; Clear only with dates, and without them", async () => {
    const page = await openPage(MAP, { recording: world() });
    expect(page.status).toBe(200);
    const d = doc(page.html);
    const strip = d.querySelector("#case-map-strip") as Element;
    expect(strip).not.toBeNull();
    expect(strip.closest("#sidecol")).toBeNull();
    expect(strip.closest("#case-map-layout")).toBeNull();
    expect(before(d.querySelector("#case-map-layout") as Element, strip)).toBe(true);
    expect(before(strip, d.querySelector("#case-map-below") as Element)).toBe(true);
    expect(words(strip.querySelector("h2"))).toBe("Timeline");
    expect(words(strip.querySelector("[data-strip-says]"))).toBe("9 dated events, 8 March 2026 to 12 March 2026");
    expect(words(strip.querySelector("[data-strip-shown]"))).toBe("Shown: all dates");
    expect(strip.querySelectorAll("rect[data-day]")).toHaveLength(5);
    expect(strip.querySelectorAll("rect[data-on]")).toHaveLength(0);
    expect(strip.querySelector("a[href*='from=']")).toBeNull();
    const form = strip.querySelector("form") as HTMLFormElement;
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("action")).toBe("/cases/map");
    expect(Array.from(form.querySelectorAll("input")).map((i) => `${i.getAttribute("name")}=${i.getAttribute("value") ?? ""}`).sort()).toEqual(["case=k-depots", "from=", "graph=now", "to="]);
    expect(words(form.querySelector("button"))).toBe("Show these dates");

    const chosen = await openPage(`${MAP}&from=2026-03-09&to=2026-03-10`, { recording: world() });
    const s = doc(chosen.html).querySelector("#case-map-strip") as Element;
    expect(Array.from(s.querySelectorAll("rect[data-on]")).map((r) => r.getAttribute("data-day"))).toEqual(["2026-03-09", "2026-03-10"]);
    expect(words(s.querySelector("[data-strip-shown]"))).toBe("Shown: 9 March 2026 to 10 March 2026");
    const f = s.querySelector("form") as HTMLFormElement;
    expect(Array.from(f.querySelectorAll("input")).map((i) => `${i.getAttribute("name")}=${i.getAttribute("value") ?? ""}`).sort()).toEqual(["case=k-depots", "from=2026-03-09", "graph=now", "to=2026-03-10"]);
    expect(words(s.querySelector("a[data-strip-clear]"))).toBe("Clear");
    expect(s.querySelector("a[data-strip-clear]")?.getAttribute("href")).toBe("/cases/map?case=k-depots&graph=now");
  }, 60_000);

  it("MS5: the heat gate off makes no read and says so; a read that fails leaves the map whole", async () => {
    switchReads({ heat: false });
    const off = await openPage(MAP, { recording: world() });
    expect(off.status).toBe(200);
    expect(off.conduit.sent.filter((s) => s.request === "POST /v1/analytics/histogram" && s.body.includes("fixed_interval"))).toHaveLength(0);
    expect(doc(off.html).querySelector("#case-map-strip form")).not.toBeNull();
    switchReads({});
    const broken = await openPage(MAP, { recording: world([], { status: 404, body: { error: "investigation_not_found" } }) });
    expect(broken.status).toBe(200);
    expect(doc(broken.html).querySelector("#case-map-places")).not.toBeNull();
    expect(words(doc(broken.html).querySelector("#case-map-strip [data-strip-problem]"))).toContain("could not be read just now");
  }, 60_000);
});
