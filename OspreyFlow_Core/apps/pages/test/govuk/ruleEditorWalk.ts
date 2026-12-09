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
 *  - RW7, a pattern rule (part 5), its severity High chosen by keyboard, sent and said on its draft (the S4 review's M4).
 *  - RW16, Show the drawn pattern followed by the writer from the draft to the query builder (the S4 review's M4).
 *  - RW17, a private rule's owner deploys their own tested draft (FE13 (a)).
 *  - RW18, a save that would share a private rule refused in the route's words, the frame kept as typed (FE13 (b)).
 */
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { recording } from "../kit/page.js";
import type { RecordedConduit, Recording } from "../kit/page.js";
import type { Reach } from "./caseFlowWalk.js";
import { NOT_SHARED_BODY, privateRule, refusingToShare } from "./rulePrivateWorlds.js";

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

/** Whether the walk runs with scripts on: its specs mark their way of reaching (`withMode`). */
const scriptsOn = (reach: Reach): boolean => (reach as Reach & { scriptsOn?: boolean }).scriptsOn === true;
export const withMode = (reach: Reach, on: boolean): Reach => Object.assign(reach, { scriptsOn: on });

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
  // Tab enters a group at its chosen radio where one is chosen (a default, as severity's Medium), else at its first.
  const chosen = await radios.evaluateAll((els) => els.findIndex((e) => (e as HTMLInputElement).checked));
  const from = chosen >= 0 ? chosen : 0;
  await reach(page, radios.nth(from));
  for (let i = from; i < at; i += 1) await page.keyboard.press("ArrowDown");
  for (let i = from; i > at; i -= 1) await page.keyboard.press("ArrowUp");
  if (at === from && chosen < 0) await page.keyboard.press("Space"); // the first, which an arrow never reaches
  await expect(page.locator(`input[type=radio][name="${name}"][value="${value}"]`)).toBeChecked();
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
  // The pages review's M5: with scripts on and no basemap, the map says what to do without it, and its keys line is hidden; with scripts
  // off, the map's region stays hidden. Either way the box does the work.
  await page.goto(`${base}${DRAFT}&link=at_location`);
  // The re-check's S-b: by the walk's own mode, never by what the page shows.
  if (scriptsOn(reach)) {
    await expect(page.locator("#case-map-status")).toHaveText(/Type the corners in the box below\.$/);
    await expect(page.locator("#case-map-keys")).toBeHidden();
  } else {
    await expect(page.locator("#case-map")).toBeHidden();
  }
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
  [`GET ${R}/rule-ed-2/draft`]: { ...DRAFT_BODY, rule_id: "rule-ed-2", name: "The ring", params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200, severity: "high" } },
});

export async function patternRule(page: Page, reach: Reach, base: string, conduit: RecordedConduit): Promise<void> {
  await page.goto(`${base}/watches?case=${CASE}&part=several`);
  await press(page, reach, page.getByRole("link", { name: "Save a pattern as a rule" }));
  await expect(page).toHaveURL(`${base}/rules?case=${CASE}&new=pattern`);
  await reach(page, page.getByRole("textbox", { name: /Rule name/ }));
  await page.keyboard.type("The ring");
  await choose(page, reach, "pattern_id", "pat-ring");
  // The S4 review's M4: High chosen by keyboard (Medium is chosen already), sent with the draft and said on it.
  await choose(page, reach, "severity", "high");
  await press(page, reach, page.getByRole("button", { name: "Save as a draft" }));
  await expect(page).toHaveURL(`${base}/rules?case=${CASE}&draft=rule-ed-2&done=saved`);
  await expect(page.getByText("Matches your saved pattern “Phone ring round Wing F”")).toBeVisible();
  const posted = conduit.sent.filter((s) => s.request === `POST ${R}/drafts/pattern`).map((s) => JSON.parse(s.body) as unknown);
  expect(posted).toEqual([{ name: "The ring", dataset_id: "ds-b4", pattern_id: "pat-ring", severity: "high" }]);
  const severity = page.getByRole("main").locator(".govuk-summary-list__row", { hasText: "Severity" });
  await expect(severity.locator("dd")).toHaveText("High");
}

/** The writer's world with the query builder's reads answered (`server/patterns.ts`'s `frameOf`, then the pattern's load): the case,
 * the writer's case list at their level, the model, and their own saved pattern, the draft's drawn pattern (synthetic). */
