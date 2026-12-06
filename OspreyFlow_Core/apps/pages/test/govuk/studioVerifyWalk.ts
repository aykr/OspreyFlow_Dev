/**
 * What the GOV.UK tree's Test walks share (slice IS5g1; scenario VF10 and VF11): the person (one case, the right to verify), a draft and
 * its report seeded on the fake, and React's keyboard cases (`apps/workspace/keyboard/ingest-studio.spec.ts`: "the whole pipeline is
 * tested in the drawer by keyboard, beside the pipeline"; `checks-on-load.spec.ts`: "Verify's would-be alerts are read beside the
 * rejections, by keyboard") rebuilt for the page, on the GOV.UK service of `studioServer.ts`. No mouse: every step is a key.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { draft, seedPublish } from "./publishConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";
import { seedVerify, verifyReport } from "./verifyConduit.js";

export const VERIFY_PERSON: Partial<Person> = {
  cases: [caseRow({ domains: [] })],
  proposals: [],
  rights: [...ALL_RIGHTS, "verify_pipelines"],
  pipelines: [{ recipe_id: "r1", version: 3, status: "draft", label: "Calls into events", dataset_id: DATASET }],
};

export function seedTest(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) {
    seedPublish(person, { drafts: [draft({ verified_at: null })] });
    seedVerify(person, {
      reports: {
        r1: verifyReport({
          rejections: [{ reason: "a date it could not read", count: 3, samples: [{ row_index: 8, sample: "31/02/2026" }] }],
          checks_judged: 1,
          would_raise: [{ rule_id: "u1", rule_name: "Repeated caller", severity: "medium", on_hit: "alert", entity_id: "x1", entity_type: "Person", entity_name: "A caller" }],
        }),
      },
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

/** From Deploy's draft, Test this pipeline followed, then Run the test by Enter: the tables read. */
export async function runTheTest(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `/studio/publish?dataset=${DATASET}&pipeline=r1`);
  await tabTo(page, "a: Test this pipeline");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}/studio/verify?dataset=${DATASET}&pipeline=r1`);
  await tabTo(page, "button: Run the test");
  await page.keyboard.press("Enter");
  await expect(page.getByText("120 row(s) read — the whole source. · 4 deduplicated")).toBeVisible();
  await expect(page.getByRole("table", { name: "Entities" })).toContainText("Person");
  await expect(page.getByRole("table", { name: "Edges" })).toContainText("DROVE");
  expect(conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/r1/verify"))).toHaveLength(1);
}

/** The would-be alerts read beside the rejections, after Run the test. */
export async function readTheWouldBeAlerts(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `/studio/verify?dataset=${DATASET}&pipeline=r1`);
  await tabTo(page, "button: Run the test");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: "Rejected rows, by cause" })).toContainText("a date it could not read");
  await expect(page.locator(".studio-would-raise")).toContainText("Repeated caller · medium severity · A caller (Person) would load with an alert");
  expect(conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/verify"))).toHaveLength(1);
}
