/**
 * What the GOV.UK tree's promotions walks share (slice IS5d3a; scenario RP11 and RP12): the person (one case, the right to review
 * promotions, one of the dataset's Authors), the promotions seeded on the fake, and React's keyboard cases (`apps/workspace/keyboard/
 * promotions.spec.ts`: reviewed and approved; rejected with a reason; its details closed; one who may not decide told why) rebuilt for
 * the page, on the GOV.UK service of `studioServer.ts`. No mouse: every step is a key. React's Escape is the page's "Back to the analyst
 * promotions" link, and its Reject with a reason a link to the reason's form.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, caseRow, DATASET } from "../support/studioWorld.js";
import { OWN_WORDS, promotion, seedPromotions } from "./promotionsConduit.js";
import { DELETED_WORDS, seedRemovedLayers } from "./removedLayersConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";

export const PATH = `/studio/runs/promotions?dataset=${DATASET}`;

export const PROMOTIONS_PERSON: Partial<Person> = { cases: [caseRow({ domains: [] })], proposals: [], rights: [...ALL_RIGHTS, "review_promotions", "investigate"] };

export function seedReviews(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) {
    seedPromotions(person, {
      author: true,
      promotions: [
        promotion(),
        promotion({ id: "p-2", load_id: "promotion-own-2", proposed_by: "analyst-1", proposed_by_name: "Analyst One", may_review: false, why_not: OWN_WORDS }),
      ],
      details: { "p-1": { items: [{ element_id: "e1", kind: "node", type: "Vehicle", label: "Blue van", marking: "OFFICIAL" }] } },
    });
    // A removed case's layer (slice IS5d3b).
    seedRemovedLayers(person, {
      author: true,
      datasetName: "Harbour prison extract (synthetic)",
      policy: "author_promotes",
      cases: [{ investigation_id: "case-old", name: "Old wing review", items: 1, links: 0, size_bytes: 512, mergeable: true, why_not: null, layer: true }],
      items: { "case-old": [{ item_id: "o1", element_id: "eo1", kind: "node", type: "Person", label: "Sam Example", marking: "OFFICIAL", follows: false, source: null, target: null, problems: [] }] },
      grants: [],
      deleted: [],
    });
  }
}

async function tabTo(page: Page, name: string): Promise<void> {
  let seen = "";
  for (let i = 0; i < 80 && seen !== name; i += 1) {
    await page.keyboard.press("Tab");
    seen = await focusedName(page);
  }
  expect(seen).toBe(name);
}

const decisions = (conduit: FakeConduit) => conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/decision")).map((c) => JSON.parse(c.body) as unknown);

async function review(page: Page, base: string): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "a: Review load promotion-wing-1");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /Load promotion-wing-1/ })).toBeVisible();
  await expect(page.getByText("Blue van")).toBeVisible();
}

/** Review, then Approve and commit: exactly `{approve: true}`, and React's words. */
export async function reviewAndApprove(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await review(page, base);
  await tabTo(page, "button: Approve and commit");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toHaveText("Approved and committed: load promotion-wing-1.");
  expect(decisions(conduit)).toEqual([{ approve: true }]);
}

/** Review, Reject with a reason, Reject with none (refused, nothing sent), the reason typed, Reject. */
export async function rejectWithAReason(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await review(page, base);
  await tabTo(page, "a: Reject with a reason");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Why it is rejected")).toBeVisible();
  await tabTo(page, "button: Reject");
  await page.keyboard.press("Enter");
  await expect(page.locator(".govuk-error-summary")).toContainText("Say why it is rejected");
  expect(decisions(conduit)).toEqual([]);
  await tabTo(page, "textarea: Why it is rejected");
  await page.keyboard.type("Source note too thin");
  await tabTo(page, "button: Reject");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toHaveText("Rejected: load promotion-wing-1.");
  expect(decisions(conduit)).toEqual([{ approve: false, reason: "Source note too thin" }]);
}

/** Review, then back to the list: nothing decided. */
export async function closeTheDetails(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await review(page, base);
  await tabTo(page, "a: Back to the analyst promotions");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}`);
  expect(decisions(conduit)).toEqual([]);
}

/** One's own promotion: the reason said, Details opened, and no decision offered. */
export async function notOneWhoMayDecide(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  await expect(page.getByText(OWN_WORDS).first()).toBeVisible();
  await tabTo(page, "a: Details load promotion-own-2");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /Load promotion-own-2/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve and commit" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reject with a reason" })).toHaveCount(0);
  expect(decisions(conduit)).toEqual([]);
}

const layerWrites = (conduit: FakeConduit) => conduit.calls.filter((c) => c.method !== "GET" && /\/(removed-cases|layer-merges)\//.test(c.path)).map((c) => `${c.method} ${c.path.split("/").slice(4).join("/")}`);

/** A removed case's layer merged through its sheet: the button's POST opens the grant, Merge sends the item through it (slice IS5d3b). */
export async function mergeALayer(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "button: Merge into the dataset from Old wing review");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /Merge Old wing review's layer into/ })).toBeVisible();
  await tabTo(page, "button: Merge");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toHaveText("Merged from Old wing review: Committed.");
  expect(layerWrites(conduit)).toEqual(["POST removed-cases/case-old/merge-sheet", "POST layer-merges/grant-1"]);
}

/** The layer's merge cancelled: its grant closed by the DELETE, nothing merged. */
export async function cancelALayerMerge(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "button: Merge into the dataset from Old wing review");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /Merge Old wing review's layer into/ })).toBeVisible();
  await tabTo(page, "button: Cancel");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toContainText("The merge was cancelled");
  expect(layerWrites(conduit)).toEqual(["POST removed-cases/case-old/merge-sheet", "DELETE layer-merges/grant-1"]);
}

/** The layer deleted after asking once: Delete…'s dry run, then Delete the layer. */
export async function deleteALayer(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "button: Delete… Old wing review's layer");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Delete it\? Its items are withdrawn and kept in the audit\./)).toBeVisible();
  await tabTo(page, "button: Delete the layer");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toHaveText(`Old wing review: ${DELETED_WORDS}`);
  expect(layerWrites(conduit)).toEqual(["POST removed-cases/case-old/delete/dry-run", "DELETE removed-cases/case-old/layer"]);
}
