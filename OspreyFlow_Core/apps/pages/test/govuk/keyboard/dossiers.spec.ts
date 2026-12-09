// The GOV.UK tree's Dossiers page by keyboard alone, with scripts on and with scripts off (FS2; `CLAUDE.md` rule 13; ADR-152 decision 6
// and I4). Each case proves its actions end to end: a dossier started; an item added and another dossier cited, each chosen on its own
// page; a saved result cited; a gap added, a conclusion saved, the dossier closed, published and reopened; an earlier version compared and restored; and a question marked answered
// naming its dossier, then opened again. No `page.mouse`, no `.click()`, no script's focus on a field: Tab, Space, arrows, typing and
// Enter only. The service is started for the `govuk` tree against a fixture that refuses what the real routes refuse and keeps what a
// form saves.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import type { Call } from "../dossiersConduit.js";
import { DOSSIERS_PAGE, openDossiers, withDossiers } from "../dossiersServer.js";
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
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

/** Start a dossier, add an item and cite a dossier, then a gap, a conclusion and closing. */
async function startToClose(page: Page, base: string): Promise<void> {
  await openDossiers(page, base);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dossiers");
  await press(page, page.getByRole("link", { name: "Start a dossier" }).or(page.getByRole("button", { name: "Start a dossier" })).first());
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start a dossier");
  await tabTo(page, page.locator("#hypothesis"));
  await page.keyboard.type("Kayleigh Pryce collects the packages in Yard 04");
  await press(page, page.getByRole("button", { name: "Start the dossier" }));
  await expect(page.getByText("The dossier is started.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kayleigh Pryce collects the packages in Yard 04");

  // An item, chosen on its own page: the first item, For, and a comment.
  await press(page, page.getByRole("button", { name: "Add an item" }));
  await tabTo(page, page.locator("#node"));
  await page.keyboard.press("Space");
  await tabTo(page, page.locator("#side"));
  await page.keyboard.press("Space");
  await tabTo(page, page.locator("#comment"));
  await page.keyboard.type("Seen in Yard 04 on both nights.");
  await press(page, page.getByRole("button", { name: "Add the item" }));
  await expect(page.getByText("The item is added.")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: /Vance, Ryan/ })).toBeVisible();

  // Another dossier cited, against.
  await press(page, page.getByRole("button", { name: "Cite another dossier" }));
  await tabTo(page, page.locator("#cited"));
  await page.keyboard.press("Space");
  await tabTo(page, page.locator("#side"));
  await page.keyboard.press("ArrowDown");
  await press(page, page.getByRole("button", { name: "Cite the dossier" }));
  await expect(page.getByText("The dossier is cited.")).toBeVisible();

  // A saved result cited, for (FS3).
  await press(page, page.getByRole("button", { name: "Cite a saved result" }));
  await tabTo(page, page.locator("#result"));
  await page.keyboard.press("Space");
  await tabTo(page, page.locator("#side"));
  await page.keyboard.press("Space");
  await press(page, page.getByRole("button", { name: "Cite the result" }));
  await expect(page.getByText("The saved result is cited.")).toBeVisible();

  // A gap, a conclusion with a word from the yardstick, and closing.
  await tabTo(page, page.locator("#gap-text"));
  await page.keyboard.type("No camera covers Yard 04 at night.");
  await press(page, page.getByRole("button", { name: "Add the gap" }));
  await expect(page.getByText("The gap is added.")).toBeVisible();
  await tabTo(page, page.locator("#conclusion-judgement"));
  await page.keyboard.type("She collects them, on the evidence so far.");
  await tabTo(page, page.locator("#conclusion-confidence"));
  await page.keyboard.press("ArrowDown"); // the first band, after "Choose"
  await press(page, page.getByRole("button", { name: "Save the conclusion" }));
  await expect(page.getByText("The conclusion is saved.")).toBeVisible();
  await press(page, page.getByRole("button", { name: "Supported", exact: true }));
  await expect(page.getByText("The dossier is closed as Supported.")).toBeVisible();
  await expect(page.getByText("This dossier is closed. It is read-only and stays in the case record.")).toBeVisible();
  // Published, then reopened (FS4, R98).
  await press(page, page.getByRole("button", { name: "Publish this version" }));
  await expect(page.getByText("This version is published and frozen. Reports viewers can read it in Reports, Published.")).toBeVisible();
  await press(page, page.getByRole("button", { name: "Reopen" }));
  await expect(page.getByText("The dossier is open again.")).toBeVisible();
}

