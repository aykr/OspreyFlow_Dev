// The GOV.UK Home by keyboard alone, with scripts on (slice HM1, its cards since ruling R18; `CLAUDE.md` rule 13; scenario HO9): each
// card's way in is a link, reached by focus and opened by Enter, and each recent case's link opens its page. R18's cards add two ways
// out of Analyse networks' card, after its heading's link and in that order: "Continue:" naming the reader's last case, which Enter
// opens, and the user guide's link. The guide is a file the Conduit serves (`/v1/guides/user`) and this fixture does not, so HK2
// proves it a stop with its address and does not follow it. No `page.mouse`, no `.click()`. The service is started in the case for
// the `govuk` tree against the cases fixture Conduit, which answers the person's rights and cases.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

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

/** Analyse networks' card: a section named by its heading (the pack's `tiles`). */
const glassCard = (page: Page) => page.getByRole("main").getByRole("region", { name: "Analyse networks" });

test.describe("the GOV.UK Home with scripts", () => {
  test("HK1: Enter on Analyse networks' card opens the cases list; Enter on a recent case opens its page", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
      const card = glassCard(page).getByRole("heading", { level: 2, name: "Analyse networks" }).getByRole("link");
      await card.focus();
      await expect(card).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
      await openCases(page, base, "/");
      const recent = page.getByRole("table").getByRole("link").first();
      await recent.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=`)); // Opening a case opens its graph (R54).
    });
  });

  test("HK2: after a case is opened, Tab from the card's heading reaches Continue: with its name, then the guide; Enter on Continue: opens the case", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/");
      // No case opened yet in this session: the card offers no Continue:.
      await expect(glassCard(page).getByText("Continue:")).toHaveCount(0);
      const recent = page.getByRole("table").getByRole("link").first();
      const name = (await recent.textContent())?.trim() ?? "";
      expect(name).not.toBe("");
      await recent.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=`)); // Opening a case opens its graph (R54).
      const opened = page.url();
      // Home again in the same session (not signed in afresh): the session keeps the last case.
      await page.goto(base + "/");
      const heading = glassCard(page).getByRole("heading", { level: 2, name: "Analyse networks" }).getByRole("link");
      await heading.focus();
      await page.keyboard.press("Tab");
      const resume = glassCard(page).getByRole("link", { name, exact: true });
      await expect(resume).toBeFocused();
      await expect(glassCard(page).locator('[data-part="line"]').filter({ hasText: "Continue:" })).toHaveText(`Continue: ${name}`);
      await page.keyboard.press("Tab");
      const guide = glassCard(page).getByRole("link", { name: "Read the user guide (PDF)" });
      await expect(guide).toBeFocused();
      await expect(guide).toHaveAttribute("href", "/v1/guides/user");
      await page.keyboard.press("Shift+Tab");
      await expect(resume).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(opened);
    });
  });
});
