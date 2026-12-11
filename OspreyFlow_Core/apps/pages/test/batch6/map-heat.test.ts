/**
 * The case map's heat layer and hotspot cells (0.7.5 batch 6, slice M3; acceptance A2 and A3, `spec/08` "Implementation note — A2's
 * mechanism"; REQ-067: "Choosing a bar in 'Hotspot cells' has a clear effect"). Run with the kit against recorded answers
 * (`test/recorded/map-depots-heat.json`), whose shape is the analytics routes' as they will answer once the security fix A1 (slice SE9m)
 * is in: no bucket names or counts an end the reader cannot see.
 *
 * **The reads are on since A1 landed** (`MAP_HEAT.reads`, lane a1, S3): the owner's ruling of 27 November 2026 (GG5c Q2 (a)) is that
 * the leak is fixed in the Vault, "never a page filter"; A1 is that fix, and the routes' own tests hold it
 * (`tests/services/api/test_analytics_hidden_end_routes.py`: the case map's two reads with an end hidden on either side).
 *
 * Which test fails if it is broken (rule 12):
 *  - the page not asking the two reads now A1 is in, or still saying the layers are not available             -> HM0
 *  - the reads not scoped to the case and the view's own items, or the cells not ranked, named and counted     -> HM1
 *  - a node id (a bucket's label) in the page or its data block; a bucket that is not a place dropped unsaid    -> HM2
 *  - choosing a bar with no visible, announced effect: no banner, no centring, no marked row, no way back       -> HM3
 *  - a `cell` that is not one of the cells breaking the page, or chosen silently                               -> HM4
 *  - an analytics failure taking the map away, or said with no next step                                         -> HM5
 *  - a refusal for want of a right not naming the right                                                         -> HM6
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                       -> HM1, HM3, HM4, HM5
 */
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MAP_HEAT, MAP_HEAT_WORDS } from "../../server/views/batch6MapWords.js";
import { switchReads } from "../support/analyticsSeam.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import { capturingConduit } from "./support/capturingConduit.js";

const MAP = "/cases/map?case=k-depots&graph=now";
/**
 * The heat layer is a part of the case map page, and so is the trail: every load of this page also reads, for the trail's list, one
 * sightings read for each subject it may list (R231: the list holds only those with sightings, each counted). The recording's case has
 * one candidate subject (`k-person-1`), so one such read follows the heat page's own three. HM0 and HM1 keep exact equality on the whole
 * list, so a heat read added or dropped, or the trail's count read added or dropped, still turns them red.
 */
const TRAIL_COUNT_READ = "POST /v1/analytics/sightings";
/**
 * F04c (0.7.5 item 8, `server/caseMapStrip.ts`): the date strip under the map is a part of the same page and reads the case's events by
 * day once on every load, `POST /v1/analytics/histogram` with `bucketing: "fixed_interval"`, after the trail's counts. It is not a heat
 * read (the heat layer's own are the geobins and the one categorical histogram); HM0 and HM1 name it so the list stays exact.
 */
const STRIP_READ = "POST /v1/analytics/histogram";
const NODE_IDS = ["k-depot-0", "k-depot-1", "k-depot-10", "k-depot-11", "k-depot-2", "k-depot-3", "k-depot-4", "k-depot-5", "k-depot-6", "k-depot-7", "k-depot-8", "k-depot-9", "k-order-1", "k-person-1"];

const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const dataOf = (html: string): Record<string, unknown> => JSON.parse(doc(html).getElementById("page-data")?.textContent ?? "{}") as Record<string, unknown>;
const rowsOf = (html: string, id: string): string[] => Array.from(doc(html).querySelectorAll(`#${id} tbody tr`)).map((tr) => (tr.textContent ?? "").replace(/\s+/g, " ").trim());

/** The posts the page sent to a recorded Conduit, by path, with their bodies (the kit records the request line alone). */
function withAnswer(rec: Recording, request: string, status: number, body: unknown): Recording {
  return { ...rec, answers: rec.answers.map((a) => (a.request === request ? { request, status, body } : a)) };
}

