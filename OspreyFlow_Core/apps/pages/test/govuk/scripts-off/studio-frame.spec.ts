// The GOV.UK tree's Studio frame with scripts switched off (slice GS0; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario SF2, SF6 and SF8): the same stops in the same order, and each does what it says with no script. The service is started
// for OSPREY_PAGES_TREE: "govuk" by `../studioServer.ts`. `../keyboard/studio-frame.spec.ts` is the same walk with scripts on.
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
test.use({ javaScriptEnabled: false });

test.describe("the GOV.UK Studio frame with scripts switched off", () => {
  test("GO1 (SF6): the frame is complete and its stops come in the same order", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      // The heading names the place and the dataset, and one line says where it stands (batch 1, slice 14).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Load data");
      await expect(page.getByRole("region", { name: "Where you are" })).toContainText(DATASET_NAME);
      await expect(page.locator("p.studio-state")).toBeVisible();
      expect(await tabOrder(page)).toEqual(FRAME_TAB_ORDER);
    });
  });

  test("GO2 (SF2): with no script, choosing a dataset and pressing Enter on Switch dataset opens Load data on it, keyed by the dataset (FC14, R102)", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base, `/studio?dataset=${DATASET}`);
      // The datasets are radios (batch 1, slice 14; REQ-006): the arrow keys choose the other.
      await page.getByRole("radio", { name: DATASET_NAME }).focus();
      await page.keyboard.press("ArrowRight");
      await expect(page.getByRole("radio", { name: OTHER_DATASET_NAME })).toBeChecked();
      // Nothing happens on its own with no script: the page is still the open dataset's.
      expect(page.url()).toBe(`${base}/studio?dataset=${DATASET}`);
      await page.getByRole("button", { name: "Switch dataset" }).focus();
      await page.keyboard.press("Enter");
      // The switch is a GET form: its own address names the dataset, and no case is read or carried.
      await page.waitForURL(`${base}/studio?dataset=${OTHER_DATASET}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Load data");
      await expect(page.getByRole("region", { name: "Where you are" })).toContainText(OTHER_DATASET_NAME);
    });
  });

  test("GO3 (SF8, SF6): Enter on the help opens it with no script, and Enter on a place follows it", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      await page.locator("#studio-help > summary").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#studio-help")).toHaveAttribute("open", "");
      // Sources is a page of this tree since slice IS5b1 (as Pipelines since IS4a and Runs since IS5d1): Enter on its tab opens it.
      await page.getByRole("link", { name: "Sources and pipelines" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio/sources?dataset=${DATASET}`);
    });
  });

  test("GO4 (SF12): Enter on a leaf of the side navigation opens its page on the same dataset, and the leaf is then the open one (FE9; rule 13)", async ({ page }) => {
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

  test("GO5 (R125): Profile of a source by plain links: the leaf, a source chosen, its profile; then back to its settings", async ({ page }) => {
    await withStudio(
      assets,
      async (base) => {
        await openStudio(page, base);
        await page.getByRole("navigation", { name: "Load data's pages" }).getByRole("link", { name: "Profile of a source" }).click();
        await expect(page.getByRole("heading", { name: "Choose a source" })).toBeVisible();
        await page.getByRole("link", { name: "Call records 2026" }).click();
        await expect(page.getByRole("heading", { name: "Profile of Call records 2026" })).toBeVisible();
        await expect(page.getByRole("table", { name: "Each column of the source" })).toContainText("caller");
        await page.getByRole("link", { name: "Back to its settings" }).click();
        await expect(page.locator("#source-settings")).toContainText("Calls into events");
      },
      { sources: LEAF_SOURCES },
    );
  });

  test("GO6 (R125; the leaves review's S1): Markings and handling codes by plain links and a plain post: the leaf, a source chosen, its form with the prototype's words, saved", async ({ page }) => {
    await withStudio(
      assets,
      async (base) => {
        await openStudio(page, base);
        await page.getByRole("navigation", { name: "Load data's pages" }).getByRole("link", { name: "Markings and handling codes" }).click();
        await expect(page.getByRole("heading", { name: "Choose a source" })).toBeVisible();
        await page.getByRole("link", { name: "Call records 2026" }).click();
        await expect(page.locator("#source-edit-lede")).toContainText("Every item a pipeline loads gets a marking");
        await page.getByRole("button", { name: "Save the governance" }).click();
        await expect(page.locator("main")).toContainText("Saved as version");
      },
      { sources: LEAF_SOURCES },
    );
  });

  test("GO7 (R125): Who can work on it by a plain link: the unit and the roles, with no script", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openStudio(page, base);
      await page.getByRole("navigation", { name: "Load data's pages" }).getByRole("link", { name: "Who can work on it" }).click();
      await expect(page.getByRole("heading", { name: "Who can work on this dataset", level: 1 })).toBeVisible();
      await expect(page.locator("#dataset-access")).toContainText("Every Analyst, Data engineer or Reports viewer in the unit");
    });
  });

  test("GO8 (SF19, SF2; C-2314; rule 13): with no script, the Dataset bar comes before the side navigation by Tab and switches by Enter; every leaf's record under its heading, above the fold at 1280", async ({ page }) => {
    const pack = await buildAssetsWithPack();
    await withStudio(
      pack,
      async (base, conduit) => {
        (conduit as unknown as { lists: { own: Map<string, unknown[]> } }).lists.own.set(DATASET, LAYOUT_LISTS);
        await openStudio(page, base);
        await frameLaidOut(page, base, 1280);
        await page.goto(`${base}/studio/runs?dataset=${DATASET}`);
        await tabToTheBar(page);
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Switch dataset" })).toBeFocused();
        await page.keyboard.press("Enter");
        await page.waitForURL(`${base}/studio/runs?dataset=${OTHER_DATASET}`);
      },
      { sources: LAYOUT_SOURCES },
    );
  });
});
