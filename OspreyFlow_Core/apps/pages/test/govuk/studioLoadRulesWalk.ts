/**
 * What the GOV.UK tree's load-rules walks share (slice CK1; scenario CH9 and CH10): the person (one case, the dataset's pipelines, no
 * proposals), the three synthetic rules seeded on the first pipeline, and React's keyboard case
 * (`apps/workspace/keyboard/checks-on-load.spec.ts`, "a rule is attached, left off and set to hold on a hit, and the choice saved, by
 * keyboard") rebuilt for the page, on the GOV.UK service of `studioServer.ts`. No mouse: every step is a key.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { RULES, seedLoadRules } from "./loadRulesConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";

export const PATH = `/studio/load-rules?dataset=${DATASET}`;

export const LOAD_RULES_PERSON: Partial<Person> = {
  cases: [caseRow({ domains: [] })],
  proposals: [],
  pipelines: [{ recipe_id: "r1", version: 3, status: "published", label: "Calls into events", dataset_id: DATASET }],
};

/** Seeds the rules on the first pipeline for the person the fake answers. */
export function seedRules(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) seedLoadRules(person, "r1", RULES());
}

async function tabTo(page: Page, name: string): Promise<void> {
  let seen = "";
  for (let i = 0; i < 60 && seen !== name; i += 1) {
    await page.keyboard.press("Tab");
    seen = await focusedName(page);
  }
  expect(seen).toBe(name);
}

/**
 * From the pipelines, open the first by keyboard; set the first rule to hold with an arrow key, leave the after-commit rule off with
 * Space, and save with Enter. Exactly that is sent, and the banner says one rule is attached.
 */
export async function attachLeaveOffHoldAndSave(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "a: Calls into events");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}&pipeline=r1`);
  await expect(page.getByRole("table", { name: "Rules this pipeline may be checked by" })).toBeVisible();
  // The first rule's hit: Tab lands on its checked radio, and an arrow key moves the choice to the hold.
  await tabTo(page, "input: Apply Repeated caller");
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("input: loads with an alert");
  await page.keyboard.press("ArrowDown");
  expect(await focusedName(page)).toBe("input: holds the rows for review");
  // The after-commit rule left off.
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("input: Apply Late-night calls");
  await page.keyboard.press("Space");
  await expect(page.getByRole("checkbox", { name: "Apply Late-night calls" })).not.toBeChecked();
  // The whole-deployment rule's box is disabled, so Tab passes it to its hit.
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("input: loads with an alert");
  await tabTo(page, "button: Save the load rules");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toHaveText(
    "Saved: 1 rule(s) attached to this pipeline. Run Test to see the alerts its sample would raise.",
  );
  const saved = conduit.calls.filter((c) => c.method === "PUT" && c.path.endsWith("/checks"));
  expect(saved.map((c) => JSON.parse(c.body) as unknown)).toEqual([{ checks: [{ rule_id: "rule-dupe", on_hit: "hold" }] }]);
}
