// The keyboard walk of editing a pipeline by form on the GOV.UK tree (slice IS4c1; scenario PE15 and PE16), which
// `keyboard/pipeline-editing.spec.ts` makes with scripts on and `scripts-off/pipeline-editing.spec.ts` with scripts off. Keys alone:
// a control is given focus, then worked by Enter, the arrow keys, typing and Tab; nothing is clicked.
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { CASE_ID, DATASET, PIPELINE_ID } from "../support/pipelineEditorConduit.js";

export async function editingWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`);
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
  // A choice among few is radios (REQ-006; batch 1, slice 17): one tab stop, at the choice already made.
  await expect(drawer.getByRole("group", { name: "Test 1" }).locator("input:checked")).toHaveValue("equals");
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
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit#editor`);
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
  await filter.getByRole("button", { name: "Remove join Suppliers" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Settings of Open orders" }).getByText("Nothing feeds this step yet.")).toBeVisible();
  await expect(page.getByText("Not saved yet: 4 changes")).toBeVisible();
}

/** PE44 and PE45: an item added and its choice set; a link added between two items; each result read. */
export async function targetsWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit#editor`);
  await expect(page.locator(":target")).toBeFocused();

  // An Organisation item: past the two sources, the six transformations, and the Object (Parcel, Document), Location and Event types.
  const what = page.getByRole("combobox", { name: "What to add" });
  await what.focus();
  for (let i = 0; i < 12; i += 1) await page.keyboard.press("ArrowDown");
  await expect(what).toHaveValue("item:Organisation");
  await page.getByRole("button", { name: "Add", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Not saved yet: 1 change")).toBeVisible();

  // Its drawer: use it, or create, matched on its company number, applied.
  const drawer = page.getByRole("complementary", { name: "Settings of organisation" });
  await drawer.getByRole("radio", { name: "Use it, or create" }).focus();
  await page.keyboard.press("Space");
  await expect(drawer.getByRole("radio", { name: "Use it, or create" })).toBeChecked();
  await drawer.getByRole("group", { name: "Match on" }).locator("input[value='company_number']").focus();
  await page.keyboard.press("Space");
  await expect(drawer.getByRole("group", { name: "Match on" }).locator("input:checked")).toHaveValue("company_number");
  await drawer.getByRole("button", { name: "Apply step settings" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Not saved yet: 2 changes")).toBeVisible();

  // A link from the new item to the depot: the link type chosen from the one the domain model allows.
  await what.focus();
  for (let i = 0; i < 13; i += 1) await page.keyboard.press("ArrowDown");
  await expect(what).toHaveValue("link");
  await page.getByRole("group", { name: "From item" }).locator("input[value='organisation']").focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("group", { name: "From item" }).locator("input:checked")).toHaveValue("organisation");
  await page.getByRole("group", { name: "To item" }).locator("input[value='depot']").focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("group", { name: "To item" }).locator("input:checked")).toHaveValue("depot");
  await page.getByRole("button", { name: "Add", exact: true }).focus();
  await page.keyboard.press("Enter");
  const chooser = page.getByRole("complementary", { name: "A link between two items" });
  await chooser.getByRole("radio", { name: "SUPPLIES" }).focus();
  await page.keyboard.press("Space");
  await chooser.getByRole("button", { name: "Add the link" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Not saved yet: 3 changes")).toBeVisible();
  await expect(page.getByRole("button", { name: "Link 2 Link SUPPLIES: organisation to depot" })).toBeVisible();
}

/** PE55 and PE56: a holder of write_sql_transforms edits an SQL step by Edit as SQL, checks it and applies it, each result read. */
export async function sqlWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit#editor`);
  await expect(page.locator(":target")).toBeFocused();
  await page.getByRole("button", { name: /^Step \d+ Filter Open orders$/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("complementary", { name: "Settings of Open orders" }).getByRole("button", { name: "Edit as SQL" }).focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("complementary", { name: "Settings of SQL transform" });
  await expect(drawer.getByRole("checkbox", { name: "Open orders (Filter)" })).toBeChecked();
  await drawer.getByRole("textbox", { name: "SELECT" }).focus();
  await page.keyboard.type("SELECT supplier_code, _ref FROM filter_open");
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("textbox", { name: "What it does, in plain words" })).toBeFocused();
  await page.keyboard.type("The supplier codes of open orders.");
  await drawer.getByRole("button", { name: "Check SQL" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("The sandbox's gate refuses nothing in this SELECT.")).toBeVisible();
  await page.getByRole("complementary", { name: "Settings of SQL transform" }).getByRole("button", { name: "Apply step settings" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Not saved yet: \d+ changes$/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Step \d+ SQL transform SQL transform$/ })).toBeVisible();
}

/** PE65 and PE66: Test, Enter, the report read; Deploy as v2, Enter, the outcome read. */
export async function actionsWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit#editor`);
  await expect(page.locator(":target")).toBeFocused();
  // Back to the dataset map first (batch 1, slice 8), then the actions, before the editor's changes: the second Tab is Test.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Back to the dataset map" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Test", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Test's report" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Entities" })).toBeVisible();
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit#editor`);
  await page.getByRole("button", { name: "Deploy as v2" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Deployed as v2.")).toBeVisible();
}
