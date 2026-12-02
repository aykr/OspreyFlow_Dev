// Batch 1's new Studio actions by keyboard, with scripts on (`CLAUDE.md` rule 13: each new action's author adds its own step):
// an entity type and a link type added on the Model step (slice 1, ruling R9); Add a pipeline on the map (slice 3); the chosen
// pipeline's tabs (slice 5) and its database commands opened and closed (ADR-003 Amendment 2, rulings R6 and R22); Back to the
// dataset map from the editor (slice 8). On the GOV.UK service of `../studioServer.ts`, against the fake Conduit.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openStudio, withStudio } from "../studioServer.js";
import { MODEL_PERSON, openModel, seedModel } from "../studioModelWalk.js";
import { PANEL_PERSON } from "../studioDatasetMapWalk.js";
import { CASE_ID, DATASET } from "../../support/studioWorld.js";
import { PIPELINE_ID, startEditorService } from "../../support/pipelineEditorConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Tab until `target` has the focus (within `most` presses), and say so. */
async function tabTo(page: Page, target: ReturnType<Page["locator"]>, most = 80): Promise<void> {
  for (let i = 0; i < most && !(await target.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
}

test.describe("batch 1's Studio actions by keyboard", () => {
  test("KB1 (AT7): an entity type is typed, its class chosen by the arrow keys, and added by Enter on its button", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        await tabTo(page, page.getByLabel("Name of the entity type"));
        await page.keyboard.type("Wharf");
        await page.keyboard.press("Tab");
        const klass = page.getByRole("group", { name: "Class" });
        await expect(klass.getByLabel("Person")).toBeFocused();
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("ArrowDown");
        await expect(klass.getByLabel("Location")).toBeChecked();
        await tabTo(page, page.getByRole("button", { name: "Add the entity type" }));
        await page.keyboard.press("Enter");
        await expect(page.getByRole("status")).toContainText("Wharf is added to the draft");
      },
      MODEL_PERSON,
    );
  });

  test("KB2 (AT12): a link type is named, its two ends chosen by the arrow keys, and added by Enter", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        await tabTo(page, page.getByLabel("Name of the link type"));
        await page.keyboard.type("Moored at");
        await page.keyboard.press("Tab");
        await page.keyboard.press("ArrowDown"); // from: the second choice
        await page.keyboard.press("Tab");
        await page.keyboard.press("ArrowDown"); // to: the second choice
        await tabTo(page, page.getByRole("button", { name: "Add the link type" }));
        await page.keyboard.press("Enter");
        await expect(page.getByRole("status")).toContainText("MOORED_AT, from Person to Person, is added to the draft");
      },
      MODEL_PERSON,
    );
  });

  test("KB3 (DM54): Enter on Add a pipeline in the drawing opens a new pipeline's Connect form", async ({ page }) => {
    await withStudio(
      assets,
      async (base) => {
        await openStudio(page, base, `/studio/dataset-map?case=${CASE_ID}`);
        await tabTo(page, page.locator("figure.dataset-map-drawing [data-key='add:pipeline']"));
        await page.keyboard.press("Enter");
        await page.waitForURL(`${base}/studio/connect?case=${CASE_ID}`);
      },
      PANEL_PERSON,
    );
  });

  test("KB4 (DM61, DM64, DM65): the tabs are links to their panels, and the database commands open and close by Enter", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        await openStudio(page, base, `/studio/dataset-map?case=${CASE_ID}&dataset=${DATASET}&chosen=pipeline:r-supplier-orders#detail`);
        const panel = page.getByRole("complementary", { name: "Supplier orders" });
        // The pages start no GOV.UK Frontend script: each tab is a link to its own panel, every panel shown (as with scripts off).
        await tabTo(page, panel.getByRole("link", { name: "Database commands", exact: true }));
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/#pipeline-database-commands$/);
        await tabTo(page, panel.getByRole("link", { name: "Show database commands" }), 30);
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/commands=1/);
        await expect(page.locator("#pipeline-database-commands pre")).toContainText("INSERT INTO");
        expect(conduit.calls.filter((c) => c.path.endsWith("/store-commands"))).toHaveLength(1);
        await tabTo(page, page.getByRole("link", { name: "Hide database commands" }));
        await page.keyboard.press("Enter");
        await expect(page).not.toHaveURL(/commands=1/);
        await expect(page.locator("#pipeline-database-commands pre")).toHaveCount(0);
      },
      { ...PANEL_PERSON, rights: [...(PANEL_PERSON.rights ?? []), "read_store_commands"] },
    );
  });

  test("KB5 (PE-B1): Enter on Back to the dataset map in the editor returns to the map, the pipeline chosen", async ({ page }) => {
    const service = await startEditorService(assets);
    try {
      await openStudio(page, service.base, `/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}&view=edit`);
      await tabTo(page, page.getByRole("link", { name: "Back to the dataset map" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/studio/dataset-map\\?.*chosen=pipeline%3A${PIPELINE_ID}#detail$`));
    } finally {
      await service.stop();
    }
  });
});
