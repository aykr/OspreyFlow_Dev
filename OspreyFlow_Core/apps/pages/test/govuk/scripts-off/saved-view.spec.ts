// The saved view page with scripts switched off (slice GG2b; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13; scenario GV2): the two
// tables are the whole view, the canvas region stays hidden, the details element is open, and the stops are the skip link, the sign-out,
// the summary and the ways back. A canvas is never the only carrier. `../keyboard/saved-view.spec.ts` is the walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { FORTY_PATH, SMALL_PATH, TABLES_TAB_ORDER, openView, stops, withSavedView } from "../savedViewServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the saved view page with scripts switched off", () => {
  test("GO1: two tables in the route's order, a link's ends named from the route's own items; no canvas; the stops in order", async ({ page }) => {
    await withSavedView(assets, async ({ base, calls }) => {
      await openView(page, base, SMALL_PATH);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("The quay line");
      // The Matrix (GG2d), sorted by name and by link, A to Z, each link's ends named from the route's own items.
      await expect(page.locator("#matrix-entities tbody th")).toHaveText(["Hale, Rowan", "Lone caller", "Morning Star", "Night crew", "North quay", "White van"]);
      const links = page.locator("#matrix-links");
      await expect(links.locator("tbody th")).toHaveText(["Moored at", "Owns", "Seen at", "Used by"]);
      await expect(links.locator("tbody tr").nth(1).locator("td")).toHaveText(["Hale, Rowan", "Morning Star", "OFFICIAL", "Recorded"]);
      await expect(page.locator("#matrix-entities")).not.toHaveAttribute("role", "grid");
      await expect(page.getByRole("application")).toHaveCount(0);
      await expect(page.locator("#saved-view-graph")).toBeHidden();
      expect(await stops(page, TABLES_TAB_ORDER.length)).toEqual({ names: TABLES_TAB_ORDER, thenLeaves: true });
      // The page's own read alone: no script asked the forwarder for anything.
      expect(calls()).toHaveLength(1);
    });
  });

  test("GO2: forty items and sixty links are all in the tables, with the sentence saying so", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await openView(page, base, FORTY_PATH);
      await expect(page.locator("#matrix-entities tbody th")).toHaveCount(40);
      await expect(page.locator("#matrix-links tbody th")).toHaveCount(60);
      await expect(page.locator("#matrix-entities caption")).toContainText("Rows 1 to 40 of 40.");
      await expect(page.locator("#matrix-links caption")).toContainText("Rows 1 to 60 of 60.");
      await expect(page.getByRole("link", { name: "Back to this case" })).toHaveAttribute("href", "/cases/graph?case=k-harbour"); // the R54 fixes' review, N3
    });
  });
});
