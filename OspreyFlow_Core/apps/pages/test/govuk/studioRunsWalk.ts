/**
 * What the GOV.UK tree's Runs walks share (slice IS5d1; scenario RN10 and RN11): the person (one case, a deployed pipeline whose run
 * yesterday held rows), the runs and the draft seeded on the fake, and React's keyboard cases (`apps/workspace/keyboard/
 * ingest-studio.spec.ts`: "a day's run report opens from its cell by keyboard", "a deployed pipeline is run from Runs by keyboard")
 * rebuilt for the page, on the GOV.UK service of `studioServer.ts`. No mouse: every step is a key. The service's clock is the real one,
 * so the runs are dated from today.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { draft, seedPublish } from "./publishConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";

export const PATH = `/studio/runs?dataset=${DATASET}`;

const yesterday = (): Date => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() - 1, 6, 0, 0));
const inWords = (when: Date): string =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(when).replace(",", "");

export function runsPerson(): Partial<Person> {
  return {
    cases: [caseRow({ domains: [] })],
    proposals: [],
    rights: [...ALL_RIGHTS, "schedule_pipelines"],
    pipelines: [{ recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET, schedule_cron: null, schedule_watch: null }],
    runs: {
      r2: [
        {
          run_id: "w1",
          trigger: "schedule",
          started_at: yesterday().toISOString(),
          outcome: "succeeded",
          run_as: "analyst-1",
          withheld: false,
          rows_read: 120,
          nodes_created: 40,
          nodes_referenced: 12,
          rows_rejected: 0,
          rows_held: 2,
        },
      ],
    },
  };
}

export function seedRunsDrafts(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) {
    seedPublish(person, { drafts: [draft({ recipe_id: "r2", label: "Subscribers", version: 2, status: "published", git_path: "recipes/r2/v2.yaml" })] });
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

/** Yesterday's cell, which held rows, opened by Enter: that day's runs, in words. */
export async function openADaysRuns(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  const day = inWords(yesterday());
  await tabTo(page, `a: Subscribers, ${day}: needs a person`);
  await page.keyboard.press("Enter");
  const report = page.locator(".studio-runs-day");
  await expect(report).toContainText(`Subscribers · ${day}`);
  await expect(report).toContainText("06:00 UTC — schedule, as analyst-1: Succeeded: 120 rows read, 40 created, 12 referenced, 0 rejected, 2 held");
  // The frame's reads only: one read of the pipeline's runs for each page drawn.
  expect(conduit.calls.filter((c) => c.path.endsWith("/r2/runs")).length).toBe(2);
}

/** A pipeline's Run now or schedule followed to the Deploy page, and run there. */
export async function runNowFromRuns(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, PATH);
  await tabTo(page, "a: Run now or schedule Subscribers (v2)");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}/studio/publish?dataset=${DATASET}&pipeline=r2`);
  await tabTo(page, "button: Run now");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toContainText("Ran: load load-7.");
  expect(conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/r2/run"))).toHaveLength(1);
}
