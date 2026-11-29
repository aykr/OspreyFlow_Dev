/**
 * What the GOV.UK tree's Sources walks share (slices IS5b1 and IS5b2; scenario SN9, SN10, SN21 and SN22): the people, the page's
 * stops, and each task done by keyboard alone. React's keyboard cases (`apps/workspace/keyboard/ingest-studio.spec.ts`: "each of the
 * four places opens by keyboard", "a source is re-profiled and opened in a pipeline by keyboard", "a source's refresh is paused with
 * why and resumed, by keyboard"; `sources-connectors.spec.ts`'s *Refresh now*) rebuilt for the pages, on the GOV.UK service of
 * `studioServer.ts`. No mouse: every step is a key.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { focusedName, mapTabOrder } from "./studioDatasetMapWalk.js";
import { seedGovernance } from "./sourceGovernanceConduit.js";
import { openStudio } from "./studioServer.js";
import { SOURCES, seed, source } from "./studioSourcesConduit.js";

export const PATH = `/studio/sources?case=${CASE_ID}`;

/** One case, no proposals (so no reminder), and two registered sources of its dataset. */
export const SOURCES_PERSON: Partial<Person> = { cases: [caseRow({ domains: [] })], proposals: [], sources: SOURCES() };

/** The same case, with the right to schedule pipelines, and a watched source and a SQL source beside the two (slice IS5b2). */
export function sourcePagePerson(): Partial<Person> {
  return {
    cases: [caseRow({ domains: [] })],
    proposals: [],
    rights: [...ALL_RIGHTS, "schedule_pipelines"],
    sources: [
      ...SOURCES(),
      seed(
        source({
          id: "src-watch",
          name: "Watched calls",
          location: "ingest/calls_watch.csv",
          refresh: { trigger: "watch", pattern: "calls_*.csv", mode: "snapshot", dropped_rows: "keep", watermark_column: null, owner: "alice-1", paused: false, paused_reason: null },
        }),
        {},
      ),
      seed(source({ id: "src-sql", name: "Exchange table", location: "exchange_calls.csv", read: { kind: "sql", table: "calls", columns: [] } }), {
        read: { file: "exchange_calls.csv", rows: 4, cursor: null, words: "4 rows read into exchange_calls.csv" },
      }),
    ],
  };
}

/** The list's stops in its own order: the frame's (skip link, sign-out, switch, help, the places), then each source's name. */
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
  "a: Call records 2026",
  "a: Subscribers",
];

/** Tab forward until the focused element is `name`. */
async function tabTo(page: Page, name: string): Promise<void> {
  let seen = "";
  for (let i = 0; i < 60 && seen !== name; i += 1) {
    await page.keyboard.press("Tab");
    seen = await focusedName(page);
  }
  expect(seen).toBe(name);
}

const banner = (page: Page) => page.locator(".govuk-notification-banner__content");

/** From the frame, Tab to the Sources tab and press Enter: the page opens with the table, and its stops are in order. */
export async function opensSourcesByKeyboard(page: Page, base: string): Promise<void> {
  await openStudio(page, base);
  await tabTo(page, "a: 2 Sources");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}`);
  const table = page.getByRole("table", { name: "Source tables" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("rowheader")).toHaveText(["Call records 2026", "Subscribers"]);
  await expect(table.getByRole("columnheader")).toHaveText(["Source", "File", "Marking", "Legal basis", "Version"]);
  await expect(page.getByRole("link", { name: "2 Sources" })).toHaveAttribute("aria-current", "page");
  expect(await mapTabOrder(page)).toEqual(SOURCES_TAB_ORDER);
}

/** A source opened from the list, re-profiled (the page drawn again by a GET), and opened in a pipeline: all by keyboard. */
export async function reprofilesAndOpensInAPipeline(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "a: Call records 2026");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}&source=src-calls`);
  await expect(page.getByRole("heading", { level: 2, name: /Call records 2026/ })).toBeVisible();
  await expect(page.getByRole("table", { name: "Profile" })).toBeVisible();
  const before = conduit.calls.length;
  await tabTo(page, "button: Re-profile");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}&source=src-calls&reprofile=1`);
  await expect(page.getByRole("table", { name: "Profile" })).toBeVisible();
  const profiled = conduit.calls.slice(before).filter((c) => c.path === `/v1/datasets/${DATASET}/sources/src-calls/profile`);
  expect(profiled).toHaveLength(1);
  expect(conduit.calls.slice(before).filter((c) => c.method !== "GET")).toEqual([]);
  await tabTo(page, "a: Open in a pipeline");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/\\?investigation=${CASE_ID}&from=case&view=ingest$`));
}

