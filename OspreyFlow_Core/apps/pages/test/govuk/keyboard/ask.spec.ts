// The GOV.UK tree's Ask & Chat page by keyboard alone, with scripts on (slice GA1a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario AC13). The page is read-only and its only actions are links, so the cases that prove it are the tab order through the page
// (every stop a native one, in the page's own order, the skip link first, the conversation adding no stop) and that each link does what
// it says when activated by Enter: the way back to the case opens the case's own page, and Home is Home. No `page.mouse`, no
// `.click()`. The service is started in the case for the `govuk` tree against fixtures that refuse what the real routes refuse.
import { expect, test } from "@playwright/test";

import { ASKED, ASK_ABOUT, ASK_PATH, ASK_TAB_ORDER, CASE_PATH, SHOWN_MARKER, SHOWN_QUESTION, VIEW_NAME, VIEW_PATH, VIEW_TAB_ORDER, WILL_READ, askTabOrder, openAsk, withAsk } from "../askServer.js";
import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE_BAR_STOPS, NAV_SEARCH_STOPS, caseNavStops } from "../../support/caseBar.js";

let assets: Assets;
/** The case's own navigation's stops (FE2), after the case bar's: the Ask page is no view, so each view's tab is a stop. */
const CASE_NAV = caseNavStops(null);

