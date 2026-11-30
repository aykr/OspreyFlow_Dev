// The live graph's inspector by keyboard alone, with scripts on (slice GG3d1; `CLAUDE.md` rule 13; scenario IN16): one case for each
// `INSPECTOR_ACTIONS` and `LINK_EVENTS_ACTIONS` id the live page offers (`OFFERED_INSPECTOR_ACTIONS`, `OFFERED_LINK_EVENTS_ACTIONS`), each
// proving its action end to end and calling `registerCovered` where it does, the shared-contacts ask proved by keys too (its id's second
// half, adding the pair, is GG2f's, so the id stays listed), and a last case that checks every offered id was proved. The ids the page
// does not offer are `NOT_OFFERED_INSPECTOR_ACTIONS` and `NOT_OFFERED_LINK_EVENTS_ACTIONS`, each with its part. No `page.mouse`, no
// `.click()`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_INSPECTOR_ACTIONS, OFFERED_LINK_EVENTS_ACTIONS } from "../../../modules/graph/liveInspector.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, openLive, withLive } from "../liveGraphServer.js";
import { DEPOT, DEPOT_WORLD } from "../inspectorWorld.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 250; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const part = (page: Page, id: string): Locator => page.locator(`#inspector [data-part="${id}"]`);

async function live(page: Page, base: string): Promise<void> {
  await openLive(page, base);
  await expect(page.locator(READY)).toHaveCount(1);
  await tabTo(page, canvasOf(page));
}

test("IK1 (IN16): a part of the inspector folds and opens again by keyboard", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(page.locator("#inspector-heading")).toHaveText("Harbour Freight Ltd, Organisation");
      const summary = part(page, "details").locator("summary");
      await tabTo(page, summary);
      await expect(part(page, "details")).toHaveJSProperty("open", true);
      await page.keyboard.press("Enter");
      await expect(part(page, "details")).toHaveJSProperty("open", false);
      await expect(part(page, "details").getByText("Registered number")).toBeHidden();
      await page.keyboard.press("Space");
      await expect(part(page, "details")).toHaveJSProperty("open", true);
      await expect(part(page, "details").getByText("Registered number")).toBeVisible();
      registerCovered("INSPECTOR_ACTIONS", "a-part-opens-and-folds-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});

test("IK2 (IN16): a link's events, newest first, and the next page by keyboard", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorCalls }) => {
      await live(page, base);
      await page.keyboard.press("l");
      const events = part(page, "events");
      await expect(events).toContainText("Emails 1 to 50 of 312");
      await expect(events.locator("li").first()).toContainText("Delivery note 1, 10 March 2026, 09:00 UTC");
      await expect(events.locator("li").nth(1)).toContainText("Delivery note 2, 10 March 2026, 08:59 UTC");
      await tabTo(page, events.getByRole("button", { name: "Older" }));
      await page.keyboard.press("Enter");
      await expect(events).toContainText("Emails 51 to 100 of 312");
      await expect(events.locator("li").first()).toContainText("Delivery note 51");
      // Focus stays on the button that turned the page, so the next press turns the next.
      await expect(events.getByRole("button", { name: "Older" })).toBeFocused();
      expect(inspectorCalls.filter((c) => c.path.endsWith("/events")).map((c) => c.query)).toEqual([{ offset: "0", limit: "50" }, { offset: "50", limit: "50" }]);
      registerCovered("LINK_EVENTS_ACTIONS", "events-list-newest-first-and-show-more-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});

test("IK3 (IN16): who shares an item's contacts is asked by keyboard, by one link type, with the route's total", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorCalls }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await tabTo(page, part(page, "contacts").getByRole("button", { name: "Ask who shares contacts by Owns" }));
      await page.keyboard.press("Enter");
      await expect(part(page, "contacts")).toContainText("12 share at least two contacts; the 10 most are shown.");
      await tabTo(page, part(page, "contacts").getByRole("button", { name: "Show more" }));
      await page.keyboard.press("Enter");
      await expect(part(page, "contacts")).toContainText("12 share at least two contacts; all are shown.");
      expect(inspectorCalls.map((c) => c.query)).toEqual([{ edge_type: "OWNS", limit: "10" }, { edge_type: "OWNS", limit: "20" }]);
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});

test("IK4 (IN16): every inspector and link events action the live page offers was proved by a case above", () => {
  assertAllCovered("INSPECTOR_ACTIONS", OFFERED_INSPECTOR_ACTIONS);
  assertAllCovered("LINK_EVENTS_ACTIONS", OFFERED_LINK_EVENTS_ACTIONS);
});