/** A watched refresh paused with why, then resumed, by keyboard; each says so in a banner. */
export async function pausesWithWhyAndResumes(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}&source=src-watch`);
  await tabTo(page, "input: Why pause it (optional)");
  await page.keyboard.type("Supplier is late");
  await tabTo(page, "button: Pause the refresh");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText("The refresh is paused; its files wait until it is resumed.");
  await expect(page.getByText("paused: Supplier is late")).toBeVisible();
  const paused = conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/refresh/pause"));
  expect(paused.map((c) => c.body)).toEqual([JSON.stringify({ reason: "Supplier is late" })]);
  await tabTo(page, "button: Resume the refresh");
  await page.keyboard.press("Space");
  await expect(banner(page)).toHaveText("The refresh is resumed.");
  await expect(page.getByText("running")).toBeVisible();
}

/** A connection's source read again by keyboard: *Refresh now*, and the banner in the Conduit's words. */
export async function readsAgain(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}&source=src-sql`);
  await tabTo(page, "button: Refresh now");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText("Read again: 4 rows read into exchange_calls.csv.");
  expect(conduit.calls.filter((c) => c.method === "POST" && c.path === `/v1/datasets/${DATASET}/sources/src-sql/read`)).toHaveLength(1);
}

/** The same case with a marked source and two pipelines that will need attention, for the two edits (slice IS5b3). */
export function governancePerson(): Partial<Person> {
  return {
    cases: [caseRow({ domains: [] })],
    proposals: [],
    rights: [...ALL_RIGHTS],
    clearance: "SECRET",
    sources: [source({ handling: { classification: "OFFICIAL", handling_code: "HC-1", originator: "Harbour team", owning_unit: "unit-1" } })],
  };
}

/** Edit governance by keyboard: the legal basis typed, Save the governance, and the pipelines needing attention said (slice IS5b3). */
export async function editsTheGovernance(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  for (const person of conduit.people.values()) seedGovernance(person, { needsAttention: ["Calls into events"] });
  await openStudio(page, base, `${PATH}&source=src-calls`);
  await tabTo(page, "a: Edit governance");
  await page.keyboard.press("Enter");
  await expect(page.locator("h2.govuk-heading-l")).toContainText("Edit governance");
  await tabTo(page, "textarea: Legal basis");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("A new synthetic basis");
  await tabTo(page, "button: Save the governance");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText("Saved as version 3. These deployed pipelines now need attention until deployed again: Calls into events.");
  const sent = conduit.calls.filter((c) => c.method === "PATCH").map((c) => (JSON.parse(c.body) as { legal_basis: string }).legal_basis);
  expect(sent).toEqual(["A new synthetic basis"]);
}

/** The default marking declared by keyboard: its radio by Space, Save the default marking, and who declared it said (slice IS5b3). */
export async function declaresTheDefaultMarking(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  for (const person of conduit.people.values()) seedGovernance(person, { needsAttention: [] });
  await openStudio(page, base, `${PATH}&source=src-calls`);
  await tabTo(page, "a: Change the default marking");
  await page.keyboard.press("Enter");
  await expect(page.locator("#default-marking-none")).toBeVisible();
  await tabTo(page, "input: No default marking");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#default-marking-OFFICIAL-SENSITIVE")).toBeChecked();
  await tabTo(page, "button: Save the default marking");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText("Saved as version 3. No deployed pipeline needed attention.");
  await expect(page.getByText(/OFFICIAL-SENSITIVE, declared by/)).toBeVisible();
  expect(conduit.calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([JSON.stringify({ default_marking: "OFFICIAL-SENSITIVE" })]);
}
