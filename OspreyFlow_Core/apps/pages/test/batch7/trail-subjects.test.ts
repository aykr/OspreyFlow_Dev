/**
 * The trail's subjects (0.7.5, P8; the owner's ruling R231, option 1): only the vehicles and people on the case's graph that have
 * sightings the reader may see are listed, each with how many, counted over all time by one read a subject with no window
 * (`POST /v1/analytics/sightings`, as the trail's own reads), at most `COUNT_READS_AT_ONCE` at a time. Up to `MOST_TO_COUNT` subjects;
 * past that nothing is read and the list is as before, without counts, and the page says why (rule 2). Run with the kit against the
 * trail's Conduit (`support/trailWorld.ts`), which models the route's refusals and what the adapters leave out for this reader (rule 15).
 *
 * Which test fails if it is broken (rule 12):
 *  - a subject with no sighting listed, a count missing or wrong, or a value that is not the subject's index (or is an item id) -> TL1
 *  - a subject not read once with no window, or read more than six at a time                                                   -> TL1, TL6
 *  - a subject whose every sighting is withheld told apart in any way from one with none; a count of withheld sightings      -> TL2
 *  - more than 50 read, or cut from the list, or no words for why there are no counts (rule 2)                                  -> TL3
 *  - nobody with sightings drawn as an empty form, or unsaid                                                                    -> TL4
 *  - a failed or silent read hiding a subject without words                                                                     -> TL5
 *  - the first-day lookup reading again what the counts already read                                                            -> TL7
 *  - "Play on the map" for a subject with no sightings choosing it, failing silently, or told apart from a withheld one          -> TL8
 *  - a count at the adapters' cap said as if whole (rule 2)                                                                     -> TL9
 */
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { COUNT_READS_AT_ONCE, MOST_TO_COUNT, SIGHTINGS_CAP, TRAIL_WORDS } from "../../server/views/batch7TrailWords.js";
import type { Item } from "../govuk/savedViewConduit.js";
import { closeAll } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { switchReads } from "../support/analyticsSeam.js";
import { CAMERAS, CASE, HATCH, I_HATCH, I_VAN, KEEPER, MAP, NORTH, SEEN, SIGHTINGS, VAN, afterCounts, closeTrail, openTrail, trailPath, trailWorld } from "./support/trailWorld.js";
import type { Sighting } from "./support/trailWorld.js";

