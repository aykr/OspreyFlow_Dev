// The case map's side column in a browser (0.7.5 N2; the owner's R243, R244, R250; `CLAUDE.md` rule 13; the binding prototype
// `OspreyFlow_prototype_2026-12-10_mapsidecolumn.html`): the same one-row bar as the graph's column (`modules/side-column-bar.ts`): the title,
// Narrow (`#sc-narrow`, `aria-pressed`) and Hide (`#sc-hide`); hidden, the map takes the full width with "Show the side column" (`#sc-show`) over
// it. The choice is kept in this browser under `ospreyflow.map-side-column`. Stacked at 900px and under, as the prototype. No `page.mouse`.
// The Trail's player stays usable over the map with the column hidden: `case-map-trail.spec.ts` MT11.
//
// Which test fails if it is broken (rule 12):
//  - a bar of two rows, no title, Narrow not a pressed toggle, or Hide not in the one group             -> MS1
//  - Narrow not reached by Tab or Enter, not 300px, not kept across a reload, not undone by Enter       -> MS2
//  - Hide not reached by Tab or Enter; Show not where the column was; the focus not on the control that
//    undoes the last action; the map not the full width; the hide not kept; the camera under Show      -> MS3
//  - the layout not stacked at 900px and under, or not side by side at 901px                            -> MS4 (and 390: MS5)
//  - a value this browser holds that is not one of the three taken for a state                           -> MS6
//  - an offered action not proved                                                                       -> MS7
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildPackedAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.describe.configure({ mode: "serial" });

const KEY = "ospreyflow.map-side-column";
const DRAWN = '#map[data-layers-state="ready"]';
const proved = new Set<string>();
const OFFERED = ["narrow-the-map-side-column-by-keyboard", "hide-the-map-side-column-by-keyboard", "show-the-map-side-column-by-keyboard"];

async function drawn(page: Page, base: string, withBar = true): Promise<void> {
  await openMap(page, base, TWELVE_PATH);
  await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
  if (withBar) await expect(page.locator("#sc-hide")).toBeVisible();
}
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 160; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}
const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return b;
};
const stored = (page: Page): Promise<string | null> => page.evaluate((k) => window.localStorage.getItem(k), KEY);

test("MS1: the side column has a one-row bar: its title, Narrow (pressed or not) and Hide, in a group named Side column", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    const bar = page.locator("#sidecol > .side-column-bar");
    await expect(bar).toHaveAttribute("role", "group");
    await expect(bar).toHaveAttribute("aria-label", "Side column");
    const words = await bar.locator("b, button").allInnerTexts();
    expect(words.map((w) => w.trim())).toEqual(["Side column", "Narrow", "Hide"]);
    await expect(page.locator("#sc-narrow")).toHaveAttribute("aria-pressed", "false");
    const b = await box(page, "#sidecol > .side-column-bar");
    expect(b.height).toBeLessThanOrEqual(48);
    const tops = await bar.locator("b, button").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(Math.max(...tops) - Math.min(...tops), "one row").toBeLessThanOrEqual(8);
    await expect(page.locator("#sc-show")).toBeHidden();
  });
});

test("MS2: Narrow by Tab and Enter makes the column 300px wide, kept after a reload, and Enter again opens it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    const open = (await box(page, "#sidecol")).width;
    expect(open).toBeGreaterThan(320);
    await tabTo(page, page.locator("#sc-narrow"));
    await page.keyboard.press("Enter");
    await expect(page.locator("#sc-narrow")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#sc-narrow")).toBeFocused();
    await expect.poll(async () => Math.round((await box(page, "#sidecol")).width)).toBeLessThanOrEqual(305);
    expect(await stored(page)).toBe("narrow");
    await drawn(page, base);
    await expect(page.locator("#sc-narrow")).toHaveAttribute("aria-pressed", "true");
    await tabTo(page, page.locator("#sc-narrow"));
    await page.keyboard.press("Enter");
    await expect(page.locator("#sc-narrow")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => (await box(page, "#sidecol")).width).toBeGreaterThan(320);
    expect(await stored(page)).toBe("open");
    proved.add("narrow-the-map-side-column-by-keyboard");
  });
});

test("MS3: Hide by Tab and Enter: the column goes, the map takes the width, Show is over the map and focused; Enter on it brings the column back and focus returns to Hide; the hide is kept", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    const before = (await box(page, "#map")).width;
    await tabTo(page, page.locator("#sc-hide"));
    await page.keyboard.press("Enter");
    await expect(page.locator("#sidecol")).toBeHidden();
    const show = page.locator("#sc-show");
    await expect(show).toBeVisible();
    await expect(show).toHaveText("Show the side column");
    await expect(show).toBeFocused();
    proved.add("hide-the-map-side-column-by-keyboard");
    const layout = await box(page, "#case-map-layout");
    const map = await box(page, "#map");
    expect(map.width).toBeGreaterThan(before);
    expect(map.width).toBeGreaterThan(layout.width - 4);
    // Show is over the map's top right, and the camera's buttons stand clear of it.
    const s = await box(page, "#sc-show");
    expect(s.x + s.width).toBeLessThanOrEqual(map.x + map.width + 1);
    expect(s.y).toBeLessThan(map.y + 60);
    for (const control of await page.locator(".case-map__controls button").all()) {
      const c = await control.boundingBox();
      if (c) expect(c.y >= s.y + s.height - 1 || c.x + c.width <= s.x || c.x >= s.x + s.width, "the camera's buttons are clear of Show").toBe(true);
    }
    expect(await stored(page)).toBe("hidden");
    await drawn(page, base, false);
    await expect(page.locator("#sc-show")).toBeVisible();
    await expect(page.locator("#sidecol")).toBeHidden();
    await tabTo(page, page.locator("#sc-show"));
    await page.keyboard.press("Enter");
    await expect(page.locator("#sidecol")).toBeVisible();
    await expect(page.locator("#sc-hide")).toBeFocused();
    await expect(page.locator("#sc-show")).toBeHidden();
    expect(await stored(page)).toBe("open");
    proved.add("show-the-map-side-column-by-keyboard");
  });
});

for (const [width, side] of [[901, true], [900, false]] as const) {
  test(`MS4 at ${width}: ${side ? "side by side" : "stacked, the map then the column"}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      const map = await box(page, "#map");
      const column = await box(page, "#sidecol");
      if (side) {
        expect(column.x).toBeGreaterThanOrEqual(map.x + map.width - 1);
      } else {
        expect(column.y).toBeGreaterThanOrEqual(map.y + map.height - 1);
        expect(column.x).toBeLessThan(map.x + 40);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}

test("MS5: at 390 the layout is stacked, the bar is one row, Hide by Enter leaves Show over the map, and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    const map = await box(page, "#map");
    const column = await box(page, "#sidecol");
    expect(column.y).toBeGreaterThanOrEqual(map.y + map.height - 1);
    const tops = await page.locator("#sidecol > .side-column-bar").locator("b, button").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(8);
    await page.locator("#sc-hide").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#sc-show")).toBeFocused();
    const s = await box(page, "#sc-show");
    expect(s.x + s.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test("MS6: a value this browser holds that is not one of open, narrow and hidden is taken as open", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    await page.evaluate((k) => window.localStorage.setItem(k, "sideways"), KEY);
    await drawn(page, base);
    await expect(page.locator("#sidecol")).toBeVisible();
    await expect(page.locator("#sc-narrow")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#case-map-layout")).toHaveAttribute("data-side-column", "open");
  });
});

test("MS7: every action the map's side column offers was proved by a case above", () => {
  expect(OFFERED.filter((id) => !proved.has(id))).toEqual([]);
});
