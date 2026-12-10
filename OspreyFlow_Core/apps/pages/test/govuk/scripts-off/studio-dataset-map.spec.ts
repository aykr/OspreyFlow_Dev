// The dataset map on the GOV.UK tree with scripts switched off (slice GS2; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4;
// scenario DM12, DM17 to DM19): the same stops and tasks as `../keyboard/studio-dataset-map.spec.ts`, the form posting with no script,
// on the GOV.UK service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { MAP_PERSON, MAP_TAB_ORDER, PANEL_PERSON, mapTabOrder, openMap, panelWalk, proveTheMap, refuseTheCycle, setTheOrder } from "../studioDatasetMapWalk.js";
import { focusHeld, focusThenEnter } from "../focusThenEnter.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the dataset map on the GOV.UK tree with scripts switched off", () => {
  test("GDO1 (DM12, DM60): the same page and the same stops, and a filter sent by Enter with no script comes back to the map", async ({ page }) => {
    await withStudio(
      assets,
      async (base) => {
        await openMap(page, base);
        await proveTheMap(page);
        expect(await mapTabOrder(page)).toEqual(MAP_TAB_ORDER);
        // One dataset offers no switch (batch 1, slice 14); the map's own GET form is its filter (slice 4).
        await focusHeld(page, page.getByLabel("Show the pipelines whose name holds"));
        await page.keyboard.type("Visits");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/\/studio\/dataset-map\?dataset=harbour-extract.*pipelines=Visits/);
        await focusThenEnter(page, page.getByRole("link", { name: "Show every pipeline" }));
        await expect(page).toHaveURL(/\/studio\/dataset-map\?dataset=harbour-extract/);
        await proveTheMap(page);
      },
      MAP_PERSON,
    );
  });

  test("GDO2 (DM17, DM18): the order set with scripts off: the form posts, the Conduit holds version 1, the page has its fifth column", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => setTheOrder(page, base, conduit), MAP_PERSON);
  });

  test("GDO3 (DM19): the same refusal of a cycle with scripts off", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        await setTheOrder(page, base, conduit);
        await refuseTheCycle(page, conduit);
      },
      MAP_PERSON,
    );
  });

  test("DM49: with scripts off, the panel opens from a box, Test draws its outcome, and Close returns to the box", async ({ page }) => {
    await withStudio(assets, async (base) => panelWalk(page, base), PANEL_PERSON);
  });
});
