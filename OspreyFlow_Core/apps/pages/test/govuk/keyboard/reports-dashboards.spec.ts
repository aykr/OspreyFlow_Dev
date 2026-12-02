// The GOV.UK tree's Dashboards page by keyboard, scripts on (0.7.5 batch 4; ADR-111 Amendments 3 and 4; `CLAUDE.md` rule 13): the list's
// stops in order, a dashboard opened by Enter, and the page's script drawing it in a frame from the one address the page's policy allows,
// with the pass the Conduit gave sent to the frame and nowhere else. The dashboards' address is answered in the browser by a stand-in
// page (`../dashboardsServer.ts`), so a frame refused by the page's policy would never reach it. `../scripts-off/reports-dashboards.spec.ts`
// is the same page with scripts off.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { DASHBOARDS_CASE, DASHBOARDS_ORIGIN, DASHBOARD_ID, LIST_TAB_ORDER, PASS, STAND_IN, withDashboards } from "../dashboardsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the dashboards page by keyboard", () => {
  test("DK1: the list's stops come in order, and Enter on a dashboard opens it, drawn by the script in a frame from the allowed address", async ({ page, context }) => {
    const framed: { url: string; referer: string | undefined }[] = [];
    await context.route(`${DASHBOARDS_ORIGIN}/**`, async (route) => {
      framed.push({ url: route.request().url(), referer: route.request().headers()["referer"] });
      await route.fulfill({ status: 200, contentType: "text/html", body: STAND_IN });
    });
    const refused: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
    });
    await withDashboards(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/dashboards?case=${DASHBOARDS_CASE}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dashboards");
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);

      await page.getByRole("link", { name: "Harbour weekly figures" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour weekly figures");
      await expect(page.getByRole("status")).toHaveText("The dashboard is drawn below.");
      // The sentence for a browser not running scripts is gone; the link to the figures stays.
      await expect(page.getByText("This dashboard is drawn by a script")).toBeHidden();
      await expect(page.getByRole("link", { name: "See this case's figures, drawn without a script" })).toBeVisible();

      const frame = page.locator("#dashboard-mount iframe");
      await expect(frame).toHaveAttribute("title", "Dashboard: Harbour weekly figures");
      expect(await frame.getAttribute("src")).toMatch(new RegExp(`^${DASHBOARDS_ORIGIN.replace(/\./g, "\\.")}/embedded/${DASHBOARD_ID}\\?`));
      // The frame was allowed by the page's policy and reached; its request carried the page's origin alone.
      expect(framed.map((f) => f.url.split("?")[0])).toEqual([`${DASHBOARDS_ORIGIN}/embedded/${DASHBOARD_ID}`]);
      expect(framed[0]?.referer).toBe(`${base}/`);
      // The SDK sent the Conduit's pass to the frame, and nothing on the page holds it.
      await expect(page.frameLocator("#dashboard-mount iframe").locator("#said")).toContainText(PASS);
      expect(await page.content()).not.toContain(PASS);
      expect(refused).toEqual([]);
    });
  });
});
