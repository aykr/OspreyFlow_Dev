// The GOV.UK tree's board page with its module, by keyboard alone (slice GG4e2; `CLAUDE.md` rule 13; ADR-143 C6 and C7; scenario BD102,
// BD105, BD108 and BD109): the board's creator moves an item by the arrow keys and the move is kept, once, after the pause; a refused move
// is put back and said; Enter on an item and Enter on another opens GG4d's Draw a link form with both ends chosen; a reader who did not
// make the board has no item to stop on. No `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree against
// the boards fixture, which refuses a move as the layout route does. `boards.spec.ts`, which runs after this file, asserts every
// `BOARD_ACTIONS` id the page offers was proved.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { registerCovered } from "../../../../provedActions.js";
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
