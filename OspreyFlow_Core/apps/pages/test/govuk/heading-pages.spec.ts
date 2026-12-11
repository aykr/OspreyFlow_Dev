// The heading sizes the 6 December prototype draws on each page, at 1440 (`prototype_0606/inventory.json`, the visual re-capture of
// 11 December 2026, C-3360): the pages that depart from the two kinds of page `heading-scale.spec.ts` names (a case's view pages, 27/19; every
// other page, 36/24) carry their own key on `main` (`data-page`, set by their template; the GOV.UK pack's `pages.css` draws the sizes). Measured
// as the browser draws them, from the real stylesheet (the pack joined in): the sizes on synthetic markup carrying each key, and on the three
// real pages the cases world draws (the graph, Case settings and Load data), which also proves each reaches `main` from its template.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { openCases, withCases } from "./casesServer.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";

let assets: Assets;
let css = "";
test.beforeAll(async () => {
  assets = await buildPackedAssets();
  css = readFileSync(join(assets.dir, assets.manifest["pages.css"] as string), "utf8");
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

type Kind = "view" | "ordinary";
interface Row {
  key: string;
  kind: Kind;
  /** The h1 and the h2s (in the order drawn), at 1440, in px. */
  h1: number;
  h2: number[];
  /** At 390, the h1 where it is not the ordinary page's 27. */
  h1At390?: number;
}

// Prototype values (1440) drawn here: Where to start's h1 27; Timeline's h1 27 (R223 P1, a view page: C-3430 withdrew 36); Case settings' h2s 27; Dossiers' 24, 27, 27 (HP5, with the page's own nesting); Load
// data's section labels 16. HELD, not drawn (the frame's C4 allows only 16px or a GOV.UK heading size, `test/kit/frameChecks.ts`; FX1 fails
// for each): the prototype's 17px panel titles, 22px sections (Where to start, the board) and Rules and alerts' 30px h1: their rows below
// keep today's sizes, so the day C4 allows them the row is the one to change. (Submitted data and Reports: their h1 already says the
// page, so the prototype's h2 of the same words is not drawn: the report canvas's RC1 asserts that, P7.)
const ROWS: Row[] = [
  { key: "where-to-start", kind: "ordinary", h1: 27, h2: [24, 24, 24] },
  { key: "timeline", kind: "view", h1: 27, h2: [19, 19, 19] },
  { key: "rules", kind: "ordinary", h1: 36, h2: [], h1At390: 27 },
  { key: "case-settings", kind: "ordinary", h1: 36, h2: [27, 27, 27] },
  { key: "load-data", kind: "ordinary", h1: 36, h2: [16, 16] },
  { key: "board", kind: "view", h1: 27, h2: [19, 19] },
];

const html = (row: Row): string =>
  `<!doctype html><html lang="en" data-brand="govuk"><head><meta charset="utf-8"><style>${css}</style></head><body class="govuk-template__body">` +
  `<main class="govuk-main-wrapper${row.kind === "view" ? " app-main--view" : ""}" data-page="${row.key}"><h1>Title</h1>` +
  (row.h2.length > 0 ? row.h2.map((_, at) => `<h2>Section ${at + 1}</h2><p>Words.</p>`).join("") : "<p>Words.</p>") +
  `</main></body></html>`;

const sizes = (page: Page): Promise<{ h1: number[]; h2: number[] }> =>
  page.evaluate(() => {
    const px = (el: Element): number => Number.parseFloat(getComputedStyle(el).fontSize);
    return {
      h1: Array.from(document.querySelectorAll("main h1")).map(px),
      h2: Array.from(document.querySelectorAll("main h2:not(.panel-frames__title, .live-metrics > h2, .govuk-visually-hidden)")).map(px),
    };
  });

for (const row of ROWS) {
  test(`HP1 (C-3360): ${row.key} draws its h1 at ${row.h1}px and its h2s at ${row.h2.join(", ") || "none"}px at 1440`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.setContent(html(row));
    expect(await sizes(page)).toEqual({ h1: [row.h1], h2: row.h2 });
  });
  if (row.h1At390 !== undefined) {
    test(`HP2 (C-3360): ${row.key} draws its h1 at ${row.h1At390}px at 390`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 900 });
      await page.setContent(html(row));
      expect((await sizes(page)).h1).toEqual([row.h1At390]);
    });
  }
}

