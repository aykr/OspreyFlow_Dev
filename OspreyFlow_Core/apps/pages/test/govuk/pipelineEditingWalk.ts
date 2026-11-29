// The keyboard walk of editing a pipeline by form on the GOV.UK tree (slice IS4c1; scenario PE15 and PE16), which
// `keyboard/pipeline-editing.spec.ts` makes with scripts on and `scripts-off/pipeline-editing.spec.ts` with scripts off. Keys alone:
// a control is given focus, then worked by Enter, the arrow keys, typing and Tab; nothing is clicked.
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { CASE_ID, PIPELINE_ID } from "../support/pipelineEditorConduit.js";

export async function editingWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}`);
  await page.getByRole("link", { name: "Edit the pipeline" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&view=edit#editor$/);
  await expect(page.locator(":target")).toBeFocused();
  await expect(page.getByText("No changes yet.")).toBeVisible();

  // Add to the pipeline: a Filter (after the two sources, then Lookup), reading Orders (the first box after "None").
  const what = page.getByRole("combobox", { name: "What to add" });
  await what.focus();
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowDown");
  await expect(what).toHaveValue("step:filter");
  await page.keyboard.press("Tab");
  const reads = page.getByRole("combobox", { name: "Reads" });
  await expect(reads).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(reads).toHaveValue("orders");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Not saved yet: 1 change")).toBeVisible();

  // The new step's drawer is open: set its first condition, and Apply step settings.
  const drawer = page.getByRole("complementary", { name: "Settings of Filter" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("textbox", { name: "Column 1" }).focus();
  await page.keyboard.type("status");
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("combobox", { name: "Test 1" })).toHaveValue("equals");
  await page.keyboard.press("Tab");
  await page.keyboard.type("delivered");
  await drawer.getByRole("button", { name: "Apply step settings" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Not saved yet: 2 changes")).toBeVisible();

  // Save the pipeline: back to the pipeline, with the banner read.
  await page.getByRole("button", { name: "Save the pipeline" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`pipeline=${PIPELINE_ID}&saved=1$`));
  await expect(page.getByText("The pipeline is saved.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Step \d+ Filter Filter$/ })).toBeVisible();
}
