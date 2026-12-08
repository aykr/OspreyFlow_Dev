// The GOV.UK tree's reader page with scripts switched off (slice GG3b; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario DR16): the same pages, the same stops in the same order, a picture still loaded, and each link still does what it says,
// because the page needs no script. `../keyboard/document.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { PNG } from "../documentConduit.js";
import { ADD_TAB_ORDER, CASE_ID, DOCUMENT_TAB_ORDER, PHOTO_TAB_ORDER, markByKeyboard, findingsByKeyboard, scanByKeyboard, placeByKeyboard, showByKeyboard, dismissByKeyboard, FILM_TAB_ORDER, KEPT_TAB_ORDER, namedTabOrder, openDocument, tabOrderPastControls, withDocuments } from "../documentServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the reader page with scripts switched off", () => {
  test("DO1: each kind of document is complete and its stops come in the same order", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await openDocument(page, base, "k-note");
      await expect(page.locator("mark")).toHaveText(["Ada Quill", "Harbour Board"]);
      await expect(page.getByRole("table", { name: "Words marked in the document's text" }).getByRole("row")).toHaveCount(3);
      expect(await tabOrder(page)).toEqual(DOCUMENT_TAB_ORDER);
      await openDocument(page, base, "k-photo");
      await expect.poll(() => page.getByRole("img", { name: "A picture from the document" }).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
      expect(await tabOrder(page)).toEqual(PHOTO_TAB_ORDER);
      await openDocument(page, base, "k-film");
      expect(await tabOrderPastControls(page)).toEqual(FILM_TAB_ORDER);
    });
  });

  test("DO2: the way back to the case and the way Home work by Enter with no script", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await openDocument(page, base, "k-note");
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=${CASE_ID}$`));
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
      await page.goBack();
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });

  test("DO3: the file's link is in its place and opens the file by Enter with no script", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await openDocument(page, base, "k-kept");
      expect(await tabOrder(page)).toEqual(KEPT_TAB_ORDER);
      await page.getByRole("link", { name: "Open the document's file" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/v1/investigations/${CASE_ID}/documents/k-kept/file$`));
      await expect(page.locator("body")).toHaveText("A kept note, from the file.");
    });
  });

  test("DO4: the case page's Add a file opens the form; its stops come in order; a marking, a legal basis and a file by keyboard, and Enter adds it", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/cases?case=${CASE_ID}`);
      await page.getByRole("link", { name: "Add a file" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/document\\?case=${CASE_ID}&add=1$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add a file to the case");
      expect(await namedTabOrder(page)).toEqual(ADD_TAB_ORDER);
      // The marking by Space, the legal basis by typing, the file chosen (a browser's own chooser, given its file), then Enter on Add the file.
      await page.locator("#marking").focus();
      await page.keyboard.press("Space");
      await expect(page.locator("#marking")).toBeChecked();
      await page.locator("#legal-basis").focus();
      await page.keyboard.type("Synthetic: a made-up power, for this test alone");
      await page.locator("#file-to-add").setInputFiles({ name: "gate-photo.png", mimeType: "image/png", buffer: PNG });
      await page.getByRole("button", { name: "Add the file" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/document\\?case=${CASE_ID}&document=content`));
      await expect(page.getByRole("status")).toHaveText("The file was added to the case.");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("gate-photo.png");
      await expect.poll(() => page.getByRole("img", { name: "A picture from the document" }).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
    });
  });
  test("DO9 (DR48, DR62): words marked as a suggestion, and a document's findings scanned, placed on the board, shown on it and dismissed, by keyboard alone with scripts off", async ({ page }) => {
    await withDocuments(assets, (base) => markByKeyboard(page, base));
    await withDocuments(assets, (base) => findingsByKeyboard(page, base));
  });

  test("DO10 (DR52, DR62): Place on the board by keyboard alone with scripts off: the board, the marking and each part of the grading chosen by Space, Enter places it", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await scanByKeyboard(page, base);
      await placeByKeyboard(page);
    });
  });

  test("DO11 (DR52, DR62): Show on the board by keyboard alone with scripts off: Enter on the link opens the board the finding was placed on", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await scanByKeyboard(page, base);
      await placeByKeyboard(page);
      await showByKeyboard(page, base);
    });
  });

  test("DO12 (DR55, DR62): Dismiss by keyboard alone with scripts off: the reason typed, Enter dismisses it, saying who and why", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await scanByKeyboard(page, base);
      await dismissByKeyboard(page);
    });
  });
});
