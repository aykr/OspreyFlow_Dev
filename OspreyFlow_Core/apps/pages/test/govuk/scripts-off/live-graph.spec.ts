// The live graph page with scripts switched off (slice GG2e1; ADR-152 decision 6 and invariant I4; scenario GW8): the sentence that the
// live graph needs scripts, and the case's saved views as links to their own pages, each of which draws its view as tables. No stream is
// opened, and no canvas is shown. `../live-graph.spec.ts` is the page with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openLive, withLive } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test("GL1: the sentence and the saved views as links; no canvas and no stream; a view's link opens its own page", async ({ page }) => {
  await withLive(assets, async ({ base, streams }) => {
    await openLive(page, base);
    await expect(page.getByRole("heading", { level: 2, name: "Live graph: Harbour watch", exact: true })).toBeVisible();
    await expect(page.getByText("The live graph needs scripts switched on.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Quay sketch" })).toHaveAttribute("href", "/cases/views?case=k-harbour&view=k-quay");
    await expect(page.getByRole("application")).toHaveCount(0);
    await expect(page.locator("#live-graph")).toBeHidden();
    expect(streams).toHaveLength(0);
  });
});

test("GL2: a case with no saved views says so", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.getByText("This case has no saved views.")).toBeVisible();
    },
    { views: [] },
  );
});
