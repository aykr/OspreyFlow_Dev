// Rules and alerts' tree with scripts switched off (0.7.5 batch 9, part T; R52; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule
// 13): from the queue, a person follows Open alerts' neighbour Closed alerts, then All alert rules and Screening lists, each a
// plain link carrying the case, each page marking its own leaf. `../keyboard/b9-tree.spec.ts` is the same tree with scripts on.
import { expect, test } from "@playwright/test";

import { QUEUE, TREE_CASE, withTree } from "../b9TreeServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { focusThenEnter } from "../focusThenEnter.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("Rules and alerts' tree with scripts switched off", () => {
  test("B9TO1: Open alerts, then Closed alerts, All alert rules and Screening lists, each followed by Enter", async ({ page }) => {
    await withTree(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${QUEUE}`);
      const tree = page.getByRole("navigation", { name: "Rules and alerts" });
      await expect(tree.getByText("Open alerts", { exact: true })).toHaveAttribute("aria-current", "page");
      for (const [leaf, address, heading] of [
        ["Closed alerts", `/alert-queue?case=${TREE_CASE}&status=closed`, "Alerts"],
        ["All alert rules", `/rules?case=${TREE_CASE}`, "All alert rules"],
        ["Screening lists", `/rules?case=${TREE_CASE}&part=screening`, "Screening lists"],
      ] as const) {
        await focusThenEnter(page, tree.getByRole("link", { name: leaf, exact: true }));
        await expect(page).toHaveURL(`${base}${address}`);
        if (heading) await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
        await expect(tree.getByText(leaf, { exact: true })).toHaveAttribute("aria-current", "page");
      }
    });
  });
});
