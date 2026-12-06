/**
 * What the GOV.UK tree's drawn-merge walks share (slice IS5d4; scenario DW12 and DW13): the person (one case, the right to merge datasets),
 * a drawing with one target seeded on the fake, and React's keyboard cases (`apps/workspace/keyboard/drawn-merge.spec.ts`) rebuilt for the
 * page, on the GOV.UK service of `studioServer.ts`. No mouse: every step is a key (Tab, Space on a radio or a box, Enter on a button,
 * the arrow keys in a select). Each step's page puts its heading in view; React's Escape is the page's Cancel link.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, caseRow, DATASET } from "../support/studioWorld.js";
import { seedDrawnMerge } from "./drawnMergeConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";

export const PATH = `/studio/runs/drawn-merge?dataset=${DATASET}`;

export const DRAWN_MERGE_PERSON: Partial<Person> = { cases: [caseRow({ domains: [] })], proposals: [], rights: [...ALL_RIGHTS, "merge_datasets"] };

export function seedDrawing(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) {
    seedDrawnMerge(person, {
      drawn: true,
      drawnName: "Gate drawing",
      targets: [{ dataset_id: "harbour-main", name: "Harbour main", highest_marking: "OFFICIAL-SENSITIVE", policy: "author_promotes" }],
      mapping: [{ kind: "node", drawn_type: "Vehicle", target_type: "Vehicle", items: 1, why_not: null, choices: ["Vehicle", "Asset"], drawn_properties: ["colour", "plate"] }],
      targetTypes: [
        { kind: "node", name: "Vehicle", properties: ["colour", "plate"], required: [] },
        { kind: "node", name: "Asset", properties: ["description", "plate"], required: ["description"] },
      ],
      items: [{ item_id: "i1", element_id: "el-i1", kind: "node", type: "Vehicle", label: "Blue van", marking: "OFFICIAL", follows: false, source: null, target: null, problems: [] }],
      matches: [{ drawn: "el-i1", drawn_label: "Blue van", loaded: "n9", loaded_label: "Blue Transit van", loaded_type: "Vehicle", score: 0.87, why: "same plate" }],
      checks: [{ name: "unit", passed: true, words: "Every item is of the drawing's unit." }],
    });
  }
}

async function tabTo(page: Page, name: string): Promise<void> {
  let seen = "";
  for (let i = 0; i < 100 && seen !== name; i += 1) {
    await page.keyboard.press("Tab");
    seen = await focusedName(page);
  }
  expect(seen).toBe(name);
}

const posts = (conduit: FakeConduit, route: string) => conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith(route));

/** The target chosen by Space on its radio, then Map and match: the sheet's first step in view. */
export async function chooseAndMapAndMatch(page: Page, base: string): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "input: Harbour main");
  await page.keyboard.press("Space");
  await tabTo(page, "button: Map and match");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Merge Gate drawing into Harbour main" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "1. Map the models" })).toBeVisible();
}

/** A match ticked by Space, then Dry run: its words, and Merge offered only now. */
export async function tickAMatchAndDryRun(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await chooseAndMapAndMatch(page, base);
  await expect(page.getByRole("button", { name: "4. Merge" })).toBeDisabled();
  await tabTo(page, "input: Blue van looks like Blue Transit van (Vehicle): same plate, 87% Suggested: a person confirms it later");
  await page.keyboard.press("Space");
  await tabTo(page, "button: Dry run");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("It would add 1 item and 0 links to Harbour main, and propose 1 match.");
  await expect(page.getByRole("button", { name: "4. Merge" })).toBeEnabled();
  expect(posts(conduit, "/merges")).toEqual([]);
}

/** After the dry run, 4. Merge by Enter: the merge as the dry run showed it. */
export async function mergeAsTheDryRunShowed(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await tickAMatchAndDryRun(page, base, conduit);
  await tabTo(page, "button: 4. Merge");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toContainText("Committed: 1 item, load drawn-merge-1.");
  expect(posts(conduit, "/merges").map((c) => JSON.parse(c.body) as unknown)).toEqual([
    { target_dataset_id: "harbour-main", item_ids: ["i1"], matches: [{ drawn: "el-i1", loaded: "n9" }], mapping: [{ kind: "node", drawn_type: "Vehicle", target_type: "Vehicle", properties: [] }] },
  ]);
}

/** Vehicle mapped onto Asset with the arrow keys, Read the matches again, and its plate placed. */
export async function mapOntoAnotherType(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await chooseAndMapAndMatch(page, base);
  await tabTo(page, "select: Vehicle goes in as");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#drawn-merge-type-0")).toHaveValue("Asset");
  await tabTo(page, "button: Read the matches again");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Each goes in as a new Asset, a new item beside its drawn one, which stays on the drawing.")).toBeVisible();
  await expect(page.locator("#drawn-merge-type-0-plate")).toHaveValue("plate");
  const read = conduit.calls.filter((c) => c.path.endsWith("/merge-sheet")).pop();
  expect(JSON.parse(read?.query.get("mapping") ?? "null")).toEqual([
    { kind: "node", drawn_type: "Vehicle", target_type: "Asset", properties: [{ drawn_property: "colour", target_property: null }, { drawn_property: "plate", target_property: "plate" }] },
  ]);
}

/** Cancel, by Enter on its link: back to the targets, nothing sent. */
export async function cancelTheMerge(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await chooseAndMapAndMatch(page, base);
  await tabTo(page, "a: Cancel");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}`);
  expect(posts(conduit, "/merges")).toEqual([]);
  expect(posts(conduit, "/merges/dry-run")).toEqual([]);
}
