// The GOV.UK tree's reader page by keyboard alone, with scripts on (slice GG3b; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario DR16). The page is read-only and its only actions are links and a film's own controls, so the cases that prove it are the
// tab order through each kind of document (every stop a native one, in the page's own order, the skip link first, the text, its marks
// and the table with no stop of their own) and that each link does what it says when activated by Enter: the way back opens the case,
// Home is Home. No `page.mouse`, no `.click()`. A picture is seen to load through the page service's own `/v1` forwarder, under the
// page's content security policy, with no violation. The service is started in the case for the `govuk` tree against fixture Conduits
// that refuse what the real routes refuse.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { READER_ACTIONS } from "@ospreyflow/glass-shared";
import { NOT_YET_OFFERED } from "./pageRegistries.js";
import { PNG } from "../documentConduit.js";
import { ADD_TAB_ORDER, CASE_ID, DOCUMENT_TAB_ORDER, PHOTO_TAB_ORDER, markByKeyboard, findingsByKeyboard, scanByKeyboard, placeByKeyboard, showByKeyboard, dismissByKeyboard, FILM_TAB_ORDER, KEPT_TAB_ORDER, namedTabOrder, openDocument, tabOrderPastControls, withDocuments } from "../documentServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the reader page with scripts", () => {
  test("DK1: Tab reaches the skip link, the sign-out and the ways back, in the page's order; the text, its marks and the table add no stop", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await openDocument(page, base, "k-note");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Night berth note");
      await expect(page.locator("mark")).toHaveText(["Ada Quill", "Harbour Board"]);
      const table = page.getByRole("table", { name: "Words marked in the document's text" });
      await expect(table.getByRole("columnheader")).toHaveText(["Words", "Type", "How it was marked"]);
      await expect(table.getByRole("rowheader")).toHaveText(["Ada Quill", "Harbour Board"]);
      await expect(table.getByRole("row").nth(2)).toContainText("Proposed by a model, not yet confirmed");
      expect(await tabOrder(page)).toEqual(DOCUMENT_TAB_ORDER);
    });
  });

  test("DK2: a picture loads through the forwarder under the page's policy, with no violation, and adds no stop", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused to load/i.test(message.text())) violations.push(message.text());
    });
    await withDocuments(assets, async (base) => {
      await openDocument(page, base, "k-photo");
      const picture = page.getByRole("img", { name: "A picture from the document “Gate photograph”", exact: true });
      await expect(picture).toHaveAttribute("src", `/v1/investigations/${CASE_ID}/documents/k-photo/file`);
      await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
      expect(await tabOrder(page)).toEqual(PHOTO_TAB_ORDER);
      expect(violations).toEqual([]);
    });
  });

  test("DK3: a film's own controls are a stop in their place; Enter on the way back opens the case, and Home is Home", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await openDocument(page, base, "k-film");
      await expect(page.locator("video[controls]")).toHaveAttribute("aria-label", "A film from the document");
      expect(await tabOrderPastControls(page)).toEqual(FILM_TAB_ORDER);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=${CASE_ID}$`));
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });

  test("DK4: a file of another kind is a link in its place, and Enter on it opens the file through the forwarder", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await openDocument(page, base, "k-kept");
      expect(await tabOrder(page)).toEqual(KEPT_TAB_ORDER);
      await page.getByRole("link", { name: "Open the document's file" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/v1/investigations/${CASE_ID}/documents/k-kept/file$`));
      await expect(page.locator("body")).toHaveText("A kept note, from the file.");
    });
  });

  test("DK5: the case page's Add a file opens the form; its stops come in order; a marking, a legal basis and a file by keyboard, and Enter adds it", async ({ page }) => {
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
      await expect.poll(() => page.getByRole("img", { name: "A picture from the document “gate-photo.png”", exact: true }).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
    });
  });
  test("DK9 (DR48, DR62): words marked as a suggestion, and a document's findings scanned, placed on the board, shown on it and dismissed, by keyboard alone with scripts on", async ({ page }) => {
    await withDocuments(assets, (base) => markByKeyboard(page, base));
    // The reader's registry (I7a): this action is proved here, end to end; the registry's others wait in `pageRegistries.ts`.
    registerCovered("READER_ACTIONS", "mark-an-entity-in-the-reader-by-keyboard");
    // A document's findings (slice GG3f2; FC10): the scan, the model's read, one placed on the board and shown there, another dismissed.
    // Accept and Accept all are closed (R94): `accept-all-pending-in-the-reader-by-keyboard` is no action of this page, and waits in
    // `pageRegistries.ts`'s table; the extract and the dismissal (the registry's "reject") are proved here.
    await withDocuments(assets, (base) => findingsByKeyboard(page, base));
    registerCovered("READER_ACTIONS", "extract-and-accept-from-the-reader-by-keyboard");
    registerCovered("READER_ACTIONS", "ask-the-model-to-extract-in-the-reader-by-keyboard");
    registerCovered("READER_ACTIONS", "reject-a-finding-in-the-reader-by-keyboard");
    const waiting = new Set(NOT_YET_OFFERED.filter((row) => row.registry === "READER_ACTIONS").map((row) => row.id));
    assertAllCovered("READER_ACTIONS", READER_ACTIONS.filter((id) => !waiting.has(id)));
  });

  test("DK10 (DR52, DR62): Place on the board by keyboard alone with scripts on: the board, the marking and each part of the grading chosen by Space, Enter places it", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await scanByKeyboard(page, base);
      await placeByKeyboard(page);
    });
  });

  test("DK11 (DR52, DR62): Show on the board by keyboard alone with scripts on: Enter on the link opens the board the finding was placed on", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await scanByKeyboard(page, base);
      await placeByKeyboard(page);
      await showByKeyboard(page, base);
    });
  });

  test("DK12 (DR55, DR62): Dismiss by keyboard alone with scripts on: the reason typed, Enter dismisses it, saying who and why", async ({ page }) => {
    await withDocuments(assets, async (base) => {
      await scanByKeyboard(page, base);
      await dismissByKeyboard(page);
    });
  });
});
