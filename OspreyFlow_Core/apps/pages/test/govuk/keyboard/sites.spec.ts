// The site plans by keyboard alone (slice GG5e1; scenario MP64; rule 13): the upload, each of the four points and the grid, each reached
// with Tab and worked with the keyboard, then `assertAllCovered` over the page's own `SITE_PLAN_ACTIONS`. With scripts off: the forms are
// plain HTML, and a keyboard reader places a point by its number fields and the map position field.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { SITE_PLAN_ACTIONS } from "../../../server/views/sitePlansWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { FRESH_PATH, LIST_PATH, openSites, withSites } from "../sitesServer.js";
import { solidPng, tokenColour } from "../../csp/mapServer.js";

const REGISTRY = "SITE_PLAN_ACTIONS";
let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.use({ javaScriptEnabled: false });
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function tabTo(page: Page, selector: string, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

test.describe("the site plans by keyboard", () => {
  test("MP64: upload-a-site-plan-by-keyboard: the name, the file and Upload, each by Tab", async ({ page }) => {
    await withSites(
      assets,
      async ({ base, calls }) => {
        await openSites(page, base, LIST_PATH);
        await tabTo(page, 'input[name="label"]');
        await page.keyboard.type("Keyboard yard");
        await tabTo(page, 'input[name="image"]');
        await page.locator('input[name="image"]').setInputFiles({ name: "yard.png", mimeType: "image/png", buffer: solidPng(16, 16, tokenColour("ch-jade")) });
        await tabTo(page, 'button[data-site="upload"]');
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/site=site-new-1/);
        expect(calls().some((c) => c.method === "POST" && c.url.endsWith("/sites"))).toBe(true);
        registerCovered(REGISTRY, "upload-a-site-plan-by-keyboard");
      },
      { listRoute: true },
    );
  });

  test("MP64: place-a-control-point-by-keyboard: four steps, each by the number fields and the map position, then Save", async ({ page }) => {
    await withSites(assets, async ({ calls, base }) => {
      await openSites(page, base, FRESH_PATH);
      const corners = [["0", "0", "51.44, -1.16"], ["400", "0", "51.44, -1.14"], ["400", "300", "51.43, -1.14"], ["0", "300", "51.43, -1.16"]];
      for (const [i, [px, py, where]] of corners.entries()) {
        await expect(page.locator("legend")).toContainText(`Point ${i + 1} of 4`);
        await tabTo(page, 'input[name="px"]');
        await page.keyboard.type(px as string);
        await page.keyboard.press("Tab");
        await page.keyboard.type(py as string);
        await tabTo(page, 'input[name="where"]');
        await page.keyboard.type(where as string);
        await tabTo(page, 'button[data-site="point"]');
        await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
      }
      await expect(page.locator("main")).toContainText("The four points are saved.");
      expect(calls().filter((c) => c.method === "PATCH")).toHaveLength(1);
      registerCovered(REGISTRY, "place-a-control-point-by-keyboard");
    });
  });

  test("MP64: draw-the-grid-by-keyboard: rows, columns and Draw, each by Tab", async ({ page }) => {
    await withSites(assets, async ({ calls, base }) => {
      await openSites(page, base);
      await tabTo(page, 'input[name="rows"]');
      await page.keyboard.press("Control+A");
      await page.keyboard.type("6");
      await tabTo(page, 'button[data-site="grid"]');
      await page.keyboard.press("Enter");
      await expect(page.locator("main")).toContainText("The grid is drawn");
      expect(calls().filter((c) => c.url.endsWith("/grid"))).toHaveLength(1);
      registerCovered(REGISTRY, "draw-the-grid-by-keyboard");
    });
  });

  test("MP64: every site plan action the page offers was proved by a case above", () => {
    assertAllCovered(REGISTRY, SITE_PLAN_ACTIONS);
  });
});
