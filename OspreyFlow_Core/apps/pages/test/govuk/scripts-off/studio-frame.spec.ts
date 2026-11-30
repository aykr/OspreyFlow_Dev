// The GOV.UK tree's Studio frame with scripts switched off (slice GS0; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario SF2, SF6 and SF8): the same stops in the same order, and each does what it says with no script. The service is started
// for OSPREY_PAGES_TREE: "govuk" by `../studioServer.ts`. `../keyboard/studio-frame.spec.ts` is the same walk with scripts on.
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
test.use({ javaScriptEnabled: false });

test.describe("the GOV.UK Studio frame with scripts switched off", () => {
  test("GO1 (SF6): the frame is complete and its stops come in the same order", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      await expect(page.getByRole("heading", { name: "Where this dataset stands" })).toBeVisible();
      expect(await tabOrder(page)).toEqual(FRAME_TAB_ORDER);
    });
  });

  test("GO2 (SF2): with no script, choosing a dataset and pressing Enter on Switch dataset switches to the case that serves it", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      await page.getByLabel("Dataset", { exact: true }).focus();
      // The other dataset by type-ahead ("S": Second dataset), which picks on a closed select on every platform. ArrowDown
      // does not: on macOS it opens the list and the value stays.
      await page.keyboard.type("S");
      // Nothing happens on its own with no script: the page is still the open case's.
      expect(page.url()).toBe(`${base}/studio?case=${CASE_ID}`);
      await page.getByRole("button", { name: "Switch dataset" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio?case=${OTHER_CASE}`);
      await expect(page.getByText("Working through the case “Other work”")).toBeVisible();
    });
  });

  test("GO3 (SF8, SF6): Enter on the help opens it with no script, and Enter on a place follows it", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      await page.locator("#studio-help > summary").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#studio-help")).toHaveAttribute("open", "");
      // Sources is still a place of the workspace (Pipelines since slice IS4a and Runs since IS5d1 are pages of this tree).
      await page.getByRole("link", { name: "2 Sources" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/?investigation=${CASE_ID}&from=case&view=ingest`);
    });
  });
});