afterEach(async () => {
  switchReads({});
  await closeAll();
});

describe("since A1: the heat layer and hotspot cells are read by default (slice M3, lane a1)", () => {
  it("HM0: with the reads on (the default since A1), the page asks the geometries, then the geobins and the histogram, and no longer says the layers are not available", async () => {
    expect(MAP_HEAT.reads).toBe(true);
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    expect(page.status).toBe(200);
    expect(page.calls.filter((c) => c.startsWith("POST /v1/analytics/"))).toEqual([
      "POST /v1/analytics/geometries",
      "POST /v1/analytics/geobins",
      "POST /v1/analytics/histogram",
      TRAIL_COUNT_READ,
      STRIP_READ,
    ]);
    expect(mainText(page.html)).not.toContain(MAP_HEAT_WORDS.notYet);
  }, 30_000);
});

describe("after A1: the heat layer and hotspot cells (slice M3)", () => {
  beforeEach(() => {
    switchReads({ heat: true });
  });

  it("HM1: one geobins read and one categorical histogram on target_id, scoped to the case and the view's items; the cells ranked, named and counted", async () => {
    const rec = recording("map-depots-heat");
    const captured = await capturingConduit(rec);
    try {
      const forward = { conduitUrl: captured.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 };
      const asked = await openPage(MAP, { recording: rec, app: { forward } });
      expect(asked.status).toBe(200);
      const posts = captured.seen.filter((s) => s.request.startsWith("POST /v1/analytics/"));
      expect(posts.map((p) => p.request)).toEqual(["POST /v1/analytics/geometries", "POST /v1/analytics/geobins", "POST /v1/analytics/histogram", TRAIL_COUNT_READ, STRIP_READ]);
      expect(new Set(captured.seen.map((s) => s.bearer)).size).toBe(1);
      expect(posts[1]?.body).toEqual({ filter: { investigation_scope: "k-depots", node_ids: NODE_IDS }, precision: MAP_HEAT.precision });
      expect(posts[2]?.body).toEqual({ filter: { investigation_scope: "k-depots", node_ids: NODE_IDS }, bucketing: "categorical", field: "target_id" });
      // The trail's count (R231): one subject, over all time (no window), scoped to the case; it is not a heat read.
      expect(posts[3]?.body).toEqual({ filter: { investigation_scope: "k-depots", node_ids: ["k-person-1"] } });
      // F04c: the strip's read is the case's events by day, the case alone and no window.
      expect(posts[4]?.body).toEqual({ filter: { investigation_scope: "k-depots" }, bucketing: "fixed_interval", interval_seconds: 86_400 });
    } finally {
      await captured.close();
    }
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    expect(page.status).toBe(200);
    await checkPage(page);
    // Ranked by count, each named as its place, with its count and its share of the view's events (36).
    expect(rowsOf(page.html, "case-map-hotspots")).toEqual([
      expect.stringContaining("Depot C") as string,
      expect.stringContaining("Depot H") as string,
      expect.stringContaining("Depot A") as string,
      expect.stringContaining("Depot L") as string,
    ]);
    expect(rowsOf(page.html, "case-map-hotspots")[0]).toMatch(/14.*39%/);
    expect(mainText(page.html)).toContain(MAP_HEAT_WORDS.total(36));
    // The heat cells, densest first, each where in words and its count.
    const heat = rowsOf(page.html, "case-map-heat");
    expect(heat).toHaveLength(3);
    expect(heat[0]).toMatch(/51\.4333 N, 1\.1370 W.*21/);
    // The module is given the heat cells to draw, as positions and counts alone.
    expect(dataOf(page.html)["heat"]).toEqual([
      { lat: 51.43325, lng: -1.13705, count: 21 },
      { lat: 51.42725, lng: -1.16105, count: 11 },
      { lat: 51.43625, lng: -1.14905, count: 4 },
    ]);
  }, 30_000);

  it("HM2: no node id is in the page or its data block; events at items that are not places are counted and said", async () => {
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    for (const id of NODE_IDS) {
      expect(page.html).not.toContain(id);
    }
    for (const cell of ["c9-0412", "c9-0398", "c9-0405"]) expect(page.html).not.toContain(cell);
    expect(mainText(page.html)).toContain(MAP_HEAT_WORDS.elsewhere(3));
  }, 30_000);

  it("HM3 (REQ-067): choosing a bar shows that cell alone, says so as the page arrives, centres the map on it, marks its row and offers every cell again", async () => {
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    // The bars are links, each named by its place: with scripts off a bar is followed like any link.
    const bar = Array.from(doc(page.html).querySelectorAll("#case-map-hotspot-bars a")).map((a) => (a.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(bar[0]).toContain("Depot C");
    const chosen = await follow(page, bar[0] ?? "");
    expect(chosen.status).toBe(200);
    await checkPage(chosen);
    const said = MAP_HEAT_WORDS.showing("Depot C", 14, 36);
    expect(announced(chosen.html)).toContain(said);
    // The banner comes before the map, under the page's heading.
    const main = doc(chosen.html).querySelector("main");
    const banner = Array.from(main?.querySelectorAll("[role='status']") ?? []).find((el) => (el.textContent ?? "").includes(said));
    const mapRegion = main?.querySelector("#case-map");
    expect(banner).toBeDefined();
    expect(mapRegion).not.toBeNull();
    expect((banner as Element).compareDocumentPosition(mapRegion as Element) & 4).toBe(4);
    // The map is centred on the cell.
    const centre = dataOf(chosen.html)["centre"] as { lat: number; lng: number } | null;
    expect(centre).not.toBeNull();
    const placed = (dataOf(chosen.html)["places"] as { name: string; lat: number; lng: number }[]).find((p) => p.name === "Depot C");
    expect(centre).toMatchObject({ lat: placed?.lat, lng: placed?.lng });
    // Its row is marked as the one shown, and is no longer a link to itself.
    const current = doc(chosen.html).querySelectorAll("#case-map-hotspots [aria-current='true']");
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent ?? "").toContain("Depot C");
    // The way back to every cell.
    const all = await follow(chosen, MAP_HEAT_WORDS.showAll);
    expect(all.url).toBe(MAP);
  }, 30_000);

  it("HM4: a cell that is not one of the hotspot cells is said, and every cell is shown", async () => {
    for (const cell of ["x", "-1", "99", "1.5", "5"]) {
      const page = await openPage(`${MAP}&cell=${cell}`, { recording: "map-depots-heat" });
      expect(page.status, cell).toBe(200);
      await checkPage(page);
      expect(mainText(page.html), cell).toContain(MAP_HEAT_WORDS.badCell);
      expect(doc(page.html).querySelectorAll("#case-map-hotspots [aria-current='true']"), cell).toHaveLength(0);
    }
  }, 60_000);

  it("HM5: an analytics read that fails is said in its own section with a next step; the map and the places stay", async () => {
    const rec = withAnswer(withAnswer(recording("map-depots-heat"), "POST /v1/analytics/geobins", 500, { detail: "boom" }), "POST /v1/analytics/histogram", 500, { detail: "boom" });
    const page = await openPage(MAP, { recording: rec });
    expect(page.status).toBe(200);
    await checkPage(page);
    const text = mainText(page.html);
    expect(text).toContain(MAP_HEAT_WORDS.heatFailed);
    expect(text).toContain(MAP_HEAT_WORDS.hotspotsFailed);
    expect(text).not.toContain("boom");
    expect(rowsOf(page.html, "case-map-places")).toHaveLength(12);
  }, 30_000);

  it("HM6: a refusal for want of a right names the right and says to ask an administrator", async () => {
    const refused = { detail: { error: "right_required", right: "investigate" } };
    const rec = withAnswer(withAnswer(recording("map-depots-heat"), "POST /v1/analytics/geobins", 403, refused), "POST /v1/analytics/histogram", 403, refused);
    const page = await openPage(MAP, { recording: rec });
    expect(page.status).toBe(200);
    const text = mainText(page.html);
    expect(text).toContain("“Investigate”");
    expect(text).toMatch(/ask an administrator/i);
  }, 30_000);
});
