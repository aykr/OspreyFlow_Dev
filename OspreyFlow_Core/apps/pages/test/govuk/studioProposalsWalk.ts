/**
 * What the GOV.UK tree's proposals walks share (slice IS2d; scenario MP15 and MP16): the person (a holder of the right to accept
 * types, one case, nothing waiting in Needs you), the proposals the fake Conduit holds, and each decision made by keyboard alone:
 * a link reached and Enter pressed, a reason typed, a basis chosen with Space, the button pressed with Enter. React's keyboard cases
 * (`apps/workspace/keyboard/model-proposals.spec.ts`) rebuilt for the page, where each decision is a form posted to it.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import type { FakeProposal } from "../support/modelProposalsConduit.js";
import { CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { openStudio } from "./studioServer.js";
import { focusThenEnter } from "./focusThenEnter.js";

const ME = "alice-1";
export const PAGE = `/studio/model/proposals?dataset=${DATASET}`;
export const PROPOSALS_PERSON: Partial<Person> = { id: ME, cases: [caseRow({ domains: [] })], proposals: [] };

export function seedProposals(conduit: FakeConduit): void {
  const seeded: FakeProposal[] = [
    { id: "p-works", name: "WORKS_WITH", label: "Works with", from_types: ["Person"], to_types: ["Organisation"], directed: true, proposed_by: "bob-2", proposed_at: "2026-11-20T09:00:00Z", reason: "Staff and their employer", status: "pending" },
    { id: "p-lost", name: "SHARES_CELL", label: "Shares a cell", from_types: ["Person"], to_types: ["Person"], directed: false, proposed_by: "carol-3", proposed_at: "2026-11-17T09:00:00Z", reason: "Same cell", status: "accepted", in_model: null },
    { id: "p-mine", name: "VISITED_BY", label: "Visited by", from_types: ["Person"], to_types: ["Person"], directed: true, proposed_by: ME, proposed_at: "2026-11-16T09:00:00Z", reason: "Visits", status: "pending" },
  ];
  conduit.proposals.set(DATASET, seeded);
}

const decisions = (conduit: FakeConduit) => conduit.calls.filter((c) => c.method === "POST" && /\/(accept|decline)$/.test(c.path));

async function openList(page: Page, base: string): Promise<void> {
  await openStudio(page, base, PAGE);
  await expect(page.getByRole("heading", { level: 2, name: /^Proposed link types/ })).toBeVisible();
}

async function enterOn(page: Page, name: string, role: "link" | "button" = "link"): Promise<void> {
  await focusThenEnter(page, page.getByRole(role, { name, exact: true }));
}

async function typeReason(page: Page, reason: string): Promise<void> {
  await page.getByLabel("Why? (required)").focus();
  await page.keyboard.type(reason);
}

/** "Add to the draft model": the link, a reason, Direct by Space, Enter on the button; the Conduit adds it and the banner says so. */
export async function addWithReason(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openList(page, base);
  await enterOn(page, "Add Works with to the draft model…");
  await typeReason(page, "Payroll shows it");
  await page.getByLabel(/^Direct:/).focus();
  await page.keyboard.press("Space");
  await expect(page.getByLabel(/^Direct:/)).toBeChecked();
  await enterOn(page, "Add to the draft model", "button");
  await expect(page.getByText("Works with added to the draft model: its links can be promoted once that version is made live.")).toBeVisible();
  expect(decisions(conduit).map((c) => JSON.parse(c.body))).toEqual([{ basis: "direct", reason: "Payroll shows it" }]);
}

/** "Decline": the link, a reason, Enter on the button; the banner says it was declined. */
export async function declineWithReason(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openList(page, base);
  await enterOn(page, "Decline Works with…");
  await typeReason(page, "Not a link of ours");
  await enterOn(page, "Decline", "button");
  await expect(page.getByText("Works with declined: its links stay in their case and are never promoted.")).toBeVisible();
  expect(decisions(conduit).map((c) => [c.path.endsWith("/decline"), JSON.parse(c.body)])).toEqual([[true, { reason: "Not a link of ours" }]]);
}

/** "Cancel": a link back to the list, at the proposal's card; nothing is sent. */
export async function cancelSendsNothing(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openList(page, base);
  await enterOn(page, "Add Works with to the draft model…");
  await typeReason(page, "Changed my mind");
  await enterOn(page, "Cancel");
  await page.waitForURL(`${base}${PAGE}#proposal-p-works`);
  await expect(page.locator(":target")).toContainText("Works with");
  await expect(page.getByLabel("Why? (required)")).toHaveCount(0);
  expect(decisions(conduit)).toEqual([]);
}

/** The proposer's own: refused in the store's words ("You proposed this type, …"), and nothing written. */
export async function proposerRefused(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openList(page, base);
  await enterOn(page, "Add Visited by to the draft model…");
  await typeReason(page, "Mine");
  await page.getByLabel(/^Probabilistic:/).focus();
  await page.keyboard.press("Space");
  await enterOn(page, "Add to the draft model", "button");
  await expect(page.getByRole("alert")).toContainText("You proposed this type, so another data engineer of the dataset decides it.");
  expect(conduit.proposals.get(DATASET)?.find((p) => p.id === "p-mine")?.status).toBe("pending");
}

/** An accepted type lost from the model: "… to the draft model again…", and it is in the draft once more. */
export async function addedAgain(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openList(page, base);
  await enterOn(page, "Add Shares a cell to the draft model again…");
  await typeReason(page, "Lost in the discard");
  await page.getByLabel(/^Probabilistic:/).focus();
  await page.keyboard.press("Space");
  await enterOn(page, "Add to the draft model", "button");
  await expect(page.getByText("Shares a cell added to the draft model: its links can be promoted once that version is made live.")).toBeVisible();
  expect(conduit.proposals.get(DATASET)?.find((p) => p.id === "p-lost")?.in_model).toBe("draft");
}
