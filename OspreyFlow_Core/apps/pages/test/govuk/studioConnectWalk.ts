/**
 * What the GOV.UK tree's Connect walks share (slice IS5f1; scenario CN13 and CN14): the person, and each task done by keyboard alone.
 * React has no keyboard case that presses "Create draft" (`apps/workspace/keyboard/pipeline-studio.spec.ts` shows and hides "Choose
 * file…" only), so these are the first (rule 13). On the GOV.UK service of `studioServer.ts`. No mouse: every step is a key.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, caseRow, DATASET } from "../support/studioWorld.js";
import { draft, seedConnect } from "./connectConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";

export const PATH = `/studio/connect?dataset=${DATASET}`;

/** One case, the rights to add files and edit pipelines, and a clearance of SECRET. */
export function connectPerson(): Partial<Person> {
  return { cases: [caseRow({ domains: [] })], proposals: [], rights: [...ALL_RIGHTS], clearance: "SECRET" };
}
const seed = (conduit: FakeConduit): void => {
  for (const person of conduit.people.values()) {
    seedConnect(person, { files: [{ name: "calls_2026.csv", source_location: "ingest/calls_2026.csv", size_bytes: 2048 }], drafts: { "rcp-calls": draft() } });
  }
};

async function tabTo(page: Page, name: string): Promise<void> {
  let seen = "";
  for (let i = 0; i < 90 && seen !== name; i += 1) {
    await page.keyboard.press("Tab");
    seen = await focusedName(page);
  }
  expect(seen).toBe(name);
}

async function typeAt(page: Page, name: string, value: string): Promise<void> {
  await tabTo(page, name);
  await page.keyboard.type(value);
}

/** Tab to a radio group's first stop, then the arrow key until `name` is focused (and so chosen); Space when it is the first. */
async function chooseRadio(page: Page, first: string, name: string): Promise<void> {
  await tabTo(page, first);
  for (let i = 0; i < 10 && (await focusedName(page)) !== name; i += 1) await page.keyboard.press("ArrowDown");
  expect(await focusedName(page)).toBe(name);
  if (first === name) await page.keyboard.press("Space");
}

/** Tab to a button that posts, press it, and wait for the page it opens. */
async function press(page: Page, name: string, key = "Enter"): Promise<void> {
  await tabTo(page, name);
  await Promise.all([page.waitForEvent("framenavigated"), key === "Enter" ? page.keyboard.press("Enter") : page.keyboard.press(key)]);
  await page.waitForLoadState("load");
}

const banner = (page: Page) => page.locator("main .govuk-notification-banner__content");

/** A new draft by keyboard: its label, connector, file on the server, marking and legal basis, then Create draft. */
export async function createsADraftByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, PATH);
  await typeAt(page, "input: Label", "Carrier A calls");
  await chooseRadio(page, "input: CDR and IPDR from carriers", "input: CDR and IPDR from carriers");
  await tabTo(page, "input: A file already on the server");
  await chooseRadio(page, "input: calls_2026.csv (2 KB)", "input: calls_2026.csv (2 KB)");
  await chooseRadio(page, "input: Leave blank", "input: OFFICIAL");
  await typeAt(page, "input: Legal basis", "Synthetic demonstration");
  await press(page, "button: Create draft");
  await expect(banner(page)).toHaveText("Draft created: Carrier A calls.");
  const sent = conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/ingest/recipes")).map((c) => JSON.parse(c.body) as unknown);
  expect(sent).toEqual([
    { label: "Carrier A calls", connector_profile: "comms-cdr-ipdr", source_location: "ingest/calls_2026.csv", handling: { classification: "OFFICIAL" }, legal_basis: "Synthetic demonstration" },
  ]);
}

/** A unit added by keyboard (Add unit draws a second field and saves nothing), then the draft saved with both. */
export async function addsAUnitAndSavesByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, `${PATH}&pipeline=rcp-calls`);
  await typeAt(page, "input: Unit 1", "unit-42");
  await press(page, "button: Add unit");
  expect(conduit.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  await typeAt(page, "input: Unit 2", "unit-43");
  await press(page, "button: Save", "Space");
  await expect(banner(page)).toHaveText("Saved: Carrier A calls, version 2.");
  const sent = conduit.calls.filter((c) => c.method === "PATCH").map((c) => (JSON.parse(c.body) as { handling: { units?: string[] } }).handling.units);
  expect(sent).toEqual([["unit-42", "unit-43"]]);
}

/**
 * "Choose file…" by keyboard (round 2): Tab to the file control, the file given to it as a person's own picker would, Tab to Upload
 * the file and press Enter; the file is uploaded and chosen as where the data is. The system's own picker cannot be driven by a test,
 * so the file is set on the focused control; everything else is a key.
 */
export async function uploadsAFileByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, PATH);
  await tabTo(page, "input: Choose file… From your computer");
  await page.locator(":focus").setInputFiles({ name: "calls_upload.csv", mimeType: "text/csv", buffer: Buffer.from("caller,called_at\n07700 900123,2026-01-04T10:00:00Z\n") });
  await press(page, "button: Upload the file");
  await expect(banner(page)).toHaveText("Uploaded calls_upload.csv: it is chosen below as where the data is. Save to keep it.");
  await expect(page.locator('input[name="source_file"][value="ingest/uploaded/calls_upload.csv"]')).toBeChecked();
  expect(conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/ingest/source-files"))).toHaveLength(1);
}

/** Profile by keyboard (slice IS5f2): from a ready draft, Continue to Profile, the table read, and Back to Connect. */
export async function readsTheProfileByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, `${PATH}&pipeline=rcp-calls`);
  await press(page, "a: Continue to Profile");
  await expect(page.locator("h2.govuk-heading-l")).toHaveText("Profile — Carrier A calls");
  const table = page.getByRole("table", { name: "Columns" });
  await expect(table.getByRole("columnheader")).toHaveText(["Field", "Inferred type", "Nulls / distinct", "Sample values", "Pattern matches"]);
  await expect(table.getByRole("rowheader")).toHaveText(["caller", "called_at", "duration_s"]);
  await press(page, "a: Back to Connect");
  await expect(page).toHaveURL(`${base}${PATH}&pipeline=rcp-calls`);
}

/** The deduplication key by keyboard (slice IS5f3): a column typed and given a transform, the draft saved, then the key cleared and saved. */
export async function setsAndClearsTheKeyByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seed(conduit);
  await openStudio(page, base, `${PATH}&pipeline=rcp-calls`);
  await typeAt(page, "input: Key column 1", "msisdn");
  await tabTo(page, "select: Transform for key column 1");
  await page.locator(":focus").selectOption("uk_phone");
  await press(page, "button: Save", "Space");
  await expect(banner(page)).toHaveText("Saved: Carrier A calls, version 2.");
  await press(page, "button: Clear the key");
  await expect(page.locator("#connect-key-0")).toHaveValue("");
  await press(page, "button: Save");
  const sent = conduit.calls.filter((c) => c.method === "PATCH").map((c) => (JSON.parse(c.body) as { deduplicate?: unknown }).deduplicate);
  expect(sent).toEqual([{ key: [{ field: "msisdn", transform: "uk_phone" }] }, { key: [] }]);
}
