// The case map that responds, in a browser (0.7.5 batch 7, piece 3; R31; the owner on batch 6's map: "looks very bland" and "not
// responsive"). Every keyboard action the piece offers is proved here end to end by keyboard alone (rule 13: `OFFERED_MAP_RESPOND_ACTIONS`,
// registered under `CASE_MAP_RESPOND_ACTIONS`; the last case checks each was proved). The module reports what MapLibre drew on its
// container (`data-drawn-*`, `data-grouped-places`), read here, never a timer.
//
// Which test fails if it is broken (rule 12):
//  - the map a fixed 480 px, not the window's width and height; a horizontal scroll; no resize with the window  -> RS1
//  - the map region shown with scripts off (the grid overriding `hidden`)                                         -> RS1b
//    (shown red on 3 December with `.case-map[hidden]` taken out of `caseMap.css`: "Expected: hidden, Received: visible")
//  - no hover card; a card that takes the pointer (ADR-064: the click after a hover must reach the map)          -> RS2
//    (shown red on 3 December with the card's `pointer-events` planted as `auto`: "Expected: none, Received: auto")
//  - no card for the place ] and [ step to; Enter not opening its detail; Esc or Close not closing it           -> RS3
//  - the detail not beside the map, not the place's own, or its row not marked                                -> RS3, RS5
//  - a row of the table not moving the map to its place and opening its detail in place (no reload)           -> RS4
//  - pressing a place on the map not opening its detail or marking its row                                    -> RS5
//  - a page arriving with `place` not centring the map on it or showing its detail beside the map             -> RS6
//  - crowded places not grouped; a grouped place not counted as drawn; a group's press not splitting it         -> RS8
//  - a layer switch that reloads, does not change the map at once, or is not said; 3D bringing back a layer
//    switched off                                                                                              -> RS7
//    (shown red on 3 December with the switches not applied again after 3D: buildings reported drawn)
//  - a place's panel without Provenance, or Provenance not opening the place's own item's page (FC4, C-2237b)  -> RS9
import { expect, test } from "@playwright/test";
import { ringLinks } from "../caseMapGraphWorld.js";
import type { Item } from "../savedViewConduit.js";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_MAP_RESPOND_ACTIONS } from "../../../server/views/batch7RespondWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, TWELVE_PATH, depotProvenance, openMap, withCaseMap } from "../caseMapServer.js";

const REGISTRY = "CASE_MAP_RESPOND_ACTIONS";
const DRAWN = '#map[data-layers-state="ready"]';

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function drawn(page: Page, base: string, path = TWELVE_PATH): Promise<void> {
  await openMap(page, base, path);
  await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
}

const box = async (page: Page, selector: string): Promise<{ x: number; y: number; width: number; height: number }> => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return b;
};

async function focusMap(page: Page): Promise<void> {
  await page.locator("#map canvas").first().focus();
  await expect(page.locator("#map canvas").first()).toBeFocused();
}

