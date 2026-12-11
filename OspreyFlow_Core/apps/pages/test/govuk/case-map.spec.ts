// The case map page in a browser (slice GG5b2; scenario MP20, MP21, MP26, MP27, MP30 and MP31): the map module the production build
// writes, loaded by the page, draws the data block's places as MapLibre circles over the basemap read by range through the forwarder,
// with their labels from the glyph route, and marks itself ready; with scripts off the table alone is the page; the keyboard reaches
// the zoom buttons, the map and the table in that order (rule 13: this surface's own walkthrough). The service is started in the case
// for the `govuk` tree against a fixture Conduit that refuses what the real routes refuse (`caseMapServer.ts`).
//
// The readiness mark is shown to be one that can fail before it is believed (rule 15): a selector for a value the module never sets is
// never matched, on the same page where the real one is.
import { expect, test } from "@playwright/test";

import { CASE_MAP_WORDS } from "../../server/views/caseMapWords.js";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { NONE_GRAPH, NONE_PATH, READY, TWELVE_PATH, openMap, withCaseMap } from "./caseMapServer.js";
import { focusThenEnter } from "./focusThenEnter.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});

const NEVER = '#map[data-map-state="never-matches"]';
const MAP = "A map of the places on the case's graph";

/** What the focused element is called: its accessible name or its text. */
async function focused(page: import("@playwright/test").Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "(page)";
    const label = el.getAttribute("aria-label") ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
  });
}

async function tabStops(page: import("@playwright/test").Page, count: number): Promise<string[]> {
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press("Tab");
    names.push(await focused(page));
  }
  return names;
}

