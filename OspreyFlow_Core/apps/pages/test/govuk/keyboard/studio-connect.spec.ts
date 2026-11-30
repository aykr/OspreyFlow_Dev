// Connect on the GOV.UK tree by keyboard, with scripts on (slice IS5f1; `CLAUDE.md` rule 13; scenario CN13): every control of the
// form reached and working by keyboard alone (`../studioConnectWalk.ts`), on the GOV.UK service started by `../studioServer.ts`.
// `../scripts-off/studio-connect.spec.ts` is the same with scripts off.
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
test.describe("Connect on the GOV.UK tree by keyboard", () => {
  test("CN13: a draft's label, connector, file, marking and legal basis, then Create draft, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => createsADraftByKeyboard(page, base, conduit), connectPerson()));
  test("CN13: a unit added, then the draft saved, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => addsAUnitAndSavesByKeyboard(page, base, conduit), connectPerson()));
  test("CN13: a file chosen from the person's computer and uploaded, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => uploadsAFileByKeyboard(page, base, conduit), connectPerson()));
  test("CN21: Continue to Profile, the table read, and Back to Connect, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => readsTheProfileByKeyboard(page, base, conduit), connectPerson()));
  test("CN30: a key column typed and given a transform, saved, then the key cleared, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => setsAndClearsTheKeyByKeyboard(page, base, conduit), connectPerson()));
});
