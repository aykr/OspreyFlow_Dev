// The GOV.UK tree's query builder with scripts switched off (slice GG4i1; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario PQ17): B19's whole journey (PQ23) by keyboard with no script, because the page needs none: every step is a plain form that
// posts the pattern back, and the load is a link. `../keyboard/patterns.spec.ts` proves each action with scripts on.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ASKED, EMPTY_TAB_ORDER, openBuilder, patternTabOrder, withPatterns } from "../patternsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

/** Chooses, on the control that has the focus, the first choice whose words start with `letter`, as a keyboard does: a select by typing
 * the letter; radios (batch 2, 0.7.5: a list of fewer than seven, REQ-006) by the arrow key until the chosen one's label starts with it. */
async function chooseHere(page: Page, letter: string): Promise<void> {
  if ((await page.evaluate(() => document.activeElement?.tagName)) === "SELECT") return page.keyboard.type(letter);
  for (let i = 0; i < 20; i += 1) {
    const label = await page.evaluate(() => ((document.activeElement as HTMLInputElement | null)?.labels?.[0]?.textContent ?? "").trim());
    if (label.toLowerCase().startsWith(letter.toLowerCase())) return;
    await page.keyboard.press("ArrowDown");
  }
  throw new Error(`no choice starts with ${letter}`);
}

test.describe("the query builder with scripts switched off", () => {
  test("PO1: the empty builder's stops come in the page's order with no script", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      expect(await patternTabOrder(page)).toEqual(EMPTY_TAB_ORDER);
    });
  });

  test("PO2: B19 with no script: pin the two desks, add an open Endpoint linked from each, count, run, and add the set", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      for (const name of ["Northgate depot desk", "Harbour supplies desk"]) {
        await tabTo(page, page.getByRole("textbox", { name: "Words to find" }));
        await page.keyboard.type("desk");
        // The button itself, not Enter in the field: a form of one field is sent by Enter even with no working button.
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Find", exact: true })).toBeFocused();
        await page.keyboard.press("Enter");
        await press(page, page.getByRole("button", { name: `Pin in the pattern ${name}` }));
      }
      await tabTo(page, page.locator("#part-type"));
      await chooseHere(page, "E");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      for (const from of ["a", "b"]) {
        await tabTo(page, page.locator("#link-from"));
        await chooseHere(page, from);
        await page.keyboard.press("Tab");
        await chooseHere(page, "C");
        await page.keyboard.press("Tab");
        await chooseHere(page, "c");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
      }
      await expect(page.locator("#pattern-parts dd.govuk-summary-list__value").filter({ hasText: /pinned|Endpoint/ })).toHaveCount(3);
      await expect(page.locator("#pattern-links dt")).toHaveText(["a to c", "b to c"]);
      await press(page, page.getByRole("button", { name: "Count the matches" }));
      await expect(page.locator("#pattern-count")).toHaveText("About 4 items");
      await press(page, page.getByRole("button", { name: "Run the pattern" }));
      await expect(page.getByRole("table", { name: "4 items: 3 found and the pinned Endpoint" }).getByRole("row")).toHaveCount(5);
      await press(page, page.getByRole("button", { name: "Add these to the case's graph" }));
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/patterns\\?case=c-northgate$`));
      await expect(page.getByRole("status")).toContainText("The 4 items are on the case's graph.");
      await expect(page.locator("#pattern-links dt")).toHaveText(["a to c", "b to c"]);
    });
  });

  // *Ask to search* with no script (slice GA1f; scenario PQ35): the question is a plain form, its button pressed, and the proposal drawn
  // into the forms with nothing run.
  test("PO3: a question asked with no script by Propose a pattern, its proposal drawn and nothing run", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await tabTo(page, page.getByRole("textbox", { name: "Your question" }));
      await page.keyboard.type(ASKED);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Propose a pattern" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#pattern-proposed")).toContainText("Counted before anything runs: about 5 items.");
      await expect(page.locator("#pattern-links dt")).toHaveText(["a to c", "b to c"]);
      await expect(page.locator("#pattern-count")).toHaveCount(0);
      await press(page, page.getByRole("button", { name: "Count the matches" }));
      await expect(page.locator("#pattern-count")).toHaveText("About 5 items");
    });
  });
});
