// The GOV.UK tree's boards page by keyboard alone, with scripts on (slice GG4a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4; scenario
// BD14), and its three writes (slice GG4c; BD28: one case for each of making, sharing and deleting). For a reader offered no write the
// page's only actions are links, so the cases that prove it are the tab order through each page (every stop a native one, in the page's
// own order, the skip link first, the tables with no stop of their own) and that each link does what it says when activated by Enter: a board's name opens it, the way back returns to the case's boards and then to the case, Home is Home
// (the case's own link to its boards, followed here too, is also `cases.spec.ts` CK2's). No `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree against a fixture
// Conduit that refuses what the real routes refuse.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_BOARD_ACTIONS } from "../../../modules/board/move.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
// Told apart by the element, not its words: the case bar's words box and the new-board name are both "input: " (0.7.5 batch 8).
import { patternTabOrder as tabOrder } from "../patternsServer.js";
import type { Assets } from "../helpServer.js";
import { BOARD_TAB_ORDER, CONFIRM_TAB_ORDER, DRAWS, DRAW_BOARD_TAB_ORDER, DRAW_LIST_TAB_ORDER, EMPTY_PATH, LIST_TAB_ORDER, QUAY_PATH, VIEW_WORLD, openBoards, withBoards } from "../boardsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Tab, from wherever the page starts, until the target holds the focus: by the keyboard alone, never by a script's focus. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

/** With the focus on a radio group (Tab lands on its first radio when none is chosen), the arrow key moves until `choice` is the one
 * focused, and Space chooses it: a short choice is radios since 0.7.5 (batch 3, REQ-006). */
async function chooseRadio(page: Page, group: string, choice: string): Promise<void> {
  const radio = page.getByRole("group", { name: group, exact: true }).getByRole("radio", { name: choice, exact: true });
  for (let i = 0; i < 10; i += 1) {
    if (await radio.evaluate((element) => element === document.activeElement)) {
      await page.keyboard.press("Space");
      await expect(radio).toBeChecked();
      return;
    }
    await page.keyboard.press("ArrowDown");
  }
  throw new Error(`the arrow key never reached ${choice} in ${group}`);
}

