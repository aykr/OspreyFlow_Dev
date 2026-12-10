// 0.7.5 N2 (R250): with scripts off the graph's side column is open, whole, with no control at all: no bar, no Show, no Arrange, no sash
// (the owner's ruling of 24 November 2026: "with scripts off a page has no control"). The shared bar (`modules/side-column-bar.ts`) is made
// by the page's module, so a page that has no script has none. Both panels are drawn and readable.
// Which test fails if it is broken: the server writing a control into the column                                              -> SO1
import { expect, test } from "@playwright/test";

import { GAPS_SNAPSHOT } from "../graphGapsWorld.js";
import { buildPackedAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openLive, withLive } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context, page }) => {
  await viaProxy(context);
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.use({ javaScriptEnabled: false });

test("SO1: with scripts off the graph's side column is open with no control: no bar, no Hide, no Narrow, no Arrange", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      const side = page.locator("[data-panel-frame='side']");
      await expect(side).toBeVisible();
      await expect(page.locator("[data-panel-slot]")).toHaveCount(2);
      await expect(side.locator(".side-column-bar")).toHaveCount(0);
      await expect(side.locator("details.panel-frames__arrange, summary")).toHaveCount(0);
      for (const name of ["Hide the side column", "Show the side column", "Narrow the side column", "Open the side column to the full width"]) {
        await expect(page.getByRole("button", { name }), name).toHaveCount(0);
      }
      await expect(side.getByRole("heading", { name: "Inspector" })).toBeVisible();
    },
    { snapshots: [GAPS_SNAPSHOT] },
  );
});
