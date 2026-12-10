// The GOV.UK tree's Pipelines page by keyboard alone, with scripts on (slice IS4a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario PPK2). The page is read-only: its actions are links. PPK2 walks the whole of it: Enter on a dataset opens its pipelines, Enter on
// a pipeline opens it, Tab reaches every step in the order drawn, Enter on a step names it in the address, and Enter on the ways back
// goes back. The service is the real one for the `govuk` tree; the Conduit is the fake that refuses what the real routes refuse.
// `../scripts-off/pipelines.spec.ts` is the same walk with scripts switched off. No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";

import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { DATASET, DATASET_NAME, startPipelinesService } from "../pipelinesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const STEPS = ["a: Step 1 Source Gate log", "a: Step 2 Source Officer list", "a: Step 3 Join Visits with officers", "a: Step 4 Load Load"];
// The frame (FRM1): the Load data place (HM2, named by its task since H1), linked since STUDIO1 serves /studio. The link to the
// workspace's Studio went with D5 (no page hands off to the React workspace).
const TOP = ["a: Skip to main content", "a: Home", "a: Load data", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", ];
const END = ["a: All datasets", "a: Back to Home", ...FOOTER_TAB_STOPS];

test.describe("the Pipelines page with scripts", () => {
  test("PPK2: the unit's datasets, a dataset's pipelines, a pipeline, every one of its steps and the ways back are reached by Tab and worked by Enter", async ({ page }) => {
    const s = await startPipelinesService(assets);
    try {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/studio/pipelines`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pipelines");
      expect(await tabOrder(page)).toEqual([...TOP, `a: ${DATASET_NAME}`, "a: Back to Home", ...FOOTER_TAB_STOPS]);
      await page.getByRole("link", { name: DATASET_NAME }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/studio/pipelines\\?dataset=${DATASET}$`));
      await expect(page.getByRole("table", { name: `Pipelines loading ${DATASET_NAME}` })).toBeVisible();
      expect(await tabOrder(page)).toEqual([...TOP, "a: Visits", ...END]);
      await page.getByRole("link", { name: "Visits", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Visits");
      await expect(page.getByRole("list", { name: "Steps of Visits" }).getByRole("listitem")).toHaveCount(STEPS.length);
      // Since slice IS4d the pipeline links to its definition, first.
      expect(await tabOrder(page)).toEqual([...TOP, "a: Definition", ...STEPS, "a: All pipelines of this dataset", ...END]);
      await page.getByRole("link", { name: "Step 3 Join Visits with officers" }).focus();
      await page.keyboard.press("Enter");
      // Since slice IS4b a step opens its drawer, on the same page.
      await expect(page).toHaveURL(/&step=j#drawer$/);
      await expect(page.getByRole("complementary", { name: "The drawer of Visits with officers" })).toBeVisible();
      // The drawer (`tabindex="-1"`) takes focus when the browser goes to `#drawer`, once the stylesheet is in; a link focused
      // before then loses it to the drawer (the scripts-off twin, PPO2, failed so in CI run 47194164105).
      await expect(page.locator("aside#drawer")).toBeFocused();
      await page.getByRole("link", { name: "All pipelines of this dataset" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/studio/pipelines\\?dataset=${DATASET}$`));
      await page.getByRole("link", { name: "All datasets" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/studio\/pipelines$/);
    } finally {
      await s.stop();
    }
  });
});
