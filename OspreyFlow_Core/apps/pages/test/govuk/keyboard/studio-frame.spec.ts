// The GOV.UK tree's Studio frame by keyboard, with scripts on (slice GS0; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario SF2, SF5, SF6 and SF8): Tab reaches the switch, the help, the reminder and each place in order; the select switches the
// dataset when it changes (the enhancement); Enter on the help opens it in the page; Enter on a place follows it. The service is
// started for OSPREY_PAGES_TREE: "govuk" by `../studioServer.ts`. `../scripts-off/studio-frame.spec.ts` is the same walk with
// scripts off, where Enter on Switch dataset does the switching.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { DATASET, DATASET_NAME } from "../../support/studioWorld.js";
import { FRAME_TAB_ORDER, OTHER_DATASET, OTHER_DATASET_NAME, openStudio, withStudio } from "../studioServer.js";
import { profile, seed, source } from "../studioSourcesConduit.js";
import { LAYOUT_LISTS, LAYOUT_SOURCES, buildAssetsWithPack, frameLaidOut } from "../studioFrameLayoutWalk.js";

/** From the top of a fresh page, by Tab alone: the bar's control comes before any leaf of the side navigation (C-2314). */
async function tabToTheBar(page: import("@playwright/test").Page): Promise<void> {
  await page.locator("body").focus();
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => ({
      radio: (document.activeElement as HTMLInputElement | null)?.type === "radio" && document.activeElement?.closest(".app-dataset-bar") !== null,
      leaf: document.activeElement?.closest("nav.app-side-nav") !== null,
    }));
    expect(at.leaf, "a leaf of the side navigation was reached before the Dataset bar").toBe(false);
    if (at.radio) return;
  }
  throw new Error("Tab never reached the Dataset bar");
}
/** Presses Tab until `target` has focus (the leaves review's S1: each step reached by Tab, never by `.focus()`). */
async function tabTo(page: import("@playwright/test").Page, target: import("@playwright/test").Locator, limit = 120): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
  }
  throw new Error("Tab never reached the control");
}

/** R125's source leaves' world: two sources of the dataset, the first with a profile and a pipeline reading it. */
const LEAF_SOURCES = [
  // Its handling whole (a code it keeps, an originator, an owning unit), so its governance form can be saved as it stands.
  seed(source({ handling: { classification: "OFFICIAL", handling_code: "HC-1", originator: "Harbour team", owning_unit: "unit-1", units: ["unit-1"] } }), {
    profile: profile(),
    lineage: [{ recipe_id: "r1", label: "Calls into events", version: 3, status: "published" }],
  }),
  seed(source({ id: "src-sql", name: "Exchange table", location: "exchange_calls.csv", connection_id: "conn-sql", read: { kind: "sql", table: "calls", columns: [] } }), {}),
];


