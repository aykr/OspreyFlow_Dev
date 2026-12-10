// FC2 (R96, R97): the Analyse panel on the case's graph with scripts switched off: the panel is drawn by the server, its tabs are
// links and How are these connected? a GET form, so the same walk completes by keyboard with no script, and the address keeps what was
// asked. `../keyboard/analyse.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { ANALYSE_SNAPSHOT, ANALYSE_WORLD } from "../analyseWorld.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { LIVE_PATH, openLive, withLive } from "../liveGraphServer.js";
import type { Locator, Page } from "@playwright/test";

/** Presses Tab from the top of the page until `target` has focus; fails if it never does (rule 13: by Tab, never `.focus()`). */
async function tabTo(page: Page, target: Locator, limit = 300): Promise<void> {
  await page.locator("body").focus();
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached the button");
}

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Analyse panel with scripts switched off", () => {
  test("AO1: How are these connected? completes by its form with no script; the tabs are links", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, `${LIVE_PATH}&analyse=connected`);
        const panel = page.locator("#analyse");
        await panel.getByRole("group", { name: "From" }).getByRole("radio", { name: "Vance, Ryan" }).focus();
        await page.keyboard.press("Space");
        await panel.getByRole("group", { name: "To" }).getByRole("radio", { name: "07700 900418" }).focus();
        await page.keyboard.press("Space");
        await panel.getByRole("button", { name: "Find the connection" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/[?&]analyse=connected&source=n-ryan&target=n-phone&steps=6(&|$|#)/);
        await expect(page.locator("#analyse [data-analyse-steps] li")).toHaveText(["Vance, Ryan", "USES → Seized handset", "CALLED → 07700 900418"]);
        await page.locator("#analyse").getByRole("link", { name: "Metrics" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#analyse [data-analyse-most] li")).toHaveText(["Seized handset (2 links)", "Vance, Ryan (2 links)", "07700 900418 (1 link)"]);
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
    );
  });

  // 0.7.5 P5 (the owner's 7c): the side column is two panels with scripts off, each readable, with no control of its own (the Arrange
  // control is the module's); Query and Metrics are Analyse's tabs, links reached by Tab and activated by Enter.
  test("AO3: the side column is Inspector and Analyse, readable, with no Arrange control; Query and Metrics are reached by Tab and open by Enter", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, `${LIVE_PATH}&analyse=connected`);
        const side = page.locator('[data-panel-frame="side"]');
        await expect(side.getByRole("heading", { level: 2 })).toHaveText(["Inspector", "Analyse"]);
        await expect(side.getByText("Select an item or a link on the graph to see it here.")).toBeVisible();
        await expect(page.getByRole("button", { name: /^Arrange/ })).toHaveCount(0);
        await expect(page.locator("summary", { hasText: /^Arrange/ })).toHaveCount(0);
        await tabTo(page, page.locator("#analyse").getByRole("link", { name: "Query" }));
        await page.keyboard.press("Enter");
        await expect(page.locator("#analyse").getByRole("link", { name: "Build a query" })).toBeVisible();
        await tabTo(page, page.locator("#analyse").getByRole("link", { name: "Metrics" }));
        await page.keyboard.press("Enter");
        await expect(page.locator("#analyse [data-analyse-most] li").first()).toHaveText("Seized handset (2 links)");
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
    );
  });

  // FC1 (R96; C-0154): Add them to the case is a plain post, so it completes with no script; the way back is the same Analyse address.
  test("AO2: Add them to the case by Enter with no script: back on the same Analyse address, the add said", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, `${LIVE_PATH}&analyse=connected&source=n-callum&target=n-phone&steps=6`);
        // The review of part 3, S1: reached by Tab from the top of the page, never by `.focus()` (rule 13).
        await tabTo(page, page.locator("#analyse").getByRole("button", { name: "Add them to the case" }));
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/[?&]analyse=connected&source=n-callum&target=n-phone&steps=6#analyse$/);
        await expect(page.locator("#analyse [data-analyse-added]")).toHaveText("1 item added to the case. Case history records it.");
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT], level: "editor" },
    );
  });
});
