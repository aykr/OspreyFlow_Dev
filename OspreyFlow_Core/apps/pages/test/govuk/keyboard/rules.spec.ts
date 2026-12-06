// Rules and Monitoring's *What raises alerts* on the GOV.UK tree by keyboard alone, with scripts on (slice RM2a1; `CLAUDE.md` rule 13;
// ADR-146 decision 5; scenario RU12). The page's actions are its filter form (a GET) and its links: the tab order through each filter field,
// Filter and each suppressed alert's link in the page's own order, a filter typed and sent by Enter, and Enter on a suppressed alert's link
// following it. The service is the real one for the `govuk` tree, over the golden Conduit (the rules routes' own answers). No
// `page.mouse`, no `.click()`.
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { treeStops } from "../../support/placeTree.js";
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
  const walkToken = `walk-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement | null;
      if (!el || el === document.body) return "(page)";
      const label = el.labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? el.textContent ?? "";
      return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
    });
    // The element itself, not its name, says the walk has come round: the breadcrumb's place shares the navigation's name.
    const again = await page.evaluate((token) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return true;
      if (el.getAttribute("data-tab-walked") === token) return true;
      el.setAttribute("data-tab-walked", token);
      return false;
    }, walkToken);
    if (name === "(page)" || again) break;
    seen.push(name);
  }
  return seen;
}

async function withService(run: (service: Govuk, conduit: GoldenConduit) => Promise<void>, reader = "rules-official", routes = ROUTES): Promise<void> {
  const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-rules-keyboard-${n}-${r}`])));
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
  test("RUK1: Tab reaches each filter field, Filter, each rule's name and each suppressed alert's link, in the page's order", async ({ page }) => {
    await withService(async ({ base }) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/rules?case=case-rules`);
      expect(await stops(page)).toEqual([
        "a: Skip to main content",
        "a: Home",
        "input: Search this case", "button: Search",
        "a: Your account", "button: Sign out",
        // Batch 4 (0.7.5): Rules and alerts' places, and the way to a new rule (the F1 look). Batch 9: the places are one tree, All
        // alert rules current.
        // R109: with a case chosen, the tree begins with a plain Change case.
        "a: Change case",
        ...treeStops("case-rules", "rules-all"),
        "a: Write a new rule",
        // The final prototype's All alert rules: the filters folded under their summary (gap row 15).
        "summary: Filter the rules",
        // RM2a2: each rule's name opens its page.
        "a: Payments just under the limit",
        "a: One alert suppressed until 30 November 2026",
        "a: One alert suppressed until 1 December 2026",
        "a: Money moved on within the hour",
        "a: Payments split across the team's accounts",
        // RM3a: each of the reader's watches opens the Watches page, now that it is served.
        "a: Hotlist 07700 900789",
        "a: Watched pattern",
        // The final prototype's links under the table; the screening lists are a view of their own, linked here rather than repeated.
        "a: Changes to rules",
        "a: Held rows",
        "a: Screening lists",
        "a: Back to Home",
        ...FOOTER_TAB_STOPS,
      ]);
    });
  });

  test("RUK2: a filter typed and sent by Enter keeps the matching rows, and Enter on the way back shows every row again", async ({ page }) => {
    await withService(async ({ base }) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/rules?case=case-rules`);
      // The filters are folded (the final prototype): Enter on the summary opens them.
      await page.locator("summary", { hasText: "Filter the rules" }).focus();
      await page.keyboard.press("Enter");
      await page.getByLabel("Filter by state").focus();
      await page.keyboard.type("draft");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/state=draft/);
      await expect(page.locator("table.rules__table tbody tr")).toHaveCount(1);
      await expect(page.getByText("1 of 5 shown.", { exact: false })).toBeVisible();
      await page.getByRole("link", { name: "Show every rule" }).focus();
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

  test("RUK4: Enter on a rule's name opens its page (RM2a2)", async ({ page }) => {
    await withService(async ({ base }, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/rules?case=case-rules`);
      const link = page.getByRole("link", { name: "Payments just under the limit" });
      await expect(link).toHaveAttribute("href", "/rules?case=case-rules&rule=structuring-rules");
      const asked = page.waitForRequest((r) => r.url().endsWith("/rules?case=case-rules&rule=structuring-rules"));
      await link.focus();
      await page.keyboard.press("Enter");
      await asked;
      await page.waitForLoadState();
      // The rule's own page is walked over its own goldens (RUK5); what it asks of this world is not this world's goldens'.
      const others = conduit.misses.filter(
        (m) => !m.path.startsWith("/v1/investigations/case-rules/rules") && !m.path.startsWith("/v1/me") && m.path !== "/v1/investigations",
      );
      conduit.misses.splice(0, conduit.misses.length, ...others);
    });
  });
});

test.describe("one rule and its changes with scripts (RM2a2)", () => {
  test("RUK5: Tab reaches each download, Show its alerts, Changes and the way back, in the page's order; Enter on Changes, then on Show more, pages on", async ({ page }) => {
    await withService(
      async ({ base }, conduit) => {
        await page.goto(`${base}/session/sign-in`);
        // The sign-in's Home render (FRM1: HM1) reads the case the golden world lists: not the page's, so not a case's misses.
        conduit.misses.splice(0);
        await page.goto(`${base}/rules?case=case-rulebook&rule=rulebook-sentence`);
        expect(await stops(page)).toEqual([
          "a: Skip to main content",
          "a: Home",
          "a: Analyse networks",
          "a: Rules and alerts",
          "input: Search this case", "button: Search",
          "a: Your account", "button: Sign out",
          // Batch 9: Rules and alerts' tree, beside the rule, no leaf current.
          "a: Change case",
          ...treeStops("case-rulebook", null),
          "a: Download as BPMN",
          "a: Download as DMN",
          "a: Show its alerts",
          "a: Changes to this case's rules",
          "a: Held rows",
          "a: Back to all alert rules",
          ...FOOTER_TAB_STOPS,
        ]);
        await page.getByRole("link", { name: "Changes to this case's rules" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/changes=1$/);
        await expect(page.getByText("Showing 1 to 100 of 340 entries.")).toBeVisible();
        await page.getByRole("link", { name: "Show more" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/offset=100$/);
        await expect(page.getByText("Showing 101 to 200 of 340 entries.")).toBeVisible();
      },
      "rule-author",
      ["rule-routes"],
    );
  });
});

test.describe("held rows with scripts (RM6)", () => {
  test("RUK6: Tab reaches each load's reason, Release and load and Reject in the page's order; Enter asks first, and Enter on the answer releases", async ({ page }) => {
    await withService(
      async ({ base }, conduit) => {
        await page.goto(`${base}/session/sign-in`);
        // The sign-in's Home render (FRM1: HM1) reads the case the golden world lists: not the page's, so not a case's misses.
        conduit.misses.splice(0);
        await page.goto(`${base}/rules?case=case-held&held=1`);
        const order = await stops(page);
        // Each load's controls say which load they decide (to a screen reader, after the visible words), so no two stops share a name.
        const first = "2 rows of harbour-payments.csv, held 22 November 2026, 07:30 UTC";
        const second = "1 row of harbour-payments-week-2.csv, held 22 November 2026, 08:15 UTC";
        const tree = treeStops("case-held", null);
        expect(order.slice(0, 17 + tree.length)).toEqual([
          "a: Skip to main content",
          "a: Home",
          "a: Analyse networks",
          "a: Load data",
          "a: Rules and alerts",
          "a: Admin",
          "input: Search this case", "button: Search",
          "a: Your account", "button: Sign out",
          // Batch 9: Rules and alerts' tree, beside the held rows, no leaf current; R109: Change case first.
          "a: Change case",
          ...tree,
          `textarea: Reason (required to reject): ${first}`,
          `button: Release and load: ${first}`,
          `button: Reject: ${first}`,
          `textarea: Reason (required to reject): ${second}`,
          `button: Release and load: ${second}`,
          `button: Reject: ${second}`,
        ]);
        // The tail's length follows the footer's (S3 added its third link).
        expect(order.slice(-(1 + FOOTER_TAB_STOPS.length))).toEqual(["a: Back to all alert rules", ...FOOTER_TAB_STOPS]);
        await page.locator("section.held__load").first().getByRole("button", { name: /^Release and load/ }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Release and load 2 rows of harbour-payments.csv, held 22 November 2026, 07:30 UTC?");
        await page.getByRole("button", { name: "Yes, release and load" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/done=released&links=2$/);
        await expect(page.getByText("Released and loaded: 2 link(s) made.")).toBeVisible();
      },
      "held-author",
      ["held-routes"],
    );
  });
});

test.describe("a rule's frame with scripts (RM2b1)", () => {
  test("RUK7: the dataset chosen and the frame filled by keyboard alone, each group by its arrow keys, and Enter on Save saves the draft", async ({ page }) => {
    await withService(
      async ({ base }) => {
        await page.goto(`${base}/session/sign-in`);
        await page.goto(`${base}/rules?case=case-drafting&new=1`);
        await page.getByLabel("Harbour payments (synthetic)", { exact: true }).focus();
        await page.keyboard.press("Space");
        await page.getByRole("button", { name: "Continue" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/new=1&dataset=ds-harbour$/);
        await page.getByLabel("Rule name", { exact: true }).focus();
        await page.keyboard.type("Payments to new payees");
        // Tab from the name enters each radio group at its chosen item; an arrow key moves the choice within it.
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).name)).toBe("subject");
        await page.getByLabel("Wing team", { exact: true }).focus();
        await page.keyboard.press("Space");
        await page.getByLabel("On a schedule", { exact: true }).focus();
        await page.keyboard.press("Space");
        await page.getByLabel("At", { exact: true }).focus();
        for (let i = 0; i < 8; i += 1) await page.keyboard.press("ArrowDown");
        await expect(page.getByLabel("At", { exact: true })).toHaveValue("7");
        await page.getByRole("button", { name: "Save as a draft" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/draft=rule-drafted-1&done=saved$/);
        await expect(page.getByText("is saved as a draft. A draft never runs.")).toBeVisible();
      },
      "draft-author",
      ["rule-draft-routes"],
    );
  });
});
