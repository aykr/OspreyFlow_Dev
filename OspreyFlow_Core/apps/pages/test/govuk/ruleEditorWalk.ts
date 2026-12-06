/**
 * The rule editor's walks, step 1 (B6, RULE-ED; the owner's R113; ADR-146 Amendment 9; `CLAUDE.md` rule 13), one per flow, walked with
 * scripts on by keyboard alone (`keyboard/rule-editor.spec.ts`) and with scripts off (`scripts-off/rule-editor.spec.ts`), against the
 * recorded Conduit (`test/recorded/rule-editor.json`, synthetic). Each control is reached the walk's way (`reach`) and pressed with Enter
 * or Space; no `page.mouse`, no `.click()`.
 *
 *  - RW1, a condition: from the draft, Add a condition; a property and a test chosen, a value typed; the draft saved with it.
 *  - RW2, a count: Set a count… on the draft; a dated link chosen, the numbers typed; the draft saved with it.
 *  - RW3, preview and test by the writer: Preview on the last 90 days, then Test; the writer is offered no Deploy.
 *  - RW4, deploy by another holder: a tested draft deployed by someone who did not write it.
 *  - RW5, a link (part 2): Add a link; its kind, then its link type; the draft saved with it.
 *  - RW6, an area (part 4): present at a place inside an area whose corners are typed; the draft saved with it.
 */
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { recording } from "../kit/page.js";
import type { RecordedConduit, Recording } from "../kit/page.js";
import type { Reach } from "./caseFlowWalk.js";

const CASE = "case-b4";
const R = `/v1/investigations/${CASE}/rules`;
export const DRAFT = `/rules?case=${CASE}&draft=rule-ed-1`;

const BASE = recording("rule-editor");
const DRAFT_BODY = BASE.answers.find((a) => a.request === `GET ${R}/rule-ed-1/draft`)?.body as Record<string, unknown>;
const swap = (changes: Record<string, unknown>): Recording => ({
  answers: [...Object.entries(changes).map(([request, body]) => ({ request, status: 200, body })), ...BASE.answers.filter((a) => !(a.request in changes))],
});
/** The writer's world, and another holder's with the draft tested. */
export const WRITER = BASE;
export const DEPLOYER = swap({
  "GET /v1/me": { id: "sub-deployer", clearance: "OFFICIAL", org_unit: "unit-1", roles: ["rule_author"], receivable_handling_codes: [] },
  [`GET ${R}/rule-ed-1/draft`]: { ...DRAFT_BODY, tested_at: "2026-12-06T10:00:00Z", tested_by: "sub-writer", tested_days: 30 },
});

async function press(page: Page, reach: Reach, target: Locator, key = "Enter"): Promise<void> {
  await expect(target).toBeVisible();
  await reach(page, target);
  await page.keyboard.press(key);
}
/** A radio chosen as a person does it by keyboard: the group reached at its first radio, then the arrow keys (the browser's own, with
 * or without scripts), checked by its value. */
async function choose(page: Page, reach: Reach, name: string, value: string): Promise<void> {
  const radios = page.locator(`input[type=radio][name=${name}]`);
  const values = await radios.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  const at = values.indexOf(value);
  expect(at, `${name} offers ${value}`).toBeGreaterThanOrEqual(0);
  await reach(page, radios.first());
  for (let i = 0; i < at; i += 1) await page.keyboard.press("ArrowDown");
  if (at === 0) await page.keyboard.press("Space");
  await expect(page.locator(`input[type=radio][name=${name}][value=${value}]`)).toBeChecked();
}

const saved = (conduit: RecordedConduit): Record<string, unknown>[] =>
  conduit.sent.filter((s) => s.request === `PUT ${R}/rule-ed-1/draft`).map((s) => (JSON.parse(s.body) as { sentence: Record<string, unknown> }).sentence);

