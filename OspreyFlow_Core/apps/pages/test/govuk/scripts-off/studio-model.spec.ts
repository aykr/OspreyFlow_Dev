// The Model step on the GOV.UK tree with scripts switched off (slice GS1; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4;
// scenario MS14, MS9 and MS10): the same stops and tasks as `../keyboard/studio-model.spec.ts`, every form posting with no script, on
// the GOV.UK service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { MODEL_PERSON, MODEL_TAB_ORDER, modelTabOrder, openModel, proveTheTables, saveThenDiscard, seedModel, staleSave } from "../studioModelWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Model step on the GOV.UK tree with scripts switched off", () => {
  test("GMO1 (MS14): the same page and the same stops", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        await proveTheTables(page);
        expect(await modelTabOrder(page)).toEqual(MODEL_TAB_ORDER);
      },
      MODEL_PERSON,
    );
  });

  test("GMO2 (MS9, MS10): save and discard by keyboard with scripts switched off", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        await saveThenDiscard(page, conduit);
        // With no draft the Open a draft form posts too, with no script.
        await page.getByRole("button", { name: "Open a draft" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("button", { name: "Save draft" })).toBeVisible();
      },
      MODEL_PERSON,
    );
  });

  test("GMO3 (MS9): a stale save with scripts switched off says so and keeps what was typed", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        await staleSave(page, conduit);
      },
      MODEL_PERSON,
    );
  });
});
