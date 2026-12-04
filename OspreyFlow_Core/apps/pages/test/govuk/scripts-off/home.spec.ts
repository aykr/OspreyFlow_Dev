// The GOV.UK Home with scripts switched off (slice HM1, its cards since ruling R18; ADR-152 decision 6 and invariant I4; scenario HO9):
// the same page, and its cards' links still open their places by Enter, because the page needs no script; so does R18's "Continue:",
// which names the case the reader last opened.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openCases, withCases } from "../casesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the GOV.UK Home with scripts switched off", () => {
  test("HO1-off: Analyse networks' card opens the cases list by Enter, with no script", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/");
      const card = page.getByRole("main").getByRole("heading", { level: 2, name: "Analyse networks" }).getByRole("link");
      await card.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
    });
  });

  test("HO2-off: after a case is opened, Continue: names it on the card and opens it by Enter, with no script", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/");
      const recent = page.getByRole("table").getByRole("link").first();
      const name = (await recent.textContent())?.trim() ?? "";
      expect(name).not.toBe("");
      await recent.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=`)); // Opening a case opens its graph (R54).
      const opened = page.url();
      // Home again in the same session (not signed in afresh): the session keeps the last case.
      await page.goto(base + "/");
      const card = page.getByRole("main").getByRole("region", { name: "Analyse networks" });
      const resume = card.getByRole("link", { name, exact: true });
      await expect(card.locator('[data-part="line"]').filter({ hasText: "Continue:" })).toHaveText(`Continue: ${name}`);
      await resume.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(opened);
    });
  });
});