test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the Ask & Chat page with scripts", () => {
  test("AK1: Tab reaches the skip link, the sign-out and the two ways back, in the page's order; the conversation adds no stop", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask & Chat");
      // Five questions, then the question's form's own heading (slice GA1b): the page's own, in its main (the frame's are outside it).
      await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveCount(6);
      expect(await askTabOrder(page)).toEqual(ASK_TAB_ORDER);
    });
  });

  test("AK2: the skip link goes to the main landmark; Enter on the way back opens the case's page, and Home is Home", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${CASE_PATH}`);
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
      await openAsk(page, base);
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });

  // Slice GA1b (scenario AC30; rule 13): both buttons reached by Tab and pressed by Enter; the ask completes.
  test("AK3: Tab to the question, type it, Enter on Check what will be read, then Enter on Ask: the answer is in the conversation", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      // The skip link, the Generic header's home link (FRAME_SKETCH_v3), the frame's place link, the account link, the sign-out, the context
      // bar's stops (CASE_BAR_STOPS: the crumb, then the case bar), and the pending proposal's two review buttons
      // (slice GA1c), then the two answers' markers and actions, four stops each (slice GA1e; 0.7.5 slice A3), then the help's summary
      // (0.7.5 slice A1), then the field.
      for (let i = 0; i < 17 + (NAV_SEARCH_STOPS.length + CASE_BAR_STOPS.length + CASE_NAV.length); i += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: "Your question" })).toBeFocused();
      await page.keyboard.type(ASKED);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Check what will be read" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByText(WILL_READ)).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Your question" })).toHaveValue(ASKED);
      // From the field, the next stop after the check is Ask.
      await page.getByRole("textbox", { name: "Your question" }).focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Ask", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}`);
      await expect(page.getByRole("heading", { level: 2, name: ASKED })).toBeVisible();
      await expect(page.getByText("The lease ledger names Harbour Holdings as the tenant of unit seven from March [S-1].")).toBeVisible();
      await expect(page.getByText("proposed by the model, not yet reviewed").last()).toBeVisible();
    });
  });

  // Slice GA1c (scenario AC44; rule 13): a review by Tab and Enter alone.
  test("AK4: Tab to Accept as inferred on the pending proposal, Enter: the conversation at that answer says accepted, inferred", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      for (let i = 0; i < 6 + (NAV_SEARCH_STOPS.length + CASE_BAR_STOPS.length + CASE_NAV.length); i += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Accept as inferred Person · MERCER, Dana · 82%" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}#answer-2`);
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Accepted, inferred: the proposal is in the case, marked as the model's, until a person confirms it.");
      await expect(page.getByText("accepted, inferred", { exact: true })).toHaveCount(2);
      await expect(page.getByRole("button", { name: /Accept as inferred/ })).toHaveCount(0);
    });
  });

  // Slice GA1d (scenario AC54 and AC56; rule 13): GR1d's new link, and a saved view's forms, by Tab and Enter alone.
  test("AK5: on the case's page Tab reaches Ask about this view; Enter opens the view's page; Tab to the question, Ask by Enter: the answer is there", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${CASE_PATH}`);
      const stops = await tabOrder(page);
      expect(stops).toContain(`a: ${ASK_ABOUT}`);
      // The link comes after its view's own name, in its row.
      expect(stops.indexOf(`a: ${ASK_ABOUT}`)).toBe(stops.indexOf(`a: ${VIEW_NAME}`) + 1);
      await page.getByRole("link", { name: ASK_ABOUT }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${VIEW_PATH}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(VIEW_NAME);
      expect(await tabOrder(page)).toEqual(VIEW_TAB_ORDER);
      await page.getByRole("link", { name: "Skip to main content" }).focus();
      // The help's summary is a stop before the field (0.7.5 slice A1).
      for (let i = 0; i < 8 + (NAV_SEARCH_STOPS.length + CASE_BAR_STOPS.length + CASE_NAV.length); i += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: "Your question" })).toBeFocused();
      await page.keyboard.type(ASKED);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Ask", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${VIEW_PATH}`);
      await expect(page.getByRole("heading", { level: 2, name: ASKED })).toBeVisible();
      // Kept with the view: the case's own conversation does not have it.
      await page.goto(`${base}${ASK_PATH}`);
      await expect(page.getByRole("heading", { level: 2, name: ASKED })).toHaveCount(0);
    });
  });

  test("AK6: in a saved view, Tab to Accept as inferred on its proposal, Enter: the view's page at that answer says accepted, inferred", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}${VIEW_PATH}`);
      for (let i = 0; i < 6 + (NAV_SEARCH_STOPS.length + CASE_BAR_STOPS.length + CASE_NAV.length); i += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Accept as inferred Person · HOLT, Robin · 64%" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${VIEW_PATH}#answer-1`);
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Accepted, inferred: the proposal is in the case, marked as the model's, until a person confirms it.");
      await expect(page.getByRole("button", { name: /Accept as inferred/ })).toHaveCount(0);
    });
  });
  // Slice GA1e (scenario AC70; rule 13): an answer's two actions, each reached by Tab and pressed by Enter.
  test("AK7: Tab to Save as a view under the graph fact's answer, Enter: the answer again, saying the view was saved, with its link", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      // The skip link, the frame's place, the sign-out and Your account, the case bar's three (0.7.5 batch 8), the pending proposal's two review buttons, Show all on graph,
      // the view's name, then Save as a view; the answer's marker, a link, comes before them (0.7.5 slice A3).
      for (let i = 0; i < 10 + (NAV_SEARCH_STOPS.length + CASE_BAR_STOPS.length + CASE_NAV.length); i += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: `View name for “${SHOWN_QUESTION}”` })).toBeFocused();
      await expect(page.getByRole("textbox", { name: `View name for “${SHOWN_QUESTION}”` })).toHaveValue(`Answer: ${SHOWN_QUESTION}`);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: `Save as a view for “${SHOWN_QUESTION}”` })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}#answer-3`);
      await expect(page.getByRole("main").getByRole("alert")).toContainText(`Saved as a view: Answer: ${SHOWN_QUESTION}.`);
      await expect(page.getByRole("main").getByRole("alert").getByRole("link", { name: "Open the view" })).toHaveAttribute("href", /^\/cases\/views\?case=c-harbour&view=v-saved-1$/);
    });
  });

  test("AK8: Tab to Show all on graph under the graph fact's answer, Enter: the live graph, saying how many items are on it", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      // The answer's marker, a link, comes before its actions (0.7.5 slice A3).
      for (let i = 0; i < 9 + (NAV_SEARCH_STOPS.length + CASE_BAR_STOPS.length + CASE_NAV.length); i += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: `Show all on graph for “${SHOWN_QUESTION}”` })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/graph?case=c-harbour&answer=q-graph-in`);
      await expect(page.getByRole("status").first()).toHaveText("3 items put on the case's graph.");
    });
  });

  // 0.7.5 slice A3 (REQ-004, REQ-025, REQ-028; rule 13): a marker in an answer, chosen and shown on the graph by Tab and Enter alone, and its
  // panel closed by Enter on Close.
  test("AK9: Tab to the graph fact's marker, Enter: what it stands for; Close closes it; Tab to Show on the graph, Enter: the live graph names it", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      // The skip link, the frame's place, the sign-out and Your account, the case bar's three (0.7.5 batch 8), the pending proposal's two review buttons, then the marker.
      for (let i = 0; i < 8 + (NAV_SEARCH_STOPS.length + CASE_BAR_STOPS.length + CASE_NAV.length); i += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: SHOWN_MARKER })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}&answer=q-graph-in&marker=g1#marker`);
      await expect(page.locator("#marker")).toContainText("What [G-1] stands for");
      // The browser takes the reader to the panel, the address's fragment, and the panel takes the focus there (its tabindex -1):
      // the walk waits for that before its next key, since the browser focuses a fragment's target only once the page has been
      // drawn, which under CI's load came after a focus the test had set (G4's run 47652832107: "inactive"). The panel's button and
      // its Close are then the next stops.
      await expect(page.locator("#marker")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Show [G-1] on the graph" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Close what [G-1] stands for" })).toBeFocused();
      // Close, by Enter: the panel is gone, and the reader is at the answer, which holds the focus.
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${ASK_PATH}#answer-3`);
      await expect(page.locator("#marker")).toHaveCount(0);
      await expect(page.locator("#answer-3")).toBeFocused();
      // Chosen again, by Enter on the marker; from the panel, its button is the next stop.
      await page.getByRole("link", { name: SHOWN_MARKER }).focus();
      await expect(page.getByRole("link", { name: SHOWN_MARKER })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#marker")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Show [G-1] on the graph" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/graph?case=c-harbour`);
      await expect(page.getByRole("status").first()).toHaveText(`${SHOWN_MARKER}: 3 items put on the case's graph.`);
    });
  });
});
