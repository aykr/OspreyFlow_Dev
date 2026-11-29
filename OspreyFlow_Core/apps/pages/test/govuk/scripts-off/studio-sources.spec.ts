// The Studio's Sources on the GOV.UK tree with scripts switched off (slices IS5b1 and IS5b2; `CLAUDE.md` rule 13; ADR-152 decision 6
// and invariant I4; scenario SN10 and SN22): every walk of `../keyboard/studio-sources.spec.ts`, each action a GET or a POST of the
// page's own form, on the GOV.UK service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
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
test.use({ javaScriptEnabled: false });

test.describe("the Studio's Sources on the GOV.UK tree with scripts switched off", () => {
  test("SN10: the page is the same with scripts off, opened from the frame's Sources tab", async ({ page }) =>
    withStudio(assets, (base) => opensSourcesByKeyboard(page, base), SOURCES_PERSON));
  test("SN22: a source is re-profiled and opened in a pipeline with scripts off", async ({ page }) =>
    withStudio(assets, (base, conduit) => reprofilesAndOpensInAPipeline(page, base, conduit), sourcePagePerson()));
  test("SN22: a source's refresh is paused and resumed by posting the forms", async ({ page }) =>
    withStudio(assets, (base, conduit) => pausesWithWhyAndResumes(page, base, conduit), sourcePagePerson()));
  test("SN22: a connection's source is read again by posting the form", async ({ page }) =>
    withStudio(assets, (base, conduit) => readsAgain(page, base, conduit), sourcePagePerson()));
});

// A source's governance and default marking (slice IS5b3; scenario SN32): React's two cases (`apps/workspace/keyboard/ingest-studio.spec.ts`).
test.describe("A source's governance and default marking on the GOV.UK tree by posting the form", () => {
  test("SN32: a source's governance is edited by posting the form, and says which pipelines need attention", async ({ page }) =>
    withStudio(assets, (base, conduit) => editsTheGovernance(page, base, conduit), governancePerson()));
  test("SN32: a source's default marking is declared by posting the form, and says who declared it", async ({ page }) =>
    withStudio(assets, (base, conduit) => declaresTheDefaultMarking(page, base, conduit), governancePerson()));
});

// Registering a source (slice IS5b4; scenario SN45): React's register case and its six connector cases
// (`apps/workspace/keyboard/ingest-studio.spec.ts`, `sources-connectors.spec.ts`), every step by Tab, Space on a radio and Enter.
test.describe("Registering a source on the GOV.UK tree with scripts switched off", () => {
  test("SN45: a source is registered through every step, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersAFileSource(page, base, conduit), registerPerson()));
  test("SN45: a source is registered through sql by its read, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "sql"), registerPerson()));
  test("SN45: a source is registered through api by its read, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "api"), registerPerson()));
  test("SN45: a source is registered through json by its read, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "json"), registerPerson()));
  test("SN45: a source is registered through s3 by its read, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "s3"), registerPerson()));
  test("SN45: a source is registered through athena-table by its read, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "athena-table"), registerPerson()));
  test("SN45: a source is registered through athena-named by its read, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => registersThroughAConnection(page, base, conduit, "athena-named"), registerPerson()));
});
