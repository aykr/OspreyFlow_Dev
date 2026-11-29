// Connect on the GOV.UK tree with scripts switched off (slice IS5f1; `CLAUDE.md` rule 13; ADR-152 decision 6; scenario CN14): every
// walk of `../keyboard/studio-connect.spec.ts`, Add unit and the save each a POST of the page's own form, on the GOV.UK service started
// by `../studioServer.ts`.
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { addsAUnitAndSavesByKeyboard, connectPerson, createsADraftByKeyboard, readsTheProfileByKeyboard, setsAndClearsTheKeyByKeyboard, uploadsAFileByKeyboard } from "../studioConnectWalk.js";
import { withStudio } from "../studioServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });
test.describe("Connect on the GOV.UK tree with scripts switched off", () => {
  test("CN14: a draft's label, connector, file, marking and legal basis, then Create draft, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => createsADraftByKeyboard(page, base, conduit), connectPerson()));
  test("CN14: a unit added, then the draft saved, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => addsAUnitAndSavesByKeyboard(page, base, conduit), connectPerson()));
  test("CN14: a file chosen from the person's computer and uploaded, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => uploadsAFileByKeyboard(page, base, conduit), connectPerson()));
  test("CN22: Continue to Profile, the table read, and Back to Connect, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => readsTheProfileByKeyboard(page, base, conduit), connectPerson()));
  test("CN31: a key column typed and given a transform, saved, then the key cleared, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => setsAndClearsTheKeyByKeyboard(page, base, conduit), connectPerson()));
});
