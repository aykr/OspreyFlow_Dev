/**
 * F10 (the owner's R208: a bug, not 0.7.6; "Analyse looks the same as Graph"): the graph opened at its Analyse address
 * (`&analyse=…#analyse`, as the case row's Analyse, Ask's Try and the search page's connect all link) opens the side column's Analyse
 * panel, unfolded and in view, with focus on its heading (scripts on); with scripts off the `#analyse` anchor lands on the panel, which is
 * open. By keyboard alone (`CLAUDE.md` rule 13), against GR1a's keyboard world (`casesServer.ts`): from the graph, Tab to the case row's
 * *Analyse* and Enter. With scripts, the Analyse panel is folded on the graph's plain address, so the landing must unfold it.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openCases, withCases } from "./casesServer.js";
import type { Assets } from "./helpServer.js";

const CASE = "k-harbour";

const focusedStop = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return "(page)";
    return `${active.tagName.toLowerCase()}: ${(active.getAttribute("aria-label") ?? active.textContent ?? "").replace(/\s+/g, " ").trim()}`;
  });

async function tabTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 150; i += 1) {
    await page.keyboard.press("Tab");
    if ((await focusedStop(page)) === name) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

/** Whether an element is drawn (not hidden, and not inside anything hidden) and inside the window. */
const inView = (page: Page, selector: string): Promise<boolean> =>
  page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el || el.closest("[hidden]") || el.getClientRects().length === 0) return false;
    const box = el.getBoundingClientRect();
    return box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth;
  }, selector);

export async function walkToAnalyse(page: Page, assets: Assets, scripts: boolean): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCases(assets, async (base) => {
    await openCases(page, base, `/cases/graph?case=${CASE}`);
    if (scripts) {
      // On the graph's plain address the Analyse panel is folded (its heading's own control says so): the landing must open it.
      await expect(page.locator("#panel-connections-title button")).toHaveAttribute("aria-expanded", "false");
    }
    await tabTo(page, "a: Analyse");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/cases/graph\\?case=${CASE}&analyse=connected#analyse$`));
    if (scripts) {
      await expect(page.locator("#panel-connections-title button")).toHaveAttribute("aria-expanded", "true");
      // Focus on its heading: the heading's own control (with no script, the heading itself).
      await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest("#panel-connections-title")))).toBe(true);
      await expect.poll(() => inView(page, "#panel-connections-title")).toBe(true);
    } else {
      await expect.poll(() => inView(page, "#analyse")).toBe(true);
    }
  });
}
