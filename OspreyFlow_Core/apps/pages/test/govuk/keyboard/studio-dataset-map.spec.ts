// The dataset map on the GOV.UK tree by keyboard, with scripts on (slice GS2; `CLAUDE.md` rule 13; scenario DM12, DM17 to DM19): the
// Default tree's walk (`apps/pages/keyboard/studio-dataset-map.spec.ts`) on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. Tab reaches every stop in the page's order; Space ticks a box; Enter on Save the run order saves it; a cycle is
// refused in an error summary. `../scripts-off/studio-dataset-map.spec.ts` is the same with scripts off.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { MAP_PERSON, MAP_TAB_ORDER, PANEL_PERSON, drawnBoxesWalk, mapTabOrder, openMap, panelWalk, proveTheMap, refuseTheCycle, setTheOrder } from "../studioDatasetMapWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the dataset map on the GOV.UK tree by keyboard", () => {
  test("GD1 (DM12, DM60): every stop is a native one, in the page's own order, and a filter typed and sent by Enter comes back to the map", async ({ page }) => {
    await withStudio(
      assets,
      async (base) => {
        await openMap(page, base);
        await proveTheMap(page);
        expect(await mapTabOrder(page)).toEqual(MAP_TAB_ORDER);
        // One dataset offers no switch (batch 1, slice 14); the map's own GET form is its filter (slice 4).
        await page.getByLabel("Show the pipelines whose name holds").focus();
        await page.keyboard.type("Visits");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/\/studio\/dataset-map\?dataset=harbour-extract.*pipelines=Visits/);
        await expect(page.getByText("Showing 1 of the 2 pipelines you can see")).toBeVisible();
        await page.getByRole("link", { name: "Show every pipeline" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/\/studio\/dataset-map\?dataset=harbour-extract/);
        await proveTheMap(page);
      },
      MAP_PERSON,
    );
  });

  test("GD2 (DM17, DM18): Space ticks a box, Tab reaches Save the run order, Enter saves it", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => setTheOrder(page, base, conduit), MAP_PERSON);
  });

  test("GD3 (DM19): a cycle saved by keyboard is refused in an error summary naming its pipelines, the tick kept", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        await setTheOrder(page, base, conduit);
        await refuseTheCycle(page, conduit);
      },
      MAP_PERSON,
    );
  });

  test("DM37: Tab reaches each box of the drawing, column by column, and Enter on one follows its link", async ({ page }) => {
    await withStudio(assets, async (base) => drawnBoxesWalk(page, base), MAP_PERSON);
  });

  test("DM48: Enter on a box opens its panel, Tab reaches Test, Enter draws the outcome, Close returns to the box", async ({ page }) => {
    await withStudio(assets, async (base) => panelWalk(page, base), PANEL_PERSON);
  });
});
