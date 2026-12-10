// FE1 (the owner's R96): the protective marking strip and the service navigation row, which holds Search, stay at the top of the window
// as the page scrolls, and what the keyboard reaches is never hidden under them. The walk is the same with scripts and without
// (`keyboard/frame-pin.spec.ts`, `scripts-off/frame-pin.spec.ts`): the pin is the stylesheet's alone (`position: sticky`), never a script.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildAssets } from "../../scripts/assets.mjs";
// @ts-expect-error a plain .mjs build script
import { packStylesheet } from "../../../../packages/themes/govuk/pack.mjs";
import type { Assets } from "./helpServer.js";
import { focusThenEnter } from "./focusThenEnter.js";

/** The page's assets with the pack's stylesheet, as the built service serves them (`apps/pages/scripts/build.mjs`): the pin is in it. */
export async function buildPackAssets(): Promise<Assets> {
  const dir = mkdtempSync(join(tmpdir(), "frame-pin-"));
  const pack = join(dir, "pack.css");
  writeFileSync(pack, packStylesheet());
  const built = (await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [pack] })) as { manifest: Assets["manifest"] };
  return { dir: join(dir, "assets"), manifest: built.manifest };
}

const box = async (l: Locator): Promise<{ top: number; bottom: number }> => {
  const b = await l.boundingBox();
  if (b === null) throw new Error("not drawn");
  return { top: b.y, bottom: b.y + b.height };
};

/** The strip at the window's top, the navigation row right under it with its Search in view, and `reached` below them both. */
export async function expectPinned(page: Page, reached: Locator): Promise<void> {
  expect(await page.evaluate(() => window.scrollY), "the page has scrolled").toBeGreaterThan(100);
  const strip = await box(page.locator("[role='region'][aria-label='Protective marking']"));
  const nav = await box(page.locator(".govuk-service-navigation"));
  expect(Math.round(strip.top), "the strip at the window's top").toBe(0);
  expect(nav.top, "the navigation row under the strip").toBeGreaterThanOrEqual(strip.bottom - 1);
  expect(nav.top, "the navigation row in view").toBeLessThan(strip.bottom + 60);
  const search = await box(page.locator(".govuk-service-navigation form[role='search'] button"));
  expect(search.top, "Search in view").toBeGreaterThanOrEqual(0);
  expect(search.bottom, "Search in the pinned row").toBeLessThanOrEqual(nav.bottom + 1);
  const at = await box(reached);
  expect(at.top, "what the keyboard reached is not under the pinned rows").toBeGreaterThanOrEqual(nav.bottom - 1);
}

/** The walk: a section's link by Enter (the page jumps), then the way back by Tab; each time the rows are pinned and the stop in view. */
export async function walkPinned(page: Page): Promise<void> {
  await focusThenEnter(page, page.getByRole("link", { name: "Teams, leads and Authors" }));
  await expect(page).toHaveURL(/#help-teams$/);
  await expectPinned(page, page.locator("#help-teams"));
  await page.getByRole("link", { name: "Read the user guide (PDF)" }).focus();
  await page.keyboard.press("Tab");
  const back = page.getByRole("link", { name: "Back to Home" });
  await expect(back).toBeFocused();
  await expectPinned(page, back);
  // Search, pinned, is reached from there by Shift+Tab's way back up the page: it is in view without scrolling to the top.
  const scrolled = await page.evaluate(() => window.scrollY);
  await page.locator(".govuk-service-navigation input[name='q']").focus();
  expect(await page.evaluate(() => window.scrollY), "focusing Search does not scroll the page back").toBe(scrolled);
}
