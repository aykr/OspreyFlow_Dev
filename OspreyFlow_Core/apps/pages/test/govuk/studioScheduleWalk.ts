/**
 * What the GOV.UK tree's schedule walks share (slice IS5e2; scenario PB21 and PB22): the person (one case, the right to schedule and to
 * deploy), a deployed pipeline with nothing scheduled and one with a schedule, seeded on the fake, and React's keyboard cases
 * (`apps/workspace/keyboard/publish.spec.ts`: "a schedule is chosen, explained and saved by keyboard", "a schedule is paused and resumed
 * by keyboard", "a folder watch is set by keyboard"; `ingest-studio.spec.ts`: a paused watch resumed) rebuilt for the page, on the
 * GOV.UK service of `studioServer.ts`. No mouse: every step is a key. A radio is moved with the arrow keys, as a browser's own radios
 * are, and Continue redraws the form for it, which is how the walk works with scripts off.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { draft, seedPublish } from "./publishConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";

const PATH = `/studio/publish?dataset=${DATASET}&pipeline=`;

export const SCHEDULE_PERSON: Partial<Person> = {
  cases: [caseRow({ domains: [] })],
  proposals: [],
  rights: [...ALL_RIGHTS, "schedule_pipelines"],
  pipelines: [
    { recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET },
    { recipe_id: "r-sched", version: 4, status: "published", label: "Scheduled calls", dataset_id: DATASET },
  ],
};

export function seedSchedules(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) {
    seedPublish(person, {
      drafts: [
        draft({ recipe_id: "r2", label: "Subscribers", version: 2, status: "published", git_path: "recipes/r2/v2.yaml" }),
        draft({ recipe_id: "r-sched", label: "Scheduled calls", version: 4, status: "published", schedule_cron: "0 6 * * *", schedule_timezone: "Europe/London" }),
      ],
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

const banner = (page: Page) => page.locator("main .govuk-notification-banner__content");
const patches = (conduit: FakeConduit) => conduit.calls.filter((c) => c.method === "PATCH").map((c) => JSON.parse(c.body) as unknown);

/** Every weekday chosen by the arrow keys, Continue for its time, the time typed, Preview, then Update schedule. */
export async function chooseExplainAndSave(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}r2`);
  await tabTo(page, "input: Not scheduled — run by hand");
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowDown");
  await expect(page.locator("#schedule-kind-weekdays")).toBeChecked();
  await tabTo(page, "button: Continue");
  await page.keyboard.press("Enter");
  await expect(page.locator("#schedule-time")).toHaveValue("06:00");
  await tabTo(page, "input: At");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("07:30");
  await tabTo(page, "button: Preview");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Schedule preview" })).toContainText("Runs every weekday at 07:30 (Europe/London).");
  expect(patches(conduit)).toEqual([]);
  await tabTo(page, "button: Update schedule");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText(/Schedule updated\.\s*Runs every weekday at 07:30 \(Europe\/London\)\./);
  expect(patches(conduit)).toEqual([{ schedule_cron: "30 7 * * 1-5", schedule_watch: null, schedule_timezone: "Europe/London" }]);
}

/** A schedule paused, then resumed, each by Enter on its button. */
export async function pauseAndResume(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}r-sched`);
  await tabTo(page, "button: Pause schedule");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText("Schedule paused.");
  await expect(page.getByText(/^Paused — paused by /)).toBeVisible();
  await tabTo(page, "button: Resume schedule");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveText("Schedule resumed.");
  expect(conduit.calls.filter((c) => c.method === "POST" && /\/schedule\/(pause|resume)$/.test(c.path)).map((c) => [c.path.split("/").pop(), c.body])).toEqual([
    ["pause", ""],
    ["resume", ""],
  ]);
}

/** The file pattern typed, then Update schedule: the watch is sent and said. */
export async function setAFolderWatch(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}r2`);
  await tabTo(page, "input: Run when a file arrives — filename pattern");
  await page.keyboard.type("*.csv");
  await tabTo(page, "button: Update schedule");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toContainText(`Runs when a file matching *.csv arrives in the ${DATASET} folder.`);
  expect(patches(conduit)).toEqual([{ schedule_cron: null, schedule_watch: "*.csv", schedule_timezone: null }]);
}

/** A deployed pipeline reopened for editing by Enter on its button (slice IS5e3; PB28, PB29: React has no keyboard case for it). */
export async function reopenForEditing(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}r2`);
  await tabTo(page, "button: Reopen for editing");
  await page.keyboard.press("Enter");
  await expect(banner(page)).toContainText(/v3 is open for editing\.\s*v2 is no longer deployed/);
  await expect(page.getByRole("button", { name: "Deploy as v3" })).toBeVisible();
  expect(conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/versions")).map((c) => c.body)).toEqual([""]);
}