test.describe("the case map with scripts", () => {
  test.beforeEach(async ({ context }) => {
    await viaProxy(context);
  });

  test("MP20: the module reaches ready with the basemap read by range and 12 circles drawn; the table holds the same 12", async ({ page }) => {
    const refused: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused/.test(message.text())) refused.push(message.text());
    });
    await withCaseMap(assets, async ({ base, calls }) => {
      await openMap(page, base);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      await expect(page.locator(NEVER)).toHaveCount(0);
      const map = page.locator("#map");
      await expect(map).toHaveAttribute("data-drawn-places", "12");
      await expect(page.locator("#case-map-places tbody tr")).toHaveCount(12);
      // The basemap: every read of the archive a ranged one through the forwarder, as the person; nothing else of the Conduit's
      // but the page's own four reads.
      const archive = calls().filter((c) => c.url.startsWith("/v1/map/local-source/"));
      expect(archive.length).toBeGreaterThan(0);
      for (const read of archive) expect(read.range, read.url).toMatch(/^bytes=\d+-\d+$/);
      // From the case's read on (C-0154, Q3: the case's own map reads the case and its working set): the sign-in's landing on Home and
      // the frame's own reads come before it (the 0.7.5 foundation's frame).
      const own = calls().filter((c) => !c.url.startsWith("/v1/map/local-source/")).map((c) => `${c.method} ${c.url}`);
      expect(own.slice(own.indexOf("GET /v1/investigations/k-depots"))).toEqual([
        "GET /v1/investigations/k-depots",
        "GET /v1/investigations/k-depots/working-set/members",
        "GET /v1/ontology",
        "GET /v1/map/providers",
        "POST /v1/analytics/geometries",
        // 0.7.5 batch 6: the heat layer's bins and the hotspot cells' histogram, read with the places since A1 (S3; lane a1).
        "POST /v1/analytics/geobins",
        "POST /v1/analytics/histogram",
        // GG5d1's three reads for the place search's gazetteers.
        "GET /v1/me/rights",
        "GET /v1/investigations/k-depots/map/gazetteers",
        "GET /v1/investigations/k-depots/datasets",
        // P8 (R231): the trail counts each of the graph's two people's sightings, one read each with no window.
        "POST /v1/analytics/sightings",
        "POST /v1/analytics/sightings",
        // F04c (item 8): the date strip under the map, the case's events by day, one histogram read as the page is drawn.
        "POST /v1/analytics/histogram",
        // The frame's own reads as the page is drawn (the 0.7.5 foundation's frame), with the person's own case list for the case's
        // name in Where you are (S2 (ii), the owner's answer of 12:21; as DR3 counts it).
        "GET /v1/me/rights",
        "GET /v1/investigations",
        "GET /v1/handling-scheme",
      ]);
      // 0.7.5 batch 6: the heat layer and the hotspot cells, read since the analytics fix A1 is in (map-heat.test.ts HM0; lane a1).
      expect(own.filter((c) => c === "POST /v1/analytics/geobins" || c === "POST /v1/analytics/histogram")).toEqual([
        "POST /v1/analytics/geobins",
        "POST /v1/analytics/histogram",
        // The date strip's, after the hotspot cells' (F04c, item 8).
        "POST /v1/analytics/histogram",
      ]);
      expect(refused).toEqual([]);
      await expect(page.locator("#case-map-status")).toHaveText("The map shows 12 places.");
    });
  });

  test("MP26: a basemap not built is the page's own words, with the table whole and no map", async ({ page }) => {
    await withCaseMap(
      assets,
      async ({ base }) => {
        await openMap(page, base);
        const status = page.locator("#case-map-status");
        await expect(status).toHaveText(CASE_MAP_WORDS.basemapNotBuilt);
        await expect(status).toHaveAttribute("role", "alert");
        await expect(page.locator("#map")).toHaveAttribute("data-map-state", "not-built");
        await expect(page.getByRole("region", { name: MAP })).toBeHidden();
        await expect(page.locator("#case-map-places tbody tr")).toHaveCount(12);
        await expect(page.locator("body")).not.toContainText("does not exist yet");
      },
      { providers: [{ id: "synthetic-local", archive: undefined }] },
    );
  });

  test("MP27: no located place is the page's sentence and the basemap drawn at the archive's own centre", async ({ page }) => {
    // C-0154, Q3 (a): the case's own map over a graph of the unplaced items alone (`NONE_GRAPH`).
    await withCaseMap(
      assets,
      async ({ base }) => {
        await openMap(page, base, NONE_PATH);
        await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
        await expect(page.locator("#map")).toHaveAttribute("data-drawn-places", "0");
        await expect(page.locator("main")).toContainText("Nothing on the case's graph has a map position.");
        await expect(page.locator("#case-map-places")).toHaveCount(0);
        const centre = await page.locator("#map").getAttribute("data-centre");
        expect(centre).toBe("-1.14905,51.43025");
      },
      { graph: NONE_GRAPH },
    );
  });

  test("MP30: each circle's colour is the --ch-* token of its type's channel, read from the page's own stylesheet", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await openMap(page, base);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      // Batch 7 (piece 2): the places are MapLibre's own symbols again, each its type's shape in its type's colour, and the colour is the
      // pixel MapLibre painted at the first, reported once the case's layers are drawn.
      await expect(page.locator('#map[data-layers-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
      await expect(page.locator("#map[data-place-colours]")).toHaveCount(1, { timeout: 10_000 });
      const [painted, token] = await Promise.all([
        page.locator("#map").getAttribute("data-place-colours"),
        page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ch-ochre").trim()),
      ]);
      expect(token).toMatch(/^#[0-9a-f]{6}$/i);
      // What MapLibre painted the first circle, evaluated for it, is the token's value.
      expect(painted).toBe(token.toLowerCase());
    });
  });

  test("MP31: Tab reaches the skip link, the zoom buttons, the map and the ways on, in order; the skip link takes focus to the table", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await openMap(page, base);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      await page.locator("body").focus();
      // The page's own stops, from its skip link to its last way on; the frame's come first (the 0.7.5 foundation's frame).
      const stops = await tabStops(page, 80);
      expect(stops[0]).toBe("a: Skip to main content");
      expect(stops.slice(stops.indexOf("a: Skip to the table of places"), stops.indexOf("a: Back to Home") + 1)).toEqual([
        "a: Skip to the table of places",
        // PV-MAP item 5: the map's buttons over its corner, then the map, then its side panel, then the folds below.
        "button: Zoom in",
        "button: Zoom out",
        // Batch 7 (piece 2): turn, tilt, 3D and fit, each a button, before the map.
        "button: Turn left",
        "button: Turn right",
        "button: North up, flat",
        "button: 3D",
        "button: Fit to the places",
        `canvas: ${MAP}`,
        // The side column's own two buttons, over its edge: Narrow and Hide (F04c).
        "button: Narrow the side column",
        "button: Hide the side column",
        // The side panel: Maps and sites (B2 FE8), the layer switches (batch 7, piece 3: Places, Buildings, Names, as this graph has no
        // links, shapes or heat), the trail's form (piece 5: the graph's two people, the slice's two ends, the tolerance), then Draw a
        // boundary (batch 6, M4) and the pointer's grey button after it (piece 4; its other controls show only while drawing).
        "a: Maps and sites",
        "input: ",
        "input: ",
        "input: ",
        "input: ",
        "input: ",
        "input: ",
        "input: ",
        "input: ",
        "button: Show the trail",
        "textarea: ",
        "button: Draw boundary",
        "button: Draw on the map",
        // The date strip under the map (F04c, item 8): From, To and Show these dates, after the side panel and before the folds.
        "input: ",
        "input: ",
        "button: Show these dates",
        // The folds below the map, each a stop by its summary, saying what it holds (this world's heat reads are not answered).
        "summary: Hotspot cells: not read just now",
        "summary: Where events are densest: not read just now",
        // C-0154, Q3: the case's own map, with R68's fold of every item on its graph, and no way to a saved view.
        "summary: The places on the case's graph: 12 places",
        "summary: Items on the graph now: 17 items",
        "summary: The links between places on the case's graph: 0 links",
        "summary: Find a place: by its name, in the gazetteers this case uses",
        "summary: Gazetteers: 0 gazetteers",
        "a: Back to this case",
        "a: Back to Home",
      ]);
      // The zoom buttons act on the map.
      const before = Number(await page.locator("#map").getAttribute("data-zoom"));
      await page.getByRole("button", { name: "Zoom in" }).press("Enter");
      await expect.poll(async () => Number(await page.locator("#map").getAttribute("data-zoom"))).toBeGreaterThan(before);
      await page.getByRole("button", { name: "Zoom out" }).press("Enter");
      await expect.poll(async () => Number(await page.locator("#map").getAttribute("data-zoom"))).toBeLessThan(before + 0.5);
      // The skip link (the third stop above) takes focus to the table's heading.
      // PV-MAP review S1: onto the places fold's summary, which is seen, so a sighted keyboard user sees where focus is.
      await page.getByRole("link", { name: "Skip to the table of places" }).focus();
      await page.keyboard.press("Enter");
      expect(await focused(page)).toBe("span: The places on the case's graph: 12 places");
      await expect(page.locator("#case-map-places-summary")).toBeVisible();
      await expect(page.locator("#case-map-places-summary")).toBeFocused();
    });
  });
});

