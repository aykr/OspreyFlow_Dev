// Held rows, a page of Load data's Runs, with scripts switched off (slice RM6, moved by WP-DS item 3 and Q1: held rows are the dataset's;
// ADR-152 decision 6 and invariant I4; scenario RU38): the held rows whole, a release and a rejection each asked and sent as plain forms.
// The held routes answer from their goldens, Load data's frame beside them (`../heldRowsWorld.ts`). `../keyboard/studio-held-rows.spec.ts`
// is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { HELD_DATASET, heldBeside } from "../heldRowsWorld.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("held rows on Load data's Runs with scripts switched off (RM6; WP-DS item 3)", () => {
  test("RUO3: held rows are whole, and a release and a rejection are asked and sent as plain forms without a script", async ({ page }) => {
    const routes = ["held-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-held-off-${n}-${r}`])), {
      beside: heldBeside,
    });
    const service = await startQueueService(assets, conduit.url, conduit.tokens["held-engineer"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      // The sign-in's Home render reads what the golden world does not hold: not the page's, so not its misses.
      conduit.misses.splice(0);
      await page.goto(`${service.base}/studio/runs/held?dataset=${HELD_DATASET}`);
      await expect(page.getByRole("heading", { level: 2, name: "Held rows" })).toBeVisible();
      await expect(page.locator("section.held__load")).toHaveCount(4);
      // Release load A first, as this world's golden does, so each read after a write is the route's own.
      await page.locator("section.held__load").nth(0).getByRole("button", { name: /^Release and load/ }).press("Enter");
      await page.getByRole("button", { name: "Yes, release and load" }).press("Enter");
      await expect(page.getByText("Released and loaded: 2 link(s) made.")).toBeVisible();
      const second = page.locator("section.held__load").nth(0);
      await second.getByLabel(/^Reason \(required to reject\)/).fill("Checked with the bank: the payments are a payroll run");
      await second.getByRole("button", { name: /^Reject/ }).press("Enter");
      await page.getByRole("button", { name: "Yes, reject" }).press("Enter");
      await expect(page.getByText("Rejected 1 row(s); they will not be loaded.")).toBeVisible();
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});
