/**
 * The walk of a case's history page by keyboard alone (slice GR1e2; `CLAUDE.md` rule 13; scenario CS121), for the keyboard's spec and the
 * scripts-off one, against GR1a's keyboard world (`casesServer.ts`): the reader is the Author of "Harbour watch", whose history holds a
 * step that can be restored ("Seeded") and one that changed the brief. From the case's live graph page: Enter on *The case's history* (More tools),
 * Enter on *Restore*, Enter on *Cancel* (back to the history), Enter on *Restore* again and Enter on *Restore the graph*, which ends on
 * the live graph page. Each stop is reached by Tab (each page's tab order proved whole) and activated by Enter: no `page.mouse`, no
 * `.click()`, no `.focus()`.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { tabOrder } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { openCases, withCases } from "./casesServer.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { CASE_BAR_STOPS, NAV_SEARCH_STOPS, caseNavStops } from "../support/caseBar.js";

const CASE = "k-harbour";
// Batch 2 (REQ-053): "Seeded" is said as what was done.
const RESTORE = "Restore the step Started the graph from an item, 2 Oct 2026 09:10 UTC";

/** The history page's stops: the skip link, the sign-out, the one step's *Restore*, the ways back. */
// The frame's stops as every GOV.UK walk lists them since the 0.7.5 foundation (stale here until batch 2).
export const HISTORY_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { submitted: true }), `a: ${RESTORE}`, "a: Back to the case's graph", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** The asking page's: the button, then *Cancel*. */
export const ASK_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { submitted: true }), "button: Restore the graph", "a: Cancel", ...FOOTER_TAB_STOPS];

/** The focused element as `tabOrder` names it. */
const focusedStop = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return "(page)";
    return `${active.tagName.toLowerCase()}: ${(active.getAttribute("aria-label") ?? active.textContent ?? "").replace(/\s+/g, " ").trim()}`;
  });

/** Tab from where focus is until the stop named is reached (its `times`th time, where two stops share a name); a page whose tab order
 * never reaches it fails. */
async function tabTo(page: Page, name: string, times = 1): Promise<void> {
  let seen = 0;
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    if ((await focusedStop(page)) === name && (seen += 1) === times) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

export async function walkHistory(page: Page, assets: Assets): Promise<void> {
  await withCases(assets, async (base) => {
    await openCases(page, base, `/cases/graph?case=${CASE}`);
    // FC2 (R96, R97; the final prototype's one row): the graph has no title row of its own, so History and restore is under the case
    // row's More tools, a native disclosure, the one of that name. Enter opens it, with or without a script. The graph's History and
    // restore and the case's history are one address, held once under the case's own name (`withMoreTools`).
    await tabTo(page, "summary: More tools");
    await page.keyboard.press("Enter");
    await tabTo(page, "a: The case's history");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/cases/history?case=${CASE}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("History of Harbour watch");
    expect(await tabOrder(page)).toEqual(HISTORY_TAB_ORDER);
    await page.reload();
    await tabTo(page, `a: ${RESTORE}`);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/cases/history?case=${CASE}&step=hk-seed`);
    await expect(page.getByText("Restore the graph to how it was at Started the graph from an item, 2 Oct 2026 09:10 UTC?")).toBeVisible();
    expect(await tabOrder(page)).toEqual(ASK_TAB_ORDER);
    await page.reload();
    await tabTo(page, "a: Cancel");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/cases/history?case=${CASE}`);
    await tabTo(page, `a: ${RESTORE}`);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/cases/history?case=${CASE}&step=hk-seed`);
    await tabTo(page, "button: Restore the graph");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/cases/graph?case=${CASE}`);
    await expect(page.getByRole("heading", { level: 2, name: "Live graph: Harbour watch", exact: true })).toBeVisible();
  });
}
