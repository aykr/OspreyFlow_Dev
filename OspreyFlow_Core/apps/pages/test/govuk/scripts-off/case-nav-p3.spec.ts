// P3 of the 0.7.5 patterns (the owner's R223: "Case" a plain disclosure that works by keyboard, screen reader and scripts off, not a
// script-only menu; R225: the graph toolbar's one menu) with scripts switched off, at 390 as the render checked it.
//
// Which case fails if it is broken (rule 12):
//  - Case not opened by Enter with no script, or its first page not reached by Tab and followed by Enter                 -> CO1
//  - the toolbar's Tools not there with no script (the graph's pages then unreachable from the graph), not opened by Enter,
//    one of its pages not followed, or its canvas controls (which need the canvas) shown with no script                 -> CO2
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildPackedAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, edgeOf, nodeOf, openLive, withLive } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context, page }) => {
  await viaProxy(context);
  await page.setViewportSize({ width: 390, height: 900 });
});
test.use({ javaScriptEnabled: false });

const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("o-a", "Person", { family_name: "Okafor", given_names: "Lee" }), nodeOf("o-b", "Location", { name: "Wing F" })],
  edges: [edgeOf("o-e", "o-a", "o-b")],
};
const RIGHTS = ["investigate", "read_reports", "trace_ownership"];

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

test("CO1: with no script Case opens by Enter; Tab reaches Where to start and Enter follows it", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      const menu = page.locator("main nav[aria-label='This case'] details");
      await tabTo(page, menu.locator("summary"));
      await page.keyboard.press("Enter");
      await expect(menu).toHaveAttribute("open", "");
      const first = menu.getByRole("link", { name: "Where to start", exact: true });
      await expect(first).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(first).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/explore\\?case=${CASE}#starters$`));
    },
    { snapshots: [SNAPSHOT], level: "editor", rights: RIGHTS },
  );
});

test("CO2: with no script the toolbar's Tools is there, opens by Enter, and its pages are followed; its canvas controls are not shown", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      const bar = page.locator(".live-graph__toolbar");
      const menu = bar.locator("details");
      await expect(menu).toHaveCount(1);
      await expect(menu.locator("summary")).toBeVisible();
      await expect(menu.locator("summary")).toHaveText("Tools");
      await tabTo(page, menu.locator("summary"));
      await page.keyboard.press("Enter");
      await expect(menu).toHaveAttribute("open", "");
      for (const name of ["Grid", "Clear the graph", "Export the chart"]) await expect(menu.getByRole("button", { name, exact: true }), name).toBeHidden();
      await tabTo(page, menu.getByRole("link", { name: "Find paths", exact: true }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/paths\\?case=${CASE}$`));
    },
    { snapshots: [SNAPSHOT], level: "editor", rights: RIGHTS },
  );
});