beforeEach(() => switchReads({}));
afterEach(async () => {
  switchReads({});
  await closeTrail();
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
/** The main part, with the session's own anti-forgery token masked: it differs between any two sessions. */
const mainOf = (html: string): string => (doc(html).querySelector("main")?.innerHTML ?? "").replace(/name="_csrf" value="[^"]*"/g, 'name="_csrf" value=""');
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const trailText = (html: string): string => (doc(html).querySelector("#case-map-trail")?.textContent ?? "").replace(/\s+/g, " ").trim();
const IDS = [VAN.id, HATCH.id, KEEPER.id, "k-person-1", ...CAMERAS.map((c) => c.id)];
const sightingReads = (page: { reads: { request: string; body: unknown }[] }): unknown[] => page.reads.filter((r) => r.request === SIGHTINGS).map((r) => r.body);

function boxes(html: string): { value: string; name: string }[] {
  const d = doc(html);
  return Array.from(d.querySelectorAll<HTMLInputElement>('#case-map-trail input[type="checkbox"][name="trail"]')).map((b) => ({
    value: b.value,
    name: (d.querySelector(`label[for="${b.id}"]`)?.textContent ?? "").replace(/\s+/g, " ").trim(),
  }));
}

/** `n` more vehicles on the case's graph, with no sightings. */
const vehicles = (n: number): Item[] =>
  Array.from({ length: n }, (_, i) => ({ id: `b7-v-more-${String(i).padStart(3, "0")}`, type: "Vehicle", properties: { name: `ZZ${String(i).padStart(2, "0")} MOR` }, marking: "OFFICIAL" }));

describe("the trail's subjects: only those with sightings, each counted (R231)", () => {
  it("TL1: each vehicle and person is read once with no window, and only those with sightings are listed, each with its count, by its index", async () => {
    const page = await openTrail(MAP);
    expect(page.status).toBe(200);
    await checkPage(page);
    // The four on the case's graph, each read once with no window (side by side, so in no set order), and nothing else.
    expect(afterCounts(page)).toEqual([]);
    expect(boxes(page.html)).toEqual([
      { value: String(I_VAN), name: TRAIL_WORDS.countedInAll("ZZ26 VXA", 5) },
      { value: String(I_HATCH), name: TRAIL_WORDS.countedInAll("ZZ19 KPT", 2) },
    ]);
    expect(trailText(page.html)).not.toContain("Rowan Tull");
    for (const id of IDS) expect(page.html).not.toContain(id);
  }, 30_000);

  it("TL2: a subject whose every sighting is withheld is not listed, and the page is exactly as if it had none; a partly withheld one counts what the reader may see", async () => {
    const keeper = [{ occurred_at: "2026-03-08T07:50:00Z", lat: NORTH.lat, lon: NORTH.lon }];
    const hatch = SEEN[HATCH.id as string] as Sighting[];
    const withheld = { ...SEEN, [KEEPER.id as string]: keeper };
    // The same world as the reader sees it: the keeper with no sightings, the hatchback with only the one they may see.
    const asSeen = { ...SEEN, [HATCH.id as string]: [hatch[1] as Sighting] };
    const asked: Record<string, string>[] = [{}, { play: KEEPER.id as string }, { trail: String(I_HATCH), trail_from: "8 March 2026 07:00", trail_to: "8 March 2026 09:00" }];
    for (const fields of asked) {
      const hidden = await openTrail(trailPath(fields), trailWorld(), withheld, undefined, { withheld: [...keeper, hatch[0] as Sighting] });
      const none = await openTrail(trailPath(fields), trailWorld(), asSeen);
      expect(hidden.status).toBe(200);
      expect(mainOf(hidden.html)).toBe(mainOf(none.html));
      expect(boxes(hidden.html).map((b) => b.name)).toEqual([TRAIL_WORDS.countedInAll("ZZ26 VXA", 5), TRAIL_WORDS.countedInAll("ZZ19 KPT", 1)]);
      // Sent from the graph, the keeper is named as having no sightings, in both worlds alike (the comparison above); otherwise never.
      if (!("play" in fields)) expect(trailText(hidden.html)).not.toContain("Rowan Tull");
      await closeTrail();
    }
  }, 60_000);

  it("TL3: past 50 vehicles and people nothing is read, every one is listed without a count, and the page says why", async () => {
    const page = await openTrail(MAP, trailWorld({ items: vehicles(MOST_TO_COUNT) }));
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(sightingReads(page)).toEqual([]);
    expect(boxes(page.html)).toHaveLength(MOST_TO_COUNT + 4);
    expect(boxes(page.html).map((b) => b.name)).toContain("Rowan Tull");
    expect(mainText(page.html)).toContain(TRAIL_WORDS.tooManyToCount(MOST_TO_COUNT + 4));
    // At the limit, they are read and counted.
    await closeTrail();
    const at = await openTrail(MAP, trailWorld({ items: vehicles(MOST_TO_COUNT - 4) }));
    expect(sightingReads(at)).toHaveLength(MOST_TO_COUNT);
    expect(boxes(at.html)).toHaveLength(2);
    expect(mainText(at.html)).not.toContain(TRAIL_WORDS.tooManyToCount(MOST_TO_COUNT));
  }, 30_000);

  it("TL4: with no vehicle or person having a sighting, the page says so and offers no form", async () => {
    const page = await openTrail(MAP, trailWorld(), {});
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(mainText(page.html)).toContain(TRAIL_WORDS.noneWithSightings);
    expect(doc(page.html).querySelector("#case-map-trail form")).toBeNull();
  }, 30_000);

  it("TL5: a read that fails, or is never answered, hides nobody: every subject is listed without counts, and the page says why", async () => {
    for (const model of [{ fail: [HATCH.id as string] }, { hang: [HATCH.id as string] }]) {
      const page = await openTrail(MAP, trailWorld(), SEEN, undefined, model);
      expect(page.status).toBe(200);
      await checkPage(page);
      expect(doc(page.html).querySelector("#case-map-trail [role=alert]")?.textContent).toContain(TRAIL_WORDS.countsFailed);
      expect(boxes(page.html).map((b) => b.name)).toEqual(["Rowan Tull", "ZZ26 VXA", "ZZ19 KPT", "Night driver"]);
      await closeTrail();
    }
  }, 30_000);

  it("TL6: the subjects are read at most six at a time", async () => {
    const page = await openTrail(MAP, trailWorld({ items: vehicles(20) }), SEEN, undefined, { delayMs: 40 });
    expect(sightingReads(page)).toHaveLength(24);
    expect(page.mostAtOnce).toBeGreaterThan(1);
    expect(page.mostAtOnce).toBeLessThanOrEqual(COUNT_READS_AT_ONCE);
  }, 30_000);

  it("TL7: with no slice typed, the first sighting's day comes from the counts' own reads: nothing is read twice", async () => {
    const page = await openTrail(trailPath({ trail: String(I_VAN) }));
    expect(afterCounts(page).map((r) => r.body)).toEqual([
      { filter: { investigation_scope: CASE, node_ids: [VAN.id], window: { valid_from: "2026-03-08T00:00:00Z", valid_to: "2026-03-08T23:59:59Z" } } },
    ]);
    expect(mainText(page.html)).toContain(TRAIL_WORDS.defaultSlice);
  }, 30_000);

  it("TL8: 'Play on the map' for a subject with no sightings says so in words, chooses nobody and reads no slice", async () => {
    const page = await openTrail(trailPath({ play: KEEPER.id as string }));
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(mainText(page.html)).toContain(TRAIL_WORDS.playNoSightings("Rowan Tull"));
    expect(sightingReads(page)).toHaveLength(4);
    expect(doc(page.html).querySelector("#case-map-trail-sightings")).toBeNull();
    expect(page.html).not.toContain(KEEPER.id);
  }, 30_000);

  it("TL9: a subject whose read is as long as the adapters' cap is counted as at least that many (rule 2)", async () => {
    const many = Array.from({ length: SIGHTINGS_CAP }, (_, i) => ({ occurred_at: new Date(Date.UTC(2026, 2, 8) + i * 60_000).toISOString(), lat: NORTH.lat, lon: NORTH.lon }));
    const page = await openTrail(MAP, trailWorld(), { ...SEEN, [VAN.id as string]: many });
    expect(boxes(page.html)[0]?.name).toBe(TRAIL_WORDS.countedInAllAtLeast("ZZ26 VXA", SIGHTINGS_CAP));
  }, 30_000);
});
