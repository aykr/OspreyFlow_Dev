/**
 * What the GOV.UK tree's Deploy walks share (slice IS5e1; scenario PB10 and PB11): the person (one case, a draft at v3 and a deployed
 * pipeline), the drafts seeded on the fake, and React's keyboard cases (`apps/workspace/keyboard/ingest-studio.spec.ts`: "a draft is
 * deployed as its version by keyboard, without running", "a draft is deployed and run at once by keyboard", and its Run now) rebuilt
 * for the page, on the GOV.UK service of `studioServer.ts`. No mouse: every step is a key.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { draft, seedPublish } from "./publishConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";

export const PATH = `/studio/publish?dataset=${DATASET}`;

export const PUBLISH_PERSON: Partial<Person> = {
  cases: [caseRow({ domains: [] })],
  proposals: [],
  pipelines: [
    { recipe_id: "r1", version: 3, status: "draft", label: "Calls into events", dataset_id: DATASET },
    { recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET },
  ],
};

export function seedDrafts(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) {
    seedPublish(person, { drafts: [draft(), draft({ recipe_id: "r2", label: "Subscribers", version: 2, status: "published", git_path: "recipes/r2/v2.yaml" })] });
  }
}

async function tabTo(page: Page, name: string): Promise<void> {
  let seen = "";
  for (let i = 0; i < 60 && seen !== name; i += 1) {
    await page.keyboard.press("Tab");
    seen = await focusedName(page);
  }
  expect(seen).toBe(name);
}

const banner = (page: Page) => page.locator("main .govuk-notification-banner__content");
const writes = (conduit: FakeConduit, kind: string) => conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith(`/${kind}`));

/** From the pipelines, the draft opened by keyboard and deployed as v3; nothing is run. */
export async function deployWithoutRunning(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "a: Calls into events — draft (v3)");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${PATH}&pipeline=r1`);
  await tabTo(page, "button: Deploy as v3");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText("Deployed as v3.");
  expect(writes(conduit, "publish")).toHaveLength(1);
  expect(writes(conduit, "run")).toEqual([]);
}

/** The draft deployed and run at once by keyboard: the publish, then the run, and one banner naming both. */
export async function deployAndRunAtOnce(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}&pipeline=r1`);
  await tabTo(page, "button: Deploy and run now");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toContainText("Deployed as v3, then run.");
  await expect(banner(page)).toContainText("Rows read: 120");
  expect(conduit.calls.filter((c) => c.method === "POST").map((c) => c.path.split("/").pop())).toEqual(["publish", "run"]);
}

/** A deployed pipeline run now by keyboard, and its outcome in words. */
export async function runNow(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}&pipeline=r2`);
  await tabTo(page, "button: Run now");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toContainText("Ran: load load-7.");
  expect(writes(conduit, "run").map((c) => c.body)).toEqual([JSON.stringify({ source_location: null })]);
}
