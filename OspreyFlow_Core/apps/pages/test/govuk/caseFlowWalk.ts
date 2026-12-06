/**
 * The chosen case flowing through, as one walk per flow (B6, CASE-FLOW; the owner's R109; ADR-146 Amendment 8; `CLAUDE.md` rule 13): the
 * same four flows walked with scripts on by keyboard alone (`keyboard/case-flow.spec.ts`) and with scripts off (`scripts-off/case-flow.spec.ts`).
 * Each step reaches its control and presses Enter on it: no `page.mouse`, no `.click()`. How a control is reached is the caller's
 * (`reach`): Tab from the top of the page with scripts on, focus with scripts off, as the tree's own walks do.
 *
 *  - CF1, into Rules and alerts: from the case's Reports, the service navigation's Rules and alerts opens on the case's alert queue,
 *    with a plain Change case and no Choose a case.
 *  - CF2, open and closed: the queue's Closed alerts keep the case; Change case is the one way to another case, and only then is a case
 *    chosen, from the list, back onto the closed alerts.
 *  - CF3, a rule from the case: One kind of item opens the rule's frame on the case's one dataset, never asking which.
 *  - CF4, search: on the case's alert queue the navigation's search is the case's own.
 */
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CASE_REPORTS, FLOW_CASE, FLOW_CASE_NAME, QUEUE } from "./caseFlowServer.js";

/** Reaches `target` the walk's way, ready for Enter. */
export type Reach = (page: Page, target: Locator) => Promise<void>;

const places = (page: Page): Locator => page.getByRole("navigation", { name: "Places" });
const tree = (page: Page): Locator => page.getByRole("navigation", { name: "Rules and alerts" });

async function follow(page: Page, reach: Reach, target: Locator, base: string, address: string): Promise<void> {
  // Said at once when the control is not on the page, rather than as the test's own time running out.
  await expect(target).toBeVisible();
  await reach(page, target);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${address}`);
}

/** CF1: from the case's Reports, Rules and alerts opens on the case's queue. */
export async function intoRulesAndAlerts(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${CASE_REPORTS}`);
  await follow(page, reach, places(page).getByRole("link", { name: "Rules and alerts", exact: true }), base, QUEUE);
  await expect(page.getByRole("table", { name: new RegExp(FLOW_CASE_NAME) })).toBeVisible();
  await expect(tree(page).getByRole("link", { name: "Change case", exact: true })).toBeVisible();
  await expect(page.getByText("Choose a case", { exact: false })).toHaveCount(0);
}

/** CF2: Closed alerts keep the case; Change case, then the case chosen again, onto its closed alerts. */
export async function openAndClosed(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${QUEUE}`);
  await follow(page, reach, tree(page).getByRole("link", { name: "Closed alerts", exact: true }), base, `${QUEUE}&status=closed`);
  await expect(page.getByText("Choose a case", { exact: false })).toHaveCount(0);
  await follow(page, reach, tree(page).getByRole("link", { name: "Change case", exact: true }), base, "/alert-queue?status=closed");
  await expect(page.getByText("Choose a case to see its alert queue.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Change case", exact: true })).toHaveCount(0);
  await follow(page, reach, page.getByRole("main").getByRole("link", { name: FLOW_CASE_NAME, exact: true }), base, `${QUEUE}&status=closed`);
}

/** CF3: a rule started from the case watches the case's one dataset, and the dataset is never asked for. */
export async function ruleFromTheCase(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${QUEUE}`);
  await follow(page, reach, tree(page).getByRole("link", { name: "One kind of item", exact: true }), base, `/rules?case=${FLOW_CASE}&new=1`);
  await expect(page.getByText("Which dataset does this rule watch?", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("main").getByText(/^Watches Harbour calls/)).toBeVisible();
  await expect(page.locator("main input[type=hidden][name=dataset]")).toHaveValue("ds-b4");
  await expect(page.getByRole("textbox", { name: /^Rule name/ })).toBeVisible();
}

/** CF4: on the case's alert queue, the navigation's search searches the case. */
export async function searchTheCase(page: Page, reach: Reach, base: string): Promise<void> {
  await page.goto(`${base}${QUEUE}`);
  const box = page.getByRole("textbox", { name: "Search this case" });
  await expect(box).toBeVisible();
  await reach(page, box);
  await page.keyboard.type("harbour");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}/cases/search?case=${FLOW_CASE}&q=harbour`);
}

export const FLOWS = [
  ["CF1: from the case's Reports, Rules and alerts opens on the case's alert queue, with Change case and no Choose a case", intoRulesAndAlerts],
  ["CF2: Closed alerts keep the case; Change case lists the cases, and the one chosen opens on its closed alerts", openAndClosed],
  ["CF3: a rule started from the case watches its one dataset without asking which", ruleFromTheCase],
  ["CF4: on the case's alert queue, the navigation's search searches the case", searchTheCase],
] as const;