export async function addCondition(page: Page, reach: Reach, base: string, conduit: RecordedConduit): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  await press(page, reach, page.getByRole("link", { name: "Add a condition" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&condition=new`);
  await choose(page, reach, "property", "wing");
  await choose(page, reach, "test", "one_of");
  await reach(page, page.getByRole("textbox", { name: /The value/ }));
  await page.keyboard.type("A, F");
  await press(page, reach, page.getByRole("button", { name: "Add the condition" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&done=saved`);
  expect((saved(conduit)[0]?.["conditions"] as unknown[]).at(-1)).toEqual({ op: "one_of", property: "wing", values: ["A", "F"] });
}

export async function setCount(page: Page, reach: Reach, base: string, conduit: RecordedConduit): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  await press(page, reach, page.getByRole("link", { name: "Change the count" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&count=1`);
  await reach(page, page.getByRole("textbox", { name: /At least how many times/ }));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("5");
  await press(page, reach, page.getByRole("button", { name: "Set the count" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&done=saved`);
  expect(saved(conduit)[0]?.["frequency"]).toEqual({ kind: "count", link_type: "called", at_least: 5, within_days: 14 });
}

export async function addLink(page: Page, reach: Reach, base: string, conduit: RecordedConduit): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  await press(page, reach, page.getByRole("link", { name: "Add a link" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&link=1`);
  await choose(page, reach, "kind", "linked");
  await press(page, reach, page.getByRole("button", { name: "Continue" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&link=linked`);
  await choose(page, reach, "link_type", "owns");
  await press(page, reach, page.getByRole("button", { name: "Set the link" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&done=saved`);
  expect(saved(conduit)[0]?.["relationship"]).toEqual({ kind: "linked", link_type: "owns" });
}

export async function addArea(page: Page, reach: Reach, base: string, conduit: RecordedConduit): Promise<void> {
  await page.goto(`${base}${DRAFT}&link=1`);
  await choose(page, reach, "kind", "at_location");
  await press(page, reach, page.getByRole("button", { name: "Continue" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&link=at_location`);
  await choose(page, reach, "link_type", "present_at");
  await reach(page, page.getByRole("textbox", { name: /The area's name/ }));
  await page.keyboard.type("the perimeter road");
  await reach(page, page.getByRole("textbox", { name: /The area's corners/ }));
  for (const corner of ["54.9701, -1.6102", "54.9712, -1.6050", "54.9688, -1.6031"]) {
    await page.keyboard.type(corner);
    await page.keyboard.press("Enter");
  }
  await press(page, reach, page.getByRole("button", { name: "Set the link" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&done=saved`);
  const relationship = saved(conduit)[0]?.["relationship"] as { area: { points: unknown[] } } | undefined;
  expect(relationship?.area.points).toHaveLength(3);
}

const LISTED_RULE = (BASE.answers.find((a) => a.request === `GET ${R}`)?.body as Record<string, unknown>[])[0];
/** The writer's world with one saved pattern, and the pattern rule's draft it is saved as. */
export const PATTERN_WORLD = swap({
  [`GET /v1/investigations/${CASE}/monitors`]: { monitors: [] },
  [`GET /v1/investigations/${CASE}/patterns`]: {
    patterns: [{ id: "sp-1", pattern_id: "pat-ring", version: 2, name: "Phone ring round Wing F", owner_id: "sub-writer", created_at: "2026-12-01T09:00:00Z", definition: { nodes: [], edges: [] } }],
  },
  [`POST ${R}/drafts/pattern`]: { id: "rule-ed-2" },
  [`GET ${R}`]: [{ ...LISTED_RULE, id: "rule-ed-2", name: "The ring" }],
  [`GET ${R}/rule-ed-2/draft`]: { ...DRAFT_BODY, rule_id: "rule-ed-2", name: "The ring", params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200 } },
});

export async function patternRule(page: Page, reach: Reach, base: string, conduit: RecordedConduit): Promise<void> {
  await page.goto(`${base}/watches?case=${CASE}&part=several`);
  await press(page, reach, page.getByRole("link", { name: "Save a pattern as a rule" }));
  await expect(page).toHaveURL(`${base}/rules?case=${CASE}&new=pattern`);
  await reach(page, page.getByRole("textbox", { name: /Rule name/ }));
  await page.keyboard.type("The ring");
  await choose(page, reach, "pattern_id", "pat-ring");
  await press(page, reach, page.getByRole("button", { name: "Save as a draft" }));
  await expect(page).toHaveURL(`${base}/rules?case=${CASE}&draft=rule-ed-2&done=saved`);
  await expect(page.getByText("Matches your saved pattern “Phone ring round Wing F”")).toBeVisible();
  const posted = conduit.sent.filter((s) => s.request === `POST ${R}/drafts/pattern`).map((s) => JSON.parse(s.body) as unknown);
  expect(posted).toEqual([{ name: "The ring", dataset_id: "ds-b4", pattern_id: "pat-ring" }]);
}

export async function previewAndTest(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  await expect(page.getByRole("button", { name: "Deploy the rule" })).toHaveCount(0);
  await expect(page.getByText("You wrote this draft, so another holder of Deploy alert rules deploys it.")).toBeVisible();
  await press(page, reach, page.getByRole("button", { name: "Preview on the last 90 days" }));
  await expect(page.getByText("Over the last 90 days, in Harbour calls, this rule would have raised 3 alerts.")).toBeVisible();
  await press(page, reach, page.getByRole("button", { name: "Test over the last 30 days" }));
  await expect(page.getByText("Over the last 30 days it would have raised 1 alert.")).toBeVisible();
}

export async function deployByAnother(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  await press(page, reach, page.getByRole("button", { name: "Deploy the rule" }));
  await expect(page.getByText("“Okafor's calls” is deployed. It now runs")).toBeVisible();
  await press(page, reach, page.getByRole("link", { name: "All alert rules" }).last());
  await expect(page).toHaveURL(`${base}/rules?case=${CASE}`);
}

export const EDITOR_FLOWS: readonly [string, Recording, (page: Page, reach: Reach, base: string, conduit: RecordedConduit) => Promise<void>][] = [
  ["RW1: from the draft, a condition added by its own page, the draft saved with it", WRITER, addCondition],
  ["RW2: the count changed by its own page, the draft saved with it", WRITER, setCount],
  ["RW3: the writer previews and tests the draft, and is offered no Deploy", WRITER, (p, r, b) => previewAndTest(p, r, b)],
  ["RW5: the rule's one link, its kind chosen, then its link type, the draft saved with it (part 2)", WRITER, addLink],
  // No basemap here, so the map module asks nothing of the recorded Conduit: the typed box is this walk's (the map's: `rule-area-map.spec.ts`).
  ["RW6: present at a place inside an area, its corners typed, the draft saved with it (part 4)", swap({ "GET /v1/map/providers": { default: null, providers: [] } }), addArea],
  ["RW7: from Several items, a saved pattern saved as a rule's draft (part 5)", PATTERN_WORLD, patternRule],
  ["RW4: another holder of Deploy alert rules deploys the tested draft", DEPLOYER, (p, r, b) => deployByAnother(p, r, b)],
];
