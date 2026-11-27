// The top bar (ADR-065), in a real browser. Two things a unit test cannot see: that the menus can
// be clicked (nothing sits over them) and that the bar stays on one line with Filters inside the
// search box. The keyboard routes are the rule 13 proof for the case menu and the account menu.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { checkUndecidedContrast } from "../a11y/undecidedContrast";

declare global {
  interface Window {
    __TOPBAR__?: { opened: string | null; browsed: boolean; signedOut: boolean; rail: string[] };
  }
}

// Wide enough for the whole bar, with the resolution slider, on one line. Narrower windows wrap
// whole items onto a second line (`.app-header`), which is the intended fallback.
test.use({ viewport: { width: 1440, height: 400 } });

test("the case choice and the account are one button each, and the bar is one line", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  await expect(page.getByRole("button", { name: /^Case: Enron corpus/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /osprey-demo-analyst · OFFICIAL/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /osprey-demo-analyst/ })).toContainText("OFFICIAL");
  await expect(page.getByRole("button", { name: "All cases" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  const height = (await page.locator("header.app-header").boundingBox())!.height;
  expect(height).toBeLessThan(60);
});

test("the Filters icon sits inside the search box", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  const box = (await page.getByRole("combobox").boundingBox())!;
  const filters = (await page.getByRole("button", { name: "Filters" }).boundingBox())!;
  expect(filters.x).toBeGreaterThanOrEqual(box.x);
  expect(filters.x + filters.width).toBeLessThanOrEqual(box.x + box.width);
  expect(filters.y).toBeGreaterThanOrEqual(box.y);
  expect(filters.y + filters.height).toBeLessThanOrEqual(box.y + box.height);
});

test("with the mouse: choose another case, browse all cases, sign out", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  await page.getByRole("button", { name: /^Case:/ }).click({ timeout: 3000 });
  await page.getByRole("button", { name: /PaySim mobile money/ }).click({ timeout: 3000 });
  expect(await page.evaluate(() => window.__TOPBAR__?.opened)).toBe("c2");

  await page.getByRole("button", { name: /^Case:/ }).click({ timeout: 3000 });
  await page.getByRole("button", { name: "All cases" }).click({ timeout: 3000 });
  expect(await page.evaluate(() => window.__TOPBAR__?.browsed)).toBe(true);

  await page.getByRole("button", { name: /osprey-demo-analyst/ }).click({ timeout: 3000 });
  await page.getByRole("button", { name: "Sign out" }).click({ timeout: 3000 });
  expect(await page.evaluate(() => window.__TOPBAR__?.signedOut)).toBe(true);
});

test("with the keyboard: open the case menu, move through it, choose, and Escape closes", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  const trigger = page.getByRole("button", { name: /^Case:/ });
  await expect(trigger).toBeVisible();
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Case menu" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "Case menu" })).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab"); // the open case
  await page.keyboard.press("Tab"); // the next case
  await expect(page.getByRole("button", { name: /PaySim mobile money/ })).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.__TOPBAR__?.opened)).toBe("c2");
  await expect(page.getByRole("group", { name: "Case menu" })).toHaveCount(0);
});

test("with the keyboard: tabbing out of an open menu closes it, and the account menu signs out", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  await expect(page.getByRole("button", { name: /^Case:/ })).toBeVisible();
  await page.getByRole("button", { name: /^Case:/ }).focus();
  await page.keyboard.press("Enter");
  // Two cases, All cases and New case are inside the menu; the next Tab leaves it, and the case line under the bar
  // (ADR-145 Amendment 15), for what follows.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
  await expect(page.getByRole("group", { name: "Case menu" })).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement !== document.body && !document.activeElement?.closest(".context-banner"))).toBe(true);

  await page.getByRole("button", { name: /osprey-demo-analyst/ }).focus();
  await page.keyboard.press("Enter");
  // ADR-115 Amendment 1: the theme is an icon in the bar now, so the menu goes straight to Sign out.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.__TOPBAR__?.signedOut)).toBe(true);
});

test("with the keyboard: the theme is switched from its icon in the bar, and the page changes (ADR-115 Amendment 1)", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const theme = page.getByRole("button", { name: "Switch to the light theme" });
  // In the bar, just before the account, and not in the account menu.
  const account = page.getByRole("button", { name: /osprey-demo-analyst/ });
  await expect(theme).toBeVisible();
  await theme.focus();
  await page.keyboard.press("Tab");
  await expect(account).toBeFocused();
  await account.press("Enter");
  await expect(page.getByRole("menu").or(page.getByRole("group")).getByRole("button", { name: /Switch to the/ })).toHaveCount(0);
  await account.press("Escape");
  await theme.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const after = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(after).not.toBe(before);
  // The same icon, now offering dark, keeps focus and switches back.
  const back = page.getByRole("button", { name: "Switch to the dark theme" });
  await expect(back).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // The bar is still one line.
  const height = (await page.locator("header.app-header").boundingBox())!.height;
  expect(height).toBeLessThan(60);
});

