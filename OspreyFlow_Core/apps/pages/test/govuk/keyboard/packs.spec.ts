// The GOV.UK tree's Packs page by keyboard alone, with scripts on (slice GR5a1; `CLAUDE.md` rule 13: a case per action; ADR-152
// decision 6 and I4; scenario PK15). Over the pack routes' goldens: the stops in the page's order, each pack's link followed by Enter,
// and Create pack used by keyboard alone. No `page.mouse`, no `.click()`.
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { reportTabStops } from "../../support/placeTree.js";
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withPackGoldens } from "../packTrendsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const LIST = "/packs?case=case-estuary";
const LIST_STOPS = [
  "a: Skip to main content",
  "a: Home",
  // The frame (FRM1): the reader's places (HM2) and the account link (SI1); the footer last. This reader holds the gate.
  "a: Analyse networks",
  "a: Rules and alerts",
  "a: Your account",
  "button: Sign out", "input: ", "button: Search",
  // Batch 9: Rules and alerts' tree, Packs current, every Reports leaf for this reader (Dashboards merged with the dashboards builder).
  // the case's Reports tab row (owner, 5 December 2026, 14:55: Reports is the case's, not Rules and alerts').
  ...reportTabStops("case-estuary", "packs", ["trends", "published", "feeds", "dashboards"]),
  "a: Estuary movements",
  "a: Quayside review",
  // The title field: an input has no text of its own, and is named by its label for a screen reader.
  "input: ",
  "button: Create pack",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];

test.describe("packs with scripts", () => {
  test("PKK1: Tab reaches the places, each pack, the title and Create pack, in the page's order", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      expect(await tabOrder(page)).toEqual(LIST_STOPS);
    });
  });

  test("PKK2: Enter on a pack's link opens the pack, its items in the order sent", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await page.getByRole("link", { name: "Quayside review" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quayside review");
      await expect(page.locator("section.pack-item")).toHaveCount(5);
    });
  });

  test("PKK3: typing a title and Enter on Create pack makes it and opens it", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${LIST}`);
      await page.getByLabel("Title").focus();
      await page.keyboard.type("Harbour review");
      await page.getByRole("button", { name: "Create pack" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/packs\?case=case-estuary&pack=pack-made-1$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour review");
    });
  });
});

// Adding an item (slice GR5a2; scenario PK30; rule 13: a case per kind). Each walk: the kind chosen by keyboard and "Continue", then a
// choice, then "Add item", the page coming back with its banner.
async function chooseKind(page: import("@playwright/test").Page, base: string, pack: string, kind: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/packs?case=case-estuary&pack=${pack}`);
  await page.getByRole("radio", { name: kind }).focus();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Continue" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Add item" })).toHaveCount(1);
}

async function addAndSee(page: import("@playwright/test").Page, added: string): Promise<void> {
  await page.getByRole("button", { name: "Add item" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(`Added to the pack: ${added}`)).toHaveCount(1);
}

test.describe("adding an item to a pack with scripts", () => {
  test("PKK4: by keyboard alone, adds a trend", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await chooseKind(page, base, "pack-add-trend", "Trend");
      await page.getByRole("radio", { name: "Ferry crossings" }).focus();
      await page.keyboard.press("Space");
      await addAndSee(page, "Ferry crossings");
    });
  });

  test("PKK5: by keyboard alone, adds an assessment", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await chooseKind(page, base, "pack-add-assessment", "Assessment");
      await page.getByRole("radio", { name: "The ferry company pays the harbour master." }).focus();
      await page.keyboard.press("Space");
      await addAndSee(page, "The ferry company pays the harbour master.");
    });
  });

  test("PKK6: by keyboard alone, adds a note", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await chooseKind(page, base, "pack-add-note", "Note");
      await page.getByLabel("The note").focus();
      await page.keyboard.type("Checked with the harbour office.");
      await page.getByRole("radio", { name: "OFFICIAL", exact: true }).focus();
      await page.keyboard.press("Space");
      await addAndSee(page, "Checked with the harbour office.");
    });
  });

  test("PKK7: by keyboard alone, adds an alert", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await chooseKind(page, base, "pack-add-alert", "Alert");
      await page.getByRole("radio", { name: "Estuary Ferries Ltd paid three accounts in one day." }).focus();
      await page.keyboard.press("Space");
      await addAndSee(page, "Estuary Ferries Ltd paid three accounts in one day.");
    });
  });
});

// A working pack's items moved, refreshed and removed (slice GR5a3; scenario PK44; rule 13: a case per action).
test.describe("a pack's items by keyboard, with scripts", () => {
  const NOTE = "Seen from the quay on the Tuesday.";

  test("PKK8: by keyboard alone, moves an item, the page coming back at it", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/packs?case=case-estuary&pack=pack-items`);
      await page.getByRole("button", { name: `Move '${NOTE}' down` }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#pack-item-3$/);
      await expect(page.locator("#pack-item-3")).toHaveText("Note");
    });
  });

  test("PKK9: by keyboard alone, refreshes a trend", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/packs?case=case-estuary&pack=pack-refresh`);
      await page.getByRole("button", { name: "Refresh 'Ferry crossings'" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Refreshed: the earlier snapshot is kept in the pack's history.")).toHaveCount(1);
    });
  });

  test("PKK10: by keyboard alone, removes an item, after its question", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/packs?case=case-estuary&pack=pack-remove`);
      await page.getByRole("link", { name: `Remove '${NOTE}'` }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText(`Remove '${NOTE}' from this pack? A published version keeps it.`)).toHaveCount(1);
      await page.getByRole("button", { name: "Remove", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("section.pack-item")).toHaveCount(4);
    });
  });
});

// Publishing, withdrawing and the history (slice GR5b; scenario PK60; rule 13: a case per action).
test.describe("publishing a pack by keyboard, with scripts", () => {
  test("PKK11: by keyboard alone, publishes a pack, after its question", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/packs?case=case-estuary&pack=pack-publish`);
      await page.getByRole("link", { name: "Publish", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Publish", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Published as version 1.")).toHaveCount(1);
    });
  });

  test("PKK12: by keyboard alone, withdraws a version with its reason", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/packs?case=case-estuary&pack=pack-versions`);
      await page.getByLabel("Why version 2 is withdrawn").focus();
      await page.keyboard.type("Superseded by the quarterly pack.");
      await page.getByRole("button", { name: "Withdraw version 2" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Withdraw version 2" })).toHaveCount(0);
    });
  });

  test("PKK13: by keyboard alone, shows the history", async ({ page }) => {
    await withPackGoldens(assets, "official-editor", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/packs?case=case-estuary&pack=pack-history`);
      await page.getByRole("link", { name: "Show history" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Earlier snapshots" })).toHaveCount(1);
    });
  });
});
