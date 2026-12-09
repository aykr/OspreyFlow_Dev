// The GOV.UK tree's boards page with scripts switched off (slice GG4a; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13; scenario
// BD15), and its three writes (slice GG4c; BD29): the same pages, the same stops in the same order, and each link and form still does
// what it says, because the page needs no script.
// `../keyboard/boards.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
// Told apart by the element, not its words: the case bar's words box and the new-board name are both "input: " (0.7.5 batch 8).
import { patternTabOrder as tabOrder } from "../patternsServer.js";
import type { Assets } from "../helpServer.js";
import { BOARD_TAB_ORDER, DRAWS, DRAW_LIST_TAB_ORDER, EMPTY_PATH, LIST_TAB_ORDER, QUAY_PATH, VIEW_WORLD, openBoards, withBoards } from "../boardsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the boards page with scripts switched off", () => {
  test("BO1: both pages are complete and their stops come in the same order", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base);
      await expect(page.getByRole("table", { name: "Whiteboards in this case" }).getByRole("row")).toHaveCount(3);
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);
      await openBoards(page, base, QUAY_PATH);
      await expect(page.getByRole("heading", { level: 2, name: "Quay sketch", exact: true })).toBeVisible();
      await expect(page.getByRole("table", { name: "Drawn items on this board" })).toBeVisible();
      await expect(page.getByRole("table", { name: "Loaded items on this board" })).toBeVisible();
      await expect(page.getByRole("table", { name: "Links on this board" })).toBeVisible();
      // The board's picture is written by the server (GG4e1; scenario BD54): there with no script, and no stop of its own.
      await expect(page.getByRole("img", { name: "A picture of the board; the same items and links are in the tables below" })).toBeVisible();
      await expect(page.locator(".board-picture__item")).toHaveCount(2);
      expect(await tabOrder(page)).toEqual(BOARD_TAB_ORDER);
    });
  });

  test("BO2: a board's link and every way back work by Enter with no script", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base);
      await page.getByRole("link", { name: "Empty start" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "Empty start", exact: true })).toBeVisible();
      await expect(page.getByText("No items are shown on this board.")).toBeVisible();
      await page.getByRole("link", { name: "Back to this case's boards" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "Whiteboards in this case", exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Back to this case" }).focus();
      await page.keyboard.press("Enter");
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
      await page.getByRole("link", { name: "Whiteboards in this case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "Whiteboards in this case", exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });

  test("BO3: a board is made, shared and deleted by its forms, each by Enter, with no script", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base);
      expect(await tabOrder(page)).toEqual(DRAW_LIST_TAB_ORDER);
      await page.getByRole("textbox", { name: "Board name" }).focus();
      await page.keyboard.type("Supply routes");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "Supply routes", exact: true })).toBeVisible();
      await openBoards(page, base, EMPTY_PATH);
      await page.getByRole("button", { name: "Share with the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("definition").first()).toHaveText("Visible to everyone in the case");
      await page.getByRole("link", { name: "Delete this board" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Delete this board?");
      await page.getByRole("button", { name: "Delete board" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("The board was deleted.");
      await expect(page.getByRole("link", { name: "Supply routes" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Empty start" })).toHaveCount(0);
    }, DRAWS);
  });

  test("BO3b: with no script and a saved view in the case, the form offers none, and a board is made blank (FC1; REQ-071's view went)", async ({ page }) => {
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base);
        await expect(page.getByText("Night berths")).toHaveCount(0);
        await page.getByRole("textbox", { name: "Board name" }).fill("From the berths");
        await page.getByRole("button", { name: "Make the board" }).click();
        await expect(page.getByRole("heading", { level: 2, name: "From the berths", exact: true })).toBeVisible();
        await expect(page.getByRole("table", { name: "Loaded items on this board" })).toHaveCount(0);
      },
      DRAWS,
      VIEW_WORLD(),
    );
  });

  test("BO4: drawing completes by its forms with no script: an item added, then withdrawn after asking (slice GG4d, BD45)", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, `${QUAY_PATH}&add=item&type=Organisation`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("New Organisation");
      await page.getByRole("textbox", { name: "The organisation's name" }).focus();
      await page.keyboard.type("Harbour Lines Ltd");
      await page.getByRole("radio", { name: "OFFICIAL" }).focus();
      await page.keyboard.press("Space");
      for (const [part, grade] of [["Source", "B"], ["Intelligence", "2"], ["Handling", "1"]] as const) {
        // A grade's parts are radios since 0.7.5 (batch 3, REQ-006).
        await page.getByRole("group", { name: part, exact: true }).getByRole("radio", { name: grade, exact: true }).focus();
        await page.keyboard.press("Space");
      }
      await page.getByRole("textbox", { name: "Source note" }).focus();
      await page.keyboard.type("Companies register");
      await page.getByRole("button", { name: "Add to board" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Harbour Lines Ltd added to the board, with a watch for it.");
      await page.getByRole("link", { name: "Withdraw Harbour Lines Ltd" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Withdraw Harbour Lines Ltd?");
      await page.getByRole("button", { name: "Withdraw it" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Harbour Lines Ltd withdrawn. It is kept in the audit.");
    }, DRAWS);
  });

  test("BO5: Not the same is decided by its link and its form with no script (slice GG4f1, BD68)", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await page.getByRole("link", { name: "Not the same: Tall man and Tom Mann" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tall man and Tom Mann are not the same?");
      await page.getByRole("button", { name: "Yes, keep them apart" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Kept apart: Tall man and Tom Mann are not the same.");
    }, DRAWS);
  });

  test("BO6: a picture is uploaded by its multipart form with no script (slice GG4f2, BD82)", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, `${QUAY_PATH}&picture=i-k-tall`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("A picture of Tall man");
      await page.getByRole("radio", { name: "OFFICIAL" }).first().focus();
      await page.keyboard.press("Space");
      await page.getByRole("textbox", { name: "Source note" }).focus();
      await page.keyboard.type("Taken at the quay");
      await page.locator("#picture-file").setInputFiles({ name: "harbour.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") });
      await page.getByRole("button", { name: "Upload the picture" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Picture added to Tall man.");
    }, DRAWS);
  });

  test("BO7: two items are submitted as the same by their form with no script (FC8 part 2)", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await page.getByRole("link", { name: "Same as…" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Two items that are the same");
      await page.getByRole("group", { name: "First item", exact: true }).getByRole("radio", { name: "Tall man" }).check();
      await page.getByRole("group", { name: "Second item", exact: true }).getByRole("radio", { name: "Evening Tide" }).check();
      await page.getByRole("button", { name: "Submit as the same" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Submitted as the same, for another person to check.");
    }, DRAWS);
  });

  test("BO8: a link of a new kind is drawn by its form with no script (FC8 part 2)", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, `${QUAY_PATH}&add=link`);
      await page.getByRole("textbox", { name: "Or a new kind of link" }).fill("MET_AT_NIGHT");
      await page.getByRole("textbox", { name: "Why no kind of link fits" }).fill("No kind says they met at night.");
      await page.getByRole("group", { name: "From", exact: true }).getByRole("radio", { name: "Tall man" }).check();
      await page.getByRole("group", { name: "To", exact: true }).getByRole("radio", { name: "Evening Tide" }).check();
      await page.getByRole("textbox", { name: /What the link says|Label/ }).first().fill("Met at night");
      await page.getByRole("group", { name: /marking/i }).getByRole("radio").first().check();
      await page.getByRole("textbox", { name: /Source note/ }).fill("Harbour log");
      for (const [part, grade] of [["Source", "C"], ["Intelligence", "3"], ["Handling", "1"]] as const) {
        await page.getByRole("group", { name: part, exact: true }).getByRole("radio", { name: grade, exact: true }).check();
      }
      await page.getByRole("button", { name: "Draw the link" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Met at night drawn.");
    }, DRAWS);
  });

  test("BO9: an item is added to a board by its form with no script (FC9)", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, "/cases/boards?case=k-harbour&place=k-mann");
      await page.getByRole("group", { name: "Which board", exact: true }).getByRole("radio", { name: "Empty start" }).check();
      await page.getByRole("button", { name: "Add to the board" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Mann added to the board.");
    }, DRAWS);
  });

  test("BO10: evidence is attached by its form with no script (FC9)", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, "/cases/boards?case=k-harbour&board=k-quay&evidence=k-mann");
      await page.getByLabel("File").setInputFiles({ name: "Cell door.png", mimeType: "image/png", buffer: Buffer.from("photo") });
      await page.getByRole("textbox", { name: "What it shows" }).fill("The cell door forced");
      await page.getByRole("group", { name: "Handling marking", exact: true }).getByRole("radio", { name: "OFFICIAL", exact: true }).check();
      for (const [part, grade] of [["Source", "C"], ["Intelligence", "3"], ["Handling", "1"]] as const) {
        await page.getByRole("group", { name: part, exact: true }).getByRole("radio", { name: grade, exact: true }).check();
      }
      await page.getByRole("button", { name: "Attach" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Evidence attached to Mann.");
    }, DRAWS);
  });

  // FE3 (R94): with no script, Arrange is the same form; the module's hint and the drop's form stay hidden and are never a stop; an item
  // added at a place is the address's own (`&x=`, `&y=`), carried to the type's form.
  test("BO8: Arrange, and its Undo, complete by their forms with no script; the hint and the drop's form are not shown; a place in the address reaches the form", async ({ page }) => {
    const layoutCalls: string[] = [];
    const world = { ...(JSON.parse(JSON.stringify(VIEW_WORLD())) as ReturnType<typeof VIEW_WORLD>), layout_calls: layoutCalls };
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        await expect(page.locator("#board-hint")).toBeHidden();
        await expect(page.locator("#board-drop")).toBeHidden();
        const dropFields = page.locator("#board-drop input:not([type='hidden']), #board-drop textarea, #board-drop button");
        expect(await dropFields.count()).toBeGreaterThan(3);
        expect(await dropFields.evaluateAll((els) => els.every((el) => (el as HTMLElement).offsetParent === null))).toBe(true);
        await page.getByRole("radio", { name: "Hierarchy (from the chosen item down)" }).focus();
        await page.keyboard.press("Space");
        await page.getByRole("radio", { name: "Tall man" }).focus();
        await page.keyboard.press("Space");
        await page.getByRole("button", { name: "Arrange", exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("The board is arranged: Hierarchy.");
        expect(layoutCalls).toHaveLength(1);
        const sent = (JSON.parse(layoutCalls[0] as string) as { positions: Record<string, { y: number }> }).positions;
        expect(sent["k-tall"]?.y).toBeLessThan(sent["k-vessel"]?.y as number);
        // The owner's ruling (a) of 6 December: Undo is a plain form too. It puts back the places the board had, once.
        await expect(page.locator("#board-undo")).toContainText("Undo puts the board back as it was before Hierarchy.");
        await page.getByRole("button", { name: "Undo", exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("Undone: the board is back as it was before Hierarchy.");
        expect(layoutCalls).toHaveLength(2);
        await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
        await openBoards(page, base, `${QUAY_PATH}&add=item&x=0.4&y=0.7`);
        await page.getByRole("link", { name: "Person", exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("form input[name='x']")).toHaveValue("0.4");
        await expect(page.locator("form input[name='y']")).toHaveValue("0.7");
      },
      DRAWS,
      world,
    );
  });
});
