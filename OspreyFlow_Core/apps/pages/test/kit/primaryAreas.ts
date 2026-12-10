// R223 (P6; the owner's ruling): one primary (green) button in each working area. A working area is the page's main region, unless the
// template marks a block `data-working-area` (a block that is its own task); the frame draws none. Coarser than `frameChecks.ts`'s C3, which
// lets each form, section or details hold a primary of its own: this one counts the page. The area's primary is the action that completes
// its main task; every other button is secondary, and a destructive one is a warning button, never a primary.
import { chromium } from "@playwright/test";

import { styledPage } from "./frameChecks.js";

/** Each working area of `html`, under `sheet`, that draws more than one primary button, as `"<labels joined by | >"`. */
export async function crowdedAreas(html: string, sheet: string): Promise<string[]> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.setContent(styledPage(html, sheet), { waitUntil: "load" });
    return await page.evaluate(() => {
      const counts = new Map<Element, string[]>();
      for (const button of Array.from(document.querySelectorAll("main .govuk-button"))) {
        const box = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        if (style.display === "none" || style.visibility === "hidden" || box.width < 1 || box.height < 1) continue;
        if (button.matches(".govuk-button--secondary, .govuk-button--warning, .govuk-button--inverse")) continue;
        const area = button.closest("[data-working-area]") ?? document.querySelector("main") ?? document.body;
        counts.set(area, [...(counts.get(area) ?? []), (button.textContent ?? "").replace(/\s+/g, " ").trim()]);
      }
      return [...counts.values()].filter((labels) => labels.length > 1).map((labels) => labels.join(" | "));
    });
  } finally {
    await browser.close();
  }
}
