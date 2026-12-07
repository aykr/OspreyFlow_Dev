// The keyboard walk of the pipeline canvas on the GOV.UK tree (slice IS4g1; scenarios PC11 and PC12), which
// `keyboard/pipeline-canvas.spec.ts` makes with scripts on and `scripts-off/pipeline-canvas.spec.ts` with scripts off.
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { CASE_ID, DATASET, PIPELINE_ID } from "../support/pipelineEditorConduit.js";
import { tabOrder } from "./helpServer.js";

/** The drawing shows, adds no tab stop, the steps' stops come in the drawing's order, and Enter on one opens its drawer. */
export async function canvasWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`);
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
  // A box of the drawing opens its drawer too (its link, given focus and Enter). The landing-A brief (21:59): the page Enter
  // opened is settled first (loaded, its drawing drawn), so the focus lands on this page's box and not on the last page's.
  await page.waitForLoadState("load");
  const item = page.locator("figure.pipeline-canvas a[data-key='item:1']");
  await expect(item).toBeVisible();
  await item.focus();
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&item=1#drawer$/);
  await expect(page.getByRole("complementary", { name: "The drawer of Organisation" })).toBeVisible();
  // The boxes are not tab stops (`tabindex="-1"`), so a keyboard user with scripts off reaches every one of them another way: a
  // step by the list of steps (above), an item or a link by the list of what the pipeline makes, each a link to its drawer. Proved
  // from a fresh page by Tab and Enter alone.
  await page.goto(`${base}/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}`);
  await page.waitForLoadState("load");
  // Held for every box, not sampled (the A review's S3): each item and link box of the drawing has one link in that list to the
  // same drawer, and the list has no link the drawing lacks.
  const hrefs = (sel: string): Promise<string[]> => page.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? "").sort());
  const boxHrefs = await hrefs("figure.pipeline-canvas a[data-key^='item:'], figure.pipeline-canvas a[data-key^='link:']");
  expect(boxHrefs.length, "the drawing has item and link boxes").toBeGreaterThan(1);
  expect(await page.locator("figure.pipeline-canvas a[data-key^='link:']").count(), "the drawing has a link box").toBeGreaterThan(0);
  expect(await hrefs("ol.pipeline-made a"), "the list of what the pipeline makes has one link for each item and link box").toEqual(boxHrefs);
  const madeItem = page.locator("ol.pipeline-made a").filter({ hasText: "Organisation" }).first();
  let reached = false;
  await page.locator("body").focus();
  for (let i = 0; i < 160 && !reached; i += 1) {
    await page.keyboard.press("Tab");
    reached = await madeItem.evaluate((el) => el === document.activeElement).catch(() => false);
  }
  expect(reached, "the list of what the pipeline makes is reached by Tab").toBe(true);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/&item=1#drawer$/);
  await expect(page.getByRole("complementary", { name: "The drawer of Organisation" })).toBeVisible();
}

const EDIT_PATH = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&view=edit`;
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
  // Its tooltip (batch 1, slice 9; PC48): shown on focus, read as its description before what Enter will do; Escape puts it away.
  const tip = filter.locator("xpath=following-sibling::*[@role='tooltip']");
  await expect(tip).toBeVisible();
  await expect(filter).toHaveAccessibleDescription(/^Filter: keeps the rows that pass every test you set, and says how many of how many it kept\. Adds a Filter reading Orders with suppliers$/);
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();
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

/** Tab forward until the focused element's accessible label is `label`. */
async function tabTo(page: Page, label: string): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    await page.keyboard.press("Tab");
    if ((await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "")) === label) return;
  }
  throw new Error(`no tab stop labelled ${label}`);
}

/**
 * The editor's dots by keyboard alone (slice IS4g2b; scenario PC33; `CLAUDE.md` rule 13): every dot is a tab stop; Enter on the
 * output of Suppliers, then on the input of Depot names, joins them, said; then, with Depot names chosen, L says its line and
 * Delete removes it, said.
 */
