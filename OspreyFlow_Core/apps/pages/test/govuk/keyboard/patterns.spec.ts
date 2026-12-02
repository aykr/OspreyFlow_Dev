// The GOV.UK tree's query builder by keyboard alone, with scripts on (slice GG4i1; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario PQ17). One case for each `QUERY_BUILDER_ACTIONS` id the page offers (`OFFERED_PATTERN_ACTIONS`), each end to end: the control
// reached by Tab, a select chosen by typing its option's first letter, a field typed into, a form sent by Enter, and the page's next state
// checked. The ask's two ids are GA1f's own (PK9, PK10); choosing the ask's engine is a later part's and the fold has no counterpart here
// (`NOT_OFFERED_PATTERN_ACTIONS`); the last case checks every offered id was proved (`assertAllCovered`). No `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree against a
// fixture Conduit that refuses what the real routes refuse.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_PATTERN_ACTIONS } from "../../../server/views/patternsWords.js";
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

/** Tab, from wherever the page starts, until the target holds the focus: by the keyboard alone, never by a script's focus. */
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

const parts = (page: Page): Locator => page.locator("#pattern-parts dt");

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

async function addPart(page: Page, letter: string): Promise<void> {
  await tabTo(page, page.locator("#part-type"));
  await chooseHere(page, letter);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Add the part" })).toBeFocused();
  await page.keyboard.press("Enter");
}

async function findAndPin(page: Page, name: string): Promise<void> {
  await tabTo(page, page.getByRole("textbox", { name: "Words to find" }));
  await page.keyboard.type("desk");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: "Found by “desk”" })).toBeVisible();
  await press(page, page.getByRole("button", { name: `Pin in the pattern ${name}` }));
}

async function link(page: Page, from: string, edge: string, to: string): Promise<void> {
  await tabTo(page, page.locator("#link-from"));
  await chooseHere(page, from);
  await page.keyboard.press("Tab");
  await chooseHere(page, edge);
  await page.keyboard.press("Tab");
  await chooseHere(page, to);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Link them" })).toBeFocused();
  await page.keyboard.press("Enter");
}

/** B19's pattern drawn by keyboard: the two desks pinned by a find, an open Endpoint, linked from each. */
async function drawB19(page: Page): Promise<void> {
  await findAndPin(page, "Northgate depot desk");
  await findAndPin(page, "Harbour supplies desk");
  await addPart(page, "E");
  await link(page, "a", "C", "c");
  await link(page, "b", "C", "c");
  await expect(page.locator("#pattern-links dd").first()).toHaveText("a is linked to c by Communicated with");
}

