// 0.7.5 N2 (the owner's "compare: 1", R241; REPORT 4a): the graph's side column has one bar of one row, about 36px: the title "Side column",
// the width as one segmented control (Narrow, Full width), then Hide. The same markup is the case map's (`map-side-column.spec.ts`).
// Measured as a deployment draws it (the pack's stylesheet joined in), at 1440 and 1024.
// Which test fails if it is broken: two rows (the report's 95px bar), no title, the control not in one group, Arrange still in the bar,
// or a button run past the column when it is narrowed                                                                       -> SC1, SC2
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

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

async function measure(page: Page) {
  return page.evaluate(() => {
    const side = document.querySelector("[data-panel-frame='side']")?.getBoundingClientRect();
    const bar = document.querySelector<HTMLElement>(".side-column-bar");
    if (!bar || !side) return null;
    const r = bar.getBoundingClientRect();
    const kids = Array.from(bar.querySelectorAll<HTMLElement>("b, button")).filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).position !== "absolute");
    const tops = kids.map((k) => Math.round(k.getBoundingClientRect().top));
    return {
      role: bar.getAttribute("role"),
      group: bar.getAttribute("aria-label"),
      segments: bar.querySelector("[role='group']")?.getAttribute("aria-label") ?? null,
      height: Math.round(r.height),
      oneRow: Math.max(...tops) - Math.min(...tops) <= 8,
      words: Array.from(bar.querySelectorAll<HTMLElement>("b, button")).filter((e) => e.getClientRects().length > 0).map((e) => (e.textContent ?? "").trim()),
      inside: kids.every((k) => k.getBoundingClientRect().right <= side.right + 1 && k.getBoundingClientRect().left >= side.left - 1),
      arrangeInBar: bar.querySelector("summary") !== null,
    };
  });
}

test("SC1: at 1440 the side column's bar is one row of about 36px: the title, Narrow and Full width as one group, then Hide", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withLive(assets, async ({ base }) => {
    await openLive(page, base);
    await expect(page.locator(READY)).toHaveCount(1);
    const m = await measure(page);
    expect(m, "a bar").not.toBeNull();
    expect(m?.role).toBe("group");
    expect(m?.group).toBe("Side column");
    expect(m?.segments, "the width controls are one group").toBe("Width");
    expect(m?.words).toEqual(["Side column", "Narrow", "Full width", "Hide"]);
    expect(m?.height ?? 999, "one row").toBeLessThanOrEqual(40);
    expect(m?.oneRow, "nothing wraps").toBe(true);
    expect(m?.arrangeInBar, "Arrange is on a panel's heading, not in the bar").toBe(false);
    expect(m?.inside).toBe(true);
  });
});

test("SC2: narrowed to its 300px floor the bar is still one row inside the column; at 1024 it is the same after Show", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withLive(assets, async ({ base }) => {
    await openLive(page, base);
    await expect(page.locator(READY)).toHaveCount(1);
    await page.getByRole("button", { name: "Narrow the side column" }).click();
    await expect.poll(async () => Math.round((await page.locator("[data-panel-frame='side']").boundingBox())?.width ?? 0)).toBe(300);
    const m = await measure(page);
    expect(m?.height ?? 999).toBeLessThanOrEqual(40);
    expect(m?.oneRow).toBe(true);
    expect(m?.inside).toBe(true);
    // The title is the group's name when it is not drawn: the group keeps its name.
    expect(m?.group).toBe("Side column");
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.getByRole("button", { name: "Hide the side column" }).click();
    await page.getByRole("button", { name: "Show the side column" }).click();
    const n = await measure(page);
    expect(n?.height ?? 999).toBeLessThanOrEqual(40);
    expect(n?.oneRow).toBe(true);
    expect(n?.inside).toBe(true);
  });
});
