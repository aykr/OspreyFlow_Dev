// The GOV.UK tree's Ask & Chat page with scripts switched off (slice GA1a; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario AC14): the same page, whole, the same stops in the same order, and each link still does what it says, because the page needs
// no script. `../keyboard/ask.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { ASKED, ASK_ABOUT, ASK_PATH, ASK_TAB_ORDER, CASE_PATH, SHOWN_MARKER, SHOWN_QUESTION, VIEW_NAME, VIEW_PATH, VIEW_TAB_ORDER, WILL_READ, askTabOrder, openAsk, withAsk } from "../askServer.js";
import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Ask & Chat page with scripts switched off", () => {
  test("AO1: every answer and its proposals are on the page, open, and the stops come in the same order", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      // Five questions, then the question's form's own heading (slice GA1b).
      await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveCount(6);
      for (const words of ["The ledger names berth four [1].", "Answered by anthropic (claude-test)", "proposed by the model, not yet reviewed", "The model that answered was not recorded."]) {
        await expect(page.getByText(words).first()).toBeVisible();
      }
      expect(await askTabOrder(page)).toEqual(ASK_TAB_ORDER);
    });
  });

  test("AO2: the way back to the case works by Enter with no script", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${CASE_PATH}`);
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
    });
  });

  // Slice GA1b (scenario AC30; invariant I4): with no script, both buttons do their job and the ask completes.
  test("AO3: with no script, Check what will be read says what would be read, and Ask returns to the conversation with the answer", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.getByRole("textbox", { name: "Your question" }).focus();
      await page.keyboard.type(ASKED);
      await page.getByRole("button", { name: "Check what will be read" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText(WILL_READ)).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Your question" })).toHaveValue(ASKED);
      expect(await askTabOrder(page)).toEqual(ASK_TAB_ORDER.map((stop) => (stop === "textarea: " ? `textarea: ${ASKED}` : stop)));
      await page.getByRole("button", { name: "Ask", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}`);
      await expect(page.getByRole("heading", { level: 2, name: ASKED })).toBeVisible();
      await expect(page.getByText("The lease ledger names Harbour Holdings as the tenant of unit seven from March [S-1].")).toBeVisible();
    });
  });

  // Slice GA1c (scenario AC44; invariant I4): with no script, Reject does its job.
  test("AO4: with no script, Reject on the pending proposal returns to its answer, which says rejected and has no buttons", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.getByRole("button", { name: "Reject Person · MERCER, Dana · 82%" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}#answer-2`);
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Rejected: nothing was added to the case.");
      await expect(page.getByRole("button", { name: /^Reject/ })).toHaveCount(0);
    });
  });

  // Slice GA1d (scenario AC54 and AC56; invariant I4): GR1d's new link and a saved view's forms do their job with no script.
  test("AO5: with no script, Ask about this view opens the view's page, whole, and Ask returns to it with the answer", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${CASE_PATH}`);
      await page.getByRole("link", { name: ASK_ABOUT }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${VIEW_PATH}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(VIEW_NAME);
      await expect(page.getByText(`Asked in the view “${VIEW_NAME}”: the model reads only this view's documents.`)).toBeVisible();
      await expect(page.getByText("This view is private to you until you share it.")).toBeVisible();
      expect(await tabOrder(page)).toEqual(VIEW_TAB_ORDER);
      await page.getByRole("textbox", { name: "Your question" }).focus();
      await page.keyboard.type(ASKED);
      await page.getByRole("button", { name: "Ask", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${VIEW_PATH}`);
      await expect(page.getByRole("heading", { level: 2, name: ASKED })).toBeVisible();
    });
  });

  test("AO6: with no script, Reject on a saved view's proposal returns to the view's answer, which says rejected", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${VIEW_PATH}`);
      await page.getByRole("button", { name: "Reject Person · HOLT, Robin · 64%" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${VIEW_PATH}#answer-1`);
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Rejected: nothing was added to the case.");
      await expect(page.getByRole("button", { name: /^Reject/ })).toHaveCount(0);
    });
  });
  // Slice GA1e (scenario AC70): an answer's two actions with no script.
  test("AO7: with no script, Save as a view under the graph fact's answer returns to the answer, which says the view was saved", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.getByRole("textbox", { name: `View name for “${SHOWN_QUESTION}”` }).fill("Vance and his associate");
      await page.getByRole("button", { name: `Save as a view for “${SHOWN_QUESTION}”` }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}#answer-3`);
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Saved as a view: Vance and his associate.");
    });
  });

  test("AO8: with no script, Show all on graph lands on the live graph: the banner, then the sentence that the graph needs scripts", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.getByRole("button", { name: `Show all on graph for “${SHOWN_QUESTION}”` }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/graph?case=c-harbour&answer=q-graph-in`);
      await expect(page.getByRole("status").first()).toHaveText("3 items put on the case's graph.");
      const text = (await page.getByRole("main").textContent()) ?? "";
      expect(text.indexOf("needs scripts")).toBeGreaterThan(text.indexOf("3 items put on the case's graph."));
    });
  });

  // 0.7.5 slice A3 (REQ-004, REQ-025; rule 13): with no script, a marker is a link, and Show on the graph is a form that lands on the graph.
  test("AO9: with no script, the graph fact's marker opens what it stands for, and Show on the graph lands on the live graph naming it", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.getByRole("link", { name: SHOWN_MARKER }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}&answer=q-graph-in&marker=g1#marker`);
      await page.getByRole("button", { name: "Show [G-1] on the graph" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/graph?case=c-harbour`);
      await expect(page.getByRole("main")).toContainText(`${SHOWN_MARKER}: 3 items put on the case's graph.`);
    });
  });
});
