/**
 * What the GOV.UK tree's Sources walks share (slice IS5b1; scenario SN9 and SN10): the person (one case, two synthetic sources, no
 * proposals), the page's stops, and the place opened from the frame by keyboard alone. React's keyboard case
 * (`apps/workspace/keyboard/ingest-studio.spec.ts`, "each of the four places opens by keyboard") rebuilt for the page, on the GOV.UK
 * service of `studioServer.ts`. No mouse: every step is a key.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { Person } from "../support/fakeConduit.js";
import { CASE_ID, caseRow } from "../support/studioWorld.js";
import { focusedName, mapTabOrder } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";
import { SOURCES } from "./studioSourcesConduit.js";

export const PATH = `/studio/sources?case=${CASE_ID}`;

/** One case, no proposals (so no reminder), and two registered sources of its dataset. */
export const SOURCES_PERSON: Partial<Person> = { cases: [caseRow({ domains: [] })], proposals: [], sources: SOURCES() };

/**
 * The page's stops in its own order: the frame's (skip link, sign-out, switch, help, the places), and nothing after them, since a
 * source's name is plain text until a source's page exists (IS5b2) and *Register a source* waits for its form (IS5b4).
 */
export const SOURCES_TAB_ORDER = [
  "a: Skip to main content",
  "button: Sign out",
  "select: Dataset",
  "button: Switch dataset",
  "summary: Roles, teams and Authors",
  "a: 1 Model",
  "a: 2 Sources",
  "a: 3 Pipelines",
  "a: 4 Runs",
  "a: 5 Releases",
];

/** From the frame, Tab to the Sources tab and press Enter: the page opens with the table, and its stops are the frame's, in order. */
export async function opensSourcesByKeyboard(page: Page, base: string): Promise<void> {
  await openStudio(page, base);
  let name = "";
  for (let i = 0; i < 40 && name !== "a: 2 Sources"; i += 1) {
    await page.keyboard.press("Tab");
    name = await focusedName(page);
  }
  expect(name).toBe("a: 2 Sources");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}`);
  const table = page.getByRole("table", { name: "Source tables" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("rowheader")).toHaveText(["Call records 2026", "Subscribers"]);
  await expect(table.getByRole("columnheader")).toHaveText(["Source", "File", "Marking", "Legal basis", "Version"]);
  await expect(page.getByRole("link", { name: "2 Sources" })).toHaveAttribute("aria-current", "page");
  expect(await mapTabOrder(page)).toEqual(SOURCES_TAB_ORDER);
}
