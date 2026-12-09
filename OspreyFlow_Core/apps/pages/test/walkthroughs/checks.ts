// The walkthroughs' four checks (owner ruling R200, 9 December 2026), shared by every pack's spec and proven by `selftest/`:
//   1. each step loads (its navigation answers, and the page reaches `load`);
//   2. its key elements are found, by role or by label only (never a CSS selector, never a pixel);
//   3. no response of the page's, the document or any request it makes, is a 5xx;
//   4. nothing is written to the console as an error, and no script throws.
// Behaviour only: no screenshot is taken or compared.

import { expect, type Locator, type Page } from "@playwright/test";

/** One key element of a step: by its ARIA role (and, optionally, its accessible name), or by its label. */
export type Finder = { role: Parameters<Page["getByRole"]>[0]; name?: string } | { label: string };

/** One step of a walkthrough: open a path on the deployment, or follow a link or button on the page before it. */
export interface Step {
  name: string;
  go?: string;
  follow?: Finder;
  find: Finder[];
}

/** What the page did wrong since the last step was checked. */
export class Watch {
  readonly serverErrors: string[] = [];
  readonly consoleErrors: string[] = [];

  constructor(page: Page) {
    page.on("response", (response) => {
      if (response.status() >= 500) this.serverErrors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    });
    page.on("console", (message) => {
      if (message.type() === "error") this.consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => {
      this.consoleErrors.push(`uncaught: ${error.message}`);
    });
  }

  /** Throws naming every 5xx and console error since the last call, then starts afresh. */
  assertClean(step: string): void {
    const said = [
      ...this.serverErrors.map((line) => `5xx: ${line}`),
      ...this.consoleErrors.map((line) => `console error: ${line}`),
    ];
    this.serverErrors.length = 0;
    this.consoleErrors.length = 0;
    if (said.length) throw new Error(`Step "${step}": ${said.join("; ")}`);
  }
}

/** `{case}` and the like in a finder's words, from the pack's own data. */
const fill = (text: string, vars: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => vars[key] ?? whole);

export function locate(page: Page, finder: Finder, vars: Record<string, string> = {}): Locator {
  if ("label" in finder) return page.getByLabel(fill(finder.label, vars)).first();
  const name = finder.name === undefined ? undefined : fill(finder.name, vars);
  return page.getByRole(finder.role, name === undefined ? {} : { name, exact: true }).first();
}

/** One step, with all four checks. */
export async function runStep(page: Page, watch: Watch, step: Step, vars: Record<string, string> = {}): Promise<void> {
  if (step.go !== undefined) {
    const response = await page.goto(step.go);
    expect(response, `Step "${step.name}": ${step.go} gave no response`).not.toBeNull();
  } else if (step.follow !== undefined) {
    await locate(page, step.follow, vars).click();
  } else {
    throw new Error(`Step "${step.name}" neither opens a path (go) nor follows anything (follow)`);
  }
  await page.waitForLoadState("load");
  // A request a script makes after `load` (a fetch on start) is checked too: wait until the network is quiet, for up to ten
  // seconds; a page that keeps a connection open (the live graph's socket) goes on to the checks when that time is up.
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  for (const finder of step.find) {
    await expect(locate(page, finder, vars), `Step "${step.name}": ${JSON.stringify(finder)} not found`).toBeVisible();
  }
  watch.assertClean(step.name);
}

/** The owner's ruling R208 (9 December 2026): an action's page is ready within its budget, or the step fails, saying how long it
 * took. Timed from the action (a click, as a person does it) to the page's `ready` element being attached and its `load` event
 * fired (the sweep's B4: Map's element was drawn while its load did not fire for over two minutes). */
export async function withinBudget(label: string, budgetMs: number, act: () => Promise<void>, ready: Locator): Promise<number> {
  const started = Date.now();
  const left = (): number => Math.max(1, budgetMs - (Date.now() - started));
  await act();
  await expect(ready, `${label}: not ready within its budget of ${budgetMs} ms`).toBeAttached({ timeout: budgetMs });
  await ready
    .page()
    .waitForLoadState("load", { timeout: left() })
    .catch(() => {
      throw new Error(`${label}: its page did not finish loading within its budget of ${budgetMs} ms`);
    });
  const took = Date.now() - started;
  if (took > budgetMs) throw new Error(`${label}: took ${took} ms, over its budget of ${budgetMs} ms`);
  return took;
}
