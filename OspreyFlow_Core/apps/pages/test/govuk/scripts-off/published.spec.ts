// Reports › Published with scripts switched off (FC12; R98, R100, R124; ADR-152 decision 6 and invariant I4): the list and a
// publication whole, followed by links alone, and a withdrawal sent by its form alone. `../keyboard/published.spec.ts` is the same walk
// by keyboard with scripts on. Report packs are gone (R124); a published report is listed beside the dossiers (Amendment 7
// decision 5), over `publishedConduit.ts`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CASE, publishedWorld } from "../dossiersConduit.js";
import { withPublished } from "../dossiersServer.js";
import { reportPublished } from "../publishedConduit.js";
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

const LIST = `/reports/published?case=${CASE}`;

/** Tab, from wherever the focus is, until the target holds it: by the keyboard alone (a page with no script still takes the keyboard). */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

test.describe("Reports › Published with scripts switched off", () => {
  test("PUO1: the list and a publication are whole, and a withdrawal is sent by its form alone", async ({ page }) => {
    await withPublished(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Published");
      await expect(page.getByRole("link", { name: "Callum Vance throws the packages himself", exact: true })).toHaveAttribute("href", `${LIST}&dossier=d-callum`);
      await page.goto(`${base}${LIST}&dossier=d-callum`);
      await expect(page.getByText("The phone places him elsewhere on two of the nights.")).toBeVisible();
      await page.goto(`${base}${LIST}&dossier=d-callum&withdraw=2`);
      await page.getByLabel("Why is it being withdrawn?").fill("Superseded by the March review.");
      await page.getByRole("button", { name: "Withdraw from Published" }).press("Enter");
      await expect(page.getByText("Withdrawn. Reports viewers no longer see it; the case record keeps it.")).toBeVisible();
      await expect(page.getByText("No dossier has been published in this case yet.")).toBeVisible();
    }, "alex", publishedWorld());
  });

  test("PUO2: a published report is whole by its link, and withdrawn by its form alone", async ({ page }) => {
    await withPublished(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await expect(page.getByRole("link", { name: "Calls around the throw-overs", exact: true })).toHaveAttribute("href", `${LIST}&report=r-calls`);
      await page.goto(`${base}${LIST}&report=r-calls`);
      await expect(page.getByText("Report · Version 2 · Published, so frozen")).toBeVisible();
      await expect(page.getByRole("main").locator("section.report-block h2")).toHaveText(["CALLED: a count", "CALLED: over time, by week"]);
      // The withdrawal is reached from the list by keyboard, as a person with no script reaches it: Tab to the link and Enter, the reason
      // typed, Tab to the button and Enter (rule 13; PUK3 is the same walk with scripts on).
      await page.goto(`${base}${LIST}`);
      await tabTo(page, page.getByRole("link", { name: "Withdraw Calls around the throw-overs" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Withdraw version 2 of “Calls around the throw-overs” from Published");
      await tabTo(page, page.getByLabel("Why is it being withdrawn?"));
      await page.keyboard.type("The weeks were counted again.");
      await tabTo(page, page.getByRole("button", { name: "Withdraw from Published" }));
      await page.keyboard.press("Enter");
      await expect(page.getByText("Withdrawn. Reports viewers no longer see it; the case record keeps it.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Calls around the throw-overs", exact: true })).toHaveCount(0);
    }, "alex", publishedWorld(), reportPublished());
  });
});