// The dossiers page keeps its first heading (What this case is for) at 24 and the others at 27 by position, as the prototype's three.
// The real pages: each key reaches `main` from its template, and the graph's panel titles and section headings are the prototype's.
test("HP3 (C-3360): the graph, Case settings and Load data carry their keys, and the graph's sections are 19px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCases(assets, async (base) => {
    for (const [path, key] of [
      ["/cases/graph?case=k-harbour", "graph"],
      ["/cases?case=k-harbour&settings=1", "case-settings"],
      ["/studio", "load-data"],
    ] as const) {
      await openCases(page, base, path);
      expect(await page.locator("main").first().getAttribute("data-page"), path).toBe(key);
    }
    await openCases(page, base, "/cases/graph?case=k-harbour");
    const graph = await page.evaluate(() => {
      const px = (el: Element): number => Number.parseFloat(getComputedStyle(el).fontSize);
      return {
        titles: Array.from(document.querySelectorAll("main .panel-frames__title")).map((el) => px(el.querySelector("button") ?? el)),
        sections: Array.from(document.querySelectorAll("main h2:not(.panel-frames__title, .live-metrics > h2, .govuk-visually-hidden)")).map(px),
      };
    });
    // Held, not drawn (the frame's C4 allows only 16px or a GOV.UK heading size): the prototype's 17px panel titles and 22px sections.
    expect(graph.sections).toEqual(graph.sections.map(() => 19));
  });
});

// The dossiers page as it is drawn (`views/dossiers.njk`): What this case is for is an h2 in a section of its own, Dossiers and Saved results are
// h2s of the page itself, so "the first h2 of its parent" (which the flat rows above use) is also Dossiers; the re-capture of 12 December
// measured 24, 24, 27 against the prototype's 24, 27, 27. The purpose heading keeps 24 by its own id.
test("HP5 (C-3360): dossiers draws What this case is for at 24 and Dossiers and Saved results at 27, as the page's own markup nests them", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.setContent(
    `<!doctype html><html lang="en" data-brand="govuk"><head><meta charset="utf-8"><style>${css}</style></head><body class="govuk-template__body"><main class="govuk-main-wrapper" data-page="dossiers"><h1>Dossiers</h1>` +
      `<section aria-labelledby="purpose-heading"><h2 id="purpose-heading">What this case is for</h2><p>Words.</p></section><h2>Dossiers (0)</h2><p>None.</p><h2>Saved results (0)</h2><p>None.</p></main></body></html>`,
  );
  expect((await sizes(page)).h2).toEqual([24, 27, 27]);
});

// C-3360 item 4 (WCAG 1.4.10 Reflow): Connection strength's table of influencers (`tree-govuk/connection-strength.njk`: five columns, the
// words of `server/views/strengthWords.ts`) was 551px wide in a 390px window, so the whole page scrolled sideways. The table, as the page draws
// it, on the real stylesheet: at 390 the page is no wider than the window and no cell is drawn past its edge; at 1440 the same.
const STRENGTH = `<!doctype html><html lang="en" data-brand="govuk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>@@CSS@@</style></head><body class="govuk-template__body">
<div class="govuk-width-container"><main class="govuk-main-wrapper" id="main"><h1>Connection strength</h1>
<table class="govuk-table strength__table"><caption class="govuk-table__caption govuk-table__caption--m">The influencers in force in this case</caption>
<thead><tr><th scope="col">Influencer</th><th scope="col">From</th><th scope="col">Changes</th><th scope="col">How</th><th scope="col">When</th></tr></thead>
<tbody>
<tr><th scope="row">Shared-attribute rarity <span class="strength__note">(switched off in this case)</span></th><td data-label="From">Shipped with OspreyFlow</td><td data-label="Changes">Shared phone numbers and addresses</td><td data-label="How">Adds 0.5 to the strength</td><td data-label="When">Always</td></tr>
<tr><th scope="row">Repeated contact in a fortnight</th><td data-label="From">This installation's set</td><td data-label="Changes">Calls between the same two people</td><td data-label="How">Multiplies the strength by 1.5</td><td data-label="When">Always</td></tr>
</tbody></table></main></div></body></html>`;

for (const width of [390, 1440]) {
  test(`HP4 (C-3360): Connection strength's table reflows at ${width}: the page is no wider than the window`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(STRENGTH.replace("@@CSS@@", () => css));
    const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, window: document.documentElement.clientWidth }));
    expect(wide.page, `the page is ${wide.page}px in a window of ${wide.window}px`).toBeLessThanOrEqual(wide.window);
    const cut = await page.evaluate(
      () => Array.from(document.querySelectorAll(".strength__table th, .strength__table td")).filter((cell) => cell.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).length,
    );
    expect(cut, "cells drawn past the window's right edge").toBe(0);
  });
}