test.describe("the case map with scripts off", () => {
  test.use({ javaScriptEnabled: false });
  test.beforeEach(async ({ context }) => {
    await viaProxy(context);
  });

  test("MP21: the table of 12 is whole, each place's position in words; the map region stays hidden", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await openMap(page, base);
      await expect(page.locator("#case-map-places tbody tr")).toHaveCount(12);
      await expect(page.locator("#case-map-places tbody tr").first()).toContainText(/\d+\.\d{4} [NS], \d+\.\d{4} [EW]/);
      await expect(page.getByRole("region", { name: MAP })).toBeHidden();
    });
  });

  test("MP31: with scripts off Tab reaches the skip link and the ways on, and no zoom button", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await openMap(page, base);
      await page.locator("body").focus();
      // The page's own stops; the frame's come first.
      const stops = await tabStops(page, 80);
      expect(stops[0]).toBe("a: Skip to main content");
      // PV-MAP item 5: the side panel's Maps and sites, trail and boundary (no layer switch or pointer button: they need a script), then each
      // fold by its summary; the date strip's From, To and Show these dates come between (F04c, item 8).
      expect(stops.slice(stops.indexOf("a: Skip to the table of places"), stops.indexOf("a: Back to Home") + 1)).toEqual(["a: Skip to the table of places", "a: Maps and sites", "input: ", "input: ", "input: ", "input: ", "input: ", "button: Show the trail", "textarea: ", "button: Draw boundary", "input: ", "input: ", "button: Show these dates", "summary: Hotspot cells: not read just now", "summary: Where events are densest: not read just now", "summary: The places on the case's graph: 12 places", "summary: Items on the graph now: 17 items", "summary: The links between places on the case's graph: 0 links", "summary: Find a place: by its name, in the gazetteers this case uses", "summary: Gazetteers: 0 gazetteers", "a: Back to this case", "a: Back to Home"]);
      // A fold opened by Enter on its summary: its places, each a link, are then reached by Tab.
      await focusThenEnter(page, page.locator("details:has(#places-heading) > summary"));
      await page.keyboard.press("Tab");
      expect(await focused(page)).toBe("a: Depot A");
    });
  });
});
