/**
 * F10 (the owner's R208: a bug, not 0.7.6; "Analyse looks the same as Graph"): the graph opened at its Analyse address
 * (`&analyse=…#analyse`, as the case row's Analyse, Ask's Try and the search page's connect all link) opens the side column's Analyse
 * panel, unfolded and in view, with focus on its heading (scripts on); with scripts off the `#analyse` anchor lands on the panel, which is
 * open. By keyboard alone (`CLAUDE.md` rule 13), against GR1a's keyboard world (`casesServer.ts`): from the graph, Tab to the toolbar's *Tools*, Enter, then to *Analyse* and Enter (P3: it left the case row). With scripts, the Analyse panel is folded on the graph's plain address, so the landing must unfold it.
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

/**
 * F10's review: a reader who presses Tab before the page's `load` is not pulled back to the Analyse panel when it fires. The graph's own
 * page gets an image that is held (`page.route`) so `load` cannot fire while the reader tabs; the panel frame has mounted by then and is
 * waiting for `load`. (The modules cannot be the held thing: they run in order, so holding one holds the panel frame too.) Then it is released, and focus stays where the reader put it (the skip link, the first stop).
 */
export async function tabBeforeLoad(page: Page, assets: Assets): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCases(assets, async (base) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    await page.goto(`${base}/session/sign-in`);
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const late = new Image();
        late.alt = "";
        late.src = "/held-until-released.png";
        document.body.append(late);
      });
    });
    await page.route("**/held-until-released.png", async (route) => {
      held += 1;
      await gate;
      await route.continue();
    });
    await page.goto(`${base}/cases/graph?case=${CASE}&analyse=connected#analyse`, { waitUntil: "commit" });
    // The panel frame has mounted and opened the asked panel (its fold control says so), while `load` is still held.
    await expect(page.locator("#panel-connections-title button")).toHaveAttribute("aria-expanded", "true");
    expect(await page.evaluate(() => document.readyState), "load has not fired").not.toBe("complete");
    expect(held, "the late image is the held resource").toBeGreaterThan(0);
    await page.keyboard.press("Tab");
    const before = await focusedStop(page);
    expect(before, "Tab moved focus off the page").not.toBe("(page)");
    release();
    await page.waitForLoadState("load");
    // Past the frame the deferred landing waits for (`requestAnimationFrame`).
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await focusedStop(page), "focus stays where the reader put it").toBe(before);
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("#panel-connections-title")))).toBe(false);
  });
}

export async function walkToAnalyse(page: Page, assets: Assets, scripts: boolean): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCases(assets, async (base) => {
    await openCases(page, base, `/cases/graph?case=${CASE}`);
    if (scripts) {
      // On the graph's plain address the Analyse panel is folded (its heading's own control says so): the landing must open it.
      await expect(page.locator("#panel-connections-title button")).toHaveAttribute("aria-expanded", "false");
    }
    // P3 (R223, R225; the approved render, `p3_render/graph_tools_open_1440.png`, and spec 02's toolbar row): Analyse is under the graph
    // toolbar's one menu, Tools, no longer in the case row. The prototype of 6 December (`INVENTORY.md` line 120) drew it as a button in
    // that row; the owner's approved render replaced it. By keyboard: Tab to Tools, Enter opens it, Tab to Analyse, Enter.
    await tabTo(page, "summary: Tools");
    await page.keyboard.press("Enter");
    await expect(page.locator(".live-graph__toolbar details")).toHaveAttribute("open", "");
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
