// Match strictness on the live graph page with scripts switched off (slice GG4i3; ADR-152 decision 6 and invariant I4; scenario RS17):
// the setting is read and drawn by the server, and an Editor's form posts with no script, the page's server half making the one change
// and answering 303 with the banner; a Viewer is offered no form. The explanation is not drawn: its place says it needs scripts, and no
// control of it is reached. Whether the owner's parity line covers the explanation is his: the proposed word is
// `GG4i3_PARITY_EXCEPTIONS.diff`, beside the slice's report.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openLive, withLive } from "../liveGraphServer.js";
import { RESOLUTION_WORLD } from "../resolutionConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

const RIGHTS = (reader: string): string[] => RESOLUTION_WORLD.answers.rights[reader]?.rights ?? [];

test("RS17: with scripts off the setting is read and an Editor's form changes it by keys alone; RS4: one PUT, the banner once", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, resolutionCalls }) => {
      await openLive(page, base);
      await expect(page.getByText("The live graph needs scripts switched on.")).toBeVisible();
      const section = page.locator("#match-strictness");
      await expect(section).toBeVisible();
      await expect(section).toContainText("Match strictness is Strict.");
      await expect(section).toContainText("which needs scripts switched on");
      await expect(page.locator("#live-explain")).toBeHidden();
      // By keys: Tab reaches the checked stop, the arrow moves to Balanced, Tab to the button, Enter sends the form.
      const strict = page.getByRole("radio", { name: "Strict" });
      for (let i = 0; i < 40 && !(await strict.evaluate((e) => e === document.activeElement)); i += 1) await page.keyboard.press("Tab");
      await expect(strict).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: "Balanced" })).toBeChecked();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Change match strictness" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Match strictness is now Balanced." })).toContainText("1 group was shown as one, 0 were split, 3 items were affected.");
      await expect(section).toContainText("Match strictness is Balanced.");
      expect(resolutionCalls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ threshold: 0.95 }]);
      await page.reload();
      await expect(page.getByText("Match strictness is now Balanced.")).toHaveCount(0);
      // No control of the explanation is reached.
      for (let i = 0; i < 30; i += 1) {
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => document.activeElement?.closest("#live-explain, #live-graph-panel-group") !== null)).toBe(false);
      }
      expect(resolutionCalls.filter((c) => c.path.includes("/explain/"))).toEqual([]);
    },
    { level: "editor", rightsByReader: [RIGHTS("analyst")], resolution: { readers: ["analyst"], stored: 0.99 } },
  );
});

test("RS3: with scripts off a Viewer sees the setting, why it cannot be changed, and no form", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, resolutionCalls }) => {
      await openLive(page, base);
      const section = page.locator("#match-strictness");
      await expect(section).toContainText("Match strictness is Balanced.");
      await expect(section).toContainText("You need the Editor level on this case to change match strictness.");
      await expect(section.locator("form")).toHaveCount(0);
      await expect(page.getByRole("radio")).toHaveCount(0);
      expect(resolutionCalls.map((c) => c.method)).toEqual(["GET"]);
    },
    { level: "viewer", rightsByReader: [RIGHTS("viewer")], resolution: { readers: ["viewer"] } },
  );
});
