// Studio › Releases on the GOV.UK tree with scripts switched off (slice GS3; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant
// I4; scenario SO1 to SO3): the same tasks as `../keyboard/studio-releases.spec.ts`, done with the forms' own buttons, on the GOV.UK
// service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk"). The folder is sent as a form.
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
test.use({ javaScriptEnabled: false });

test.describe("Releases on the GOV.UK tree with scripts switched off", () => {
  test("SO1: a release is exported by keyboard with scripts off, and a file downloaded", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => {
      await openReleases(page, base);
      await page.getByLabel("Release version").focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("2");
      await press(page.getByRole("button", { name: "Export", exact: true }));
      await expect(page.getByText(/The release has 3 files\./)).toBeVisible();
      expect(conduit.calls.find((c) => c.path === `/v1/datasets/${DATASET}/release`)?.query.get("version")).toBe("2");
      const download = page.waitForEvent("download");
      await press(page.getByRole("link", { name: "model.yaml" }));
      await savedAs(await download, "model.yaml", EXPORT_FILES["model.yaml"]);
    });
  });

  test("SO2: a release folder is read, checked and imported with scripts off, by the forms' own buttons", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => {
      await openReleases(page, base);
      const input = page.getByLabel("The release's folder");
      await input.setInputFiles(releaseFolder());
      const held = await input.evaluate((el) => Array.from((el as HTMLInputElement).files ?? []).map((f) => f.webkitRelativePath).sort());
      expect(held).toEqual(["bundle/pipelines/visits.yaml", "bundle/release.yaml"]);
      await press(page.getByRole("button", { name: "Read the folder" }));
      await expect(page.getByText("Read 2 files from the folder.")).toBeVisible();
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

  test("SO3: an importer's own draft is replaced only once confirmed, with scripts off: Tab and Space, then the button", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        await openReleases(page, base);
        await page.getByLabel("The release's folder").setInputFiles(releaseFolder());
        await press(page.getByRole("button", { name: "Read the folder" }));
        await expect(page.getByText("Read 2 files from the folder.")).toBeVisible();
        await press(page.getByRole("button", { name: "Check the release" }));
        await expect(page.getByText(/your own in-progress draft/)).toBeVisible();
        await expect(page.getByRole("button", { name: "Import as drafts" })).toBeDisabled();
        const confirm = page.getByRole("checkbox", { name: "Replace my draft of the domain model" });
        await tabTo(page, confirm);
        await page.keyboard.press("Space");
        await expect(confirm).toBeChecked();
        await tabTo(page, page.getByRole("button", { name: "Check again, replacing my draft" }));
        await page.keyboard.press("Enter");
        await expect(page.getByText("Would write Wing phone calls as the draft, in place of the one open now.")).toBeVisible();
        await press(page.getByRole("button", { name: "Import as drafts" }));
        await expect(page.getByText(DRAFTS)).toBeVisible();
        expect(conduit.written[0]?.replace).toBe("3");
      },
      { ownDraft: 3 },
    );
  });
});
