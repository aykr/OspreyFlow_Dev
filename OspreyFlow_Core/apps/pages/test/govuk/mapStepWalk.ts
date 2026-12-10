// The keyboard walk of the Map step on the GOV.UK tree (slice IS4m1a; scenarios MF17 and MF18), which `keyboard/map-step.spec.ts`
// makes with scripts on and `scripts-off/map-step.spec.ts` with scripts off: the Map step opened from an item's drawer, a column
// bound through an adapter, the sample paged, a column ignored with a note, a suggestion used (IS4m1b), and the handling previewed;
// every control reached by focus and pressed by a key.
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { CASE_ID, DATASET, PIPELINE_ID } from "../support/pipelineEditorConduit.js";
import { focusThenEnter } from "./focusThenEnter.js";

const EDIT = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit`;

/** Focus a control and press a key on it (no pointer). */
async function pressOn(page: Page, control: ReturnType<Page["locator"]>, key = "Enter"): Promise<void> {
  await control.focus();
  await expect(control).toBeFocused();
  await page.keyboard.press(key);
}

export async function mapStepWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${EDIT}`);
  // The item's drawer, from the editor's list, then its Map step.
  await pressOn(page, page.getByRole("button", { name: /^Item 1 Item Delivery delivery$/ }));
  await pressOn(page, page.getByRole("button", { name: "Map its fields", exact: true }));
  const map = page.getByRole("region", { name: "Map: delivery (Delivery)" });
  await expect(map).toBeVisible();
  await expect(map).toContainText("9 columns not mapped:");
  // delivered_at, through datetime.
  await pressOn(page, map.getByRole("button", { name: "Bind delivered_at", exact: true }));
  await page.getByLabel("Adapter", { exact: true }).selectOption("datetime");
  await pressOn(page, page.getByRole("button", { name: "Choose this adapter", exact: true }));
  await page.getByLabel("Column", { exact: true }).selectOption("delivered_at");
  await pressOn(page, page.getByRole("button", { name: "Bind the field", exact: true }));
  await expect(page.getByRole("region", { name: "Map: delivery (Delivery)" })).toContainText("8 columns not mapped:");
  // The sample, paged.
  await pressOn(page, page.getByRole("button", { name: "Next row", exact: true }));
  await expect(page.getByRole("region", { name: "Map: delivery (Delivery)" })).toContainText("Row 2 of the sample");
  // A column ignored, with a note.
  await page.getByLabel("Note on ignoring notes", { exact: true }).fill("Free text; not needed.");
  await pressOn(page, page.getByRole("button", { name: "Ignore notes", exact: true }));
  await expect(page.getByRole("region", { name: "Map: delivery (Delivery)" })).toContainText("7 columns not mapped:");
  await expect(page.getByRole("region", { name: "Map: delivery (Delivery)" })).toContainText("Ignored: Free text; not needed.");
  // A suggestion, used: that one field bound, by its own button (IS4m1b).
  await expect(page.getByRole("region", { name: "Map: delivery (Delivery)" })).toContainText("Suggested: contact_number (msisdn, 98%)");
  await pressOn(page, page.getByRole("button", { name: "Use this suggestion for msisdn", exact: true }));
  await expect(page.getByRole("region", { name: "Map: delivery (Delivery)" })).toContainText("6 columns not mapped:");
  await expect(page.getByRole("region", { name: "Map: delivery (Delivery)" })).not.toContainText("Suggested: contact_number");
  // The handling, previewed.
  await pressOn(page, page.getByRole("button", { name: "Preview handling", exact: true }));
  await expect(page.getByRole("region", { name: "Map: delivery (Delivery)" }).getByRole("status")).toContainText("this item is marked OFFICIAL");
}

const MAP_DELIVERY = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=map&item=delivery`;

/**
 * The drawn row template by keyboard (slice IS4m2a; scenario MF26; `CLAUDE.md` rule 13): Tab reaches the drawing, the arrow keys
 * move between its elements, each said in its live region, and Enter opens the element's fields in the forms.
 */
export async function mapTemplateWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${MAP_DELIVERY}`);
  const canvas = page.locator("#map-template-canvas");
  await expect(canvas).toHaveAttribute("data-graph-state", "ready");
  for (let i = 0; i < 120 && !(await canvas.evaluate((c) => c === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(canvas).toBeFocused();
  const said = page.locator("#map-template-said");
  await expect(said).toHaveText(/^Event delivery: Delivery\b/);
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText(/^Organisation org: Organisation\b/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Map: org (Organisation)" })).toBeVisible();
}

/** The drawn row template with scripts off (scenario MF27): the region's sentence, and the forms below it. */
export async function mapTemplateScriptsOffWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${MAP_DELIVERY}`);
  await expect(page.getByText("The drawing needs scripts; the forms below do the same job.")).toBeVisible();
  await expect(page.locator("#map-template-canvas canvas")).toHaveCount(0);
  await focusThenEnter(page, page.getByRole("button", { name: "Bind delivered_at", exact: true }));
  await expect(page.getByLabel("Adapter", { exact: true })).toBeVisible();
}

/**
 * A column bound by keyboard (slice IS4m2b; scenarios MF36 and MF37): Choose on the column, then Bind here on the field, each a
 * button reached by focus and pressed by Enter, with scripts on or off; the binding read in the fields.
 */
export async function chooseAndBindWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${MAP_DELIVERY}`);
  const map = (): ReturnType<Page["getByRole"]> => page.getByRole("region", { name: "Map: delivery (Delivery)" });
  await pressOn(page, map().getByRole("button", { name: "Choose delivered_at", exact: true }));
  await expect(map()).toContainText("delivered_at chosen: choose the field it binds, or let it go.");
  await pressOn(page, map().getByRole("button", { name: "Bind delivered_at here", exact: true }));
  await expect(map()).toContainText("delivered_at through datetime");
  await expect(map()).not.toContainText("delivered_at chosen");
}
