// F04b of the visual sweep of 9 December 2026 (the owner's R205, an exception to the freeze; `hmp_map_1440.png` against the prototype's
// `proto_map_1440.png`): with the basemap not built, the Map page drew the message at the window's left edge (x=24, the title at 240), an
// empty white block of about 500px beside the side panel where the map would be, and the side panel's headings ("Trail", "Draw a
// boundary") with no space above them. Now: where no map is drawn, the map's place shows only the message, in the page's column under
// the title, with no block beside the panel; and each heading in the side panel has space above it.
// Measured as a deployment draws it (the pack's stylesheet joined in), in MP26's world (`caseMapServer.ts`, a basemap not built).
import { expect, test } from "@playwright/test";

import { CASE_MAP_WORDS } from "../../server/views/caseMapWords.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { TWELVE_PATH, openMap, withCaseMap } from "./caseMapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

for (const width of [1440, 390]) {
  test(`MN1 (F04b) at ${width}: a basemap not built shows only its message, under the title, no empty block, and the side headings have space above`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await withCaseMap(
      assets,
      async ({ base }) => {
        await openMap(page, base);
        await expect(page.locator("#case-map-status")).toHaveText(CASE_MAP_WORDS.basemapNotBuilt);
        const found = await page.evaluate(() => {
          const shown = (el: Element): boolean => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
          };
          const region = document.getElementById("case-map") as HTMLElement;
          const status = document.getElementById("case-map-status") as HTMLElement;
          const panel = document.getElementById("case-map-panel") as HTMLElement;
          const title = document.querySelector(".app-case-header__name") ?? document.querySelector("main h1");
          // Only the message is shown where the map would be.
          const alsoShown = Array.from(region.children).filter((c) => c !== status && shown(c)).map((c) => c.id || c.className);
          // No empty block: what follows the message (the side panel, below it or beside it) starts within a line or two of the
          // message's end, or the region ends with the message.
          const regionBox = region.getBoundingClientRect();
          const statusBox = status.getBoundingClientRect();
          const emptyBelowMessage = Math.round(regionBox.bottom - statusBox.bottom);
          const panelBox = panel.getBoundingClientRect();
          const besidePanel = panelBox.top < statusBox.bottom && panelBox.left >= statusBox.right;
          const gapToPanel = besidePanel ? 0 : Math.round(panelBox.top - statusBox.bottom);
          const xOff = title ? Math.round(statusBox.left - title.getBoundingClientRect().left) : null;
          // Space above each of the side panel's own headings: from the end of what is drawn above it in the panel to the heading's top.
          const cramped: string[] = [];
          for (const h of Array.from(panel.querySelectorAll<HTMLElement>("h2")).filter(shown)) {
            const top = h.getBoundingClientRect().top;
            let above = -Infinity;
            for (const el of Array.from(panel.querySelectorAll("*"))) {
              if (el === h || el.contains(h) || h.contains(el) || !shown(el)) continue;
              if (!(h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING)) continue;
              above = Math.max(above, el.getBoundingClientRect().bottom);
            }
            if (above !== -Infinity && top - above < 15) cramped.push(`${(h.textContent ?? "").trim()}: ${Math.round(top - above)}px`);
          }
          return { alsoShown, emptyBelowMessage, gapToPanelOver48: gapToPanel > 48, besidePanel, xOff, cramped };
        });
        expect(found).toEqual({ alsoShown: [], emptyBelowMessage: 0, gapToPanelOver48: false, besidePanel: false, xOff: 0, cramped: [] });
      },
      { providers: [{ id: "synthetic-local", archive: undefined }] },
    );
  });
}

// F04b (review): with scripts on the server draws `#case-map` with `hidden`; the module shows it at once and hides `#map` only after its
// async preflight, so for that interval the layout was the full-width two-column one of a drawn map (left edge at the window's, the keys
// shown), then jumped back into the page's column. Held here with the preflight's range request (rule 15: the shape the module sends,
// `Range: bytes=0-126`), so the interval is the one measured: no broken intermediate layout, then the same layout once the answer is 404.
test("MN2 (F04b review): while the basemap's preflight is still unanswered the layout is already the page's column, and stays so when it is answered not built", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await withCaseMap(
    assets,
    async ({ base }) => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let held = 0;
      await page.goto(`${base}/session/sign-in`);
      await page.route((url) => url.pathname.startsWith("/v1/"), async (route) => {
        if (route.request().headers()["range"] !== "bytes=0-126") return route.continue();
        held += 1;
        await gate;
        return route.continue();
      });
      await page.goto(`${base}${TWELVE_PATH}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.getElementById("case-map")?.hidden === false);
      expect(held, "the preflight is the held request").toBeGreaterThan(0);
      const measure = (): Promise<{ left: number; titleLeft: number; keysShown: boolean }> =>
        page.evaluate(() => {
          const layout = document.getElementById("case-map-layout") as HTMLElement;
          const title = (document.querySelector(".app-case-header__name") ?? document.querySelector("main h1")) as HTMLElement;
          const keys = document.querySelector<HTMLElement>(".case-map__keys");
          return { left: Math.round(layout.getBoundingClientRect().left), titleLeft: Math.round(title.getBoundingClientRect().left), keysShown: keys !== null && keys.getBoundingClientRect().height > 0 };
        });
      const during = await measure();
      release();
      await expect(page.locator("#case-map-status")).toHaveText(CASE_MAP_WORDS.basemapNotBuilt);
      const after = await measure();
      expect(during, "before the answer").toEqual({ left: after.titleLeft, titleLeft: after.titleLeft, keysShown: false });
      expect(after).toEqual({ left: after.titleLeft, titleLeft: after.titleLeft, keysShown: false });
    },
    { providers: [{ id: "synthetic-local", archive: undefined }] },
  );
});
