/**
 * The trail's sightings, read since security fix A1 (0.7.5 batch 7, piece 5; R31, R32, R37, R41; the brief's section 4). The reads are
 * on in code (`ANALYTICS_READS.trail`); each case starts from the code's own (`switchReads({})`), against the trail's Conduit
 * (`support/trailWorld.ts`), which models the sightings route with its window, its order, its cap and its refusals (rule 15).
 *
 * Which test fails if it is broken (rule 12):
 *  - the read not one subject a call, not the case's, not the chosen subject's item, or the slice not sent as its window      -> TS1
 *  - the typed slice read wrongly (its last minute cut off, or the time read as local time)                                  -> TS1
 *  - a sighting named by anything but the case place at that exact position, or a camera's name invented                     -> TS1
 *  - the table not whole with scripts off: no time, subject with its pattern, place, or time since the last                  -> TS1, TS3
 *  - no slice typed and no default, or a default that is not the day (UTC) of the first sighting, or the default unsaid     -> TS2
 *  - two subjects not merged in time order, "since last" not each subject's own, a pattern unnamed (colour the only signal)  -> TS3
 *  - "Between two cameras the position is not known" missing from a trail                                                    -> TS3
 *  - previous and next not links with scripts off, not marking the row, or a step that carries an item id                    -> TS4
 *  - a step that is not one of the slice's sightings breaking the page, or marked silently                                   -> TS4
 *  - the data block missing a sighting's position, time, subject or name, or carrying an item id (MP32)                       -> TS5
 *  - a 403 not naming the right; a 404 not the not-found page; a failure or an answer that is not one drawn as a trail       -> TS6
 *  - an answer at the adapters' cap drawn as if whole (rule 2: never truncate silently)                                       -> TS7
 *  - a slice typed wrongly read anyway, or refused without words at the field and in an error summary                         -> TS8
 *  - no sighting said as nothing                                                                                              -> TS9
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                                    -> TS1, TS3, TS4, TS6, TS8
 */
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SIGHTINGS_CAP, TRAIL_WORDS } from "../../server/views/batch7TrailWords.js";
import { closeAll } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import type { Item } from "../govuk/savedViewConduit.js";
import { switchReads } from "../support/analyticsSeam.js";
import { CAMERAS, CASE, DOCK, HATCH, I_HATCH, I_VAN, KEEPER, NORTH, NOWHERE, RIGHT_REFUSED, CASE_NOT_FOUND, SEEN, SIGHTINGS, VAN, afterCounts, answering, closeTrail, openTrail, trailPath, trailWorld, withReads } from "./support/trailWorld.js";

beforeEach(() => switchReads({}));
afterEach(async () => {
  switchReads({});
  await closeTrail();
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const dataOf = (html: string): Record<string, unknown> => JSON.parse(doc(html).getElementById("page-data")?.textContent ?? "{}") as Record<string, unknown>;
const cells = (html: string, id: string): string[][] =>
  Array.from(doc(html).querySelectorAll(`#${id} tbody tr`)).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim()));
const IDS = [VAN.id, HATCH.id, KEEPER.id, "k-person-1", ...CAMERAS.map((c) => c.id)];
const SLICE = { trail_from: "8 March 2026 07:00", trail_to: "8 March 2026 09:00" };
const WINDOW = { valid_from: "2026-03-08T07:00:00Z", valid_to: "2026-03-08T09:00:59Z" };
/** The sightings reads after the list's counts (R231: each vehicle and person read once with no window, first; `afterCounts`). */
const sightingReads = (page: { reads: { request: string; body: unknown }[] }, counted?: readonly string[]): unknown[] => afterCounts(page, counted).filter((r) => r.request === SIGHTINGS).map((r) => r.body);