test("the search hint floats over the page, keeps the bar one line, and fades by itself", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  const hint = page.getByRole("status");
  await page.getByRole("combobox").fill("per");
  await expect(hint).toContainText("more match");
  // It is laid over the page, not part of the bar: the bar does not grow to hold it.
  const height = (await page.locator("header.app-header").boundingBox())!.height;
  expect(height).toBeLessThan(60);
  const bar = (await page.locator("header.app-header").boundingBox())!;
  const text = (await hint.boundingBox())!;
  expect(text.y).toBeGreaterThanOrEqual(bar.y + bar.height - 8);
  await expect(hint).not.toHaveAttribute("data-faded", "true");
  // Then it dissolves; the words stay readable for anyone using a screen reader.
  await expect(hint).toHaveAttribute("data-faded", "true", { timeout: 7000 });
  await expect.poll(() => hint.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  await expect(hint).toContainText("more match");
  expect((await page.locator("header.app-header").boundingBox())!.height).toBeLessThan(60);
});

test("the Filters panel floats over the page too, so opening it does not grow the bar", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  await page.getByRole("button", { name: "Filters" }).click();
  await expect(page.getByText("Ignore case")).toBeVisible();
  expect((await page.locator("header.app-header").boundingBox())!.height).toBeLessThan(60);
});

// ADR-115 Amendment 2 (found in the signed-in sitting, 14 October 2026: one fixed-height line 1,189 px wide, the
// account menu off screen and the page scrolling sideways), as ADR-115 Amendment 7 has it: the bar folds first, and
// whole items wrap only once everything that folds has folded. Whether 924 then fits on one line is the platform's
// fonts' (it does on macOS, not on Linux), so at 924 the case holds what is true on both; at 700 nothing fits on one
// line with any font, and the two lines are proved there.
async function nothingLeaves(page: import("@playwright/test").Page, width: number) {
  const account = page.getByRole("button", { name: /osprey-demo-analyst · OFFICIAL/ });
  await expect(account).toBeVisible();
  const box = (await account.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  await expect(account).toContainText("OFFICIAL"); // the clearance stays on screen
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
}

test("at 924 wide the bar folds before it wraps, and nothing leaves the window (ADR-115 Amendments 2 and 7)", async ({ page }) => {
  await page.setViewportSize({ width: 924, height: 600 });
  await page.goto("/keyboard/top-bar-harness.html");
  await nothingLeaves(page, 924);
  await expect(page.locator("header.top-bar")).toHaveAttribute("data-folded", /^dashboards/);
  expect((await page.locator("header.app-header").boundingBox())!.height).toBeLessThan(110); // never three lines
});

test("at 700 wide, with everything folded, whole items wrap to two lines with room above and below (ADR-115 Amendments 2 and 7)", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await page.goto("/keyboard/top-bar-harness.html");
  await nothingLeaves(page, 700);
  const bar = page.locator("header.top-bar");
  await expect(bar).toHaveAttribute("data-folded", /graph$/);
  await expect(bar).toHaveClass(/top-bar--wrapped/);
  const height = (await bar.boundingBox())!.height;
  expect(height).toBeGreaterThan(60); // two lines
  expect(height).toBeLessThan(110); // not three
});

