// F05 of the visual sweep of 9 December 2026 (the owner's R205, an exception to the freeze; frame sketch §2: "Headings follow GOV.UK's
// heading scale"): on a case's view pages the page's one h1, the case's name, is larger than every h2 in the main landmark, at 1440 and at
// 390. Measured as the browser draws it, in GR1a's keyboard world (`casesServer.ts`). Red before: the case's name was drawn at 24px under
// h2s of 36px (13 of them on the graph).
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openCases, withCases } from "./casesServer.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  // The pack's stylesheet joined in, as a deployment draws the page (`plain.css`'s type scale).
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** The h1's size and every h2's in main, as drawn (px). */
const sizes = (page: Page): Promise<{ h1: number[]; h2: number[] }> =>
  page.evaluate(() => {
    const px = (el: Element): number => Number.parseFloat(getComputedStyle(el).fontSize);
    return {
      h1: Array.from(document.querySelectorAll("main h1")).map(px),
      h2: Array.from(document.querySelectorAll("main h2")).map(px),
    };
  });

for (const width of [1440, 390]) {
  test(`HS1 (F05): at ${width}, the case's name, the page's one h1, is larger than every h2 on the graph and on Analyse`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withCases(assets, async (base) => {
      for (const path of ["/cases/graph?case=k-harbour", "/cases/graph?case=k-harbour&analyse=connected"]) {
        await openCases(page, base, path);
        const { h1, h2 } = await sizes(page);
        expect(h1, path).toHaveLength(1);
        expect(h2.length, path).toBeGreaterThan(0);
        expect(Math.max(...h2), `${path}: the largest h2 against the h1`).toBeLessThan(h1[0] as number);
      }
    });
  });
}
