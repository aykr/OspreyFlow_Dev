// The keyboard walk of the pipeline canvas on the GOV.UK tree (slice IS4g1; scenarios PC11 and PC12), which
// `keyboard/pipeline-canvas.spec.ts` makes with scripts on and `scripts-off/pipeline-canvas.spec.ts` with scripts off.
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { CASE_ID, PIPELINE_ID } from "../support/pipelineEditorConduit.js";
import { tabOrder } from "./helpServer.js";

/** The drawing shows, adds no tab stop, the steps' stops come in the drawing's order, and Enter on one opens its drawer. */
export async function canvasWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}`);
  const drawing = page.getByRole("group", { name: /^The pipeline, drawn left to right/ });
  await expect(drawing).toBeVisible();
  const stops = await tabOrder(page);
  // No stop is one of the drawing's boxes (each a link with tabindex -1): every step stop is the list's.
  const steps = stops.filter((s) => /^a: Step \d+ /.test(s));
  expect(steps.length).toBeGreaterThan(10);
  expect(await page.locator("figure.pipeline-canvas a[tabindex='-1']").count()).toBeGreaterThan(10);
  // The list's order is the drawing's (left to right): the Join before the Filter.
  const at = (name: RegExp): number => steps.findIndex((s) => name.test(s));
  expect(at(/ Join Orders with suppliers$/)).toBeLessThan(at(/ Filter Open orders$/));
  // Enter on the list's step opens its drawer, and the drawing outlines the chosen box.
  await page.getByRole("link", { name: /^Step \d+ Join Orders with suppliers$/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&step=join_suppliers#drawer$/);
  await expect(page.locator("figure.pipeline-canvas a.pipeline-canvas__box--chosen")).toHaveAttribute("data-key", "step:join_suppliers");
  // A box of the drawing opens its drawer too (its link, given focus and Enter).
  await page.locator("figure.pipeline-canvas a[data-key='item:1']").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&item=1#drawer$/);
  await expect(page.getByRole("complementary", { name: "The drawer of Organisation" })).toBeVisible();
}