/** An earlier version compared, then restored; then a question answered naming its dossier, and opened again. */
async function versionsAndQuestions(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${DOSSIERS_PAGE}&dossier=d-handset`);
  await press(page, page.getByRole("link", { name: "Versions (3)" }));
  await press(page, page.getByRole("link", { name: "Compare version 2 with now" }));
  await expect(page.getByRole("heading", { level: 2, name: "Version 2 compared with now" })).toBeVisible();
  await press(page, page.getByRole("button", { name: "Restore version 2 as a new version" }));
  await expect(page.getByText("The earlier version is restored as a new version.")).toBeVisible();

  await page.goto(`${base}${DOSSIERS_PAGE}`);
  await press(page, page.getByRole("link", { name: "Mark as answered: Who orchestrates the throw-overs?" }));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Which dossiers answer this question?");
  await tabTo(page, page.locator("#dossiers"));
  await page.keyboard.press("Space");
  await press(page, page.getByRole("button", { name: "Mark as answered" }));
  await expect(page.getByText("The question is marked answered.")).toBeVisible();
  await press(page, page.getByRole("button", { name: "Mark as open: Who orchestrates the throw-overs?" }));
  await expect(page.getByText("The question is open again.")).toBeVisible();
}

test.describe("the Dossiers page with scripts", () => {
  test("DK1: a dossier started, an item added, a dossier cited, a gap, a conclusion and closing, by keyboard alone", async ({ page }) => {
    await withDossiers(assets, (base) => startToClose(page, base));
  });
  test("DK2: a version compared and restored, and a question answered and opened again, by keyboard alone", async ({ page }) => {
    await withDossiers(assets, (base) => versionsAndQuestions(page, base));
  });
});

test.describe("the Dossiers page with scripts off", () => {
  test.use({ javaScriptEnabled: false });
  test("DK3: with scripts off, the same start-to-close walk", async ({ page }) => {
    await withDossiers(assets, (base) => startToClose(page, base));
  });
  test("DK4: with scripts off, versions and questions", async ({ page }) => {
    await withDossiers(assets, (base) => versionsAndQuestions(page, base));
  });
});

/** The case's History (FS7): a filter chosen, then Restore to before this reaching the history's asking page, and Restore the graph on it
 * sending the restore and ending on the live graph, by keyboard alone (review S5; rule 13). */
async function history(page: Page, base: string, calls: Call[]): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/cases/case-history?case=c-fenwick`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("History");
  await press(page, page.getByRole("link", { name: /^Data \(/ }));
  await expect(page).toHaveURL(`${base}/cases/case-history?case=c-fenwick&kind=data`);
  await press(page, page.getByRole("link", { name: /^All/ }));
  await press(page, page.getByRole("link", { name: "Restore to before this" }).first());
  await expect(page).toHaveURL(`${base}/cases/history?case=c-fenwick&step=s-2`);
  // The asking page, and its button: the restore is sent, one POST with no body, and the page ends on the case's live graph.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Restore this step?");
  const restores = (): string[] => calls.filter((c) => c.method === "POST" && c.url.includes("/history/")).map((c) => `${c.method} ${c.url}`);
  expect(restores()).toEqual([]);
  await press(page, page.getByRole("button", { name: "Restore the graph" }));
  await expect(page).toHaveURL(`${base}/cases/graph?case=c-fenwick`);
  expect(restores()).toEqual(["POST /v1/investigations/c-fenwick/history/s-2"]);
}

test.describe("the case's History", () => {
  test("DK5: a filter chosen, Restore to before this followed and Restore the graph pressed, by keyboard alone", async ({ page }) => {
    await withDossiers(assets, (base, calls) => history(page, base, calls));
  });
  test.describe("with scripts off", () => {
    test.use({ javaScriptEnabled: false });
    test("DK6: the same, with scripts off", async ({ page }) => {
      await withDossiers(assets, (base, calls) => history(page, base, calls));
    });
  });
});
