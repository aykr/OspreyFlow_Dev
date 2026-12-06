// Reports › Published with scripts switched off (FC12; R98, R100, R124; ADR-152 decision 6 and invariant I4): the list and a
// publication whole, followed by links alone, and a withdrawal sent by its form alone. `../keyboard/published.spec.ts` is the same walk
// by keyboard with scripts on. Report packs are gone (R124).
import { expect, test } from "@playwright/test";

import { CASE, publishedWorld } from "../dossiersConduit.js";
import { withDossiers } from "../dossiersServer.js";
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

test.describe("Reports › Published with scripts switched off", () => {
  test("PBO1: the list and a publication are whole, and a withdrawal is sent by its form alone", async ({ page }) => {
    await withDossiers(assets, async (base) => {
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
});
