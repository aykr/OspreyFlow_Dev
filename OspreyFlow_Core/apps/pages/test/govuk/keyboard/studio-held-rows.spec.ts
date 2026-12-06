// Held rows, a page of Load data's Runs, by keyboard with scripts on (slice RM6, moved by WP-DS item 3 and Q1: held rows are the dataset's;
// `CLAUDE.md` rule 13; scenario RU38): each load's reason, Release and load and Reject reached by Tab in the page's order, a held load
// released and another rejected by keyboard alone. The held routes answer from their goldens, Load data's frame beside them
// (`../heldRowsWorld.ts`). `../scripts-off/studio-held-rows.spec.ts` is the same with scripts off.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
import type { GoldenConduit } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { HELD_DATASET, heldBeside } from "../heldRowsWorld.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets, Govuk } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const PAGE = `/studio/runs/held?dataset=${HELD_DATASET}`;
const FIRST = "2 rows of harbour-payments.csv, held 22 November 2026, 07:30 UTC";
const SECOND = "1 row of harbour-payments-week-2.csv, held 22 November 2026, 08:15 UTC";

/** Every stop Tab reaches from the top of the page, each as its role and name, until focus comes round again. */
async function stops(page: Page): Promise<string[]> {
  const seen: string[] = [];
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 200; i += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement | null;
      if (el === null || el === document.body || el.dataset["walked"] === "1") return null;
      el.dataset["walked"] = "1";
      const label = el.labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? el.textContent ?? "";
      return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
    });
    if (stop === null) break;
    seen.push(stop);
  }
  return seen;
}

async function withHeld(run: (service: Govuk, conduit: GoldenConduit) => Promise<void>, reader = "held-engineer"): Promise<void> {
  const routes = ["held-routes"];
  const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-held-keyboard-${n}-${r}`])), {
    beside: heldBeside,
  });
  const service = await startQueueService(assets, conduit.url, conduit.tokens[reader] as string);
  try {
    await run(service, conduit);
    expect(conduit.misses).toEqual([]);
  } finally {
    await service.stop();
    await conduit.stop();
  }
}

test.describe("held rows on Load data's Runs, by keyboard (RM6; WP-DS item 3)", () => {
  test("RUK6: Tab reaches each load's reason, Release and load and Reject in the page's order; a load is released and another rejected by keyboard alone", async ({ page }) => {
    await withHeld(async ({ base }, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      // The sign-in's Home render reads what the golden world does not hold: not the page's, so not its misses.
      conduit.misses.splice(0);
      await page.goto(`${base}${PAGE}`);
      const order = await stops(page);
      // Each load's controls say which load they decide (to a screen reader, after the visible words), so no two stops share a name.
      const first = order.indexOf(`textarea: Reason (required to reject): ${FIRST}`);
      expect(first, order.join("\n")).toBeGreaterThan(0);
      expect(order.slice(first, first + 6)).toEqual([
        `textarea: Reason (required to reject): ${FIRST}`,
        `button: Release and load: ${FIRST}`,
        `button: Reject: ${FIRST}`,
        `textarea: Reason (required to reject): ${SECOND}`,
        `button: Release and load: ${SECOND}`,
        `button: Reject: ${SECOND}`,
      ]);
      // The way back to Runs comes before the held rows.
      expect(order.indexOf("a: Back to runs")).toBeLessThan(first);
      // Released by keyboard: Enter asks first, and Enter on the answer releases.
      await page.locator("section.held__load").first().getByRole("button", { name: /^Release and load/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: `Release and load ${FIRST}?` })).toBeVisible();
      await page.getByRole("button", { name: "Yes, release and load" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/done=released&links=2$/);
      await expect(page.getByText("Released and loaded: 2 link(s) made.")).toBeVisible();
      // Rejected by keyboard: the reason typed, Enter on Reject asks first, and Enter on the answer rejects.
      const next = page.locator("section.held__load").first();
      await next.getByLabel(/^Reason \(required to reject\)/).focus();
      await page.keyboard.type("Checked with the bank: the payments are a payroll run");
      await next.getByRole("button", { name: /^Reject/ }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Yes, reject" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/done=rejected&rows=1$/);
      await expect(page.getByText("Rejected 1 row(s); they will not be loaded.")).toBeVisible();
    });
  });
});
