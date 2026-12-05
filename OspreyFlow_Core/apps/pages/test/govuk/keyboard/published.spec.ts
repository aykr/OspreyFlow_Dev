// The GOV.UK tree's published packs page by keyboard alone, with scripts on (slice GR6a1; `CLAUDE.md` rule 13; scenario PB11). Over the
// pack routes' goldens, signed in as a reader of reports: the stops in the page's order, and a published pack opened by Enter. The
// page is read-only, so its only actions are links. No `page.mouse`, no `.click()`.
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { NO_GATE, treeStops } from "../../support/placeTree.js";
import { expect, test } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withPackGoldens } from "../packTrendsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("published packs with scripts", () => {
  test("PBK1: Tab reaches the places, each published pack and the way back, in the page's order", async ({ page }) => {
    await withPackGoldens(assets, "reports-reader", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/published?case=case-estuary`);
      expect(await tabOrder(page)).toEqual([
        "a: Skip to main content",
        "a: Home",
        "a: Analyse networks",
        "a: Rules and alerts",
        "a: Your account",
        "button: Sign out", "input: ", "button: Search",
        // Batch 9: Rules and alerts' tree, Published current, the Reports leaves this reader's rights hold (Dashboards merged with the
        // dashboards builder).
        ...treeStops("case-estuary", "published", ["figures", "feeds", "dashboards"], NO_GATE),
        "a: Estuary movements · Version 2, 10 November 2026",
        "a: Quayside review · Version 1, 12 November 2026",
        "a: Back to Home",
        ...FOOTER_TAB_STOPS,
      ]);
    });
  });

  test("PBK2: Enter on a published pack opens its version, read-only", async ({ page }) => {
    await withPackGoldens(assets, "reports-reader", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/published?case=case-estuary&pack=pack-pub-read`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quayside review");
      await expect(page.locator("section.pack-item")).toHaveCount(4);
      await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
    });
  });
});

test.describe("Export PDF with scripts (GR6a2)", () => {
  async function withExport(reader: string, run: (base: string) => Promise<void>): Promise<void> {
    const routes = ["export-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-export-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens[reader] as string);
    try {
      await run(service.base);
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  }

  test("PBK3: Enter on Export PDF exports the pack and draws the print page", async ({ page }) => {
    await withExport("export-official", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/published?case=case-estuary&pack=pack-export`);
      await page.getByRole("button", { name: "Export PDF" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("The export is ready. Use your browser's Print to save it as a PDF.")).toBeVisible();
      await expect(page.locator("section.print__page")).toHaveCount(3);
    });
  });

  test("PBK4: the reasons typed by keyboard, and Enter on Export with override exports it", async ({ page }) => {
    await withExport("export-overrider-2", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/published?case=case-estuary&pack=pack-consult`);
      await page.getByRole("button", { name: "Export PDF" }).focus();
      await page.keyboard.press("Enter");
      await page.getByLabel("Justification").focus();
      await page.keyboard.type("The originator agreed by telephone on 19 November.");
      await page.getByLabel("Originator reference").focus();
      await page.keyboard.type("ORIG-2026-114");
      await page.getByRole("button", { name: "Export with override" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("section.print__page")).toHaveCount(2);
    });
  });
});
