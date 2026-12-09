// F15 of the visual sweep of 9 December 2026 (the owner's R205, an exception to the freeze): at 390 the graph's matrix drew "Links in
// view" stacked a word to a line and cut at the edge of its region ("Lir / in / vie" on the sweep's `hmp_graph_390.png`). Six column
// headings in bold need more than a phone's width, so the table still scrolls sideways in its own region (`#live-matrix`, which scrolls);
// what is fixed is that each heading is drawn on one line, the region gives the table the fold's whole width (no second indent of its own
// at phone width), and scrolled to its end the region shows the last heading whole: no heading is lost.
// Measured as a deployment draws it (the pack's stylesheet joined in), on the graph's page in GR1a's keyboard world (`casesServer.ts`),
// with the matrix's fold shown and a table put in it exactly as `live-graph.page.ts`'s `drawTable` makes one (the keyboard world streams
// no graph for the module to draw it from).
import { expect, test } from "@playwright/test";

import { openCases, withCases } from "./casesServer.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

// The entities table as `drawTable` heads it (`liveMatrix.ts`'s headers, `MATRIX_WORDS.provenance` being "Source", and the Show column),
// with no rows, as on the sweep's screen of a graph with nothing on it.
const HEADERS = ["Name", "Type", "Marking", "Source", "Links in view", "On the graph"];

test("MH1 (F15): at 390 each matrix column heading is on one line, the table has the fold's width, and scrolled to its end none is cut", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withCases(assets, async (base) => {
    await openCases(page, base, "/cases/graph?case=k-harbour");
    const found = await page.evaluate((headers) => {
      const box = document.getElementById("live-matrix-entities");
      const region = document.getElementById("live-matrix");
      if (!box || !region) return { error: "no matrix" };
      for (let el: HTMLElement | null = box; el; el = el.parentElement) {
        el.hidden = false;
        if (el instanceof HTMLDetailsElement) el.open = true;
      }
      const table = document.createElement("table");
      table.className = "govuk-table matrix-grid";
      const caption = document.createElement("caption");
      caption.textContent = "Items in this view, 0. Sorted by name. Rows 0 to 0 of 0.";
      const head = document.createElement("thead");
      const row = document.createElement("tr");
      for (const h of headers) {
        const cell = document.createElement("th");
        cell.scope = "col";
        cell.textContent = h;
        row.append(cell);
      }
      head.append(row);
      table.append(caption, head, document.createElement("tbody"));
      box.replaceChildren(table);
      const cells = Array.from(head.querySelectorAll("th"));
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
      return { stacked, scrolls, ownIndent, lastWhole };
    }, HEADERS);
    expect(found).toEqual({ stacked: [], scrolls: true, ownIndent: 0, lastWhole: true });
  });
});
