// Connection strength on the GOV.UK tree by keyboard alone, with scripts on (slice RM4a; `CLAUDE.md` rule 13; ADR-139; scenario CN10):
// an influencer switched off, the composition left as the installation chooses, why typed, and Enter on Change, over the golden Conduit.
// No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("connection strength with scripts", () => {
  test("CNK1: an influencer switched off and why typed by keyboard alone, and Enter on Change saves it", async ({ page }) => {
    const routes = ["strength-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-strength-keyboard-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["strength-author"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/connection-strength?case=case-strength`);
      await page.getByLabel("Paid in cash", { exact: true }).focus();
      await page.keyboard.press("Space");
      await page.getByLabel("Why, in words").focus();
      await page.keyboard.type("Cash payments mislead in this case");
      await page.getByRole("button", { name: "Change" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("This case's influencers are saved.")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});
