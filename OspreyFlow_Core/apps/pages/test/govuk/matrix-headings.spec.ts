// F15 of the visual sweep of 9 December 2026 (the owner's R205, an exception to the freeze): at 390 the graph's matrix drew "Links in
// view" stacked a word to a line and cut at the edge of its region ("Lir / in / vie" on the sweep's `hmp_graph_390.png`). Six column
// headings in bold need more than a phone's width, so the table still scrolls sideways in its own region (`#live-matrix`, which scrolls);
// what is fixed is that each heading is drawn on one line, the region gives the table the fold's whole width (no second indent of its own
// at phone width), and scrolled to its end the region shows the last heading whole: no heading is lost.
// Measured as a deployment draws it (the pack's stylesheet joined in), on the table the module really draws: the live graph's test server
// (`liveGraphServer.ts`) streams a snapshot, and `live-graph.page.ts`'s `drawTable` draws `#live-matrix-entities` itself (review: the first
// version measured a hand-built copy with a copied list of headings, which could not notice `drawTable` changing them).
import { expect, test } from "@playwright/test";

import { READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const LINE = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("a", "Person", { family_name: "Hale", given_names: "Rowan" }), nodeOf("b", "Vessel", { name: "Morning Star" })],
  edges: [{ ...edgeOf("ab", "a", "b"), type: "OWNS" }],
};

test("MH1 (F15): at 390 each matrix column heading is on one line, the table has the fold's width, and scrolled to its end none is cut", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      await expect(page.locator(READY)).toHaveCount(1);
      // The module's own table, in its own fold, which is opened here as a reader opens it (it is drawn open; shut it first to prove the open).
      const fold = page.locator("#graph-below-matrix");
      if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator("summary").click();
      await expect(page.locator("#live-matrix-entities-grid")).toBeVisible();
      const found = await page.evaluate(() => {
        const box = document.getElementById("live-matrix-entities") as HTMLElement;
        const region = document.getElementById("live-matrix") as HTMLElement;
        const cells = Array.from(box.querySelectorAll<HTMLElement>("thead th"));
        const lines = (cell: HTMLElement): number => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
        };
        const stacked = cells.filter((c) => lines(c) > 1).map((c) => c.textContent);
        const scrolls = ["auto", "scroll"].includes(getComputedStyle(region).overflowX);
        // The fold's own text box is the width the region has to give: the region adds no second indent of its own.
        const fold = region.parentElement as HTMLElement;
        const ownIndent = Math.round(box.getBoundingClientRect().left - fold.getBoundingClientRect().left - parseFloat(getComputedStyle(fold).paddingLeft) - parseFloat(getComputedStyle(fold).borderLeftWidth));
        region.scrollLeft = region.scrollWidth;
        const last = cells[cells.length - 1] as HTMLElement;
        const edge = region.getBoundingClientRect();
        const lastWhole = last.getBoundingClientRect().right <= edge.right + 0.5 && last.getBoundingClientRect().left >= edge.left - 0.5;
        return { headings: cells.map((c) => c.textContent), stacked, scrolls, ownIndent, lastWhole };
      });
      // The headings are the module's own (the table is not built here), six of them as the sweep's screen showed.
      expect(found.headings).toHaveLength(6);
      expect(found.headings).toContain("Links in view");
      expect({ stacked: found.stacked, scrolls: found.scrolls, ownIndent: found.ownIndent, lastWhole: found.lastWhole }).toEqual({ stacked: [], scrolls: true, ownIndent: 0, lastWhole: true });
    },
    { snapshots: [LINE] },
  );
});