test.describe("the query builder with scripts", () => {
  test("PK1: the empty builder's stops come in the page's order; a part is added by its type", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Query builder: Northgate deliveries");
      expect(await patternTabOrder(page)).toEqual(EMPTY_TAB_ORDER);
      await page.goto(page.url());
      await addPart(page, "P");
      await expect(parts(page)).toHaveText(["a"]);
      await expect(page.locator("#pattern-parts dd.govuk-summary-list__value").first()).toHaveText("a Person");
      registerCovered("QUERY_BUILDER_ACTIONS", "palette-add-variable-node");
    });
  });

  test("PK2: an item is found by its words and pinned in the pattern", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await findAndPin(page, "Northgate depot desk");
      await expect(page.locator("#pattern-parts dd.govuk-summary-list__value").first()).toHaveText("the Endpoint “Northgate depot desk”, pinned");
      registerCovered("QUERY_BUILDER_ACTIONS", "pin-node-from-search");
    });
  });

  test("PK3: a second part linked to nothing is named in the error summary when the pattern is counted", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await addPart(page, "E");
      await addPart(page, "E");
      await press(page, page.getByRole("button", { name: "Count the matches" }));
      await expect(page.getByRole("alert")).toContainText("Part b is not linked to the first part. Pin it to a known item, or link it to a part already in the pattern.");
      registerCovered("QUERY_BUILDER_ACTIONS", "second-root-needs-pinning-announced");
    });
  });

  test("PK4: a part is removed, and its links with it", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await addPart(page, "P");
      await addPart(page, "O");
      await link(page, "a", "P", "b");
      await expect(page.locator("#pattern-links dd").first()).toHaveText("a is linked to b by Placed");
      await press(page, page.getByRole("button", { name: "Remove part a" }));
      await expect(parts(page)).toHaveText(["b"]);
      await expect(page.locator("#pattern-links dd")).toHaveCount(0);
      registerCovered("QUERY_BUILDER_ACTIONS", "delete-focused-pattern-element");
    });
  });

  test("PK5: a condition is added to a part by its property and value, and removed", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await addPart(page, "O");
      await tabTo(page, page.locator("#condition-property-a"));
      await chooseHere(page, "s");
      await page.keyboard.press("Tab");
      await page.keyboard.type("open");
      await page.keyboard.press("Enter");
      await expect(page.locator("#pattern-parts dd.govuk-summary-list__value").first()).toHaveText("an Order, where status is “open”");
      registerCovered("QUERY_BUILDER_ACTIONS", "add-condition-to-pattern-node");
      await press(page, page.getByRole("button", { name: "Remove the condition on status of part a" }));
      await expect(page.locator("#pattern-parts dd.govuk-summary-list__value").first()).toHaveText("an Order");
      registerCovered("QUERY_BUILDER_ACTIONS", "remove-condition-from-pattern-node");
    });
  });

  test("PK6: B19's pattern drawn by keyboard is counted first, then run, and its items listed", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await drawB19(page);
      await expect(page.getByRole("button", { name: "Run the pattern" })).toHaveCount(0);
      await press(page, page.getByRole("button", { name: "Count the matches" }));
      await expect(page.locator("#pattern-count")).toHaveText("About 4 items");
      registerCovered("QUERY_BUILDER_ACTIONS", "run-preview");
      await press(page, page.getByRole("button", { name: "Run the pattern" }));
      const table = page.getByRole("table", { name: "4 items: 3 found and the pinned Endpoint" });
      await expect(table.getByRole("rowheader")).toHaveText(["Northgate depot desk pinned", "Dock office line", "Haulage dispatch", "Pallet yard phone"]);
      registerCovered("QUERY_BUILDER_ACTIONS", "submit-run");
      await press(page, page.getByRole("button", { name: "Add these to the case's graph" }));
      await expect(page.getByRole("status")).toContainText("The 4 items are on the case's graph.");
    });
  });

  test("PK7: the pattern is saved under a name, and a saved pattern is loaded with its pinned parts named", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await findAndPin(page, "Northgate depot desk");
      await tabTo(page, page.getByRole("textbox", { name: "Name for the pattern" }));
      await page.keyboard.type("Depot desk");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toHaveText("Saved as version 1.");
      registerCovered("QUERY_BUILDER_ACTIONS", "save-pattern");
      await page.goto(`${base}/cases/patterns?case=c-northgate`);
      await press(page, page.getByRole("link", { name: "Load Common contacts" }));
      await expect(page.locator("#pattern-parts dd.govuk-summary-list__value").nth(1)).toHaveText("the Endpoint “Harbour supplies desk”, pinned");
      registerCovered("QUERY_BUILDER_ACTIONS", "load-saved-pattern");
    });
  });

  // *Ask to search* (slice GA1f, the part GG4i1's brief called GG4i1b, retired; scenario PQ35): the form reached and sent by keys alone,
  // the page then opening at the pattern's heading, so the next stop is the drawn pattern's first control.
  test("PK9: a question is asked by keys alone, the proposal drawn, and the next stop is the pattern's first control", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await tabTo(page, page.getByRole("textbox", { name: "Your question" }));
      await page.keyboard.type(ASKED);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Propose a pattern" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#pattern-proposed")).toContainText("Proposed by this deployment's own model, local-model, from your question. Check it before you run it.");
      await expect(parts(page)).toHaveText(["a", "b", "c"]);
      await expect(page).toHaveURL(/#pattern-heading$/);
      // The page loaded whole first: the browser moves its starting point to the fragment as it loads.
      await page.waitForLoadState("load");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Remove the condition on name of part a" })).toBeFocused();
      await expect(page.getByRole("button", { name: "Run the pattern" })).toHaveCount(0);
      registerCovered("QUERY_BUILDER_ACTIONS", "ask-to-search-propose-pattern");
    });
  });

  test("PK10: the pattern a proposal replaced is restored by keys alone", async ({ page }) => {
    await withPatterns(assets, async (base) => {
      await openBuilder(page, base);
      await addPart(page, "P");
      await tabTo(page, page.getByRole("textbox", { name: "Your question" }));
      await page.keyboard.type(ASKED);
      await page.keyboard.press("Enter");
      await expect(parts(page)).toHaveText(["a", "b", "c"]);
      await page.waitForLoadState("load");
      // Reached by Tab alone (rule 13). A single Tab raced the page's own placing of the focus on <main> after the answer (failed two
      // runs in three on 2 December 2026, batch 2); tabbing until it holds the focus proves the same reach without the race.
      await press(page, page.getByRole("button", { name: "Restore the previous pattern" }));
      await expect(parts(page)).toHaveText(["a"]);
      await expect(page.locator("#pattern-parts dd.govuk-summary-list__value").first()).toHaveText("a Person");
      await expect(page.getByRole("button", { name: "Restore the previous pattern" })).toHaveCount(0);
      registerCovered("QUERY_BUILDER_ACTIONS", "restore-the-previous-pattern-after-ask");
    });
  });
});

test("PK8: every query builder action the page offers was proved by a case above", () => {
  assertAllCovered("QUERY_BUILDER_ACTIONS", OFFERED_PATTERN_ACTIONS);
});
