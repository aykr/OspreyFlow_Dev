// One pack's walkthrough on a deployment seeded with it (owner ruling R200): sign in as the demo account the CI job names, then each
// step of `steps/<pack>.json` in order, every one under the four checks (`checks.ts`). The steps are data, so the owner's sweep session
// replaces a pack's list without touching a spec. The deployment, the account and its password come from the job's environment; with
// any of them missing the case fails, never skips (a skip is not a run).

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { runStep, type Step, Watch } from "./checks.js";

export interface PackSteps {
  pack: string;
  /** The pack's case, as its seed names it (`scripts/demo_packs.py`): `{case}` in a step's words. */
  case: string;
  steps: Step[];
}

export function readSteps(pack: string): PackSteps {
  const read = JSON.parse(readFileSync(join(import.meta.dirname, "steps", `${pack}.json`), "utf8")) as PackSteps;
  if (read.pack !== pack || !read.case || !Array.isArray(read.steps) || read.steps.length === 0) {
    throw new Error(`steps/${pack}.json names another pack, no case or no steps`);
  }
  return read;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: the walkthroughs run against a seeded deployment the CI job names`);
  return value;
}

/** The deployment's own sign-in (`/session/sign-in`, then its Keycloak's form, then back), as the account the job names. */
export async function signIn(page: Page): Promise<void> {
  const origin = required("OSPREY_WALK_ORIGIN");
  await page.goto("/session/sign-in");
  await page.locator("#username").fill(required("OSPREY_WALK_USER"));
  await page.locator("#password").fill(required("OSPREY_WALK_PASSWORD"));
  await page.locator("#kc-login").click();
  await page.waitForURL((url) => url.origin === new URL(origin).origin && !url.pathname.startsWith("/session/"));
  expect(new URL(page.url()).origin).toBe(new URL(origin).origin);
}

export function walkPack(pack: string): void {
  const { case: caseName, steps } = readSteps(pack);
  test(`${pack}: every step loads, finds its elements, with no 5xx and no console error`, async ({ page }) => {
    await signIn(page);
    const watch = new Watch(page);
    for (const step of steps) {
      await test.step(step.name, () => runStep(page, watch, step, { case: caseName }));
    }
  });
}