export const SHOW_PATTERN_WORLD = swap({
  [`GET /v1/investigations/${CASE}`]: { id: CASE, name: "Harbour inquiry", created_at: "2026-11-01T09:00:00Z", created_by: "sub-writer", owning_unit: "unit-1", domains: [] },
  "GET /v1/investigations": [{ id: CASE, name: "Harbour inquiry", level: "author" }],
  "GET /v1/ontology": { entity_types: [{ name: "Person", properties: [{ name: "family_name", type: "string", indexed: true }] }, { name: "Phone", properties: [] }], edge_types: [{ name: "CALLED", label: "called" }] },
  [`GET /v1/investigations/${CASE}/patterns`]: {
    patterns: [{ id: "sp-ed-1", pattern_id: "pat-ed-1", version: 1, name: "Rule: Okafor's calls", owner_id: "sub-writer", created_at: "2026-12-06T09:00:00Z", definition: { nodes: [{ var: "subject", entity_type: "Person", where: { family_name: "Okafor" } }], edges: [] } }],
  },
  [`GET /v1/investigations/${CASE}/patterns/pat-ed-1`]: { id: "sp-ed-1", pattern_id: "pat-ed-1", version: 1, name: "Rule: Okafor's calls", owner_id: "sub-writer", created_at: "2026-12-06T09:00:00Z", definition: { nodes: [{ var: "subject", entity_type: "Person", where: { family_name: "Okafor" } }], edges: [] } },
});

/** The S4 review's M4: the writer follows Show the drawn pattern from the draft to their pattern in the query builder. */
export async function showDrawnPattern(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  await press(page, reach, page.getByRole("link", { name: "Show the drawn pattern" }));
  await expect(page).toHaveURL(`${base}/cases/patterns?case=${CASE}&pattern=pat-ed-1`);
  await expect(page.getByRole("main")).toContainText("Rule: Okafor's calls");
}

/** The pages review's M4: each draft action removed by its own button, reached the walk's way. */
async function removes(page: Page, reach: Reach, base: string, conduit: RecordedConduit, button: string, key: string, expected: unknown): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  await press(page, reach, page.getByRole("button", { name: button }));
  await expect(page).toHaveURL(`${base}${DRAFT}&done=saved`);
  expect(saved(conduit)[0]?.[key]).toEqual(expected);
}

const SAVED_SENTENCE = (DRAFT_BODY["params"] as { sentence: Record<string, unknown> }).sentence;
export const LINKED_WORLD = swap({
  [`GET ${R}/rule-ed-1/draft`]: { ...DRAFT_BODY, params: { typology: "sentence", sentence: { ...SAVED_SENTENCE, relationship: { kind: "linked", link_type: "owns" } } } },
});

/** A link of `kind` set on its own page: its kind chosen, then its fields. */
async function linkOfKind(page: Page, reach: Reach, base: string, conduit: RecordedConduit, kind: string, fill: () => Promise<void>, expected: unknown): Promise<void> {
  await page.goto(`${base}${DRAFT}&link=1`);
  await choose(page, reach, "kind", kind);
  await press(page, reach, page.getByRole("button", { name: "Continue" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&link=${kind}`);
  await fill();
  await press(page, reach, page.getByRole("button", { name: "Set the link" }));
  await expect(page).toHaveURL(`${base}${DRAFT}&done=saved`);
  expect(saved(conduit)[0]?.["relationship"]).toEqual(expected);
}

export const PATTERN_TESTED_WORLD = swap({
  [`GET /v1/investigations/${CASE}/patterns`]: {
    patterns: [{ id: "sp-1", pattern_id: "pat-ring", version: 2, name: "Phone ring round Wing F", owner_id: "sub-writer", created_at: "2026-12-01T09:00:00Z", definition: { nodes: [], edges: [] } }],
  },
  [`GET ${R}`]: [{ ...(BASE.answers.find((a) => a.request === `GET ${R}`)?.body as Record<string, unknown>[])[0], id: "rule-ed-2", name: "The ring" }],
  [`GET ${R}/rule-ed-2/draft`]: { ...DRAFT_BODY, rule_id: "rule-ed-2", name: "The ring", params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200 } },
  [`POST ${R}/rule-ed-2/test`]: { rule_id: "rule-ed-2", version: 2, days: null, would_raise: 1, words: "The drawn pattern “Phone ring round Wing F” matched 3 items: Vance, Ryan, Okafor" },
  [`POST ${R}/rule-ed-2/make-live`]: { id: "rule-ed-2", status: "active" },
});
export const PATTERN_DEPLOYER_WORLD = {
  answers: [
    { request: "GET /v1/me", status: 200, body: { id: "sub-deployer", clearance: "OFFICIAL", org_unit: "unit-1", roles: ["rule_author"], receivable_handling_codes: [] } },
    { request: `GET ${R}/rule-ed-2/draft`, status: 200, body: { ...DRAFT_BODY, rule_id: "rule-ed-2", name: "The ring", tested_at: "2026-12-06T10:00:00Z", params: { typology: "pattern", pattern_id: "pat-ring", max_matches: 200 } } },
    ...PATTERN_TESTED_WORLD.answers.filter((a) => a.request !== "GET /v1/me" && a.request !== `GET ${R}/rule-ed-2/draft`),
  ],
};

export async function patternTest(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}/rules?case=${CASE}&draft=rule-ed-2`);
  await expect(page.getByRole("button", { name: "Deploy the rule" })).toHaveCount(0);
  await press(page, reach, page.getByRole("button", { name: "Test the pattern now" }));
  await expect(page.getByText("The drawn pattern “Phone ring round Wing F” matched 3 items: Vance, Ryan, Okafor")).toBeVisible();
}

export async function patternDeploy(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}/rules?case=${CASE}&draft=rule-ed-2`);
  await press(page, reach, page.getByRole("button", { name: "Deploy the rule" }));
  await expect(page.getByText("“The ring” is deployed. It now runs")).toBeVisible();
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

export async function deployByOwner(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  await expect(page.getByText("This rule is private: its alerts reach you alone, so you deploy it yourself.")).toBeVisible();
  await press(page, reach, page.getByRole("button", { name: "Deploy the rule" }));
  await expect(page.getByText("“Okafor's calls” is deployed. It now runs, and its alerts reach you alone.")).toBeVisible();
  await press(page, reach, page.getByRole("link", { name: "All alert rules" }).last());
  await expect(page).toHaveURL(`${base}/rules?case=${CASE}`);
}

export async function wideningRefused(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${DRAFT}`);
  const name = page.locator("input[name=name]");
  await reach(page, name);
  await page.keyboard.press("End");
  await page.keyboard.type(", for the case");
  await choose(page, reach, "scope", "this_case");
  await press(page, reach, page.getByRole("button", { name: "Save as a draft" }));
  await expect(page.getByText(NOT_SHARED_BODY.message)).toBeVisible();
  await expect(page.locator("input[name=name]")).toHaveValue("Okafor's calls, for the case");
  await expect(page.locator('input[name="scope"][value="this_case"]')).toBeChecked();
}

