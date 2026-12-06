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
import { FILES_CONNECTION, seedRegister } from "./sourceRegisterConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";
import { SOURCES } from "./studioSourcesConduit.js";

export const PATH = `/studio/screening-lists?dataset=${DATASET}`;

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

const banner = (page: Page) => page.locator("main .govuk-notification-banner__content");

/** From Sources, Tab to Screening lists and press Enter: the table of the deployment's lists, as this dataset reads them. */
export async function opensTheListsByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, `/studio/sources?dataset=${DATASET}`);
  await tabTo(page, "a: Screening lists");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}`);
  const table = page.getByRole("table", { name: "Screening lists" });
  await expect(table.getByRole("rowheader")).toHaveText(["Sanctions sample A", "Watch list B"]);
  await expect(table.getByRole("columnheader")).toHaveText(["List", "Template", "Version", "Entries", "Last import", "Refreshed", "This dataset"]);
  await expect(page.getByRole("navigation", { name: "Load data's pages" }).locator('[aria-current="page"]')).toHaveText("Screening lists");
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

// ------------------------------------------------------------------------------------------ managing the lists (IS5c2)

/** A person who may load lists: the deployment read answers them, so import, refresh and schedule are drawn. */
export function managerPerson(): Partial<Person> {
  return { ...listsPerson(), rights: ["edit_target_model", "publish_pipelines", "edit_pipelines", "accept_types", "run_pipelines", "add_ingest_files", "load_screening_lists"] };
}
const OWN_FILES = [{ name: "own_establishments.csv", source_location: "ingest/own_establishments.csv" }];
const seedManaging = (conduit: FakeConduit): void => {
  for (const person of conduit.people.values()) {
    seedLists(person, { lists: LISTS(), subscribed: { [DATASET]: ["list-sanctions-a"] }, files: { [DATASET]: OWN_FILES }, offered: [] });
    seedRegister(person, { connections: [FILES_CONNECTION], files: { [DATASET]: OWN_FILES } });
  }
};

async function typeAt(page: Page, name: string, value: string): Promise<void> {
  await tabTo(page, name);
  await page.keyboard.type(value);
}

/** Tab to a radio group's first radio, then the arrow key until `name` is focused (and so chosen); Space when it is the first. */
async function chooseRadio(page: Page, first: string, name: string): Promise<void> {
  await tabTo(page, first);
  for (let i = 0; i < 10 && (await focusedName(page)) !== name; i += 1) await page.keyboard.press("ArrowDown");
  expect(await focusedName(page)).toBe(name);
  if (first === name) await page.keyboard.press("Space");
}

/** Tab to a link or a button that opens a page, press it, and wait for the page it opens. */
async function press(page: Page, name: string, key = "Enter"): Promise<void> {
  await tabTo(page, name);
  await Promise.all([page.waitForEvent("framenavigated"), page.keyboard.press(key)]);
  await page.waitForLoadState("load");
}

/** React's "a list is imported through a format's template, refreshed now, and scheduled", by keyboard alone. */
export async function importsATemplateList(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedManaging(conduit);
  await openStudio(page, base, PATH);
  await press(page, "a: Import a list");
  await chooseRadio(page, "input: OFAC SDN", "input: OFAC SDN");
  await press(page, "button: Continue");
  await typeAt(page, "input: List name", "Sanctions sample C");
  await typeAt(page, "input: File in the ingest folder", "lists/sample_sanctions.csv");
  await press(page, "button: Add and import");
  await expect(banner(page)).toHaveText("Added and imported: Sanctions sample C is now version 1: 12 entries; 12 added, 0 changed, 0 delisted");
  await press(page, "button: Refresh now: Sanctions sample C");
  await expect(banner(page)).toHaveText("Refreshed: Sanctions sample C is now version 2: 12 entries; 12 added, 0 changed, 0 delisted");
  await press(page, "a: Schedule Sanctions sample C");
  await expect(page.locator("h2.govuk-heading-l")).toHaveText("Schedule Sanctions sample C");
  await chooseRadio(page, "input: every day", "input: every week");
  await tabTo(page, "select: On");
  await page.locator(":focus").selectOption("1");
  await tabTo(page, "select: At (UK time)");
  await page.locator(":focus").selectOption("6");
  await press(page, "button: Save schedule");
  await expect(banner(page)).toHaveText("Sanctions sample C: refreshed every Monday at 06:00 (Europe/London).");
  const posted = conduit.calls.filter((c) => c.method === "POST" && c.path === "/v1/studio/screening-lists").map((c) => JSON.parse(c.body) as unknown);
  expect(posted).toEqual([{ name: "Sanctions sample C", template: "ofac_sdn", location: "lists/sample_sanctions.csv", mapping: null }]);
  expect(conduit.calls.filter((c) => c.method === "PUT").map((c) => JSON.parse(c.body) as unknown)).toEqual([{ schedule: { every: "weekly", hour: 6, weekday: 1 } }]);
}

/** React's "your organisation's own list is imported through the blank template's column picks", by keyboard alone. */
export async function importsABlankList(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedManaging(conduit);
  await openStudio(page, base, `${PATH}&import=1`);
  await chooseRadio(page, "input: OFAC SDN", "input: Blank: map a list's own columns");
  await press(page, "button: Continue");
  await typeAt(page, "input: List name", "Watch list D");
  await typeAt(page, "input: File in the ingest folder", "lists/watch_d.csv");
  await typeAt(page, "input: Reference column", "ref");
  await typeAt(page, "input: Name column", "full_name");
  await press(page, "button: Add and import");
  await expect(banner(page)).toHaveText("Added and imported: Watch list D is now version 1: 12 entries; 12 added, 0 changed, 0 delisted");
  const body = JSON.parse(conduit.calls.find((c) => c.method === "POST" && c.path === "/v1/studio/screening-lists")?.body ?? "{}") as { mapping?: Record<string, unknown> };
  expect(body.mapping).toMatchObject({ ref: "ref", primary_name: "full_name", separator: "|", entity_type: "Person", entity_type_column: null, listing: "sanction" });
}

/** React's "a dataset's own list's rows are imported from one of its files", by keyboard alone. */
export async function importsOwnRows(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedManaging(conduit);
  await openStudio(page, base, PATH);
  await press(page, "a: Import rows for one of this dataset's lists");
  await typeAt(page, "input: The list's id, as the domain model names it", "establishments");
  await chooseRadio(page, "input: own_establishments.csv", "input: own_establishments.csv");
  await typeAt(page, "input: List name (its first import only)", "Establishments");
  await typeAt(page, "input: Key column (its first import only)", "code");
  await press(page, "button: Import rows");
  await expect(banner(page)).toHaveText("Imported: Establishments is now version 1.");
  const sent = conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/reference-lists/establishments/import")).map((c) => JSON.parse(c.body) as unknown);
  expect(sent).toEqual([{ location: "ingest/own_establishments.csv", name: "Establishments", key_column: "code" }]);
}

/** React's "a list's schedule is stopped, so it is refreshed by hand only", by keyboard alone. */
export async function stopsTheSchedule(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedManaging(conduit);
  await openStudio(page, base, PATH);
  await press(page, "a: Schedule Watch list B");
  await press(page, "button: Refresh by hand only", "Space");
  await expect(banner(page)).toHaveText("Watch list B: refreshed by hand only.");
  expect(conduit.calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual(["{}"]);
}