describe("the trail's sightings, after A1 (R41)", () => {
  it("TS1: one subject is read with the slice as its window, and each sighting is listed, named by the case place at its position or 'a camera'", async () => {
    const page = await openTrail(trailPath({ trail: String(I_VAN), ...SLICE }));
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(sightingReads(page)).toEqual([{ filter: { investigation_scope: CASE, node_ids: [VAN.id], window: WINDOW } }]);
    expect(cells(page.html, "case-map-trail-sightings")).toEqual([
      ["8 March 2026 at 07:31 UTC", "ZZ26 VXA (long dashes)", "North Parade camera", "first"],
      ["8 March 2026 at 07:36 UTC", "ZZ26 VXA (long dashes)", "Dock Approach camera", "5 min"],
      ["8 March 2026 at 07:40 UTC", "ZZ26 VXA (long dashes)", "a camera", "4 min"],
      ["8 March 2026 at 07:44 UTC", "ZZ26 VXA (long dashes)", "North Parade camera", "4 min"],
    ]);
    const text = mainText(page.html);
    expect(text).toContain("The time slice is 8 March 2026 at 07:00 UTC to 8 March 2026 at 09:00 UTC.");
    expect(text).toContain(TRAIL_WORDS.counted("ZZ26 VXA", 4));
    expect(text).not.toContain(TRAIL_WORDS.notYet);
    for (const id of IDS) expect(page.html).not.toContain(id);
  }, 30_000);

  it("TS2: with no slice typed, the slice is the day (UTC) of the first sighting, found from the list's own read with no window, and said", async () => {
    const page = await openTrail(trailPath({ trail: String(I_VAN) }));
    expect(page.status).toBe(200);
    // The first sighting is the list's count read's (R231): no read with no window after the counts.
    expect(sightingReads(page)).toEqual([
      { filter: { investigation_scope: CASE, node_ids: [VAN.id], window: { valid_from: "2026-03-08T00:00:00Z", valid_to: "2026-03-08T23:59:59Z" } } },
    ]);
    const text = mainText(page.html);
    expect(text).toContain(TRAIL_WORDS.defaultSlice);
    expect(text).toContain("The time slice is 8 March 2026 at 00:00 UTC to 8 March 2026 at 23:59 UTC.");
    // The next day's sighting is the Conduit's to leave out, and it does: four rows.
    expect(cells(page.html, "case-map-trail-sightings")).toHaveLength(4);
    const d = doc(page.html);
    expect(d.querySelector<HTMLInputElement>("#trail-from")?.value).toBe("8 March 2026 00:00");
    expect(d.querySelector<HTMLInputElement>("#trail-to")?.value).toBe("8 March 2026 23:59");
  }, 30_000);

  it("TS3: two subjects are merged in time order, each with its own line pattern named in words, its own 'since last', and the words on the unknown between", async () => {
    const page = await openTrail(trailPath({ trail: [String(I_VAN), String(I_HATCH)], ...SLICE }));
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(sightingReads(page)).toEqual([
      { filter: { investigation_scope: CASE, node_ids: [VAN.id], window: WINDOW } },
      { filter: { investigation_scope: CASE, node_ids: [HATCH.id], window: WINDOW } },
    ]);
    expect(cells(page.html, "case-map-trail-sightings")).toEqual([
      ["8 March 2026 at 07:31 UTC", "ZZ26 VXA (long dashes)", "North Parade camera", "first"],
      ["8 March 2026 at 07:33 UTC", "ZZ19 KPT (dots)", "Dock Approach camera", "first"],
      ["8 March 2026 at 07:36 UTC", "ZZ26 VXA (long dashes)", "Dock Approach camera", "5 min"],
      ["8 March 2026 at 07:40 UTC", "ZZ26 VXA (long dashes)", "a camera", "4 min"],
      ["8 March 2026 at 07:44 UTC", "ZZ26 VXA (long dashes)", "North Parade camera", "4 min"],
      ["8 March 2026 at 07:47 UTC", "ZZ19 KPT (dots)", "North Parade camera", "14 min"],
    ]);
    const legend = Array.from(doc(page.html).querySelectorAll("#case-map-trail-legend li")).map((li) => (li.textContent ?? "").trim());
    expect(legend).toEqual(["ZZ26 VXA: long dashes", "ZZ19 KPT: dots"]);
    expect(mainText(page.html)).toContain(TRAIL_WORDS.between);
  }, 30_000);

  it("TS4: previous and next are links that mark their row and carry no item id; a step that is not one of the slice's is said", async () => {
    const page = await openTrail(trailPath({ trail: String(I_VAN), ...SLICE, trail_at: "1" }));
    await checkPage(page);
    const d = doc(page.html);
    const current = d.querySelectorAll("#case-map-trail-sightings [aria-current]");
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe("8 March 2026 at 07:36 UTC");
    expect(d.querySelector("#case-map-trail-current")?.textContent).toBe(TRAIL_WORDS.stepping(2, 4, "ZZ26 VXA", "Dock Approach camera", "8 March 2026 at 07:36 UTC"));
    const steps = Array.from(d.querySelectorAll<HTMLAnchorElement>("#case-map-trail-steps a")).map((a) => [a.textContent, a.getAttribute("href") ?? ""]);
    expect(steps.map(([w]) => w)).toEqual([TRAIL_WORDS.previous, TRAIL_WORDS.next]);
    expect(steps[0]?.[1]).toMatch(/[?&]trail_at=0$/);
    expect(steps[1]?.[1]).toMatch(/[?&]trail_at=2$/);
    for (const [, href] of steps) for (const id of IDS) expect(href).not.toContain(id);
    expect((dataOf(page.html)["trail"] as { current: number | null }).current).toBe(1);
    // Scripts off: the next link is followed like any other.
    const next = withReads(await follow(page, TRAIL_WORDS.next));
    expect(next.status).toBe(200);
    expect(doc(next.html).querySelector("#case-map-trail-sightings [aria-current]")?.textContent).toBe("8 March 2026 at 07:40 UTC");
    // The first has no previous, the last no next.
    const first = await openTrail(trailPath({ trail: String(I_VAN), ...SLICE, trail_at: "0" }));
    expect(Array.from(doc(first.html).querySelectorAll("#case-map-trail-steps a")).map((a) => a.textContent)).toEqual([TRAIL_WORDS.next]);
    const last = await openTrail(trailPath({ trail: String(I_VAN), ...SLICE, trail_at: "3" }));
    expect(Array.from(doc(last.html).querySelectorAll("#case-map-trail-steps a")).map((a) => a.textContent)).toEqual([TRAIL_WORDS.previous]);
    // A step that is not one of them.
    const bad = await openTrail(trailPath({ trail: String(I_VAN), ...SLICE, trail_at: "9" }));
    expect(bad.status).toBe(200);
    expect(mainText(bad.html)).toContain(TRAIL_WORDS.badStep);
    expect(doc(bad.html).querySelector("#case-map-trail-sightings [aria-current]")).toBeNull();
  }, 30_000);

  it("TS5: the data block holds each sighting's time, position, subject and name, each subject's pattern, and no item id", async () => {
    const page = await openTrail(trailPath({ trail: [String(I_VAN), String(I_HATCH)], ...SLICE }));
    const trail = dataOf(page.html)["trail"] as {
      subjects: { name: string; pattern: string; dashes: number[]; colour: string }[];
      sightings: { t: number; lat: number; lng: number; s: number; at: string }[];
      from: number;
      to: number;
      current: number | null;
    };
    expect(trail.subjects.map((s) => [s.name, s.pattern])).toEqual([
      ["ZZ26 VXA", "long dashes"],
      ["ZZ19 KPT", "dots"],
    ]);
    expect(trail.subjects[0]?.dashes).not.toEqual(trail.subjects[1]?.dashes);
    expect(trail.subjects.map((s) => s.colour)).toEqual(["ch-rose", "ch-azure"]);
    expect(trail.sightings[0]).toEqual({ t: Date.parse("2026-03-08T07:31:00Z"), lat: NORTH.lat, lng: NORTH.lon, s: 0, at: "North Parade camera" });
    expect(trail.sightings[1]).toEqual({ t: Date.parse("2026-03-08T07:33:00Z"), lat: DOCK.lat, lng: DOCK.lon, s: 1, at: "Dock Approach camera" });
    expect(trail.sightings[3]).toEqual({ t: Date.parse("2026-03-08T07:40:00Z"), lat: NOWHERE.lat, lng: NOWHERE.lon, s: 0, at: "a camera" });
    expect(trail.sightings).toHaveLength(6);
    expect([trail.from, trail.to]).toEqual([Date.parse("2026-03-08T07:00:00Z"), Date.parse("2026-03-08T09:00:59Z")]);
    expect(trail.current).toBeNull();
    const block = doc(page.html).getElementById("page-data")?.textContent ?? "";
    for (const id of IDS) expect(block).not.toContain(id);
  }, 30_000);

  it("TS6: a 403 names the right, a 404 is the not-found page, and a failure or an answer that is not one is said; none draws a trail", async () => {
    const path = trailPath({ trail: String(I_VAN), ...SLICE });
    const refused = await openTrail(path, answering(trailWorld(), { request: SIGHTINGS, status: 403, body: RIGHT_REFUSED }));
    expect(refused.status).toBe(200);
    await checkPage(refused);
    expect(mainText(refused.html)).toContain(TRAIL_WORDS.rightNeeded("Investigate"));
    expect(doc(refused.html).querySelector("#case-map-trail-sightings")).toBeNull();
    expect(dataOf(refused.html)["trail"]).toBeUndefined();
    // The map and its places stay.
    expect(doc(refused.html).querySelector("#case-map-places")).not.toBeNull();

    const gone = await openTrail(path, answering(trailWorld(), { request: SIGHTINGS, status: 404, body: CASE_NOT_FOUND }));
    const nothing = await openTrail("/nothing-is-served-here");
    expect(gone.status).toBe(404);
    expect(gone.text.replace(/\s+/g, " ")).toBe(nothing.text.replace(/\s+/g, " "));

    for (const answer of [
      { request: SIGHTINGS, status: 500, body: { detail: "boom" } },
      { request: SIGHTINGS, status: 200, body: { sightings: [] } },
      { request: SIGHTINGS, status: 200, body: [{ occurred_at: "not a time", lat: 51, lon: -1 }] },
      { request: SIGHTINGS, status: 200, body: [{ occurred_at: "2026-03-08T07:31:00Z", lat: 91, lon: -1 }] },
    ]) {
      const failed = await openTrail(path, answering(trailWorld(), answer));
      expect(failed.status).toBe(200);
      expect(mainText(failed.html)).toContain(TRAIL_WORDS.failed);
      expect(doc(failed.html).querySelector("#case-map-trail-sightings")).toBeNull();
      expect(dataOf(failed.html)["trail"]).toBeUndefined();
    }
  }, 60_000);

  it("TS7: an answer as long as the adapters' cap is said to be perhaps cut short (rule 2)", async () => {
    const many = Array.from({ length: SIGHTINGS_CAP + 3 }, (_, i) => ({ occurred_at: new Date(Date.parse("2026-03-08T07:00:00Z") + i * 1000).toISOString(), lat: NORTH.lat, lon: NORTH.lon }));
    const page = await openTrail(trailPath({ trail: String(I_VAN), ...SLICE }), trailWorld(), { [VAN.id as string]: many });
    expect(page.status).toBe(200);
    expect(mainText(page.html)).toContain(TRAIL_WORDS.mayBeMore("ZZ26 VXA"));
    const short = await openTrail(trailPath({ trail: String(I_VAN), ...SLICE }));
    expect(mainText(short.html)).not.toContain(TRAIL_WORDS.mayBeMore("ZZ26 VXA"));
  }, 60_000);

  it("TS8: a slice typed wrongly is said at its field and in an error summary, and nothing is read", async () => {
    const cases: [Record<string, string>, string, string][] = [
      [{ trail_from: "yesterday", trail_to: "8 March 2026 09:00" }, TRAIL_WORDS.badFrom, "#trail-from"],
      [{ trail_from: "8 March 2026 07:00", trail_to: "31 February 2026 09:00" }, TRAIL_WORDS.badTo, "#trail-to"],
      [{ trail_from: "8 March 2026 07:00", trail_to: "" }, TRAIL_WORDS.oneEnd, "#trail-to"],
      [{ trail_from: "8 March 2026 09:00", trail_to: "8 March 2026 07:00" }, TRAIL_WORDS.backwards, "#trail-to"],
    ];
    for (const [fields, words, href] of cases) {
      const page = await openTrail(trailPath({ trail: String(I_VAN), ...fields }));
      expect(page.status).toBe(200);
      await checkPage(page);
      const d = doc(page.html);
      expect(d.querySelector(".govuk-error-summary")?.textContent).toContain(words);
      expect(Array.from(d.querySelectorAll(".govuk-error-summary a")).map((a) => a.getAttribute("href"))).toContain(href);
      expect(sightingReads(page)).toEqual([]);
    }
    // Both forms of a moment are read alike.
    const iso = await openTrail(trailPath({ trail: String(I_VAN), trail_from: "2026-03-08 07:00", trail_to: "2026-03-08T09:00" }));
    expect(sightingReads(iso)).toEqual([{ filter: { investigation_scope: CASE, node_ids: [VAN.id], window: WINDOW } }]);
  }, 60_000);

  it("TS9: no sighting at all, or none in the slice, is said", async () => {
    // Nobody with no sighting is listed when the list is counted (R231: trail-subjects, TL4), so "none at all" is said of a list too long
    // to count: 51 vehicles and people, nothing read for the list, and the van chosen read once with no window for its first day.
    const more: Item[] = Array.from({ length: 47 }, (_, i) => ({ id: `b7-v-zz-${String(i).padStart(3, "0")}`, type: "Vehicle", properties: { name: `ZZ${String(i).padStart(2, "0")} MOR` }, marking: "OFFICIAL" }));
    const none = await openTrail(trailPath({ trail: String(I_VAN) }), trailWorld({ items: more }), {});
    expect(none.status).toBe(200);
    expect(mainText(none.html)).toContain(TRAIL_WORDS.noneAtAll);
    expect(sightingReads(none, [])).toEqual([{ filter: { investigation_scope: CASE, node_ids: [VAN.id] } }]);
    const empty = await openTrail(trailPath({ trail: String(I_VAN), trail_from: "1 April 2026 07:00", trail_to: "1 April 2026 09:00" }));
    expect(mainText(empty.html)).toContain(TRAIL_WORDS.noneInSlice);
    expect(doc(empty.html).querySelector("#case-map-trail-sightings")).toBeNull();
    expect(SEEN).toBeDefined();
  }, 30_000);
});
