// Trends on the GOV.UK tree by keyboard alone, with scripts on (slice GR4d1; `CLAUDE.md` rule 13; ADR-139; scenario TB15): each action of
// the page reached and done by keyboard, a case per action, over the golden Conduit of the real trends routes. No `page.mouse`, no `.click()`.
// TB16 (the page test) holds the same actions with no script: every one is a link or a plain form.
import { expect, test } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
import type { GoldenConduit } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets, Govuk } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const ROUTES = ["trend-routes"];
const PAGE = "/reports/trends?case=case-estuary";

async function withService(reader: string, run: (service: Govuk, conduit: GoldenConduit) => Promise<void>): Promise<void> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(goldenReaders(ROUTES).map((r, n) => [r, `tok-trends-${n}-${r}`])));
  const service = await startQueueService(assets, conduit.url, conduit.tokens[reader] as string);
  try {
    await run(service, conduit);
  } finally {
    await service.stop();
    await conduit.stop();
  }
}

test.describe("Trends with scripts", () => {
  test("TK1: Enter on a saved trend's link opens its figures, the chart and the table", async ({ page }) => {
    await withService("trend-official", async (s, conduit) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PAGE}`);
      await page.getByRole("link", { name: "Ferry crossings" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ferry crossings");
      await expect(page.getByRole("table")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    });
  });

  test("TK2: Enter on Delete asks first, and Enter on the answer deletes it and says so", async ({ page }) => {
    await withService("trend-deleter", async (s, conduit) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PAGE}&trend=trend-ferry`);
      await page.getByRole("link", { name: /^Delete/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Packs that hold it keep the figures they were given.")).toBeVisible();
      await page.getByRole("button", { name: "Yes, delete it" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("The trend is deleted.")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    });
  });

  test("TK3: a pack chosen with Space, and Enter on Add to pack adds the trend and opens the pack", async ({ page }) => {
    await withService("trend-adder", async (s, conduit) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PAGE}&trend=trend-ferry`);
      await page.getByLabel("Harbour review").focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Add to pack" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/packs\?case=case-estuary&pack=pack-trends-target$/);
      // The pack's own page reads the pack routes, whose goldens are the Packs page's own; this golden set answers the trends routes.
      expect(conduit.misses.filter((m) => !m.url.includes("/packs/pack-trends-target")).map((m) => `${m.method} ${m.url}`)).toEqual([]);
      expect(conduit.calls.some((c) => c.method === "POST" && c.url.endsWith("/packs/pack-trends-target/items"))).toBe(true);
    });
  });
});
