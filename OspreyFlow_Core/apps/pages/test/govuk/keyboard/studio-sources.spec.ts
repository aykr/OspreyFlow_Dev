// The Studio's Sources on the GOV.UK tree by keyboard, with scripts on (slices IS5b1 and IS5b2; `CLAUDE.md` rule 13; scenario SN9 and
// SN21): React's keyboard cases (`apps/workspace/keyboard/ingest-studio.spec.ts`) rebuilt for the pages on the GOV.UK service,
// OSPREY_PAGES_TREE: "govuk", started by `../studioServer.ts`. Each task is done by keyboard alone (`../studioSourcesWalk.ts`).
// `../scripts-off/studio-sources.spec.ts` is the same with scripts off.
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import {
  SOURCES_PERSON,
  declaresTheDefaultMarking,
  editsTheGovernance,
  governancePerson,
  opensSourcesByKeyboard,
  pausesWithWhyAndResumes,
  readsAgain,
  registerPerson,
  registersAFileSource,
  registersThroughAConnection,
  reprofilesAndOpensInAPipeline,
  sourcePagePerson,
} from "../studioSourcesWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the Studio's Sources on the GOV.UK tree by keyboard", () => {
  test("SN9: the Sources tab is reached from the frame and opened by keyboard, and the table follows the places", async ({ page }) =>
    withStudio(assets, (base) => opensSourcesByKeyboard(page, base), SOURCES_PERSON));
  test("SN21: a source is opened from the list, re-profiled and opened in a pipeline by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => reprofilesAndOpensInAPipeline(page, base, conduit), sourcePagePerson()));
  test("SN21: a source's refresh is paused with why and resumed, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => pausesWithWhyAndResumes(page, base, conduit), sourcePagePerson()));
  test("SN21: a connection's source is read again by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => readsAgain(page, base, conduit), sourcePagePerson()));
});

// A source's governance and default marking (slice IS5b3; scenario SN31): React's two cases (`apps/workspace/keyboard/ingest-studio.spec.ts`).
test.describe("A source's governance and default marking on the GOV.UK tree by keyboard", () => {
  test("SN31: a source's governance is edited by keyboard, and says which pipelines need attention", async ({ page }) =>
    withStudio(assets, (base, conduit) => editsTheGovernance(page, base, conduit), governancePerson()));
  test("SN31: a source's default marking is declared by keyboard, and says who declared it", async ({ page }) =>
    withStudio(assets, (base, conduit) => declaresTheDefaultMarking(page, base, conduit), governancePerson()));
});

// Registering a source (slice IS5b4; scenario SN44): React's register case and its six connector cases
// (`apps/workspace/keyboard/ingest-studio.spec.ts`, `sources-connectors.spec.ts`), every step by Tab, Space on a radio and Enter.
test.describe("Registering a source on the GOV.UK tree by keyboard", () => {
  test("SN44: a source is registered through every step, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersAFileSource(page, base, conduit), registerPerson()));
  test("SN44: a source is registered through sql by its read, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "sql"), registerPerson()));
  test("SN44: a source is registered through api by its read, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "api"), registerPerson()));
  test("SN44: a source is registered through json by its read, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "json"), registerPerson()));
  test("SN44: a source is registered through s3 by its read, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "s3"), registerPerson()));
  test("SN44: a source is registered through athena-table by its read, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "athena-table"), registerPerson()));
  test("SN44: a source is registered through athena-named by its read, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "athena-named"), registerPerson()));
});
