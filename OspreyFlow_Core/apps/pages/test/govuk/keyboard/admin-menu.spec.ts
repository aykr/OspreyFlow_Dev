// Admin › Menu by keyboard alone, with scripts (0.7.5 lane B2, FC13; R101; `CLAUDE.md` rule 13): reached from the side navigation by
// Enter; a custom role's level chosen by the arrow keys and saved by Enter, said once; and a place moved down by Enter, said once. The
// Conduit is recorded with the routes' own shapes (`services/api/admin_menu.py`); every request after sign-in is recorded. Synthetic.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { recordedConduit } from "../../kit/page.js";
import type { Recording } from "../../kit/page.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const ROWS = [
  { id: "cases", name: "Cases: graph, map, timeline", levels: ["hidden", "read", "work"], shown: [] },
  { id: "board", name: "Board", levels: ["hidden", "work"], shown: [] },
];
const MENU = {
  rows: ROWS,
  roles: [
    { id: "analyst", name: "Analyst", built_in: true, levels: { cases: "work", board: "work" } },
    { id: "r1", name: "Lead analyst", built_in: false, levels: { cases: "read", board: "hidden" } },
  ],
  order: ["glass", "ingest", "rules", "admin"],
};
const RECORDED: Recording = {
  about: "Admin › Menu by keyboard: an administrator; one custom role, Lead analyst, Board hidden; then Board given Work, and Load data moved down.",
  answers: [
    { request: "GET /v1/me/rights", status: 200, body: { rights: ["administer_system", "manage_people"] } },
    { request: "GET /v1/handling-scheme", status: 404, body: { detail: "Not Found" } },
    { request: "GET /v1/admin/menu", status: 200, body: MENU },
    { request: "PUT /v1/admin/menu", status: 200, body: { saved: 1, menu: { ...MENU, roles: [MENU.roles[0], { ...MENU.roles[1], levels: { cases: "read", board: "work" } }] } } },
    { request: "PUT /v1/admin/menu/order", status: 200, body: { order: ["glass", "rules", "ingest", "admin"] } },
  ],
};

async function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "(page)";
    const label = (el as HTMLInputElement).labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
  });
}
async function tabTo(page: Page, stop: string): Promise<string[]> {
  const passed: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    const name = await focused(page);
    if (name === stop) return passed;
    // A wrap is the first stop again: the Admin frame's way back shares its name, "Admin", with the bar's link.
    if (name === "(page)" || (passed.length > 0 && name === passed[0])) break;
    passed.push(name);
  }
  throw new Error(`Tab never reached ${stop}; it passed ${JSON.stringify(passed)}`);
}

test("AMK1: Menu from the Admin index's card by Enter; Board for Lead analyst set to Work by the arrow keys and saved by Enter; Load data moved down by Enter", async ({ page }) => {
  const token = "tok-admin-menu-keyboard";
  const conduit = await recordedConduit(RECORDED, token);
  const service = await startQueueService(assets, conduit.url, token);
  try {
    await page.goto(`${service.base}/session/sign-in`);
    conduit.unrecorded.splice(0);
    await page.goto(`${service.base}/admin`);
    await tabTo(page, "a: Menu");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${service.base}/admin?section=menu`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Menu");
    // The index's cards read each section's figures (the 6 December prototype's summaries), which `admin-index.spec.ts` walks;
    // what is held to the record from here is the Menu's own.
    conduit.unrecorded.splice(0);
    // The custom role's choices, in the table's order; the built-in role has none.
    const before = await tabTo(page, "select: Board for Lead analyst");
    expect(before.filter((s) => s.startsWith("select: "))).toEqual(["select: Cases: graph, map, timeline for Lead analyst"]);
    await page.keyboard.press("ArrowDown");
    await expect(page.getByLabel("Board for Lead analyst")).toHaveValue("work");
    await tabTo(page, "button: Save the custom roles");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${service.base}/admin?section=menu`);
    await expect(page.getByText("1 change saved.", { exact: false })).toHaveCount(1);
    await tabTo(page, "button: Move down Load data");
    await page.keyboard.press("Enter");
    await expect(page.getByText("The menu's order is saved. Everyone sees it from their next page.")).toHaveCount(1);
    expect(conduit.sent.map((s) => [s.request, JSON.parse(s.body) as unknown])).toEqual([
      ["PUT /v1/admin/menu", { changes: [{ role: "r1", row: "board", level: "work" }] }],
      ["PUT /v1/admin/menu/order", { order: ["glass", "rules", "ingest", "admin"] }],
    ]);
    expect(conduit.unrecorded).toEqual([]);
  } finally {
    await service.stop();
    await conduit.close();
  }
});

test.describe("with scripts off", () => {
  test.use({ javaScriptEnabled: false });
  test("AMS1: the same choice and save, and a move, with scripts off", async ({ page }) => {
    const token = "tok-admin-menu-scripts-off";
    const conduit = await recordedConduit(RECORDED, token);
    const service = await startQueueService(assets, conduit.url, token);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      conduit.unrecorded.splice(0);
      await page.goto(`${service.base}/admin?section=menu`);
      await page.getByLabel("Board for Lead analyst").selectOption("work");
      await page.getByRole("button", { name: "Save the custom roles" }).click();
      await expect(page.getByText("1 change saved.", { exact: false })).toHaveCount(1);
      await page.getByRole("button", { name: "Move down Load data" }).click();
      await expect(page.getByText("The menu's order is saved. Everyone sees it from their next page.")).toHaveCount(1);
      expect(conduit.sent.map((s) => s.request)).toEqual(["PUT /v1/admin/menu", "PUT /v1/admin/menu/order"]);
    } finally {
      await service.stop();
      await conduit.close();
    }
  });
});
