// The saved view page in a browser, scripts on (slice GG2b; scenario GV1 and GV8): the graph module the production build writes, loaded by
// the page, reads the view through the `/v1` forwarder, draws it and marks itself ready, with the tables kept below in a closed details
// element; and when its own read fails it keeps the tables and says why, never a blank canvas. The service is started in the case for the
// `govuk` tree against a fixture Conduit that refuses what the real route refuses (`savedViewServer.ts`).
//
// The readiness mark is shown to be one that can fail before it is believed (rule 15): a selector for a value the module never sets is
// never matched, on the same page where the real one is.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { FORTY_PATH, READY, SMALL_PATH, openView, withSavedView } from "./savedViewServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const NEVER = '#graph[data-graph-state="never-matches"]';

test.describe("the saved view page with scripts", () => {
  test("GV1: the module draws the 40 items and 60 links and marks itself ready; the tables below hold the same 40 and 60", async ({ page }) => {
    await withSavedView(assets, async ({ base, calls }) => {
      await openView(page, base, FORTY_PATH);
      await expect(page.locator(READY)).toHaveCount(1);
      // The planted readiness selector: a value never set is never matched, on the page where the real mark is.
      await expect(page.locator(NEVER)).toHaveCount(0);
      const canvas = page.getByRole("application", { name: "The saved view as a graph" });
      await expect(canvas).toBeVisible();
      await expect(canvas).toHaveAttribute("data-drawn-items", "40");
      await expect(canvas).toHaveAttribute("data-drawn-links", "60");
      await expect(page.locator("#saved-view-tables")).not.toHaveAttribute("open", /.*/);
      await expect(page.locator("#saved-view-tables tbody").first().locator("tr")).toHaveCount(40);
      await expect(page.locator("#saved-view-tables tbody").nth(1).locator("tr")).toHaveCount(60);
      // One read for the server's tables, one for the module, through the forwarder, and nothing else.
      expect(calls().map((c) => `${c.method} ${c.url}`)).toEqual(["GET /v1/investigations/k-harbour/views/k-forty", "GET /v1/investigations/k-harbour/views/k-forty"]);
      // The details element opens again to show the tables.
      await page.locator("#saved-view-tables summary").click();
      await expect(page.getByRole("table", { name: "Items in this view" })).toBeVisible();
    });
  });

  for (const [label, how, words] of [
    ["a 500", "500", "The graph could not be drawn just now. The tables below show the same view."],
    ["no answer", "abort", "The graph could not be drawn just now. The tables below show the same view."],
    ["a body the reader cannot read", "garbled", "The graph could not be drawn just now. The tables below show the same view."],
    ["a 401", "401", "Your session has ended, so the graph could not be drawn. Sign in again to see it."],
  ] as const) {
    test(`GV8: the module's own read failing with ${label} keeps the tables and says so in place of the canvas`, async ({ page }) => {
      await withSavedView(assets, async ({ base }) => {
        await page.route("**/v1/investigations/**", async (route) => {
          if (how === "abort") return route.abort();
          if (how === "garbled") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ view: {}, nodes: [] }) });
          return route.fulfill({ status: Number(how), contentType: "application/json", body: JSON.stringify({ detail: "refused" }) });
        });
        await openView(page, base, SMALL_PATH);
        const status = page.locator("#saved-view-status");
        await expect(status).toContainText(words);
        await expect(status).toHaveAttribute("role", "alert");
        await expect(page.getByRole("application", { name: "The saved view as a graph" })).toBeHidden();
        await expect(page.locator(READY)).toHaveCount(0);
        await expect(page.locator("#saved-view-tables")).toHaveAttribute("open", "");
        await expect(page.getByRole("table", { name: "Items in this view" }).getByRole("rowheader")).toHaveText(["Hale, Rowan", "Morning Star", "North quay", "White van", "Night crew", "Lone caller"]);
      });
    });
  }
});