test("at 1440 wide, a long case name and its scope badge never push the account off screen (ADR-115 Amendment 3)", async ({ page }) => {
  // Found preparing the Prison Intelligence demo, 28 October 2026: the bar was held to one line from
  // 1,100 px, but this case's name and scope badge made it 1,466 px wide at 1,440, the account menu
  // 26 px off screen. Whole items wrap instead, at any width (ADR-065 decision 6).
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto("/keyboard/top-bar-harness.html?long=1");
  await expect(page.getByRole("button", { name: /^Case: Prison Intelligence Dataset/ })).toBeVisible();
  await expect(page.getByText("PRISON INTELLIGENCE DATASET (SYNTHETIC)")).toBeVisible();
  const account = page.getByRole("button", { name: /osprey-demo-analyst · OFFICIAL/ });
  const box = (await account.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(1440);
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
});

// The owner's ruling of 14 November 2026 (spec 02 §3, `BAR_FOLD_ORDER`): when the bar runs out of room, what is used
// least folds into More views (and the places into one menu), and the bar stays one line high. Found on main's CI
// (run 43597467719): on Linux the bar drew 73 px high at 1440, two lines; a client's narrower or Windows screen would
// have seen the same. Each look, a reader offered the four views and one offered every place and Build a report, at
// 1024 wide, then with a wider font forced (a wide fallback face and letter spacing, as a different platform's or a
// person's own font would).
const EVERY = "investigate,read_reports,trace_ownership,edit_pipelines,read_alert_queue,author_rules,manage_dashboards";
const WIDER_FONT = `* { font-family: Verdana, "DejaVu Sans", sans-serif !important; letter-spacing: 0.06em !important; }`;
async function oneLine(page: import("@playwright/test").Page, width: number) {
  const bar = page.locator("header.top-bar");
  // Every item of the bar starts above the bottom of its shortest one: one row.
  // (Polled: a font or a window change is folded for on the next frame.)
  const secondLine = () =>
    bar.evaluate((element) => {
      const boxes = [...element.children].map((child) => child.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
      const bottom = Math.min(...boxes.map((box) => box.bottom));
      return boxes.filter((box) => box.top >= bottom - 0.5).map((box) => Math.round(box.left));
    });
  await expect.poll(secondLine, { message: "items on a second line (their left edges)" }).toEqual([]);
  const account = page.getByRole("button", { name: /osprey-demo-analyst · OFFICIAL/ });
  const box = (await account.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  await expect(account).toContainText("OFFICIAL");
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  return (await bar.boundingBox())!.height;
}
for (const [brand, theme] of [["ospreyflow", "dark"], ["ospreyflow", "light"], ["govuk", "light"]] as const) {
  for (const [who, rights] of [["the four views", ""], ["every place and Build a report", `rights=${EVERY}&reports=1`]] as const) {
    const query = [rights, brand === "govuk" ? "brand=govuk" : ""].filter(Boolean).join("&");
    test(`${brand} ${theme}, ${who}: at 1024 wide the bar folds and stays one line, 44 high`, async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 600 });
      await page.goto(`/keyboard/top-bar-harness.html${query ? `?${query}` : ""}`);
      await page.evaluate((chosen) => document.documentElement.setAttribute("data-theme", chosen), theme);
      expect(Math.round(await oneLine(page, 1024))).toBe(44);
      await expect(page.locator("header.top-bar")).toHaveAttribute("data-folded", /.+/);
    });
    test(`${brand} ${theme}, ${who}: at 1024 wide with a wider font the bar folds further and stays one line`, async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 600 });
      await page.goto(`/keyboard/top-bar-harness.html${query ? `?${query}` : ""}`);
      await page.evaluate((chosen) => document.documentElement.setAttribute("data-theme", chosen), theme);
      await page.addStyleTag({ content: WIDER_FONT });
      // The wider font changes the bar's height or its items' widths; the bar folds further on its own.
      await oneLine(page, 1024);
      await expect(page.locator("header.top-bar")).toHaveAttribute("data-folded", /.+/);
    });
  }
}

test("at 1440 wide the four views' bar folds nothing, and widening a folded bar unfolds it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto("/keyboard/top-bar-harness.html");
  const bar = page.locator("header.top-bar");
  await expect(page.getByRole("group", { name: "View" }).getByRole("button")).toHaveText(["Graph", "Map", "Drawing board", "Reports"]);
  await expect(bar).not.toHaveAttribute("data-folded", /./);
  await page.setViewportSize({ width: 1024, height: 600 });
  await expect(bar).toHaveAttribute("data-folded", /.+/);
  await oneLine(page, 1024);
  await page.setViewportSize({ width: 1440, height: 600 });
  await expect(bar).not.toHaveAttribute("data-folded", /./);
  await expect(page.getByRole("group", { name: "View" }).getByRole("button")).toHaveText(["Graph", "Map", "Drawing board", "Reports"]);
});

// ADR-059 Amendment 1, the owner's requirement c (v0.5.2 step 3d): when the suggestions came from today's
// prefix read rather than the search index, the box says so in one line under them, and keeps saying it
// (it does not fade), in each of the three looks, with no automated WCAG 2.2 A or AA violation.
for (const look of ["dark", "light", "govuk"] as const) {
  test(`the box says its suggestions are limited when the index did not answer (${look})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/keyboard/top-bar-harness.html?limited=1${look === "govuk" ? "&brand=govuk" : ""}`);
    if (look === "light") await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    if (look === "govuk") await expect(page.locator("html")).toHaveAttribute("data-brand", "govuk");
    await page.getByRole("combobox").fill("per");
    const line = page.locator(".global-search__limited");
    await expect(line).toHaveText("Suggestions are limited just now: only the exact start of a name or identifier matches.");
    await expect(page.getByRole("status")).toContainText("more match");
    const results = await new AxeBuilder({ page })
      .include(".global-search")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
    const contrast = await checkUndecidedContrast(page, results);
    expect(contrast.unlisted, "colour contrast axe left undecided").toEqual([]);
    // It is a fact about every answer while it stands, so unlike the "more match" nudge it never fades.
    await page.waitForTimeout(5000);
    await expect(page.getByRole("status")).not.toHaveAttribute("data-faded", "true");
    await expect(line).toBeVisible();
  });
}

test("with the index answering, the box shows no limited line", async ({ page }) => {
  await page.goto("/keyboard/top-bar-harness.html");
  await page.getByRole("combobox").fill("per");
  await expect(page.getByRole("status")).toContainText("more match");
  await expect(page.locator(".global-search__limited")).toHaveCount(0);
});
