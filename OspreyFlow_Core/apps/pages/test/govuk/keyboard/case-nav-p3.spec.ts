// P3 of the 0.7.5 patterns (the owner's R223 and R225) by keyboard alone, with scripts on (`CLAUDE.md` rule 13: each moved or new control
// proved to act, not only to open). On the graph (`liveGraphServer.ts`, a reader holding every right the row and the toolbar offer):
//
// Which case fails if it is broken (rule 12):
//  - Case not reached by Tab, Enter not opening it, or the next Tab not on its first link                           -> CK1
//  - a page under Case not reached by Tab once Case is open, or Enter on it not opening that page                    -> CK2
//  - Reports or Dossiers, now tabs of the row, not reached by Tab or not followed by Enter                            -> CK3
//  - the toolbar's Tools not reached by Tab, Enter not opening it, or one of its pages not followed by Enter          -> CK4
//  - a canvas control in Tools (Grid) not acting on Enter, or Tools left open with the focus lost                    -> CK5
// No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, READY, edgeOf, nodeOf, openLive, withLive } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context, page }) => {
  await viaProxy(context);
  await page.setViewportSize({ width: 1440, height: 900 });
});

const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("k-a", "Person", { family_name: "Okafor", given_names: "Lee" }), nodeOf("k-b", "Location", { name: "Wing F" })],
  edges: [edgeOf("k-e", "k-a", "k-b")],
};
const RIGHTS = ["investigate", "read_reports", "trace_ownership"];
const q = `?case=${CASE}`;

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

const caseMenu = (page: Page): Locator => page.locator("main nav[aria-label='This case'] details");
const tools = (page: Page): Locator => page.locator(".live-graph__toolbar details");
const run = (body: (page: Page, base: string) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await body(page, base);
    },
    { snapshots: [SNAPSHOT], level: "editor", rights: RIGHTS },
  );
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("CK1: Case by Tab and Enter opens; the next Tab lands on its first page, Where to start", run(async (page) => {
  const menu = caseMenu(page);
  await tabTo(page, menu.locator("summary"));
  await expect(menu).not.toHaveAttribute("open", "");
  await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("open", "");
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("link", { name: "Where to start", exact: true })).toBeFocused();
}));

const CASE_PAGES: [string, string][] = [
  ["Where to start", `/cases/explore${q}#starters`],
  ["History and restore", `/cases/history${q}`],
  ["Assessment", `/cases/assessment${q}`],
  ["Site plans", `/cases/sites${q}`],
  ["Add items from a list", `/cases/graph/add${q}`],
  ["Case settings", `/cases${q}&settings=1`],
];

test("CK2: each page under Case, reached by Tab once Case is open, is opened by Enter", run(async (page, base) => {
  for (const [name, href] of CASE_PAGES) {
    await openLive(page, base);
    const menu = caseMenu(page);
    await tabTo(page, menu.locator("summary"));
    await page.keyboard.press("Enter");
    await expect(menu, name).toHaveAttribute("open", "");
    await tabTo(page, menu.getByRole("link", { name, exact: true }));
    await page.keyboard.press("Enter");
    await expect(page, name).toHaveURL(new RegExp(`${escaped(href)}$`));
  }
}));

test("CK3: Reports and Dossiers, tabs of the row, are followed by Tab and Enter", run(async (page, base) => {
  for (const [name, href] of [["Reports", `/reports/canvas${q}`], ["Dossiers", `/cases/dossiers${q}`]] as const) {
    await openLive(page, base);
    await tabTo(page, page.locator("main nav[aria-label='This case']").getByRole("link", { name, exact: true }));
    await page.keyboard.press("Enter");
    await expect(page, name).toHaveURL(new RegExp(`${escaped(href)}$`));
  }
}));

const TOOL_PAGES: [string, string][] = [
  ["Analyse", `/cases/graph${q}&analyse=connected#analyse`],
  ["Query builder", `/cases/patterns${q}`],
  ["Find connections", `/cases/connections${q}`],
  ["Find paths", `/cases/paths${q}`],
  ["Neighbourhood risk of an item", `/cases/risk${q}`],
  ["Connection strength", `/connection-strength${q}`],
];

test("CK4: the toolbar's Tools by Tab and Enter opens; each of its pages is followed by Tab and Enter", run(async (page, base) => {
  for (const [name, href] of TOOL_PAGES) {
    await openLive(page, base);
    await expect(page.locator(READY), name).toHaveCount(1);
    const menu = tools(page);
    await tabTo(page, menu.locator("summary"));
    await expect(menu.locator("summary")).toHaveText("Tools");
    await page.keyboard.press("Enter");
    await expect(menu, name).toHaveAttribute("open", "");
    await tabTo(page, menu.getByRole("link", { name, exact: true }));
    await page.keyboard.press("Enter");
    await expect(page, name).toHaveURL(new RegExp(`${escaped(href)}$`));
  }
}));

test("CK5: Grid, under Tools, acts on Enter; Tools closes with the focus back on its summary", run(async (page) => {
  const menu = tools(page);
  await tabTo(page, menu.locator("summary"));
  await page.keyboard.press("Enter");
  // By its markup: closed, Tools' contents leave the accessibility tree, so a role query would not find Grid to read it after.
  const grid = menu.locator('button[data-action="grid"]');
  await tabTo(page, grid);
  await expect(grid).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(grid).toHaveAttribute("aria-pressed", "false");
  await expect(menu).not.toHaveAttribute("open", "");
  await expect(menu.locator("summary")).toBeFocused();
}));
