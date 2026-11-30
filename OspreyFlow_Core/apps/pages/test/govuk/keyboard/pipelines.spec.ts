// The GOV.UK tree's Pipelines page by keyboard alone, with scripts on (slice IS4a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario PPK2). The page is read-only: its actions are links. PPK2 walks the whole of it: Enter on a case opens its pipelines, Enter on
// a pipeline opens it, Tab reaches every step in the order drawn, Enter on a step names it in the address, and Enter on the ways back
// goes back. The service is the real one for the `govuk` tree; the Conduit is the fake that refuses what the real routes refuse.
// `../scripts-off/pipelines.spec.ts` is the same walk with scripts switched off. No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";

import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, DATASET_NAME, startPipelinesService } from "../pipelinesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const STEPS = ["a: Step 1 Source Gate log", "a: Step 2 Source Officer list", "a: Step 3 Join Visits with officers", "a: Step 4 Load Load"];
const OPEN = "a: To change one, open the Studio in the workspace";
// The frame (FRM1): the account link after the sign-out, the footer's two links last; this reader's rights open no place.
const TOP = ["a: Skip to main content", "button: Sign out", "a: Your account"];

test.describe("the Pipelines page with scripts", () => {
  test("PPK2: the cases, a case's pipelines, a pipeline, every one of its steps and the ways back are reached by Tab and worked by Enter", async ({ page }) => {
    const s = await startPipelinesService(assets);
    try {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/studio/pipelines`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pipelines");
      expect(await tabOrder(page)).toEqual([...TOP, "a: Wing review", "a: Back to Home", ...FOOTER_TAB_STOPS]);
      await page.getByRole("link", { name: "Wing review" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/studio/pipelines\\?case=${CASE}$`));
      await expect(page.getByRole("table", { name: `Pipelines loading ${DATASET_NAME}` })).toBeVisible();
      expect(await tabOrder(page)).toEqual([...TOP, OPEN, "a: Visits", "a: All cases", "a: Back to Home", ...FOOTER_TAB_STOPS]);
      await page.getByRole("link", { name: "Visits", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Visits");
      await expect(page.getByRole("list", { name: "Steps of Visits" }).getByRole("listitem")).toHaveCount(STEPS.length);
      expect(await tabOrder(page)).toEqual([...TOP, OPEN, ...STEPS, "a: All pipelines of this dataset", "a: All cases", "a: Back to Home", ...FOOTER_TAB_STOPS]);
      await page.getByRole("link", { name: "Step 3 Join Visits with officers" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#step-3$/);
      await page.getByRole("link", { name: "All pipelines of this dataset" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/studio/pipelines\\?case=${CASE}$`));
      await page.getByRole("link", { name: "All cases" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/studio\/pipelines$/);
    } finally {
      await s.stop();
    }
  });
});
