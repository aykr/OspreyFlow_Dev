// Batch 9 (0.7.5, R53): a hotlist that takes any value, by keyboard alone with scripts on (`CLAUDE.md` rule 13): the form filled, Check
// what it matches pressed by Enter and its count read, then Add to the hotlist pressed by Enter, over the kit's recorded Conduit in the
// hotlist contract's shape (`test/recorded/b9-hotlists.json`). No `page.mouse`, no `.click()`.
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

test.describe("hotlists with scripts (batch 9)", () => {
  test("B9CK1: a value filled, matched by its start, checked by Enter, then added by Enter, all by keyboard", async ({ page }) => {
    const token = "tok-b9-hotlists-keyboard";
    const conduit = await recordedConduit(recording("b9-hotlists"), token);
    const service = await startQueueService(assets, conduit.url, token);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/watches?case=case-b9`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hotlists");
      // The sign-in's own Home render (with scripts, its own reads) is not this page's: from here on every request is recorded.
      conduit.unrecorded.splice(0);
      await page.getByLabel("Value", { exact: true }).focus();
      await page.keyboard.type("07700 900 4");
      // How to match it: from the chosen radio, the arrow moves the choice to the next.
      await page.getByLabel("Exactly this value", { exact: true }).focus();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByLabel("Starts with this value", { exact: true })).toBeChecked();
      await page.getByRole("button", { name: "Check what it matches" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Would match 3 values in this case today.")).toBeVisible();
      await expect(page.getByLabel("Value", { exact: true })).toHaveValue("07700 900 4");
      await expect(page.getByLabel("Starts with this value", { exact: true })).toBeChecked();
      expect(conduit.calls).not.toContain("POST /v1/investigations/case-b9/hotlists");
      await page.locator("#review-day").focus();
      await page.keyboard.type("1");
      await page.keyboard.press("Tab");
      await page.keyboard.type("3");
      await page.keyboard.press("Tab");
      await page.keyboard.type("2027");
      await page.getByRole("button", { name: "Add to the hotlist" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("07700 900 4 is on your hotlists. Its alerts reach whom you chose.")).toBeVisible();
      expect(conduit.sent.map((s) => [s.request, JSON.parse(s.body) as unknown])).toEqual([
        ["POST /v1/investigations/case-b9/hotlists/check", { identifier: "07700 900 4", match: "starts_with", look_in: "any" }],
        ["POST /v1/investigations/case-b9/hotlists", { identifier: "07700 900 4", review_date: "2027-03-01", audience: "only_me", match: "starts_with" }],
      ]);
      expect(conduit.unrecorded).toEqual([]);
    } finally {
      await service.stop();
      await conduit.close();
    }
  });
});