let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the GOV.UK Studio frame by keyboard", () => {
  test("GF1 (SF6): Tab reaches the switch, the help, the reminder and the five places, in order", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Load data");
      await expect(page.getByRole("region", { name: "Where you are" })).toContainText(DATASET_NAME);
      expect(await tabOrder(page)).toEqual(FRAME_TAB_ORDER);
    });
  });

  test("GF2 (SF2): the arrow keys choose the other dataset among the radios, and Enter on Switch dataset switches to it", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      // Radios (batch 1, slice 14; REQ-006): choosing one does not navigate on its own, as GOV.UK advises; the button switches.
      await page.getByRole("radio", { name: DATASET_NAME }).focus();
      await page.keyboard.press("ArrowRight");
      await expect(page.getByRole("radio", { name: OTHER_DATASET_NAME })).toBeChecked();
      expect(page.url()).toBe(`${base}/studio?dataset=${DATASET}`);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Switch dataset" })).toBeFocused();
      await page.keyboard.press("Enter");
      // The switch is a GET form keyed by the dataset (FC14, R102): no case is carried or read.
      await page.waitForURL(`${base}/studio?dataset=${OTHER_DATASET}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Load data");
      await expect(page.getByRole("region", { name: "Where you are" })).toContainText(OTHER_DATASET_NAME);
    });
  });

  test("GF3 (SF8): Enter on the help opens it in the page, with no navigation", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      const before = page.url();
      const help = page.locator("details", { has: page.locator("summary", { hasText: "Roles, teams and Authors" }) });
      await help.locator("summary").focus();
      await page.keyboard.press("Enter");
      await expect(help).toHaveAttribute("open", "");
      await expect(help.getByText("data_engineer")).toBeVisible();
      expect(page.url()).toBe(before);
    });
  });

  test("GF4 (SF6, SF5): Enter on a place follows it, on the same dataset", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      // Sources is a page of this tree since slice IS5b1 (as Pipelines since IS4a and Runs since IS5d1): Enter on its tab opens it.
      await page.getByRole("link", { name: "Sources and pipelines" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio/sources?dataset=${DATASET}`);
      await openStudio(page, base);
      // Model is a page of this tree since slice GS1: Enter on its tab opens it, on the same dataset, and asks the workspace nothing.
      await page.getByRole("link", { name: "Domain model" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio/model?dataset=${DATASET}`);
      expect(await page.evaluate(() => sessionStorage.getItem("osprey.needsYou.opening"))).toBeNull();
    });
  });

  test("GF5 (SF12): Enter on a leaf of the side navigation opens its page on the same dataset, and the leaf is then the open one (FE9; rule 13)", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      const nav = page.getByRole("navigation", { name: "Load data's pages" });
      await nav.getByRole("link", { name: "Load rules" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio/load-rules?dataset=${DATASET}`);
      await expect(nav.locator('[aria-current="page"]')).toHaveText("Load rules");
      await expect(nav.getByRole("link", { name: "Load rules" })).toHaveCount(0);
    });
  });

  test("GF6 (R125): by Tab and Enter, A source and its settings opens Choose a source; a source opens its record; See its profile opens its profile", async ({ page }) => {
    await withStudio(
      assets,
      async (base) => {
        await openStudio(page, base);
        const nav = page.getByRole("navigation", { name: "Load data's pages" });
        await page.locator("body").focus();
        await tabTo(page, nav.getByRole("link", { name: "A source and its settings" }));
        await page.keyboard.press("Enter");
        await page.waitForURL(`${base}/studio/sources?dataset=${DATASET}&view=settings`);
        await expect(page.getByRole("heading", { name: "Choose a source" })).toBeVisible();
        await expect(nav.locator('[aria-current="page"]')).toHaveText("A source and its settings");
        await tabTo(page, page.getByRole("link", { name: "Call records 2026" }));
        await page.keyboard.press("Enter");
        await page.waitForURL(/&source=src-calls&view=settings$/);
        await expect(page.locator("#source-settings")).toContainText("A file you upload: calls_2026.csv");
        await tabTo(page, page.getByRole("link", { name: "See its profile" }));
        await page.keyboard.press("Enter");
        await page.waitForURL(/&source=src-calls&view=profile$/);
        await expect(page.getByRole("heading", { name: "Profile of Call records 2026" })).toBeVisible();
        await expect(nav.locator('[aria-current="page"]')).toHaveText("Profile of a source");
        await expect(page.getByRole("table", { name: "Each column of the source" })).toContainText("started_at");
      },
      { sources: LEAF_SOURCES },
    );
  });

  test("GF7 (R125; the leaves review's S1): by Tab and Enter, Markings and handling codes opens Choose a source; a source opens its form with the prototype's words; Save saves it", async ({ page }) => {
    await withStudio(
      assets,
      async (base) => {
        await openStudio(page, base);
        const nav = page.getByRole("navigation", { name: "Load data's pages" });
        await page.locator("body").focus();
        await tabTo(page, nav.getByRole("link", { name: "Markings and handling codes" }));
        await page.keyboard.press("Enter");
        await page.waitForURL(`${base}/studio/sources?dataset=${DATASET}&view=markings`);
        await tabTo(page, page.getByRole("link", { name: "Call records 2026" }));
        await page.keyboard.press("Enter");
        await page.waitForURL(/&source=src-calls&view=markings$/);
        await expect(page.locator("#source-edit-lede")).toContainText("You can only set what is within your own clearance and codes.");
        await expect(nav.locator('[aria-current="page"]')).toHaveText("Markings and handling codes");
        await tabTo(page, page.getByRole("button", { name: "Save the governance" }));
        await page.keyboard.press("Enter");
        await expect(page.locator("main")).toContainText("Saved as version");
      },
      { sources: LEAF_SOURCES },
    );
  });

  test("GF8 (R125): by Tab and Enter, Who can work on it opens the unit and the roles, the leaf then open", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      const nav = page.getByRole("navigation", { name: "Load data's pages" });
      await page.locator("body").focus();
      await tabTo(page, nav.getByRole("link", { name: "Who can work on it" }));
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio?dataset=${DATASET}&view=access`);
      await expect(page.getByRole("heading", { name: "Who can work on this dataset", level: 1 })).toBeVisible();
      await expect(page.locator("#dataset-access")).toContainText("Every Data engineer in the unit");
      await expect(nav.locator('[aria-current="page"]')).toHaveText("Who can work on it");
    });
  });

  test("GF9 (SF19; C-2314): at 1280 and 1440, one compact Dataset bar the window's width above the navigation and the content, and every leaf's record under its heading, above the fold", async ({ page }) => {
    const pack = await buildAssetsWithPack();
    await withStudio(
      pack,
      async (base, conduit) => {
        (conduit as unknown as { lists: { own: Map<string, unknown[]> } }).lists.own.set(DATASET, LAYOUT_LISTS);
        await openStudio(page, base);
        await frameLaidOut(page, base, 1280);
        await frameLaidOut(page, base, 1440);
      },
      { sources: LAYOUT_SOURCES },
    );
  });

  test("GF10 (SF19, SF2; C-2314; rule 13): by Tab from the top the Dataset bar comes before the side navigation; the arrow keys choose the other dataset and Enter on Switch dataset opens this page on it", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base, `/studio/runs?dataset=${DATASET}`);
      await tabToTheBar(page);
      await page.keyboard.press("ArrowRight");
      await expect(page.getByRole("radio", { name: OTHER_DATASET_NAME })).toBeChecked();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Switch dataset" })).toBeFocused();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio/runs?dataset=${OTHER_DATASET}`);
      await expect(page.getByRole("region", { name: "Where you are" })).toContainText(OTHER_DATASET_NAME);
    });
  });
});
