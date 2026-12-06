// Studio › Releases on the GOV.UK tree by keyboard, with scripts on (slice GS3; `CLAUDE.md` rule 13; ADR-152 decision 12; scenario
// SK1 to SK4): the Default tree's walk (`apps/pages/keyboard/studio-releases.spec.ts`) on the GOV.UK service, OSPREY_PAGES_TREE: "govuk",
// started by `../studioServer.ts`. No `.click()`: a control is reached by Tab or focused and pressed. A folder is chosen in the
// system's picker, which the page cannot drive, so its files are set on the input as the picker sets them; every step after is the
// keyboard's. `../scripts-off/studio-releases.spec.ts` is the same with scripts off, where Enter on Read the folder and Switch dataset
// and on Check again does what the enhancement does here.
import { expect, test } from "@playwright/test";

import { EXPORT_FILES } from "../../support/fakeConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { DRAFTS, importCalls, openReleases, press, releaseFolder, savedAs, tabTo } from "../studioReleasesWalk.js";

const DATASET = "harbour-extract";
let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("Releases on the GOV.UK tree by keyboard", () => {
  test("SK1: a release is exported by keyboard, its files listed, and a file downloaded", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => {
      await openReleases(page, base);
      await page.getByLabel("Release version").focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("2");
      await press(page.getByRole("button", { name: "Export", exact: true }));
      await expect(page.getByText(/The release has 3 files\./)).toBeVisible();
      await expect(page.getByRole("table", { name: "The release's files" })).toBeVisible();
      expect(conduit.calls.find((c) => c.path === `/v1/datasets/${DATASET}/release`)?.query.get("version")).toBe("2");
      const download = page.waitForEvent("download");
      await press(page.getByRole("link", { name: "model.yaml" }));
      await savedAs(await download, "model.yaml", EXPORT_FILES["model.yaml"]);
    });
  });

  test("SK2: a release is checked, then imported as drafts, by keyboard", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => {
      await openReleases(page, base);
      // Chosen in the picker; the page reads it as soon as it is chosen (an enhancement), and the paths are the browser's.
      await page.getByLabel("The release's folder").setInputFiles(releaseFolder());
      await expect(page.getByText("Read 2 files from the folder.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Import as drafts" })).toBeDisabled();
      await press(page.getByRole("button", { name: "Check the release" }));
      await expect(page.getByText("Would write Wing phone calls as a new draft.")).toBeVisible();
      await press(page.getByRole("button", { name: "Import as drafts" }));
      await expect(page.getByText(DRAFTS)).toBeVisible();
      const imports = importCalls(conduit);
      expect(imports.map((c) => c.query.get("dry_run"))).toEqual(["true", "false"]);
      const files = (JSON.parse(imports[0]?.body ?? "{}") as { files: Record<string, string> }).files;
      expect(Object.keys(files).sort()).toEqual(["pipelines/visits.yaml", "release.yaml"]);
    });
  });

  test("SK3: an importer's own draft is replaced only once confirmed, by keyboard", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        await openReleases(page, base);
        await page.getByLabel("The release's folder").setInputFiles(releaseFolder());
        await expect(page.getByText("Read 2 files from the folder.")).toBeVisible();
        await press(page.getByRole("button", { name: "Check the release" }));
        await expect(page.getByText(/your own in-progress draft/)).toBeVisible();
        await expect(page.getByRole("button", { name: "Import as drafts" })).toBeDisabled();
        const confirm = page.getByRole("checkbox", { name: "Replace my draft of the domain model" });
        await tabTo(page, confirm);
        await page.keyboard.press("Space");
        await expect(page.getByText("Would write Wing phone calls as the draft, in place of the one open now.")).toBeVisible();
        await expect(page.getByRole("checkbox", { name: "Replace my draft of the domain model" })).toBeChecked();
        await press(page.getByRole("button", { name: "Import as drafts" }));
        await expect(page.getByText(DRAFTS)).toBeVisible();
        expect(conduit.written[0]?.replace).toBe("3");
      },
      { ownDraft: 3 },
    );
  });

  test("SK4: the help opens by keyboard and what was typed in the export form is still there", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openReleases(page, base);
      const name = page.getByLabel("Release name");
      await name.focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("typed-before-help");
      const help = page.locator("#studio-help > summary");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await tabTo(page, help);
      await page.keyboard.press("Enter");
      await expect(page.locator("#studio-help")).toHaveAttribute("open", "");
      await expect(page.locator("#studio-help").getByText("data_engineer")).toBeVisible();
      await expect(name).toHaveValue("typed-before-help");
      expect(page.url()).toContain("/studio/releases");
    });
  });

  test("the Releases tab is the GOV.UK page, marked, and the reminder goes to the proposed link types' page (slice IS2d)", async ({ page }) => {
    await withStudio(assets, async (base) => {
      await openReleases(page, base);
      await expect(page.getByRole("navigation", { name: "Load data's pages" }).locator('[aria-current="page"]')).toHaveText("Releases");
      const reminder = page.getByRole("link", { name: "2 proposed link types wait for you in Proposals and versions." });
      await tabTo(page, reminder);
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/studio/model/proposals?dataset=harbour-extract`);
      // A page of this tree: the workspace is asked nothing.
      expect(await page.evaluate(() => sessionStorage.getItem("osprey.needsYou.opening"))).toBeNull();
      expect(DATASET).toBe("harbour-extract");
    });
  });
});