const attr = async (page: Page, name: string): Promise<string> => (await page.locator("#map").getAttribute(name)) ?? "";
const num = async (page: Page, name: string): Promise<number> => Number(await attr(page, name));
const centre = async (page: Page): Promise<[number, number]> => (await attr(page, "data-centre")).split(",").map(Number) as [number, number];
/** caseMapServer's ring of twelve depots: depot `i` at this position. */
const depot = (i: number): { lng: number; lat: number } => ({ lng: -1.14905 + 0.012 * Math.cos((i / 12) * 2 * Math.PI), lat: 51.43025 + 0.006 * Math.sin((i / 12) * 2 * Math.PI) });
async function centredOn(page: Page, at: { lng: number; lat: number }): Promise<void> {
  await expect
    .poll(async () => {
      const [lng, lat] = await centre(page);
      return Math.max(Math.abs(lng - at.lng), Math.abs(lat - at.lat));
    })
    .toBeLessThan(0.0002);
}
/** The middle of the map, where a place stepped to with ] is drawn once the map has moved to it. */
async function middle(page: Page): Promise<{ x: number; y: number }> {
  const b = await box(page, "#map canvas");
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Presses Tab until the element matched has focus; fails if it never does. */
async function tabTo(page: Page, selector: string, limit = 120): Promise<void> {
  await page.locator("body").focus();
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await page.locator(selector).first().evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached " + selector);
}

const CARD = "#map .case-map-card";
// PV-MAP item 5: the module moves the detail into the map's side panel, beside the map.
const DETAIL = "#case-map-panel #case-map-detail";
const DETAIL_HEADING = DETAIL + " h2";
const MARKED = '#case-map-places a[aria-current="true"]';

test.describe("the case map that responds (batch 7, piece 3)", () => {
  test("RS1: the map fills the window's width and most of its height, never scrolls sideways, and resizes with the window", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      const map = await box(page, "#map");
      // The layout spans the window (less a margin each side and a scroll bar), out of the page's column; the map takes most of it,
      // beside its panel (PV-MAP item 5); and it is taller than batch 6's fixed 480 px.
      const region = await box(page, "#case-map-layout");
      expect(region.width).toBeGreaterThan(1400 - 2 * 24 - 20);
      expect(map.width).toBeGreaterThan(region.width * 0.6);
      expect(map.height).toBeGreaterThan(600);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      const canvas = await box(page, "#map canvas");
      await page.setViewportSize({ width: 1000, height: 700 });
      await expect.poll(async () => (await box(page, "#map canvas")).width).toBeLessThan(canvas.width - 200);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });

  test("RS2: the pointer over a place shows its card, which never takes the pointer: the click that follows reaches the map", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      // Bring Depot A to the middle of the map by keyboard, then put its card away.
      await focusMap(page);
      await page.keyboard.press("]");
      await centredOn(page, depot(0));
      await page.keyboard.press("Escape");
      await expect(page.locator(CARD)).toHaveCount(0);
      const at = await middle(page);
      await page.mouse.move(at.x - 40, at.y - 40);
      await page.mouse.move(at.x, at.y);
      const card = page.locator(CARD);
      await expect(card).toBeVisible();
      await expect(card).toContainText("Depot A");
      await expect(card).toContainText("Location");
      await expect(card).toContainText(/51\.\d+ N, 1\.\d+ W/);
      expect(await card.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
      // Off the pointer: the card's box does not hold the point under the pointer.
      const c = await box(page, CARD);
      expect(at.x >= c.x && at.x <= c.x + c.width && at.y >= c.y && at.y <= c.y + c.height).toBe(false);
      // What is under the pointer is the map's canvas, and a click there opens the place's detail.
      expect(await page.evaluate(([x, y]) => document.elementFromPoint(x as number, y as number)?.tagName, [at.x, at.y])).toBe("CANVAS");
      await page.mouse.click(at.x, at.y);
      await expect(page.locator(DETAIL)).toBeVisible();
      await expect(page.locator(DETAIL_HEADING)).toHaveText("Depot A");
      // Away from the place, the card goes.
      await page.mouse.move(at.x + 200, at.y + 150);
      await expect(page.locator(CARD)).toHaveCount(0);
    });
  });

  test("RS3: ] shows the card of the place it steps to; Enter opens its detail beside the map and marks its row; Esc closes it", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await focusMap(page);
      await page.keyboard.press("]");
      await page.keyboard.press("]");
      await expect(page.locator(CARD)).toContainText("Depot B");
      registerCovered(REGISTRY, "show-a-place-card-by-keyboard");
      await page.keyboard.press("Enter");
      const detail = page.locator(DETAIL);
      await expect(detail).toBeVisible();
      await expect(page.locator(DETAIL_HEADING)).toHaveText("Depot B");
      await expect(detail).toContainText("Location");
      // Beside the map, on a wide window.
      const map = await box(page, "#map");
      const d = await box(page, DETAIL);
      expect(d.x).toBeGreaterThanOrEqual(map.x + map.width - 1);
      await expect(page.locator(MARKED)).toHaveText(["Depot B"]);
      await expect(page.locator("#case-map-place")).toContainText("Depot B");
      registerCovered(REGISTRY, "open-a-place-detail-by-keyboard");
      await page.keyboard.press("Escape");
      await expect(detail).toBeHidden();
      await expect(page.locator(MARKED)).toHaveCount(0);
      // And its Close button, by keyboard.
      await focusMap(page);
      await page.keyboard.press("]");
      await page.keyboard.press("Enter");
      await expect(detail).toBeVisible();
      await tabTo(page, DETAIL + " button");
      await expect(page.locator(DETAIL + " button")).toHaveText("Close");
      await page.keyboard.press("Enter");
      await expect(detail).toBeHidden();
      registerCovered(REGISTRY, "close-the-detail-by-keyboard");
    });
  });

  test("RS4: a row of the places table, chosen by keyboard, moves the map to its place and opens its detail, without reloading", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
      // PV-MAP item 5: the table is folded below the map; its fold opens by Enter on its summary.
      await tabTo(page, "details:has(#places-heading) > summary");
      await page.keyboard.press("Enter");
      await tabTo(page, '#case-map-places a[data-place="4"]');
      await page.keyboard.press("Enter");
      await centredOn(page, depot(4));
      await expect(page.locator(DETAIL_HEADING)).toHaveText("Depot E");
      await expect(page.locator(MARKED)).toHaveText(["Depot E"]);
      await expect(page.locator(CARD)).toContainText("Depot E");
      expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
      expect(new URL(page.url()).searchParams.get("place")).toBe("4");
      registerCovered(REGISTRY, "choose-a-place-from-the-table-by-keyboard");
    });
  });

  test("RS5: pressing a place on the map opens its detail and marks its row", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await focusMap(page);
      for (let i = 0; i < 3; i += 1) await page.keyboard.press("]");
      await centredOn(page, depot(2));
      const at = await middle(page);
      await page.mouse.click(at.x, at.y);
      await expect(page.locator(DETAIL_HEADING)).toHaveText("Depot C");
      await expect(page.locator(MARKED)).toHaveText(["Depot C"]);
      await expect(page.locator("#case-map-places")).toContainText("(shown)");
    });
  });

  test("RS6: a page arriving with a place chosen has the map centred on it and its detail beside the map", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base, TWELVE_PATH + "&place=6");
      await centredOn(page, depot(6));
      await expect(page.locator(DETAIL_HEADING)).toHaveText("Depot G");
      await expect(page.locator(MARKED)).toHaveText(["Depot G"]);
    });
  });

  test("RS8: places close together are grouped with their count, still counted as drawn; pressing the group zooms in and splits it", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    // Four synthetic yards about 40 m apart, near the middle of the ring: one group at the fitted zoom. Their ids sort after the depots'
    // (C-0154, Q3: the members route sends the graph sorted by id), so they are places 13 to 16.
    const yards: Item[] = Array.from({ length: 4 }, (_, i) => ({ id: "z-yard-" + i, type: "Location", properties: { name: "Close yard " + (i + 1), geometry_ref: "b7-g-yard-" + i }, marking: "OFFICIAL" }));
    await withCaseMap(assets, async ({ base, options }) => {
      options.items.push(...yards);
      options.geometries.push(...yards.map((_, i) => ({ geometry_ref: "b7-g-yard-" + i, lat: 51.43025 + 0.0004 * (i % 2), lon: -1.14905 + 0.0006 * Math.floor(i / 2), marking: "OFFICIAL" as const })));
      options.views[0]?.items.push(...yards.map((y) => y.id));
      await drawn(page, base);
      expect(await attr(page, "data-drawn-places")).toBe("16");
      expect(await attr(page, "data-grouped-places")).toBe("4");
      // The group is at the middle of the ring: bring the map there by keyboard (the thirteenth place is the first yard).
      await focusMap(page);
      for (let i = 0; i < 13; i += 1) await page.keyboard.press("]");
      await centredOn(page, { lng: -1.14905, lat: 51.43025 });
      const zoom = await num(page, "data-zoom");
      // The group's own card, in words, under the pointer's neighbour.
      const at = await middle(page);
      await page.mouse.move(at.x + 10, at.y - 6);
      await expect(page.locator(CARD)).toContainText(/4 places close together/);
      await page.mouse.click(at.x + 10, at.y - 6);
      await expect.poll(async () => num(page, "data-zoom")).toBeGreaterThan(zoom + 0.5);
      // Split: fewer places in groups, and every place still counted as drawn (those now on screen).
      await expect.poll(async () => num(page, "data-grouped-places")).toBeLessThan(4);
      expect(await num(page, "data-drawn-places")).toBeGreaterThanOrEqual(4);
    });
  });

  test("RS8b (batch 7 review W2): pressing a group of two splits it into two places drawn alone, none left grouped", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    // Two synthetic yards about 40 m apart near the middle of the ring: a group of two at the fitted zoom.
    const yards: Item[] = Array.from({ length: 2 }, (_, i) => ({ id: "z-pair-" + i, type: "Location", properties: { name: "Pair yard " + (i + 1), geometry_ref: "b7-g-pair-" + i }, marking: "OFFICIAL" }));
    await withCaseMap(assets, async ({ base, options }) => {
      options.items.push(...yards);
      options.geometries.push(...yards.map((_, i) => ({ geometry_ref: "b7-g-pair-" + i, lat: 51.43025, lon: -1.14905 + 0.0006 * i, marking: "OFFICIAL" as const })));
      options.views[0]?.items.push(...yards.map((y) => y.id));
      await drawn(page, base);
      expect(await attr(page, "data-drawn-places")).toBe("14");
      expect(await attr(page, "data-grouped-places")).toBe("2");
      await focusMap(page);
      for (let i = 0; i < 13; i += 1) await page.keyboard.press("]");
      await centredOn(page, { lng: -1.14905, lat: 51.43025 });
      const zoom = await num(page, "data-zoom");
      const at = await middle(page);
      await page.mouse.move(at.x + 10, at.y - 6);
      await expect(page.locator(CARD)).toContainText(/2 places close together/);
      await page.mouse.click(at.x + 10, at.y - 6);
      await expect.poll(async () => num(page, "data-zoom")).toBeGreaterThan(zoom + 0.5);
      await expect.poll(async () => attr(page, "data-grouped-places")).toBe("0");
      expect(await num(page, "data-drawn-places")).toBeGreaterThanOrEqual(2);
    });
  });

  test("RS7: each layer switch changes the map at once, by keyboard, with nothing reloaded, and the page says what is shown", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(
      assets,
      async ({ base }) => {
        await drawn(page, base);
        await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
        const shown = page.locator("#case-map-layers-shown");
        await expect(shown).toContainText("Links between places");
        expect(await attr(page, "data-drawn-links")).toBe("9");
        // Links off, by Tab and Space.
        await tabTo(page, '#case-map-side input[value="links"]');
        await page.keyboard.press("Space");
        await expect.poll(async () => attr(page, "data-drawn-links")).toBe("0");
        await expect(shown).not.toContainText("Links between places");
        expect((await attr(page, "data-shown-layers")).split(",")).not.toContain("links");
        // And on again.
        await page.keyboard.press("Space");
        await expect.poll(async () => attr(page, "data-drawn-links")).toBe("9");
        await expect(shown).toContainText("Links between places");
        registerCovered(REGISTRY, "switch-a-layer-by-keyboard");
        // Places off: none drawn.
        await tabTo(page, '#case-map-side input[value="places"]');
        await page.keyboard.press("Space");
        await expect.poll(async () => num(page, "data-drawn-places")).toBe(0);
        // Buildings off stays off when 3D raises the map.
        await tabTo(page, '#case-map-side input[value="buildings"]');
        await page.keyboard.press("Space");
        await expect.poll(async () => (await attr(page, "data-shown-layers")).split(",")).not.toContain("buildings");
        // Read from a reading taken once the map is tilted (the module reads the map again each time it is idle), so a report from
        // before the 3D move cannot pass for one after it.
        await page.getByRole("button", { name: "3D" }).press("Enter");
        await expect.poll(async () => num(page, "data-shown-pitch")).toBeGreaterThan(55);
        expect((await attr(page, "data-shown-layers")).split(",")).not.toContain("buildings");
        // Names off.
        await tabTo(page, '#case-map-side input[value="names"]');
        await page.keyboard.press("Space");
        await expect.poll(async () => (await attr(page, "data-shown-layers")).split(",")).not.toContain("names");
        await expect(shown).toHaveText("Shown on the map: Links between places.");
        expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
      },
      { links: ringLinks("k", true) },
    );
  });

  test.describe("with scripts off", () => {
    test.use({ javaScriptEnabled: false });
    test("RS1b: the map region stays hidden", async ({ page }) => {
      await withCaseMap(assets, async ({ base }) => {
        await openMap(page, base, TWELVE_PATH);
        // PV-MAP item 5: the table is folded below; it opens by its summary with no script.
        await page.locator("details:has(#places-heading) > summary").click();
        await expect(page.getByRole("table", { name: /places/i }).first()).toBeVisible();
        await expect(page.locator("#case-map")).toBeHidden();
      });
    });
  });

  // FC4 (C-2135, C-2237b; rule 13): a place opened in place, with scripts, offers its item's Provenance; Tab and Enter open the item's
  // page by way of the map's own address (a 303), and no id was on the map.
  test("RS9: Provenance in a place's panel, by Tab and Enter, opens the place's item's Provenance page", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(
      assets,
      async ({ base }) => {
        await drawn(page, base);
        expect(await page.content()).not.toMatch(/k-depot-\d/);
        await focusMap(page);
        await page.keyboard.press("]");
        await page.keyboard.press("]");
        await page.keyboard.press("Enter");
        await expect(page.locator(DETAIL_HEADING)).toHaveText("Depot B");
        const link = page.locator(DETAIL).getByRole("link", { name: "Provenance", exact: true });
        await tabTo(page, `${DETAIL} a[data-respond="provenance"]`);
        await expect(link).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/\/cases\/provenance\?case=k-depots&node=k-depot-01$/);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Provenance: Depot B");
        registerCovered(REGISTRY, "open-a-places-provenance-by-keyboard");
      },
      { provenance: depotProvenance(1) },
    );
  });

  test("every responsive action the page offers was proved by keyboard above", () => {
    assertAllCovered(REGISTRY, OFFERED_MAP_RESPOND_ACTIONS);
  });
});


