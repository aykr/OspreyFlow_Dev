// The saved view page by keyboard alone, with scripts on (slice GG2b; `CLAUDE.md` rule 13; scenario GV13): one case for each read-only canvas
// action the page offers (`OFFERED_ACTIONS`, each a `CANVAS_ACTIONS` id), each proving its action end to end and calling `registerCovered`
// where it does, and a last case that checks every offered id was proved (`assertAllCovered`), so an offered action with no case fails
// here and not in a reader's hands. No `page.mouse`, no `.click()`: focus moves by Tab, and each key is pressed on the canvas.
//
// What a case reads is what a reader is told: the selected item's panel, the live region and the canvas's own camera figure
// (`data-camera-ratio`), never an id.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_ACTIONS } from "../../../server/views/savedViewWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { GRAPH_TAB_ORDER, READY, SMALL_PATH, openView, stops, withSavedView } from "../savedViewServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Tab, from wherever the page starts, until the target holds the focus: by the keyboard alone. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The saved view as a graph" });
const label = (page: Page): Locator => page.locator("#saved-view-panel-label");
const ratio = async (page: Page): Promise<number> => Number(await canvasOf(page).getAttribute("data-camera-ratio"));

/** The page open and drawn, and the canvas focused by Tab. */
async function onCanvas(page: Page, base: string): Promise<Locator> {
  await openView(page, base, SMALL_PATH);
  await expect(page.locator(READY)).toHaveCount(1);
  const canvas = canvasOf(page);
  await tabTo(page, canvas);
  return canvas;
}

/** The camera has stopped moving: two reads a little apart agree. */
async function settled(page: Page): Promise<number> {
  await expect
    .poll(async () => {
      const a = await ratio(page);
      await page.waitForTimeout(100);
      return a === (await ratio(page));
    })
    .toBe(true);
  return ratio(page);
}

