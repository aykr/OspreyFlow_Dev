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
      conduit.misses.splice(0); // Home's reads, where signing in lands (its case card's queue and counts), are not this page's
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
      conduit.misses.splice(0); // Home's reads, where signing in lands (its case card's queue and counts), are not this page's
      await page.goto(`${s.base}${PAGE}&trend=trend-ferry`);
      await page.getByRole("link", { name: /^Delete/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Dossiers that cite it keep their copy.")).toBeVisible();
      await page.getByRole("button", { name: "Yes, delete it" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("The trend is deleted.")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    });
  });

  test("TK3: a dossier chosen with Space, Against chosen, and Enter on Cite in the dossier cites the trend and opens the dossier (FC7)", async ({ page }) => {
    await withService("trend-citer", async (s, conduit) => {
      await page.goto(`${s.base}/session/sign-in`);
      conduit.misses.splice(0); // Home's reads, where signing in lands (its case card's queue and counts), are not this page's
      await page.goto(`${s.base}${PAGE}&trend=trend-ferry`);
      await page.getByLabel("Ferries carry the parcels").focus();
      await page.keyboard.press("Space");
      await page.getByLabel("Against the hypothesis").focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Cite in the dossier" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/dossiers\?case=case-estuary&dossier=dossier-harbour$/);
      // The dossier's own page reads the dossier routes, whose answers are not in this golden set; this set answers the trends routes.
      expect(conduit.misses.filter((m) => !m.url.includes("/dossiers/dossier-harbour") && !m.url.endsWith("/purpose") && !m.url.endsWith("/case-estuary")).map((m) => `${m.method} ${m.url}`)).toEqual([]);
      expect(conduit.calls.some((c) => c.method === "POST" && c.url.endsWith("/dossiers/dossier-harbour/results"))).toBe(true);
    });
  });
});

test.describe("a trend built with scripts (GR4d2)", () => {
  test("TK4: the title typed, Events and two event types chosen by keyboard, and Enter on Next shows what every chosen type declares", async ({ page }) => {
    await withService("trend-builder", async (s, conduit) => {
      await page.goto(`${s.base}/session/sign-in`);
      conduit.misses.splice(0); // Home's reads, where signing in lands (its case card's queue and counts), are not this page's
      await page.goto(`${s.base}${PAGE}`);
      await page.getByRole("link", { name: "New trend" }).focus();
      await page.keyboard.press("Enter");
      await page.getByLabel("Title").focus();
      await page.keyboard.type("Meetings and calls");
      for (const label of ["Events", "Met", "Called"]) {
        await page.getByLabel(label, { exact: true }).focus();
        await page.keyboard.press("Space");
      }
      await page.getByRole("button", { name: "Next" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "How to count it" })).toBeVisible();
      await expect(page.getByLabel("duration", { exact: true })).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    });
  });

  test("TK5: split by event type chosen with Space, and Enter on Preview draws the figures", async ({ page }) => {
    await withService("trend-builder", async (s, conduit) => {
      await page.goto(`${s.base}/session/sign-in`);
      conduit.misses.splice(0); // Home's reads, where signing in lands (its case card's queue and counts), are not this page's
      await page.goto(`${s.base}${PAGE}&new=1&next=1&title=Meetings+and+calls&source=events&types=MET&types=CALLED&weeks=8`);
      await page.getByLabel("Event type", { exact: true }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Preview" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("table")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    });
  });

  test("TK6: Enter on Save trend saves it and opens it", async ({ page }) => {
    await withService("trend-saver", async (s, conduit) => {
      await page.goto(`${s.base}/session/sign-in`);
      conduit.misses.splice(0); // Home's reads, where signing in lands (its case card's queue and counts), are not this page's
      await page.goto(`${s.base}${PAGE}&new=1&next=1&title=Meetings+by+week&source=events&types=MET&weeks=8`);
      await page.getByRole("button", { name: "Save trend" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Meetings by week");
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    });
  });
});
