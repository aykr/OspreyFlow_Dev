// Reports › Published by keyboard alone, with scripts on (FC12; R98, R100, R124; `CLAUDE.md` rule 13). Over `publishedConduit.ts`
// (the dossiers' and the canvas's doubles), which refuses what the real routes refuse and keeps what a form saves: a published dossier
// opened by Enter and read frozen, with no form; and Withdraw, its reason typed and sent by Enter, after which the publication leaves
// the list; and the same two for a published report, listed beside the dossiers (Amendment 7 decision 5). Report packs are gone (R124),
// and with them this page's pack walks and Export PDF. No `page.mouse`, no `.click()`: Tab, typing and Enter only.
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

const LIST = `/reports/published?case=${CASE}`;

/** Tab, from wherever the focus is, until the target holds it: by the keyboard alone. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

test.describe("Reports › Published by keyboard", () => {
  test("PUK1: Enter on a published dossier opens it as published, frozen, with no form", async ({ page }) => {
    await withPublished(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Published");
      await expect(page.getByRole("link", { name: /^Withdraw/ })).toHaveCount(0);
      await press(page, page.getByRole("link", { name: "Callum Vance throws the packages himself", exact: true }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Callum Vance throws the packages himself");
      await expect(page.getByText("Dossier · Version 2 · Published, so frozen")).toBeVisible();
      await expect(page.getByRole("main").locator("form")).toHaveCount(0);
      await press(page, page.getByRole("link", { name: "Back to Published" }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Published");
    }, "reports", publishedWorld());
  });

  test("PUK2: Withdraw by keyboard: the reason typed, Enter sends it, and the publication leaves the list", async ({ page }) => {
    await withPublished(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await press(page, page.getByRole("link", { name: "Withdraw Callum Vance throws the packages himself" }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Withdraw version 2 of “Callum Vance throws the packages himself” from Published");
      await tabTo(page, page.getByLabel("Why is it being withdrawn?"));
      await page.keyboard.type("Superseded by the March review.");
      await press(page, page.getByRole("button", { name: "Withdraw from Published" }));
      await expect(page.getByText("Withdrawn. Reports viewers no longer see it; the case record keeps it.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Callum Vance throws the packages himself", exact: true })).toHaveCount(0);
    }, "alex", publishedWorld());
  });

  test("PUK3: a published report: Enter opens it frozen, with no form, for a Reports viewer; an editor withdraws it by keyboard", async ({ page }) => {
    await withPublished(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await press(page, page.getByRole("link", { name: "Calls around the throw-overs", exact: true }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Calls around the throw-overs");
      await expect(page.getByText("Report · Version 2 · Published, so frozen")).toBeVisible();
      await expect(page.getByRole("main").locator("section.report-block h2")).toHaveText(["CALLED: a count", "CALLED: over time, by week"]);
      await expect(page.getByRole("main").locator("form")).toHaveCount(0);
      await press(page, page.getByRole("link", { name: "Back to Published" }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Published");
    }, "reports", publishedWorld(), reportPublished());
    await withPublished(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await press(page, page.getByRole("link", { name: "Withdraw Calls around the throw-overs" }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Withdraw version 2 of “Calls around the throw-overs” from Published");
      await tabTo(page, page.getByLabel("Why is it being withdrawn?"));
      await page.keyboard.type("The weeks were counted again.");
      await press(page, page.getByRole("button", { name: "Withdraw from Published" }));
      await expect(page.getByText("Withdrawn. Reports viewers no longer see it; the case record keeps it.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Calls around the throw-overs", exact: true })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Callum Vance throws the packages himself", exact: true })).toHaveCount(1);
    }, "alex", publishedWorld(), reportPublished());
  });

  test("PUK4: the Reports tab, among the Reports places, is reached by Tab and Enter from Published and opens the case's reports (FC12)", async ({ page }) => {
    await withPublished(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      const places = page.getByRole("navigation", { name: "Reports" });
      await expect(places.getByRole("link", { name: "Reports", exact: true })).toHaveAttribute("href", `/reports/canvas?case=${CASE}`);
      await press(page, places.getByRole("link", { name: "Reports", exact: true }));
      await expect(page).toHaveURL(`${base}/reports/canvas?case=${CASE}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports built in this case");
      // On its own page the tab is the current one, said and not linked; Published is a link back.
      await expect(places.getByRole("link", { name: "Reports", exact: true })).toHaveCount(0);
      await press(page, places.getByRole("link", { name: "Published", exact: true }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Published");
    }, "alex", publishedWorld(), reportPublished());
  });

  test("PUK5: Edit the draft, from a published report, reached by Tab and Enter, opens the report on the canvas to edit (R155, Published 2 (a))", async ({ page }) => {
    await withPublished(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await press(page, page.getByRole("link", { name: "Calls around the throw-overs", exact: true }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Calls around the throw-overs");
      await press(page, page.getByRole("link", { name: "Edit the draft Calls around the throw-overs" }));
      await expect(page).toHaveURL(`${base}/reports/canvas?case=${CASE}&report=r-calls&edit=1`);
    }, "alex", publishedWorld(), reportPublished());
  });
});
