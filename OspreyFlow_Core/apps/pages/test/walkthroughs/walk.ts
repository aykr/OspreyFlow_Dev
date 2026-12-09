// One pack's walkthrough on a deployment seeded with it (owner ruling R200): each step of `steps/<pack>.json` in order, every one under
// the four checks (`checks.ts`), signed in as the demo account the CI job names (`sign-in.setup.ts`, by `signIn` here). The steps are
// data, so a pack's list is replaced without touching a spec. The deployment, the account and its password come from the job's
// environment; with any of them missing the sign-in fails, and with it every walkthrough, never skipping (a skip is not a run).

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { runStep, type Step } from "./checks.js";
import { expect, test } from "./fixtures.js";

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
  const origin = new URL(required("OSPREY_WALK_ORIGIN")).origin;
  const user = required("OSPREY_WALK_USER");
  const password = required("OSPREY_WALK_PASSWORD");
  await page.goto("/session/sign-in");
  await page.locator("#username").fill(user);
  await page.locator("#password").fill(password);
  await page.locator("#kc-login").click();
  await page.waitForURL((url) => url.origin === origin && !url.pathname.startsWith("/session/"));
  expect(new URL(page.url()).origin).toBe(origin);
}

/** The pack's steps file, walked as one test, each step its own `test.step`. */
export function walkPack(pack: string): void {
  const { case: caseName, steps } = readSteps(pack);
  test(`${pack}: every step loads, finds its elements, with no 5xx and no console error`, async ({ page, watch }) => {
    for (const step of steps) {
      await test.step(step.name, () => runStep(page, watch, step, { case: caseName }));
    }
  });
}
