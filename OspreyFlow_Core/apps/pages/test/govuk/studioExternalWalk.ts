/**
 * What the GOV.UK tree's external-orchestration walks share (slice IS5d5; scenario XO11 and XO12): the person (one case, the rights to
 * schedule and deploy), two deployed pipelines seeded on the fake (one owned externally), and React's keyboard case
 * (`apps/workspace/keyboard/ingest-studio.spec.ts`: "a pipeline is handed to an orchestrator by keyboard, its quota and DAG read") rebuilt
 * for the page less its job file (the owner's O1, (a)), on the GOV.UK service of `studioServer.ts`. No mouse: every step is a key.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { seedQuotas } from "./externalConduit.js";
import { draft, seedPublish } from "./publishConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";

const PATH = `/studio/runs/external?dataset=${DATASET}&pipeline=`;

export const EXTERNAL_PERSON: Partial<Person> = {
  cases: [caseRow({ domains: [] })],
  proposals: [],
  rights: [...ALL_RIGHTS, "schedule_pipelines"],
  pipelines: [
    { recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET, schedule_cron: null, schedule_watch: null },
    { recipe_id: "r-ext", version: 1, status: "published", label: "Run elsewhere", dataset_id: DATASET, schedule_cron: null, schedule_watch: null },
  ],
};

export function seedOrchestration(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) {
    seedPublish(person, {
      drafts: [
        draft({ recipe_id: "r2", label: "Subscribers", version: 2, status: "published" }),
        draft({ recipe_id: "r-ext", label: "Run elsewhere", version: 1, status: "published", owned_externally_by: "orchestrator-test" }),
      ],
    });
    seedQuotas(person, { [DATASET]: { limit: 4, today: 1 } });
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

const writes = (conduit: FakeConduit) => conduit.calls.filter((c) => c.path.endsWith("/owned-externally") && c.method !== "GET").map((c) => [c.method, c.body]);

/** The quota read, the sign-in ID typed, then Mark owned externally by Enter. */
export async function markOwnedExternally(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}r2`);
  await expect(page.locator(".studio-quota")).toHaveText(/This dataset's quota is 4 runs a day; it is not used today\./);
  await tabTo(page, "input: The orchestrator's sign-in ID");
  await page.keyboard.type("orchestrator-test");
  await tabTo(page, "button: Mark owned externally");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toHaveText("Subscribers is owned externally: only orchestrator-test may trigger it, and each run acts as you.");
  expect(writes(conduit)).toEqual([["PUT", JSON.stringify({ client_id: "orchestrator-test" })]]);
}

/** A pipeline owned externally taken back by Enter on Take it back: one DELETE. */
export async function takeItBack(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `${PATH}r-ext`);
  await expect(page.getByText("Owned externally: only orchestrator-test may trigger it.")).toBeVisible();
  await tabTo(page, "button: Take it back");
  await page.keyboard.press("Enter");
  await expect(page.locator("main .govuk-notification-banner__content")).toHaveText("Run elsewhere is no longer owned externally.");
  expect(writes(conduit)).toEqual([["DELETE", ""]]);
}