test.describe("the boards page with scripts", () => {
  test("BK1: Tab reaches the skip link, the sign-out, each board's link and the ways back, in the page's order; the table adds no stop", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Whiteboards in this case");
      await expect(page.getByRole("table", { name: "Whiteboards in this case" }).getByRole("row")).toHaveCount(3);
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);
    });
  });

  test("BK2: Enter on a board's name opens it; its stops come in order; Enter on the ways back returns to the boards, then the case", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.getByRole("link", { name: "Quay sketch" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour&board=k-quay$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quay sketch");
      await expect(page.getByRole("table", { name: "Links on this board" }).getByRole("rowheader")).toHaveText(["Boards at night"]);
      // The board's picture (GG4e1; scenario BD54) is one image above the tables: no stop of its own, and no action to reach.
      await expect(page.getByRole("img", { name: "A picture of the board; the same items and links are in the tables below" })).toBeVisible();
      expect(await tabOrder(page)).toEqual(BOARD_TAB_ORDER);
      registerCovered("BOARD_ACTIONS", "open-a-board-from-the-boards-list-by-keyboard");
      await page.getByRole("link", { name: "Back to this case's boards" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour$`));
      registerCovered("BOARD_ACTIONS", "go-back-to-the-boards-by-keyboard");
      await page.getByRole("link", { name: "Back to this case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
      // And from the case's page, its link to its boards brings the reader back to them.
      await page.getByRole("link", { name: "Whiteboards in this case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Whiteboards in this case");
    });
  });

  test("BK3: the landmarks are there, and each table is one a reader can move through by its headers", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, "/cases/boards?case=k-harbour&board=k-quay");
      await expect(page.getByRole("banner")).toHaveCount(1);
      await expect(page.getByRole("main")).toHaveCount(1);
      const drawn = page.getByRole("table", { name: "Drawn items on this board" });
      // Since GG4f1, whether each is watched.
      await expect(drawn.getByRole("columnheader")).toHaveText(["Item", "Type", "Marking", "Grading", "Watched"]);
      await expect(page.getByRole("table", { name: "Links on this board" }).getByRole("columnheader")).toHaveText(["Link", "Type", "From", "To", "Drawn or loaded", "Marking", "Grading"]);
      await expect(drawn.getByRole("rowheader")).toHaveText([/^Tall man\s*Drawn, not loaded$/]);
      const loaded = page.getByRole("table", { name: "Loaded items on this board" });
      await expect(loaded.getByRole("rowheader")).toHaveText([/^Evening Tide\s*A dataset this case reads: a live reference, not editable here$/]);
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });

  // Slice GG4c: each write, by keyboard alone from the page's own tab order, to the page the write leads to.
  test("BK4: a board is made by keyboard: a wrong name is said, its link goes to the field, and Enter makes the board", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base);
      expect(await tabOrder(page)).toEqual(DRAW_LIST_TAB_ORDER);
      await openBoards(page, base);
      await tabTo(page, page.getByRole("button", { name: "Make the board" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("There is a problem");
      await tabTo(page, page.getByRole("link", { name: "Enter a board name of 1 to 200 characters" }));
      await page.keyboard.press("Enter");
      // A link to a field's own id puts the focus on the field, with no script.
      const field = page.getByRole("textbox", { name: "Board name" });
      await expect(field).toBeFocused();
      await page.keyboard.type("Supply routes");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Make the board" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour&board=b-made-1$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Supply routes");
      registerCovered("BOARD_ACTIONS", "make-a-blank-board-by-keyboard");
    }, DRAWS);
  });

  // 0.7.5 batch 3, REQ-071 (rule 13): starting a board from a saved view, by keyboard alone. The action has no id of its own in the shared
  // registry (`packages/glass-shared`, not this batch's to edit): the lead is asked to add one, and this case to register it.
  test("BK4b: a board is made from a saved view by keyboard: the arrow keys choose the view, Enter makes it, and its item is on it", async ({ page }) => {
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base);
        await tabTo(page, page.getByRole("textbox", { name: "Board name" }));
        await page.keyboard.type("From the berths");
        // The choice is one tab stop, on the radio chosen (a blank board); the arrow key moves to the view and chooses it.
        await page.keyboard.press("Tab");
        await expect(page.getByRole("radio", { name: "A blank board" })).toBeFocused();
        await page.keyboard.press("ArrowDown");
        await expect(page.getByRole("radio", { name: "The items in the saved view Night berths" })).toBeChecked();
        await tabTo(page, page.getByRole("button", { name: "Make the board" }));
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour&board=b-made-1$`));
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("From the berths");
        await expect(page.getByRole("table", { name: "Loaded items on this board" }).getByRole("rowheader")).toHaveText([/^Evening Tide/]);
      },
      DRAWS,
      VIEW_WORLD(),
    );
  });

  test("BK5: a board is shared by keyboard: Enter on Share with the case shows it shared, with no share left to press", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, EMPTY_PATH);
      expect(await tabOrder(page)).toEqual(DRAW_BOARD_TAB_ORDER);
      await openBoards(page, base, EMPTY_PATH);
      await expect(page.getByText("Sharing cannot be undone.")).toBeVisible();
      await tabTo(page, page.getByRole("button", { name: "Share with the case" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour&board=k-empty$`));
      await expect(page.getByRole("definition").first()).toHaveText("Visible to everyone in the case");
      await expect(page.getByRole("button", { name: "Share with the case" })).toHaveCount(0);
      registerCovered("BOARD_ACTIONS", "share-a-board-with-the-case-by-keyboard");
    }, DRAWS);
  });

  test("BK6: a board is deleted by keyboard: its link asks first, Enter on Delete board deletes it, and the boards say so", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, EMPTY_PATH);
      await tabTo(page, page.getByRole("link", { name: "Delete this board" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Delete this board?");
      expect(await tabOrder(page)).toEqual(CONFIRM_TAB_ORDER);
      await openBoards(page, base, `${EMPTY_PATH}&delete=confirm`);
      await tabTo(page, page.getByRole("button", { name: "Delete board" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour$`));
      await expect(page.getByRole("alert")).toContainText("The board was deleted. What was drawn on it stays in the case.");
      await expect(page.getByRole("link", { name: "Empty start" })).toHaveCount(0);
    }, DRAWS);
  });

  // Slice GG4d (scenario BD45; `CLAUDE.md` rule 13): each drawing action, by keyboard alone, from the board's own tab order to the board
  // that says it was done. A select is chosen by typing its option's first letter, a radio by Space: no mouse and no script's focus.
  test("BK7: an item is added by keyboard: Add an item, its type, its fields typed, Enter, and the board says it was added", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await tabTo(page, page.getByRole("link", { name: "Add an item" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add an item to this board");
      await tabTo(page, page.getByRole("link", { name: "Person" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("New Person");
      await tabTo(page, page.getByRole("textbox", { name: "The person's name" }));
      await page.keyboard.type("J. Ashdown");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: "Family name" })).toBeFocused();
      await page.keyboard.type("Ashdown");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("radio", { name: "OFFICIAL" })).toBeFocused();
      await page.keyboard.press("Space");
      for (const [part, grade] of [["Source", "B"], ["Intelligence", "2"], ["Handling", "1"]] as const) {
        await page.keyboard.press("Tab");
        await expect(page.getByRole("group", { name: part, exact: true }).getByRole("radio").first()).toBeFocused();
        await chooseRadio(page, part, grade);
      }
      await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: "Source note" })).toBeFocused();
      await page.keyboard.type("Gate log, 4 November");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Add to board" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour&board=k-quay$`));
      await expect(page.getByRole("alert")).toContainText("J. Ashdown added to the board, with a watch for it.");
      await expect(page.getByRole("table", { name: "Drawn items on this board" }).getByRole("rowheader")).toHaveText([/^Tall man/, /^J\. Ashdown/]);
    }, DRAWS);
  });

  test("BK8: a link is drawn by keyboard: Draw a link, its type and its two ends chosen by typing, Enter, and the links table holds it", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await tabTo(page, page.getByRole("link", { name: "Draw a link" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Draw a link");
      // The type and the two ends are short choices, so radios (0.7.5, REQ-006): Tab to each group, the arrow key to the choice.
      await tabTo(page, page.getByRole("group", { name: "Type of link", exact: true }).getByRole("radio").first());
      await chooseRadio(page, "Type of link", "OWNS");
      // FC8 part 2: a new kind's name and why come next, left empty for a type chosen.
      await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: "Or a new kind of link" })).toBeFocused();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await chooseRadio(page, "From", "Tall man");
      await page.keyboard.press("Tab");
      await chooseRadio(page, "To", "Evening Tide");
      await page.keyboard.press("Tab");
      await page.keyboard.type("Owns it");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Space");
      for (const [part, grade] of [["Source", "C"], ["Intelligence", "3"], ["Handling", "1"]] as const) {
        await page.keyboard.press("Tab");
        await chooseRadio(page, part, grade);
      }
      await page.keyboard.press("Tab");
      await page.keyboard.type("Harbour log");
      await tabTo(page, page.getByRole("button", { name: "Draw the link" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Owns it drawn.");
      await expect(page.getByRole("table", { name: "Links on this board" }).getByRole("rowheader")).toHaveText(["Boards at night", "Owns it"]);
    }, DRAWS);
  });

  // FC8 part 2 (R94; C-2309; rule 13): Same as…, the graph's Link as the same moved here, by keys alone.
  test("BK14: two items are submitted as the same by keyboard: Same as…, each item by the arrow keys, Enter, and the board says it", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await tabTo(page, page.getByRole("link", { name: "Same as…" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Two items that are the same");
      await tabTo(page, page.getByRole("group", { name: "First item", exact: true }).getByRole("radio").first());
      await chooseRadio(page, "First item", "Tall man");
      await page.keyboard.press("Tab");
      await chooseRadio(page, "Second item", "Evening Tide");
      await tabTo(page, page.getByRole("button", { name: "Submit as the same" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Submitted as the same, for another person to check.");
    }, DRAWS);
  });

  // FC8 part 2 (R94; rule 13): a new kind of link named on the link form, by keys alone.
  test("BK15: a link of a new kind is drawn by keyboard: its name and why typed, its ends by the arrow keys, Enter, and the board says it", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await tabTo(page, page.getByRole("link", { name: "Draw a link" }));
      await page.keyboard.press("Enter");
      await tabTo(page, page.getByRole("textbox", { name: "Or a new kind of link" }));
      await page.keyboard.type("MET_AT_NIGHT");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: "Why no kind of link fits" })).toBeFocused();
      await page.keyboard.type("No kind says they met at night.");
      await page.keyboard.press("Tab");
      await chooseRadio(page, "From", "Tall man");
      await page.keyboard.press("Tab");
      await chooseRadio(page, "To", "Evening Tide");
      await page.keyboard.press("Tab");
      await page.keyboard.type("Met at night");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Space");
      for (const [part, grade] of [["Source", "C"], ["Intelligence", "3"], ["Handling", "1"]] as const) {
        await page.keyboard.press("Tab");
        await chooseRadio(page, part, grade);
      }
      await page.keyboard.press("Tab");
      await page.keyboard.type("Harbour log");
      await tabTo(page, page.getByRole("button", { name: "Draw the link" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Met at night drawn.");
    }, DRAWS);
  });

  // FC9 (R94 (2); rule 13): from the graph or the map to a board, by keys alone: the chooser, then the evidence form.
  test("BK16: an item is added to a board by keyboard: its board chosen by the arrow keys, Enter, and the board says it", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, "/cases/boards?case=k-harbour&place=k-mann");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add Mann to a board");
      await tabTo(page, page.getByRole("group", { name: "Which board", exact: true }).getByRole("radio").first());
      await chooseRadio(page, "Which board", "Empty start");
      await tabTo(page, page.getByRole("button", { name: "Add to the board" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Mann added to the board.");
    }, DRAWS);
  });

  test("BK17: evidence is attached by keyboard: what it shows typed, its marking and grade by the arrow keys, the file at its field", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, "/cases/boards?case=k-harbour&board=k-quay&evidence=k-mann");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Attach evidence to Mann");
      await tabTo(page, page.getByRole("textbox", { name: "What it shows" }));
      await page.keyboard.type("The cell door forced");
      await page.keyboard.press("Tab");
      await chooseRadio(page, "Handling marking", "OFFICIAL");
      for (const [part, grade] of [["Source", "C"], ["Intelligence", "3"], ["Handling", "1"]] as const) {
        await page.keyboard.press("Tab");
        await chooseRadio(page, part, grade);
      }
      // The file last, at its own field: the chooser a browser opens is no page's to drive, so the file is given to the focused field.
      const file = page.getByLabel("File");
      await page.keyboard.press("Tab");
      await expect(file).toBeFocused();
      await file.setInputFiles({ name: "Cell door.png", mimeType: "image/png", buffer: Buffer.from("photo") });
      await tabTo(page, page.getByRole("button", { name: "Attach" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Evidence attached to Mann.");
    }, DRAWS);
  });

  test("BK9: an item is changed by keyboard: its Change link, the label typed over, Enter, and the board says it changed", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await tabTo(page, page.getByRole("link", { name: "Change Tall man" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Change Tall man");
      await tabTo(page, page.getByRole("textbox", { name: "The person's name" }));
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.type("Tall man, limping");
      await tabTo(page, page.getByRole("button", { name: "Save the change" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Tall man, limping changed.");
      await expect(page.getByRole("table", { name: "Drawn items on this board" }).getByRole("rowheader")).toHaveText([/^Tall man, limping/]);
    }, DRAWS);
  });

  test("BK10: an item is withdrawn by keyboard: its Withdraw link asks first, Enter on Withdraw it, and the board names what went", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await tabTo(page, page.getByRole("link", { name: "Withdraw Tall man" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Withdraw Tall man?");
      await tabTo(page, page.getByRole("button", { name: "Withdraw it" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Tall man withdrawn, with 1 link drawn to it (Boards at night). It is kept in the audit.");
      await expect(page.getByRole("table", { name: "Drawn items on this board" })).toHaveCount(0);
    }, DRAWS);
  });

  // Slice GG4f1 (scenario BD68; rule 13): a decision of Looks like a loaded item, by keyboard alone, from its link to the board that says it.
  test("BK11: Same is decided by keyboard: its link asks first, Enter on the button keeps the link, and the board says so", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await expect(page.getByText("Tall man may be the same as Tom Mann, an item in the case's data (a name alike, 80%)")).toBeVisible();
      await tabTo(page, page.getByRole("link", { name: "Same: Tall man is Tom Mann" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tall man is Tom Mann?");
      await tabTo(page, page.getByRole("button", { name: "Yes, they are the same" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour&board=k-quay$`));
      await expect(page.getByRole("alert")).toContainText("Kept: Tall man is Tom Mann. Nothing is merged.");
      await expect(page.getByText("No drawn item on this board looks like an item already in the case's data.")).toBeVisible();
    }, DRAWS);
  });

  // Slice GG4f2 (scenario BD82; rule 13): a picture uploaded by keyboard alone. The file chooser is the platform's own window, so the
  // test gives the focused file field its file as that window would; every other step is a key.
  test("BK12: a picture is uploaded by keyboard: Picture, the marking by Space, the note typed, the file given, Enter, and the board shows it", async ({ page }) => {
    await withBoards(assets, async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await tabTo(page, page.getByRole("link", { name: "Picture Tall man" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("A picture of Tall man");
      await tabTo(page, page.getByRole("radio", { name: "OFFICIAL" }).first());
      await page.keyboard.press("Space");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: "Source note" })).toBeFocused();
      await page.keyboard.type("Taken at the quay");
      await page.keyboard.press("Tab");
      const file = page.locator("#picture-file");
      await expect(file).toBeFocused();
      await file.setInputFiles({ name: "harbour.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") });
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Upload the picture" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Picture added to Tall man.");
      await expect(page.getByRole("img", { name: "Picture of Tall man" })).toHaveCount(1);
    }, DRAWS);
  });
});

// I7 on the board page (slice GG4e2; scenario BD113): every `BOARD_ACTIONS` id the page offers was proved by a case, here or in
// `board-module.spec.ts` (which runs before this file). The ids it does not offer are tabled in `pageRegistries.ts`.
test("BK11: every board action the page offers was proved by a case above", () => {
  assertAllCovered("BOARD_ACTIONS", OFFERED_BOARD_ACTIONS);
});
