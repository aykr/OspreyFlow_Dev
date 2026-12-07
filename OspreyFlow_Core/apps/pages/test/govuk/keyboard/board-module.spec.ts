// The GOV.UK tree's board page with its module, by keyboard alone (slice GG4e2; `CLAUDE.md` rule 13; ADR-143 C6 and C7; scenario BD102,
// BD105, BD108 and BD109): the board's creator moves an item by the arrow keys and the move is kept, once, after the pause; a refused move
// is put back and said; Enter on an item and Enter on another opens GG4d's Draw a link form with both ends chosen; a reader who did not
// make the board has no item to stop on. No `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree against
// the boards fixture, which refuses a move as the layout route does. `boards.spec.ts`, which runs after this file, asserts every
// `BOARD_ACTIONS` id the page offers was proved.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { PROVED_IN_BOARD_MODULE_SPEC } from "./boardActionsProved.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { DRAWS, KEYBOARD_WORLD, QUAY_PATH, openBoards, withBoards } from "../boardsServer.js";
import type { BoardsWorld } from "../boardsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** A world of its own for each case: the fixture keeps each move on the board it is given. */
const fresh = (more: Partial<BoardsWorld> = {}): BoardsWorld & { layout_calls: string[] } => ({ ...(JSON.parse(JSON.stringify(KEYBOARD_WORLD)) as BoardsWorld), layout_calls: [], ...more });
const item = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label}\\b`) });
const xOf = async (page: Page, label: string): Promise<number> => Number(await item(page, label).getAttribute("x"));

test.describe("the board module with scripts", () => {
  test("BM1: the creator moves an item by the arrow keys; one move is kept after the pause, and the board shows it there again", async ({ page }) => {
    const world = fresh();
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        const before = await xOf(page, "Evening Tide");
        await item(page, "Evening Tide").focus();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Shift+ArrowRight");
        await expect.poll(() => xOf(page, "Evening Tide")).toBe(before + 8 + 8 + 40);
        await expect.poll(() => world.layout_calls.length, { timeout: 5_000 }).toBe(1);
        expect(Object.keys((JSON.parse(world.layout_calls[0] as string) as { positions: Record<string, unknown> }).positions)).toEqual(["k-vessel"]);
        await page.reload();
        await expect.poll(() => xOf(page, "Evening Tide")).toBe(before + 56);
        registerCovered("BOARD_ACTIONS", "move-an-item-by-the-arrow-keys");
      },
      DRAWS,
      world,
    );
  });

  test("BM2: a refused move is put back where it was, and the live region says it was not kept", async ({ page }) => {
    const world = fresh({ layout_answer: { status: 404, body: { error: "board_not_found" } } });
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        const before = await xOf(page, "Evening Tide");
        await item(page, "Evening Tide").focus();
        await page.keyboard.press("ArrowDown");
        await expect(page.locator("#board-moves")).toHaveText("Evening Tide was not moved: the board did not keep it. It is back where it was.", { timeout: 5_000 });
        expect(await xOf(page, "Evening Tide")).toBe(before);
      },
      DRAWS,
      world,
    );
  });

  test("BM3: Enter on an item, Tab to another and Enter opens Draw a link with both ends chosen; nothing is sent", async ({ page }) => {
    const world = fresh();
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        await item(page, "Evening Tide").focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#board-moves")).toHaveText("Drawing a link from Evening Tide: move to the other item and press Enter, or press Escape to stop.");
        await page.keyboard.press("Tab");
        await expect(item(page, "Tall man")).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/add=link&source=k-vessel&target=k-tall$/);
        // The ends are radios since 0.7.5 (batch 3, REQ-006: a short choice), each end chosen.
        await expect(page.getByRole("group", { name: "From", exact: true }).getByRole("radio", { name: "Evening Tide", exact: true })).toBeChecked();
        await expect(page.getByRole("group", { name: "To", exact: true }).getByRole("radio", { name: "Tall man", exact: true })).toBeChecked();
        expect(world.layout_calls).toEqual([]);
        registerCovered("BOARD_ACTIONS", "draw-a-link-from-the-selected-item-by-keyboard");
      },
      DRAWS,
      world,
    );
  });

  // FE3 (R94): the board made easier to draw on, by keyboard. N on an item is the double-click's way: GG4d's choice of type with the place
  // a row below the item, carried to the type's form; Arrange is a form of radios and a button; a picture, the drop's way, is the item's
  // own picture page by its link.
  test("BM5: N on an item opens the choice of type with the place beside it, and Enter on a type keeps the place to the form", async ({ page }) => {
    const world = fresh();
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        await expect(page.locator("#board-hint")).toBeVisible();
        const x = await item(page, "Tall man").evaluate((el) => Number(el.getAttribute("x")) + Number(el.getAttribute("width")) / 2);
        const y = await item(page, "Tall man").evaluate((el) => Number(el.getAttribute("y")) + Number(el.getAttribute("height")) / 2);
        await item(page, "Tall man").focus();
        await page.keyboard.press("n");
        const fx = Math.round((x / 960) * 1000) / 1000;
        const fy = Math.round(((y + 64) / 480) * 1000) / 1000;
        await expect(page).toHaveURL(new RegExp(`&add=item&x=${fx}&y=${fy}$`));
        const person = page.getByRole("link", { name: "Person", exact: true });
        await person.focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`&add=item&type=Person&x=${fx}&y=${fy}$`));
        await expect(page.locator("form input[name='x']")).toHaveValue(String(fx));
        await expect(page.locator("form input[name='y']")).toHaveValue(String(fy));
        expect(world.layout_calls).toEqual([]);
        registerCovered("BOARD_ACTIONS", "add-an-item-beside-another-by-the-n-key");
      },
      DRAWS,
      world,
    );
  });

  test("BM6: Arrange by keyboard: Circle chosen by an arrow, the button by Tab and Enter; one move of every item, and the board says so", async ({ page }) => {
    const world = fresh();
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        // The item chosen on the board is Hierarchy's top item (the FE3 review's S6).
        const topGroup = page.getByRole("group", { name: "Item at the top, for Hierarchy", exact: true });
        await expect(topGroup.getByRole("radio", { name: "Evening Tide" })).toBeChecked();
        await item(page, "Tall man").focus();
        await expect(topGroup.getByRole("radio", { name: "Tall man" })).toBeChecked();
        const tidy = page.getByRole("group", { name: "Arrange", exact: true }).getByRole("radio", { name: "Tidy (a grid)" });
        await expect(tidy).toBeChecked();
        await tidy.focus();
        for (let i = 0; i < 4; i += 1) await page.keyboard.press("ArrowRight");
        await expect(page.getByRole("radio", { name: "Circle" })).toBeChecked();
        for (let i = 0; i < 2; i += 1) await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Arrange", exact: true })).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("The board is arranged: Circle.");
        expect(world.layout_calls).toHaveLength(1);
        expect(Object.keys((JSON.parse(world.layout_calls[0] as string) as { positions: Record<string, unknown> }).positions).sort()).toEqual(["k-tall", "k-vessel"]);
        registerCovered("BOARD_ACTIONS", "arrange-the-board-by-keyboard");
      },
      DRAWS,
      world,
    );
  });

  test("BM7: a picture by keyboard, the drop's way: the item's Picture link by Enter, the marking by Space, the note typed, the file chosen, Upload by Enter", async ({ page }) => {
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        await page.getByRole("link", { name: "Picture Tall man" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("A picture of Tall man");
        await page.getByRole("radio", { name: "OFFICIAL" }).first().focus();
        await page.keyboard.press("Space");
        await page.getByRole("textbox", { name: "Source note" }).focus();
        await page.keyboard.type("Taken at the quay");
        // The file chooser is the browser's own: the walk hands it the file, as a reader choosing one would.
        await page.locator("#picture-file").setInputFiles({ name: "harbour.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") });
        await page.getByRole("button", { name: "Upload the picture" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("Picture added to Tall man.");
        registerCovered("BOARD_ACTIONS", "add-a-picture-to-a-drawn-item-by-keyboard");
      },
      DRAWS,
      fresh(),
    );
  });

  // The owner's ruling of 6 December ((a) and (b)): Ctrl+Z undoes the last Arrange or Add, one step; Delete on one's own item opens its
  // Withdraw page, the confirmation its link opens.
  test("BM8: Ctrl+Z after Arrange puts the board back in one write; a second does nothing; Ctrl+Z after an Add withdraws the item", async ({ page }) => {
    const world = fresh();
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        const before = await xOf(page, "Evening Tide");
        await page.getByRole("radio", { name: "Circle" }).focus();
        await page.keyboard.press("Space");
        await page.getByRole("button", { name: "Arrange", exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("The board is arranged: Circle.");
        expect(await xOf(page, "Evening Tide")).not.toBe(before);
        // The review's M1: Ctrl+Z in a text field is the field's own undo, never the board's, while a step is kept.
        const search = page.locator("#case-bar-q");
        await search.focus();
        await page.keyboard.type("harbour");
        await page.keyboard.press("Control+z");
        await expect(search).toHaveValue("");
        await page.waitForTimeout(500);
        expect(world.layout_calls).toHaveLength(1);
        await expect(page.getByRole("alert")).toContainText("The board is arranged: Circle.");
        await expect(page.locator("#board-undo")).toBeVisible();
        // The review's S2: Ctrl+Z pressed again, or held, while Undo is on its way sends it once. The first is held at the browser until
        // the second press is made, so the second always meets it in flight.
        const undos: string[] = [];
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route(/\/cases\/boards\?/, async (route) => {
          const r = route.request();
          if (r.method() === "POST" && (r.postData() ?? "").includes("action=undo")) {
            undos.push(r.url());
            await held;
          }
          await route.continue();
        });
        await item(page, "Evening Tide").focus();
        await page.keyboard.down("Control");
        await page.keyboard.press("z");
        await expect.poll(() => undos.length).toBe(1);
        await page.keyboard.down("z");
        await page.keyboard.down("z");
        await page.keyboard.up("z");
        await page.keyboard.press("z");
        await page.keyboard.up("Control");
        await page.waitForTimeout(300);
        expect(undos).toHaveLength(1);
        release();
        await expect(page.getByRole("alert")).toContainText("Undone: the board is back as it was before Circle.");
        await page.unroute(/\/cases\/boards\?/);
        expect(world.layout_calls).toHaveLength(2);
        expect(await xOf(page, "Evening Tide")).toBe(before);
        // One step: nothing more is kept, so Ctrl+Z sends nothing and says so.
        await item(page, "Evening Tide").focus();
        await page.keyboard.press("Control+z");
        await expect(page.locator("#board-moves")).toHaveText("There is nothing to undo.");
        expect(world.layout_calls).toHaveLength(2);
        // An Add by N and the type's form, then Ctrl+Z: the item is withdrawn, by its own withdrawal.
        await item(page, "Tall man").focus();
        await page.keyboard.press("n");
        await page.getByRole("link", { name: "Person", exact: true }).focus();
        await page.keyboard.press("Enter");
        await page.getByRole("textbox", { name: "The person's name" }).focus();
        await page.keyboard.type("Watchman");
        await page.getByRole("textbox", { name: "Family name" }).focus();
        await page.keyboard.type("Watch");
        await page.getByRole("radio", { name: "OFFICIAL" }).first().focus();
        await page.keyboard.press("Space");
        for (const part of ["Source", "Intelligence", "Handling"]) {
          await page.getByRole("group", { name: part, exact: true }).getByRole("radio").first().focus();
          await page.keyboard.press("Space");
        }
        await page.getByRole("textbox", { name: "Source note" }).focus();
        await page.keyboard.type("Gate log");
        await page.getByRole("button", { name: "Add to board" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("Watchman added to the board");
        await item(page, "Watchman").focus();
        await page.keyboard.press("Control+z");
        await expect(page.getByRole("alert")).toContainText("Undone: Watchman is withdrawn.");
        await expect(item(page, "Watchman")).toHaveCount(0);
        registerCovered("BOARD_ACTIONS", "undo-the-last-arrange-or-add-by-ctrl-z");
      },
      DRAWS,
      world,
    );
  });

  test("BM9: Delete on one's own item opens its Withdraw page and Enter on Withdraw it takes it off; Delete on a loaded item does nothing", async ({ page }) => {
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        // The review's S3: Backspace is Delete too (a Mac's delete key), as the prototype has it; in a text field it is the field's own.
        const search = page.locator("#case-bar-q");
        await search.focus();
        await page.keyboard.type("ab");
        await page.keyboard.press("Backspace");
        await expect(search).toHaveValue("a");
        await expect(page.getByRole("heading", { level: 2, name: "Quay sketch", exact: true })).toBeVisible();
        await item(page, "Tall man").focus();
        await page.keyboard.press("Backspace");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Withdraw Tall man?");
        await page.goBack();
        await expect(page.getByRole("heading", { level: 2, name: "Quay sketch", exact: true })).toBeVisible();
        await item(page, "Evening Tide").focus();
        await page.keyboard.press("Delete");
        await expect(page.getByRole("heading", { level: 2, name: "Quay sketch", exact: true })).toBeVisible();
        await expect(item(page, "Evening Tide")).toBeFocused();
        await item(page, "Tall man").focus();
        await page.keyboard.press("Delete");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Withdraw Tall man?");
        await page.getByRole("button", { name: "Withdraw it" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("Tall man withdrawn");
        await expect(item(page, "Tall man")).toHaveCount(0);
        registerCovered("BOARD_ACTIONS", "withdraw-an-own-item-by-the-delete-key");
      },
      DRAWS,
      fresh(),
    );
  });

  // The review's S1: a move kept after an Arrange is the last thing done, so the Arrange is no longer Undo's.
  test("BM10: an arrow-key move kept after Arrange leaves nothing to undo: Ctrl+Z sends nothing and says so", async ({ page }) => {
    const world = fresh();
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        await page.getByRole("button", { name: "Arrange", exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("The board is arranged: Tidy.");
        await item(page, "Evening Tide").focus();
        await page.keyboard.press("ArrowRight");
        await expect.poll(() => world.layout_calls.length, { timeout: 5_000 }).toBe(2);
        await expect(page.locator("#board-undo")).toHaveCount(0);
        await page.keyboard.press("Control+z");
        await expect(page.locator("#board-moves")).toHaveText("There is nothing to undo.");
        await page.waitForTimeout(300);
        expect(world.layout_calls).toHaveLength(2);
      },
      DRAWS,
      world,
    );
  });

  test("BM4: Escape stops a link before its second end; a reader who did not make the board has no item to stop on", async ({ page }) => {
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        await item(page, "Evening Tide").focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Escape");
        await expect(page.locator("#board-moves")).toHaveText("No link drawn.");
        await expect(page).toHaveURL(new RegExp(`${QUAY_PATH.replace(/[?]/g, "\\?")}$`));
      },
      DRAWS,
      fresh(),
    );
    const other = fresh();
    for (const board of other.boards) board.created_by = "acct-someone-else";
    await withBoards(
      assets,
      async (base) => {
        await openBoards(page, base, QUAY_PATH);
        await expect(page.locator("svg.board-picture")).toBeVisible();
        await expect(page.locator("svg.board-picture [tabindex]")).toHaveCount(0);
        await expect(page.getByRole("button", { name: /^Evening Tide\b/ })).toHaveCount(0);
      },
      DRAWS,
      other,
    );
  });
});

// I7 for the drawing module's own actions (C-0414): every `BOARD_ACTIONS` id this file proves was proved by a case above, checked here, in
// this file's own run, so it holds alone or in any order (`boards.spec.ts` BK11 checks its own list; BD113 holds the two together).
test("BM11: every board action this file proves was proved by a case above", () => {
  assertAllCovered("BOARD_ACTIONS", PROVED_IN_BOARD_MODULE_SPEC);
});
