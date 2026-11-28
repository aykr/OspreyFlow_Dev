// The GOV.UK tree's Packs page with scripts switched off (slice GR5a1; ADR-152 decision 6 and invariant I4; scenario PK16): the list,
// a pack read by its link, and Create pack, each by forms and links alone. `../keyboard/packs.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withPackGoldens } from "../packTrendsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("packs with scripts switched off", () => {
  test("PKO1: a pack is read by its link and Create pack makes one, with no script", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/packs?case=case-estuary`);
      await expect(page.getByRole("table", { name: "The packs of this case, in the order they were made" }).getByRole("row")).toHaveCount(3);
      await page.getByRole("link", { name: "Quayside review" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Suggested", { exact: true })).toHaveCount(1);
      await page.goto(`${base}/packs?case=case-estuary`);
      await page.getByLabel("Title").fill("Harbour review");
      await page.getByRole("button", { name: "Create pack" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour review");
    });
  });
});
