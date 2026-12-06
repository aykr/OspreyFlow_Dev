// The case bar by keyboard alone (0.7.5 batch 8; the owner's ruling R50 B; `CLAUDE.md` rule 13): on a case page the bar's three stops come
// straight after the frame's, before the page's own; words typed in "Search this case" and Enter on Search open the case's search with
// them; Enter on "Ask AI about this case" opens the case's Ask page. With scripts on and off: the bar is a plain form and a link. No
// `page.mouse`, no `.click()`. The service is started for the `govuk` tree against Ask's fixture Conduit (the case's page and its Ask).
import { expect, test } from "@playwright/test";

import { ASK_PATH, CASE_PATH, askTabOrder, withAsk } from "../askServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE_BAR_STOPS, NAV_SEARCH_STOPS } from "../../support/caseBar.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

for (const javaScriptEnabled of [true, false]) {
  test.describe(`the case bar with scripts ${javaScriptEnabled ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled });

    test("CB1: the bar's stops follow the frame's, before the page's own heading; Search by Enter opens the case's search with the words", async ({ page }) => {
      await withAsk(assets, async (base) => {
        await page.goto(`${base}/session/sign-in`);
        await page.goto(`${base}${ASK_PATH}`);
        const stops = await askTabOrder(page);
        // The frame's Search ends the service navigation row before Your account and Sign out (FE1, R96); the bar follows the header's
        // last stop, Sign out (the sketches' order, R79 point 1).
        const account = stops.indexOf("a: Your account");
        expect(stops.slice(account - NAV_SEARCH_STOPS.length, account)).toEqual(NAV_SEARCH_STOPS);
        const after = stops.indexOf("button: Sign out") + 1;
        expect(stops.slice(after, after + CASE_BAR_STOPS.length)).toEqual(CASE_BAR_STOPS);
        await page.getByRole("textbox", { name: "Search this case" }).focus();
        await page.keyboard.type("berth four");
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Search", exact: true })).toBeFocused();
        await page.keyboard.press("Enter");
        const caseId = new URL(`${base}${ASK_PATH}`).searchParams.get("case") ?? "";
        await expect(page).toHaveURL(`${base}/cases/search?case=${encodeURIComponent(caseId)}&q=berth+four`);
      });
    });

    test("CB2: from the case's page, Enter on Ask AI about this case opens the case's Ask page", async ({ page }) => {
      await withAsk(assets, async (base) => {
        await page.goto(`${base}/session/sign-in`);
        await page.goto(`${base}${CASE_PATH}`);
        // From the header's last stop, Sign out: the crumb, then Ask (FE1: Search is the service navigation's, before the account).
        await page.getByRole("button", { name: "Sign out" }).focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        // A link drawn as a button (the pack's button, GOV.UK's link-as-button): announced as a button, opened by Enter.
        await expect(page.getByRole("button", { name: "Ask AI about this case" })).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(`${base}${ASK_PATH}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask & Chat");
      });
    });
  });
}
