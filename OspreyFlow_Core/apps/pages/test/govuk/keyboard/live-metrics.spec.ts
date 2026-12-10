// The live graph page's Ranking section by keyboard alone, with scripts on (slice GG4i2; `CLAUDE.md` rule 13; scenario MT15): one case for
// each `METRICS_PANEL_ACTIONS` id the panel offers (`OFFERED_METRICS_ACTIONS`), each proving its action end to end and calling
// `registerCovered` where it does, and a last case that checks every offered id was proved (`assertAllCovered`). The four filter ids are
// `NOT_OFFERED_METRICS_ACTIONS`, GG4i4's. The page runs against the real forwarder and the fixture Conduit of `metricsConduit.ts`.
// No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_METRICS_ACTIONS } from "../../../modules/graph/liveMetrics.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, openLive, withLive } from "../liveGraphServer.js";
import { METRICS_WORLD, metricsSnapshot } from "../metricsConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

const fold = (page: Page): Locator => page.locator('button[data-action="ranking-fold"]');
const items = (page: Page): Locator => page.locator("#live-metrics-table table tbody tr th button");

const run = (body: (page: Page) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(page.locator("#live-metrics-by option").first()).toBeAttached();
      await body(page);
    },
    { snapshots: [metricsSnapshot("analyst")], level: "editor", rightsByReader: [METRICS_WORLD.answers.rights["analyst"]?.rights ?? []], metrics: { readers: ["analyst"] } },
  );

/** Opens the section by Tab and Enter, then chooses the measure by its select (typed, since an arrow on a closed select opens it on macOS). */
async function rankByKeys(page: Page, typed: string, value: string): Promise<void> {
  await tabTo(page, fold(page));
  await page.keyboard.press("Enter");
  await expect(items(page).first()).toBeVisible();
  const by = page.getByRole("combobox", { name: "Rank by" });
  await tabTo(page, by);
  await page.keyboard.type(typed);
  await expect(by).toHaveValue(value);
  await tabTo(page, page.getByRole("button", { name: "Rank", exact: true }));
  await page.keyboard.press("Enter");
}

test("MT15a: Enter on Ranking, in the toolbar, opens the ranking loaded in the side column's Analyse panel, ranked at once, and Enter folds it again", run(async (page) => {
  // The owner's answer 2 (5 December 2026): Ranking is a display option in the toolbar; its figures are in the Analyse panel (P5: Metrics is one of its tabs).
  await expect(page.locator(".live-graph__toolbar button[data-action='ranking-fold']")).toHaveCount(1);
  await tabTo(page, fold(page));
  await expect(fold(page)).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('#analyse #live-metrics-body')).toBeVisible();
  await expect(items(page).first()).toHaveText("Hale, Rowan");
  await expect(page.locator("#live-metrics-table caption")).toHaveText("Ranked 1 to 20 of 20 in view");
  await page.keyboard.press("Enter");
  await expect(page.locator("#live-metrics-body")).toBeHidden();
  await expect(fold(page)).toBeFocused();
  registerCovered("METRICS_PANEL_ACTIONS", "ranking-opens-loaded-and-folds-by-keyboard");
}));

test("MT15b: Tab to an item's button and Enter focuses and centres it on the canvas and says it", run(async (page) => {
  await tabTo(page, fold(page));
  await page.keyboard.press("Enter");
  const ash = items(page).filter({ hasText: "Ash Cole" });
  await tabTo(page, ash);
  await page.keyboard.press("Enter");
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Ash Cole");
  await expect(page.locator("#live-graph-announce")).toHaveText("Ash Cole, Person, 8 links");
  const canvas = page.getByRole("application", { name: "The case's live graph" });
  const box = await canvas.boundingBox();
  await expect.poll(async () => {
    const [x, y] = ((await canvas.getAttribute("data-focused-screen")) ?? "0,0").split(",").map(Number);
    return Math.abs((x ?? 0) - (box?.width ?? 0) / 2) < 40 && Math.abs((y ?? 0) - (box?.height ?? 0) / 2) < 40;
  }).toBe(true);
  registerCovered("METRICS_PANEL_ACTIONS", "row-select-and-centre");
}));

test("MT15c: ranked by connection strength, Enter on Strength legend folds and opens the list of influencers in force", run(async (page) => {
  await rankByKeys(page, "Conn", "connection_strength");
  const influencers = page.getByRole("list", { name: "Strength influencers" });
  await expect(influencers).toBeVisible();
  await tabTo(page, page.getByRole("button", { name: "Strength legend" }));
  await page.keyboard.press("Enter");
  await expect(influencers).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(influencers).toBeVisible();
  await expect(influencers.getByRole("listitem")).toHaveCount(3);
  await expect(influencers).toContainText("Case override");
  registerCovered("METRICS_PANEL_ACTIONS", "legend-lists-the-strength-influencers-by-keyboard");
}));

test("MT15d: the strength legend's composition says the case is under rarity plus adds, folded and opened by keyboard", run(async (page) => {
  await rankByKeys(page, "Conn", "connection_strength");
  const composition = page.locator("#live-metrics-composition");
  await expect(composition).toContainText("Case override");
  await expect(composition).toContainText("Composition: rarity plus adds (this case's own)");
  await tabTo(page, page.getByRole("button", { name: "Strength legend" }));
  await page.keyboard.press("Enter");
  await expect(composition).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(composition).toBeVisible();
  registerCovered("METRICS_PANEL_ACTIONS", "legend-shows-the-composition-by-keyboard");
}));

test("MT15e: every action the Ranking section offers was proved by a case above", () => {
  assertAllCovered("METRICS_PANEL_ACTIONS", OFFERED_METRICS_ACTIONS);
});
