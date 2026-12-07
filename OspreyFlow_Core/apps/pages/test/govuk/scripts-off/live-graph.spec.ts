// The live graph page with scripts switched off (slice GG2e1; ADR-152 decision 6 and invariant I4; scenario GW8): the sentence that the
// live graph needs scripts, and a link to the case's map, which lists every item on its graph by name (R68; FC1, the owner's R96 and the
// conductor's ruling C-0154 Q1: a case has no saved views). No stream is opened, and no canvas is shown. `../live-graph.spec.ts` is the
// page with scripts on.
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

test("GL1: the sentence and its link to the case's map; no canvas and no stream; no saved view", async ({ page }) => {
  await withLive(assets, async ({ base, streams }) => {
    await openLive(page, base);
    await expect(page.getByRole("heading", { level: 2, name: "Live graph: Harbour watch", exact: true })).toBeVisible();
    await expect(page.getByText("The live graph needs scripts switched on.")).toBeVisible();
    await expect(page.locator("#live-graph-scripts-off").getByRole("link", { name: "the case's map" })).toHaveAttribute("href", "/cases/map?case=k-harbour&graph=now");
    await expect(page.getByRole("link", { name: "Quay sketch" })).toHaveCount(0);
    await expect(page.getByRole("application")).toHaveCount(0);
    await expect(page.locator("#live-graph")).toBeHidden();
    expect(streams).toHaveLength(0);
  });
});

// FC1 (R96, C-0154 Q1): with no script the sentence points at the case's map, which lists every item on the graph by name; no saved view.
test("GL2: with no script, the sentence links to the case's map; no saved view is named", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      const said = page.locator("#live-graph-scripts-off");
      await expect(said).toContainText("Without scripts, the case's map lists every item on its graph by name.");
      await expect(said.getByRole("link", { name: "the case's map" })).toHaveAttribute("href", /^\/cases\/map\?case=[^&]+&graph=now$/);
      await expect(page.getByText(/saved view/i)).toHaveCount(0);
    },
  );
});
