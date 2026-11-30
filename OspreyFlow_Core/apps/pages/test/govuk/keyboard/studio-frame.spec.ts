// The GOV.UK tree's Studio frame by keyboard, with scripts on (slice GS0; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario SF2, SF5, SF6 and SF8): Tab reaches the switch, the help, the reminder and each place in order; the select switches the
// dataset when it changes (the enhancement); Enter on the help opens it in the page; Enter on a place follows it. The service is
// started for OSPREY_PAGES_TREE: "govuk" by `../studioServer.ts`. `../scripts-off/studio-frame.spec.ts` is the same walk with
// scripts off, where Enter on Switch dataset does the switching.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE_ID, FRAME_TAB_ORDER, OTHER_CASE, openStudio, withStudio } from "../studioServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the GOV.UK Studio frame by keyboard", () => {
  test("GF1 (SF6): Tab reaches the switch, the help, the reminder and the five places, in order", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ingest Studio");
      expect(await tabOrder(page)).toEqual(FRAME_TAB_ORDER);
    });
  });

  test("GF2 (SF2): the select switches the dataset when it changes, and Switch dataset is there for the same press", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      await expect(page.getByRole("button", { name: "Switch dataset" })).toBeVisible();
      await page.getByLabel("Dataset", { exact: true }).focus();
      // The other dataset by type-ahead ("S": Second dataset), which picks on a closed select on every platform. ArrowDown
      // does not: on macOS it opens the list and the value stays.
      await page.keyboard.type("S");
      await page.waitForURL(`${base}/studio?case=${OTHER_CASE}`);
      await expect(page.getByText("Working through the case “Other work”")).toBeVisible();
    });
  });

  test("GF3 (SF8): Enter on the help opens it in the page, with no navigation", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      const before = page.url();
      await page.locator("#studio-help > summary").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#studio-help")).toHaveAttribute("open", "");
      await expect(page.locator("#studio-help").getByText("data_engineer")).toBeVisible();
      expect(page.url()).toBe(before);
    });
  });

  test("GF4 (SF6, SF5): Enter on a place follows it; on the GOV.UK tree it goes to the workspace's Studio on the same case", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      // Sources is still a place of the workspace (Pipelines since slice IS4a and Runs since IS5d1 are pages of this tree).
      await page.getByRole("link", { name: "2 Sources" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/?investigation=${CASE_ID}&from=case&view=ingest`);
      await openStudio(page, base);
      // Model is a page of this tree since slice GS1: Enter on its tab opens it, on the same case, and asks the workspace nothing.
      await page.getByRole("link", { name: "1 Model · 2 proposed" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio/model?case=${CASE_ID}`);
      expect(await page.evaluate(() => sessionStorage.getItem("osprey.needsYou.opening"))).toBeNull();
    });
  });
});
