// Deploy on the GOV.UK tree with scripts switched off (slice IS5e1; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4; scenario
// PB11): every walk of `../keyboard/studio-publish.spec.ts`, each action made by posting the page's own form, on the GOV.UK service
// started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { PUBLISH_PERSON, deployAndRunAtOnce, deployWithoutRunning, runNow, seedDrafts } from "../studioPublishWalk.js";
import { SCHEDULE_PERSON, chooseExplainAndSave, pauseAndResume, reopenForEditing, seedSchedules, setAFolderWatch } from "../studioScheduleWalk.js";
import { withStudio } from "../studioServer.js";
import type { FakeConduit } from "../../support/fakeConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedDrafts(conduit);
      await step(page, base, conduit);
    },
    PUBLISH_PERSON,
  );

test.describe("Deploy on the GOV.UK tree with scripts switched off", () => {
  test("PB11: a draft is deployed by posting the form", async ({ page }) => walk(page, deployWithoutRunning));
  test("PB11: a draft is deployed and run at once by posting the form", async ({ page }) => walk(page, deployAndRunAtOnce));
  test("PB11: a deployed pipeline is run now by posting the form", async ({ page }) => walk(page, runNow));
});

// A deployed pipeline's schedule (slice IS5e2; scenario PB22): React's cases (`apps/workspace/keyboard/publish.spec.ts`) on the page.
const scheduleWalk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedSchedules(conduit);
      await step(page, base, conduit);
    },
    SCHEDULE_PERSON,
  );

test.describe("A deployed pipeline's schedule on the GOV.UK tree by posting the form", () => {
  test("PB22: a schedule is chosen, explained and saved by posting the form", async ({ page }) => scheduleWalk(page, chooseExplainAndSave));
  test("PB22: a schedule is paused and resumed by posting the form", async ({ page }) => scheduleWalk(page, pauseAndResume));
  test("PB22: a folder watch is set by posting the form", async ({ page }) => scheduleWalk(page, setAFolderWatch));
});

// Reopen for editing (slice IS5e3; scenario PB29): the first keyboard case for it, React having none.
test("PB29: a deployed pipeline is reopened for editing by posting the form", async ({ page }) => scheduleWalk(page, reopenForEditing));
