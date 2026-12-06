// The frame's own links and search, each reached by Tab, focused, and followed by Enter (CLAUDE.md rule 13; the frame review's S6; 0.7.5
// group 4, FRAME_SKETCH_v3 layers 2 and 5). The walks (`cases.spec.ts` and every page's) prove these are stops in their place; this file
// proves each one goes where it says. The world is `casesServer.ts`'s: its pages server, the in-memory store, and the fixture Conduit, which
// answers the case list's `q` as the real route does (it filters by name and refuses what the route refuses).
//
// Which test fails if it is broken (rule 12):
//  - the Generic header's home link not reached by Tab, or Enter on it not opening Home                    -> FL-K1
//  - "Where you are"'s place link on a case's page not reached, or Enter on it not opening the place's page  -> FL-K2
//  - the search of your cases (outside a case) not reached, or typing and Enter not opening the list's search -> FL-K3
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openCases, withCases } from "../casesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test("FL-K1: the Generic header's home link is the stop after the skip link, and Enter on it opens Home", async ({ page }) => {
  await withCases(assets, async (base) => {
    await openCases(page, base, "/cases");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
    await page.keyboard.press("Tab");
    const home = page.locator(".govuk-generic-header").getByRole("link");
    await expect(home).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`^${base}/$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
  });
});

test("FL-K2: on a case's page, Where you are's place link is the context bar's first stop, and Enter on it opens Your cases", async ({ page }) => {
  await withCases(assets, async (base) => {
    await openCases(page, base, "/cases?case=k-harbour");
    // The last of the service navigation's stops is Sign out; the context bar's first is the place, a parent crumb.
    await page.getByRole("button", { name: "Sign out" }).focus();
    await page.keyboard.press("Tab");
    const crumb = page.locator(".app-context-bar__where").getByRole("link", { name: "Analyse networks" });
    await expect(crumb).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your cases");
  });
});

test("FL-K3: outside a case, Shift+Tab from Your account reaches the search of your cases; words typed and Enter open the list kept to them", async ({ page }) => {
  await withCases(assets, async (base) => {
    await openCases(page, base, "/");
    // FE1 (R96): the search ends the service navigation row, before Your account: Search, then its box, going back.
    await page.getByRole("link", { name: "Your account" }).focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    const box = page.getByRole("textbox", { name: "Search your cases" });
    await expect(box).toBeFocused();
    await page.keyboard.type("harbour");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?q=harbour$`));
    // The fixture filters as the route does: one of this reader's two cases holds the word.
    await expect(page.locator("[data-cases-searched]")).toHaveText("1 case has “harbour” in its name.");
    await expect(page.locator("main table tbody tr")).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: "Search your cases" })).toHaveValue("harbour");
    // Search is the box's own button: Tab from the box, Enter on it, the same.
    await page.getByRole("textbox", { name: "Search your cases" }).fill("ferry");
    await page.keyboard.press("Tab");
    await expect(page.locator(".govuk-service-navigation").getByRole("button", { name: "Search" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?q=ferry$`));
    await expect(page.locator("[data-cases-searched]")).toHaveText("1 case has “ferry” in its name.");
  });
});
