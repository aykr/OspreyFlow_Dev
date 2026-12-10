/**
 * What the GOV.UK tree's Model walks share (slice GS1): the person (the draft's creator, one case, no proposals), the draft and the
 * live model the fake Conduit holds, the page's stops, the tables proved, a pin saved and the draft discarded, and a stale save. The
 * same tasks as the Default tree's walk (`apps/pages/keyboard/studio-model.spec.ts`), on the GOV.UK service of `studioServer.ts`.
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, FakeModel, Person } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, DATASET_NAME, caseRow } from "../support/studioWorld.js";
import { STRIP_STOPS, leafStopsBut, openStudio } from "./studioServer.js";

const ME = "alice-1";
export const PATH = `/studio/model?dataset=${DATASET}`;
const DRAFT_TABLE = `Types in the draft of ${DATASET_NAME}`;

export const VESSEL = {
  name: "Vessel",
  kind: "entity_type",
  on_type: null,
  added_in: 1,
  retired_in: null,
  pole_class: "object",
  identifiers: ["imo_number"],
  matching: { match_on: "imo_number", on_match: "reference" },
  value_type: null,
  indexed: false,
};

export const draft = (over: Partial<FakeModel> = {}): FakeModel => ({
  dataset_id: DATASET,
  version: 2,
  state: "draft",
  packs: { niem: 3 },
  extensions: [VESSEL],
  reference_lists: [],
  created_at: "2026-11-20T09:30:00Z",
  created_by: ME,
  made_live_at: null,
  made_live_by: null,
  reverted_from: null,
  revision: "rev-seed",
  ...over,
});

/** The draft's creator, with one case and nothing waiting. */
export const MODEL_PERSON: Partial<Person> = { id: ME, cases: [caseRow({ domains: [] })], proposals: [] };

/** The model the fake Conduit holds: a live version 1 and the person's own draft, version 2. */
export function seedModel(conduit: FakeConduit): void {
  conduit.models.set(DATASET, {
    live: draft({ version: 1, state: "live", packs: {}, extensions: [], made_live_at: "2026-11-01T10:00:00Z", made_live_by: "sys-1" }),
    draft: draft(),
  });
}

/** What the focused element is called: its accessible name, its label or its text. */
export async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "(page)";
    const label = el.getAttribute("aria-label") ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
  });
}

export async function modelTabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  // 80: R125's three leaves added three stops to the side navigation.
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    const name = await focusedName(page);
    // The page wrapped round to its first stop, or left: two stops may share a name (the link form's two ends both start with
    // the same entity type: batch 1), so a repeat alone is not the end.
    if (name === "(page)" || name === seen[0]) break;
    seen.push(name);
  }
  return seen;
}

const PIN = (label: string): string => `input: Version of the ${label} pack (leave blank to leave it out)`;

/** The page's stops in its own order. The tables are not among them: reading a table is not an action. */
export const MODEL_TAB_ORDER: string[] = [
  "a: Skip to main content",
  "a: Home",
  // The frame (FRM1): the reader's place, the Ingest Studio (HM2), and the account link (SI1); the footer last.
  "a: Load data",
  "a: Search", "input: Search your cases", "button: Search",
  "a: Your account",
  "button: Sign out", "a: Load data",
  // The strip (FE9), first in the main landmark.
  ...STRIP_STOPS,
  // One dataset: named in the heading, no switch (batch 1, slice 14).
  // The side navigation (FE9), this page its open leaf.
  ...leafStopsBut("The model: draft and make live"),
  // Batch 1, slice 15: the three panels. The starting point's packs as tick boxes and their save; the types (no stop); the
  // reference lists' page; then See the impact and make it live, and the versions.
  "input: Financial fraud and AML (FIBO)",
  "input: Crime case analysis (NIEM)",
  "input: Cyber threat analytics (STIX 2.1)",
  "button: Save the starting point",
  "a: Reference lists, and adding one from a file",
  "a: See the impact and make it live",
  "a: Versions, newest first",
  // Batch 1, slice 6: the draft's YAML, folded away under its table.
  "summary: Show YAML",
  // Slice IS2b: under the draft's table, the link to make the draft live.
  "a: Make this draft live",
  PIN("Financial fraud and AML (FIBO)"),
  PIN("Crime case analysis (NIEM)"),
  PIN("Cyber threat analytics (STIX 2.1)"),
  "button: Save draft",
  "button: Discard draft",
  // Batch 1, slice 1: the draft's holder adds an entity type, then a link type (each radio group is one stop, at its first choice).
  "input: Name of the entity type",
  "input: Person",
  "input: Identifiers (optional)",
  "input: Find a record already held by (optional)",
  "input: Use the record already held",
  "button: Add the entity type",
  "input: Name of the link type",
  "input: Location",
  "input: Location",
  "button: Add the link type",
  // The live version's YAML, folded away under its table (slice 6).
  "summary: Show YAML",
  // Slice IS2c1: under the live model's table, the link to the version history.
  "a: See the version history",
  // C-2314: the frame's own parts after the page's content.
  "summary: Roles, teams and Authors",
  ...FOOTER_TAB_STOPS,
];

