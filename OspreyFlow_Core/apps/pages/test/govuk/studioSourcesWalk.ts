/**
 * What the GOV.UK tree's Sources walks share (slices IS5b1 and IS5b2; scenario SN9, SN10, SN21 and SN22): the people, the page's
 * stops, and each task done by keyboard alone. React's keyboard cases (`apps/workspace/keyboard/ingest-studio.spec.ts`: "each of the
 * four places opens by keyboard", "a source is re-profiled and opened in a pipeline by keyboard", "a source's refresh is paused with
 * why and resumed, by keyboard"; `sources-connectors.spec.ts`'s *Refresh now*) rebuilt for the pages, on the GOV.UK service of
 * `studioServer.ts`. No mouse: every step is a key.
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { focusedName, mapTabOrder } from "./studioDatasetMapWalk.js";
import { seedGovernance } from "./sourceGovernanceConduit.js";
import { FILES_CONNECTION, seedRegister } from "./sourceRegisterConduit.js";
import { STRIP_STOPS, leafStopsBut, openStudio } from "./studioServer.js";
import { SOURCES, seed, source } from "./studioSourcesConduit.js";

export const PATH = `/studio/sources?dataset=${DATASET}`;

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
  "a: Home",
  // The frame (FRM1): the reader's place, the Ingest Studio (HM2), and the account link (SI1); the footer last.
  "a: Load data",
  "input: Search your cases", "button: Search",
  "a: Your account",
  "button: Sign out", "a: Load data",
  // The strip (FE9), first in the main landmark.
  ...STRIP_STOPS,
  // One dataset: named in the heading, no switch (batch 1, slice 14).
  // The side navigation (FE9), this page its open leaf.
  ...leafStopsBut("Sources"),
  // FE9: the frame's own parts, beside the side navigation, after it.
  "summary: Roles, teams and Authors",
  "a: Call records 2026",
  "a: Subscribers",
  "a: Register a source",
  "a: Screening lists",
  "a: Start a pipeline from a file",
  // (No "Add files": that form is a case's, and Load data reads no case: R102, FC14.)
  ...FOOTER_TAB_STOPS,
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

const banner = (page: Page) => page.locator("main .govuk-notification-banner__content");

/** From the frame, Tab to the Sources tab and press Enter: the page opens with the table, and its stops are in order. */
export async function opensSourcesByKeyboard(page: Page, base: string): Promise<void> {
  await openStudio(page, base);
  await tabTo(page, "a: Sources and pipelines");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}`);
  const table = page.getByRole("table", { name: "Source tables" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("rowheader")).toHaveText(["Call records 2026", "Subscribers"]);
  await expect(table.getByRole("columnheader")).toHaveText(["Source", "File", "Marking", "Legal basis", "Version", "Refresh"]); // Refresh: batch 1, slice 7
  await expect(page.getByRole("navigation", { name: "Load data's pages" }).locator('[aria-current="page"]')).toHaveText("Sources");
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
  // The Pipelines place is a page of the GOV.UK tree since IS4a, and its tab since the owner's ruling of 30 November 2026 (STU1).
  await expect(page).toHaveURL(new RegExp(`/studio/pipelines\\?dataset=${DATASET}$`));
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

// ------------------------------------------------------------------------------------------- registering a source (IS5b4)

/** Each kind of connection React's keyboard cases register through, and the one file a file source may take. */
const CONNECTIONS = [
  FILES_CONNECTION,
  { id: "c-sql", kind: "sql" as const, name: "Exchange database", datasets: [DATASET] },
  { id: "c-api", kind: "api" as const, name: "Numbers API", datasets: [DATASET] },
  { id: "c-json", kind: "json" as const, name: "Bookings files", datasets: [DATASET] },
  { id: "c-s3", kind: "s3" as const, name: "Visits bucket", datasets: [DATASET] },
  { id: "c-athena", kind: "athena" as const, name: "Visits Athena", datasets: [DATASET] },
];
const seedRegistering = (conduit: FakeConduit): void => {
  for (const person of conduit.people.values()) {
    seedRegister(person, {
      connections: CONNECTIONS,
      files: { [DATASET]: [{ name: "calls_2026.csv", source_location: "ingest/calls_2026.csv" }, { name: "texts_2026.csv", source_location: "ingest/texts_2026.csv" }] },
    });
  }
};

/** The list's person with sources of their own: a registration adds to them, so no walk sees another's. */
export function registerPerson(): Partial<Person> {
  // ADR-140 Amendment 28 (the conductor's ruling Q2): the registrant may receive HC-1, the code the walk registers with.
  return { cases: [caseRow({ domains: [] })], proposals: [], sources: SOURCES(), receivableCodes: ["HC-1"] };
}

/** Tab to a radio group's first radio, then move by the arrow key until `name` is focused (and so chosen). */
async function chooseRadio(page: Page, first: string, name: string): Promise<void> {
  await tabTo(page, first);
  for (let i = 0; i < 10 && (await focusedName(page)) !== name; i += 1) await page.keyboard.press("ArrowDown");
  expect(await focusedName(page)).toBe(name);
  if (first === name) await page.keyboard.press("Space");
}

async function typeAt(page: Page, name: string, value: string): Promise<void> {
  await tabTo(page, name);
  await page.keyboard.type(value);
}

/** Next, by Enter, and the step it opens. */
async function next(page: Page, step: string): Promise<void> {
  await tabTo(page, "button: Next");
  await page.keyboard.press("Enter");
  await expect(page.locator('li[aria-current="step"]')).toHaveText(step);
}

/** The governance step as React's cases fill it: the marking, the handling code, the originator, the owning unit, the legal basis. */
async function governs(page: Page): Promise<void> {
  await chooseRadio(page, "input: OFFICIAL", "input: OFFICIAL");
  await tabTo(page, "select: Handling code");
  await page.locator(":focus").selectOption("HC-1");
  await typeAt(page, "input: Originator", "unit-1");
  await typeAt(page, "input: Owning unit", "unit-1");
  await typeAt(page, "textarea: Legal basis", "Synthetic demonstration");
}

/** Register, by Enter, from the check; the new source's page opens with the banner, and one registration was sent. */
async function registers(page: Page, conduit: FakeConduit, name: string): Promise<Record<string, unknown>> {
  await next(page, "Check and register");
  await tabTo(page, "button: Register");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText(`Registered ${name}. Its profile is below.`);
  const sent = conduit.calls.filter((c) => c.method === "POST" && c.path === `/v1/datasets/${DATASET}/sources`);
  expect(sent).toHaveLength(1);
  return JSON.parse(sent[0]?.body ?? "{}") as Record<string, unknown>;
}

/** React's register case: a file source through every step, by Tab, Space on a radio and Enter (slice IS5b4). */
export async function registersAFileSource(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedRegistering(conduit);
  await openStudio(page, base, PATH);
  await tabTo(page, "a: Register a source");
  await page.keyboard.press("Enter");
  await expect(page.locator('li[aria-current="step"]')).toHaveText("Connection");
  await chooseRadio(page, "input: A file in this dataset's folder", "input: A file in this dataset's folder");
  await next(page, "File");
  // calls_2026.csv is a source already, so the one file offered is texts_2026.csv.
  await expect(page.locator('input[name="location"]')).toHaveCount(1);
  await chooseRadio(page, "input: texts_2026.csv", "input: texts_2026.csv");
  await next(page, "Governance and refresh");
  await expect(page.locator("#register-name")).toHaveValue("texts_2026.csv");
  await governs(page);
  const body = await registers(page, conduit, "texts_2026.csv");
  expect(body).toMatchObject({ connection_id: "files", name: "texts_2026.csv", location: "ingest/texts_2026.csv", read: null, legal_basis: "Synthetic demonstration" });
}

/** What React's six connector cases type on the read step, and the read each sends. */
const READS: Record<string, { connection: string; name: string; fill: (page: Page) => Promise<void>; location: string; read: Record<string, unknown> }> = {
  sql: {
    connection: "input: Exchange database",
    name: "Visit bookings",
    fill: (page) => typeAt(page, "input: Table or view (schema.name)", "exchange.visit_bookings"),
    location: "visit_bookings",
    read: { kind: "sql", table: "exchange.visit_bookings", columns: [] },
  },
  api: {
    connection: "input: Numbers API",
    name: "Telco numbers",
    fill: async (page) => {
      await typeAt(page, "input: Path under the connection's address", "/v1/numbers");
      await typeAt(page, "input: Where the records are (dotted names; the top level when empty)", "data.items");
    },
    location: "telco_numbers",
    read: { kind: "api", path: "/v1/numbers", records_at: "data.items" },
  },
  json: {
    connection: "input: Bookings files",
    name: "Bookings",
    fill: async (page) => {
      await typeAt(page, "input: File names to read (* and ? match)", "bookings-*.json");
      await typeAt(page, "input: Where the records are (dotted names; the top level when empty)", "records");
    },
    location: "bookings",
    read: { kind: "json", pattern: "bookings-*.json", records_at: "records" },
  },
  s3: {
    connection: "input: Visits bucket",
    name: "Visit exports",
    fill: async (page) => {
      await typeAt(page, "input: Folder under the connection's (empty for all of it)", "visits/2026");
      await chooseRadio(page, "input: CSV", "input: Parquet");
    },
    location: "visit_exports",
    read: { kind: "s3", folder: "visits/2026/", format: "parquet" },
  },
  "athena-table": {
    connection: "input: Visits Athena",
    name: "Visit bookings",
    fill: (page) => typeAt(page, "input: Table (database.table)", "visits.visit_bookings"),
    location: "visit_bookings",
    read: { kind: "athena", table: "visits.visit_bookings", named_query: null },
  },
  "athena-named": {
    connection: "input: Visits Athena",
    name: "Recent bookings",
    fill: async (page) => {
      await chooseRadio(page, "input: A table, whole", "input: A named query saved in Athena");
      await typeAt(page, "input: Named query's id", "0f3c6a7e-1b2d-4c5e-8f90-a1b2c3d4e5f6");
    },
    location: "recent_bookings",
    read: { kind: "athena", table: null, named_query: "0f3c6a7e-1b2d-4c5e-8f90-a1b2c3d4e5f6" },
  },
};

/** One of React's six connector cases (`sources-connectors.spec.ts`): through a connection, by its read, every step by keyboard. */
export async function registersThroughAConnection(page: Page, base: string, conduit: FakeConduit, kind: string): Promise<void> {
  const how = READS[kind];
  if (how === undefined) throw new Error(`no connector case ${kind}`);
  seedRegistering(conduit);
  await openStudio(page, base, `${PATH}&register=1&step=connection`);
  await chooseRadio(page, "input: A file in this dataset's folder", how.connection);
  await next(page, "What to read");
  await how.fill(page);
  await next(page, "Governance and refresh");
  await typeAt(page, "input: Source name", how.name);
  await governs(page);
  const body = await registers(page, conduit, how.name);
  expect(body).toMatchObject({ connection_id: CONNECTIONS.find((c) => how.connection === `input: ${c.name}`)?.id, location: how.location, read: how.read });
}
