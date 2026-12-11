// A case's walk, lifted from the owner's visual sweep of 9 December 2026 (R205: `visual_sweep_2026-12-09/tests/walkthrough.spec.ts`,
// whose last run there was 27 passed) into the R200 frame: role and label locators only, no pixel asserts, no ids. Each test names the
// sweep finding it guards (FINDINGS.md's F-numbers). Every test here also runs under `fixtures.ts`'s 5xx and console checks.
//
// A `test.fail` is a known fault, STRICT: it states the wanted behaviour and is shown failing today. If it passes, Playwright reports
// "expected to fail, but passed" and the run fails, so whoever lands the fix takes the marker off in the same change (rule 15: shown
// red first). F02 keeps the sweep's own tightening (it reads the strip only after its reads finish). F09 reads the h2 elements
// themselves, by text content: its two "empty" headings were a closed fold's, so it is a plain check, not a known fault.
//
// The sweep walked the HMP fixture and Operation Ledger, and skipped Fenwick Moor; so do these (prison-intelligence's spec walks its
// own steps file).

import type { Page } from "@playwright/test";

import { GRAPH_TO_MAP_BUDGET_MS } from "./budgets.js";
import { withinBudget } from "./checks.js";
import { expect, test } from "./fixtures.js";

async function openCase(page: Page, name: string): Promise<void> {
  await page.goto("/cases");
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

async function view(page: Page, nav: "Views of this case" | "This case" | "Places", link: string): Promise<void> {
  const a = page.getByRole("navigation", { name: nav }).getByRole("link", { name: link, exact: true });
  const href = await a.getAttribute("href");
  expect(href, `${nav} has no link "${link}"`).not.toBeNull();
  await page.goto(href ?? ""); // the link's own address: the graph page aborts reads on a click-away
}

export function walkCase(name: string, options: { narrow?: boolean } = {}): void {
  test.describe(name, () => {
    test("the frame: marking, places, phase, where you are, footer (frame sketch v3 §1)", async ({ page }) => {
      await openCase(page, name);
      await expect(page.getByRole("region", { name: "Protective marking" })).toContainText("OFFICIAL");
      const places = page.getByRole("navigation", { name: "Places" });
      for (const l of ["Analyse networks", "Load data", "Rules and alerts"]) {
        await expect(places.getByRole("link", { name: l, exact: true })).toBeVisible();
      }
      await expect(page.getByRole("region", { name: "Service phase" })).toContainText("Beta");
      await expect(page.getByRole("region", { name: "Where you are" })).toContainText(name);
      await expect(page.getByRole("contentinfo")).toContainText("Accessibility statement");
    });

    test.fail("F03 'Where you are' carries no stray punctuation", async ({ page }) => {
      await openCase(page, name);
      await view(page, "Views of this case", "Map");
      const where = page.getByRole("region", { name: "Where you are" });
      await expect(where).not.toContainText("› ,");
      await expect(where.getByText(/^\s*,\s*$/)).toHaveCount(0);
    });

    test("case home: About this case, its contents and what you can do", async ({ page }) => {
      await page.goto("/cases");
      await page.getByRole("link", { name: `About this case for ${name}` }).click();
      await expect(page.getByRole("heading", { level: 1, name: "About this case" })).toBeVisible();
      for (const h of ["Case details", "What you can do in this case"]) {
        await expect(page.getByRole("heading", { level: 2, name: h })).toBeVisible();
      }
    });

    test("Where to start offers starter questions and the most connected", async ({ page }) => {
      await openCase(page, name);
      await view(page, "This case", "Where to start");
      await expect(page.getByRole("heading", { level: 2, name: "Starter questions" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "Most connected" })).toBeVisible();
    });

    test.fail("F01 an empty graph points to the most-connected item (or Where to start's list)", async ({ page }) => {
      await openCase(page, name);
      const empty = page.getByText("Nothing is on this case's graph yet");
      await expect(empty).toBeVisible();
      // Wanted: the empty-graph message itself offers the most connected (a link or a button), not only the words "Choose Where
      // to start".
      const box = page.locator(":is(div,p,section)", { has: empty }).last();
      await expect(
        box.getByRole("link", { name: /most connected/i }).or(box.getByRole("button", { name: /most connected/i })),
      ).toBeVisible({ timeout: 8000 });
    });

    test.fail("F02 the graph's timeline does not say 'no dated events' beside a count of them", async ({ page }) => {
      await openCase(page, name);
      // Wait for the strip to be drawn, then read both sentences it can carry.
      await expect(page.getByText(/Timeline · [\d,]+ dated events/)).toBeVisible();
      await page.waitForLoadState("networkidle"); // the contradiction appears once the strip's reads finish
      await expect(page.getByText("This case has no dated events")).toHaveCount(0);
    });

    test.fail("F05 a page's title is its largest heading (Graph, Timeline, Board)", async ({ page }) => {
      await openCase(page, name);
      for (const [nav, link] of [[null, null], ["Views of this case", "Timeline"], ["Views of this case", "Board"]] as const) {
        if (nav) await view(page, nav, link);
        const size = async (loc: ReturnType<Page["locator"]>): Promise<number> =>
          parseFloat(await loc.first().evaluate((e) => getComputedStyle(e).fontSize));
        const h1 = await size(page.getByRole("heading", { level: 1 }));
        const h2s = page.getByRole("heading", { level: 2 });
        if (await h2s.count()) expect(h1).toBeGreaterThanOrEqual(await size(h2s));
      }
    });

    test("Map: the basemap not built is said in words, with the table kept (MP26)", async ({ page }) => {
      await openCase(page, name);
      await view(page, "Views of this case", "Map");
      const built = await page.locator("[data-map-state]").getAttribute("data-map-state");
      if (built === "not-built") {
        await expect(page.getByText("The map's basemap has not been built")).toBeVisible();
        await expect(page.getByRole("link", { name: "Skip to the table of places" })).toBeAttached();
      } else {
        await expect(page.locator("[data-map-state]")).toHaveAttribute("data-map-state", "ready");
      }
    });

    test("Graph to Map by its link is ready within its budget (the sweep's B4; R208)", async ({ page }) => {
      test.setTimeout(GRAPH_TO_MAP_BUDGET_MS + 60_000);
      await openCase(page, name);
      const map = page.getByRole("navigation", { name: "Views of this case" }).getByRole("link", { name: "Map", exact: true });
      await withinBudget("Graph to Map", GRAPH_TO_MAP_BUDGET_MS, () => map.click(), page.locator("[data-map-state]"));
    });

    test("Timeline: its window, kinds of event and events over time", async ({ page }) => {
      await openCase(page, name);
      await view(page, "Views of this case", "Timeline");
      await expect(page.getByRole("heading", { level: 2, name: "The case's timeline" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
      await expect(page.getByLabel("From")).toBeVisible();
      await expect(page.getByLabel("To")).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "Events over time" })).toBeVisible();
    });

    test("Board: the case's boards and making one", async ({ page }) => {
      await openCase(page, name);
      await view(page, "Views of this case", "Board");
      await expect(page.getByRole("heading", { level: 2, name: "Whiteboards in this case" })).toBeVisible();
      await expect(page.getByLabel("Board name")).toBeVisible();
      await expect(page.getByRole("button", { name: "Make the board" })).toBeVisible();
    });

    test("Reports, Case settings, Rules and alerts, Load data open with their titles", async ({ page }) => {
      await openCase(page, name);
      const caseUrl = page.url();
      const checks: [Parameters<typeof view>[1], string, string | RegExp][] = [
        ["This case", "Reports", "Alert monitoring"],
        ["This case", "Case settings", "Case settings"],
        ["Places", "Rules and alerts", "Alerts"],
        ["Places", "Load data", "Load data"],
      ];
      for (const [nav, link, h1] of checks) {
        await page.goto(caseUrl);
        await view(page, nav, link);
        await expect(page.getByRole("heading", { level: 1, name: h1 })).toBeVisible();
      }
    });

    test("F09 Load data's headings all have words (no empty h2)", async ({ page }) => {
      await openCase(page, name);
      await view(page, "Places", "Load data");
      // An empty h2 has no accessible name, so getByRole skips it: read the elements themselves. By their text content, not their
      // rendered text: "Your roles" and "Your rights" sit in the closed "Roles, teams and Authors" details (views/studio/frame.njk),
      // where innerText reads "" (B7's measurement, 9 December 2026; the conductor: the sweep's F09 was this, not a fault, so it is
      // a plain check here, not a known fault).
      await expect(page.getByRole("heading", { level: 1, name: "Load data" })).toBeVisible();
      for (const t of await page.locator("h2").allTextContents()) expect(t.trim()).not.toBe("");
    });

    test("no 5xx and no console error across the case's pages", async ({ page }) => {
      // Each page is let finish its own reads before the next is opened; the checks themselves are `fixtures.ts`'s, over the
      // whole test, console errors included (the sweep's own version counted script errors alone).
      await openCase(page, name);
      const caseUrl = page.url();
      for (const [nav, link] of [
        ["Views of this case", "Timeline"], ["Views of this case", "Board"], ["This case", "Where to start"],
        ["This case", "Reports"], ["This case", "Case settings"], ["Places", "Rules and alerts"], ["Places", "Load data"],
      ] as const) {
        await page.goto(caseUrl);
        await view(page, nav, link);
        await page.waitForLoadState("networkidle");
      }
    });

    if (options.narrow) {
      test.describe("at 390 wide", () => {
        test.use({ viewport: { width: 390, height: 844 } });
        test("no page of a case scrolls sideways", async ({ page }) => {
          await openCase(page, name);
          const caseUrl = page.url();
          for (const [nav, link] of [
            [null, null], ["Views of this case", "Map"], ["Views of this case", "Timeline"], ["Places", "Load data"],
          ] as const) {
            await page.goto(caseUrl);
            if (nav) await view(page, nav, link);
            const sideways = await page.evaluate(
              () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            );
            expect(sideways, `${link ?? "Graph"} scrolls sideways`).toBe(false);
          }
        });
      });
    }
  });
}
