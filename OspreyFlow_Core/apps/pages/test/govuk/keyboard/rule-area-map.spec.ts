// A rule's area drawn on the map by keyboard alone, with scripts on (B6, RULE-ED part 4; the owner's R113; ADR-146 Amendment 9;
// `CLAUDE.md` rule 13): on the area page, the case map's drawing (`modules/map/rule-area.page.ts`) writes the corners box, and the person
// then names the area, chooses its link and sets the link, which saves the draft with the drawn area. Every control is reached by Tab
// (the pages review's M4); no `page.mouse`, no `.click()`. With scripts off the box alone does the same (`scripts-off/rule-editor.spec.ts`,
// RW6).
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { recording } from "../../kit/page.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withRuleArea } from "../ruleAreaServer.js";

const AREA = "/rules?case=case-b4&draft=rule-ed-1&link=at_location";
const READY = '#map[data-map-state="ready"]';
const PUT = "PUT /v1/investigations/case-b4/rules/rule-ed-1/draft";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Tab until `target` has focus; fails if Tab never reaches it. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  const handle = await target.elementHandle();
  if (handle === null) throw new Error("the control to reach is not on the page");
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await handle.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached the control");
}

/** Three corners added at the map's centre, moving it between with the arrows. */
async function threeCorners(page: Page): Promise<void> {
  for (const arrow of ["ArrowRight", "ArrowDown", "ArrowLeft"]) {
    await page.keyboard.press(" ");
    await page.keyboard.press(arrow);
    await page.waitForTimeout(400);
  }
  await expect(page.locator("#map")).toHaveAttribute("data-draw-corners", "3");
}

test.describe("a rule's area drawn on the map, by keyboard", () => {
  test("RAM1: Draw on the map, three corners with Space, Enter finishes into the corners box and sends nothing; then the link is set and saved", async ({ page }) => {
    await withRuleArea(assets, recording("rule-editor"), async (base, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${AREA}`);
      await expect(page.locator(READY)).toBeVisible({ timeout: 20_000 });
      await tabTo(page, page.getByRole("button", { name: "Draw on the map" }));
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-drawing", "on");
      await threeCorners(page);
      // A mark on this page's window: a form sent would load another page, and the mark would be gone.
      await page.evaluate(() => {
        (window as unknown as { b6Stayed?: boolean }).b6Stayed = true;
      });
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-drawing", "off");
      // The pages review's S1, asked first: finishing sends nothing; the form goes only when the person sets the link.
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as unknown as { b6Stayed?: boolean }).b6Stayed === true), "the form was sent on finishing the drawing").toBe(true);
      expect(conduit.calls.filter((c) => c === PUT), "a draft saved on finishing the drawing").toEqual([]);
      await expect(page).toHaveURL(`${base}${AREA}`);
      expect((await page.locator("#corners").inputValue()).split("\n").filter((l) => l.trim() !== "")).toHaveLength(3);
      await expect(page.locator("#corners")).toBeFocused();
      await tabTo(page, page.getByRole("textbox", { name: /The area's name/ }));
      await page.keyboard.type("the perimeter road");
      await expect(page.locator("input[name=link_type][value=present_at]")).toBeChecked(); // the one place link, chosen already
      await tabTo(page, page.getByRole("button", { name: "Set the link" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/rules?case=case-b4&draft=rule-ed-1&done=saved`);
      const sent = conduit.sent.filter((s) => s.request === PUT).map((s) => JSON.parse(s.body) as { sentence: { relationship: { area: { points: unknown[] } } } });
      expect(sent[0]?.sentence.relationship.area.points).toHaveLength(3);
    });
  });

  test("RAM2: Esc cancels a drawing: the corners box is left as it was, and the focus goes back to Draw on the map", async ({ page }) => {
    await withRuleArea(assets, recording("rule-editor"), async (base, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${AREA}`);
      await expect(page.locator(READY)).toBeVisible({ timeout: 20_000 });
      const start = page.getByRole("button", { name: "Draw on the map" });
      await tabTo(page, start);
      await page.keyboard.press("Enter");
      await threeCorners(page);
      await page.keyboard.press("Escape");
      await expect(page.locator("#map")).toHaveAttribute("data-drawing", "off");
      await expect(page.locator("#map")).toHaveAttribute("data-draw-corners", "0");
      await expect(page.locator("#corners")).toHaveValue("");
      await expect(start).toBeFocused();
      expect(conduit.calls.filter((c) => c === PUT)).toEqual([]);
    });
  });
});