export async function openModel(page: Page, base: string): Promise<void> {
  await openStudio(page, base, PATH);
  await expect(page.getByRole("table", { name: DRAFT_TABLE })).toBeVisible();
}

export async function proveTheTables(page: Page): Promise<void> {
  const table = page.getByRole("table", { name: DRAFT_TABLE });
  await expect(table.getByRole("columnheader")).toHaveText(["Type", "Class", "Identifiers", "Matching rule", "Properties"]);
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByRole("rowheader")).toHaveText("Vessel");
  await expect(table.getByRole("cell")).toHaveText(["Object", "imo_number", "Matches on imo_number: an existing record is used", "None"]);
}

/** A pin typed and saved, then the draft discarded, by keyboard alone: the Conduit carries out what the keys asked for. */
export async function saveThenDiscard(page: Page, conduit: FakeConduit): Promise<void> {
  // From the link to make the draft live (slice IS2b), under the draft's table and its YAML: the three panels come before it.
  await page.getByRole("link", { name: "Make this draft live" }).focus();
  await page.keyboard.press("Tab"); // FIBO
  await page.keyboard.press("Tab"); // NIEM
  expect(await focusedName(page)).toBe(PIN("Crime case analysis (NIEM)"));
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("7");
  await page.keyboard.press("Tab"); // STIX
  await page.keyboard.press("Tab"); // Save draft
  expect(await focusedName(page)).toBe("button: Save draft");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Draft saved as version 2. Nothing that runs has changed.");
  expect(conduit.models.get(DATASET)?.draft?.packs).toEqual({ niem: 7 });
  expect(conduit.models.get(DATASET)?.draft?.extensions).toEqual([VESSEL]);
  await proveTheTables(page);
  await page.getByRole("button", { name: "Save draft" }).focus();
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("button: Discard draft");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Draft discarded. Nothing that runs has changed.");
  expect(conduit.models.get(DATASET)?.draft).toBeNull();
  await expect(page.getByRole("button", { name: "Open a draft" })).toBeVisible();
  // Open, by keyboard too (rule 13; the brief's case 9 names open, edit, save and discard; catch-up, 29 November 2026): Tab on
  // from the side navigation's last link (FE9) to the form's button, Enter, and the Conduit holds a new draft.
  await page.getByRole("navigation", { name: "Load data's pages" }).getByRole("link").last().focus();
  for (let i = 0; i < 12 && (await focusedName(page)) !== "button: Open a draft"; i += 1) await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("button: Open a draft");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText(/^Draft opened as version \d+\.$/);
  expect(conduit.models.get(DATASET)?.draft).not.toBeNull();
}

/** A stale save: the draft changed after the page was read; Enter on Save draft is refused, and what was typed is still there. */
export async function staleSave(page: Page, conduit: FakeConduit): Promise<void> {
  const current = conduit.models.get(DATASET);
  if (!current) throw new Error("no model seeded");
  await page.getByRole("link", { name: "Make this draft live" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab"); // NIEM
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("9");
  conduit.models.set(DATASET, { live: current.draft, draft: draft({ version: 3 }) });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab"); // Save draft
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Your copy of the draft was out of date: it is now version 3. Nothing was saved.");
  await expect(page.getByLabel("Version of the Crime case analysis (NIEM) pack (leave blank to leave it out)", { exact: true })).toHaveValue("9");
  expect(conduit.models.get(DATASET)?.draft?.packs).toEqual({ niem: 3 });
}
