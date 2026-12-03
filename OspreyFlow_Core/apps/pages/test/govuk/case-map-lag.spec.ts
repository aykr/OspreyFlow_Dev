// The case map's lag, as the page records it (0.7.5 batch 7: "the present map's lag, as the page records it, before and after your
// change"). A view of 2,000 places, the number GG5f measured 1.3 s at; the map focused; an arrow pressed. The page records, on its
// container, the time from the key to the map's first move (`data-key-lag-ms`), read here. Not a budget: `spec/02` §5 sets none for the
// case map. The figure is printed for the batch's report, and the case fails only if the page records none, or the map never moves.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, openMap, withCaseMap } from "./caseMapServer.js";
import type { Geometry } from "./caseMapConduit.js";
import type { Item, View } from "./savedViewConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const N = 2000;
const CENTRE = { lat: 51.43025, lng: -1.14905 };
const items: Item[] = Array.from({ length: N }, (_, i): Item => ({ id: `lag-${i}`, type: "Location", properties: { name: `Store ${i + 1}`, geometry_ref: `lag-g-${i}` }, marking: "OFFICIAL" }));
const geometries: Geometry[] = items.map((_, i) => ({
  geometry_ref: `lag-g-${i}`,
  lat: CENTRE.lat + 0.015 * Math.sin(i * 2.399) * Math.sqrt(i / N),
  lon: CENTRE.lng + 0.025 * Math.cos(i * 2.399) * Math.sqrt(i / N),
  marking: "OFFICIAL",
}));
const views: View[] = [{ id: "lag-view", case_id: CASE, name: "Two thousand stores", created_by: "acct-k", created_at: "2026-11-10T09:30:00Z", shared: false, items: items.map((i) => i.id), layout: {} }];

test("LAG: 2,000 places; the time from an arrow key to the map's first move, as the page records it", async ({ page }) => {
  await withCaseMap(
    assets,
    async ({ base }) => {
      await openMap(page, base, `/cases/map?case=${CASE}&view=lag-view`);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 60_000 });
      await page.locator("#map canvas").first().focus();
      const figures: number[] = [];
      for (let i = 0; i < 5; i += 1) {
        await page.locator("#map").evaluate((el) => el.removeAttribute("data-key-lag-ms"));
        await page.keyboard.press(i % 2 === 0 ? "ArrowRight" : "ArrowLeft");
        await expect.poll(async () => (await page.locator("#map").getAttribute("data-key-lag-ms")) ?? "", { timeout: 10_000 }).not.toBe("");
        figures.push(Number(await page.locator("#map").getAttribute("data-key-lag-ms")));
        await page.waitForTimeout(400);
      }
      figures.sort((a, b) => a - b);
      console.log(`LAG ${N} places: key to first move, ms, five presses: ${figures.join(", ")}; median ${figures[2]}`);
      expect(figures.every((f) => Number.isFinite(f) && f >= 0)).toBe(true);
    },
    { items, geometries, views },
  );
});
