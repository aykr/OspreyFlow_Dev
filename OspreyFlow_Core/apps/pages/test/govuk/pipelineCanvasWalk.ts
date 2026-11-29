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

const EDIT_PATH = `/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}&view=edit`;
const focusedKey = (page: Page): Promise<string | null> => page.evaluate(() => document.activeElement?.getAttribute("data-key") ?? null);

/** Tab from the top until the drawing's one stop has the focus; its key. */
async function tabToCanvas(page: Page): Promise<string> {
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    const key = await focusedKey(page);
    if (key !== null) return key;
  }
  throw new Error("the drawing has no tab stop in the editor");
}

/**
 * The editor's canvas by keyboard alone (slice IS4g2a; scenario PC22; `CLAUDE.md` rule 13): the arrow keys choose the Join; Tab
 * back to the palette and Enter adds a Filter reading it, said in the status region, the new box focused; Delete removes it, said;
 * then Enter on a box opens its drawer.
 */
export async function canvasEditWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${EDIT_PATH}`);
  // The drawing adds one stop, and the arrow keys move along the boxes from it.
  let key = await tabToCanvas(page);
  for (let i = 0; i < 20 && key !== "step:join_suppliers"; i += 1) {
    await page.keyboard.press("ArrowRight");
    key = (await focusedKey(page)) ?? "";
  }
  expect(key).toBe("step:join_suppliers");
  // Back to the palette, which says what Enter will do.
  const filter = page.locator(".pipeline-palette").getByRole("button", { name: "Filter", exact: true });
  for (let i = 0; i < 80 && !(await filter.evaluate((b) => b === document.activeElement)); i += 1) await page.keyboard.press("Shift+Tab");
  await expect(filter).toBeFocused();
  await expect(filter).toHaveAccessibleDescription("Adds a Filter reading Orders with suppliers");
  await page.keyboard.press("Enter");
  await expect(page.locator("#editor").getByRole("status")).toHaveText("Added a Filter reading Orders with suppliers.");
  const added = (await focusedKey(page)) ?? "";
  expect(added).toMatch(/^step:/);
  expect(added).not.toBe("step:filter_open");
  // Delete removes the chosen box, by the editor's own Remove.
  await page.keyboard.press("Delete");
  await expect(page.locator("#editor").getByRole("status")).toHaveText(/^Removed Filter\.$/);
  expect(await page.locator(`figure.pipeline-canvas [data-key="${added}"]`).count()).toBe(0);
  // Enter on a box opens its drawer.
  key = await tabToCanvas(page);
  for (let i = 0; i < 20 && key !== "step:filter_open"; i += 1) {
    await page.keyboard.press("ArrowRight");
    key = (await focusedKey(page)) ?? "";
  }
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Settings of Open orders" })).toBeVisible();
}

/**
 * The editor with scripts off (scenario PC23): no palette and no stop in the drawing, and the editor's own Add form still adds a
 * step, by keyboard.
 */
export async function canvasEditScriptsOffWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${EDIT_PATH}`);
  await expect(page.locator("figure.pipeline-canvas")).toBeVisible();
  expect(await page.locator(".pipeline-palette").count()).toBe(0);
  expect(await page.locator("figure.pipeline-canvas a:not([tabindex='-1'])").count()).toBe(0);
  const stops = await tabOrder(page);
  expect(stops.some((s) => s.startsWith("a: ") && s.includes("Orders with suppliers") && !s.includes("Step"))).toBe(false);
  await page.getByLabel("What to add").selectOption("step:filter");
  await page.getByLabel("Reads", { exact: true }).selectOption("join_suppliers");
  await page.getByRole("button", { name: "Add", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#editor").getByRole("status")).toHaveText("Added a Filter reading Orders with suppliers.");
}
