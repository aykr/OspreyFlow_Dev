// Reports › Reports, the report canvas, with scripts switched off (FS6, FC12; R99: every drag of the prototype is a button; `CLAUDE.md`
// rule 13; ADR-152 decision 6 and invariant I4): the list, a report started, two blocks added, one moved up and down again, one removed,
// the blocks tidied and the version published, each by its own form and a 303 back, followed by links alone. The keyboard walk is
// `../keyboard/report-canvas.spec.ts`.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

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
test.use({ javaScriptEnabled: false });

const send = async (page: Page, button: string): Promise<void> => page.getByRole("button", { name: button, exact: true }).press("Enter");

test.describe("the report canvas with scripts switched off", () => {
  test("RCO1: a report started, blocks added, moved, removed, tidied and published, each by its form alone", async ({ page }) => {
    await withReportCanvas(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${REPORT_CANVAS_PAGE}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports built in this case");
      await expect(page.getByRole("link", { name: "Calls around the throw-overs", exact: true })).toHaveAttribute("href", `${REPORT_CANVAS_PAGE}&report=r-calls`);
      await page.getByRole("link", { name: "Start a report" }).or(page.getByRole("button", { name: "Start a report" })).first().press("Enter");
      await page.getByLabel("Report title").fill("Weekend calls");
      await send(page, "Start the report");
      await expect(page.getByText("The report is started.")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Weekend calls");

      const blocks = page.locator("main section.report-block h2");
      await page.getByLabel("The kind, by its name").fill("CALLED");
      await send(page, "Add the block");
      await expect(page.getByText("The block is on the report.")).toBeVisible();
      await page.getByLabel("The kind, by its name").fill("CALLED");
      await page.locator('input[name="view"][value="over_time"]').check();
      await send(page, "Add the block");
      await expect(blocks).toHaveText(["CALLED: a count", "CALLED: over time, by week"]);

      await send(page, "Move CALLED: over time, by week up");
      await expect(page.getByText("The block is moved.")).toBeVisible();
      await expect(blocks).toHaveText(["CALLED: over time, by week", "CALLED: a count"]);
      await send(page, "Move CALLED: over time, by week down");
      await expect(blocks).toHaveText(["CALLED: a count", "CALLED: over time, by week"]);
      await send(page, "Remove CALLED: a count");
      await expect(page.getByText("The block is removed.")).toBeVisible();
      await expect(blocks).toHaveText(["CALLED: over time, by week"]);
      await send(page, "Tidy");
      await expect(page.getByText("The blocks are laid out again.")).toBeVisible();
      await send(page, "Publish this version");
      await expect(page.getByText("This version is published and frozen. Reports viewers can read it in Reports, Published.")).toBeVisible();
      await expect(page.getByText(/^Version \d+ · Marking OFFICIAL · Published$/)).toBeVisible();
    });
  });

  test("RCO2: a Viewer of the case reads a report by its link, with no form", async ({ page }) => {
    await withReportCanvas(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${REPORT_CANVAS_PAGE}`);
      await expect(page.getByRole("link", { name: /^Edit/ })).toHaveCount(0);
      await page.getByRole("link", { name: "View Calls around the throw-overs" }).press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Calls around the throw-overs");
      await expect(page.locator('main form[action*="/reports/canvas"]')).toHaveCount(0);
    }, "olu");
  });
});