export const EDITOR_FLOWS: readonly [string, Recording, (page: Page, reach: Reach, base: string, conduit: RecordedConduit) => Promise<void>][] = [
  ["RW1: from the draft, a condition added by its own page, the draft saved with it", WRITER, addCondition],
  ["RW2: the count changed by its own page, the draft saved with it", WRITER, setCount],
  ["RW3: the writer previews and tests the draft, and is offered no Deploy", WRITER, (p, r, b) => previewAndTest(p, r, b)],
  ["RW5: the rule's one link, its kind chosen, then its link type, the draft saved with it (part 2)", WRITER, addLink],
  // No basemap here, so the map module asks nothing of the recorded Conduit: the typed box is this walk's (the map's: `rule-area-map.spec.ts`).
  ["RW6: present at a place inside an area, its corners typed, the draft saved with it (part 4)", swap({ "GET /v1/map/providers": { default: null, providers: [] } }), addArea],
  ["RW7: from Several items, a saved pattern saved as a rule's draft (part 5), its severity High chosen by keyboard", PATTERN_WORLD, patternRule],
  ["RW16: the writer follows Show the drawn pattern from the draft to the query builder (the S4 review's M4)", SHOW_PATTERN_WORLD, (p, r, b) => showDrawnPattern(p, r, b)],
  // The pages review's M4: one step for each action that had none.
  ["RW8: a condition removed by its own button", WRITER, (p, r, b, c) => removes(p, r, b, c, "Remove the condition: family name is Okafor", "conditions", [(SAVED_SENTENCE["conditions"] as unknown[])[1]])],
  ["RW9: the count removed by its own button", WRITER, (p, r, b, c) => removes(p, r, b, c, "Remove the count", "frequency", null)],
  ["RW10: the link removed by its own button", LINKED_WORLD, (p, r, b, c) => removes(p, r, b, c, "Remove the link", "relationship", null)],
  ["RW11: within two steps of a Phone", WRITER, (p, r, b, c) => linkOfKind(p, r, b, c, "within_steps", async () => { await choose(p, r, "other_type", "Phone"); await choose(p, r, "steps", "2"); }, { kind: "within_steps", steps: 2, other_type: "Phone" })],
  ["RW12: on one of your hotlists", WRITER, (p, r, b, c) => linkOfKind(p, r, b, c, "on_hotlist", async () => undefined, { kind: "on_hotlist" })],
  ["RW13: on the dataset's screening list", WRITER, (p, r, b, c) => linkOfKind(p, r, b, c, "on_screening_list", async () => choose(p, r, "list_id", "list-watch"), { kind: "on_screening_list", list_id: "list-watch" })],
  ["RW14: a pattern draft tested now by its writer, who is offered no Deploy", PATTERN_TESTED_WORLD, (p, r, b) => patternTest(p, r, b)],
  ["RW15: a tested pattern draft deployed by another holder", PATTERN_DEPLOYER_WORLD, (p, r, b) => patternDeploy(p, r, b)],
  ["RW4: another holder of Deploy alert rules deploys the tested draft", DEPLOYER, (p, r, b) => deployByAnother(p, r, b)],
  ["RW17: a private rule's owner deploys their own tested draft (FE13 (a))", privateRule("sentence", { tested: true }), (p, r, b) => deployByOwner(p, r, b)],
  ["RW18: a save that would share a private rule is refused in the route's words, the frame kept as typed (FE13 (b))", refusingToShare(privateRule("sentence")), (p, r, b) => wideningRefused(p, r, b)],
];
