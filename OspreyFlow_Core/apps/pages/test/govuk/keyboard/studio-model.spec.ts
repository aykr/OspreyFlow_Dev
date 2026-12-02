// The Model step on the GOV.UK tree by keyboard, with scripts on (slice GS1; `CLAUDE.md` rule 13; scenario MS14, MS9 and MS10): the
// Default tree's walk (`apps/pages/keyboard/studio-model.spec.ts`) on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. Tab reaches every stop in the page's order; a pin is typed and Enter on Save draft saves it; Enter on Discard
// draft discards it; a stale save is refused in an error summary with the typed text kept; the help opens by keyboard.
// `../scripts-off/studio-model.spec.ts` is the same with scripts off.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { MODEL_PERSON, MODEL_TAB_ORDER, modelTabOrder, openModel, proveTheTables, saveThenDiscard, seedModel, staleSave } from "../studioModelWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the Model step on the GOV.UK tree by keyboard", () => {
  test("GM1 (MS14): every stop is a native one, in the page's own order, and the types are a table", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        await proveTheTables(page);
        expect(await modelTabOrder(page)).toEqual(MODEL_TAB_ORDER);
        await expect(page.getByRole("link", { name: "1 Model" })).toHaveAttribute("aria-current", "page");
      },
      MODEL_PERSON,
    );
  });

  test("GM2 (MS9, MS10): a pin is typed and saved, and the draft discarded, by keyboard, each carried out by the Conduit", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        await saveThenDiscard(page, conduit);
      },
      MODEL_PERSON,
    );
  });

  test("GM3 (MS9): a stale save by keyboard says the copy was out of date and keeps what was typed", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        await staleSave(page, conduit);
      },
      MODEL_PERSON,
    );
  });

  test("GM4 (MS14): the help opens by keyboard, in the page, and what was typed in a pin is still there", async ({ page }) => {
    await withStudio(
      assets,
      async (base, conduit) => {
        seedModel(conduit);
        await openModel(page, base);
        const pin = page.getByLabel(/Crime case analysis \(NIEM\)/);
        await pin.focus();
        await page.keyboard.press("ControlOrMeta+A");
        await page.keyboard.type("5");
        const help = page.locator("details", { has: page.locator("summary", { hasText: "Roles, teams and Authors" }) });
        await help.locator("summary").focus();
        await page.keyboard.press("Enter");
        await expect(help).toHaveAttribute("open", "");
        await expect(pin).toHaveValue("5");
      },
      MODEL_PERSON,
    );
  });
});
