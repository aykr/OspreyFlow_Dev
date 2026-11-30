// The GOV.UK tree's published packs page by keyboard alone, with scripts on (slice GR6a1; `CLAUDE.md` rule 13; scenario PB11). Over the
// pack routes' goldens, signed in as a reader of reports: the stops in the page's order, and a published pack opened by Enter. The
// page is read-only, so its only actions are links. No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withPackGoldens } from "../packTrendsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("published packs with scripts", () => {
  test("PBK1: Tab reaches the places, each published pack and the way back, in the page's order", async ({ page }) => {
    await withPackGoldens(assets, "reports-reader", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/published?case=case-estuary`);
      expect(await tabOrder(page)).toEqual([
        "a: Skip to main content",
        "button: Sign out",
        "a: Figures",
        "a: Data feeds",
        "a: Estuary movements · Version 2, 10 November 2026",
        "a: Quayside review · Version 1, 12 November 2026",
        "a: Back to Home",
      ]);
    });
  });

  test("PBK2: Enter on a published pack opens its version, read-only", async ({ page }) => {
    await withPackGoldens(assets, "reports-reader", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/published?case=case-estuary&pack=pack-pub-read`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quayside review");
      await expect(page.locator("section.pack-item")).toHaveCount(4);
      await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
    });
  });
});
