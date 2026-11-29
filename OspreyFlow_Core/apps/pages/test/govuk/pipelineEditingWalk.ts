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
  // The second box (for a Join or a Union, slice IS4c2) is left as none for a one-input step.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Right (for a Join or a Union)" })).toBeFocused();
  // Past the two link selects (for a link between two items, slice IS4c3), to Add.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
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

/** PE29 and PE30: a Join added and both sides set; a line added with Join two boxes; a line removed; each result read. */
export async function joiningWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}&view=edit#editor`);
  await expect(page.locator(":target")).toBeFocused();

  // Add a Join (after the two sources and the four one-input steps) of Orders and Suppliers.
  const what = page.getByRole("combobox", { name: "What to add" });
  await what.focus();
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("ArrowDown");
  await expect(what).toHaveValue("step:join");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("combobox", { name: "Reads", exact: true })).toHaveValue("orders");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("combobox", { name: "Right (for a Join or a Union)" })).toHaveValue("suppliers");
  await page.getByRole("button", { name: "Add", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Not saved yet: 1 change")).toBeVisible();

  // Its drawer: both keys typed (the columns are not known until the pipeline is profiled), every left row kept, applied.
  const drawer = page.getByRole("complementary", { name: "Settings of Join" });
  await drawer.getByRole("textbox", { name: "Left key column" }).focus();
  await page.keyboard.type("supplier_code");
  await page.keyboard.press("Tab");
  await page.keyboard.type("code");
  await drawer.getByRole("radio", { name: "Keep every left row" }).focus();
  await page.keyboard.press("Space");
  await expect(drawer.getByRole("radio", { name: "Keep every left row" })).toBeChecked();
  await drawer.getByRole("button", { name: "Apply step settings" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Not saved yet: 2 changes")).toBeVisible();

  // Join two boxes: Suppliers into the Filter, which says what it read before.
  await page.getByRole("combobox", { name: "From", exact: true }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("combobox", { name: "From", exact: true })).toHaveValue("suppliers");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("combobox", { name: "To", exact: true })).toHaveValue("filter_open");
  await page.getByRole("button", { name: "Add the line" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Open orders read Orders with suppliers; it now reads Suppliers.")).toBeVisible();

  // Remove that line from the Filter's drawer, which the line opened.
  const filter = page.getByRole("complementary", { name: "Settings of Open orders" });
  await filter.getByRole("button", { name: "Remove this line Suppliers" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Settings of Open orders" }).getByText("Nothing feeds this step yet.")).toBeVisible();
  await expect(page.getByText("Not saved yet: 4 changes")).toBeVisible();
}
