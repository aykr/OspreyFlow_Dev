// P2 of the 0.7.5 patterns (the owner's R223): the top bands as the browser draws them, the walks `top-bands.test.ts` leaves to a
// browser. GR1a's keyboard world (`casesServer.ts`), the pack's stylesheet joined in as a deployment draws the page (`plain.css`).
//
// Which test fails if it is broken (rule 12):
//  - at 390, the frame's Search not a plain, visible "Search" link (the box hidden and out of the keyboard's reach), or the link not
//    going to the case's search page when followed by Enter                                                     -> TBB1
//  - at 390, the search page itself with no box shown (the link's destination must show it), or a link to itself  -> TBB2
//  - at 1024, the service navigation row wrapping: the header more than one row                                    -> TBB3
//
// Shown red (rule 15), each with the pack's stylesheet changed in place and put back: the narrow width's hiding of the box removed (TBB1:
// the box visible at 390); the box hidden on every page (TBB2: no box on the search page); the row let wrap, its box 40rem (TBB3: the
// tops 61, 109, 110). TBB1 is red at 0608a6b81 too (no link). This world's reader has one place, so its row does not wrap at 1024 even
// without P2's rules: TBB3 measures the row, it does not prove a fuller header fits.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openCases, withCases } from "./casesServer.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const CASE = "/cases?case=k-harbour";

test("TBB1: at 390, inside a case, the frame's Search is a visible link and the box is hidden; Enter on the link opens the case's search", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await withCases(assets, async (base) => {
    await openCases(page, base, CASE);
    const link = page.locator("a.app-nav-search-link");
    await expect(link).toBeVisible();
    await expect(link).toHaveText("Search");
    await expect(page.locator("form.app-nav-search")).toBeHidden();
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`^${base}/cases/search\\?case=k-harbour$`));
  });
});

test("TBB2: at 390, the search page shows its box and has no Search link to itself", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await withCases(assets, async (base) => {
    await openCases(page, base, "/cases/search?case=k-harbour");
    await expect(page.locator("form.app-nav-search")).toBeVisible();
    await expect(page.locator("form.app-nav-search input[name=q]")).toBeVisible();
    await expect(page.locator("a.app-nav-search-link")).toHaveCount(0);
  });
});

/** The tops of the service navigation row's own parts (its items and the search's form), as drawn, in px. */
const rowTops = (page: Page): Promise<number[]> =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll(".govuk-service-navigation__item, .govuk-service-navigation form.app-nav-search, .govuk-service-navigation .app-nav-end > *"))
      .filter((el) => (el as HTMLElement).offsetParent !== null)
      .map((el) => Math.round(el.getBoundingClientRect().top)),
  );

test("TBB3: at 1024, the header's service navigation is one row: every part of it starts at the same height", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await withCases(assets, async (base) => {
    for (const path of [CASE, "/"]) {
      await openCases(page, base, path);
      await expect(page.locator("a.app-nav-search-link")).toBeHidden();
      await expect(page.locator("form.app-nav-search")).toBeVisible();
      const tops = await rowTops(page);
      expect(tops.length, path).toBeGreaterThan(2);
      expect(Math.max(...tops) - Math.min(...tops), `${path}: the row's tops ${tops.join(", ")}`).toBeLessThanOrEqual(12);
    }
  });
});
