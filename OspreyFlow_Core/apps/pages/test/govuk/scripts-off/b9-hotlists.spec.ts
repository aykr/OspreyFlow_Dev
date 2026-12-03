// Batch 9 (0.7.5, R53): a hotlist that takes any value, with scripts switched off: the form filled, Check what it matches posted as a
// plain form and its values opened in the pack's details, then Add to the hotlist, over the kit's recorded Conduit in the hotlist
// contract's shape (`test/recorded/b9-hotlists.json`). `../keyboard/b9-hotlists.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { recordedConduit, recording } from "../../kit/page.js";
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
test.use({ javaScriptEnabled: false });

test.describe("hotlists with scripts switched off (batch 9)", () => {
  test("B9CO1: fill the form, check what it matches and see the values, then add the value, each a plain form", async ({ page }) => {
    const token = "tok-b9-hotlists-off";
    const conduit = await recordedConduit(recording("b9-hotlists"), token);
    const service = await startQueueService(assets, conduit.url, token);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/watches?case=case-b9`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hotlists");
      // The sign-in's own Home render (its own reads) is not this page's: from here on every request is recorded.
      conduit.unrecorded.splice(0);
      await page.getByLabel("Value", { exact: true }).fill("07700 900 4");
      await page.getByLabel("Starts with this value", { exact: true }).check();
      await page.getByLabel("Look in", { exact: true }).selectOption("any");
      await page.locator("#review-day").fill("1");
      await page.locator("#review-month").fill("3");
      await page.locator("#review-year").fill("2027");
      await page.getByRole("button", { name: "Check what it matches" }).press("Enter");
      await expect(page.getByText("Would match 3 values in this case today.")).toBeVisible();
      await page.locator("summary", { hasText: "See them" }).press("Enter");
      await expect(page.getByText("+447700900418 (Phone number)")).toBeVisible();
      // The fields come back as typed, the review date among them, so the value can be added at once.
      await expect(page.locator("#review-year")).toHaveValue("2027");
      await page.getByRole("button", { name: "Add to the hotlist" }).press("Enter");
      await expect(page.getByText("07700 900 4 is on your hotlists. Its alerts reach whom you chose.")).toBeVisible();
      const row = page.locator("table", { has: page.locator("caption", { hasText: "Your hotlists" }) }).locator("tbody tr").first();
      await expect(row).toContainText("Just added");
      await expect(row).toContainText("Starts with");
      expect(conduit.sent.map((s) => s.request)).toEqual(["POST /v1/investigations/case-b9/hotlists/check", "POST /v1/investigations/case-b9/hotlists"]);
      expect(conduit.unrecorded).toEqual([]);
    } finally {
      await service.stop();
      await conduit.close();
    }
  });
});
