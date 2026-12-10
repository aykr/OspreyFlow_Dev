// The GOV.UK tree's alert monitoring page by keyboard alone, with scripts on (slice GR3a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario AM8). The page adds no action beyond links, so the case that proves it is the tab order through the whole page: every stop a
// native one, in the page's own order, the skip link first, and that Enter on a period's link opens that period. No `page.mouse`, no
// `.click()`. The Conduit is the golden Conduit (`test/support/goldenConduit.ts`, slice GR3b2): the report route's own answers for its
// `keyboard` world, written by the route in process, and anything else answered as the Conduit does. Slice GR3c adds the person's
// rights (the download link and the Reports places) and the feed (the download), each the route's own golden, and AK3: Enter on the
// download link downloads the route's CSV (rule 13). The places' links are drawn only once a place's page is in the service; the
// first such part (GR6b, Data feeds) adds their keyboard case. Slice GR3d adds the queue's rows (the newest alerts) and AK4 to AK6: the
// rule filter by keyboard, Enter on a newest alert, and Enter on the way back to the alert the page was opened from. An alert's own
// page is slice RM1c's (`/alerts?alert=<id>`): until it is in the service the address answers as a path nothing serves, and these
// cases prove the link is reached and followed, which is this page's part.
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { reportTabStops } from "../../support/placeTree.js";
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import { main } from "../../../server/start.js";
import type { Running } from "../../../server/start.js";
import { goldenConduit } from "../../support/goldenConduit.js";
import { generateSecret } from "../../support/secret.js";

/** The `keyboard` world's case (`tests/glass_trees/page_goldens/report_route.py`): two alerts in the last four weeks. */
const CASE = "case-keys";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** The page's own stops, in its own order: the skip link, the layout's sign-out, the periods but the one shown (12), the way back. */
const TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  // The frame's place for this reader (HM2).
  "a: Analyse networks",
  // Rules and alerts: this reader can open a Reports page, a page of it (the owner's answer of 5 December 2026, 12:21, point 3).
  // R223 (P2): the frame's plain Search link (this world draws no pack stylesheet, so it and the box are both stops).
  "a: Search",
  "input: ", "button: Search", "a: Your account", "button: Sign out",
  // R223 (P2): the case chosen, Where you are's place is a parent crumb; no Ask AI, as this reader holds no right to investigate (R121).
  "a: Analyse networks",
  // GR6a1: the Published place, for the Reports Viewer, once its page is served. Batch 9: the places are Rules and alerts' tree, Figures
  // current, the Reports leaves this reader's rights hold (Dashboards merged with the dashboards builder).
  // the case's Reports tab row (owner, 5 December 2026, 14:55: Reports is the case's, not Rules and alerts').
  ...reportTabStops(CASE, "figures", ["published", "feeds", "dashboards"]),
  // 0.7.5 batch 4 (REQ-006): three rule groups and Every rule are radios, one stop for the group (the chosen one).
  "input: ",
  "button: Show",
  "a: Last 4 weeks",
  "a: Last 26 weeks",
  "a: Last 52 weeks",
  "a: Download the figures (CSV)",
  // The newest alerts are words, and there is no way to the queue, for this reader, who holds no Rules and alerts gate (hold review S3).
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];

async function withPage(run: (base: string) => Promise<void>, alertOpened?: string): Promise<void> {
  const token = `kbd-${generateSecret(24)}`;
  // Every reader the route's goldens name is given a bearer; the page signs in as the official editor.
  const others = ["secret-editor", "official-viewer", "colleague", "no-right", "outsider", "analyst", "data-engineer"].map((r) => [r, `kbd-${generateSecret(24)}`]);
  const conduit = await goldenConduit(["report-route", "me-rights", "report-feed", "alert-queue"], { "official-editor": token, ...Object.fromEntries(others) });
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: `r-${token}`, idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    await conduit.stop();
  }
  // A page that asked for something the route was never asked would be a keyboard case over nothing. Catch-up, 29 November 2026: once
  // RM1c's alert page is in the service, a link followed to it is answered by that page, whose first read is the alert's address as
  // the person; this figures world holds no golden of it (the alert page is proven over its own, `alert.test.ts`), so that one read,
  // of that one alert, is the one expected miss, and it proves the link was followed to the page that reads it.
  expect(conduit.misses.map((m) => `${m.method} ${m.path}?${m.query.toString()}`)).toEqual(alertOpened ? [`GET /v1/alerts/${alertOpened}?`] : []);
}

test.describe("the alert monitoring page with scripts", () => {
  test("AK1: Tab reaches the skip link first, then the sign-out, each period but the one shown and the way back, in the page's order", async ({ page }) => {
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alert monitoring");
      expect(await tabOrder(page)).toEqual(TAB_ORDER);
    });
  });

  test("AK2: Enter on a period's link opens that period, and the chart and its table are on the page for a reader who moves by them", async ({ page }) => {
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await page.getByRole("link", { name: "Last 4 weeks" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/reports\\?case=${CASE}&weeks=4$`));
      await expect(page.getByText("2 alerts raised in the last 4 weeks")).toBeVisible();
      await expect(page.getByRole("img", { name: "Bar chart: alerts raised each week" })).toHaveCount(1);
      const table = page.getByRole("table", { name: "Alerts raised each week" });
      await expect(table.getByRole("columnheader")).toHaveText(["Week starting", "Alerts raised"]);
      await expect(table.getByRole("rowheader")).toHaveCount(2);
    });
  });

  test("AK4: the rule filter by keyboard: a rule chosen among the radios, then Enter on Show, opens the page for that rule", async ({ page }) => {
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      // 0.7.5 batch 4 (REQ-006): under seven choices the filter is radios; Space chooses one, Tab leaves the group.
      await page.getByRole("radio", { name: "Structuring" }).focus();
      await page.keyboard.press("Space");
      await expect(page.getByRole("radio", { name: "Structuring" })).toBeChecked();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Show" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/reports\\?case=${CASE}&weeks=12&rule=typology%3Astructuring$`));
      await expect(page.getByRole("heading", { name: "Closed by outcome (every rule)" })).toBeVisible();
    });
  });

  test("AK5: for a reader the alert pages refuse, a newest alert is words with no link, and the queue has none (hold review S3)", async ({ page }) => {
    // A gate holder's newest alert and queue links, followed with scripts off: `reports-figures-rules.test.ts` RFG5 and
    // `rules-tree-look.test.ts` RT7.
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await expect(page.getByText("Structuring: Synthetic alert number 1")).toBeVisible();
      await expect(page.getByRole("link", { name: "Structuring: Synthetic alert number 1" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "See every alert in the queue" })).toHaveCount(0);
    });
  });

  test("AK6: Enter on the way back follows it to the alert the page was opened from", async ({ page }) => {
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}&from=a-14`);
      await page.getByRole("link", { name: "← Back to the alert" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp("/alerts\\?alert=a-14$"));
    }, "a-14");
  });

  test("AK3: Enter on the download link downloads the route's CSV, named for the period shown", async ({ page }) => {
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await page.getByRole("link", { name: "Download the figures (CSV)" }).focus();
      const downloading = page.waitForEvent("download");
      await page.keyboard.press("Enter");
      const download = await downloading;
      expect(download.suggestedFilename()).toBe("case-report-12-weeks.csv");
      const saved = await download.path();
      const { readFile } = await import("node:fs/promises");
      expect((await readFile(saved, "utf8")).split("\n")[0]).toBe("section,label,typology,week_start,value");
    });
  });
});