test.describe("the saved view page's canvas by keyboard", () => {
  test("GK1: the stops come in the page's order with the graph drawn: the zoom buttons, the canvas, each Matrix grid once, the ways back", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await openView(page, base, SMALL_PATH);
      await expect(page.locator(READY)).toHaveCount(1);
      expect(await stops(page, GRAPH_TAB_ORDER.length)).toEqual({ names: GRAPH_TAB_ORDER, thenLeaves: true });
    });
  });

  test("GK2: focusing the canvas starts at the first item and selects it", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      const canvas = await onCanvas(page, base);
      await expect(label(page)).toHaveText("Hale, Rowan");
      await expect(page.locator("#saved-view-panel-type")).toHaveText("Person");
      await expect(canvas).toHaveAttribute("data-selected", "1");
      registerCovered("CANVAS_ACTIONS", "focus-establishes-ring");
    });
  });

  test("GK3: Tab leaves the canvas for the next stop on the page", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onCanvas(page, base);
      await page.keyboard.press("Tab");
      await expect(page.locator("#matrix-entities tbody tr").first().locator("th")).toBeFocused();
      registerCovered("CANVAS_ACTIONS", "tab-leaves-the-canvas");
    });
  });

  test("GK4: the focused item's name, type and links are said in a polite live region, and the canvas keeps the focus", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      const canvas = await onCanvas(page, base);
      const said = page.locator("#saved-view-announce");
      await expect(said).toHaveAttribute("role", "status");
      await expect(said).toHaveAttribute("aria-live", "polite");
      await expect(said).toHaveText("Hale, Rowan, Person, 1 link");
      await page.keyboard.press("ArrowRight");
      await expect(said).toHaveText("Morning Star, Vessel, 2 links");
      await expect(canvas).toBeFocused();
      registerCovered("CANVAS_ACTIONS", "focused-node-is-announced");
    });
  });

  test("GK5: an arrow key walks forward along a link to the first neighbour", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onCanvas(page, base);
      await page.keyboard.press("ArrowRight");
      await expect(label(page)).toHaveText("Morning Star");
      await page.keyboard.press("ArrowDown");
      await expect(label(page)).toHaveText("Hale, Rowan");
      registerCovered("CANVAS_ACTIONS", "arrow-walk-forward");
    });
  });

  test("GK6: the arrow key back walks to the last neighbour", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onCanvas(page, base);
      await page.keyboard.press("ArrowRight");
      await expect(label(page)).toHaveText("Morning Star");
      await page.keyboard.press("ArrowLeft");
      await expect(label(page)).toHaveText("North quay");
      await page.keyboard.press("ArrowUp");
      await expect(label(page)).toHaveText("White van");
      registerCovered("CANVAS_ACTIONS", "arrow-walk-backward");
    });
  });

  test("GK7: Ctrl, Shift and an arrow key walk every item, linked or not, round the end", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onCanvas(page, base);
      const seen: string[] = [];
      for (let i = 0; i < 6; i += 1) {
        await page.keyboard.press("Control+Shift+ArrowRight");
        seen.push((await label(page).textContent()) ?? "");
      }
      // The lone item, which no arrow walk reaches, is reached; then round to the first.
      expect(seen).toEqual(["Morning Star", "North quay", "White van", "Night crew", "Lone caller", "Hale, Rowan"]);
      await page.keyboard.press("Control+Shift+ArrowLeft");
      await expect(label(page)).toHaveText("Lone caller");
      registerCovered("CANVAS_ACTIONS", "ctrl-shift-arrow-walks-every-node");
    });
  });

  test("GK8: Ctrl and an arrow key move within the selection, back to the selected item from wherever the focus walked", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      const canvas = await onCanvas(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(label(page)).toHaveText("North quay");
      await page.keyboard.press("Control+ArrowRight");
      await expect(label(page)).toHaveText("Hale, Rowan");
      await page.keyboard.press("Control+ArrowLeft");
      await expect(label(page)).toHaveText("Hale, Rowan");
      await expect(canvas).toHaveAttribute("data-selected", "1");
      registerCovered("CANVAS_ACTIONS", "ctrl-arrow-cycles-ring");
    });
  });

  test("GK9: plus and minus on the canvas, and Zoom in and Zoom out by Enter, zoom in and out", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onCanvas(page, base);
      const start = await settled(page);
      await page.keyboard.press("+");
      await expect.poll(() => ratio(page)).toBeLessThan(start);
      const zoomed = await settled(page);
      await page.keyboard.press("-");
      await expect.poll(() => ratio(page)).toBeGreaterThan(zoomed);
      const back = await settled(page);
      await page.getByRole("button", { name: "Zoom in" }).focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => ratio(page)).toBeLessThan(back);
      const inAgain = await settled(page);
      await page.getByRole("button", { name: "Zoom out" }).focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => ratio(page)).toBeGreaterThan(inAgain);
      registerCovered("CANVAS_ACTIONS", "zoom-in-and-out-by-keyboard");
    });
  });

  test("GK10: F on the canvas, and Fit to view by Enter, bring the whole graph back into view", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onCanvas(page, base);
      await page.keyboard.press("+");
      await page.keyboard.press("+");
      await expect.poll(() => ratio(page)).toBeLessThan(0.9);
      await settled(page);
      await page.keyboard.press("f");
      await expect.poll(() => ratio(page)).toBeCloseTo(1);
      await page.keyboard.press("+");
      await expect.poll(() => ratio(page)).toBeLessThan(0.9);
      await settled(page);
      await page.getByRole("button", { name: "Fit to view" }).focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => ratio(page)).toBeCloseTo(1);
      registerCovered("CANVAS_ACTIONS", "fit-to-view-by-keyboard");
    });
  });

  test("GK11: every action the page offers was proved by a case above", () => {
    assertAllCovered("CANVAS_ACTIONS", OFFERED_ACTIONS);
  });
});

// The view's Not the same form by keys alone (slice GG2h3; scenario GV43; the brief's case 11; Link as the same is the board's since C-2309): Tab to the first item's choice, an arrow key to
// choose, Tab to the second and the reason, the reason typed, Tab to the button and Enter; the page comes back saying what was done.
test("GK12: Mark two items as not the same by Tab, the arrow keys, typing and Enter, and the view says it once", async ({ page }) => {
  await withSavedView(
    assets,
    async ({ base, manualCalls }) => {
      await openView(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      const first = page.getByRole("combobox", { name: "First item" }).first();
      await tabTo(page, first);
      await expect(first).toHaveValue("k-a");
      const second = page.getByRole("combobox", { name: "Second item" }).first();
      await page.keyboard.press("Tab");
      await expect(second).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(second).toHaveValue("k-c");
      await page.keyboard.press("Tab");
      await page.keyboard.type("Different registrations (synthetic)");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Mark as not the same" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#resolve-said")).toHaveText("Marked Hale, Rowan and North quay as not the same.");
      expect(manualCalls.map((c) => [c.route, c.body])).toEqual([["split", { node_a: "k-a", node_b: "k-c", reason: "Different registrations (synthetic)" }]]);
    },
    {},
    { level: "editor", rights: ["investigate", "resolve_entities"] },
  );
});
