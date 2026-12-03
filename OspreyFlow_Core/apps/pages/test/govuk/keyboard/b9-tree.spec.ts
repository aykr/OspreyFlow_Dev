// Rules and alerts' tree by keyboard alone, with scripts on (0.7.5 batch 9, part T; R52; `CLAUDE.md` rule 13): from the alert queue, where
// the place opens, Tab reaches each group's first leaf in the tree's order, and Enter follows it. The Alerts group's first leaf, Open
// alerts, is the queue itself (said, not linked), so its first link, Closed alerts, is the one followed. No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { QUEUE, TREE_CASE, withTree } from "../b9TreeServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Tab from the top of the page until the link named `name` has focus; fails if Tab never reaches it. */
async function tabTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => (document.activeElement?.textContent ?? "").replace(/\s+/g, " ").trim());
    if (focused === name) return;
  }
  throw new Error(`Tab never reached "${name}"`);
}

test.describe("Rules and alerts' tree by keyboard", () => {
  for (const [leaf, address, heading] of [
    ["One kind of item", `/rules?case=${TREE_CASE}&new=1`, null],
    ["Closed alerts", `/alert-queue?case=${TREE_CASE}&status=closed`, "Alert queue"],
    ["Figures", `/reports?case=${TREE_CASE}`, null],
  ] as const) {
    test(`B9TK1: from the queue, Tab reaches ${leaf} and Enter follows it`, async ({ page }) => {
      await withTree(assets, async (base) => {
        await page.goto(`${base}/session/sign-in`);
        await page.goto(`${base}${QUEUE}`);
        await expect(page.getByRole("navigation", { name: "Rules and alerts" }).getByText("Open alerts")).toHaveAttribute("aria-current", "page");
        await tabTo(page, leaf);
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(`${base}${address}`);
        if (heading) await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
        // The leaf followed is now the current one, said and not linked.
        await expect(page.getByRole("navigation", { name: "Rules and alerts" }).getByText(leaf, { exact: true })).toHaveAttribute("aria-current", "page");
      });
    });
  }
});
