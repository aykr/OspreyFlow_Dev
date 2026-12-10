// R201's empty state, compared at 1280 and 1440 against the 5 December prototype's graph screen (its canvas, the legend top right; the
// prototype draws no empty graph of its own): the canvas's legend, which lists nothing while the graph holds nothing, was drawn over the
// empty state's sentence ("Nothing is on this case's gra[...]"). Now nothing covers the empty state: each word of it, and each of its
// links and buttons, is the topmost thing where it is drawn. Measured as a deployment draws it (the pack's stylesheet joined in), in the
// graph-empty walk's world (`graphEmptyWalk.ts`). Words for a screen reader alone are not drawn, so are not measured (P4, 740a85342).
import { expect, test } from "@playwright/test";

import { openCases, withCases } from "./casesServer.js";
import { RANKED } from "./graphEmptyWalk.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

for (const width of [1280, 1440]) {
  test(`GU1 (R201) at ${width}: nothing is drawn over the empty graph's sentence, its five or its links`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base, "/cases/graph?case=k-harbour");
        const empty = page.locator("#live-graph-empty");
        await expect(empty).toBeVisible();
        const covered = await empty.evaluate((box) => {
          const out: string[] = [];
          const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const text = n as Text;
            // Words for a screen reader alone (a button's `govuk-visually-hidden` ": Vance, Ryan") are clipped to one pixel and drawn
            // nowhere, so nothing can be drawn over them; their text runs on past the clip, where the canvas is (P4 put the list inside it).
            if (text.parentElement?.closest(".govuk-visually-hidden")) continue;
            const words = text.data.split(/(\s+)/);
            let at = 0;
            for (const w of words) {
              if (w.trim()) {
                const range = document.createRange();
                range.setStart(text, at);
                range.setEnd(text, at + w.length);
                for (const r of Array.from(range.getClientRects())) {
                  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                  if (!hit || !box.contains(hit)) out.push(`"${w}" under ${hit ? hit.tagName.toLowerCase() + (hit.closest("[id]") ? "#" + hit.closest("[id]")?.id : "") : "nothing"}`);
                }
              }
              at += w.length;
            }
          }
          return out;
        });
        expect(covered).toEqual([]);
      },
      "reader",
      { most_connected: { "k-harbour": RANKED } },
    );
  });
}
