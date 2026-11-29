// Rules and Monitoring's *What raises alerts* on the GOV.UK tree by keyboard alone, with scripts on (slice RM2a1; `CLAUDE.md` rule 13;
// ADR-146 decision 5; scenario RU12). The page's actions are its filter form (a GET) and its links: the tab order through each filter field,
// Filter and each suppressed alert's link in the page's own order, a filter typed and sent by Enter, and Enter on a suppressed alert's link
// following it. The service is the real one for the `govuk` tree, over the golden Conduit (the rules routes' own answers). No
// `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
import type { GoldenConduit } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets, Govuk } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const ROUTES = ["rules-routes"];

/** Each stop Tab reaches, in order, until focus leaves the page: a field by its label (`helpServer.ts`'s `tabOrder` reads only an
 * `aria-label` or the text, which a labelled field has neither of). */
async function stops(page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement | null;
      if (!el || el === document.body) return "(page)";
      const label = el.labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? el.textContent ?? "";
      return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
    });
    if (name === "(page)" || seen.includes(name)) break;
    seen.push(name);
  }
  return seen;
}

async function withService(run: (service: Govuk, conduit: GoldenConduit) => Promise<void>, reader = "rules-official"): Promise<void> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(goldenReaders(ROUTES).map((r, n) => [r, `tok-rules-keyboard-${n}-${r}`])));
  const service = await startQueueService(assets, conduit.url, conduit.tokens[reader] as string);
  try {
    await run(service, conduit);
    expect(conduit.misses.map((m) => `${m.method} ${m.url}`), "asked of the golden Conduit and answered by no golden").toEqual([]);
  } finally {
    await service.stop();
    await conduit.stop();
  }
}

test.describe("what raises alerts with scripts", () => {
  test("RUK1: Tab reaches each filter field, Filter and each suppressed alert's link, in the page's order", async ({ page }) => {
    await withService(async ({ base }) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/rules?case=case-rules`);
      expect(await stops(page)).toEqual([
        "a: Skip to main content",
        "button: Sign out",
        "input: Filter by name",
        "input: Filter by maker",
        "input: Filter by source",
        "input: Filter by dataset",
        "input: Filter by owner",
        "input: Filter by draft or live",
        "button: Filter",
        "a: One alert suppressed until 30 November 2026",
        "a: One alert suppressed until 1 December 2026",
        // RM3a: each of the reader's watches opens the Watches page, now that it is served.
        "a: Hotlist 07700 900789",
        "a: Watched pattern",
        "a: Back to Home",
      ]);
    });
  });

  test("RUK2: a filter typed and sent by Enter keeps the matching rows, and Enter on the way back shows every row again", async ({ page }) => {
    await withService(async ({ base }) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/rules?case=case-rules`);
      await page.getByLabel("Filter by maker").focus();
      await page.keyboard.type("rulewright");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/maker=rulewright/);
      await expect(page.locator("table.rules__table tbody tr")).toHaveCount(2);
      await expect(page.getByText("2 of 5 shown.", { exact: false })).toBeVisible();
      await page.getByRole("link", { name: "Show every rule and watch" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("table.rules__table tbody tr")).toHaveCount(5);
    });
  });

  test("RUK3: Enter on a suppressed alert's link follows it to its alert's page", async ({ page }) => {
    await withService(async ({ base }, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/rules?case=case-rules`);
      const link = page.getByRole("link", { name: "One alert suppressed until 30 November 2026" });
      await expect(link).toHaveAttribute("href", "/alerts?alert=alert-rules-2");
      // The alert's own page reads routes this world's goldens do not hold: the link is followed, and the request is the alert's address.
      const asked = page.waitForRequest((r) => r.url().endsWith("/alerts?alert=alert-rules-2"));
      await link.focus();
      await page.keyboard.press("Enter");
      await asked;
      await page.waitForLoadState();
      // What the alert's own page asks is that page's business (scenario AL), not this world's goldens'.
      const others = conduit.misses.filter((m) => !m.path.startsWith("/v1/alerts/") && !m.path.startsWith("/v1/me"));
      conduit.misses.splice(0, conduit.misses.length, ...others);
    });
  });
});
