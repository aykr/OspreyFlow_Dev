// The Studio's Sources on the GOV.UK tree with scripts switched off (slices IS5b1 and IS5b2; `CLAUDE.md` rule 13; ADR-152 decision 6
// and invariant I4; scenario SN10 and SN22): every walk of `../keyboard/studio-sources.spec.ts`, each action a GET or a POST of the
// page's own form, on the GOV.UK service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { SOURCES_PERSON, opensSourcesByKeyboard, pausesWithWhyAndResumes, readsAgain, reprofilesAndOpensInAPipeline, sourcePagePerson } from "../studioSourcesWalk.js";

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
