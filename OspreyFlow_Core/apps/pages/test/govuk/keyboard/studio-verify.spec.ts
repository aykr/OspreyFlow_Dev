// Verify (Test) on the GOV.UK tree by keyboard, with scripts on (slice IS5g1; `CLAUDE.md` rule 13; scenario VF10): React's two cases
// (`apps/workspace/keyboard/ingest-studio.spec.ts`) rebuilt for the page on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. `../scripts-off/studio-verify.spec.ts` is the same with scripts off.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { VERIFY_PERSON, readTheWouldBeAlerts, runTheTest, seedTest } from "../studioVerifyWalk.js";
import { onCanvas, ratio, runToTheGraph, said, seedGraph, tabToTheCanvas } from "../studioVerifyGraphWalk.js";
import { focusedName } from "../studioDatasetMapWalk.js";
import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { VERIFY_OFFERED_ACTIONS } from "../../../server/views/verifyWords.js";
import { withStudio } from "../studioServer.js";
import type { FakeConduit } from "../../support/fakeConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedTest(conduit);
      await step(page, base, conduit);
    },
    VERIFY_PERSON,
  );

test.describe("Verify (Test) on the GOV.UK tree by keyboard", () => {
  test("VF10: the whole pipeline is tested by keyboard, and the tables read", async ({ page }) => walk(page, runTheTest));
  test("VF10: the would-be alerts are read beside the rejections, by keyboard", async ({ page }) => walk(page, readTheWouldBeAlerts));
});

// Verify's graph by keyboard (slice IS5g2; rule 13; scenario VF13): one case per action the region offers (`VERIFY_OFFERED_ACTIONS`, each a
// `CANVAS_ACTIONS` id), each proving its action end to end and calling `registerCovered`, and a last case that checks every offered id was
// proved. The canvas is reached by Tab alone; the sample's graph is `../studioVerifyGraphWalk.ts`'s.
const graphWalk = (page: Page, step: (page: Page) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedGraph(conduit);
      await runToTheGraph(page, base);
      await step(page);
    },
    VERIFY_PERSON,
  );

test.describe("Verify's graph by keyboard (VF13)", () => {
  test("VF13: Tab reaches the canvas, which starts at the first item and says its label, type and links", async ({ page }) =>
    graphWalk(page, async () => {
      await tabToTheCanvas(page);
      await expect.poll(() => said(page)).toBe("Northwind Supplies, Supplier, 2 links");
      expect(await onCanvas(page)).toBe(true);
      registerCovered("CANVAS_ACTIONS", "focus-establishes-ring");
      registerCovered("CANVAS_ACTIONS", "focused-node-is-announced");
    }));

  test("VF13: Tab leaves the canvas: it is the page's last stop, so Tab leaves the page, and Shift and Tab come straight back to it", async ({ page }) =>
    graphWalk(page, async () => {
      await tabToTheCanvas(page);
      await page.keyboard.press("Tab");
      // Not kept on the canvas: the page has no stop after it (the tables and lists below are read, not stopped at).
      expect(await onCanvas(page)).toBe(false);
      await page.keyboard.press("Shift+Tab");
      expect(await onCanvas(page)).toBe(true);
      await page.keyboard.press("Shift+Tab");
      expect(await focusedName(page)).toBe("button: Fit to view");
      registerCovered("CANVAS_ACTIONS", "tab-leaves-the-canvas");
    }));

  test("VF13: an arrow key walks forward along a link, and back to the last neighbour", async ({ page }) =>
    graphWalk(page, async () => {
      await tabToTheCanvas(page);
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => said(page)).toBe("Order 4471, Order, 1 link");
      registerCovered("CANVAS_ACTIONS", "arrow-walk-forward");
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => said(page)).toBe("Northwind Supplies, Supplier, 2 links");
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => said(page)).toBe("Order 4472, Order, 2 links");
      registerCovered("CANVAS_ACTIONS", "arrow-walk-backward");
    }));

  test("VF13: Ctrl, Shift and an arrow key walk every item, linked or not, round the end", async ({ page }) =>
    graphWalk(page, async () => {
      await tabToTheCanvas(page);
      const seen: string[] = [];
      for (let i = 0; i < 4; i += 1) {
        await page.keyboard.press("Control+Shift+ArrowRight");
        await expect.poll(() => said(page)).not.toBe(seen.at(-1) ?? "Northwind Supplies, Supplier, 2 links");
        seen.push(await said(page));
      }
      expect(seen).toEqual(["Harbour Parts, Supplier, 1 link", "Order 4471, Order, 1 link", "Order 4472, Order, 2 links", "Northwind Supplies, Supplier, 2 links"]);
      registerCovered("CANVAS_ACTIONS", "ctrl-shift-arrow-walks-every-node");
    }));

  test("VF13: plus and minus on the canvas, and Zoom in and Zoom out by Enter, zoom in and out", async ({ page }) =>
    graphWalk(page, async () => {
      await tabToTheCanvas(page);
      const start = await ratio(page);
      await page.keyboard.press("+");
      await expect.poll(() => ratio(page)).toBeLessThan(start);
      const zoomedIn = await ratio(page);
      await page.keyboard.press("-");
      await expect.poll(() => ratio(page)).toBeGreaterThan(zoomedIn);
      // The buttons, reached by Shift and Tab back from the canvas and pressed by Enter.
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Shift+Tab");
      expect(await focusedName(page)).toBe("button: Zoom in");
      const before = await ratio(page);
      await page.keyboard.press("Enter");
      await expect.poll(() => ratio(page)).toBeLessThan(before);
      await page.keyboard.press("Tab");
      expect(await focusedName(page)).toBe("button: Zoom out");
      const inAgain = await ratio(page);
      await page.keyboard.press("Enter");
      await expect.poll(() => ratio(page)).toBeGreaterThan(inAgain);
      registerCovered("CANVAS_ACTIONS", "zoom-in-and-out-by-keyboard");
    }));

  test("VF13: F on the canvas, and Fit to view by Enter, bring the whole graph back into view", async ({ page }) =>
    graphWalk(page, async () => {
      await tabToTheCanvas(page);
      await page.keyboard.press("+");
      await expect.poll(() => ratio(page)).toBeLessThan(1);
      await page.keyboard.press("f");
      await expect.poll(() => ratio(page)).toBe(1);
      await page.keyboard.press("+");
      await expect.poll(() => ratio(page)).toBeLessThan(1);
      await page.keyboard.press("Shift+Tab");
      expect(await focusedName(page)).toBe("button: Fit to view");
      await page.keyboard.press("Enter");
      await expect.poll(() => ratio(page)).toBe(1);
      registerCovered("CANVAS_ACTIONS", "fit-to-view-by-keyboard");
    }));

  test("VF13: every action Verify's graph offers was proved by a case above", () => {
    assertAllCovered("CANVAS_ACTIONS", VERIFY_OFFERED_ACTIONS);
  });
});
