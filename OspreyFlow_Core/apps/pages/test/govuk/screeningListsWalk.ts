/**
 * What the GOV.UK tree's screening-lists walks share (slice IS5c1; scenario SL11 and SL12): the person, and each task done by keyboard
 * alone. React's keyboard cases (`apps/workspace/keyboard/sources-connectors.spec.ts`: "a dataset subscribes to a list by its id, and
 * reads it", "a dataset unsubscribes from a list, and no longer reads it") rebuilt for the pages, on the GOV.UK service of
 * `studioServer.ts`. No mouse: every step is a key.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { LISTS, seedLists } from "./screeningConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";
import { SOURCES } from "./studioSourcesConduit.js";

export const PATH = `/studio/screening-lists?case=${CASE_ID}`;

/** One case, its sources, and the deployment's two synthetic lists, the first subscribed. */
export function listsPerson(): Partial<Person> {
  return { cases: [caseRow({ domains: [] })], proposals: [], sources: SOURCES() };
}
const seed = (conduit: FakeConduit): void => {
  for (const person of conduit.people.values()) seedLists(person, { lists: LISTS(), subscribed: { [DATASET]: ["list-sanctions-a"] } });
};

async function tabTo(page: Page, name: string): Promise<void> {
  let seen = "";
  for (let i = 0; i < 60 && seen !== name; i += 1) {
    await page.keyboard.press("Tab");
    seen = await focusedName(page);
  }
  expect(seen).toBe(name);
}

const banner = (page: Page) => page.locator(".govuk-notification-banner__content");

/** From Sources, Tab to Screening lists and press Enter: the table of the deployment's lists, as this dataset reads them. */
export async function opensTheListsByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, `/studio/sources?case=${CASE_ID}`);
  await tabTo(page, "a: Screening lists");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}`);
  const table = page.getByRole("table", { name: "Screening lists" });
  await expect(table.getByRole("rowheader")).toHaveText(["Sanctions sample A", "Watch list B"]);
  await expect(table.getByRole("columnheader")).toHaveText(["List", "Template", "Version", "Entries", "Last import", "Refreshed", "This dataset"]);
  await expect(page.getByRole("link", { name: "2 Sources" })).toHaveAttribute("aria-current", "page");
}

/** React's subscribe case: Tab to the list's Subscribe button and press Enter; the banner, and the list now read. */
export async function subscribesByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, PATH);
  await tabTo(page, "button: Subscribe this dataset to Watch list B");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText("This dataset now reads Watch list B.");
  expect(conduit.calls.filter((c) => c.method === "PUT").map((c) => c.path)).toEqual([`/v1/datasets/${DATASET}/screening-subscriptions/list-watch-b`]);
  await expect(page.getByRole("button", { name: "Stop reading this list: Watch list B" })).toBeVisible();
}

/** React's unsubscribe case: Tab to Stop reading and press Space; the banner, and the list no longer read. */
export async function stopsReadingByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, PATH);
  await tabTo(page, "button: Stop reading this list: Sanctions sample A");
  await page.keyboard.press("Space");
  await expect(banner(page)).toHaveText("This dataset no longer reads Sanctions sample A.");
  expect(conduit.calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual([`/v1/datasets/${DATASET}/screening-subscriptions/list-sanctions-a`]);
  await expect(page.getByRole("button", { name: "Subscribe this dataset to Sanctions sample A" })).toBeVisible();
}
