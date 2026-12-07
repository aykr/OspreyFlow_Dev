// The keyboard walk of a pipeline step's drawer on the GOV.UK tree (slice IS4b; scenario PD11 and PD12), which
// `keyboard/pipeline-drawer.spec.ts` makes with scripts on and `scripts-off/pipeline-drawer.spec.ts` with scripts off. Keys alone:
// a link is given focus, then worked by Enter, Tab and Shift+Tab; nothing is clicked.
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { CASE_ID, DATASET, PIPELINE_ID } from "../support/pipelineEditorConduit.js";

/** The walk both files make: the step's drawer opened, Close and Preview reached, and back to the step by Close. */
export async function drawerWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Supplier orders");
  const join = page.getByRole("link", { name: /^Step \d+ Join Orders with suppliers$/ });
  await join.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&step=join_suppliers#drawer$/);
  // The address's fragment is a focusable place (tabindex -1, never a tab stop), so the browser gives it focus: Tab goes on from it.
  await expect(page.locator(":target")).toBeFocused();
  const drawer = page.getByRole("complementary", { name: "The drawer of Orders with suppliers" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("Every left row")).toBeVisible();
  // The address names the drawer, so the next Tab is its first link: Close, then Preview.
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("link", { name: "Close the drawer" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("link", { name: "Preview" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(drawer.getByRole("link", { name: "Close the drawer" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`pipeline=${PIPELINE_ID}#step-\\d+$`));
  // The address's fragment is a focusable place (tabindex -1, never a tab stop), so the browser gives it focus: Tab goes on from it.
  await expect(page.locator(":target")).toBeFocused();
  await expect(page.getByRole("complementary")).toHaveCount(0);
  // Back at the step's own place: the next Tab is the step itself.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /^Step \d+ Join Orders with suppliers$/ })).toBeFocused();

  // An item the pipeline makes, the same way.
  const item = page.getByRole("link", { name: "Item 1 Item Organisation" });
  await item.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&item=1#drawer$/);
  // The address's fragment is a focusable place (tabindex -1, never a tab stop), so the browser gives it focus: Tab goes on from it.
  await expect(page.locator(":target")).toBeFocused();
  const itemDrawer = page.getByRole("complementary", { name: "The drawer of Organisation" });
  await expect(itemDrawer.getByText("use it, or create")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(itemDrawer.getByRole("link", { name: "Close the drawer" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#item-1$/);
  // The address's fragment is a focusable place (tabindex -1, never a tab stop), so the browser gives it focus: Tab goes on from it.
  await expect(page.locator(":target")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Item 1 Item Organisation" })).toBeFocused();
}

/** PD36 and PD37: Tab to Definition, Enter; Tab into the field, type, Tab to Save the definition, Enter; the banner read. */
export async function definitionWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`);
  await page.getByRole("link", { name: "Definition", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&view=definition#definition$/);
  await expect(page.locator(":target")).toBeFocused();
  await page.keyboard.press("Tab");
  const field = page.getByRole("textbox", { name: "The pipeline's definition" });
  await expect(field).toBeFocused();
  // A blank line at the end changes nothing the definition declares, so the save passes the gate.
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\n");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Save the definition" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&view=definition&saved=1#definition$/);
  await expect(page.getByText("The definition is saved.")).toBeVisible();
}

/** PD25 and PD26: from a step's drawer, Enter on Preview, the rows read as a table, and Tab to Settings, which goes back. */
export async function previewWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&step=orders#drawer`);
  await expect(page.locator(":target")).toBeFocused();
  const drawer = page.getByRole("complementary", { name: "The drawer of Orders" });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("link", { name: "Preview" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&step=orders&view=preview#drawer$/);
  await expect(page.locator(":target")).toBeFocused();
  await expect(drawer.getByRole("table", { name: "The first 10 rows of the sample" })).toBeVisible();
  await expect(drawer.getByText("A preview is not Test: nothing is marked tested and nothing is written.")).toBeVisible();
  // Close, then Settings: the drawer's two links, in order.
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("link", { name: "Close the drawer" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("link", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&step=orders#drawer$/);
  await expect(drawer.getByText("orders.csv")).toBeVisible();
  await expect(drawer.getByRole("table")).toHaveCount(0);
}

