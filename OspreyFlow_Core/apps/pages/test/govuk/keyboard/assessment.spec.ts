// The GOV.UK tree's assessment page by keyboard alone, with scripts on and with scripts off (slice AE1; `CLAUDE.md` rule 13; ADR-152
// decision 6 and I4; scenario AS19). Each case proves an action end to end: the view the evidence is listed from is chosen by its
// button (a plain GET form, never a change of the select), and each of the three forms is completed and sent by the keyboard alone,
// ending at its banner. No `page.mouse`, no `.click()`, no script's focus on a field: Tab, Space, typing and Enter only. The service is
// started in the case for the `govuk` tree against a fixture that refuses what the real routes refuse and keeps what a form saves.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { ASSESSMENT_PATH, openAssessment, withAssessment } from "../assessmentServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Tab, from wherever the focus is, until the target holds it: by the keyboard alone. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

/** The walk every case takes: the view chosen by its button, then the three forms, each sent and ending at its banner. */
async function walk(page: Page, base: string): Promise<void> {
  await openAssessment(page, base);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Assessment");
  // The skip link first, to the main landmark.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  // The view (0.7.5 batch 3, slice A1: radios below seven views, REQ-006): Space chooses the first; its button sends the GET form.
  await tabTo(page, page.locator("#evidence-view"));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Use this view" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${ASSESSMENT_PATH}&view=v-orders`);
  await expect(page.getByText('Evidence is listed from the saved view "Orders this month".')).toBeVisible();

  // A judgement: its statement, the first band, the first item as supporting evidence.
  const statement = page.locator("#judgement-statement");
  await tabTo(page, statement);
  await page.keyboard.type("Northgate restocked depot 3 weekly");
  await tabTo(page, page.locator("#judgement-band"));
  await page.keyboard.press("Space");
  await expect(page.locator("#judgement-band")).toBeChecked();
  await tabTo(page, page.locator("#judgement-supporting"));
  await page.keyboard.press("Space");
  await expect(page.locator("#judgement-supporting")).toBeChecked();
  await tabTo(page, page.getByRole("button", { name: "Save the judgement" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The judgement is recorded.")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Northgate restocked depot 3 weekly" })).toBeVisible();

  // A gap: its question and one linked entity.
  await page.keyboard.press("Tab");
  await tabTo(page, page.locator("#gap-question"));
  await page.keyboard.type("Who audits the depot?");
  await tabTo(page, page.locator("#gap-entities"));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Save the gap" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The intelligence gap is recorded.")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Who audits the depot?" })).toBeVisible();

  // An assumption: its statement, what follows if it is false, and one linked judgement.
  await page.keyboard.press("Tab");
  await tabTo(page, page.locator("#assumption-statement"));
  await page.keyboard.type("Deliveries are logged the same day");
  await tabTo(page, page.locator("#assumption-if-false"));
  await page.keyboard.type("The depot's stock is overstated");
  await tabTo(page, page.locator("#assumption-judgements"));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Save the assumption" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The assumption is recorded.")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Deliveries are logged the same day" })).toBeVisible();
}

/** The export (slice AE2; AS32): the view chosen by its button, a kind chosen by Space, Enter on Export, and the file downloaded. */
async function exportByKeyboard(page: Page, base: string, kind: "A subgraph (JSON)" | "The assessment as a report (HTML)", ending: RegExp): Promise<void> {
  await openAssessment(page, base);
  await tabTo(page, page.locator("#evidence-view"));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Use this view" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}${ASSESSMENT_PATH}&view=v-orders`);
  const radio = page.getByRole("radio", { name: kind });
  await tabTo(page, page.locator("#export-kind"));
  if (kind !== "A subgraph (JSON)") await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(radio).toBeChecked();
  await tabTo(page, page.getByRole("button", { name: "Export", exact: true }));
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await download).suggestedFilename()).toMatch(ending);
  // The page stays as it was: the export is the file, not a page.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Assessment");
}

/** The override (AS32): the export blocked for the originator's sign-off, both fields typed, Enter on *Export with override*. */
async function overrideByKeyboard(page: Page, base: string): Promise<void> {
  await openAssessment(page, base);
  await tabTo(page, page.locator("#evidence-view"));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Use this view" }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.locator("#export-kind"));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Export", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("Order: Order 4471 — consult originator")).toBeVisible();
  await tabTo(page, page.locator("#export-justification"));
  await page.keyboard.type("The supplier's own audit needs it");
  await tabTo(page, page.locator("#export-reference"));
  await page.keyboard.type("REF-4471");
  await tabTo(page, page.getByRole("button", { name: "Export with override" }));
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await download).suggestedFilename()).toMatch(/^osprey-subgraph-c-supply-.*\.json$/);
}

test.describe("the assessment page with scripts", () => {
  test("AK1: the view chosen by its button, and a judgement, a gap and an assumption each recorded by keyboard alone", async ({ page }) => {
    await withAssessment(assets, (base) => walk(page, base));
  });

  test("AK2: a judgement sent with no supporting item: the error summary's link takes the keyboard to the field", async ({ page }) => {
    await withAssessment(assets, async (base) => {
      await openAssessment(page, base);
      await tabTo(page, page.locator("#judgement-statement"));
      await page.keyboard.type("A judgement with no evidence");
      await tabTo(page, page.getByRole("button", { name: "Save the judgement" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "There is a problem" })).toBeVisible();
      const link = page.getByRole("link", { name: "Choose at least one item of supporting evidence." });
      await tabTo(page, link);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#judgement-supporting$/);
      await expect(page.locator("#judgement-statement")).toHaveValue("A judgement with no evidence");
    });
  });

  test("AK4 (AS32): each kind exported by keyboard alone, ending in its download", async ({ page }) => {
    await withAssessment(assets, async (base) => {
      await exportByKeyboard(page, base, "A subgraph (JSON)", /^osprey-subgraph-c-supply-.*\.json$/);
      await exportByKeyboard(page, base, "The assessment as a report (HTML)", /^osprey-report-c-supply-.*\.html$/);
    });
  });

  test("AK5 (AS32): an export blocked for the originator's sign-off, sent with the override by keyboard alone", async ({ page }) => {
    await withAssessment(assets, (base) => overrideByKeyboard(page, base), { consult: ["n-order"] });
  });
});

test.describe("the assessment page with scripts off", () => {
  test.use({ javaScriptEnabled: false });

  test("AK3: with scripts off, the view chosen by its button, and each form recorded by keyboard alone", async ({ page }) => {
    await withAssessment(assets, (base) => walk(page, base));
  });

  test("AK6 (AS32): with scripts off, each kind exported by keyboard alone, and the override sent", async ({ page }) => {
    await withAssessment(assets, async (base) => {
      await exportByKeyboard(page, base, "A subgraph (JSON)", /^osprey-subgraph-c-supply-.*\.json$/);
      await exportByKeyboard(page, base, "The assessment as a report (HTML)", /^osprey-report-c-supply-.*\.html$/);
    });
    await withAssessment(assets, (base) => overrideByKeyboard(page, base), { consult: ["n-order"] });
  });
});
