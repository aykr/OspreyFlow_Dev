// 0.7.5 N1 (the owner's "compare: 1", R241; compare REPORT 4b): a side panel's heading is a plain bold word with a small chevron and a gap
// from it, and the column's one Arrange is a small link on the heading, at its right. No box, no fill, no border, on any heading.
// Measured as a deployment draws it (the pack's stylesheet joined in), at 1440.
// Which test fails if it is broken: a heading drawn as a button box (fill, border, box-shadow)      -> PH1
//   a chevron touching the word                                                                      -> PH1
//   the Arrange control drawn as a button box, or away from a heading, or not on the right of one   -> PH2
import { expect, test } from "@playwright/test";

import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test("PH1: each panel heading is a bold word with a small chevron 8px or more from it, no box, no fill, no border", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withLive(assets, async ({ base }) => {
    await openLive(page, base);
    await expect(page.locator(READY)).toHaveCount(1);
    const headings = await page.evaluate(() => {
      return Array.from(document.querySelectorAll<HTMLElement>("[data-panel-slot] h2 button[data-action='toggle-fold']")).map((b) => {
        const s = getComputedStyle(b);
        const chevron = b.querySelector("svg")?.getBoundingClientRect();
        const range = document.createRange();
        const text = Array.from(b.childNodes).find((n) => n.nodeType === Node.TEXT_NODE);
        if (text) range.selectNodeContents(text);
        const word = text ? range.getBoundingClientRect() : null;
        const edge = (side: string) => parseFloat(s.getPropertyValue(`border-${side}-width`)) > 0 && s.getPropertyValue(`border-${side}-style`) !== "none";
        return {
          name: (b.textContent ?? "").trim(),
          fill: s.backgroundColor,
          anyBorder: ["top", "right", "bottom", "left"].some(edge),
          shadow: s.boxShadow,
          weight: Number(s.fontWeight),
          chevron: chevron ? Math.round(chevron.width) : 0,
          gap: chevron && word ? Math.round((word.left - chevron.right) * 10) / 10 : -1,
        };
      });
    });
    expect(headings.map((h) => h.name)).toEqual(["Inspector", "Analyse"]);
    for (const h of headings) {
      expect(h.fill, `${h.name}: no fill`).toBe("rgba(0, 0, 0, 0)");
      expect(h.anyBorder, `${h.name}: no border`).toBe(false);
      expect(h.shadow, `${h.name}: no shadow`).toBe("none");
      expect(h.weight, `${h.name}: bold`).toBeGreaterThanOrEqual(700);
      expect(h.chevron, `${h.name}: a small chevron`).toBeLessThanOrEqual(12);
      expect(h.gap, `${h.name}: the chevron's gap from the word`).toBeGreaterThanOrEqual(8);
    }
  });
});

test("PH2: Arrange is a small link on the first panel's heading, at its right, with no box, named for the column", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withLive(assets, async ({ base }) => {
    await openLive(page, base);
    await expect(page.locator(READY)).toHaveCount(1);
    const arrange = page.locator("summary[aria-label='Arrange the column']");
    await expect(arrange).toHaveCount(1);
    await expect(arrange).toHaveText("Arrange");
    const seen = await page.evaluate(() => {
      const summary = document.querySelector<HTMLElement>("summary[aria-label='Arrange the column']");
      const header = summary?.closest("[data-panel-header]");
      if (!summary || !header) return null;
      const s = getComputedStyle(summary);
      const r = summary.getBoundingClientRect();
      const h = header.getBoundingClientRect();
      const title = header.querySelector("h2")?.getBoundingClientRect();
      return {
        first: header.closest("[data-panel-slot]") === document.querySelector("[data-panel-slot]"),
        fill: s.backgroundColor,
        border: parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth),
        underline: s.textDecorationLine,
        size: parseFloat(s.fontSize),
        right: r.left > (title?.right ?? 0) - 1 && r.right <= h.right + 1,
        sameRow: Math.abs(r.top - (title?.top ?? 0)) < 24,
      };
    });
    expect(seen).not.toBeNull();
    expect(seen?.first, "on the first panel's heading").toBe(true);
    expect(seen?.fill, "no fill").toBe("rgba(0, 0, 0, 0)");
    expect(seen?.border, "no border").toBe(0);
    expect(seen?.underline, "drawn as a link").toBe("underline");
    expect(seen?.size ?? 99, "small").toBeLessThanOrEqual(16);
    expect(seen?.right, "at the heading's right").toBe(true);
    expect(seen?.sameRow, "on the heading's own row").toBe(true);
  });
});
