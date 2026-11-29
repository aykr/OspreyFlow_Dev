// Deploy on the GOV.UK tree by keyboard, with scripts on (slice IS5e1; `CLAUDE.md` rule 13; scenario PB10): React's keyboard cases
// (`apps/workspace/keyboard/ingest-studio.spec.ts`) rebuilt for the page on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. `../scripts-off/studio-publish.spec.ts` is the same with scripts off.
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

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedDrafts(conduit);
      await step(page, base, conduit);
    },
    PUBLISH_PERSON,
  );

test.describe("Deploy on the GOV.UK tree by keyboard", () => {
  test("PB10: a draft is deployed as its version by keyboard, without running", async ({ page }) => walk(page, deployWithoutRunning));
  test("PB10: a draft is deployed and run at once by keyboard", async ({ page }) => walk(page, deployAndRunAtOnce));
  test("PB10: a deployed pipeline is run now by keyboard", async ({ page }) => walk(page, runNow));
});

// A deployed pipeline's schedule (slice IS5e2; scenario PB21): React's cases (`apps/workspace/keyboard/publish.spec.ts`) on the page.
const scheduleWalk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedSchedules(conduit);
      await step(page, base, conduit);
    },
    SCHEDULE_PERSON,
  );

test.describe("A deployed pipeline's schedule on the GOV.UK tree by keyboard", () => {
  test("PB21: a schedule is chosen, explained and saved by keyboard", async ({ page }) => scheduleWalk(page, chooseExplainAndSave));
  test("PB21: a schedule is paused and resumed by keyboard", async ({ page }) => scheduleWalk(page, pauseAndResume));
  test("PB21: a folder watch is set by keyboard", async ({ page }) => scheduleWalk(page, setAFolderWatch));
});

// Reopen for editing (slice IS5e3; scenario PB28): the first keyboard case for it, React having none.
test("PB28: a deployed pipeline is reopened for editing by keyboard", async ({ page }) => scheduleWalk(page, reopenForEditing));
