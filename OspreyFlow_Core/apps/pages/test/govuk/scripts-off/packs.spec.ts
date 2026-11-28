// The GOV.UK tree's Packs page with scripts switched off (slice GR5a1; ADR-152 decision 6 and invariant I4; scenario PK16): the list,
// a pack read by its link, and Create pack, each by forms and links alone. `../keyboard/packs.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withPackGoldens } from "../packTrendsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("packs with scripts switched off", () => {
  test("PKO1: a pack is read by its link and Create pack makes one, with no script", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/packs?case=case-estuary`);
      await expect(page.getByRole("table", { name: "The packs of this case, in the order they were made" }).getByRole("row")).toHaveCount(3);
      await page.getByRole("link", { name: "Quayside review" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Suggested", { exact: true })).toHaveCount(1);
      await page.goto(`${base}/packs?case=case-estuary`);
      await page.getByLabel("Title").fill("Harbour review");
      await page.getByRole("button", { name: "Create pack" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour review");
    });
  });

  // Adding an item (slice GR5a2; scenario PK31): with no script, the page adds each kind by its two forms alone.
  test("PKO2: adds each kind by forms alone", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      for (const [pack, kind, choice, added] of [
        ["pack-add-trend", "Trend", "Ferry crossings", "Ferry crossings"],
        ["pack-add-assessment", "Assessment", "The ferry company pays the harbour master.", "The ferry company pays the harbour master."],
        ["pack-add-alert", "Alert", "Estuary Ferries Ltd paid three accounts in one day.", "Estuary Ferries Ltd paid three accounts in one day."],
        ["pack-add-note", "Note", "OFFICIAL", "Checked with the harbour office."],
      ] as const) {
        await page.goto(`${base}/packs?case=case-estuary&pack=${pack}`);
        await page.getByRole("radio", { name: kind }).check();
        await page.getByRole("button", { name: "Continue" }).click();
        if (kind === "Note") await page.getByLabel("The note").fill("Checked with the harbour office.");
        await page.getByRole("radio", { name: choice, exact: true }).check();
        await page.getByRole("button", { name: "Add item" }).click();
        await expect(page.getByText(`Added to the pack: ${added}`)).toHaveCount(1);
      }
    });
  });
});
