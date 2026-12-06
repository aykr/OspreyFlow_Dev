// Reports › Reports, the report canvas, by keyboard alone, with scripts on and with scripts off (FS6, FC12; R99: every drag of the
// prototype is a button; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4). Each case proves its actions end to end: a report started from
// the list, a block added and another, one moved up and down again, one removed, the blocks tidied and the version published; and an
// existing report opened by Edit from the list and its title changed. No `page.mouse`, no `.click()`, no script's focus on a field: Tab,
// arrows, typing and Enter only. The service is started for the `govuk` tree against `reportCanvasConduit.ts`, which refuses what the
// real `…/canvas-reports` routes refuse and keeps what a form changes. `../scripts-off/report-canvas.spec.ts` is the same walk followed
// by links and forms alone.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { REPORT_CANVAS_PAGE, withReportCanvas } from "../dossiersServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Tab, from wherever the focus is, until the target holds it: by the keyboard alone. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 160; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

const blockHeadings = (page: Page): Locator => page.locator("main section.report-block h2");

/** Start a report, add two blocks, move one up and down again, remove one, tidy and publish. */
async function startToPublish(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${REPORT_CANVAS_PAGE}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports built in this case");
  await press(page, page.getByRole("link", { name: "Start a report" }).or(page.getByRole("button", { name: "Start a report" })).first());
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start a report");
  await tabTo(page, page.locator("#title"));
  await page.keyboard.type("Weekend calls");
  await press(page, page.getByRole("button", { name: "Start the report" }));
  await expect(page.getByText("The report is started.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Weekend calls");
  await expect(page.getByText("This report has no blocks yet.")).toBeVisible();

  // A block: Kinds of event (checked first), the kind typed, and Count (checked first).
  await tabTo(page, page.locator("#kind"));
  await page.keyboard.type("CALLED");
  await press(page, page.getByRole("button", { name: "Add the block" }));
  await expect(page.getByText("The block is on the report.")).toBeVisible();
  await expect(blockHeadings(page)).toHaveText(["CALLED: a count"]);

  // Another: the view chosen by arrows, Count to Over time, by week.
  await tabTo(page, page.locator("#kind"));
  await page.keyboard.type("CALLED");
  await tabTo(page, page.locator('input[name="view"]:checked'));
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowDown");
  await expect(page.locator('input[name="view"][value="over_time"]')).toBeChecked();
  await press(page, page.getByRole("button", { name: "Add the block" }));
  await expect(page.getByText("The block is on the report.")).toBeVisible();
  await expect(blockHeadings(page)).toHaveText(["CALLED: a count", "CALLED: over time, by week"]);

  // Every drag a button (R99): up, then down again.
  await press(page, page.getByRole("button", { name: "Move CALLED: over time, by week up" }));
  await expect(page.getByText("The block is moved.")).toBeVisible();
  await expect(blockHeadings(page)).toHaveText(["CALLED: over time, by week", "CALLED: a count"]);
  await press(page, page.getByRole("button", { name: "Move CALLED: over time, by week down" }));
  await expect(page.getByText("The block is moved.")).toBeVisible();
  await expect(blockHeadings(page)).toHaveText(["CALLED: a count", "CALLED: over time, by week"]);

  await press(page, page.getByRole("button", { name: "Remove CALLED: a count" }));
  await expect(page.getByText("The block is removed.")).toBeVisible();
  await expect(blockHeadings(page)).toHaveText(["CALLED: over time, by week"]);
  await press(page, page.getByRole("button", { name: "Tidy", exact: true }));
  await expect(page.getByText("The blocks are laid out again.")).toBeVisible();
  await press(page, page.getByRole("button", { name: "Publish this version" }));
  await expect(page.getByText("This version is published and frozen. Reports viewers can read it in Reports, Published.")).toBeVisible();

  // Done, back to the list: the report is there, published.
  await press(page, page.getByRole("link", { name: "Back to the case's reports" }));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports built in this case");
  await expect(page.getByRole("link", { name: "Weekend calls", exact: true })).toBeVisible();
}

/** An existing report opened by Edit from the list, its title changed, then Done to read it. */
async function editFromTheList(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${REPORT_CANVAS_PAGE}`);
  await press(page, page.getByRole("link", { name: "Edit Calls around the throw-overs" }));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Calls around the throw-overs");
  await tabTo(page, page.locator("#title"));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Calls around the March throw-overs");
  await press(page, page.getByRole("button", { name: "Change the title" }));
  await expect(page.getByText("The title is changed.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Calls around the March throw-overs");
  await press(page, page.getByRole("link", { name: "Done", exact: true }));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Calls around the March throw-overs");
  await expect(page.getByRole("button", { name: "Tidy", exact: true })).toHaveCount(0);
}

test.describe("the report canvas with scripts", () => {
  test("RCK1: a report started, two blocks added, one moved up and down, one removed, tidied and published, by keyboard alone", async ({ page }) => {
    await withReportCanvas(assets, (base) => startToPublish(page, base));
  });
  test("RCK2: a report opened by Edit from the list and its title changed, by keyboard alone", async ({ page }) => {
    await withReportCanvas(assets, (base) => editFromTheList(page, base));
  });
});

test.describe("the report canvas with scripts off", () => {
  test.use({ javaScriptEnabled: false });
  test("RCK3: with scripts off, the same start-to-publish walk by keyboard", async ({ page }) => {
    await withReportCanvas(assets, (base) => startToPublish(page, base));
  });
  test("RCK4: with scripts off, Edit from the list and the title changed by keyboard", async ({ page }) => {
    await withReportCanvas(assets, (base) => editFromTheList(page, base));
  });
});