export async function canvasDotsWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${EDIT_PATH}`);
  const dots = page.locator("figure.pipeline-canvas [data-dot]");
  expect(await dots.count()).toBeGreaterThan(10);
  expect(await page.locator("figure.pipeline-canvas [data-dot]:not([tabindex='0'])").count()).toBe(0);
  await tabTo(page, "Output of Suppliers");
  await page.keyboard.press("Enter");
  await expect(page.locator("figure.pipeline-canvas").getByRole("status")).toHaveText("Output of Suppliers chosen: now choose an input, or press Escape.");
  await tabTo(page, "Input of Depot names");
  await page.keyboard.press("Enter");
  await expect(page.locator("#editor").getByRole("status")).toHaveText("Depot names read Open orders; it now reads Suppliers.");
  // The box the line went into has the focus; L says its line, and Delete removes it.
  expect(await focusedKey(page)).toBe("step:lookup_depot");
  await page.keyboard.press("l");
  await expect(page.locator("figure.pipeline-canvas").getByRole("status")).toHaveText("Line 1 of 1 into Depot names, from Suppliers. Press L for the next, Delete to remove it, or Escape.");
  await page.keyboard.press("Delete");
  await expect(page.locator("#editor").getByRole("status")).toHaveText("Removed the line from Suppliers to Depot names.");
}

/** The editor with scripts off (scenario PC34): no dots, and Join two boxes still joins two boxes, by keyboard. */
export async function canvasDotsScriptsOffWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${EDIT_PATH}`);
  await expect(page.locator("figure.pipeline-canvas")).toBeVisible();
  expect(await page.locator("figure.pipeline-canvas [data-dot]").count()).toBe(0);
  await page.getByLabel("From", { exact: true }).selectOption("suppliers");
  await page.getByLabel("To", { exact: true }).selectOption("lookup_depot");
  await page.getByRole("button", { name: "Add the line", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#editor").getByRole("status")).toHaveText("Depot names read Open orders; it now reads Suppliers.");
}

/** Tab forward until a palette item with these words has the focus. */
async function tabToItem(page: Page, words: string): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => ({ add: document.activeElement?.getAttribute("data-add") ?? null, text: document.activeElement?.textContent?.trim() ?? "" }));
    if (at.add !== null && at.text === words) return;
  }
  throw new Error(`no palette item ${words}`);
}

/**
 * Items and links on the canvas by keyboard alone (slice IS4g2c; scenario PC43; `CLAUDE.md` rule 13): Organisation added from
 * the palette, its drawer open; its choice set and applied; then a link drawn from it to the Depot by their link dots, the one
 * type the domain model allows between them taken, said.
 */
export async function canvasTargetsWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${EDIT_PATH}`);
  await tabToItem(page, "Organisation");
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("complementary", { name: /^Settings of / });
  await expect(drawer).toBeVisible();
  const ref = ((await drawer.getAttribute("aria-label")) ?? "").replace(/^Settings of /, "");
  expect(await focusedKey(page)).toBe("item:3");
  // Its choice, by keyboard: the radio focused and Space, then Apply.
  await drawer.getByLabel("Create", { exact: true }).focus();
  await page.keyboard.press("Space");
  await drawer.getByRole("button", { name: "Apply step settings", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("figure.pipeline-canvas a[data-key='item:3']")).not.toHaveClass(/pipeline-canvas__box--unchosen/);
  // A link drawn by the two link dots.
  await tabTo(page, `Link dot of ${ref}`);
  await page.keyboard.press("Enter");
  await tabTo(page, "Link dot of depot");
  await page.keyboard.press("Enter");
  await expect(page.locator("#editor").getByRole("status")).toHaveText(`Added the link SUPPLIES from ${ref} to depot.`);
}

/** Items and links with scripts off (scenario PC44): no palette and no dots; the editor's own forms add the item and the link. */
export async function canvasTargetsScriptsOffWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${EDIT_PATH}`);
  expect(await page.locator(".pipeline-palette").count()).toBe(0);
  expect(await page.locator("figure.pipeline-canvas [data-dot]").count()).toBe(0);
  await page.getByLabel("What to add").selectOption("item:Organisation");
  await page.getByRole("button", { name: "Add", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: /^Settings of / })).toBeVisible();
  await expect(page.locator("#editor").getByRole("status")).toHaveText("Added an Organisation.");
  await page.getByLabel("What to add").selectOption("link");
  // A choice among few is radios (REQ-006; batch 1, slice 17).
  await page.getByRole("group", { name: "From item" }).locator("input[value='org']").check();
  await page.getByRole("group", { name: "To item" }).locator("input[value='depot']").check();
  await page.getByRole("button", { name: "Add", exact: true }).focus();
  await page.keyboard.press("Enter");
  const link = page.getByRole("complementary", { name: "A link between two items" });
  await link.getByLabel("SUPPLIES", { exact: true }).focus();
  await page.keyboard.press("Space");
  await link.getByRole("button", { name: "Add the link", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#editor").getByRole("status")).toHaveText("Added the link SUPPLIES from org to depot.");
}
