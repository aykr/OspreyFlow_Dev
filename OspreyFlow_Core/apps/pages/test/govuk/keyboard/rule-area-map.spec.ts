// A rule's area drawn on the map by keyboard alone, with scripts on (B6, RULE-ED part 4; the owner's R113; ADR-146 Amendment 9;
// `CLAUDE.md` rule 13): on the area page, the case map's drawing (`modules/map/rule-area.page.ts`) writes the corners box, and the person
// then names the area, chooses its link and sets the link, which saves the draft with the drawn area. No `page.mouse`, no `.click()`.
// With scripts off the box alone does the same (`scripts-off/rule-editor.spec.ts`, RW6).
import { expect, test } from "@playwright/test";

import { recording } from "../../kit/page.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withRuleArea } from "../ruleAreaServer.js";

const AREA = "/rules?case=case-b4&draft=rule-ed-1&link=at_location";
const READY = '#map[data-map-state="ready"]';

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("a rule's area drawn on the map, by keyboard", () => {
  test("RAM1: Draw on the map, three corners added with Space, Enter finishes into the corners box; then the link is set and saved", async ({ page }) => {
    await withRuleArea(assets, recording("rule-editor"), async (base, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${AREA}`);
      await expect(page.locator(READY)).toBeVisible({ timeout: 20_000 });
      const start = page.getByRole("button", { name: "Draw on the map" });
      await start.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-drawing", "on");
      // The focus is on the map: an arrow moves it, Space adds a corner at its centre.
      for (const arrow of ["ArrowRight", "ArrowDown", "ArrowLeft"]) {
        await page.keyboard.press(" ");
        await page.keyboard.press(arrow);
        await page.waitForTimeout(400);
      }
      await expect(page.locator("#map")).toHaveAttribute("data-draw-corners", "3");
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-drawing", "off");
      const corners = (await page.locator("#corners").inputValue()).split("\n").filter((l) => l.trim() !== "");
      expect(corners).toHaveLength(3);
      await expect(page.locator("#corners")).toBeFocused();
      // The rest of the form, by keyboard: name, link type, then Set the link.
      await page.getByRole("textbox", { name: /The area's name/ }).focus();
      await page.keyboard.type("the perimeter road");
      await page.locator("input[name=link_type][value=present_at]").focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Set the link" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/rules?case=case-b4&draft=rule-ed-1&done=saved`);
      const sent = conduit.sent.filter((s) => s.request === "PUT /v1/investigations/case-b4/rules/rule-ed-1/draft").map((s) => JSON.parse(s.body) as { sentence: { relationship: { area: { points: unknown[] } } } });
      expect(sent[0]?.sentence.relationship.area.points).toHaveLength(3);
    });
  });
});
